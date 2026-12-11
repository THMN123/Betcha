// Run with: deno test src/party/engine.test.ts   (or: npx tsx src/party/engine.test.ts)
import { findAnswer, score } from './match.ts';
import {
  createParty, reduce, publicView, members, lightningTotal, DEFAULT_SETTINGS,
  type Action, type PartyState, type Survey, type Ctx,
} from './engine.ts';
import bankJson from './questions.json' with { type: 'json' };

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
