import { z } from 'zod';

const stringArray = (Schema) => ({ type: 'ARRAY', items: { type: 'STRING' }, ...Schema });

export const evaluationGeminiSchema = {
  type: 'OBJECT',
  properties: {
    marksObtained: { type: 'NUMBER', description: 'Marks awarded, between 0 and the maximum marks.' },
    accuracy: { type: 'NUMBER', description: 'Accuracy percentage from 0 to 100.' },
    correctPoints: stringArray({ description: 'Points the student answered correctly.' }),
    missingPoints: stringArray({ description: 'Important points missing from the student answer.' }),
    mistakes: stringArray({ description: 'Factual or conceptual mistakes in the answer.' }),
    suggestions: stringArray({ description: 'Actionable improvement suggestions.' }),
    idealAnswer: { type: 'STRING', description: 'A model exam answer.' }
  },
  required: ['marksObtained', 'accuracy', 'correctPoints', 'missingPoints', 'mistakes', 'suggestions', 'idealAnswer']
};

export const evaluationResultSchema = z.object({
  marksObtained: z.coerce.number().min(0),
  accuracy: z.coerce.number().min(0).max(100),
  correctPoints: z.array(z.string()).default([]),
  missingPoints: z.array(z.string()).default([]),
  mistakes: z.array(z.string()).default([]),
  suggestions: z.array(z.string()).default([]),
  idealAnswer: z.string().default('')
});

export const questionPaperGeminiSchema = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    instructions: { type: 'ARRAY', items: { type: 'STRING' } },
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          number: { type: 'INTEGER' },
          type: { type: 'STRING' },
          question: { type: 'STRING' },
          options: { type: 'ARRAY', items: { type: 'STRING' } },
          marks: { type: 'NUMBER' },
          answer: { type: 'STRING' }
        },
        required: ['number', 'type', 'question', 'options', 'marks', 'answer']
      }
    },
    markDistribution: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING' },
          count: { type: 'INTEGER' },
          marks: { type: 'NUMBER' }
        },
        required: ['type', 'count', 'marks']
      }
    }
  },
  required: ['title', 'instructions', 'questions', 'markDistribution']
};

export const questionPaperResultSchema = z.object({
  title: z.string().default(''),
  instructions: z.array(z.string()).default([]),
  questions: z
    .array(
      z.object({
        number: z.coerce.number(),
        type: z.string(),
        question: z.string(),
        options: z.array(z.string()).default([]),
        marks: z.coerce.number(),
        answer: z.string().default('')
      })
    )
    .min(1),
  markDistribution: z
    .array(
      z.object({
        type: z.string(),
        count: z.coerce.number(),
        marks: z.coerce.number()
      })
    )
    .default([])
});

export const assignmentGeminiSchema = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    outline: { type: 'ARRAY', items: { type: 'STRING' } },
    introduction: { type: 'STRING' },
    sections: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          heading: { type: 'STRING' },
          body: { type: 'STRING' }
        },
        required: ['heading', 'body']
      }
    },
    conclusion: { type: 'STRING' },
    references: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          citation: { type: 'STRING' },
          note: { type: 'STRING' }
        },
        required: ['citation', 'note']
      }
    }
  },
  required: ['title', 'outline', 'introduction', 'sections', 'conclusion', 'references']
};

export const assignmentResultSchema = z.object({
  title: z.string().default(''),
  outline: z.array(z.string()).default([]),
  introduction: z.string().default(''),
  sections: z
    .array(z.object({ heading: z.string(), body: z.string() }))
    .default([]),
  conclusion: z.string().default(''),
  references: z
    .array(z.object({ citation: z.string(), note: z.string().default('') }))
    .default([])
});

export const mathGeminiSchema = {
  type: 'OBJECT',
  properties: {
    steps: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          explanation: { type: 'STRING' },
          latex: { type: 'STRING' }
        },
        required: ['title', 'explanation', 'latex']
      }
    },
    formulasUsed: { type: 'ARRAY', items: { type: 'STRING' } },
    finalAnswer: { type: 'STRING' },
    latexAnswer: { type: 'STRING' }
  },
  required: ['steps', 'formulasUsed', 'finalAnswer', 'latexAnswer']
};

export const mathResultSchema = z.object({
  steps: z.array(
    z.object({
      title: z.string().default(''),
      explanation: z.string().default(''),
      latex: z.string().default('')
    })
  ),
  formulasUsed: z.array(z.string()).default([]),
  finalAnswer: z.string().default(''),
  latexAnswer: z.string().default('')
});

export const diagramGeminiSchema = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    mermaid: { type: 'STRING', description: 'Valid Mermaid diagram source code without markdown fences.' },
    explanation: { type: 'STRING' }
  },
  required: ['title', 'mermaid', 'explanation']
};

export const diagramResultSchema = z.object({
  title: z.string().default(''),
  mermaid: z.string().min(3),
  explanation: z.string().default('')
});

export const vivaQuestionsGeminiSchema = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING' },
          expectedAnswer: { type: 'STRING' }
        },
        required: ['question', 'expectedAnswer']
      }
    }
  },
  required: ['questions']
};

export const vivaQuestionsResultSchema = z.object({
  questions: z
    .array(z.object({ question: z.string(), expectedAnswer: z.string().default('') }))
    .min(1)
});

export const vivaEvaluationGeminiSchema = {
  type: 'OBJECT',
  properties: {
    results: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          index: { type: 'INTEGER' },
          score: { type: 'NUMBER' },
          maxScore: { type: 'NUMBER' },
          feedback: { type: 'STRING' },
          correctPoints: { type: 'ARRAY', items: { type: 'STRING' } },
          missingPoints: { type: 'ARRAY', items: { type: 'STRING' } },
          correctAnswer: { type: 'STRING' }
        },
        required: ['index', 'score', 'maxScore', 'feedback', 'correctPoints', 'missingPoints', 'correctAnswer']
      }
    },
    overallFeedback: { type: 'STRING' }
  },
  required: ['results', 'overallFeedback']
};

export const vivaEvaluationResultSchema = z.object({
  results: z.array(
    z.object({
      index: z.coerce.number(),
      score: z.coerce.number(),
      maxScore: z.coerce.number().default(10),
      feedback: z.string().default(''),
      correctPoints: z.array(z.string()).default([]),
      missingPoints: z.array(z.string()).default([]),
      correctAnswer: z.string().default('')
    })
  ),
  overallFeedback: z.string().default('')
});

export const syllabusGeminiSchema = {
  type: 'OBJECT',
  properties: {
    subjectCode: { type: 'STRING' },
    subjectName: { type: 'STRING' },
    modules: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          number: { type: 'STRING' },
          title: { type: 'STRING' },
          topics: { type: 'ARRAY', items: { type: 'STRING' } }
        },
        required: ['number', 'title', 'topics']
      }
    },
    outcomes: { type: 'ARRAY', items: { type: 'STRING' } }
  },
  required: ['subjectCode', 'subjectName', 'modules', 'outcomes']
};

export const syllabusResultSchema = z.object({
  subjectCode: z.string().default(''),
  subjectName: z.string().default(''),
  modules: z
    .array(
      z.object({
        number: z.string().default(''),
        title: z.string(),
        topics: z.array(z.string()).default([])
      })
    )
    .default([]),
  outcomes: z.array(z.string()).default([])
});
