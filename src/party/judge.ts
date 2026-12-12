/**
 * The AI judge: asks the party-judge Edge Function (Google's Gemini, on its free plan) which survey answer a typed
 * answer means, for answers the game's own judge (match.ts) couldn't place: sentences above all ("to wake up" =
 * "Get Out Of Bed"). Only the host's phone calls it, and only the question, the survey's answers and the typed
 * answer are sent. Names never are.
 *
 * It never holds the game up for long: no answer within a few seconds counts as no match. If the judge is
 * unavailable (offline, no key, the free allowance used up) it's skipped for a while, and the game judges
 * answers on its own, as before.
 */
import { supabase } from '../lib/supabaseClient';

const TIMEOUT_MS = 4500;
const BACKOFF_MS = 90_000;

let downUntil = 0;
const memo = new Map<string, Promise<string | null | undefined>>();

/** False while the judge is known to be unavailable (so the game doesn't wait on it). */
export function judgeAvailable(): boolean {
  return Boolean(supabase) && Date.now() >= downUntil;
}

/** The survey answer `guess` means, or null (no match, or no verdict in time). */
export function askJudge(question: string, answers: string[], guess: string): Promise<string | null> {
  const key = `${question}\n${answers.join('|')}\n${guess.trim().toLowerCase()}`;
  const known = memo.get(key);
  if (known) return known;
  const ask = call(question, answers, guess);
  memo.set(key, ask);
  // Only verdicts are kept: a timeout or an error can be asked again.
  ask.then((v) => v === undefined && memo.delete(key));
  return ask.then((v) => v ?? null);
}

async function call(question: string, answers: string[], guess: string): Promise<string | null | undefined> {
  if (!supabase || !judgeAvailable()) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'late'>((resolve) => (timer = setTimeout(() => resolve('late'), TIMEOUT_MS)));
  try {
    const res = await Promise.race([
      supabase.functions.invoke<{ answer?: string | null }>('party-judge', { body: { question, answers, guess } }),
      late,
    ]);
    if (res === 'late') return undefined;
    if (res.error || !res.data) {
      downUntil = Date.now() + BACKOFF_MS;
      return undefined;
    }
    const answer = res.data.answer;
    return typeof answer === 'string' && answers.includes(answer) ? answer : null;
  } catch {
    downUntil = Date.now() + BACKOFF_MS;
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
