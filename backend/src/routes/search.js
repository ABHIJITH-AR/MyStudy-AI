import express from 'express';
import { Subject } from '../models/Subject.js';
import { Note } from '../models/Note.js';
import { Question } from '../models/Question.js';
import { Assignment } from '../models/Assignment.js';
import { Conversation } from '../models/Conversation.js';
import { SyllabusSubject } from '../models/SyllabusSubject.js';
import { PyqPaper } from '../models/PyqPaper.js';
import { RevisionPlan } from '../models/RevisionPlan.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/http.js';
import { escapeRegex } from '../utils/helpers.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.json({ groups: [], total: 0 });

    const regex = new RegExp(escapeRegex(q), 'i');
    const userId = req.user._id;

    const [subjects, notes, questions, assignments, conversations, syllabus, pyqs, plans, moduleSubjects] =
      await Promise.all([
        Subject.find({ userId, $or: [{ name: regex }, { description: regex }] })
          .select('name description semester color')
          .limit(6)
          .lean(),
        Note.find({ userId, $or: [{ title: regex }, { content: regex }] })
          .select('title content subjectId updatedAt')
          .limit(8)
          .lean(),
        Question.find({ userId, $or: [{ question: regex }, { answer: regex }, { moduleName: regex }] })
          .select('question moduleName type difficulty subjectId')
          .limit(8)
          .lean(),
        Assignment.find({
          userId,
          $or: [{ topic: regex }, { subjectName: regex }, { 'content.introduction': regex }]
        })
          .select('topic subjectName type updatedAt')
          .limit(6)
          .lean(),
        Conversation.find({ userId, $or: [{ title: regex }, { 'messages.content': regex }] })
          .select('title messages updatedAt')
          .limit(6)
          .lean(),
        SyllabusSubject.find({
          userId,
          $or: [
            { name: regex },
            { code: regex },
            { 'modules.title': regex },
            { 'modules.topics.title': regex },
            { outcomes: regex }
          ]
        })
          .select('name code semester modules')
          .limit(6)
          .lean(),
        PyqPaper.find({ userId, $or: [{ subjectName: regex }, { examName: regex }, { year: regex }] })
          .select('subjectName year examName')
          .limit(6)
          .lean(),
        RevisionPlan.find({ userId, $or: [{ title: regex }, { 'items.subjectName': regex }, { 'items.moduleName': regex }] })
          .select('title examDate items')
          .limit(5)
          .lean(),
        Subject.find({ userId, $or: [{ 'modules.name': regex }, { 'modules.topics.title': regex }] })
          .select('name modules color')
          .limit(6)
          .lean()
      ]);

    const moduleMatches = [];
    moduleSubjects.forEach((subject) => {
      (subject.modules || []).forEach((module) => {
        const moduleHit = regex.test(module.name || '');
        const topicHit = (module.topics || []).find((topic) => regex.test(topic.title || ''));
        if (moduleHit || topicHit) {
          moduleMatches.push({
            id: `${subject._id}-${module._id}`,
            title: module.name,
            subtitle: `${subject.name}${topicHit ? ` • Matches topic: ${topicHit.title}` : ''}`,
            link: `/app/subjects.html?id=${subject._id}`,
            color: subject.color
          });
        }
      });
    });

    const groups = [
      {
        type: 'subjects',
        label: 'Subjects',
        items: subjects.map((subject) => ({
          id: String(subject._id),
          title: subject.name,
          subtitle: [subject.semester, subject.description].filter(Boolean).join(' • ').slice(0, 140),
          link: `/app/subjects.html?id=${subject._id}`,
          color: subject.color
        }))
      },
      {
        type: 'modules',
        label: 'Modules',
        items: moduleMatches.slice(0, 8)
      },
      {
        type: 'notes',
        label: 'Notes',
        items: notes.map((note) => ({
          id: String(note._id),
          title: note.title || 'Untitled note',
          subtitle: (note.content || '').replace(/\s+/g, ' ').slice(0, 140),
          link: '/app/notes.html',
          meta: note.updatedAt
        }))
      },
      {
        type: 'questions',
        label: 'Questions',
        items: questions.map((question) => ({
          id: String(question._id),
          title: (question.question || '').slice(0, 160),
          subtitle: [question.type, question.difficulty, question.moduleName].filter(Boolean).join(' • '),
          link: '/app/question-bank.html'
        }))
      },
      {
        type: 'assignments',
        label: 'Assignments',
        items: assignments.map((assignment) => ({
          id: String(assignment._id),
          title: assignment.topic,
          subtitle: `${assignment.subjectName} • ${assignment.type}`,
          link: `/app/question-paper.html`
        }))
      },
      {
        type: 'chats',
        label: 'Chat history',
        items: conversations.map((conversation) => {
          const matching = (conversation.messages || []).find((message) => regex.test(message.content || ''));
          return {
            id: String(conversation._id),
            title: conversation.title,
            subtitle: (matching?.content || conversation.messages?.at?.(-1)?.content || '')
              .replace(/\s+/g, ' ')
              .slice(0, 140),
            link: `/app/chat.html?id=${conversation._id}`
          };
        })
      },
      {
        type: 'syllabus',
        label: 'Syllabus',
        items: syllabus.map((subject) => ({
          id: String(subject._id),
          title: subject.name,
          subtitle: [subject.code, subject.semester].filter(Boolean).join(' • '),
          link: `/app/syllabus.html?id=${subject._id}`
        }))
      },
      {
        type: 'pyq',
        label: 'Previous year papers',
        items: pyqs.map((paper) => ({
          id: String(paper._id),
          title: `${paper.subjectName} — ${paper.year}`,
          subtitle: paper.examName || 'Question paper',
          link: '/app/pyq.html'
        }))
      },
      {
        type: 'revision',
        label: 'Revision plans',
        items: plans.map((plan) => ({
          id: String(plan._id),
          title: plan.title,
          subtitle: `Exam: ${new Date(plan.examDate).toLocaleDateString()}`,
          link: '/app/revision.html'
        }))
      }
    ].filter((group) => group.items.length > 0);

    const total = groups.reduce((sum, group) => sum + group.items.length, 0);
    res.json({ groups, total, query: q });
  })
);

export default router;
