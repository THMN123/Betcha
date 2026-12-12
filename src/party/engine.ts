/**
 * Survey Showdown: a team party game about guessing the most popular survey answers.
 *
 * The host's phone runs the game: it holds this state (including the hidden answers), applies
 * every action through `reduce`, and broadcasts `publicView(state)` to everyone, itself included,
 * so nobody (not even the host) sees an answer before it's won.
 *
 * Flow: lobby -> teams -> rounds (face-off -> play or pass -> guesses / 3 strikes -> steal ->
 * round end) -> sudden death if tied -> lightning round -> game over.
 */
import { findAnswer, sameWords } from './match.ts';

export type TeamIdx = 0 | 1;

export interface Settings {
  rounds: 3 | 4 | 5;
  lightning: boolean;
  familyFriendly: boolean;
}

export const DEFAULT_SETTINGS: Settings = { rounds: 4, lightning: true, familyFriendly: true };

/** A survey question: answers sorted by points, most popular first. `x` marks grown-up content. */
export interface Survey {
  q: string;
  a: [string, number][];
  x?: 1;
}

export interface Player {
  id: string;
  name: string;
  avatar?: string;
  team: TeamIdx | null;
  /** A shared screen (TV/laptop) that shows the board but doesn't play. */
  screen?: boolean;
  joinedAt: number;
  lastSeen: number;
}

export interface Team {
  name: string;
  score: number;
  /** Rotation pointers: who answers next in play, and who goes to the next face-off. */
  turn: number;
  face: number;
}

export type Phase = 'lobby' | 'teams' | 'faceoff' | 'decide' | 'play' | 'steal' | 'roundEnd' | 'lightning' | 'gameOver';

export interface FaceoffTry {
  by: string;
  team: TeamIdx;
  text: string;
  /** Answer index it hit, or null. */
  hit: number | null;
}

export interface Round {
  no: number;
  multiplier: number;
  suddenDeath: boolean;
  question: string;
  answers: { text: string; points: number }[];
  revealed: boolean[];
  /** Which team won each revealed answer (null: shown at the end, nobody won it). */
  wonBy: (TeamIdx | null)[];
  strikes: number;
  bank: number;
  control: TeamIdx | null;
  /** The two players at the buzzers. */
  face: [string | null, string | null];
  buzzedBy: string | null;
  /** Face-off player whose answer is awaited. */
  faceTurn: string | null;
  faceTries: FaceoffTry[];
  /** Suggested speaker in play/steal (anyone on the team may type). */
  up: string | null;
  winner: TeamIdx | null;
}

export interface LightningEntry {
  text: string;
  hit: number | null;
  points: number;
  passed?: boolean;
  /** Times this question was passed (passed questions come back round, least-passed first). */
  passes?: number;
}

export type LightningStage = 'pick' | 'p1' | 'r1' | 'p2' | 'r2' | 'done';

export interface Lightning {
  team: TeamIdx;
  players: [string | null, string | null];
  questions: { q: string; answers: { text: string; points: number }[] }[];
  stage: LightningStage;
  /** Host clock time the answering player started the clock, or null before they start. */
  startedAt: number | null;
  entries: [(LightningEntry | null)[], (LightningEntry | null)[]];
  /** How many of the current reveal stage's answers are shown. */
  shown: number;
  target: number;
}

export type FeedbackKind = 'reveal' | 'strike' | 'dup' | 'buzz' | 'control' | 'roundWin' | 'steal' | 'lreject' | 'lreveal' | 'win' | 'teams';

export interface Feedback {
  n: number;
  kind: FeedbackKind;
  team?: TeamIdx | null;
  by?: string;
  text?: string;
  idx?: number;
  points?: number;
  /** Host clock time (ms) when it happened: phones play its sound together, from this. */
  at?: number;
  /** The host ruled that an answer the game had turned down counts. */
  ok?: boolean;
}

/**
 * The last answer the game turned down, which the host may rule counts ("results" for "Report
 * Card"). `before` is the round as it was just before that answer, so accepting it replays the answer
 * as a hit. It holds hidden answers: publicView sends only `by` and `text`.
 */
export interface Challenge {
  by: string;
  text: string;
  before: { phase: Phase; round: Round; teams: [Team, Team] };
}

