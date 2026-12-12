// Supabase Edge Function: Survey Showdown's AI judge.
//
// The host's phone calls it when the game's own judge would give a strike. It asks Google's Gemini (free plan)
// whether the typed answer means one of the survey's answers, and replies {answer: "<survey answer>" | null}.
// Verdicts are kept in party_ai_verdicts, so the same answer to the same board is answered without Gemini next time.
//
// Deploy:  supabase functions deploy party-judge   (verify_jwt is off in config.toml: guests call it too)
// Secrets: GEMINI_API_KEY (from aistudio.google.com). Optional GEMINI_MODEL: comma-separated models to try in order.
// Failed Gemini calls are written to party_ai_errors (kept two weeks), to see what went wrong.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { SYSTEM, buildPrompt, clean, norm, readReply } from './prompt.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
// The most accurate fast model first (tested on the family's real answers). Each model has its own free allowance,
// so when one is busy, slow or retired the next one usually isn't. gemini-3-flash-preview is slower, a last resort.
const MODELS = (Deno.env.get('GEMINI_MODEL') || 'gemini-3.1-flash-lite,gemini-flash-lite-latest,gemini-3-flash-preview')
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean);
/** No reply from a model after this long: ask the next one as well, and take whichever answers first. */
const HEDGE_MS = 2200;
/** The most the whole verdict may take (the host's phone waits a little longer than this). */
const TOTAL_MS = 6500;
/** Part of the cache key: verdicts made with older instructions aren't reused. */
const PROMPT_VERSION = 'v3';

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

type Verdict = { answer: string | null; model: string };
type Failure = { error: string; status: number; model: string; detail: string };
type Ask = Verdict | Failure;

const BLOCKED = ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'OTHER'];

/** The useful part of Google's error: which limit was hit ("Quota exceeded for metric: …"), and when to retry. */
function describe(body: string): string {
  try {
    const e = JSON.parse(body)?.error;
    const message = String(e?.message ?? body);
    const which = message.includes('* ') ? message.slice(message.indexOf('* ') + 2) : message;
    const retry = (e?.details ?? []).find((d: { retryDelay?: string }) => d.retryDelay)?.retryDelay;
    return `${which.replace(/\s+/g, ' ').trim()}${retry ? ` (retry in ${retry})` : ''}`.slice(0, 300);
  } catch {
    return body.slice(0, 300);
  }
}

async function askModel(key: string, model: string, prompt: string, answers: string[], signal: AbortSignal): Promise<Ask> {
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 512,
          responseMimeType: 'application/json',
          responseSchema: { type: 'OBJECT', properties: { answer: { type: 'INTEGER' } }, required: ['answer'] },
        },
      }),
      signal,
    });
    if (!res.ok) return { error: `gemini ${res.status}`, status: res.status, model, detail: describe(await res.text()) };
    const data = await res.json();
    const candidate = data?.candidates?.[0];
    const text = (candidate?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('').trim();
    if (text) return { answer: readReply(text, answers), model };
    // Gemini refused to judge it (a rude answer, say): that's no match, not a fault.
    if (data?.promptFeedback?.blockReason || BLOCKED.includes(candidate?.finishReason)) return { answer: null, model };
    return { error: 'gemini empty', status: 502, model, detail: JSON.stringify(data).slice(0, 300) };
  } catch (e) {
    return { error: signal.aborted ? 'gemini slow' : 'gemini unreachable', status: 504, model, detail: String(e).slice(0, 300) };
  }
}

/**
 * Asks the models in turn: the next one straight away when one fails, or alongside when one is slow (HEDGE_MS).
 * The first verdict wins. Gives up after TOTAL_MS. Every failure is passed to onFail.
 */
function askGemini(key: string, question: string, answers: string[], guess: string, onFail: (f: Failure) => void): Promise<Ask> {
  const prompt = buildPrompt(question, answers, guess);
  return new Promise((resolve) => {
    const stop = new AbortController();
    let next = 0;
    const running = new Set<string>();
    let done = false;
    let last: Failure = { error: 'no model', status: 502, model: '', detail: '' };
    let hedge: number | undefined;
    const finish = (result: Ask) => {
      if (done) return;
      done = true;
      clearTimeout(hedge);
      clearTimeout(overall);
      stop.abort();
      resolve(result);
    };
    const start = () => {
      if (done) return;
      clearTimeout(hedge);
      if (next >= MODELS.length) {
        if (running.size === 0) finish(last);
        return;
      }
      const model = MODELS[next++];
      running.add(model);
      hedge = setTimeout(start, HEDGE_MS);
      askModel(key, model, prompt, answers, stop.signal).then((result) => {
        running.delete(model);
        if (done) return;
        if ('answer' in result) return finish(result);
        last = result;
        onFail(result);
        start();
      });
    };
    const overall = setTimeout(() => {
      const slow: Failure = { error: 'gemini slow', status: 504, model: [...running].join(','), detail: `no reply in ${TOTAL_MS} ms` };
      onFail(slow);
      finish(slow);
    }, TOTAL_MS);
    start();
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply({ error: 'bad request' }, 400);
  }
  const question = clean(body.question, 300);
  const guess = clean(body.guess, 80);
  const answers = Array.isArray(body.answers) ? body.answers.slice(0, 12).map((a) => clean(a, 80)).filter(Boolean) : [];
  if (!question || !guess || !answers.length) return reply({ error: 'bad request' }, 400);
  // A sentence is fine; an essay is not an answer.
  if (guess.split(' ').length > 16) return reply({ answer: null, reason: 'too long' });

  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return reply({ answer: null, reason: 'no key' }, 503);

  const url = Deno.env.get('SUPABASE_URL');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const db = url && service ? createClient(url, service, { auth: { persistSession: false } }) : null;
  const row = { question: norm(question).slice(0, 300), answers_hash: await sha256(`${PROMPT_VERSION}|${answers.join('|').toLowerCase()}`), guess: norm(guess).slice(0, 80) };
  if (!row.guess) return reply({ answer: null });

  if (db) {
    const { data } = await db.from('party_ai_verdicts').select('answer').match(row).maybeSingle();
    if (data) return reply({ answer: data.answer && answers.includes(data.answer) ? data.answer : null, cached: true });
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
    const { data: allowed } = await db.rpc('party_ai_allow', { p_ip: ip });
    if (allowed === false) return reply({ answer: null, reason: 'busy' }, 429);
  }

  const started = Date.now();
  const failures: Failure[] = [];
  const result = await askGemini(key, question, answers, guess, (f) => failures.push(f));
  const ms = Date.now() - started;
  const saves: PromiseLike<unknown>[] = [];
  if (db && failures.length) {
    for (const f of failures) console.warn(`${f.model}: ${f.error} ${f.detail}`);
    saves.push(db.from('party_ai_errors').insert(failures.map((f) => ({ model: f.model, status: f.status, error: f.error, detail: f.detail }))));
  }
  if (db && 'answer' in result) saves.push(db.from('party_ai_verdicts').upsert({ ...row, answer: result.answer, model: result.model }));
  // Saved after the reply has gone, where the runtime allows it: the game is waiting on the verdict, not on this.
  const saving = Promise.all(saves);
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(saving);
  else await saving;
  if ('error' in result) return reply({ answer: null, reason: result.error, ms }, result.status === 429 ? 429 : 502);
  return reply({ answer: result.answer, model: result.model, ms });
});
