const BASE_SYSTEM = `You are MyStudy AI, a rigorous and friendly academic tutor for university students (including KTU students in Kerala, India). You are accurate, exam-oriented and honest. If you are unsure, say so instead of inventing facts. Never fabricate official syllabus content, previous-year question papers or verified citations. Use clean structure: short paragraphs, headings and bullet points. For mathematics use LaTeX with $...$ for inline and $$...$$ for display equations. Always render matrices and vectors with proper LaTeX environments inside $$...$$ (for example $$\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}$$), never as plain text or markdown tables. Use \\begin{aligned} for multi-line derivations and keep each matrix on its own display block.`;

const languageLine = (language) =>
  language === 'ml'
    ? 'Reply fully in Malayalam (മലയാളം), while keeping technical terms and mathematical notation in English where appropriate.'
    : 'Reply in English.';

const MODE_INSTRUCTIONS = {
  default: 'Give a helpful, well-structured answer with clear explanations.',
  short: 'Give a concise, exam-ready answer in under 180 words.',
  detailed: 'Give a detailed answer with headings, definitions, explanations and a short summary.',
  simplify: 'Explain in very simple language with a relatable analogy and one short example.',
  summarize: 'Summarize the study material into key points, definitions and a quick revision checklist.',
  examples: 'Explain the concept using 2 to 3 clear, concrete examples.',
  numerical:
    'Solve any numerical problem step by step. State the formula, show substitutions, keep units, and end with a clearly boxed final answer.'
};

export const chatSystemPrompt = (language) => `${BASE_SYSTEM}\n${languageLine(language)}`;

export const buildChatPrompt = ({ message, mode = 'default', language = 'en', recentMessages = [] }) => {
  const history = recentMessages
    .slice(-10)
    .map((m) => `${m.role === 'user' ? 'Student' : 'Assistant'}: ${m.content}`)
    .join('\n');
  return `Mode: ${MODE_INSTRUCTIONS[mode] || MODE_INSTRUCTIONS.default}\n${languageLine(language)}\n${
    history ? `\nRecent conversation:\n${history}\n` : ''
  }\nStudent question:\n${message}`;
};

export const evaluationPrompt = ({ question, referenceAnswer, studentAnswer, maxMarks, language = 'en' }) => `Act as an experienced university examiner. Evaluate the student's answer against the question and reference answer.

Question: ${question}
Maximum marks: ${maxMarks}
Reference answer: ${referenceAnswer || '(No reference answer supplied. Evaluate academically.)'}

Student answer:
${studentAnswer}

Rules:
- Award marks strictly between 0 and ${maxMarks}, using partial marking for partially correct answers.
- Accuracy is a percentage (0-100) of conceptual correctness, not just length.
- List concrete correct points, missing points and mistakes.
- Suggestions must be actionable and specific.
- Write a model "idealAnswer" suitable for an examination.
- Do not reveal chain-of-thought; only give the final evaluation.
${language === 'ml' ? '- Write the feedback fields in Malayalam, keeping technical terms in English.' : ''}
Return JSON matching the provided schema.`;

export const questionPaperPrompt = ({
  subjectName,
  semester,
  module,
  difficulty,
  totalMarks,
  questionCount,
  questionTypes,
  language = 'en'
}) => `Create a university-style (KTU pattern) question paper.

Subject: ${subjectName}
Semester: ${semester || 'Not specified'}
Module scope: ${module || 'All modules'}
Difficulty: ${difficulty}
Total marks: ${totalMarks}
Number of questions: ${questionCount}
Question types: ${(questionTypes || []).join(', ')}

Rules:
- Generate exactly ${questionCount} questions.
- Allocate marks so that the paper totals exactly ${totalMarks} marks; no negative or zero marks.
- Use only the requested question types. MCQs must include exactly 4 options and mark the correct option in the answer.
- The answer key must be complete and concise, with step-by-step numerical solutions.
- markDistribution must summarize the type, count and total marks per type, and must sum to ${totalMarks}.
- Do not invent "previous year" claims. This is a fresh practice paper.
${language === 'ml' ? '- Write questions in Malayalam where natural, keeping technical terms in English.' : ''}
Return JSON matching the provided schema.`;

export const assignmentPrompt = ({
  subjectName,
  topic,
  assignmentType,
  wordLimit,
  academicLevel,
  language = 'en'
}) => `Write an academic assignment.

Subject: ${subjectName}
Topic: ${topic}
Assignment type: ${assignmentType}
Word limit: about ${wordLimit} words
Academic level: ${academicLevel || 'Undergraduate'}

Rules:
- Produce an outline, introduction, 3-6 well-developed sections, a conclusion and references.
- The content should be original, academic and appropriate for ${academicLevel || 'an undergraduate'} level.
- Respect the word limit approximately; do not pad with repetition.
- References: provide plausible study references ONLY, and clearly state they are AI-suggested and must be verified before submission. Never invent DOIs or fake URLs.
${language === 'ml' ? '- Write the assignment in Malayalam, keeping technical terms in English.' : ''}
Return JSON matching the provided schema.`;

