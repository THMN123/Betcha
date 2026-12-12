/**
 * Answers the AI judge has matched on this phone ("to wake up" = "Get Out Of Bed"), so the next time anyone says
 * them for the same question they count straight away, without asking it again. Kept in localStorage.
 * (The judge also keeps every verdict on the server, so other hosts get them quickly too: party_ai_verdicts.)
 */
import { phrase, questionKey, setLearned } from './match.ts';

const KEY = 'betcha_party_learned';
/** Questions kept on this phone (oldest dropped first). */
const MAX_QUESTIONS = 1500;

/** question key -> answer text -> phrases that mean it */
type Store = Record<string, Record<string, string[]>>;

function readLocal(): Store {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return raw && typeof raw === 'object' ? (raw as Store) : {};
  } catch {
    return {};
  }
}

const local: Store = readLocal();

setLearned((q) => {
  const byAnswer = local[q];
  if (!byAnswer) return undefined;
  return new Map(Object.entries(byAnswer).map(([answer, list]) => [answer, new Set(list)]));
});

/** The AI judge matched `guess` to `answer` for `question`: remember it on this phone. */
export function learnAnswer(question: string, answer: string, guess: string) {
  const q = questionKey(question);
  const p = phrase(guess);
  if (!q || !p || p.length > 80 || answer.length > 80) return;
  const byAnswer = local[q] ?? {};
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
    /* storage full or unavailable: it still counts for this game */
  }
}
