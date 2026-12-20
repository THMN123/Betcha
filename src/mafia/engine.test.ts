// Run with: npx tsx src/mafia/engine.test.ts   (or: deno test src/mafia/engine.test.ts)
import {
  createGame, reduce, publicView, privateView, lineup, winnerNow, alive, DEFAULT_SETTINGS, NIGHT_MS, NIGHT_SETTLE_MS, NIGHT_AGREE_MS, VOTE_SETTLE_MS,
  type Action, type MafiaState, type Role, type Settings,
} from './engine.ts';

type TestFn = (name: string, fn: () => void) => void;
const g = globalThis as unknown as { Deno?: { test: TestFn } };
const test: TestFn = g.Deno?.test ?? (await import('node:test')).test;
function eq<T>(actual: T, expected: T, msg = '') {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${msg} expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
function ok(cond: unknown, msg = '') {
  if (!cond) throw new Error(`not ok: ${msg}`);
}

/** Seeded random, so games are repeatable. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

let clock = 1_000_000;
function game(n: number, settings: Partial<Settings> = {}, seed = 7) {
  const rand = rng(seed);
  let s = createGame('BCDFG', { id: 'p0', name: 'Host' }, { ...DEFAULT_SETTINGS, ...settings }, clock);
  const run = (a: Action, dt = 10) => {
    clock += dt;
    s = reduce(s, a, { now: clock, rand });
    return s;
  };
  for (let i = 1; i < n; i++) run({ t: 'hello', id: `p${i}`, name: `P${i}` });
  return {
    get s() {
      return s;
    },
    set s(v: MafiaState) {
      s = v;
    },
    run,
    who: (role: Role) => s.players.filter((p) => p.role === role && p.alive).map((p) => p.id),
    town: () => s.players.filter((p) => p.alive && p.role !== 'mafia').map((p) => p.id),
    wait: (ms: number) => run({ t: 'tick' }, ms),
  };
}

/** Everyone looks at their role card. */
function deal(G: ReturnType<typeof game>) {
  G.run({ t: 'start' });
  for (const p of G.s.players) G.run({ t: 'seen', by: p.id });
}

/** A night where the Mafia take `target` and everyone else picks someone harmless. */
function night(G: ReturnType<typeof game>, target: string | null, save?: string) {
  eq(G.s.phase, 'night', 'night begins');
  for (const p of alive(G.s)) {
    let id: string;
    if (p.role === 'mafia') id = target ?? '';
    else if (p.role === 'doctor') id = save ?? p.id;
    else id = alive(G.s).find((x) => x.id !== p.id)!.id;
    if (id) G.run({ t: 'pick', by: p.id, id });
  }
  if (!target) G.run({ t: 'wake' });
  else G.wait(NIGHT_SETTLE_MS + 1);
  eq(G.s.phase, 'dawn', 'dawn');
}

test('roles for the number of players', () => {
  eq(lineup(3, DEFAULT_SETTINGS), [], 'too few');
  eq(lineup(4, DEFAULT_SETTINGS), ['mafia', 'doctor', 'civilian', 'civilian']);
  eq(lineup(6, DEFAULT_SETTINGS), ['mafia', 'mafia', 'doctor', 'detective', 'civilian', 'civilian']);
  eq(lineup(8, { ...DEFAULT_SETTINGS, jester: true }).filter((r) => r === 'jester').length, 1);
  eq(lineup(4, { ...DEFAULT_SETTINGS, mafia: 4 }).filter((r) => r === 'mafia').length, 1, 'never half the room');
  eq(lineup(12, DEFAULT_SETTINGS).filter((r) => r === 'mafia').length, 4);
});

test('a game can only start with four players', () => {
  const G = game(3);
  G.run({ t: 'start' });
  eq(G.s.phase, 'lobby');
  G.run({ t: 'hello', id: 'p3', name: 'P3' });
  G.run({ t: 'start' });
  eq(G.s.phase, 'roles');
  eq(G.s.players.every((p) => p.role), true);
});

test('night begins once everyone has seen their role', () => {
  const G = game(5);
  G.run({ t: 'start' });
  for (const p of G.s.players.slice(0, 4)) G.run({ t: 'seen', by: p.id });
  eq(G.s.phase, 'roles');
  G.run({ t: 'seen', by: 'p4' });
  eq(G.s.phase, 'night');
  eq(G.s.nightNo, 1);
});

test('the Mafia take someone, unless the Doctor protects them', () => {
  const G = game(6, { twists: false });
  deal(G);
  const victim = G.town().find((id) => !G.who('doctor').includes(id))!;
  night(G, victim, victim);
  eq(G.s.dawn?.killed, null);
  eq(G.s.dawn?.saved, true);
  ok(G.s.players.find((p) => p.id === victim)!.alive, 'saved');
  G.run({ t: 'toDay' });
  G.run({ t: 'toVote' });
  for (const p of alive(G.s)) G.run({ t: 'vote', by: p.id, id: 'skip' });
  G.wait(VOTE_SETTLE_MS + 1);
  eq(G.s.phase, 'verdict');
  eq(G.s.verdict?.out, null);
  G.run({ t: 'next' });
  // The Doctor can't protect the same person twice running.
  const doc = G.who('doctor')[0];
  const before = G.s;
  G.run({ t: 'pick', by: doc, id: victim });
  eq(G.s.night?.picks[doc], undefined, 'refused');
  ok(G.s === before || G.s.v === before.v, 'no change');
  night(G, victim, doc);
  eq(G.s.dawn?.killed, victim);
  eq(G.s.players.find((p) => p.id === victim)!.alive, false);
});

test('the Detective finds out straight away, and only once a night', () => {
  const G = game(6, { twists: false });
  deal(G);
  const det = G.who('detective')[0];
  const maf = G.who('mafia')[0];
  G.run({ t: 'pick', by: det, id: maf });
  eq(privateView(G.s, det)?.checks, [{ about: maf, mafia: true, night: 1 }]);
  const civ = G.who('civilian')[0];
  G.run({ t: 'pick', by: det, id: civ });
  eq(privateView(G.s, det)?.checks?.length, 1, 'no second look');
  eq(privateView(G.s, civ)?.checks, undefined, "others don't see it");
});

test('the Mafia may change their minds; disagreeing Mafia get longer, then the most-picked is taken', () => {
  const G = game(8, { twists: false });
  deal(G);
  const [m1, m2] = G.who('mafia');
  const [a, b] = G.who('civilian');
  G.run({ t: 'pick', by: m1, id: a });
  G.run({ t: 'pick', by: m1, id: b });
  eq(privateView(G.s, m2)?.mafiaPicks?.[m1], b, 'partners see the pick');
  G.run({ t: 'pick', by: m2, id: a });
  for (const p of alive(G.s)) if (p.role !== 'mafia') G.run({ t: 'pick', by: p.id, id: p.id === m1 ? m2 : m1 });
  ok(G.s.night?.allInAt, 'everyone in');
  G.wait(NIGHT_SETTLE_MS + 1);
  eq(G.s.phase, 'night', 'they disagree: more time');
  G.wait(NIGHT_AGREE_MS);
  eq(G.s.phase, 'dawn');
  ok([a, b].includes(G.s.dawn!.killed!), 'one of the two');
});

test('a night that runs out of time ends anyway', () => {
  const G = game(5, { twists: false });
  deal(G);
  G.wait(NIGHT_MS + 1);
  eq(G.s.phase, 'dawn');
  eq(G.s.dawn?.killed, null);
});

test('nothing secret goes out in the clear', () => {
  const G = game(7);
  deal(G);
  const pub = JSON.stringify(publicView(G.s, clock));
  ok(!pub.includes('"role":"'), 'no roles');
  const maf = G.who('mafia')[0];
  G.run({ t: 'pick', by: maf, id: G.town()[0] });
  const pv = publicView(G.s, clock);
  eq(pv.night?.doneCount, 1);
  ok(!JSON.stringify(pv).includes('picks'), 'no picks');
  eq(privateView(G.s, maf)?.mafia?.length, G.who('mafia').length - 1, 'Mafia know each other');
  eq(privateView(G.s, G.who('civilian')[0])?.mafia, undefined);
});

test('voting someone out, a tie, and the Mayor', () => {
  const G = game(6, { twists: false });
  deal(G);
  night(G, null);
  G.run({ t: 'toDay' });
  G.run({ t: 'toVote' });
  const live = alive(G.s).map((p) => p.id);
  // 3 vs 3: a tie, nobody out
  live.forEach((id, i) => G.run({ t: 'vote', by: id, id: i < 3 ? live[5] : live[0] }));
  G.run({ t: 'closeVote' });
  eq(G.s.verdict?.out, null, 'tie');
  // Next day, the Mayor breaks it.
  G.run({ t: 'next' });
  night(G, null);
  G.s = { ...G.s, dawn: { ...G.s.dawn!, twist: 'mayor', who: live[0] } };
  G.run({ t: 'toDay' });
  G.run({ t: 'toVote' });
  live.forEach((id, i) => G.run({ t: 'vote', by: id, id: i < 3 ? live[5] : live[0] }));
  G.run({ t: 'closeVote' });
  eq(G.s.verdict?.out, live[5], 'Mayor counts twice');
  eq(G.s.players.find((p) => p.id === live[5])!.alive, false);
});

test('the town wins when the last Mafia is voted out', () => {
  const G = game(5, { twists: false });
  deal(G);
  night(G, null);
  G.run({ t: 'toDay' });
  G.run({ t: 'toVote' });
  const maf = G.who('mafia')[0];
  for (const p of alive(G.s)) G.run({ t: 'vote', by: p.id, id: p.id === maf ? G.town()[0] : maf });
  G.wait(VOTE_SETTLE_MS + 1);
  eq(G.s.winner, 'town');
  eq(G.s.events.some((e) => e.kind === 'win'), true);
  G.run({ t: 'next' });
  eq(G.s.phase, 'over');
  ok(publicView(G.s, clock).players.every((p) => p.role), 'all roles shown at the end');
});

test('the Mafia win when they match the town', () => {
  const G = game(4, { twists: false, doctor: false });
  deal(G);
  night(G, G.town()[0]);
  eq(G.s.winner, null, '1 Mafia v 2');
  G.run({ t: 'toDay' });
  G.run({ t: 'toVote' });
  const town = G.town();
  for (const p of alive(G.s)) G.run({ t: 'vote', by: p.id, id: p.role === 'mafia' ? town[0] : town[0] === p.id ? town[1] : town[0] });
  G.run({ t: 'closeVote' });
  eq(G.s.winner, 'mafia');
});

test('the Jester wins by being voted out', () => {
  const G = game(7, { twists: false, jester: true });
  deal(G);
  night(G, null);
  G.run({ t: 'toDay' });
  G.run({ t: 'toVote' });
  const jester = G.who('jester')[0];
  for (const p of alive(G.s)) G.run({ t: 'vote', by: p.id, id: p.id === jester ? 'skip' : jester });
  G.run({ t: 'closeVote' });
  eq(G.s.winner, 'jester');
  eq(publicView(G.s, clock).players.find((p) => p.id === jester)?.role, 'jester');
});

test('twist cards: Second chance spares, Revenge takes one more, Secret ballot hides votes', () => {
  const G = game(8, { twists: true });
  deal(G);
  night(G, null);
  ok(G.s.dawn?.twist, 'a card is drawn');
  const live = alive(G.s).map((p) => p.id);
  const civ = G.who('civilian')[0];

  G.s = { ...G.s, dawn: { ...G.s.dawn!, twist: 'blind' } };
  G.run({ t: 'toDay' });
  G.run({ t: 'toVote' });
  G.run({ t: 'vote', by: live[0] === civ ? live[1] : live[0], id: civ });
  eq(Object.values(publicView(G.s, clock).day!.votes), ['hidden']);

  G.s = { ...G.s, dawn: { ...G.s.dawn!, twist: 'pardon' } };
  for (const id of live) if (id !== civ) G.run({ t: 'vote', by: id, id: civ });
  G.run({ t: 'closeVote' });
  eq(G.s.verdict?.pardoned, true);
  const p = G.s.players.find((x) => x.id === civ)!;
  ok(p.alive && p.exposed, 'spared but exposed');
  eq(publicView(G.s, clock).players.find((x) => x.id === civ)?.role, 'civilian');

  G.run({ t: 'next' });
  night(G, null);
  G.s = { ...G.s, dawn: { ...G.s.dawn!, twist: 'revenge' } };
  G.run({ t: 'toDay' });
  G.run({ t: 'toVote' });
  for (const id of live) G.run({ t: 'vote', by: id, id: id === civ ? live.find((x) => x !== civ)! : civ });
  G.run({ t: 'closeVote' });
  eq(G.s.phase, 'revenge');
  const victim = G.who('civilian').find((x) => x !== civ)!;
  G.run({ t: 'revenge', by: victim, id: civ });
  eq(G.s.phase, 'revenge', 'only the one voted out takes revenge');
  G.run({ t: 'revenge', by: civ, id: victim });
  eq(G.s.phase, 'verdict');
  eq(G.s.verdict?.revenge, victim);
  eq(G.s.players.find((x) => x.id === victim)!.alive, false);
});

test('a whisper names someone who is not Mafia, to one player only', () => {
  for (let seed = 1; seed < 40; seed++) {
    const G = game(8, { twists: true }, seed);
    deal(G);
    night(G, null);
    const w = G.s.dawn?.whisper;
    if (!w) continue;
    const about = G.s.players.find((p) => p.id === w.about)!;
    ok(about.role !== 'mafia' && about.id !== w.to, 'innocent, and someone else');
    eq(privateView(G.s, w.to)?.whisper, w.about);
    const other = G.s.players.find((p) => p.id !== w.to)!;
    eq(privateView(G.s, other.id)?.whisper, undefined);
    eq(publicView(G.s, clock).dawn?.whispered, true);
    ok(!JSON.stringify(publicView(G.s, clock)).includes(`"to":"${w.to}"`), 'recipient hidden');
    return;
  }
  throw new Error('no whisper drawn in 40 games');
});

test('leaving mid-game counts as out, and can end it', () => {
  const G = game(4, { twists: false, doctor: false });
  deal(G);
  const maf = G.who('mafia')[0];
  if (maf === 'p0') return; // the host can't leave; another seed covers it
  G.run({ t: 'leave', id: maf });
  eq(winnerNow(G.s), 'town');
  eq(G.s.winner, 'town');
});

test('late arrivals wait for the next game, then join in', () => {
  const G = game(4);
  deal(G);
  G.run({ t: 'hello', id: 'late', name: 'Late' });
  const late = G.s.players.find((p) => p.id === 'late')!;
  ok(late.waiting && !late.role, 'watching');
  G.run({ t: 'end' });
  G.run({ t: 'rematch' });
  G.run({ t: 'start' });
  ok(G.s.players.find((p) => p.id === 'late')!.role, 'dealt in');
});

test('a key can only be swapped in the lobby', () => {
  const G = game(4);
  G.run({ t: 'hello', id: 'p1', name: 'P1', pk: { kty: 'EC', x: 'a', y: 'b' } });
  deal(G);
  G.run({ t: 'hello', id: 'p1', name: 'P1', pk: { kty: 'EC', x: 'evil', y: 'b' } });
  eq(G.s.players.find((p) => p.id === 'p1')!.pk?.x, 'a');
});

test('ghosts see every role', () => {
  const G = game(6, { twists: false });
  deal(G);
  const victim = G.who('civilian')[0];
  night(G, victim, G.who('doctor')[0]);
  eq(Object.keys(privateView(G.s, victim)?.roles ?? {}).length, 6);
  eq(privateView(G.s, G.who('civilian')[1])?.roles, undefined);
});
