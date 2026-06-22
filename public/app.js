const state = {
  token: localStorage.getItem("taskflow-token"),
  user: null,
  tasks: [],
  authMode: "login",
  filter: "all",
  search: "",
  events: null
};

const els = {
  authPanel: document.querySelector("#authPanel"),
  dashboard: document.querySelector("#dashboard"),
  authForm: document.querySelector("#authForm"),
  authSubmit: document.querySelector("#authSubmit"),
  authMessage: document.querySelector("#authMessage"),
  nameInput: document.querySelector("#nameInput"),
  emailInput: document.querySelector("#emailInput"),
  passwordInput: document.querySelector("#passwordInput"),
  userName: document.querySelector("#userName"),
  logoutButton: document.querySelector("#logoutButton"),
  taskForm: document.querySelector("#taskForm"),
  taskId: document.querySelector("#taskId"),
  taskTitle: document.querySelector("#taskTitle"),
  taskDescription: document.querySelector("#taskDescription"),
  taskStatus: document.querySelector("#taskStatus"),
  taskPriority: document.querySelector("#taskPriority"),
  taskDueDate: document.querySelector("#taskDueDate"),
  taskSubmit: document.querySelector("#taskSubmit"),
  taskMessage: document.querySelector("#taskMessage"),
  editorTitle: document.querySelector("#editorTitle"),
  clearFormButton: document.querySelector("#clearFormButton"),
  searchInput: document.querySelector("#searchInput"),
  taskColumns: document.querySelector("#taskColumns"),
  totalCount: document.querySelector("#totalCount"),
  doingCount: document.querySelector("#doingCount"),
  doneCount: document.querySelector("#doneCount"),
  dueSoonCount: document.querySelector("#dueSoonCount")
};

const labels = {
  todo: "To do",
  doing: "Doing",
  done: "Done"
};

async function api(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };

  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const response = await fetch(path, { ...options, headers });
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.error || "Request failed.");
  }

  return payload;
}

function setAuthMode(mode) {
  state.authMode = mode;
  document.querySelectorAll("[data-auth-mode]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.authMode === mode);
  });
  els.authForm.classList.toggle("is-registering", mode === "register");
  els.authSubmit.textContent = mode === "register" ? "Create account" : "Sign in";
  els.authMessage.textContent = "";
}

function showDashboard() {
  els.authPanel.classList.add("is-hidden");
  els.dashboard.classList.remove("is-hidden");
  els.userName.textContent = state.user ? state.user.name : "";
}

function showAuth() {
  els.dashboard.classList.add("is-hidden");
  els.authPanel.classList.remove("is-hidden");
}

function saveSession(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem("taskflow-token", token);
}

function clearSession() {
  state.token = null;
  state.user = null;
  state.tasks = [];
  localStorage.removeItem("taskflow-token");
  if (state.events) {
    state.events.close();
    state.events = null;
  }
  showAuth();
}

function resetTaskForm() {
  els.taskId.value = "";
  els.taskTitle.value = "";
  els.taskDescription.value = "";
  els.taskStatus.value = "todo";
  els.taskPriority.value = "medium";
  els.taskDueDate.value = "";
  els.taskSubmit.textContent = "Create task";
  els.editorTitle.textContent = "New task";
  els.taskMessage.textContent = "";
}

function taskPayload() {
  return {
    title: els.taskTitle.value,
    description: els.taskDescription.value,
    status: els.taskStatus.value,
    priority: els.taskPriority.value,
    dueDate: els.taskDueDate.value
  };
}

function formatDate(value) {
  if (!value) return "No due date";
  const [year, month, day] = value.split("-");
  return `${month}/${day}/${year}`;
}

