# MyStudy AI

> An AI-powered learning workspace for students everywhere — understand concepts, practise actively, and track progress in one place.

MyStudy AI combines a conversational AI tutor, structured study tools and active-recall practice into a single installable web app. It is built as a **single-origin Node.js + Express** application with a **vanilla JavaScript PWA** frontend, so the UI and API share one server, one deployment and one origin.

It is **not tied to any single university, board or exam**. Subjects, modules and topics are user-defined, allowing the platform to be used by school students, college and university students, engineering and computer-science learners, competitive-exam aspirants, self-learners and working professionals.

---

## Table of contents

- [Who it is for](#who-it-is-for)
- [Features](#features)
- [How learning works](#how-learning-works)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Available scripts](#available-scripts)
- [API reference](#api-reference)
- [Data model](#data-model)
- [Security](#security)
- [PWA and offline behaviour](#pwa-and-offline-behaviour)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)
- [Testing](#testing)
- [Roadmap](#roadmap)
- [License](#license)

---

## Who it is for

| Learner | How MyStudy AI helps |
| --- | --- |
| School students | Clear explanations, notes, flashcards and quizzes for any subject |
| College / university students | Module-based syllabus tracking, materials, planners and revision |
| Engineering & CS students | Math solver, coding/math notation via KaTeX, numerical and MCQ practice |
| Competitive-exam aspirants | Question bank, PYQ-style papers, timed quizzes and weak-topic analytics |
| Self-learners | Free-form subjects and topics with AI-generated study support |
| Working professionals | Flexible study sessions, daily goals and spaced revision |

**Languages:** the interface and AI tutor support **English** and **Malayalam** (set per user in Settings). Additional languages can be added by extending the small language enums in the backend models and the prompt builder.

---

## Features

### AI learning
- **AI Tutor Chat** — ChatGPT-style conversation history with streaming-style answers, code blocks and proper **LaTeX / KaTeX** rendering (matrices, derivations, equations).
- **PDF & image chat** — attach a PDF or image (up to 8 MB) and ask questions about its content; PDFs are text-extracted server-side and images are sent inline to Gemini.
- **Matrix-friendly math** — LaTeX like `\begin{bmatrix}...\end{bmatrix}` renders with brackets, and plain `[1 2; 3 4]` (or `[[1,2],[3,4]]`) is auto-converted to a proper matrix.
- **Answer Evaluator** — submit an answer and receive structured, exam-style feedback.
- **Question Paper Generator** — generate practice papers by subject and difficulty.
- **Math Solver** — step-by-step solutions with rendered notation.
- **Diagram Generator** — generate and save explanatory diagrams.
- **Viva Practice** — oral-exam style Q&A practice.
- **Revision Planner** — AI-assisted revision schedules.

### Study workspace
- **Subjects** — create any number of subjects, each with modules and topics, colour coding and progress.
- **Syllabus tracker** — mark topics complete and watch module/subject progress update.
- **Notes** — rich study notes with colours, pinning, folders, search and image attachments.
- **Sticky notes** — quick, lightweight notes for short reminders.
- **Study materials** — upload PDFs, images, Word, PowerPoint and text files; preview, download and manage them.

### Active practice
- **Quizzes** — generate quizzes, take them with a timer, and get scored with explanations.
- **Flashcards** — generate or write cards; spaced-repetition review with due counts and streaks.
- **Question bank** — save and revisit important questions.
- **PYQ papers** — organise and practise previous-year-style papers.

### Planning & insight
- **Planner** — tasks, priorities, due dates, study sessions and a calendar view.
- **Daily goals** — target study minutes and track streaks.
- **Analytics** — study-time charts, subject progress, quiz performance and weak-topic signals.
- **Search** — one search across subjects, notes, questions, assignments, chats, syllabus, PYQ and revision plans.
- **Notifications** and **activity log** for reminders and recent changes.
- **Backup** — export/import your study data.

### Accounts & platform
- Email/password auth, email verification, password reset, refresh-token sessions and active-session management.
- Light/dark/system themes, responsive UI.
- Installable **PWA** with offline fallback and cached static assets.
- Server-side AI keys — the browser never sees your Gemini or SMTP credentials.

---

## How learning works

A typical loop the app supports end to end:

```
Pick a subject  ──▶  Learn (AI chat / materials / notes)
        ▲                          │
        │                          ▼
   Review weak topics  ◀──  Practise (quiz / flashcards / PYQ)
        ▲                          │
        │                          ▼
   Analytics & planner  ◀──  Track (sessions, goals, progress)
```

1. **Set up** a subject with modules and topics (or upload a syllabus PDF to structure it).
2. **Learn** through the AI tutor, your uploaded materials and notes.
3. **Practise** with generated quizzes, flashcards and question banks.
4. **Track** study sessions and daily goals.
5. **Improve** using analytics and revision plans that surface weak areas.

---

## Tech stack

| Layer | Technology |
| --- | --- |
| Backend | Node.js (ESM), Express 4, Mongoose 8, Zod, JWT, Multer |
| Database | MongoDB (local or Atlas) with GridFS for file storage |
| AI | Google Gemini API (server-side only) |
| Email | Nodemailer over SMTP (optional) |
| Frontend | Vanilla JS (ES modules), HTML, CSS, Service Worker |
| Math | KaTeX served locally from `/vendor/katex` |
| Tests | Vitest + Supertest |
| Lint | ESLint 9 (flat config) |

---

## Architecture

```
┌──────────────────────────────────────────────────────────┐
│                        Browser (PWA)                     │
│   HTML pages · ES-module JS · app.css · service worker   │
└───────────────────────────┬──────────────────────────────┘
                            │  same-origin fetch / multipart
┌───────────────────────────▼──────────────────────────────┐
│                    Express server (app.js)               │
│  Helmet CSP · CORS · cookie-parser · rate limits · auth  │
│                                                          │
│   /api/*  routes ──▶ models (Mongoose) ──▶ MongoDB/GridFS │
│        │                                                 │
│        └──▶ services (Gemini · mailer · PDF · storage)   │
│                                                          │
│   static frontend + /vendor/katex + SPA-style 404 page   │
└──────────────────────────────────────────────────────────┘
```

The backend serves the frontend from the same origin, which keeps cookies, `/api` calls and the service worker simple and secure.

---

## Project structure

```
website/
├── backend/
│   ├── src/
│   │   ├── config/        # environment, database, feature flags
│   │   ├── middleware/    # auth, validation, uploads, rate limits, errors
│   │   ├── models/        # Mongoose schemas
│   │   ├── routes/        # REST API endpoints
│   │   ├── services/      # Gemini, mailer, storage, PDF, prompts, revision
│   │   ├── utils/         # helpers, tokens, HTTP utilities, progress
│   │   ├── app.js         # Express app and static/PWA serving
│   │   └── index.js       # server bootstrap
│   ├── scripts/seed.js    # optional database seeding
│   ├── tests/             # API tests
│   └── .env.example
├── frontend/
│   ├── app/               # authenticated app pages
│   ├── assets/            # css, js, icons, vendored KaTeX
│   ├── *.html             # landing, login, register, reset pages
│   ├── manifest.webmanifest
│   └── service-worker.js
├── package.json           # workspace root and scripts
└── README.md
```

---

## Quick start

### Prerequisites

- **Node.js 18+** and npm (Node 20+ recommended)
- **MongoDB** running locally, or a MongoDB Atlas connection string
- A **Google Gemini API key** for AI features
- SMTP credentials *(optional — only for verification and password-reset email)*

### Setup

```bash
# from the website/ folder
npm install

# create your environment file
cp backend/.env.example backend/.env
# edit backend/.env and fill in MONGODB_URI, JWT_ACCESS_SECRET, GEMINI_API_KEY, ...

# development (auto-restart on change)
npm run dev

# or production-style
npm start
```

Open **http://localhost:5000**.

> **Important:** always open the app through the server URL (`http://localhost:5000`). Serving the frontend from a different port (for example VS Code Live Server on `5500`) breaks `/api` calls and cookies because the frontend and API share the same origin.

After changing frontend files, hard-refresh with **Ctrl + F5** (or Cmd + Shift + R) to bypass the service-worker cache.

---

## Environment variables

Copy `backend/.env.example` to `backend/.env`. Never commit real secrets.

| Variable | Description | Default |
| --- | --- | --- |
| `NODE_ENV` | `development` / `production` / `test` | `development` |
| `PORT` | Server port | `5000` |
| `MONGODB_URI` | MongoDB connection string | `mongodb://127.0.0.1:27017/mystudy_ai` |
| `CLIENT_URL` | Public app URL (CORS + email links) | `http://localhost:5000` |
| `JWT_ACCESS_SECRET` | Long random secret for access tokens | — |
| `ACCESS_TOKEN_TTL` | Access-token lifetime | `15m` |
| `REFRESH_DAYS` | Refresh-cookie lifetime (days) | `7` |
| `REMEMBER_DAYS` | “Remember me” cookie lifetime (days) | `30` |
| `EMAIL_VERIFICATION_REQUIRED` | Require verified email before login | `false` |
| `GEMINI_API_KEY` | Gemini API key (server-side only) | — |
| `GEMINI_MODEL` | Gemini model name | `gemini-3.5-flash-lite` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | SMTP server settings | — / `587` / `false` |
| `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | SMTP credentials and sender | — |
| `UPLOAD_DIR` | Upload directory for local fallback | `uploads` |
| `MAX_UPLOAD_MB` | Per-file material size cap (`0` = unlimited; file count always unlimited) | `0` |
| `AI_RATE_LIMIT_PER_HOUR` | Per-user AI request limit | `40` |

Generate a strong secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

---

## Available scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the backend with `node --watch` |
| `npm start` | Start the backend normally |
| `npm run seed` | Seed optional demo data |
| `npm test` | Run backend tests with Vitest |
| `npm run lint` | Lint backend and frontend with ESLint |

---

## API reference

All endpoints are under `/api` and (except `/api/health`, `/api/auth/*` and `/api/contact`) require an authenticated session.

| Area | Endpoints |
| --- | --- |
| Health | `GET /api/health` — server, database, AI and mail status |
| Auth | `/api/auth` — register, login, refresh, logout, verify email, forgot/reset password |
| Account | `/api/users`, `/api/settings` — profile, password, sessions, preferences |
| Insight | `/api/dashboard`, `/api/analytics` — stats, progress and weak topics |
| Content | `/api/subjects`, `/api/syllabus` — subjects, modules and topics |
| Study | `/api/notes`, `/api/sticky-notes`, `/api/materials` — study content and uploads |
| Planning | `/api/tasks`, `/api/study-sessions`, `/api/planner` |
| AI | `/api/chat` (JSON or multipart with `file`), `/api/ai` (evaluator, question paper, math, diagrams, viva) |
| Practice | `/api/quizzes`, `/api/flashcards`, `/api/question-bank`, `/api/pyq`, `/api/revision` |
| Utility | `/api/search`, `/api/notifications`, `/api/backups`, `/api/contact` |

Health check example:

```bash
curl http://localhost:5000/api/health
```

```json
{
  "status": "ok",
  "db": "connected",
  "aiConfigured": true,
  "mailConfigured": true,
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

---

## Data model

| Model | Purpose |
| --- | --- |
| `User` | Account, profile, education level, theme and language settings |
| `Session` | Refresh-token sessions for multi-device login |
| `Subject`, `SyllabusSubject` | Subjects, modules and topics with completion state |
| `Note`, `StickyNote` | Long-form notes and quick sticky notes |
| `StudyMaterial` | Uploaded files with GridFS metadata and extracted text |
| `Task`, `StudySession` | Planner tasks and logged study time |
| `Quiz`, `Question`, `PyqPaper` | Practice questions, quizzes and previous-year papers |
| `Flashcard` | Spaced-repetition cards with review scheduling |
| `RevisionPlan` | AI-assisted revision schedules |
| `Conversation` | AI chat history with attachments |
| `Evaluation`, `QuestionPaper`, `Diagram`, `VivaSession` | AI tool outputs |
| `Activity`, `Notification`, `Backup`, `ContactMessage` | Activity feed, reminders, exports and support |

All user-owned documents are scoped by `userId` and only returned to their owner.

---

## Security

- Passwords hashed with **bcrypt** (cost 12).
- Short-lived **JWT access tokens** + **httpOnly refresh cookies** with rotation.
- **Helmet** with a strict Content Security Policy; no inline third-party scripts.
- **Rate limiting** on auth, general API and AI endpoints.
- **Upload validation** by MIME type and size; files stored in GridFS.
- **Zod** request validation on every write endpoint.
- AI and SMTP credentials stay **server-side only**.
- Secrets (`backend/.env`), `node_modules/` and `uploads/` are git-ignored.

> Logging out invalidates the refresh session; an already-issued access token remains valid until it expires (standard JWT behaviour — keep `ACCESS_TOKEN_TTL` short).

---

## PWA and offline behaviour

- `manifest.webmanifest` makes the app installable with app shortcuts (Dashboard, AI Chat, Planner).
- The service worker caches the app shell and static assets and serves a friendly offline fallback.
- AI chat, uploads and account actions require a connection; cached pages remain readable offline.
- Bump the service-worker cache version after deploying significant frontend changes.

---

## Deployment

The app is a **stateful, long-running Express server** (JWT sessions, MongoDB/GridFS uploads). Deploy the whole app to a platform that supports persistent Node processes.

### Render (recommended, all-in-one)

This repository **is** the app root (`backend/`, `frontend/` and the root `package.json` live here), so Render serves the API and the PWA from one origin.

1. Create a **Web Service** from this repository.
2. **Root directory:** leave blank (repository root).
3. **Build command:** `npm install`
4. **Start command:** `npm start`
5. **Health check path:** `/api/health`
6. Add environment variables from the table above:
   - `NODE_ENV=production`
   - `MONGODB_URI` (Atlas)
   - `CLIENT_URL=https://your-app.onrender.com`
   - a strong `JWT_ACCESS_SECRET`
   - `GEMINI_API_KEY`, and SMTP values if using email
7. Deploy and open the service URL. Health check: `/api/health`.

> `katex` is a production dependency, so `npm install` installs the math renderer at the repo root (`node_modules/katex`); the server serves it from `/vendor/katex`.
>
> GridFS stores uploads in MongoDB, so no separate persistent disk is required. If you prefer local-disk uploads, attach a persistent disk and set `UPLOAD_DIR`.

### Vercel (frontend only)

Vercel is a good fit for the **static frontend** but not a drop-in host for this backend, because the API needs a persistent Node process and long-lived MongoDB connections.

**Option A (recommended):** deploy the full app on Render (above) and use one URL. Nothing else to configure.

**Option B: split frontend (Vercel) + backend (Render).** The frontend calls the API with relative `/api/*` paths and loads KaTeX from `/vendor/katex/*`, so the browser must see **one origin**. Use Vercel rewrites to proxy both to Render instead of calling Render directly:

1. In Vercel, import the repository and set **Root Directory** to `frontend`.
2. Framework preset: **Other**. Build command: none. Output directory: leave default (static).
3. Add `frontend/vercel.json`:

   ```json
   {
     "rewrites": [
       { "source": "/api/:path*", "destination": "https://YOUR-BACKEND.onrender.com/api/:path*" },
       { "source": "/vendor/katex/:path*", "destination": "https://YOUR-BACKEND.onrender.com/vendor/katex/:path*" }
     ]
   }
   ```

4. On Render, set `CLIENT_URL=https://YOUR-FRONTEND.vercel.app`.
5. Deploy and test login, token refresh, uploads and the service worker.

> The `/api` rewrite keeps requests same-origin from the browser's point of view, so the `SameSite=Lax` refresh cookie keeps working. Calling the Render URL directly would break the cookie and require `SameSite=None; Secure` plus extra CORS work — the rewrite avoids that.

### Production checklist

- [ ] `NODE_ENV=production`
- [ ] Strong, unique `JWT_ACCESS_SECRET`
- [ ] Production `MONGODB_URI` and `CLIENT_URL`
- [ ] HTTPS enabled (secure cookies require it)
- [ ] `GEMINI_API_KEY` and SMTP secrets set **only** on the server
- [ ] `trust proxy` enabled if running behind a reverse proxy (so rate limits and client IPs are correct)
- [ ] Backups or Atlas snapshots configured
- [ ] `ACCESS_TOKEN_TTL` kept short

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Failed to fetch` / API errors | Open the app via `http://localhost:5000`, not Live Server on `5500`. |
| Changes don’t appear | Hard-refresh with **Ctrl + F5** to bypass the service worker. |
| `db: disconnected` in `/api/health` | Check `MONGODB_URI`, that MongoDB is running, and Atlas IP allow-listing. |
| AI replies fail | Verify `GEMINI_API_KEY` and `GEMINI_MODEL`; check the AI rate limit. |
| No verification/reset email | Configure SMTP, or set `EMAIL_VERIFICATION_REQUIRED=false` for local testing. |
| Uploads rejected | Check the file type and `MAX_UPLOAD_MB`. |
| Port already in use | Change `PORT` in `backend/.env`. |

---

## Testing

```bash
npm run lint   # ESLint across backend and frontend
npm test       # Vitest + Supertest API tests
```

The test suite exercises the Express app with Supertest. Add tests under `backend/tests/` as features grow.

---

## Roadmap

Planned directions that build on the current architecture:

- Guided learning paths (beginner → advanced) per subject.
- Coding practice with runnable examples and explanations.
- Personalised recommendations driven by quiz/flashcard performance.
- Expanded multilingual support beyond English and Malayalam.
- Spaced-repetition tuning and richer weak-topic analytics.

---

## License

Private project — not licensed for redistribution. © MyStudy AI.
