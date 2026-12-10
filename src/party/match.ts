/**
 * Judges a typed guess against a survey's answers, the way a lenient game-show host would:
 * ignores case, punctuation, little words ("a", "the", "my"), plurals and -ing/-ed endings,
 * small typos, number words ("seven" = 7), a short list of synonyms ("sofa" = "couch"),
 * and accepts either side of answers like "Island/Beach".
 */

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
    out.push(w);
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

function tokens(text: string): string[] {
  const all = words(text);
  const significant = all.filter((w) => !STOP.has(w));
  return (significant.length ? significant : all).map((w) => SYN.get(w) ?? SYN.get(singular(w)) ?? stem(w));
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

function similar(a: string, b: string): boolean {
  if (a === b) return true;
  if (/^\d+$/.test(a) || /^\d+$/.test(b)) return false; // numbers must match exactly
  const short = Math.min(a.length, b.length);
  const long = Math.max(a.length, b.length);
  if (short >= 5 && (a.startsWith(b) || b.startsWith(a))) return true; // disney / disneyland
  // Typos: one slip in a longer word, two in a long one; never in short words ("tower" isn't "towel").
  if (a[0] !== b[0] || long < 6) return false;
  return levenshtein(a, b) <= (long >= 9 ? 2 : 1);
}

/** All the ways an answer on the board can be said: "Island/Beach" -> ["island beach", "island", "beach"]. */
function variants(answer: string): string[][] {
  const base = answer.replace(/\(([^)]*)\)/g, ' ');
  const list = [answer, base, ...base.split(/\/|,|;|\bor\b/i)];
  const inner = answer.match(/\(([^)]*)\)/);
  if (inner) list.push(inner[1]);
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const v of list) {
    const t = tokens(v);
    const key = t.join(' ');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

function coverage(needles: string[], hay: string[]): number {
  if (!needles.length) return 0;
  let hit = 0;
  for (const n of needles) if (hay.some((h) => similar(n, h))) hit++;
  return hit / needles.length;
}

/** 0..1: how well a guess fits one answer. */
export function score(guess: string, answer: string): number {
  const g = tokens(guess);
  if (!g.length) return 0;
  const gNums = g.filter((w) => /^\d+$/.test(w));
  let best = 0;
  for (const v of variants(answer)) {
    const vNums = v.filter((w) => /^\d+$/.test(w));
    // Numeric answers ("7", "$30") need the same number.
    if (vNums.length && v.length === vNums.length) {
      if (gNums.length && vNums.every((n) => gNums.includes(n))) best = Math.max(best, 1);
      continue;
    }
    if (g.join(' ') === v.join(' ')) return 1;
    if (g.join('') === v.join('')) best = Math.max(best, 0.97); // "armchair" = "arm chair"
    const answerCovered = coverage(v, g); // every word of the answer is in the guess ("a comfy couch")
    const guessCovered = coverage(g, v); // the guess is part of the answer ("license" for "driver's license")
    if (answerCovered === 1 && guessCovered === 1) best = Math.max(best, 0.95);
    else if (answerCovered === 1 && g.length <= v.length + 3) best = Math.max(best, 0.88);
    else if (guessCovered === 1 && answerCovered >= 0.5) best = Math.max(best, 0.8);
    else if (answerCovered >= 0.66 && guessCovered >= 0.66) best = Math.max(best, 0.78);
  }
  return best;
}

export const MATCH_THRESHOLD = 0.75;

/**
 * Index of the answer a guess hits, or null. When several fit, the best fit wins, then the
 * higher-ranked answer.
 */
export function findAnswer(guess: string, answers: string[]): number | null {
  // Said exactly as on the board (whole answer first, then one side of "A/B").
  const plain = words(guess).join(' ');
  if (!plain) return null;
  const exact = answers.findIndex((a) => words(a).join(' ') === plain);
  if (exact >= 0) return exact;
  const side = answers.findIndex((a) => a.split('/').some((part) => words(part).join(' ') === plain));
  if (side >= 0) return side;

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
  const x = tokens(a).join(' ');
  return x.length > 0 && x === tokens(b).join(' ');
}
