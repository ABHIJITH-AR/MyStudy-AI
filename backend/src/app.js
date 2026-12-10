import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import mongoose from 'mongoose';
import { env, aiConfigured, mailConfigured } from './config/env.js';
import { errorHandler, notFound } from './middleware/error.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import dashboardRoutes from './routes/dashboard.js';
import subjectRoutes from './routes/subjects.js';
import noteRoutes from './routes/notes.js';
import taskRoutes from './routes/tasks.js';
import studySessionRoutes from './routes/studySessions.js';
import chatRoutes from './routes/chat.js';
import aiRoutes from './routes/ai.js';
import syllabusRoutes from './routes/syllabus.js';
import questionBankRoutes from './routes/questionBank.js';
import pyqRoutes from './routes/pyq.js';
import revisionRoutes from './routes/revisions.js';
import searchRoutes from './routes/search.js';
import backupRoutes from './routes/backups.js';
import notificationRoutes from './routes/notifications.js';
import contactRoutes from './routes/contact.js';
import stickyNoteRoutes from './routes/stickyNotes.js';
import materialRoutes from './routes/materials.js';
import quizRoutes from './routes/quizzes.js';
import flashcardRoutes from './routes/flashcards.js';
import plannerRoutes from './routes/planner.js';
import analyticsRoutes from './routes/analytics.js';
import settingsRoutes from './routes/settings.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(here, '../../frontend');
const katexDir = path.resolve(here, '../../node_modules/katex/dist');

export const app = express();

app.disable('x-powered-by');
// Behind a reverse proxy, trust the proxy hop(s) so rate limiting uses real client IPs instead of
// one shared proxy address. Defaults to 1 hop in production; see TRUST_PROXY in config/env.js.
app.set('trust proxy', env.TRUST_PROXY);
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://cdn.jsdelivr.net'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", 'https://cdn.jsdelivr.net'],
        objectSrc: ["'none'"],
        frameSrc: ["'self'", 'blob:'],
        workerSrc: ["'self'", 'blob:'],
        mediaSrc: ["'self'", 'data:', 'blob:']
      }
    }
  })
);
app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
if (!env.isTest) app.use(morgan('dev'));

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    aiConfigured,
    mailConfigured,
    timestamp: new Date().toISOString()
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/subjects', subjectRoutes);
app.use('/api/notes', noteRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/study-sessions', studySessionRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/syllabus', syllabusRoutes);
app.use('/api/question-bank', questionBankRoutes);
app.use('/api/pyq', pyqRoutes);
app.use('/api/revision', revisionRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/backups', backupRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/sticky-notes', stickyNoteRoutes);
app.use('/api/materials', materialRoutes);
app.use('/api/quizzes', quizRoutes);
app.use('/api/flashcards', flashcardRoutes);
app.use('/api/planner', plannerRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/settings', settingsRoutes);

app.use('/api', notFound);

app.use('/vendor/katex', express.static(katexDir, { maxAge: env.isProd ? '30d' : 0 }));
app.use(express.static(frontendDir, { extensions: ['html'], maxAge: env.isProd ? '1h' : 0 }));
app.get('/app', (req, res) => res.redirect('/app/dashboard.html'));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  if (req.path.includes('.')) return next();
  return res.sendFile(path.join(frontendDir, '404.html'));
});

app.use(errorHandler);
