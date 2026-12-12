// Run with: deno test src/party/engine.test.ts   (or: npx tsx src/party/engine.test.ts)
import { findAnswer, score, setLexicon, setLearned, questionKey, phrase, type Lexicon } from './match.ts';
import {
  createParty, reduce, publicView, members, lightningTotal, DEFAULT_SETTINGS, HOST_ACTIONS,
  type Action, type PartyState, type Survey, type Ctx,
} from './engine.ts';
import bankJson from './questions.json' with { type: 'json' };
import wordsJson from './words.json' with { type: 'json' };

type TestFn = (name: string, fn: () => void) => void;
const g = globalThis as unknown as { Deno?: { test: TestFn } };
const test: TestFn = g.Deno?.test ?? (await import('node:test')).test;
function eq<T>(actual: T, expected: T, msg = '') {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${msg} expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

const BANK = bankJson as unknown as Survey[];

test('matcher accepts what a lenient host would', () => {
  const furniture = ['Couch', 'Bed', 'Arm Chair'];
  eq(findAnswer('couch', furniture), 0);
  eq(findAnswer('a sofa', furniture), 0, 'synonym');
  eq(findAnswer('Beds', furniture), 1, 'plural');
  eq(findAnswer('armchair', furniture), 2, 'joined words');
  eq(findAnswer('recliner', furniture), null);
  eq(findAnswer('wrapping it', ['Wrap It', 'Remove Price Tag', 'Buy It']), 0, 'ing');
  eq(findAnswer('remove the price tag', ['Wrap It', 'Remove Price Tag', 'Buy It']), 1);
  eq(findAnswer('beach', ['Island/Beach', 'Park', 'Cabin/Lodge']), 0, 'slash');
  eq(findAnswer('cabin', ['Island/Beach', 'Park', 'Cabin/Lodge']), 2);
  eq(findAnswer('seven', ['7', '13', '3']), 0, 'number word');
  eq(findAnswer('13', ['7', '13', '3']), 1);
  eq(findAnswer('31', ['7', '13', '3']), null, 'numbers are exact');
  eq(findAnswer('hawaii', ['Disneyland/World', 'Hawii', 'Las Vegas']), 1, 'typo in data');
  eq(findAnswer('disney world', ['Disneyland/World', 'Hawii', 'Las Vegas']), 0);
  eq(findAnswer('vegas', ['Disneyland/World', 'Hawii', 'Las Vegas']), 2, 'part of answer');
  eq(findAnswer('drivers license', ["Driver's License", 'Graduation', 'Prom']), 0);
  eq(findAnswer('$30', ['$30', '$25', '$35']), 0);
  eq(findAnswer('thirty dollars', ['$30', '$25', '$35']), 0);
  eq(findAnswer('', ['Couch']), null);
  eq(score('the', 'The Bed') < 0.75, true, 'stop words alone never match');
});

test('matcher understands meanings and the way we say things in Lesotho', () => {
  setLexicon(wordsJson as unknown as Lexicon);
  const school = ['Report Card/Grades', 'Note From Teacher', 'Homework', 'Detention/Discipline'];
  eq(findAnswer('results', school), 0, 'results = report card');
  eq(findAnswer('my school report', school), 0);
  eq(findAnswer('marks', school), 0);
  eq(findAnswer('a letter from the teacher', school), 1);
  const store = ['Perfume', 'TV', 'Clothes/Shoes', 'Computer', 'CD'];
  eq(findAnswer('laptop', store), 3);
  eq(findAnswer('television', store), 1);
  eq(findAnswer('takkies', store), 2, 'South African English');
  eq(findAnswer('jeans', store), 2, 'a kind of clothing');
  eq(findAnswer('cologne', store), 0);
  eq(findAnswer('phone', store), null, 'phone is not a computer (the AI judge has the last word)');
  eq(findAnswer('music', store), null);
  eq(findAnswer('colour', ['Color', 'Size']), 0, 'British spelling');
  eq(findAnswer('robot', ['Traffic Light', 'Stop Sign']), 0, 'robot = traffic light');
  eq(findAnswer('koloi', ['Car', 'House']), 0, 'Sesotho');
  eq(findAnswer('hot dogs', ['Animals', 'Pets']), null, 'compounds keep their own meaning');
  eq(findAnswer('the sun shining in', ['Alarm', 'Kids', 'Work', 'Sunlight']), null, 'a sentence is left to the AI judge, not guessed from its last word');
});

test('matcher: the same thing said better or worse ("poor service" = "Bad Service")', () => {
  const restaurant = ['Dirty', 'Bad Service', 'Crowded', 'Bugs', 'Long Wait'];
  for (const g of ['service', 'Service.', 'servise', 'serivce', 'poor service', 'terrible service', 'very poor service', 'shocking service', 'the service was shocking', 'service was really bad', 'the worst service'])
    eq(findAnswer(g, restaurant), 1, g);
  for (const g of ['good service', 'great service', 'the service was not good', 'bad food'])
    eq(findAnswer(g, restaurant), null, `${g}: not the same thing`);
  eq(findAnswer('waited too long', restaurant), 4);
  eq(findAnswer('great grades', ['Good Grades', 'Bad Grades']), 0);
  eq(findAnswer('poor grades', ['Good Grades', 'Bad Grades']), 1);
  eq(findAnswer('bad people', ['Poor People', 'Rich People']), null, '"poor" on the board is about money');
  const bank = BANK.find((q) => q.q.startsWith('Why Might You Leave A Restaurant'));
  eq(bank?.a.some(([text]) => text === 'Bugs'), true, 'the spreadsheet\'s "Bugs Bunny" is fixed');
});

function makeGame(players: number, settings = DEFAULT_SETTINGS) {
  let t = 1_000_000;
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const ctx = (): Ctx => ({ now: (t += 500), bank: BANK, rand });
  let s: PartyState = createParty('ABCDE', { id: 'p0', name: 'Host' }, settings, t);
  const act = (a: Action) => (s = reduce(s, a, ctx()));
  for (let i = 1; i < players; i++) act({ t: 'hello', id: `p${i}`, name: `Player ${i}` });
  return { get s() { return s; }, act, ctx };
}

test('teams split evenly with odd and even player counts', () => {
  for (const n of [2, 3, 4, 5, 7, 10, 15]) {
    const game = makeGame(n);
    game.act({ t: 'makeTeams' });
    const a = members(game.s, 0).length;
    const b = members(game.s, 1).length;
    eq(a + b, n, `n=${n}`);
    eq(Math.abs(a - b) <= 1, true, `n=${n} balanced`);
  }
});

test('a full game: face-off, play, strikes, steal, rounds, lightning round', () => {
  for (const n of [2, 3, 6, 9]) {
    const game = makeGame(n);
    game.act({ t: 'makeTeams' });
    game.act({ t: 'start' });
    eq(game.s.phase, 'faceoff');
    eq(game.s.musicAt, game.s.createdAt, 'one stretch of music from the lobby through the rounds');
    eq(game.s.events.every((e) => typeof e.at === 'number' && e.at > game.s.createdAt), true, 'every event carries the host time it happened');
    let rounds = 0;
    let guard = 0;
    while (game.s.phase !== 'lightning' && game.s.phase !== 'gameOver' && guard++ < 500) {
      const s = game.s;
      const r = s.round!;
      if (s.phase === 'faceoff') {
        if (!r.buzzedBy) game.act({ t: 'buzz', by: r.face[guard % 2]! });
        else game.act({ t: 'answer', by: r.faceTurn!, text: guard % 3 ? r.answers[1].text : 'zzzz' });
      } else if (s.phase === 'decide') {
        const by = members(s, r.control!)[0].id;
        game.act({ t: 'decide', by, play: guard % 2 === 0 });
      } else if (s.phase === 'play') {
        const by = members(s, r.control!)[0].id;
        // Alternate right answers and misses so steals happen too.
        const hidden = r.answers.findIndex((_, i) => !r.revealed[i]);
        game.act({ t: 'answer', by, text: guard % 4 === 0 ? 'qqqq' : r.answers[hidden].text });
      } else if (s.phase === 'steal') {
        const by = members(s, (1 - r.control!) as 0 | 1)[0].id;
        game.act({ t: 'answer', by, text: guard % 2 ? 'nope nope' : r.answers.find((_, i) => !r.revealed[i])!.text });
      } else if (s.phase === 'roundEnd') {
        eq(r.revealed.every(Boolean), true, 'all answers shown at round end');
        rounds++;
        game.act({ t: 'nextRound' });
      }
      // Nobody ever sees a hidden answer.
      const view = publicView(game.s, 0);
      if (view.round) view.round.answers.forEach((a, i) => eq(a === null, !game.s.round!.revealed[i], 'hidden answers stay hidden'));
    }
    eq(rounds >= 4, true, `played all rounds (n=${n})`);
    eq(game.s.phase, 'lightning');
    // The music restarts (in sync on every phone) when the Lightning round starts and at the finale.
    const lightningAt = game.s.musicAt!;
    eq(lightningAt > game.s.createdAt, true, 'music segment restarts for the lightning round');
    const l = () => game.s.lightning!;
    const team = members(game.s, l().team);
    game.act({ t: 'lpick', by: team[0].id, slot: 0, id: team[0].id });
    if (team.length > 1) game.act({ t: 'lpick', by: team[0].id, slot: 1, id: team[team.length - 1].id });
    eq(l().stage, 'p1');
    const [p1, p2] = l().players as [string, string];
    game.act({ t: 'lstart', by: p1 });
    for (let i = 0; i < 5; i++) {
      game.act({ t: 'lanswer', by: p1, slot: i, text: BANK.find((q) => q.q === l().questions[i].q)!.a[0][0] });
    }
    eq(l().stage, 'r1');
    // Player 1's answers stay secret from the view until revealed.
    eq(publicView(game.s, 0).lightning!.entries[0][0]!.points, undefined);
    for (let i = 0; i < 5; i++) game.act({ t: 'lreveal' });
    game.act({ t: 'lnext' });
    eq(l().stage, 'p2');
    game.act({ t: 'lstart', by: p2 });
    const top = BANK.find((q) => q.q === l().questions[0].q)!.a;
    game.act({ t: 'lanswer', by: p2, slot: 0, text: top[0][0] });
    eq(game.s.events[game.s.events.length - 1].kind, 'lreject', 'repeat of player 1 rejected');
    game.act({ t: 'lanswer', by: p2, slot: 0, text: top[1][0] });
    game.act({ t: 'lpass', by: p2, slot: 1 });
    game.act({ t: 'ldone', by: p2 });
    eq(l().stage, 'r2');
    for (let i = 0; i < 6; i++) game.act({ t: 'lreveal' });
    eq(game.s.phase, 'gameOver');
    eq(lightningTotal(l()) > 0, true);
    eq(game.s.musicAt! > lightningAt, true, 'music segment restarts at game over');
  }
});

test('tie after the last round goes to sudden death', () => {
  const game = makeGame(4, { rounds: 3, lightning: false, familyFriendly: true });
  game.act({ t: 'makeTeams' });
  game.act({ t: 'start' });
  // Each round: the face-off winner gets the top answer, then the steal fails... force equal scores.
  let guard = 0;
  while (game.s.round!.no <= 3 && guard++ < 50) {
    const r = game.s.round!;
    if (game.s.phase === 'faceoff' && !r.buzzedBy) game.act({ t: 'buzz', by: r.face[0]! });
    else if (game.s.phase === 'faceoff') game.act({ t: 'answer', by: r.faceTurn!, text: 'zzzz' });
    else break;
  }
  // Set a tie directly and finish the last round.
  const s = structuredClone(game.s);
  s.teams[0].score = 100;
  s.teams[1].score = 100;
  s.phase = 'roundEnd';
  s.round!.no = 3;
  const next = reduce(s, { t: 'nextRound' }, game.ctx());
  eq(next.phase, 'faceoff');
  eq(next.round!.suddenDeath, true);
  const r = next.round!;
  let after = reduce(next, { t: 'buzz', by: r.face[1]! }, game.ctx());
  after = reduce(after, { t: 'answer', by: r.face[1]!, text: r.answers[0].text }, game.ctx());
  eq(after.phase, 'roundEnd');
  eq(after.round!.winner, after.players.find((p) => p.id === r.face[1])!.team);
  after = reduce(after, { t: 'nextRound' }, game.ctx());
  eq(after.phase, 'gameOver');
});

test('late joiners go to the smaller team; host-only actions are listed', () => {
  const game = makeGame(3);
  game.act({ t: 'makeTeams' });
  const before = [members(game.s, 0).length, members(game.s, 1).length];
  game.act({ t: 'hello', id: 'late', name: 'Late' });
  const team = game.s.players.find((p) => p.id === 'late')!.team!;
  eq(before[team] <= before[1 - team], true);
});

test("the AI judge's verdicts: a match, or the strike, with 'Checking the survey' in between", () => {
  const game = makeGame(4);
  game.act({ t: 'makeTeams' });
  game.act({ t: 'start' });
  let r = game.s.round!;
  const first = r.face[0]!;
  game.act({ t: 'buzz', by: first });
  game.act({ t: 'judging', by: first, text: 'to wake up' });
  eq(game.s.judging, { by: first, text: 'to wake up' }, 'everyone sees it is being checked');
  eq(publicView(game.s, 0).judging, { by: first, text: 'to wake up' }, 'nothing secret in it');
  eq(HOST_ACTIONS.has('judging') && HOST_ACTIONS.has('ljudge'), true, "only the host's phone sends verdicts");
  game.act({ t: 'hello', id: 'p1', name: 'Player 1' });
  eq(game.s.judging !== null, true, 'a heartbeat does not end it');
  // The verdict: the top answer.
  game.act({ t: 'answer', by: first, text: 'to wake up', force: 0 });
  r = game.s.round!;
  eq(r.revealed[0], true);
  eq(game.s.judging, null, 'the answer ends the check');
  eq(game.s.phase, 'decide', 'the top answer wins the face-off');
  eq(game.s.events.some((e) => e.kind === 'reveal' && e.ai === true && e.text === 'to wake up'), true, 'marked as the AI judge');
  // No verdict: the strike stands as usual.
  const team = r.control!;
  const by = members(game.s, team)[0].id;
  game.act({ t: 'decide', by, play: true });
  game.act({ t: 'judging', by, text: 'xyzzy' });
  game.act({ t: 'answer', by, text: 'xyzzy' });
  eq(game.s.round!.strikes, 1);
  eq(game.s.judging, null);
  // A verdict for an answer already on the board is "already said", not a strike.
  game.act({ t: 'answer', by, text: 'wake up', force: 0 });
  eq(game.s.events[game.s.events.length - 1].kind, 'dup');
  eq(game.s.round!.strikes, 1);
  // Clearing it.
  game.act({ t: 'judging', by, text: 'qq' });
  game.act({ t: 'judging' });
  eq(game.s.judging, null);
  eq(reduce(game.s, { t: 'judging' }, game.ctx()) === game.s, true, 'nothing to clear');
  // Moving on ends a check too.
  game.act({ t: 'judging', by, text: 'qq' });
  game.act({ t: 'newQuestion' });
  eq(game.s.judging, null);
});

test("the AI judge's Lightning verdicts land before the reveal, never after", () => {
  const game = makeGame(3);
  game.act({ t: 'makeTeams' });
  const s = structuredClone(game.s);
  s.settings = { ...s.settings, rounds: 3 };
  s.phase = 'roundEnd';
  s.teams[0].score = 300;
  s.round = { no: 3, multiplier: 3, suddenDeath: false, question: 'q', answers: [{ text: 'A', points: 1 }], revealed: [true], wonBy: [0], strikes: 0, bank: 0, control: 0, face: [null, null], buzzedBy: null, faceTurn: null, faceTries: [], up: null, winner: 0 };
  let st = reduce(s, { t: 'nextRound' }, game.ctx());
  eq(st.phase, 'lightning');
  st = reduce(st, { t: 'lrandom' }, game.ctx());
  const p1 = st.lightning!.players[0]!;
  st = reduce(st, { t: 'lstart', by: p1 }, game.ctx());
  st = reduce(st, { t: 'lanswer', by: p1, slot: 0, text: 'a sentence the matcher cannot place' }, game.ctx());
  const top = st.lightning!.questions[0].answers[0].points;
  // While the clock runs.
  st = reduce(st, { t: 'ljudge', player: 0, slot: 0, idx: 0 }, game.ctx());
  eq(st.lightning!.entries[0][0]!.points, top, 'scored');
  eq(publicView(st, 0).lightning!.entries[0][0]!.points, undefined, 'still secret until the reveal');
  eq(reduce(st, { t: 'ljudge', player: 0, slot: 0, idx: 1 }, game.ctx()) === st, true, 'only once');
  for (let i = 1; i < 5; i++) st = reduce(st, { t: 'lanswer', by: p1, slot: i, text: 'xqzv nonsense' }, game.ctx());
  eq(st.lightning!.stage, 'r1');
  // After the turn, before its reveal: still fine.
  st = reduce(st, { t: 'ljudge', player: 0, slot: 3, idx: 0 }, game.ctx());
  eq(st.lightning!.entries[0][3]!.points > 0, true, 'judged after the clock, before the reveal');
  st = reduce(st, { t: 'lreveal' }, game.ctx());
  st = reduce(st, { t: 'lreveal' }, game.ctx());
  eq(reduce(st, { t: 'ljudge', player: 0, slot: 1, idx: 0 }, game.ctx()) === st, true, 'never after it is shown');
  eq(reduce(st, { t: 'ljudge', player: 1, slot: 2, idx: 0 }, game.ctx()) === st, true, 'not for player 2 before they answer');
  // Learned answers apply next time the same question comes up.
  setLearned((q) => (q === questionKey('Name Something You Can Test In The Store Before Buying It') ? new Map([['Computer', new Set([phrase('a phone')])]]) : undefined));
  const store = ['Perfume', 'TV', 'Clothes/Shoes', 'Computer', 'CD'];
  eq(findAnswer('phone', store, 'Name Something You Can Test In The Store Before Buying It'), 3, 'learned');
  eq(findAnswer('phones', store, 'Name something you can test in the store before buying it.'), 3, 'any wording of the same question');
  eq(findAnswer('phone', store, 'Another question'), null, 'only for that question');
  setLearned(() => undefined);
});