export interface PartyState {
  v: number;
  code: string;
  hostId: string;
  settings: Settings;
  phase: Phase;
  players: Player[];
  teams: [Team, Team];
  round: Round | null;
  lightning: Lightning | null;
  winner: TeamIdx | null;
  /** Questions already used (host only). */
  used: number[];
  /** Recent events (newest last) so every phone can play the same sounds and animations. */
  events: Feedback[];
  createdAt: number;
  /**
   * Host time when the current stretch of music began (the theme from the lobby on, the Lightning
   * round's loop, the finale). Every device works out the same spot in the song from it, so phones
   * play in sync. Missing in games saved before it existed: use createdAt.
   */
  musicAt?: number;
  /** The answer the host may still rule counts (see Challenge). */
  challenge?: Challenge | null;
}

/** Which stretch of music a phase belongs to: it restarts (in sync everywhere) when this changes. */
export function musicSegment(phase: Phase): 'main' | 'lightning' | 'finale' {
  return phase === 'lightning' ? 'lightning' : phase === 'gameOver' ? 'finale' : 'main';
}

export const LIGHTNING_SECONDS: [number, number] = [20, 25];
export const LIGHTNING_TARGET = 200;
export const LIGHTNING_QUESTIONS = 5;
/** Extra time the host allows past the clock before closing a lightning turn itself. */
export const LIGHTNING_GRACE_MS = 4000;
export const ONLINE_MS = 25_000;

const MULTIPLIERS: Record<Settings['rounds'], number[]> = { 3: [1, 2, 3], 4: [1, 1, 2, 3], 5: [1, 1, 2, 2, 3] };

export function multipliers(settings: Settings): number[] {
  return MULTIPLIERS[settings.rounds] ?? MULTIPLIERS[4];
}

const TEAM_NAMES = [
  'Comets', 'Rockets', 'Lions', 'Tigers', 'Mangoes', 'Pineapples', 'Thunder', 'Lightning', 'Dragons', 'Phoenix',
  'Sharks', 'Dolphins', 'Jaguars', 'Falcons', 'Wolves', 'Panthers', 'Reindeer', 'Snowflakes', 'Gingerbreads',
  'Candy Canes', 'Elves', 'Jingle Bells', 'Stars', 'Fireflies',
];

export type Action =
  | { t: 'hello'; id: string; name: string; avatar?: string; screen?: boolean }
  | { t: 'leave'; id: string }
  | { t: 'remove'; id: string }
  | { t: 'moveTeam'; id: string }
  | { t: 'settings'; settings: Settings }
  | { t: 'makeTeams' }
  | { t: 'start' }
  | { t: 'buzz'; by: string }
  | { t: 'answer'; by: string; text: string; /** Host ruling: the answer it hits (see 'accept'). */ force?: number }
  | { t: 'decide'; by: string; play: boolean }
  | { t: 'nextRound' }
  | { t: 'skipPair' }
  | { t: 'newQuestion' }
  | { t: 'undoStrike' }
  /** Host: the answer just turned down counts, as answer `idx`. */
  | { t: 'accept'; idx: number }
  /** Host, once Lightning answers are shown: `player`'s answer at `slot` counts, as answer `idx`. */
  | { t: 'laccept'; player: 0 | 1; slot: number; idx: number }
  | { t: 'lpick'; by: string; slot: 0 | 1; id: string }
  | { t: 'lrandom' }
  | { t: 'lstart'; by: string }
  | { t: 'lanswer'; by: string; slot: number; text: string }
  | { t: 'lpass'; by: string; slot: number }
  | { t: 'ldone'; by: string }
  | { t: 'ltimeout' }
  | { t: 'lreveal' }
  | { t: 'lnext' }
  | { t: 'end' }
  | { t: 'rematch'; newTeams: boolean };

/** Host-only actions (players' phones can't send these). */
export const HOST_ACTIONS = new Set<Action['t']>([
  'remove', 'moveTeam', 'settings', 'makeTeams', 'start', 'nextRound', 'skipPair', 'newQuestion', 'undoStrike', 'accept', 'laccept', 'lrandom',
  'ltimeout', 'lreveal', 'lnext', 'end', 'rematch',
]);

export interface Ctx {
  now: number;
  bank: Survey[];
  rand?: () => number;
}

// ---------------------------------------------------------------- helpers

export function createParty(code: string, host: { id: string; name: string; avatar?: string }, settings: Settings, now: number): PartyState {
  return {
    v: 1,
    code,
    hostId: host.id,
    settings,
    phase: 'lobby',
    players: [{ id: host.id, name: host.name, avatar: host.avatar, team: null, joinedAt: now, lastSeen: now }],
    teams: [
      { name: 'Team 1', score: 0, turn: 0, face: 0 },
      { name: 'Team 2', score: 0, turn: 0, face: 0 },
    ],
    round: null,
    lightning: null,
    winner: null,
    used: [],
    events: [],
    createdAt: now,
    musicAt: now,
  };
}

