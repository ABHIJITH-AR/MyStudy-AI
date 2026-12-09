import { connectDB, disconnectDB } from '../src/config/db.js';
import { KTU_META } from '../src/config/ktu.js';
import { User } from '../src/models/User.js';
import { Session } from '../src/models/Session.js';
import { Subject } from '../src/models/Subject.js';
import { Note } from '../src/models/Note.js';
import { Task } from '../src/models/Task.js';
import { StudySession } from '../src/models/StudySession.js';
import { RevisionPlan } from '../src/models/RevisionPlan.js';
import { Conversation } from '../src/models/Conversation.js';
import { Evaluation } from '../src/models/Evaluation.js';
import { QuestionPaper } from '../src/models/QuestionPaper.js';
import { Question } from '../src/models/Question.js';
import { PyqPaper } from '../src/models/PyqPaper.js';
import { SyllabusSubject } from '../src/models/SyllabusSubject.js';
import { VivaSession } from '../src/models/VivaSession.js';
import { Assignment } from '../src/models/Assignment.js';
import { Diagram } from '../src/models/Diagram.js';
import { Backup } from '../src/models/Backup.js';
import { Activity } from '../src/models/Activity.js';
import { Notification } from '../src/models/Notification.js';
import { ContactMessage } from '../src/models/ContactMessage.js';

const models = [
  User,
  Session,
  Subject,
  Note,
  Task,
  StudySession,
  RevisionPlan,
  Conversation,
  Evaluation,
  QuestionPaper,
  Question,
  PyqPaper,
  SyllabusSubject,
  VivaSession,
  Assignment,
  Diagram,
  Backup,
  Activity,
  Notification,
  ContactMessage
];

const run = async () => {
  await connectDB();
  for (const model of models) {
    await model.init();
  }
  // eslint-disable-next-line no-console
  console.log('[seed] Database indexes are ready.');
  // eslint-disable-next-line no-console
  console.log('[seed] KTU structure available to the app:');
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(KTU_META, null, 2));
  // eslint-disable-next-line no-console
  console.log(
    '[seed] No accounts or demo study data were created. Register normally through the website. Official KTU subjects/syllabus must be uploaded or added manually.'
  );
  await disconnectDB();
};

run().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('[seed] Failed:', error);
  process.exit(1);
});
