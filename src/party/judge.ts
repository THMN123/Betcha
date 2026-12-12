/**
 * The AI judge: asks the party-judge Edge Function (Google's Gemini, on its free plan) which survey answer a typed
 * answer means, for answers the game's own judge (match.ts) couldn't place: sentences above all ("to wake up" =
 * "Get Out Of Bed"). Only the host's phone calls it, and only the question, the survey's answers and the typed
 * answer are sent. Names never are.
 *
 * It never holds the game up for long: no answer within a few seconds counts as no match. The Edge Function
 * tries a second Gemini model itself when the first is busy or slow. If the judge still fails (offline, no key,
 * the free allowance used up) it's skipped for a little while, longer each time it fails in a row (10 s, 20 s,
 * 40 s, up to 90 s), and the game judges answers on its own meanwhile.
 */
import { supabase } from '../lib/supabaseClient';

/** A little longer than the Edge Function's own limit (6.5 s), so its verdict, or its failure, gets here. */
const TIMEOUT_MS = 8500;
const BACKOFF_MS = [10_000, 20_000, 40_000, 90_000];

let downUntil = 0;
let failures = 0;

function failed() {
  downUntil = Date.now() + BACKOFF_MS[Math.min(failures, BACKOFF_MS.length - 1)];
  failures++;
}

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
    if (res === 'late' || res.error || !res.data) {
      failed();
      return undefined;
    }
    failures = 0;
    const answer = res.data.answer;
    return typeof answer === 'string' && answers.includes(answer) ? answer : null;
  } catch {
    failed();
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
