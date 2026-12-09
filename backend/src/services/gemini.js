import { env, aiConfigured } from '../config/env.js';
import { ApiError } from '../utils/http.js';

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

export class AiNotConfiguredError extends ApiError {
  constructor() {
    super(
      503,
      'AI features are not configured yet. Add a GEMINI_API_KEY to the server environment to enable them.',
      'AI_NOT_CONFIGURED'
    );
  }
}

export const aiStatus = () => ({
  configured: aiConfigured,
  model: aiConfigured ? env.GEMINI_MODEL : null
});

const callGemini = async ({ system, parts, temperature = 0.4, jsonSchema = null, maxOutputTokens = 8192 }) => {
  if (!aiConfigured) throw new AiNotConfiguredError();

  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature,
      maxOutputTokens,
      ...(jsonSchema ? { responseMimeType: 'application/json', responseSchema: jsonSchema } : {})
    }
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };

  const url = `${BASE_URL}/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch {
    throw new ApiError(502, 'Could not reach the AI provider. Please try again.', 'AI_PROVIDER_ERROR');
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const providerMessage = payload?.error?.message || `AI provider error (${response.status}).`;
    throw new ApiError(502, providerMessage, 'AI_PROVIDER_ERROR');
  }

  const candidate = payload?.candidates?.[0];
  if (!candidate) {
    const blockReason = payload?.promptFeedback?.blockReason;
    throw new ApiError(
      502,
      blockReason
        ? `The AI blocked this request (${blockReason}). Try rephrasing it.`
        : 'The AI returned an empty response. Please try again.',
      'AI_EMPTY_RESPONSE'
    );
  }

  const text = (candidate.content?.parts || [])
    .map((part) => part.text || '')
    .join('')
    .trim();

  if (!text) {
    throw new ApiError(502, 'The AI returned an empty response. Please try again.', 'AI_EMPTY_RESPONSE');
  }
  return text;
};

const toImageParts = (images = []) =>
  images.map((image) => ({
    inlineData: { mimeType: image.mimeType, data: image.data }
  }));

export const generateText = async ({ system, prompt, images = [], temperature = 0.5, maxOutputTokens = 4096 }) => {
  const parts = [...toImageParts(images), { text: prompt }];
  return callGemini({ system, parts, temperature, maxOutputTokens });
};

export const generateJson = async ({
  system,
  prompt,
  schema,
  validator,
  images = [],
  temperature = 0.3,
  retries = 1
}) => {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const finalPrompt =
      attempt === 0
        ? prompt
        : `${prompt}\n\nIMPORTANT: Your previous reply could not be parsed as JSON that matches the schema. Reply with ONLY valid JSON, without markdown fences or commentary.`;
    const text = await callGemini({
      system,
      parts: [...toImageParts(images), { text: finalPrompt }],
      temperature,
      jsonSchema: schema
    });
    try {
      const cleaned = text
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```\s*$/, '')
        .trim();
      const raw = JSON.parse(cleaned);
      const parsed = validator.safeParse(raw);
      if (!parsed.success) {
        throw new Error(parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '));
      }
      return parsed.data;
    } catch (error) {
      lastError = error;
    }
  }
  // eslint-disable-next-line no-console
  console.error('[ai] Invalid structured response:', lastError?.message);
  throw new ApiError(502, 'The AI response could not be read. Please try generating again.', 'AI_PARSE_ERROR');
};
