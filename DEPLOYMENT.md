# Manual Deployment Guide

This project is ready to upload to GitHub and deploy on Vercel.

## Final files to upload

Upload these files and folders to your GitHub repository:

```text
api/index.js
public/app.js
public/index.html
public/styles.css
.gitignore
DEPLOYMENT.md
README.md
package.json
server.js
vercel.json
```

Do not upload:

```text
work/
outputs/
node_modules/
.vercel/
```

## Create the GitHub repository

1. Open https://github.com/new
2. Repository name: `task-management-application`
3. Visibility: Public
4. Do not add a README, license, or `.gitignore` on GitHub because this project already has them.
5. Click **Create repository**.

Your repository link will look like:

```text
https://github.com/YOUR_USERNAME/task-management-application
```

## Upload files to GitHub in the browser

1. Open your new empty repository.
2. Click **uploading an existing file**.
3. Drag in the final files and folders listed above.
4. Commit message: `Initial task management app`
5. Click **Commit changes**.

## Deploy on Vercel

1. Open https://vercel.com/new
2. Import your GitHub repository.
3. Use these settings:

```text
Framework Preset: Other
Build Command: leave empty
Output Directory: leave empty
Install Command: npm install
Root Directory: ./
```

4. Open **Environment Variables** and add:

```text
TOKEN_SECRET=change-this-to-a-long-random-secret
```

5. Click **Deploy**.
6. When deployment finishes, Vercel will show your public URL.

Your Vercel URL will look like:

```text
https://task-management-application.vercel.app
```

## Deploy on Render instead

Render is also possible, but Vercel is simpler for this project. If you use Render:

1. Open https://dashboard.render.com
2. Click **New +** then **Web Service**.
3. Connect your GitHub repository.
4. Use these settings:

```text
Environment: Node
Build Command: npm install
Start Command: npm start
```

5. Add this environment variable:

```text
TOKEN_SECRET=change-this-to-a-long-random-secret
```

6. Click **Create Web Service**.

## Important note

The app uses local JSON file storage. This is fine for learning and demos. For production, connect a hosted database such as PostgreSQL, MongoDB Atlas, Supabase, or Neon so task data survives redeploys and server restarts.
