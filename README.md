# MyStudy AI

> An AI-powered study workspace for students — understand concepts, practise actively, and track progress in one place.

**Live app:** https://mystudy-ai.onrender.com

MyStudy AI brings an AI tutor together with the everyday tools a student needs: subjects and syllabus tracking, notes, study materials, quizzes, flashcards, question papers, viva practice, a planner and progress analytics. It works for any subject or exam — school, college, engineering, competitive exams or self-learning — because subjects, modules and topics are all user-defined.

It is a single installable web app (PWA): the Express backend serves both the API and the vanilla JavaScript frontend from one origin, and AI keys stay on the server. The interface and AI tutor support **English** and **Malayalam**.

## Features

- **AI Tutor Chat** — conversation history, code blocks, PDF/image attachments and LaTeX/KaTeX math rendering.
- **AI study tools** — answer evaluator, question paper generator, step-by-step math solver, diagram generator, viva practice and revision planner.
- **Study workspace** — subjects with modules and topics, syllabus progress, rich notes, sticky notes and file materials (PDF, image, Word, PowerPoint, text).
- **Active practice** — timed quizzes with explanations, spaced-repetition flashcards, question bank and previous-year papers.
- **Planning & insight** — tasks, study sessions, daily goals and streaks, analytics with weak-topic signals, global search, notifications and data backup.
- **Accounts** — email/password auth, email verification, password reset, refresh-token sessions, themes and a responsive, installable PWA with offline fallback.

## Built with

| Layer | Technology |
| --- | --- |
| Backend | Node.js (ESM), Express 4, Mongoose 8, Zod, JWT, Multer |
| Database | MongoDB (local or Atlas) with GridFS for file storage |
| AI | Google Gemini API (server-side only) |
| Frontend | Vanilla JS (ES modules), HTML, CSS, Service Worker |
| Math | KaTeX |
| Email | Nodemailer over SMTP (optional) |
