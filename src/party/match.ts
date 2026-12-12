/**
 * Judges a typed guess against a survey's answers, the way a lenient game-show host would:
 * ignores case, punctuation, little words ("a", "the", "my"), plurals and -ing/-ed endings,
 * small typos, number words ("seven" = 7), British spellings ("colour"), and accepts either side
 * of answers like "Island/Beach". It also knows what words mean:
 *  - synonyms and more specific kinds of things, from WordNet ("laptop" is a computer, "jeans" are
 *    clothes): src/party/words.json, made by scripts/party_words.py and loaded with the questions;
 *  - how people in Lesotho and Southern Africa say things ("results" for a report card, "robot" for a
 *    traffic light, Sesotho words): src/party/regional.ts;
 *  - answers the AI judge has matched before on this phone (learned): see setLearned() and learn.ts.
 * Anything it can't place (sentences above all) goes to the AI judge before it counts as a strike: judge.ts.
 */
import { REGIONAL, SPELLING } from './regional.ts';

const STOP = new Set(
  'a an the my your his her their our its it is are be to of for at in on and or with by from i you we they me them some any this that'.split(' ')
);

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

// Words that mean the same thing on a survey board. Each group maps to its first word.
const SYNONYMS: string[][] = [
  ['couch', 'sofa', 'settee'],
  ['tv', 'television', 'telly'],
  ['car', 'automobile', 'vehicle'],
  ['mom', 'mother', 'mum', 'mommy', 'mama', 'mummy'],
  ['dad', 'father', 'daddy', 'papa', 'pa'],
  ['kid', 'child', 'children', 'kiddo'],
  ['phone', 'cellphone', 'cell', 'mobile', 'smartphone', 'telephone'],
  ['fridge', 'refrigerator'],
  ['bathroom', 'restroom', 'toilet', 'loo', 'washroom'],
  ['doctor', 'physician', 'doc'],
  ['police', 'cop', 'policeman', 'officer', 'policemen'],
  ['movie', 'film', 'cinema'],
  ['store', 'shop'],
  ['gift', 'present'],
  ['money', 'cash'],
  ['pant', 'trouser'],
  ['sneaker', 'trainer'],
  ['bike', 'bicycle'],
  ['plane', 'airplane', 'aeroplane', 'aircraft'],
  ['grandma', 'grandmother', 'granny', 'nana', 'gran'],
  ['grandpa', 'grandfather', 'granddad', 'grandad'],
  ['candy', 'sweet', 'sweetie'],
  ['soda', 'pop', 'fizzy'],
  ['sick', 'ill', 'illness', 'sickness'],
  ['computer', 'pc', 'laptop'],
  ['vacation', 'holiday'],
  ['teacher', 'educator'],
  ['note', 'letter'],
  ['dog', 'puppy', 'pup'],
  ['cat', 'kitten', 'kitty'],
  ['baby', 'infant', 'newborn'],
  ['hat', 'cap'],
  ['house', 'home'],
  ['garbage', 'trash', 'rubbish', 'litter'],
  ['bag', 'purse', 'handbag'],
  ['cookie', 'biscuit'],
  ['fries', 'chip'],
  ['photo', 'picture', 'photograph', 'pic'],
];
// Words that only say how good or bad something is. "Poor service", "terrible service" and "the service was
// shocking" all mean "Bad Service"; "good service" doesn't. Used only when the rest of the words match.
// "Poor" counts in what players type, but not on the board, where it's usually about money ("Poor People").
const TONE = new Map<string, 'bad' | 'good'>([
  ...'bad poor terrible horrible awful lousy rubbish pathetic dreadful shocking crappy crap useless worst appalling atrocious'
    .split(' ')
    .map((w) => [w, 'bad'] as const),
  ...'good great nice excellent amazing awesome fantastic wonderful best lovely brilliant superb lekker'
    .split(' ')
    .map((w) => [w, 'good'] as const),
]);
// Words that may come with them: "very bad service", "the service was too slow".
const TONE_FILLER = new Set('very really so too super extremely quite totally was were'.split(' '));

