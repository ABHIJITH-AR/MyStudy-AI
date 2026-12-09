# MyStudy AI

> An AI-powered study workspace for students — understand concepts, practise actively, and track progress in one place.

MyStudy AI combines an AI tutor with the everyday tools a student needs: subjects and syllabus tracking, notes, study materials, quizzes, flashcards, question papers, viva practice, a planner and progress analytics. Subjects, modules and topics are user-defined, so it works for any subject or exam. The interface and AI tutor support **English** and **Malayalam**.

It is a single-origin application: an Express backend serves both the API and the vanilla JavaScript frontend, and all AI keys stay on the server. The frontend is an installable PWA with an offline fallback.

## Project structure

```
website/
├─ backend/
│  ├─ src/
│  │  ├─ index.js            # Server entry point (connect DB, start listening)
│  │  ├─ app.js              # Express app: security, CORS, routes, static frontend
│  │  ├─ config/
│  │  │  ├─ env.js           # Reads and validates environment variables
│  │  │  ├─ db.js            # MongoDB connection
│  │  │  └─ ktu.js           # KTU syllabus code helpers
│  │  ├─ models/             # Mongoose schemas (User, Session, Subject, Note, Quiz…)
│  │  ├─ routes/             # One router per feature area (auth, notes, ai, quizzes…)
│  │  ├─ middleware/
│  │  │  ├─ auth.js          # JWT session guard
│  │  │  ├─ upload.js        # Multer storage and file filters
│  │  │  ├─ validate.js      # Zod request validation
│  │  │  ├─ rateLimits.js    # API and AI rate limiting
│  │  │  └─ error.js         # Central error handling
│  │  ├─ services/           # Gemini AI, prompts/schemas, GridFS storage, mailer,
│  │  │                      # backups, revision planner, activity log
│  │  └─ utils/              # Helpers: tokens, HTTP errors, progress, formatting
│  ├─ scripts/seed.js        # Optional demo-data seeding
│  ├─ tests/app.test.js      # Vitest + Supertest API tests
│  └─ package.json           # Backend dependencies and scripts
├─ frontend/
│  ├─ index.html             # Landing page
│  ├─ login.html             # Sign in
│  ├─ register.html          # Create account
│  ├─ verify-email.html      # Email verification
│  ├─ forgot-password.html   # Request password reset
│  ├─ reset-password.html    # Set a new password
│  ├─ app/                   # Signed-in pages (dashboard, notes, chat, planner…)
│  ├─ assets/
│  │  ├─ css/app.css         # Shared styles and themes
│  │  ├─ js/api.js           # Fetch wrapper, token refresh, session helpers
│  │  ├─ js/layout.js        # Sidebar, navigation, notifications
│  │  ├─ js/ui.js            # Shared UI components and helpers
│  │  ├─ js/pages/           # One script per page (dashboard.js, chat.js…)
│  │  └─ icons/logo.jpeg     # App icon and brand image
│  ├─ service-worker.js      # Offline cache and fallback
│  ├─ manifest.webmanifest   # PWA metadata
│  ├─ offline.html           # Offline fallback page
│  └─ 404.html               # Not-found page
├─ package.json              # Workspace root (backend workspace + KaTeX)
├─ eslint.config.js          # ESLint flat config
└─ README.md
```

## Backend

- **Models** describe every stored entity: users and sessions, subjects and syllabus, notes and sticky notes, study materials, tasks and study sessions, quizzes and flashcards, questions and papers, revisions, notifications, backups, contact messages and AI results.
- **Routes** expose one API area each under `/api/...` — auth, users, settings, dashboard, analytics, subjects, syllabus, notes, sticky notes, materials, tasks, study sessions, planner, chat, AI tools, quizzes, flashcards, question bank, PYQ, revision, search, notifications, backups and contact.
- **Services** hold the reusable logic: Google Gemini calls and prompt schemas, PDF text extraction, GridFS file storage, SMTP mail, backup export/import, revision scheduling and the activity log.
- **Middleware** handles authentication, request validation, uploads, rate limits and a single JSON error handler.

## Frontend

- **Pages** are plain HTML shells that load a matching ES module from `assets/js/pages/`.
- **`api.js`** wraps `fetch`, attaches the access token, retries after a token refresh and manages the cached user.
- **`layout.js`** and **`ui.js`** build the shared shell: sidebar, theme switching, toasts, modals and notifications.
- **Service worker** caches the app shell and static assets so previously loaded pages remain readable offline.
- **KaTeX** renders math in AI answers; diagrams use Mermaid loaded from a CDN.

## Built with

| Layer | Technology |
| --- | --- |
| Backend | Node.js (ESM), Express 4, Mongoose 8, Zod, JWT, Multer |
| Database | MongoDB with GridFS for uploaded files |
| AI | Google Gemini API (server-side only) |
| Frontend | Vanilla JS (ES modules), HTML, CSS, Service Worker |
| Math | KaTeX |
| Email | Nodemailer over SMTP (optional) |
| Tests / lint | Vitest, Supertest, ESLint |
