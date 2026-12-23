import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { remarksInstructions } from './ai.prompt.js';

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
  // Flash-Lite first whatever its version: fast, and the free tier allows it about 500 requests a day
  // and 15 a minute, against about 20 a day and 5 a minute for Flash. Then Flash, then the rest.
  if (n.includes('flash-lite')) score += 1000;
  else if (n.includes('flash')) score += 500;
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

export const REMARKS_MAX = 1500; // characters in one student's remarks

/**
 * Shortens remarks to `max` characters without leaving a broken sentence:
 * cuts after the last full sentence that fits (or the last whole word, as a last resort).
 */
export function fitRemarks(text, max = REMARKS_MAX) {
  const s = tidyRemarks(text);
  if (s.length <= max) return s;
  const head = s.slice(0, max);
  const ends = [...head.matchAll(/[.!?](?=\s|$)/g)];
  const lastEnd = ends.length ? ends[ends.length - 1].index + 1 : -1;
  if (lastEnd >= max * 0.5) return head.slice(0, lastEnd).trim();
  const lastSpace = head.lastIndexOf(' ');
  return `${head.slice(0, lastSpace > 0 ? lastSpace : max).trim()}…`;
}

/** Keeps paragraph breaks (two paragraphs), tidies spaces inside each paragraph. */
export function tidyRemarks(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BUSY = [500, 502, 503, 504]; // Google overloaded or failing for a moment

// The models to try, refreshed every 30 minutes (listing them costs a request).
let cached = { at: 0, list: null };
// Each model has its own quota: one that hit its limit rests until then and the others are used.
const resting = new Map(); // url -> time it may be tried again
async function targets() {
  if (!cached.list || Date.now() - cached.at > 30 * 60 * 1000) cached = { at: Date.now(), list: await candidates() };
  // The model that answered last goes first; the others are backups when it is busy.
  const list = working ? [working, ...cached.list.filter((t) => t.url !== working.url)] : cached.list;
  const now = Date.now();
  return list.filter((t) => !(resting.get(t.url) > now));
}

/** "Please retry in 1h53m35.9s." -> milliseconds (0 if not given). */
function retryMs(message = '') {
  const m = String(message).match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
  if (!m) return 0;
  return ((Number(m[1] || 0) * 60 + Number(m[2] || 0)) * 60 + Number(m[3] || 0)) * 1000;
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
  if (!list.length) {
    throw new ApiError(429, 'Every AI model for this key is over its free limit right now. Try again later, or turn on billing for this key in Google AI Studio.');
  }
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
        // This model is over its limit; the next model has a quota of its own.
        const daily = /per day|PerDay/i.test(quota);
        resting.set(target.url, Date.now() + (retryMs(quota) || (daily ? 60 : 1) * 60 * 1000));
        if (working?.url === target.url) working = null;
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

const INSTRUCTIONS = remarksInstructions(env.org.name);

// Opening words handed out at random, so the remarks in one batch don't all start the same way.
const OPENERS = [
  'You showed', 'You have', 'You did', 'You performed', 'You handled', 'You brought',
  'You made', 'You gave', 'You managed', 'You came', 'You put', 'You approached',
];
function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * items: [{ id, marks: { aptitude, gd, hr }, course?, interest? }] (marks: numbers or null),
 * maxMarks: { aptitude, gd, hr }. Sent to the AI: marks, course and stated interest only;
 * never names, phone numbers, emails or colleges.
 * Returns Map(id -> remark text).
 */
export async function generateRemarks(items, maxMarks, { commonRemarks } = {}) {
  if (!aiEnabled()) throw new ApiError(503, 'AI remarks are not set up. Add GEMINI_API_KEY to the server settings.');

  let openers = shuffled(OPENERS);
  const lines = items.map((it, i) => {
    if (i > 0 && i % OPENERS.length === 0) openers = shuffled(OPENERS);
    const opener = openers[i % OPENERS.length];
    const parts = ROUNDS.map(([k, label]) => {
      const m = it.marks[k];
      return typeof m === 'number' ? `${label}: ${m}/${maxMarks[k]} (${Math.round((m / maxMarks[k]) * 100)}%)` : `${label}: not assessed`;
    });
    const course = it.course ? `Course: ${String(it.course).slice(0, 80)}` : 'Course: not provided';
    const interest = it.interest ? `Career interest: ${String(it.interest).slice(0, 120)}` : 'Career interest: not provided';
    return `Student ${i + 1}: ${parts.join('; ')}. ${course}. ${interest}. Opening words: "${opener} ...".`;
  });
  const context = commonRemarks ? `\nThe evaluators' note about the whole batch (for context, don't repeat it): ${commonRemarks.slice(0, 500)}` : '';

  const body = {
    systemInstruction: { parts: [{ text: INSTRUCTIONS }] },
    contents: [{
      role: 'user',
      parts: [{ text: `${lines.join('\n')}${context}\n\nReturn a JSON array with one object per student: {"student": <number>, "remark": "<paragraph 1>\\n\\n<paragraph 2>"}.` }],
    }],
    generationConfig: {
      temperature: 0.8,
      maxOutputTokens: 1000 * items.length + 500, // room for 1500-character remarks, so none is cut off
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
  if (data?.candidates?.[0]?.finishReason === 'MAX_TOKENS') {
    throw new ApiError(502, 'The AI answer was cut short. Try again with fewer students at once.');
  }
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
    const remark = typeof r?.remark === 'string' ? fitRemarks(r.remark) : '';
    if (it && remark) out.set(it.id, remark);
  }
  return out;
}