const SYN = new Map<string, string>();
for (const group of SYNONYMS) for (const w of group) SYN.set(w, group[0]);

function stem(w: string): string {
  if (w.length <= 3 || /^\d+$/.test(w)) return w;
  let s = w;
  if (s.endsWith('ies') && s.length > 4) s = s.slice(0, -3) + 'y';
  else if (/(ss|sh|ch|x|z)es$/.test(s)) s = s.slice(0, -2);
  else if (s.endsWith('s') && !s.endsWith('ss') && !s.endsWith('us') && !s.endsWith('is')) s = s.slice(0, -1);
  if (s.endsWith('ing') && s.length > 5) s = s.slice(0, -3);
  else if (s.endsWith('ed') && s.length > 4) s = s.slice(0, -2);
  if (/([bcdfghjklmnprstvz])\1$/.test(s)) s = s.slice(0, -1); // runn -> run, wrapp -> wrap
  if (s.endsWith('e') && s.length > 3) s = s.slice(0, -1); // bake / baking -> bak
  return s;
}

/** Lowercase words with number words turned into digits ("twenty one" -> "21"). */
export function words(text: string): string[] {
  const plain = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/(\d),(\d)/g, '$1$2')
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/(^|\s)\.|\.(\s|$)/g, ' ');
  const out: string[] = [];
  let pending: number | null = null;
  const flush = () => {
    if (pending !== null) out.push(String(pending));
    pending = null;
  };
  for (const raw of plain.split(/\s+/)) {
    if (!raw) continue;
    const w = raw.replace(/\.0+$/, '');
    if (w in NUMBER_WORDS) {
      const n = NUMBER_WORDS[w];
      if (pending !== null && pending >= 20 && pending % 10 === 0 && n < 10) {
        pending += n; // "twenty one"
      } else {
        flush();
        pending = n;
      }
      continue;
    }
    if ((w === 'hundred' || w === 'thousand') && pending !== null) {
      pending *= w === 'hundred' ? 100 : 1000;
      continue;
    }
    flush();
    out.push(SPELLING[w] ?? w);
  }
  flush();
  return out;
}

function singular(w: string): string {
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (/(ss|sh|ch|x|z)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) return w.slice(0, -1);
  return w;
}

/** A word of a guess or an answer: c is what's compared (synonym group or stem), w the plain singular word. */
interface Tok {
  c: string;
  w: string;
}

function tokens(text: string): Tok[] {
  const all = words(text);
  const significant = all.filter((w) => !STOP.has(w));
  return (significant.length ? significant : all).map((w) => ({ c: SYN.get(w) ?? SYN.get(singular(w)) ?? stem(w), w: singular(w) }));
}

/** A phrase as it's looked up for meanings: plain singular words, no little words ("my school reports" -> "school report"). */
export function phrase(text: string): string {
  const all = words(text);
  const significant = all.filter((w) => !STOP.has(w));
  return (significant.length ? significant : all).map(singular).join(' ');
}

// ---------------------------------------------------------------- meanings
/** What a player may say -> the words on a board it can stand for. */
const MEANS = new Map<string, Set<string>>();
function link(say: string, board: string) {
  const k = phrase(say);
  const v = phrase(board);
  if (!k || !v || k === v) return;
  let set = MEANS.get(k);
  if (!set) MEANS.set(k, (set = new Set()));
  set.add(v);
}
for (const [board, say] of REGIONAL) for (const s of say) for (const b of board) link(s, b);