export function members(s: Pick<PartyState, 'players'>, team: TeamIdx): Player[] {
  return s.players.filter((p) => p.team === team && !p.screen).sort((a, b) => a.joinedAt - b.joinedAt);
}

export function isOnline(p: Player, now: number): boolean {
  return now - p.lastSeen < ONLINE_MS;
}

export function playerTeam(s: Pick<PartyState, 'players'>, id: string): TeamIdx | null {
  return s.players.find((p) => p.id === id)?.team ?? null;
}

export function other(t: TeamIdx): TeamIdx {
  return t === 0 ? 1 : 0;
}

function shuffle<T>(list: T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** The next player in a team's rotation, preferring people whose phones are connected. */
function rotate(s: PartyState, team: TeamIdx, key: 'turn' | 'face', now: number): string | null {
  const list = members(s, team);
  if (!list.length) return null;
  const t = s.teams[team];
  for (let k = 0; k < list.length; k++) {
    const p = list[(t[key] + k) % list.length];
    if (isOnline(p, now)) {
      t[key] = (t[key] + k + 1) % list.length;
      return p.id;
    }
  }
  const p = list[t[key] % list.length];
  t[key] = (t[key] + 1) % list.length;
  return p.id;
}

function pickSurvey(s: PartyState, ctx: Ctx, min: number, max: number): Survey | null {
  const rand = ctx.rand ?? Math.random;
  const used = new Set(s.used);
  const ok = (q: Survey, i: number) =>
    !used.has(i) && q.a.length >= min && q.a.length <= max && !(s.settings.familyFriendly && q.x);
  const candidates: number[] = [];
  ctx.bank.forEach((q, i) => ok(q, i) && candidates.push(i));
  if (!candidates.length) {
    // Ran out (a very long session): allow repeats.
    ctx.bank.forEach((q, i) => q.a.length >= min && !(s.settings.familyFriendly && q.x) && candidates.push(i));
  }
  if (!candidates.length) return null;
  const idx = candidates[Math.floor(rand() * candidates.length)];
  s.used.push(idx);
  return ctx.bank[idx];
}

function answerRange(multiplier: number, suddenDeath: boolean): [number, number] {
  if (suddenDeath) return [3, 7];
  if (multiplier >= 3) return [3, 5];
  if (multiplier === 2) return [4, 6];
  return [5, 7];
}

function feedback(s: PartyState, fb: Omit<Feedback, 'n'>) {
  const n = (s.events[s.events.length - 1]?.n ?? 0) + 1;
  s.events = [...s.events.slice(-5), { ...fb, n }];
}

function loadQuestion(s: PartyState, r: Round, ctx: Ctx): boolean {
  const [min, max] = answerRange(r.multiplier, r.suddenDeath);
  const survey = pickSurvey(s, ctx, min, max);
  if (!survey) return false;
  r.question = survey.q;
  r.answers = survey.a.map(([text, points]) => ({ text, points }));
  r.revealed = r.answers.map(() => false);
  r.wonBy = r.answers.map(() => null);
  r.strikes = 0;
  r.bank = 0;
  r.control = null;
  r.buzzedBy = null;
  r.faceTurn = null;
  r.faceTries = [];
  r.up = null;
  r.winner = null;
  return true;
}

function setFace(s: PartyState, r: Round, now: number) {
  r.face = [rotate(s, 0, 'face', now), rotate(s, 1, 'face', now)];
  r.buzzedBy = null;
  r.faceTurn = null;
  r.faceTries = [];
}

function startRound(s: PartyState, ctx: Ctx, no: number, suddenDeath = false) {
  const mults = multipliers(s.settings);
  const r: Round = {
    no,
    multiplier: suddenDeath ? 3 : mults[Math.min(no, mults.length) - 1],
    suddenDeath,
    question: '',
    answers: [],
    revealed: [],
    wonBy: [],
    strikes: 0,
    bank: 0,
    control: null,
    face: [null, null],
    buzzedBy: null,
    faceTurn: null,
    faceTries: [],
    up: null,
    winner: null,
  };
  if (!loadQuestion(s, r, ctx)) return;
  setFace(s, r, ctx.now);
  s.round = r;
  s.phase = 'faceoff';
}

function reveal(r: Round, idx: number, team: TeamIdx | null) {
  r.revealed[idx] = true;
  r.wonBy[idx] = team;
  if (team !== null) r.bank += r.answers[idx].points * r.multiplier;
}

function endRound(s: PartyState, team: TeamIdx) {
  const r = s.round!;
  r.winner = team;
  r.control = team;
  s.teams[team].score += r.bank;
  r.answers.forEach((_, i) => {
    if (!r.revealed[i]) {
      r.revealed[i] = true;
      r.wonBy[i] = null;
    }
  });
  r.up = null;
  r.buzzedBy = null;
  r.faceTurn = null;
  s.phase = 'roundEnd';
  feedback(s, { kind: 'roundWin', team, points: r.bank });
}

function startLightning(s: PartyState, ctx: Ctx, team: TeamIdx) {
  const qs: Lightning['questions'] = [];
  for (let i = 0; i < LIGHTNING_QUESTIONS; i++) {
    const survey = pickSurvey(s, ctx, 5, 7) ?? pickSurvey(s, ctx, 3, 7);
    if (!survey) break;
    qs.push({ q: survey.q, answers: survey.a.map(([text, points]) => ({ text, points })) });
  }
  const solo = members(s, team);
  s.lightning = {
    team,
    players: solo.length === 1 ? [solo[0].id, solo[0].id] : [null, null],
    questions: qs,
    stage: 'pick',
    startedAt: null,
    entries: [qs.map(() => null), qs.map(() => null)],
    shown: 0,
    target: LIGHTNING_TARGET,
  };
  s.phase = 'lightning';
}

/** After the last round: sudden death if tied, else the lightning round (or the end). */
function afterRounds(s: PartyState, ctx: Ctx) {
  const [a, b] = s.teams;
  if (a.score === b.score) {
    startRound(s, ctx, (s.round?.no ?? 0) + 1, true);
    return;
  }
  const leader: TeamIdx = a.score > b.score ? 0 : 1;
  s.winner = leader;
  if (s.settings.lightning) startLightning(s, ctx, leader);
  else {
    s.phase = 'gameOver';
    feedback(s, { kind: 'win', team: leader });
  }
}

/** The slot a lightning player is on: the first unanswered question, then the ones they passed. */
export function lightningSlot(entries: (Pick<LightningEntry, 'passed' | 'passes'> | null)[]): number | null {
  const open = entries.findIndex((e) => e === null);
  if (open >= 0) return open;
  let best: number | null = null;
  entries.forEach((e, i) => {
    if (e?.passed && (best === null || (e.passes ?? 1) < (entries[best]?.passes ?? 1))) best = i;
  });
  return best;
}

function lightningIdx(l: Lightning): 0 | 1 {
  return l.stage === 'p2' || l.stage === 'r2' ? 1 : 0;
}

function finishLightningTurn(s: PartyState) {
  const l = s.lightning!;
  const i = lightningIdx(l);
  l.entries[i] = l.entries[i].map((e) => (e && !e.passed ? e : { text: e?.text ?? '', hit: null, points: 0, passed: true }));
  l.stage = i === 0 ? 'r1' : 'r2';
  l.startedAt = null;
  l.shown = 0;
}

export function lightningTotal(l: Pick<Lightning, 'entries'>): number {
  return [...l.entries[0], ...l.entries[1]].reduce((sum, e) => sum + (e?.points ?? 0), 0);
}

function touch(s: PartyState, id: string, now: number) {
  const p = s.players.find((x) => x.id === id);
  if (p) p.lastSeen = now;
}

function smallerTeam(s: PartyState): TeamIdx {
  return members(s, 0).length <= members(s, 1).length ? 0 : 1;
}

// ---------------------------------------------------------------- reducer

/**
 * Applies one action. Returns the same object when nothing changed (so the host can skip a
 * broadcast), otherwise a new state with `v` bumped.
 */
export function reduce(prev: PartyState, action: Action, ctx: Ctx): PartyState {
  const s: PartyState = structuredClone(prev);
  const changed = apply(s, action, ctx);
  if (!changed) {
    // Heartbeats still refresh "last seen", without a version bump.
    if (action.t === 'hello') {
      const p = prev.players.find((x) => x.id === action.id);
      if (p) p.lastSeen = ctx.now;
    }
    return prev;
  }
  s.v = prev.v + 1;
  if (musicSegment(s.phase) !== musicSegment(prev.phase)) s.musicAt = ctx.now;
  const lastN = prev.events[prev.events.length - 1]?.n ?? 0;
  for (const e of s.events) if (e.n > lastN && e.at === undefined) e.at = ctx.now;
  // The host can overrule only the latest turned-down answer, until the game moves on.
  if (action.t === 'answer') {
    const strike = s.events.find((e) => e.n > lastN && e.kind === 'strike');
    s.challenge = strike && action.force === undefined && prev.round
      ? { by: strike.by!, text: strike.text!, before: { phase: prev.phase, round: structuredClone(prev.round), teams: structuredClone(prev.teams) } }
      : null;
  } else if (!KEEPS_CHALLENGE.has(action.t)) s.challenge = null;
  return s;
}

/** Actions that leave the round as it was, so the host may still overrule the last strike. */
const KEEPS_CHALLENGE = new Set<Action['t']>(['hello', 'leave', 'remove', 'moveTeam', 'settings']);

function apply(s: PartyState, a: Action, ctx: Ctx): boolean {
  const { now } = ctx;
  const rand = ctx.rand ?? Math.random;
  const r = s.round;

  switch (a.t) {
    case 'hello': {
      const p = s.players.find((x) => x.id === a.id);
      if (p) {
        const wasOffline = !isOnline(p, now);
        const renamed = p.name !== a.name || p.avatar !== a.avatar;
        p.lastSeen = now;
        p.name = a.name || p.name;
        p.avatar = a.avatar;
        return wasOffline || renamed;
      }
      const joinsTeam = !a.screen && s.phase !== 'lobby';
      s.players.push({
        id: a.id,
        name: a.name || 'Player',
        avatar: a.avatar,
        screen: a.screen || undefined,
        team: joinsTeam ? smallerTeam(s) : null,
        joinedAt: now,
        lastSeen: now,
      });
      return true;
    }

    case 'leave':
    case 'remove': {
      if (a.id === s.hostId) return false;
      const before = s.players.length;
      s.players = s.players.filter((p) => p.id !== a.id);
      if (r) {
        r.face = r.face.map((id) => (id === a.id ? null : id)) as Round['face'];
        if (r.up === a.id) r.up = null;
      }
      return s.players.length !== before;
    }

    case 'moveTeam': {
      const p = s.players.find((x) => x.id === a.id);
      if (!p || p.screen || p.team === null) return false;
      p.team = other(p.team);
      return true;
    }

    case 'settings':
      if (s.phase !== 'lobby' && s.phase !== 'teams') return false;
      s.settings = a.settings;
      return true;

    case 'makeTeams': {
      if (s.phase !== 'lobby' && s.phase !== 'teams') return false;
      const people = shuffle(s.players.filter((p) => !p.screen), rand);
      const firstGetsExtra = rand() < 0.5;
      const half = firstGetsExtra ? Math.ceil(people.length / 2) : Math.floor(people.length / 2);
      people.forEach((p, i) => (p.team = i < half ? 0 : 1));
      const names = shuffle(TEAM_NAMES, rand);
      s.teams = [
        { name: names[0], score: 0, turn: 0, face: 0 },
        { name: names[1], score: 0, turn: 0, face: 0 },
      ];
      s.phase = 'teams';
      feedback(s, { kind: 'teams' });
      return true;
    }

    case 'start': {
      if (s.phase !== 'teams') return false;
      if (!members(s, 0).length || !members(s, 1).length) return false;
      s.teams.forEach((t) => {
        t.score = 0;
        t.turn = 0;
        t.face = 0;
      });
      s.winner = null;
      s.lightning = null;
      startRound(s, ctx, 1);
      return s.round !== null; // false only if there were no questions to load
    }

    case 'buzz': {
      if (s.phase !== 'faceoff' || !r || r.buzzedBy) return false;
      if (!r.face.includes(a.by)) return false;
      touch(s, a.by, now);
      r.buzzedBy = a.by;
      r.faceTurn = a.by;
      feedback(s, { kind: 'buzz', by: a.by, team: playerTeam(s, a.by) });
      return true;
    }

    case 'answer': {
      const text = a.text.trim().slice(0, 80);
      if (!r || !text) return false;
      const team = playerTeam(s, a.by);
      if (team === null) return false;
      touch(s, a.by, now);
      const forced = a.force !== undefined;
      if (forced && (!Number.isInteger(a.force) || a.force! < 0 || a.force! >= r.answers.length)) return false;
      const hit = forced ? a.force! : findAnswer(text, r.answers.map((x) => x.text), r.question);
      const dup = hit !== null && r.revealed[hit];
      const ok = forced || undefined;

      if (s.phase === 'faceoff') {
        if (r.faceTurn !== a.by) return false;
        const fresh = dup ? null : hit;
        if (fresh !== null) {
          reveal(r, fresh, team);
          feedback(s, { kind: 'reveal', team, by: a.by, text, idx: fresh, points: r.answers[fresh].points * r.multiplier, ok });
        } else {
          feedback(s, { kind: dup ? 'dup' : 'strike', team, by: a.by, text });
        }
        r.faceTries.push({ by: a.by, team, text, hit: fresh });
        let winner: TeamIdx | null;
        if (r.faceTries.length === 1) {
          if (fresh === 0) winner = team; // the top answer wins the face-off outright
          else {
            const opponent = r.face[other(team)];
            if (opponent) {
              r.faceTurn = opponent; // now the other player answers
              return true;
            }
            winner = fresh !== null ? team : null;
          }
        } else {
          const [x, y] = r.faceTries;
          if (x.hit === null && y.hit === null) winner = null;
          else if (x.hit === null) winner = y.team;
          else if (y.hit === null) winner = x.team;
          else winner = x.hit < y.hit ? x.team : y.team;
        }
        if (winner === null) {
          // Neither answer is on the board: the next two players step up.
          setFace(s, r, now);
          return true;
        }
        r.control = winner;
        r.faceTurn = null;
        if (r.suddenDeath) {
          endRound(s, winner);
          return true;
        }
        if (r.revealed.every(Boolean)) {
          endRound(s, winner);
          return true;
        }
        s.phase = 'decide';
        feedback(s, { kind: 'control', team: winner });
        return true;
      }

      if (s.phase === 'play') {
        if (team !== r.control) return false;
        if (dup) {
          feedback(s, { kind: 'dup', team, by: a.by, text });
          return true;
        }
        if (hit !== null) {
          reveal(r, hit, team);
          feedback(s, { kind: 'reveal', team, by: a.by, text, idx: hit, points: r.answers[hit].points * r.multiplier, ok });
          r.up = rotate(s, team, 'turn', now);
          if (r.revealed.every(Boolean)) endRound(s, team);
          return true;
        }
        r.strikes += 1;
        feedback(s, { kind: 'strike', team, by: a.by, text });
        if (r.strikes >= 3) {
          s.phase = 'steal';
          r.up = null;
        } else {
          r.up = rotate(s, team, 'turn', now);
        }
        return true;
      }

      if (s.phase === 'steal') {
        if (r.control === null || team !== other(r.control)) return false;
        if (dup) {
          feedback(s, { kind: 'dup', team, by: a.by, text });
          return true;
        }
        if (hit !== null) {
          reveal(r, hit, team);
          feedback(s, { kind: 'steal', team, by: a.by, text, idx: hit, points: r.answers[hit].points * r.multiplier, ok });
          endRound(s, team);
        } else {
          feedback(s, { kind: 'strike', team, by: a.by, text });
          endRound(s, r.control);
        }
        return true;
      }
      return false;
    }

    case 'decide': {
      if (s.phase !== 'decide' || !r || r.control === null) return false;
      if (playerTeam(s, a.by) !== r.control) return false;
      touch(s, a.by, now);
      if (!a.play) r.control = other(r.control);
      r.up = rotate(s, r.control, 'turn', now);
      s.phase = 'play';
      return true;
    }

    case 'nextRound': {
      if (s.phase !== 'roundEnd' || !r) return false;
      const total = multipliers(s.settings).length;
      if (r.suddenDeath || r.no >= total) {
        if (r.suddenDeath) {
          s.winner = r.winner;
          if (s.settings.lightning && r.winner !== null) startLightning(s, ctx, r.winner);
          else {
            s.phase = 'gameOver';
            feedback(s, { kind: 'win', team: r.winner });
          }
        } else afterRounds(s, ctx);
        return true;
      }
      startRound(s, ctx, r.no + 1);
      return true;
    }

    case 'skipPair':
      if (s.phase !== 'faceoff' || !r) return false;
      setFace(s, r, now);
      return true;

    case 'newQuestion': {
      if (!r || !['faceoff', 'decide', 'play', 'steal'].includes(s.phase)) return false;
      const face = r.face;
      if (!loadQuestion(s, r, ctx)) return false;
      r.face = face;
      s.phase = 'faceoff';
      return true;
    }

    case 'undoStrike': {
      if (!r || (s.phase !== 'play' && s.phase !== 'steal') || r.strikes === 0) return false;
      r.strikes = Math.min(r.strikes, 3) - 1;
      if (s.phase === 'steal') {
        s.phase = 'play';
        if (r.control !== null) r.up = rotate(s, r.control, 'turn', now);
      }
      return true;
    }

    case 'accept': {
      // Put the round back as it was before the turned-down answer, then replay it as a hit.
      const c = s.challenge;
      if (!c) return false;
      const { round, phase, teams } = c.before;
      if (!Number.isInteger(a.idx) || a.idx < 0 || a.idx >= round.answers.length || round.revealed[a.idx]) return false;
      s.round = structuredClone(round);
      s.phase = phase;
      s.teams = structuredClone(teams);
      s.challenge = null;
      return apply(s, { t: 'answer', by: c.by, text: c.text, force: a.idx }, ctx);
    }

    case 'laccept': {
      const l = s.lightning;
      if (!l) return false;
      const i = a.player === 1 ? 1 : 0;
      // Only answers everyone has seen: player 1's from their reveal on, player 2's as theirs are shown.
      const shown = l.stage === 'done' || (l.stage === 'r2' && (i === 0 || a.slot < l.shown)) || (l.stage === 'r1' && i === 0 && a.slot < l.shown);
      const e = l.entries[i][a.slot];
      const q = l.questions[a.slot];
      if (!shown || !e || !q || e.passed || !e.text || e.hit !== null) return false;
      if (!Number.isInteger(a.idx) || a.idx < 0 || a.idx >= q.answers.length) return false;
      // The two players still can't both have the same answer.
      if (l.entries[1 - i][a.slot]?.hit === a.idx) return false;
      e.hit = a.idx;
      e.points = q.answers[a.idx].points;
      feedback(s, { kind: 'lreveal', idx: a.slot, points: e.points, text: e.text, ok: true });
      return true;
    }

    case 'lpick': {
      const l = s.lightning;
      if (s.phase !== 'lightning' || !l || l.stage !== 'pick') return false;
      if (playerTeam(s, a.by) !== l.team || playerTeam(s, a.id) !== l.team) return false;
      const solo = members(s, l.team).length === 1;
      const otherSlot = a.slot === 0 ? 1 : 0;
      if (!solo && l.players[otherSlot] === a.id) l.players[otherSlot] = null;
      l.players[a.slot] = a.id;
      if (l.players[0] && l.players[1]) l.stage = 'p1';
      return true;
    }

    case 'lrandom': {
      const l = s.lightning;
      if (s.phase !== 'lightning' || !l || l.stage !== 'pick') return false;
      const list = members(s, l.team);
      const online = list.filter((p) => isOnline(p, now));
      const pool = shuffle(online.length >= 2 ? online : list, rand);
      if (!pool.length) return false;
      l.players = [pool[0].id, (pool[1] ?? pool[0]).id];
      l.stage = 'p1';
      return true;
    }

    case 'lstart': {
      const l = s.lightning;
      if (!l || (l.stage !== 'p1' && l.stage !== 'p2') || l.startedAt !== null) return false;
      if (l.players[lightningIdx(l)] !== a.by) return false;
      l.startedAt = now;
      return true;
    }

    case 'lanswer':
    case 'lpass': {
      const l = s.lightning;
      if (!l || (l.stage !== 'p1' && l.stage !== 'p2') || l.startedAt === null) return false;
      const i = lightningIdx(l);
      if (l.players[i] !== a.by) return false;
      const slot = lightningSlot(l.entries[i]);
      if (slot === null || slot !== a.slot) return false;
      if (a.t === 'lpass') {
        l.entries[i][slot] = { text: '', hit: null, points: 0, passed: true, passes: (l.entries[i][slot]?.passes ?? 0) + 1 };
        // Passing on the only question left just waits for the clock.
        return true;
      }
      const text = a.text.trim().slice(0, 80);
      if (!text) return false;
      const q = l.questions[slot];
      const hit = findAnswer(text, q.answers.map((x) => x.text), q.q);
      if (i === 1) {
        const first = l.entries[0][slot];
        const repeat = first && !first.passed && ((hit !== null && first.hit === hit) || sameWords(first.text, text));
        if (repeat) {
          feedback(s, { kind: 'lreject', by: a.by, text, idx: slot });
          return true;
        }
      }
      l.entries[i][slot] = { text, hit, points: hit !== null ? q.answers[hit].points : 0 };
      if (l.entries[i].every((e) => e && !e.passed)) finishLightningTurn(s);
      return true;
    }

    case 'ldone': {
      const l = s.lightning;
      if (!l || (l.stage !== 'p1' && l.stage !== 'p2')) return false;
      if (l.players[lightningIdx(l)] !== a.by || l.startedAt === null) return false;
      finishLightningTurn(s);
      return true;
    }

    case 'ltimeout': {
      const l = s.lightning;
      if (!l || (l.stage !== 'p1' && l.stage !== 'p2') || l.startedAt === null) return false;
      const secs = LIGHTNING_SECONDS[lightningIdx(l)];
      if (now < l.startedAt + secs * 1000 + LIGHTNING_GRACE_MS) return false;
      finishLightningTurn(s);
      return true;
    }

    case 'lreveal': {
      const l = s.lightning;
      if (!l || (l.stage !== 'r1' && l.stage !== 'r2')) return false;
      if (l.shown >= l.questions.length) {
        if (l.stage === 'r2') {
          l.stage = 'done';
          s.phase = 'gameOver';
          feedback(s, { kind: 'win', team: l.team });
          return true;
        }
        return false;
      }
      const e = l.entries[lightningIdx(l)][l.shown];
      feedback(s, { kind: 'lreveal', idx: l.shown, points: e?.points ?? 0, text: e?.text });
      l.shown += 1;
      return true;
    }

    case 'lnext': {
      const l = s.lightning;
      if (!l || l.stage !== 'r1' || l.shown < l.questions.length) return false;
      l.stage = 'p2';
      l.startedAt = null;
      l.shown = 0;
      return true;
    }

    case 'end':
      if (s.phase === 'gameOver') return false;
      s.phase = 'gameOver';
      if (s.winner === null && s.teams[0].score !== s.teams[1].score) s.winner = s.teams[0].score > s.teams[1].score ? 0 : 1;
      return true;

    case 'rematch': {
      s.round = null;
      s.lightning = null;
      s.winner = null;
      s.teams.forEach((t) => {
        t.score = 0;
        t.turn = 0;
        t.face = 0;
      });
      if (a.newTeams) {
        s.players.forEach((p) => (p.team = null));
        s.phase = 'lobby';
      } else {
        s.phase = 'teams';
      }
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- what everyone sees

export type PublicRound = Omit<Round, 'answers'> & { answers: ({ text: string; points: number } | null)[] };
export type PublicLightning = Omit<Lightning, 'questions' | 'entries'> & {
  questions: string[];
  /** Entries without points until revealed. */
  entries: [(PublicLightningEntry | null)[], (PublicLightningEntry | null)[]];
};
export interface PublicLightningEntry {
  text: string;
  passed?: boolean;
  passes?: number;
  /** Points once revealed; undefined before. */
  points?: number;
  /** The survey answer it matched, once revealed. */
  answer?: string | null;
}

export interface PublicState extends Omit<PartyState, 'round' | 'lightning' | 'used' | 'challenge'> {
  round: PublicRound | null;
  /** The answer the host may rule counts (without the hidden round it came from). */
  challenge: { by: string; text: string } | null;
  lightning: PublicLightning | null;
  /** Host clock when sent, for countdowns. */
  now: number;
}

export function publicView(s: PartyState, now: number): PublicState {
  const { used: _used, round, lightning, challenge, ...rest } = s;
  void _used;
  let pubRound: PublicRound | null = null;
  if (round) {
    pubRound = { ...round, answers: round.answers.map((a, i) => (round.revealed[i] ? a : null)) };
  }
  let pubLightning: PublicLightning | null = null;
  if (lightning) {
    const visible = (player: 0 | 1, slot: number) => {
      const st = lightning.stage;
      if (st === 'done') return true;
      if (player === 0) return st === 'p2' || st === 'r2' || (st === 'r1' && slot < lightning.shown);
      return st === 'r2' && slot < lightning.shown;
    };
    const entries = ([0, 1] as const).map((pi) =>
      lightning.entries[pi].map((e, slot) => {
        if (!e) return null;
        const show = visible(pi, slot);
        const answer = e.hit !== null ? lightning.questions[slot].answers[e.hit].text : null;
        return { text: e.text, passed: e.passed, passes: e.passes, points: show ? e.points : undefined, answer: show ? answer : undefined };
      })
    ) as PublicLightning['entries'];
    pubLightning = { ...lightning, questions: lightning.questions.map((q) => q.q), entries };
  }
  return { ...rest, round: pubRound, lightning: pubLightning, challenge: challenge ? { by: challenge.by, text: challenge.text } : null, now };
}
