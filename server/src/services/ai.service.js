import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const ROUNDS = [
  ['aptitude', 'Aptitude & Logical reasoning (written test)'],
  ['gd', 'Group Discussion'],
  ['hr', 'HR Interview'],
];

export const aiEnabled = () => Boolean(env.gemini.apiKey);

const INSTRUCTIONS = `You write short evaluator remarks for a one-day assessment internship run by ${env.org.name}, an IT training institute in Kerala, India.
Students are college students. The assessment measures their current level in three rounds; there is NO pass or fail and no grade.
For each student you get the marks per round and the maximum for each round.
Write 2 or 3 sentences (under 320 characters) per student, in plain professional English, addressed about the student in the third person ("The student ...", "Shows ...").
- Name the strongest round and what it suggests, then the weakest round and one concrete way to improve it.
- Be honest but encouraging. Never say pass, fail, grade, rank, or compare with other students.
- Base everything only on the marks given; do not invent facts, names, courses or behaviour.
- Vary the wording between students.
Round with no marks: say it was not assessed only if relevant.
Return JSON only.`;

/**
 * items: [{ id, marks: { aptitude, gd, hr } }] (numbers or null), maxMarks: { aptitude, gd, hr }.
 * Only marks are sent to the AI: no names, phone numbers or other personal details.
 * Returns Map(id -> remark text).
 */
export async function generateRemarks(items, maxMarks, { commonRemarks } = {}) {
  if (!aiEnabled()) throw new ApiError(503, 'AI remarks are not set up. Add GEMINI_API_KEY to the server settings.');

  const lines = items.map((it, i) => {
    const parts = ROUNDS.map(([k, label]) => {
      const m = it.marks[k];
      return typeof m === 'number' ? `${label}: ${m}/${maxMarks[k]} (${Math.round((m / maxMarks[k]) * 100)}%)` : `${label}: not assessed`;
    });
    return `Student ${i + 1}: ${parts.join('; ')}`;
  });
  const context = commonRemarks ? `\nThe evaluators' note about the whole batch (for context, don't repeat it): ${commonRemarks.slice(0, 500)}` : '';

  const body = {
    systemInstruction: { parts: [{ text: INSTRUCTIONS }] },
    contents: [{ role: 'user', parts: [{ text: `${lines.join('\n')}${context}` }] }],
    generationConfig: {
      temperature: 0.8,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { student: { type: 'INTEGER' }, remark: { type: 'STRING' } },
          required: ['student', 'remark'],
        },
      },
    },
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.gemini.model)}:generateContent`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.gemini.apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });
  } catch (err) {
    throw new ApiError(502, err?.name === 'TimeoutError' ? 'The AI took too long to answer. Try fewer students at once.' : 'Could not reach the AI service. Try again.');
  }
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    console.error('Gemini error', res.status, detail?.error?.status, detail?.error?.message);
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      throw new ApiError(502, 'The AI service refused the request: check that GEMINI_API_KEY is a valid Gemini API key.');
    }
    if (res.status === 404) throw new ApiError(502, `The AI model "${env.gemini.model}" was not found: set GEMINI_MODEL to an available model.`);
    if (res.status === 429) throw new ApiError(429, 'The AI usage limit was reached. Wait a minute and try again.');
    throw new ApiError(502, 'The AI service had a problem. Try again in a moment.');
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  let rows;
  try {
    rows = JSON.parse(text);
  } catch {
    throw new ApiError(502, 'The AI gave an answer that could not be read. Try again.');
  }
  const out = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const it = items[Number(r?.student) - 1];
    const remark = typeof r?.remark === 'string' ? r.remark.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
    if (it && remark) out.set(it.id, remark);
  }
  return out;
}