function isDueSoon(task) {
  if (!task.dueDate || task.status === "done") return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${task.dueDate}T00:00:00`);
  const diff = due - today;
  return diff >= 0 && diff <= 1000 * 60 * 60 * 24 * 3;
}

function filteredTasks() {
  const query = state.search.trim().toLowerCase();
  return state.tasks.filter((task) => {
    const matchesFilter = state.filter === "all" || task.status === state.filter;
    const matchesSearch = !query ||
      task.title.toLowerCase().includes(query) ||
      task.description.toLowerCase().includes(query);
    return matchesFilter && matchesSearch;
  });
}

function updateSummary() {
  els.totalCount.textContent = state.tasks.length;
  els.doingCount.textContent = state.tasks.filter((task) => task.status === "doing").length;
  els.doneCount.textContent = state.tasks.filter((task) => task.status === "done").length;
  els.dueSoonCount.textContent = state.tasks.filter(isDueSoon).length;
}

function taskCard(task) {
  const article = document.createElement("article");
  article.className = "task-card";

  const title = document.createElement("h3");
  title.textContent = task.title;

  const description = document.createElement("p");
  description.textContent = task.description || "No description added.";

  const meta = document.createElement("div");
  meta.className = "task-meta";
  meta.innerHTML = `
    <span class="pill ${task.priority}">${task.priority}</span>
    <span class="pill">${formatDate(task.dueDate)}</span>
  `;

  const actions = document.createElement("div");
  actions.className = "task-actions";

  const editButton = document.createElement("button");
  editButton.className = "action-button";
  editButton.type = "button";
  editButton.textContent = "Edit";
  editButton.addEventListener("click", () => editTask(task));

  const nextButton = document.createElement("button");
  nextButton.className = "action-button";
  nextButton.type = "button";
  nextButton.textContent = task.status === "done" ? "Reopen" : "Move";
  nextButton.addEventListener("click", () => moveTask(task));

  const deleteButton = document.createElement("button");
  deleteButton.className = "action-button danger";
  deleteButton.type = "button";
  deleteButton.textContent = "Delete";
  deleteButton.addEventListener("click", () => deleteTask(task.id));

  actions.append(editButton, nextButton, deleteButton);
  article.append(title, description, meta, actions);
  return article;
}

function renderTasks() {
  updateSummary();
  els.taskColumns.innerHTML = "";

  ["todo", "doing", "done"].forEach((status) => {
    const columnTasks = filteredTasks().filter((task) => task.status === status);
    const column = document.createElement("section");
    column.className = "column";

    const heading = document.createElement("h2");
    heading.className = "column-title";
    heading.innerHTML = `<span>${labels[status]}</span><span>${columnTasks.length}</span>`;

    const list = document.createElement("div");
    list.className = "task-list";

    if (columnTasks.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No tasks here.";
      list.append(empty);
    } else {
      columnTasks.forEach((task) => list.append(taskCard(task)));
    }

    column.append(heading, list);
    els.taskColumns.append(column);
  });
}

function editTask(task) {
  els.taskId.value = task.id;
  els.taskTitle.value = task.title;
  els.taskDescription.value = task.description;
  els.taskStatus.value = task.status;
  els.taskPriority.value = task.priority;
  els.taskDueDate.value = task.dueDate || "";
  els.taskSubmit.textContent = "Update task";
  els.editorTitle.textContent = "Edit task";
  els.taskMessage.textContent = "";
  els.taskTitle.focus();
}

async function loadTasks() {
  const payload = await api("/api/tasks");
  state.tasks = payload.tasks;
  renderTasks();
}

async function moveTask(task) {
  const nextStatus = task.status === "todo" ? "doing" : task.status === "doing" ? "done" : "todo";
  await api(`/api/tasks/${task.id}`, {
    method: "PUT",
    body: JSON.stringify({ ...task, status: nextStatus })
  });
  await loadTasks();
}

async function deleteTask(id) {
  await api(`/api/tasks/${id}`, { method: "DELETE" });
  if (els.taskId.value === id) {
    resetTaskForm();
  }
  await loadTasks();
}

function connectEvents() {
  if (!window.EventSource || state.events || !state.token) return;

  state.events = new EventSource(`/api/events?token=${encodeURIComponent(state.token)}`);
  state.events.addEventListener("tasks-changed", () => {
    loadTasks().catch(() => {});
  });
  state.events.onerror = () => {
    state.events.close();
    state.events = null;
    setTimeout(connectEvents, 2500);
  };
}

document.querySelectorAll("[data-auth-mode]").forEach((button) => {
  button.addEventListener("click", () => setAuthMode(button.dataset.authMode));
});

document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    state.filter = button.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((item) => {
      item.classList.toggle("is-active", item === button);
    });
    renderTasks();
  });
});

els.authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  els.authMessage.textContent = "";

  try {
    const body = {
      name: els.nameInput.value,
      email: els.emailInput.value,
      password: els.passwordInput.value
    };
    const endpoint = state.authMode === "register" ? "/api/auth/register" : "/api/auth/login";
    const payload = await api(endpoint, { method: "POST", body: JSON.stringify(body) });
    saveSession(payload.token, payload.user);
    showDashboard();
    await loadTasks();
    connectEvents();
  } catch (error) {
    els.authMessage.textContent = error.message;
  }
});

els.taskForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  els.taskMessage.textContent = "";

  try {
    const id = els.taskId.value;
    const method = id ? "PUT" : "POST";
    const endpoint = id ? `/api/tasks/${id}` : "/api/tasks";
    await api(endpoint, { method, body: JSON.stringify(taskPayload()) });
    resetTaskForm();
    await loadTasks();
  } catch (error) {
    els.taskMessage.textContent = error.message;
  }
});

els.clearFormButton.addEventListener("click", resetTaskForm);
els.logoutButton.addEventListener("click", clearSession);
els.searchInput.addEventListener("input", (event) => {
  state.search = event.target.value;
  renderTasks();
});

async function boot() {
  setAuthMode("login");
  if (!state.token) {
    showAuth();
    return;
  }

  try {
    const payload = await api("/api/auth/me");
    state.user = payload.user;
    showDashboard();
    await loadTasks();
    connectEvents();
  } catch {
    clearSession();
  }
}

boot();
