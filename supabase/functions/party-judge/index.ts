// Supabase Edge Function: Survey Showdown's AI judge.
//
// The host's phone calls it when the game's own judge would give a strike. It asks Google's Gemini (free plan)
// whether the typed answer means one of the survey's answers, and replies {answer: "<survey answer>" | null}.
// Verdicts are kept in party_ai_verdicts, so the same answer to the same board is answered without Gemini next time.
//
// Deploy:  supabase functions deploy party-judge   (verify_jwt is off in config.toml: guests call it too)
// Secrets: GEMINI_API_KEY (from aistudio.google.com). Optional GEMINI_MODEL: comma-separated models to try in order.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { SYSTEM, buildPrompt, clean, norm, readReply } from './prompt.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const MODELS = (Deno.env.get('GEMINI_MODEL') || 'gemini-flash-lite-latest,gemini-2.5-flash-lite,gemini-flash-latest')
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean);

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

type Ask = { answer: string | null; model: string } | { error: string; status: number };

async function askGemini(key: string, question: string, answers: string[], guess: string): Promise<Ask> {
  let last: Ask = { error: 'no model', status: 502 };
  for (const model of MODELS) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: buildPrompt(question, answers, guess) }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 512,
          responseMimeType: 'application/json',
          responseSchema: { type: 'OBJECT', properties: { answer: { type: 'INTEGER' } }, required: ['answer'] },
        },
      }),
      signal: AbortSignal.timeout(7000),
    }).catch((e) => ({ ok: false, status: 504, text: async () => String(e) }) as const);
    if (res.ok) {
      const data = await (res as Response).json();
      const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
      return { answer: readReply(text, answers), model };
    }
    const detail = (await res.text()).slice(0, 300);
    console.warn(`gemini ${model}: ${res.status} ${detail}`);
    last = { error: `gemini ${res.status}`, status: res.status === 429 ? 429 : 502 };
    // A model this key can't use (retired, renamed, not on the free plan): try the next one.
    if (![400, 403, 404].includes(res.status)) break;
  }
  return last;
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
  const row = { question: norm(question).slice(0, 300), answers_hash: await sha256(answers.join('|').toLowerCase()), guess: norm(guess).slice(0, 80) };
  if (!row.guess) return reply({ answer: null });

  if (db) {
    const { data } = await db.from('party_ai_verdicts').select('answer').match(row).maybeSingle();
    if (data) return reply({ answer: data.answer && answers.includes(data.answer) ? data.answer : null, cached: true });
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
    const { data: allowed } = await db.rpc('party_ai_allow', { p_ip: ip });
    if (allowed === false) return reply({ answer: null, reason: 'busy' }, 429);
  }

  const started = Date.now();
  const result = await askGemini(key, question, answers, guess);
  if ('error' in result) return reply({ answer: null, reason: result.error }, result.status);
  if (db) await db.from('party_ai_verdicts').upsert({ ...row, answer: result.answer, model: result.model });
  return reply({ answer: result.answer, model: result.model, ms: Date.now() - started });
});
