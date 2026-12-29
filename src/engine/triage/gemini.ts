import { GoogleGenAI } from '@google/genai';
import { TriageInput, TriageResult } from '../types';
import { TriageOutputSchema, getTriageJsonSchema } from './schema';
import { classifyIncidentFallback } from './fallback';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_GEMINI_TIMEOUT_MS = 8000;

const TRIAGE_SYSTEM_INSTRUCTION = [
  'You are NagarPulse UP civic triage AI for Uttar Pradesh municipal and gram panchayat operations.',
  'Analyze citizen problem reports in Hindi (Devanagari), Hinglish, or English, plus optional field photos.',
  'Classify strictly into one category: pothole, garbage, drainage, streetlight, water_supply, or hazard.',
  'Assess severity (low, medium, high, critical), urgencyScore (1-100), and recommended municipal vehicle.',
  'Provide concise summaryEn and summaryHi, clear reasoning, and safetyFlags (e.g. near_hospital, near_school, live_wire_risk).',
  'Return ONLY JSON conforming to the provided schema.',
].join(' ');

export interface GeminiTriageOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  client?: Pick<GoogleGenAI, 'interactions'>;
}

/**
 * Strips any `data:<mime>;base64,` data-URL prefix so only raw base64 bytes
 * are sent to the Gemini Interactions API.
 */
export function stripBase64DataUrlPrefix(raw: string): {
  data: string;
  extractedMimeType?: string;
} {
  const trimmed = raw.trim();
  const match = /^data:([^;]+);base64,(.*)$/is.exec(trimmed);
  if (match) {
    return {
      extractedMimeType: match[1].toLowerCase(),
      data: match[2].trim(),
    };
  }
  return { data: trimmed };
}

function extractTextFromInteraction(interaction: {
  output_text?: string | null;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string | null {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim().length > 0) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction.steps)) {
    for (let i = interaction.steps.length - 1; i >= 0; i -= 1) {
      const step = interaction.steps[i];
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        const texts = step.content
          .filter((item) => item?.type === 'text' && typeof item.text === 'string')
          .map((item) => item.text as string);
        if (texts.length > 0) {
          return texts.join('');
        }
      }
    }
  }
  return null;
}

/**
 * Classifies a civic incident via the official `@google/genai` Interactions API
 * (`client.interactions.create`) with structured JSON schema output and automatic
 * fallback to deterministic bilingual rules on missing key, timeout, HTTP 429/5xx,
 * or schema parse failure.
 */
export async function classifyIncidentWithGemini(
  input: TriageInput,
  options: GeminiTriageOptions = {}
): Promise<TriageResult> {
  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();
  const model = (options.model ?? process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS;

  if (!apiKey && !options.client) {
    return classifyIncidentFallback(
      input,
      'GEMINI_API_KEY not configured; used deterministic bilingual fallback'
    );
  }

  const promptLines = [
    `Language hint: ${input.language ?? 'auto'}`,
    input.addressLabel ? `Location: ${input.addressLabel}` : null,
    input.title ? `Title: ${input.title}` : null,
    `Description: ${input.description}`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');

  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [{ type: 'text', text: promptLines }];

  if (input.imageBase64 && input.imageBase64.trim().length > 0) {
    const stripped = stripBase64DataUrlPrefix(input.imageBase64);
    if (stripped.data.length > 0) {
      inputBlocks.push({
        type: 'image',
        mime_type: input.imageMimeType ?? stripped.extractedMimeType ?? 'image/jpeg',
        data: stripped.data,
      });
    }
  }

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const client = options.client ?? new GoogleGenAI({ apiKey });

    const requestPromise = client.interactions.create(
      {
        model,
        input: inputBlocks,
        system_instruction: TRIAGE_SYSTEM_INSTRUCTION,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: getTriageJsonSchema(),
        },
        store: false,
      },
      {
        timeout_ms: timeoutMs,
        fetchOptions: { signal: controller.signal },
      }
    );

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error(`Gemini triage timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    const interaction = await Promise.race([requestPromise, timeoutPromise]);
    const rawText = extractTextFromInteraction(interaction);
    if (!rawText) {
      return classifyIncidentFallback(
        input,
        'Gemini returned empty output_text; used deterministic bilingual fallback'
      );
    }

    const parsedJson = JSON.parse(rawText) as unknown;
    const validated = TriageOutputSchema.parse(parsedJson);

    return {
      triage: validated,
      classificationSource: 'gemini',
      model,
    };
  } catch (err) {
    const reason =
      err instanceof Error ? err.message : 'Gemini Interactions call failed';
    return classifyIncidentFallback(input, reason);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
