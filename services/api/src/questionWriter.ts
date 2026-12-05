import type { GoogleGenAI } from '@google/genai';
import { FOLLOW_UP_TOPICS, type FollowUpTopic, type Locale } from '@hachi/core';
import { z } from 'zod';

export interface QuestionRequest {
  topics: FollowUpTopic[];
  /** The language the staff-facing summary is written in. The question itself is always English. */
  staffLocale: Locale;
  /** Wordings already drafted and not wanted, so asking again gives something different. */
  avoid?: readonly string[];
}

export interface QuestionDraft {
  question: string;
  summary: string;
  /** What the request cost, for the monthly spend ledger. */
  usage?: { in: number; out: number };
}

/** Words a question for the call (F03). Whatever it returns is checked before anyone is shown it. */
export interface QuestionWriter {
  readonly model: string;
  write(input: QuestionRequest): Promise<QuestionDraft>;
}

export class QuestionWriterError extends Error {
  /** `usage` is what a reply that could not be used still cost, so it is charged all the same. */
  constructor(message: string, readonly retryable: boolean, readonly usage?: QuestionDraft['usage']) {
    super(message);
    this.name = 'QuestionWriterError';
  }
}

const STAFF_LANGUAGE: Record<Locale, string> = { ja: 'Japanese', en: 'English' };

/**
 * The only free text in this prompt is what the program wrote: the topics come from a closed list,
 * and neither the resident's name nor anything they said is included, so nothing a person typed
 * can steer what Hachi is later made to say.
 */
export function questionInstruction(input: QuestionRequest): string {
  const guides = input.topics.map((id) => `- ${FOLLOW_UP_TOPICS.find((t) => t.id === id)!.guide}`);
  return [
    'You write one short question for a friendly daily check-in phone call between Hachi, an AI assistant, and an older adult who lives in Japan and speaks English.',
    'Answer only with JSON that matches the schema.',
    '',
    'question:',
    '- One question, in plain, warm, simple English: one sentence of at most 20 words that can be answered in a few words.',
    '- It is about today or the last few days, and covers what is listed below. If more than one thing is listed, ask about them together in the one sentence.',
    ...guides,
    '- Use letters, spaces, commas, apostrophes and the question mark only: no digits, no quotation marks, no lists, no parentheses.',
    '- Never diagnose, name an illness or a condition, mention medicine, doctors or hospitals, or give advice.',
    '- Never mention speech, voice, memory, tests, scores, recordings, analysis, monitoring, the care team or staff, and never ask whether they are worried.',
    '- Do not start with a greeting and do not use the resident\'s name.',
    ...(input.avoid?.length ? ['', 'Do not repeat or closely copy any of these earlier drafts:', ...input.avoid.map((q) => `- ${q}`)] : []),
    '',
    `summary: one short sentence in ${STAFF_LANGUAGE[input.staffLocale]} for care staff, saying what the question is meant to find out. It is read by staff only and never said on the call.`,
  ].join('\n');
}

const draftSchema = z.object({ question: z.string().max(400), summary: z.string().max(600) });

const responseJsonSchema = {
  type: 'object',
  properties: { question: { type: 'string' }, summary: { type: 'string' } },
  required: ['question', 'summary'],
} as const;

/** One request must fail well inside the API's own request timeout, so that a retry has time to run. */
const REQUEST_TIMEOUT_MS = 15_000;

const retryable = (status: number | undefined) => status === undefined || status === 429 || status >= 500;

/** Gemini on Gemini Enterprise Agent Platform (Vertex AI), as the analyzer uses it. */
export class GeminiQuestionWriter implements QuestionWriter {
  constructor(
    private readonly ai: Pick<GoogleGenAI, 'models'>,
    readonly model: string,
  ) {}

  async write(input: QuestionRequest): Promise<QuestionDraft> {
    let text: string | undefined;
    let usage: QuestionDraft['usage'];
    try {
      const res = await this.ai.models.generateContent({
        model: this.model,
        contents: `Topics: ${input.topics.join(', ')}`,
        config: {
          systemInstruction: questionInstruction(input),
          responseMimeType: 'application/json',
          responseJsonSchema,
          // Some variety, so "Draft another" gives another wording.
          temperature: 0.7,
          abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        },
      });
      text = res.text;
      const u = res.usageMetadata;
      if (u) usage = { in: u.promptTokenCount ?? 0, out: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
    } catch (err) {
      throw new QuestionWriterError(`Gemini request failed: ${(err as Error).message}`, retryable((err as { status?: number }).status));
    }
    let json: unknown;
    try {
      json = JSON.parse(text ?? '');
    } catch {
      throw new QuestionWriterError('Gemini returned invalid JSON', true, usage);
    }
    const parsed = draftSchema.safeParse(json);
    if (!parsed.success) throw new QuestionWriterError('Gemini output does not match the schema', true, usage);
    return { ...parsed.data, ...(usage ? { usage } : {}) };
  }
}
