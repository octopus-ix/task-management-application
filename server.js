const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.VERCEL ? path.join("/tmp", "taskflow-data") : path.join(__dirname, "work");
const DATA_FILE = path.join(DATA_DIR, "task-data.json");
const PUBLIC_DIR = path.join(__dirname, "public");
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24;
const TOKEN_SECRET = process.env.TOKEN_SECRET || "local-dev-task-manager-secret";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

let eventClients = new Map();

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(DATA_FILE)) {
    writeStore({ users: [], tasks: [] });
  }
}

function readStore() {
  ensureStore();
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}

function writeStore(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        req.destroy();
        reject(new Error("Request body is too large."));
      }
    });
    req.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON."));
      }
    });
    req.on("error", reject);
  });
}

function base64Url(input) {
  return Buffer.from(input).toString("base64url");
}

function signPayload(payload) {
  return crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
}

function createToken(user) {
  const payload = base64Url(JSON.stringify({
    sub: user.id,
    name: user.name,
    email: user.email,
    exp: Date.now() + TOKEN_TTL_MS
  }));
  return `${payload}.${signPayload(payload)}`;
}

function verifyToken(token) {
  if (!token || !token.includes(".")) {
    return null;
  }

  const [payload, signature] = token.split(".");
  const expected = signPayload(payload);
  if (signature.length !== expected.length) {
    return null;
  }
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function getBearerToken(req) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) {
    return header.slice(7);
  }
  return null;
}

function requireUser(req, res) {
  const token = getBearerToken(req);
  const session = verifyToken(token);
  if (!session) {
    sendError(res, 401, "Please sign in to continue.");
    return null;
  }

  const store = readStore();
  const user = store.users.find((item) => item.id === session.sub);
  if (!user) {
    sendError(res, 401, "Your session is no longer valid.");
    return null;
  }

  return { store, user };
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.pbkdf2Sync(password, salt, 120000, 32, "sha256").toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, passwordHash) {
  const [salt, storedHash] = passwordHash.split(":");
  const candidateHash = hashPassword(password, salt).split(":")[1];
  return crypto.timingSafeEqual(Buffer.from(storedHash), Buffer.from(candidateHash));
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email
  };
}

function cleanTaskInput(input) {
  const title = String(input.title || "").trim();
  const description = String(input.description || "").trim();
  const status = ["todo", "doing", "done"].includes(input.status) ? input.status : "todo";
  const priority = ["low", "medium", "high"].includes(input.priority) ? input.priority : "medium";
  const dueDate = input.dueDate ? String(input.dueDate).slice(0, 10) : "";

  return { title, description, status, priority, dueDate };
}

function broadcast(userId, event, payload) {
  const clients = eventClients.get(userId) || new Set();
  const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  clients.forEach((res) => res.write(message));
}

function handleEvents(req, res, url) {
  const token = url.searchParams.get("token");
  const session = verifyToken(token);
  if (!session) {
    sendError(res, 401, "Please sign in to continue.");
    return;
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive"
  });
  res.write("event: ready\ndata: {}\n\n");

  if (!eventClients.has(session.sub)) {
    eventClients.set(session.sub, new Set());
  }
  eventClients.get(session.sub).add(res);

  req.on("close", () => {
    const clients = eventClients.get(session.sub);
    if (clients) {
      clients.delete(res);
    }
  });
}

async function handleApi(req, res, url) {
  try {
    if (req.method === "POST" && url.pathname === "/api/auth/register") {
      const body = await readBody(req);
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (name.length < 2 || !email.includes("@") || password.length < 6) {
        sendError(res, 400, "Use a name, valid email, and password with at least 6 characters.");
        return;
      }

      const store = readStore();
      if (store.users.some((user) => user.email === email)) {
        sendError(res, 409, "That email is already registered.");
        return;
      }

      const user = {
        id: crypto.randomUUID(),
        name,
        email,
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString()
      };
      store.users.push(user);
      writeStore(store);
      sendJson(res, 201, { user: publicUser(user), token: createToken(user) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/auth/login") {
      const body = await readBody(req);
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const store = readStore();
      const user = store.users.find((item) => item.email === email);

      if (!user || !verifyPassword(password, user.passwordHash)) {
        sendError(res, 401, "Email or password is incorrect.");
        return;
      }

      sendJson(res, 200, { user: publicUser(user), token: createToken(user) });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/auth/me") {
      const context = requireUser(req, res);
      if (!context) return;
      sendJson(res, 200, { user: publicUser(context.user) });
      return;
    }

    if (url.pathname === "/api/events") {
      handleEvents(req, res, url);
      return;
    }

    if (url.pathname === "/api/tasks" && req.method === "GET") {
      const context = requireUser(req, res);
      if (!context) return;
      const tasks = context.store.tasks
        .filter((task) => task.userId === context.user.id)
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      sendJson(res, 200, { tasks });
      return;
    }

    if (url.pathname === "/api/tasks" && req.method === "POST") {
      const context = requireUser(req, res);
      if (!context) return;
      const input = cleanTaskInput(await readBody(req));
      if (!input.title) {
        sendError(res, 400, "Task title is required.");
        return;
      }

      const now = new Date().toISOString();
      const task = {
        id: crypto.randomUUID(),
        userId: context.user.id,
        ...input,
        createdAt: now,
        updatedAt: now
      };
      context.store.tasks.push(task);
      writeStore(context.store);
      broadcast(context.user.id, "tasks-changed", { action: "created", task });
      sendJson(res, 201, { task });
      return;
    }

    const taskMatch = url.pathname.match(/^\/api\/tasks\/([^/]+)$/);
    if (taskMatch && (req.method === "PUT" || req.method === "DELETE")) {
      const context = requireUser(req, res);
      if (!context) return;
      const taskId = taskMatch[1];
      const task = context.store.tasks.find((item) => item.id === taskId && item.userId === context.user.id);

      if (!task) {
        sendError(res, 404, "Task not found.");
        return;
      }

      if (req.method === "DELETE") {
        context.store.tasks = context.store.tasks.filter((item) => item.id !== taskId);
        writeStore(context.store);
        broadcast(context.user.id, "tasks-changed", { action: "deleted", taskId });
        sendJson(res, 200, { ok: true });
        return;
      }

      const input = cleanTaskInput(await readBody(req));
      if (!input.title) {
        sendError(res, 400, "Task title is required.");
        return;
      }

      Object.assign(task, input, { updatedAt: new Date().toISOString() });
      writeStore(context.store);
      broadcast(context.user.id, "tasks-changed", { action: "updated", task });
      sendJson(res, 200, { task });
      return;
    }

    sendError(res, 404, "Endpoint not found.");
  } catch (error) {
    sendError(res, 400, error.message || "Something went wrong.");
  }
}

function serveStatic(req, res, url) {
  const requestedPath = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const filePath = path.normalize(path.join(PUBLIC_DIR, requestedPath));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendError(res, 403, "Forbidden.");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (fallbackError, fallbackContent) => {
        if (fallbackError) {
          sendError(res, 404, "Page not found.");
          return;
        }
        res.writeHead(200, { "Content-Type": MIME_TYPES[".html"] });
        res.end(fallbackContent);
      });
      return;
    }

    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(content);
  });
}

function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname.startsWith("/api/")) {
    handleApi(req, res, url);
    return;
  }
  serveStatic(req, res, url);
}

const server = http.createServer(handleRequest);

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Task manager is running at http://localhost:${PORT}`);
  });
}

module.exports = handleRequest;