/** The WordNet meanings (src/party/words.json): {terms: [...], say: "word:1,2|other word:3"}. */
export interface Lexicon {
  v: number;
  terms: string[];
  say: string;
}
let lexiconLoaded = false;
export function setLexicon(lex: Lexicon) {
  if (lexiconLoaded) return;
  lexiconLoaded = true;
  for (const entry of lex.say.split('|')) {
    const i = entry.lastIndexOf(':');
    const say = entry.slice(0, i);
    let set = MEANS.get(say);
    if (!set) MEANS.set(say, (set = new Set()));
    for (const n of entry.slice(i + 1).split(',')) set.add(lex.terms[Number(n)]);
  }
  // A regional word means what its American word means: "takkies" -> sneakers -> shoes.
  for (const [board, say] of REGIONAL) {
    for (const sw of say) {
      const k = phrase(sw);
      const set = MEANS.get(k);
      if (!set) continue;
      for (const b of board) for (const t of MEANS.get(phrase(b)) ?? []) if (t !== k) set.add(t);
    }
  }
}

/** Saying `g` counts for the board word `a` (a synonym, a kind of it, or how people here say it). */
function means(g: string, a: string): boolean {
  return g !== a && MEANS.get(g)?.has(a) === true;
}

// ---------------------------------------------------------------- learned answers
/**
 * Answers the host accepted before ("results" for "Report Card/Grades"), for a question:
 * answer text -> phrases that count for it. Set by the app (saved on the host's phone and shared).
 */
type Learned = (question: string) => Map<string, Set<string>> | undefined;
let learned: Learned = () => undefined;
export function setLearned(fn: Learned) {
  learned = fn;
}
/** How learned answers are keyed: the question as plain words. */
export function questionKey(q: string): string {
  return words(q).join(' ');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** "serivce" for "service": two letters next to each other the wrong way round. */
function swapped(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const diff = [...a].flatMap((ch, i) => (ch === b[i] ? [] : [i]));
  return diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]];
}

function similar(a: string, b: string): boolean {
  if (a === b) return true;
  if (/^\d+$/.test(a) || /^\d+$/.test(b)) return false; // numbers must match exactly
  const short = Math.min(a.length, b.length);
  const long = Math.max(a.length, b.length);
  if (short >= 5 && (a.startsWith(b) || b.startsWith(a))) return true; // disney / disneyland
  // Typos: one slip in a longer word, two in a long one; never in short words ("tower" isn't "towel").
  if (a[0] !== b[0] || long < 6) return false;
  return swapped(a, b) || levenshtein(a, b) <= (long >= 9 ? 2 : 1);
}

/** All the ways an answer on the board can be said: "Island/Beach" -> ["island beach", "island", "beach"]. */
function variants(answer: string): { t: Tok[]; p: string }[] {
  const base = answer.replace(/\(([^)]*)\)/g, ' ');
  const list = [answer, base, ...base.split(/\/|,|;|\bor\b/i)];
  const inner = answer.match(/\(([^)]*)\)/);
  if (inner) list.push(inner[1]);
  const seen = new Set<string>();
  const out: { t: Tok[]; p: string }[] = [];
  for (const v of list) {
    const t = tokens(v);
    const key = t.map((x) => x.c).join(' ');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ t, p: phrase(v) });
  }
  return out;
}

function coverage(needles: Tok[], hay: Tok[]): number {
  if (!needles.length) return 0;
  let hit = 0;
  for (const n of needles) if (hay.some((h) => similar(n.c, h.c))) hit++;
  return hit / needles.length;
}

