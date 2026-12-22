import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const ROUNDS = [
  ['aptitude', 'Aptitude & Logical reasoning (written test)'],
  ['gd', 'Group Discussion'],
  ['hr', 'HR Interview'],
];

export const aiEnabled = () => Boolean(env.gemini.apiKey);

// ------------------------------------------------------------------ which model, which endpoint

const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta';
// Keys from Vertex AI express mode work on this endpoint instead.
const VERTEX_EXPRESS = 'https://aiplatform.googleapis.com/v1/publishers/google/models';
// Tried on Vertex AI express mode, where models can't be listed with a key.
const VERTEX_FALLBACKS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash-001'];

const headers = () => ({ 'Content-Type': 'application/json', 'x-goog-api-key': env.gemini.apiKey });

/** Higher = better for short text: a stable "flash" model of the newest version. */
function modelScore(name) {
  const n = name.toLowerCase();
  const version = Number((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
  let score = version * 10;
  // Fast models first: a bigger model is slower and adds nothing for 3 sentences.
  if (n.includes('flash-lite')) score += 16;
  else if (n.includes('flash')) score += 15;
  else if (n.includes('pro')) score -= 5;
  if (/preview|exp|experimental/.test(n)) score -= 4;
  return score;
}

/** Models the key can use on the Gemini API, best first; null if the key isn't a Gemini API key. */
async function listGeminiModels() {
  const res = await fetch(`${GEMINI_API}/models?pageSize=1000`, { headers: headers(), signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    console.error('Gemini list models failed', res.status, detail?.error?.status, detail?.error?.message);
    return null;
  }
  const { models = [] } = await res.json();
  return models
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => String(m.name).replace(/^models\//, ''))
    .filter((n) => n.startsWith('gemini') && !/tts|image|audio|live|embed|vision|thinking|robotics|computer/.test(n))
    .sort((a, b) => modelScore(b) - modelScore(a));
}

/** [{ url, model }] to try in order. */
async function candidates() {
  const pinned = env.gemini.model;
  const out = [];
  const listed = await listGeminiModels().catch(() => null);
  if (pinned) out.push({ url: `${GEMINI_API}/models/${encodeURIComponent(pinned)}:generateContent`, model: pinned });
  for (const m of (listed || []).slice(0, 4)) {
    if (m !== pinned) out.push({ url: `${GEMINI_API}/models/${encodeURIComponent(m)}:generateContent`, model: m });
  }
  if (!listed || !listed.length) {
    for (const m of [pinned, ...VERTEX_FALLBACKS].filter(Boolean)) {
      out.push({ url: `${VERTEX_EXPRESS}/${encodeURIComponent(m)}:generateContent`, model: m, vertex: true });
    }
  }
  return out;
}

let working = null; // the endpoint that answered last time

/**
 * Short remarks need no "thinking", which newer models do by default and which makes them slow.
 * Gemini 2.x takes a token budget, Gemini 3 and later a level.
 */
function thinkingFor(model) {
  const version = Number((String(model).match(/gemini-(\d+)/) || [])[1] || 0);
  if (version >= 3) return /flash/.test(model) ? { thinkingLevel: 'minimal' } : { thinkingLevel: 'low' };
  if (version === 2 && /2\.5/.test(model)) return /pro/.test(model) ? { thinkingBudget: 128 } : { thinkingBudget: 0 };
  return null;
}

async function post(target, body, withThinking) {
  const thinking = withThinking ? thinkingFor(target.model) : null;
  const payload = thinking ? { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: thinking } } : body;
  const started = Date.now();
  const res = await fetch(target.url, { method: 'POST', headers: headers(), body: JSON.stringify(payload), signal: AbortSignal.timeout(40_000) });
  if (res.ok) console.log(`AI remarks: ${target.model} answered in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  return res;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BUSY = [500, 502, 503, 504]; // Google overloaded or failing for a moment

// The models to try, refreshed every 30 minutes (listing them costs a request).
let cached = { at: 0, list: null };
async function targets() {
  if (!cached.list || Date.now() - cached.at > 30 * 60 * 1000) cached = { at: Date.now(), list: await candidates() };
  // The model that answered last goes first; the others are backups when it is busy.
  return working ? [working, ...cached.list.filter((t) => t.url !== working.url)] : cached.list;
}

/** One model: a busy answer (503 "high demand") is retried after a short wait. */
async function tryTarget(target, body) {
  let res;
  // Every attempt counts against the key's quota (the free tier allows few a day): one retry only.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt) await sleep(2000);
    res = await post(target, body, target.thinking !== false);
    // Some models reject the thinking setting: ask again without it.
    if (res.status === 400 && target.thinking !== false && thinkingFor(target.model)) {
      const retry = await post(target, body, false);
      if (retry.ok || retry.status !== 400) {
        target.thinking = false;
        res = retry;
      }
    }
    if (!BUSY.includes(res.status)) return res;
    const detail = await res.json().catch(() => ({}));
    console.error('Gemini busy', target.model, res.status, detail?.error?.status, detail?.error?.message);
  }
  return res;
}

/** "Please retry in 1h53m35.9s." -> "about 1 h 54 min" */
function retryText(message = '') {
  const m = String(message).match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
  if (!m) return '';
  const mins = Number(m[1] || 0) * 60 + Number(m[2] || 0) + Math.ceil(Number(m[3] || 0) / 60);
  if (!mins) return 'in a minute';
  return `in about ${mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`}`;
}

async function callGemini(body) {
  const started = Date.now();
  const list = (await targets()).slice(0, 3);
  const tried = [];
  let lastStatus = 0;
  let quota = null; // 429 details
  for (const target of list) {
    if (Date.now() - started > 60_000) break; // the browser stops waiting soon: don't start another model
    let res;
    try {
      res = await tryTarget(target, body);
    } catch (err) {
      if (err?.name === 'TimeoutError') {
        console.error('Gemini timeout', target.model);
        lastStatus = 504;
        tried.push(target.model);
        continue; // slow model: try the next one
      }
      throw new ApiError(502, 'Could not reach the AI service. Try again.');
    }
    if (res.ok) {
      if (working?.url !== target.url) console.log(`AI remarks: using ${target.model}${target.vertex ? ' (Vertex AI express)' : ''}`);
      working = target;
      return res.json();
    }
    lastStatus = res.status;
    tried.push(target.model + (target.vertex ? ' (Vertex)' : ''));
    if (!BUSY.includes(res.status)) {
      const detail = await res.json().catch(() => ({}));
      console.error('Gemini error', target.model, res.status, detail?.error?.status, detail?.error?.message);
      if (res.status === 429) {
        quota = detail?.error?.message || '';
        // A daily limit: other models of the same key usually share it, so stop here.
        if (/per day|PerDay|free.?tier/i.test(quota)) break;
      }
    }
    // Busy, slow, over a per-minute limit, or wrong model for this key: try the next model.
  }
  if (quota !== null) {
    const when = retryText(quota);
    if (/per day|PerDay|free.?tier/i.test(quota)) {
      throw new ApiError(429, `Today's free Gemini limit is used up (the free tier allows only a few AI requests a day). It resets ${when || 'later today'}. To use it more, turn on billing for this key in Google AI Studio.`);
    }
    throw new ApiError(429, `Too many AI requests for this key right now. Try again ${when || 'in a minute'}.`);
  }
  if (BUSY.includes(lastStatus)) {
    throw new ApiError(503, `Google's AI is very busy or slow right now (tried ${tried.join(', ')}). Try again in a few minutes.`);
  }
  if (working) {
    working = null; // the model that used to work is gone: look again
    cached = { at: 0, list: null };
    return callGemini(body);
  }
  if (lastStatus === 404) {
    throw new ApiError(502, `No usable AI model was found for this key (tried ${tried.join(', ')}). Set GEMINI_MODEL to a model your key can use.`);
  }
  throw new ApiError(502, 'The AI service refused the request: check that GEMINI_API_KEY is a valid Gemini API key.');
}

const INSTRUCTIONS = `You write short evaluator remarks for a one-day assessment internship run by ${env.org.name}, an IT training institute in Kerala, India.
Students are college students. The assessment measures their current level in three rounds; there is NO pass or fail and no grade.
For each student you get the marks per round and the maximum for each round.
Write each remark the way a caring, experienced teacher speaks to a student: warm, direct and personal.
- Write 3 or 4 sentences (under 450 characters) per student, in simple English, speaking to the student in the second person.
- The remark MUST start with the word "You" (for example "You showed ...", "You have ...", "You did ...").
- First appreciate the strongest round and what it says about them.
- Then name the weakest round and give 1 or 2 specific, practical steps they can start this week, matched to that round:
  - Aptitude & Logical reasoning: e.g. solve 10-15 timed aptitude questions daily (percentages, ratios, time and work, number series), revise shortcuts, practise puzzles and seating arrangements, take a weekly mock test and review the mistakes.
  - Group Discussion: e.g. read the news or an editorial daily and summarise it aloud in 2 minutes, practise GDs with friends on current topics, open with a clear point, back it with an example, and listen and build on others' points.
  - HR Interview: e.g. prepare and rehearse answers to "Tell me about yourself", strengths, weaknesses and goals, use the STAR method with real examples from projects, record mock interviews to improve eye contact, posture and clarity.
  Pick and phrase these naturally; do not copy the list word for word.
- If all rounds are strong, suggest how to go further (harder practice, leading discussions, building projects to talk about).
- End with a short line of encouragement or belief in them.
- Be honest but kind. Never say pass, fail, grade, rank, or compare with other students.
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
      maxOutputTokens: 260 * items.length + 200,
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

  const data = await callGemini(body);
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
