# Taskflow

Taskflow is a full-stack task management web application for creating, updating, and tracking tasks.

## Features

- User registration and sign in
- Token-based protected API routes
- Create, read, update, and delete tasks
- Task status, priority, due date, and description fields
- Search and status filters
- Real-time task refresh with Server-Sent Events
- Responsive layout for desktop, tablet, and mobile screens
- Local JSON persistence in `work/task-data.json`

## Run the app

```bash
npm start
```

Then open:

```text
http://localhost:3000
```

## Project structure

```text
server.js          Backend API, authentication, static file server, live events
public/index.html  Application markup
public/styles.css  Responsive interface styling
public/app.js      Frontend state, API integration, and task interactions
work/task-data.json Local data store created automatically on first run
```

## API overview

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/tasks`
- `POST /api/tasks`
- `PUT /api/tasks/:id`
- `DELETE /api/tasks/:id`
- `GET /api/events`