/** 0..1: how well a guess fits one answer. */
export function score(guess: string, answer: string): number {
  const gt = tokens(guess);
  if (!gt.length) return 0;
  const g = gt.map((x) => x.c);
  const gp = phrase(guess);
  const gNums = g.filter((w) => /^\d+$/.test(w));
  let best = 0;
  for (const { t: vt, p: vp } of variants(answer)) {
    const v = vt.map((x) => x.c);
    const vNums = v.filter((w) => /^\d+$/.test(w));
    // Numeric answers ("7", "$30") need the same number.
    if (vNums.length && v.length === vNums.length) {
      if (gNums.length && vNums.every((n) => gNums.includes(n))) best = Math.max(best, 1);
      continue;
    }
    if (g.join(' ') === v.join(' ')) return 1;
    if (g.join('') === v.join('')) best = Math.max(best, 0.97); // "armchair" = "arm chair"
    // What it means: "school report" for "report card", "laptop" for "computer".
    if (means(gp, vp)) best = Math.max(best, 0.92);
    // ...or its main (last) word does, for a one-word answer: "my blue jeans" for "clothes". Not by splitting
    // a name with its own meaning ("hot dog" isn't a dog), not for longer answers ("pitcher" isn't an "MP3 player"),
    // and not when the last word is a verb ("the sun shining" isn't "work"): sentences go to the AI judge.
    else if (
      vt.length === 1 && gt.length > 1 && gt.length <= 3 && !MEANS.has(gp) && !/(ing|ed)$/.test(gt[gt.length - 1].w) && means(gt[gt.length - 1].w, vt[0].w)
    )
      best = Math.max(best, 0.86);
    if (sameTone(gt, vt)) best = Math.max(best, 0.9);
    const answerCovered = coverage(vt, gt); // every word of the answer is in the guess ("a comfy couch")
    const guessCovered = coverage(gt, vt); // the guess is part of the answer ("license" for "driver's license")
    if (answerCovered === 1 && guessCovered === 1) best = Math.max(best, 0.95);
    else if (answerCovered === 1 && g.length <= v.length + 3) best = Math.max(best, 0.88);
    else if (guessCovered === 1 && answerCovered >= 0.5) best = Math.max(best, 0.8);
    else if (answerCovered >= 0.66 && guessCovered >= 0.66) best = Math.max(best, 0.78);
  }
  return best;
}

/**
 * The answer is "<tone> <thing>" ("Bad Service") and the guess says the same thing with a tone word of the same kind
 * ("terrible service", "the service was shocking"). Nothing else may differ.
 */
function sameTone(gt: Tok[], vt: Tok[]): boolean {
  if (vt.some((x) => x.w === 'poor')) return false;
  const vTone = new Set(vt.map((x) => TONE.get(x.w)).filter(Boolean));
  if (vTone.size !== 1) return false;
  const gToneWords = gt.filter((x) => TONE.has(x.w));
  if (!gToneWords.length || gToneWords.some((x) => !vTone.has(TONE.get(x.w)!))) return false;
  const vCore = vt.filter((x) => !TONE.has(x.w));
  const gCore = gt.filter((x) => !TONE.has(x.w) && !TONE_FILLER.has(x.w));
  return vCore.length > 0 && coverage(vCore, gCore) === 1 && coverage(gCore, vCore) === 1;
}

export const MATCH_THRESHOLD = 0.75;

/**
 * Index of the answer a guess hits, or null. When several fit, the best fit wins, then the
 * higher-ranked answer.
 */
export function findAnswer(guess: string, answers: string[], question?: string): number | null {
  // Said exactly as on the board (whole answer first, then one side of "A/B").
  const plain = words(guess).join(' ');
  if (!plain) return null;
  const exact = answers.findIndex((a) => words(a).join(' ') === plain);
  if (exact >= 0) return exact;
  const side = answers.findIndex((a) => a.split('/').some((part) => words(part).join(' ') === plain));
  if (side >= 0) return side;
  // The host accepted this before.
  const known = question ? learned(questionKey(question)) : undefined;
  if (known) {
    const p = phrase(guess);
    const i = answers.findIndex((a) => known.get(a)?.has(p));
    if (i >= 0) return i;
  }

  let bestIdx: number | null = null;
  let bestScore = MATCH_THRESHOLD - 1e-9;
  answers.forEach((a, i) => {
    const s = score(guess, a);
    if (s > bestScore) {
      bestScore = s;
      bestIdx = i;
    }
  });
  return bestIdx;
}

/** Same words, ignoring case and punctuation: for "you already said that". */
export function sameWords(a: string, b: string): boolean {
  const x = tokens(a).map((t) => t.c).join(' ');
  return x.length > 0 && x === tokens(b).map((t) => t.c).join(' ');
}
