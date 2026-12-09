# MyStudy AI

An AI-powered study workspace for students — notes, flashcards, quizzes, syllabus tracking, planners and an AI tutor that can read PDFs and images. Built as a single-origin Node.js + Express app with a vanilla JavaScript PWA frontend.

## Features

- **AI Study Chat** — ChatGPT-style tutor with conversation history, PDF/image attachments (up to 8 MB), and proper LaTeX/KaTeX rendering for matrices and equations.
- **Notes & Sticky Notes** — rich study notes, pinning, colours, search and image attachments.
- **Study Materials** — upload PDFs, images, Word/PowerPoint and text files; preview and manage them.
- **Syllabus Tracker** — KTU-style modules and topics with progress tracking.
- **Quizzes & Flashcards** — generate practice sets, take quizzes, track scores.
- **Question Bank & PYQ** — saved questions and previous-year paper practice.
- **AI Tools** — evaluator, question-paper generator, math solver, diagram generator, revision planner, viva practice.
- **Planner & Analytics** — study sessions, tasks, calendar and progress insights.
- **Accounts** — email/password auth, email verification, password reset, sessions and activity log.
- **PWA** — installable, offline fallback and cached static assets.

## Tech stack

| Layer | Technology |
| --- | --- |
| Backend | Node.js (ESM), Express 4, Mongoose 8, Zod, JWT, Multer |
| Database | MongoDB (local or Atlas) |
| AI | Google Gemini API (server-side only) |
| Email | Nodemailer (SMTP; optional) |
| Frontend | Vanilla JS (ES modules), HTML, CSS, Service Worker |
| Math | KaTeX (served locally from `/vendor/katex`) |
| Tests | Vitest + Supertest |

## Project structure

```
website/
├── backend/
│   ├── src/
│   │   ├── config/        # env, database, KTU config
│   │   ├── middleware/    # auth, validation, uploads, rate limits, errors
│   │   ├── models/        # Mongoose schemas
│   │   ├── routes/        # REST API endpoints
│   │   ├── services/      # Gemini, mailer, storage, PDF, prompts
│   │   ├── utils/         # helpers, tokens, HTTP utilities
│   │   ├── app.js         # Express app
│   │   └── index.js       # server bootstrap
│   ├── scripts/seed.js    # database seeding
│   ├── tests/             # API tests
│   └── .env.example
├── frontend/
│   ├── app/               # authenticated app pages
│   ├── assets/            # css, js, logo
│   ├── *.html             # landing + auth pages
│   ├── manifest.webmanifest
│   └── service-worker.js
├── package.json
└── README.md
```

## Getting started

### Prerequisites

- Node.js 18+ and npm
- MongoDB running locally, or a MongoDB Atlas connection string
- A Google Gemini API key (for AI features)
- SMTP credentials (optional — only for verification/reset emails)

### Setup

```bash
# from the website/ folder
npm install

# create the environment file
cp backend/.env.example backend/.env
# then edit backend/.env with your values

# start in development (watch mode)
npm run dev

# or production-style
npm start
```

Open **http://localhost:5000**.

> Always open the app through the server URL (for example `http://localhost:5000`). Serving the frontend from a different port (such as VS Code Live Server on `5500`) will break `/api` calls because the frontend and API share the same origin.

### Environment variables

| Variable | Description |
| --- | --- |
| `NODE_ENV` | `development` / `production` / `test` |
| `PORT` | Server port (default `5000`) |
| `MONGODB_URI` | MongoDB connection string |
| `CLIENT_URL` | Public app URL used in emails and CORS |
| `JWT_ACCESS_SECRET` | Long random string used to sign access tokens |
| `ACCESS_TOKEN_TTL` | Access-token lifetime (default `15m`) |
| `REFRESH_DAYS` / `REMEMBER_DAYS` | Refresh-cookie lifetimes |
| `EMAIL_VERIFICATION_REQUIRED` | Require verified email before login (needs SMTP) |
| `GEMINI_API_KEY` | Gemini API key (server-side only) |
| `GEMINI_MODEL` | Gemini model name |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | SMTP server settings |
| `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | SMTP credentials and sender |
| `UPLOAD_DIR` | Upload directory (default `uploads`) |
| `MAX_UPLOAD_MB` | Max material upload size |
| `AI_RATE_LIMIT_PER_HOUR` | Per-user AI request limit |

`backend/.env` is git-ignored — never commit real secrets. Use `backend/.env.example` as the template.

## Available scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the backend with `node --watch` |
| `npm start` | Start the backend normally |
| `npm run seed` | Seed demo data |
| `npm test` | Run backend tests (Vitest) |
| `npm run lint` | Lint backend and frontend with ESLint |

## API overview

All endpoints are under `/api`.

- `GET /api/health` — server, database, AI and mail status
- `/api/auth` — register, login, refresh, logout, verify email, forgot/reset password
- `/api/users`, `/api/settings` — profile and preferences
- `/api/dashboard`, `/api/analytics` — stats and progress
- `/api/subjects`, `/api/syllabus` — subjects, modules and topics
- `/api/notes`, `/api/sticky-notes`, `/api/materials` — study content
- `/api/tasks`, `/api/study-sessions`, `/api/planner` — planning
- `/api/chat` — AI conversations (JSON or multipart with `file`)
- `/api/ai` — evaluator, question paper, math solver, diagrams, viva
- `/api/quizzes`, `/api/flashcards`, `/api/question-bank`, `/api/pyq`, `/api/revision`
- `/api/search`, `/api/notifications`, `/api/backups`, `/api/contact`

## Deployment notes

1. Set `NODE_ENV=production`, a strong `JWT_ACCESS_SECRET`, and the production `MONGODB_URI` / `CLIENT_URL`.
2. Serve the app over HTTPS — secure refresh cookies require it in production.
3. Make sure the `uploads/` directory (or your configured `UPLOAD_DIR`) is persistent.
4. Run behind a reverse proxy (Nginx, Caddy, etc.) that forwards to the Node port.
5. Keep `GEMINI_API_KEY` and SMTP credentials on the server only.

## Security

- Passwords hashed with bcrypt (cost 12).
- Short-lived JWT access tokens + httpOnly refresh cookies.
- Helmet with a strict Content Security Policy.
- Rate limiting on auth, general API and AI endpoints.
- Upload type/size validation.
- Secrets and uploads excluded from git.

---

Private project — not licensed for redistribution.