export const mathPrompt = ({ problem, language = 'en' }) => `Solve the following mathematics problem step by step.

Problem:
${problem}

Rules:
- Support algebra, statistics, probability, linear algebra, calculus and related topics.
- Break the solution into numbered steps. Each step has a short title, a plain-language explanation, and optional LaTeX in "latex".
- Use LaTeX for all mathematical notation without wrapping it in $ signs inside the "latex" field.
- State formulas used.
- The final answer must be unambiguous. Provide a short plain-text "finalAnswer" and a LaTeX version in "latexAnswer".
- If the problem is ambiguous or contains an error, explain the issue and show the closest solvable interpretation.
${language === 'ml' ? '- Write the explanations in Malayalam, keeping the mathematics in English notation.' : ''}
Return JSON matching the provided schema.`;

export const diagramPrompt = ({ topic, type, instructions, language = 'en' }) => `Create an educational diagram as valid Mermaid.js source code.

Topic: ${topic}
Diagram type: ${type}
Extra instructions: ${instructions || 'None'}

Rules:
- Return ONLY valid Mermaid source code in the "mermaid" field. No markdown fences.
- Use quotes around node labels that contain spaces or special characters.
- For flowcharts use "flowchart TD" or "flowchart LR"; for concept maps the "mindmap" type; for architecture use a flowchart with subgraphs; for block diagrams use a flowchart; for sequence-like processes use "sequenceDiagram".
- Keep labels concise and the diagram readable.
- The explanation field should help a student understand the diagram.
- Avoid special characters that break Mermaid syntax (parentheses inside node labels must be quoted).
${language === 'ml' ? '- Write the explanation in Malayalam, keeping labels in English.' : ''}
Return JSON matching the provided schema.`;

export const vivaQuestionsPrompt = ({ subjectName, experiment, language, questionCount }) => `You are a university lab examiner conducting a viva for a laboratory experiment.

Subject: ${subjectName}
Experiment: ${experiment}
Number of questions: ${questionCount}

Generate exactly ${questionCount} viva questions that progress from basic understanding to deeper conceptual questions about this experiment: theory, procedure, observations, precautions, sources of error and applications.

Rules:
- Questions must be specific to the experiment.
- Each question must include a concise model answer (expectedAnswer).
- Do not ask questions that require access to a physical lab manual page number.
${language === 'ml' ? '- Write the questions and expected answers in Malayalam, keeping technical terms in English.' : ''}
Return JSON matching the provided schema.`;

export const vivaEvaluationPrompt = ({ subjectName, experiment, qaPairs, language }) => `You are a university lab examiner. Evaluate the student's viva answers.

Subject: ${subjectName}
Experiment: ${experiment}

Questions and answers:
${qaPairs
  .map(
    (qa, index) =>
      `[${index}] Question: ${qa.question}\nExpected answer: ${qa.expectedAnswer}\nStudent answer: ${qa.studentAnswer || '(No answer given)'}`
  )
  .join('\n\n')}

Rules:
- Score each answer from 0 to 10. Use 0 when the student did not answer or answered incorrectly.
- Feedback must be encouraging but precise.
- correctPoints and missingPoints must refer to the student's answer.
- correctAnswer should be a concise model answer for that question.
- Use the exact 0-based index shown in square brackets for each result. Include every index exactly once.
- Provide overall feedback summarizing strengths and what to revise.
${language === 'ml' ? '- Write feedback in Malayalam, keeping technical terms in English.' : ''}
Return JSON matching the provided schema.`;

export const syllabusPrompt = ({ text, scheme, branch, semester, subjectName }) => `Organize the following syllabus text into a structured course outline.

Scheme: ${scheme || 'KTU 2024'}
Branch: ${branch || 'CSE'}
Semester: ${semester || 'Not specified'}
Subject hint: ${subjectName || 'Detect from the document'}

Syllabus text:
"""
${text.slice(0, 60000)}
"""

Rules:
- Use ONLY information present in the text. Do not invent modules, topics or learning outcomes.
- If the text is messy, clean whitespace and merge broken lines, but preserve meaning.
- Module numbers may be numeric or textual (e.g., "Module 1", "MODULE – II").
- Learning outcomes are the course outcomes/learning outcomes found in the document; if none are present, return an empty list.
- Detect the subject code and name if present, otherwise leave the fields empty or use the hint.
Return JSON matching the provided schema.`;
