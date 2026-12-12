/**
 * Answers hosts have ruled count ("results" for "Report Card"), so the game accepts them next time.
 *
 *  - This phone: every answer its host accepted, kept in localStorage, used straight away.
 *  - Everyone: signed-in hosts also record what they accepted in Supabase (party_learn). An answer
 *    that two or more different hosts accepted for the same question is accepted in every game
 *    (party_shared_aliases); see supabase/migrations/008_party_aliases.sql.
 */
import { phrase, questionKey, setLearned } from './match.ts';
import { supabase } from '../lib/supabaseClient';

const KEY = 'betcha_party_learned';
/** Questions kept on this phone (oldest dropped first). */
const MAX_QUESTIONS = 1500;

/** question key -> answer text -> phrases accepted for it */
type Store = Record<string, Record<string, string[]>>;
type Index = Map<string, Map<string, Set<string>>>;

function readLocal(): Store {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return raw && typeof raw === 'object' ? (raw as Store) : {};
  } catch {
    return {};
  }
}

const local: Store = readLocal();
const shared: Index = new Map();

function add(index: Index, q: string, answer: string, alias: string) {
  let byAnswer = index.get(q);
  if (!byAnswer) index.set(q, (byAnswer = new Map()));
  let set = byAnswer.get(answer);
  if (!set) byAnswer.set(answer, (set = new Set()));
  set.add(alias);
}

function lookup(q: string): Map<string, Set<string>> | undefined {
  const mine = local[q];
  const theirs = shared.get(q);
  if (!mine) return theirs;
  const out: Index = new Map();
  if (theirs) for (const [answer, set] of theirs) for (const p of set) add(out, q, answer, p);
  for (const [answer, list] of Object.entries(mine)) for (const p of list) add(out, q, answer, p);
  return out.get(q);
}

setLearned(lookup);

/** The host ruled that `guess` counts as `answer` for `question`: remember it (and share it). */
export function learnAnswer(question: string, answer: string, guess: string) {
  const q = questionKey(question);
  const p = phrase(guess);
  if (!q || !p || p.length > 80 || answer.length > 80) return;
  const byAnswer = (local[q] ??= {});
  const list = (byAnswer[answer] ??= []);
  if (!list.includes(p)) list.push(p);
  // Move this question to the newest end, and keep the store a sensible size.
  delete local[q];
  local[q] = byAnswer;
  const keys = Object.keys(local);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_QUESTIONS))) delete local[k];
  try {
    localStorage.setItem(KEY, JSON.stringify(local));
  } catch {
    /* storage full or unavailable: still counts for this game */
  }
  void share(q, answer, p);
}

async function share(q: string, answer: string, alias: string) {
  if (!supabase) return;
  try {
    const { data } = await supabase.auth.getSession();
    // Guests' calls (no account, or an anonymous guest session) stay on their phone.
    if (!data.session || data.session.user.is_anonymous) return;
    await supabase.rpc('party_learn', { p_question: q, p_answer: answer, p_alias: alias });
  } catch {
    /* offline: it's still remembered on this phone */
  }
}

let loading: Promise<void> | null = null;

/** Loads the answers hosts everywhere agree on. Never fails: offline games just go without. */
export function loadSharedAnswers(): Promise<void> {
  loading ??= (async () => {
    if (!supabase) return;
    try {
      const { data, error } = await supabase.rpc('party_shared_aliases');
      if (error || !Array.isArray(data)) return;
      for (const row of data as { question: string; answer: string; alias: string }[]) {
        if (row && typeof row.question === 'string' && typeof row.answer === 'string' && typeof row.alias === 'string') {
          add(shared, row.question, row.answer, row.alias);
        }
      }
    } catch {
      loading = null; // try again next game
    }
  })();
  return loading;
}

/** How many answers this phone has learned (for the settings screen). */
export function learnedCount(): number {
  return Object.values(local).reduce((n, byAnswer) => n + Object.values(byAnswer).reduce((m, l) => m + l.length, 0), 0);
}

/** Forgets every answer this phone's host has allowed (shared answers stay). */
export function forgetLearned() {
  for (const k of Object.keys(local)) delete local[k];
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
