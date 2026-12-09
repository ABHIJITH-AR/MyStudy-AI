<p align="center">
  <img src="frontend/assets/icons/logo.jpeg" alt="MyStudy AI logo" width="110" />
</p>

<h1 align="center">MyStudy AI</h1>

<p align="center">A study workspace for students.</p>

![MyStudy AI preview](docs/preview.png)

A study workspace for students. It combines an AI tutor with subjects and syllabus tracking, notes, study materials, quizzes, flashcards, question papers, viva practice, a planner and progress analytics. Subjects, modules and topics are user-defined. The interface and AI tutor support English and Malayalam.

The Express backend serves both the API and the vanilla JavaScript frontend from one origin. AI keys stay on the server. The frontend is an installable PWA with an offline fallback.

## Structure

```
website/
├─ backend/
│  ├─ src/
│  │  ├─ index.js            server entry: connect DB, start listening
│  │  ├─ app.js              express app: security, CORS, routes, static files
│  │  ├─ config/
│  │  │  ├─ env.js           environment variables
│  │  │  ├─ db.js            MongoDB connection
│  │  │  └─ ktu.js           KTU syllabus codes
│  │  ├─ models/             mongoose schemas
│  │  ├─ routes/             one router per feature area
│  │  ├─ middleware/         auth, uploads, validation, rate limits, errors
│  │  ├─ services/           Gemini, prompts, GridFS, mail, backups, revision
│  │  └─ utils/              tokens, HTTP errors, progress, helpers
│  ├─ scripts/seed.js        optional demo data
│  ├─ tests/app.test.js      API tests
│  └─ package.json           backend dependencies and scripts
├─ frontend/
│  ├─ index.html             landing page
│  ├─ login.html             sign in
│  ├─ register.html          create account
│  ├─ verify-email.html      email verification
│  ├─ forgot-password.html   request password reset
│  ├─ reset-password.html    set a new password
│  ├─ app/                   signed-in pages
│  ├─ assets/
│  │  ├─ css/app.css         shared styles and themes
│  │  ├─ js/api.js           fetch wrapper, token refresh, session helpers
│  │  ├─ js/layout.js        sidebar, navigation, notifications
│  │  ├─ js/ui.js            shared UI components
│  │  ├─ js/pages/           one script per page
│  │  └─ icons/logo.jpeg     app icon
│  ├─ service-worker.js      offline cache and fallback
│  ├─ manifest.webmanifest   PWA metadata
│  ├─ offline.html           offline fallback page
│  └─ 404.html               not-found page
├─ package.json              workspace root
├─ eslint.config.js          ESLint flat config
└─ README.md
```

## Backend

- Models: users and sessions, subjects and syllabus, notes and sticky notes, study materials, tasks and study sessions, quizzes and flashcards, questions and papers, revisions, notifications, backups, contact messages and AI results.
- Routes: auth, users, settings, dashboard, analytics, subjects, syllabus, notes, sticky notes, materials, tasks, study sessions, planner, chat, AI tools, quizzes, flashcards, question bank, PYQ, revision, search, notifications, backups and contact.
- Services: Gemini calls and prompt schemas, PDF text extraction, GridFS storage, SMTP mail, backup import/export, revision scheduling and activity logging.
- Middleware: authentication, request validation, uploads, rate limits and one JSON error handler.

## Frontend

- Pages are HTML shells that load a matching module from `assets/js/pages/`.
- `api.js` wraps fetch, attaches the access token, retries after a token refresh and caches the user.
- `layout.js` and `ui.js` build the shared shell: sidebar, themes, toasts, modals and notifications.
- The service worker caches the app shell and static assets for offline reading.
- KaTeX renders math in AI answers. Diagrams use Mermaid from a CDN.

## Stack

- Backend: Node.js (ESM), Express 4, Mongoose 8, Zod, JWT, Multer
- Database: MongoDB with GridFS for uploaded files
- AI: Google Gemini API (server-side only)
- Frontend: vanilla JS (ES modules), HTML, CSS, service worker
- Math: KaTeX
- Email: Nodemailer over SMTP (optional)
- Tests and lint: Vitest, Supertest, ESLint
