/**
 * Midnight Mafia: a hidden-role party game for a room full of people, with the phones as the narrator.
 *
 * The host's phone runs the game: it holds this state (every role included), applies every action
 * through `reduce`, and broadcasts `publicView(state)` to everyone. What only one player may know (their
 * role, the Mafia's picks, the Detective's findings, a whisper) is in `privateView(state, id)`, which the
 * host's phone seals for that player alone (see seal.ts).
 *
 * Flow: lobby -> roles (everyone peeks at their card) -> night (everyone taps: the Mafia pick a target,
 * the Doctor a save, the Detective a suspect to check, everyone else a hunch) -> dawn (who was taken,
 * and the day's twist card) -> day (talk, against the clock) -> vote -> verdict (-> revenge) -> night ...
 * until the Mafia are all out (town wins), the Mafia match the town (Mafia win), or the Jester is voted out.
 *
 * The twist: every morning the town draws a twist card that changes the rules for that day.
 */

export type Role = 'mafia' | 'doctor' | 'detective' | 'jester' | 'civilian';
export type Side = 'town' | 'mafia' | 'jester';
export type Phase = 'lobby' | 'roles' | 'night' | 'dawn' | 'day' | 'vote' | 'verdict' | 'revenge' | 'over';
export type TwistId = 'mayor' | 'blind' | 'speed' | 'silent' | 'whisper' | 'revenge' | 'fullmoon' | 'pardon' | 'hotseat';

export interface Settings {
  /** How many Mafia: 0 picks for the number of players. */
  mafia: 0 | 1 | 2 | 3 | 4;
  doctor: boolean;
  detective: boolean;
  jester: boolean;
  /** A twist card every morning. */
  twists: boolean;
  /** How long the town talks each day before the vote. */
  dayMinutes: 2 | 3 | 5;
  /** Show a player's role when they're out. */
  reveal: boolean;
}

export const DEFAULT_SETTINGS: Settings = { mafia: 0, doctor: true, detective: true, jester: false, twists: true, dayMinutes: 3, reveal: true };

export const MIN_PLAYERS = 4;
export const ONLINE_MS = 25_000;
/** The longest a night lasts: anyone who hasn't tapped by then does nothing. */
export const NIGHT_MS = 90_000;
/** Once everyone has tapped, a moment for the Mafia to change their minds (and so the last tap gives nobody away). */
export const NIGHT_SETTLE_MS = 4_000;
/** If the Mafia still disagree, they get this long after everyone's in before the most-picked target is taken. */
export const NIGHT_AGREE_MS = 15_000;
/** Once everyone has voted, a last few seconds to change a vote. */
export const VOTE_SETTLE_MS = 5_000;
export const SPEED_SECONDS = 60;
export const SILENT_SECONDS = 60;

export interface TwistCard {
  id: TwistId;
  title: string;
  text: string;
  emoji: string;
}

export const TWISTS: Record<TwistId, TwistCard> = {
  mayor: { id: 'mayor', emoji: '🎩', title: 'The Mayor', text: "{who} is Mayor for the day. Their vote counts twice. Is that good news?" },
  blind: { id: 'blind', emoji: '🙈', title: 'Secret ballot', text: 'Votes stay hidden until everyone has voted. No following the crowd.' },
  speed: { id: 'speed', emoji: '⏱️', title: 'Rush hour', text: 'Only 60 seconds to talk today. Think fast.' },
  silent: { id: 'silent', emoji: '🤫', title: 'Silent minute', text: 'Nobody may speak for the first minute. Point, glare, wiggle your eyebrows.' },
  whisper: { id: 'whisper', emoji: '🗝️', title: 'A whisper', text: 'One of you was secretly told the name of someone who is NOT Mafia. Do you share it?' },
  revenge: { id: 'revenge', emoji: '🔥', title: 'Revenge', text: 'Whoever is voted out today takes one more player down with them.' },
  fullmoon: { id: 'fullmoon', emoji: '🌕', title: 'Full moon', text: "Tonight the Doctor's medicine doesn't work. Nobody can be saved." },
  pardon: { id: 'pardon', emoji: '🕊️', title: 'Second chance', text: "Whoever is voted out today survives, but their role is shown to everyone." },
  hotseat: { id: 'hotseat', emoji: '🪑', title: 'Hot seat', text: '{who} sits in the hot seat: they must answer three yes-or-no questions from the town, truthfully. Or not.' },
};

export const ROLE_INFO: Record<Role, { name: string; emoji: string; side: Side; goal: string; night: string }> = {
  mafia: {
    name: 'Mafia',
    emoji: '🕶️',
    side: 'mafia',
    goal: 'Take out the town, one night at a time, without getting caught. You win when the Mafia match the town.',
    night: 'Choose who the Mafia take tonight. Your partners see your pick: agree on one name.',
  },
  doctor: {
    name: 'Doctor',
    emoji: '🩺',
    side: 'town',
    goal: 'Keep the town alive. Find the Mafia and vote them out.',
    night: 'Choose someone to protect tonight. You may protect yourself, but not the same person two nights running.',
  },
  detective: {
    name: 'Detective',
    emoji: '🔎',
    side: 'town',
    goal: 'Find the Mafia and convince the town, without becoming the next target.',
    night: "Choose someone to investigate. You'll find out straight away if they're Mafia.",
  },
  jester: {
    name: 'Jester',
    emoji: '🃏',
    side: 'jester',
    goal: 'Get yourself voted out by the town. If they vote you out, you win, and everyone else loses!',
    night: 'Pick who you suspect (just for show). Then, tomorrow, act a little suspicious…',
  },
  civilian: {
    name: 'Civilian',
    emoji: '🏠',
    side: 'town',
    goal: 'Find the Mafia and vote them out before they take over.',
    night: 'Pick who you suspect. Tomorrow morning the town hears who got the most hunches.',
  },
};

export interface Player {
  id: string;
  name: string;
  avatar?: string;
  /** A shared screen (TV/laptop) that shows the town but doesn't play. */
  screen?: boolean;
  /** Public key for sealing this player's secrets (see seal.ts). */
  pk?: JsonWebKey;
  joinedAt: number;
  lastSeen: number;
  /** Joined after the game started: watches until the next game. */
  waiting?: boolean;
  role: Role | null;
  alive: boolean;
  /** Has looked at their role card. */
  seen: boolean;
  out?: { how: 'night' | 'vote' | 'revenge' | 'left'; day: number };
  /** Spared by a Second chance card: role shown to all. */
  exposed?: boolean;
}

export interface Night {
  no: number;
  startedAt: number;
  /** Every alive player's pick (host only). */
  picks: Record<string, string>;
  done: string[];
  /** When the last alive player tapped. */
  allInAt: number | null;
  fullMoon: boolean;
}

export interface Dawn {
  no: number;
  killed: string | null;
  /** The Mafia came for someone, and the Doctor saved them. */
  saved: boolean;
  /** The civilians' most-picked suspect, if one stood out. */
  hunch: { id: string; n: number } | null;
  twist: TwistId | null;
  /** Mayor / hot seat: the player the card is about. */
  who: string | null;
  /** Whisper card (host only; sealed for the one who hears it). */
  whisper: { to: string; about: string } | null;
}

export interface Day {
  no: number;
  startedAt: number;
  endsAt: number;
  silentUntil: number | null;
  votingAt: number | null;
  /** voter -> player id, or 'skip'. */
  votes: Record<string, string>;
  allInAt: number | null;
}

export interface Verdict {
  out: string | null;
  tally: { id: string; n: number }[];
  skip: number;
  /** Saved by a Second chance card. */
  pardoned: boolean;
  /** Revenge card: who they took down with them. */
  revenge: string | null;
}

export interface Check {
  by: string;
  about: string;
  mafia: boolean;
  night: number;
}

export type FeedbackKind = 'roles' | 'night' | 'dawn' | 'kill' | 'saved' | 'quiet' | 'twist' | 'vote' | 'out' | 'spared' | 'nobody' | 'revenge' | 'win';

export interface Feedback {
  n: number;
  kind: FeedbackKind;
  by?: string;
  role?: Role;
  side?: Side;
  /** Host clock time (ms) it happened: phones play its sound together, from this. */
  at?: number;
}

export interface MafiaState {
  v: number;
  game: 'mafia';
  code: string;
  hostId: string;
  /** The host's public key: players seal their night picks for the host's eyes only. */
  hostPk?: JsonWebKey;
  settings: Settings;
  phase: Phase;
  players: Player[];
  nightNo: number;
  night: Night | null;
  dawn: Dawn | null;
  day: Day | null;
  verdict: Verdict | null;
  checks: Check[];
  /** Doctor -> who they protected last night (no protecting the same person twice running). */
  lastSave: Record<string, string>;
  deck: TwistId[];
  winner: Side | null;
  events: Feedback[];
  createdAt: number;
  /** Host time when the current stretch of music began (day theme or night loop). */
  musicAt: number;
}

export type Action =
  | { t: 'hello'; id: string; name: string; avatar?: string; screen?: boolean; pk?: JsonWebKey }
  | { t: 'leave'; id: string }
  | { t: 'remove'; id: string }
  | { t: 'settings'; settings: Settings }
  | { t: 'start' }
  | { t: 'seen'; by: string }
  | { t: 'beginNight' }
  | { t: 'pick'; by: string; id: string }
  | { t: 'wake' }
  | { t: 'toDay' }
  | { t: 'toVote' }
  | { t: 'vote'; by: string; id: string }
  | { t: 'closeVote' }
  | { t: 'revenge'; by: string; id: string }
  | { t: 'next' }
  | { t: 'tick' }
  | { t: 'end' }
  | { t: 'rematch' };

/** Host-only actions (players' phones can't send these). */
export const HOST_ACTIONS = new Set<Action['t']>(['remove', 'settings', 'start', 'beginNight', 'wake', 'toDay', 'toVote', 'closeVote', 'next', 'tick', 'end', 'rematch']);

export interface Ctx {
  now: number;
  rand?: () => number;
}

// ---------------------------------------------------------------- helpers

export function createGame(code: string, host: { id: string; name: string; avatar?: string; pk?: JsonWebKey }, settings: Settings, now: number, hostPk?: JsonWebKey): MafiaState {
  return {
    v: 1,
    game: 'mafia',
    code,
    hostId: host.id,
    hostPk,
    settings,
    phase: 'lobby',
    players: [newPlayer(host, now)],
    nightNo: 0,
    night: null,
    dawn: null,
    day: null,
    verdict: null,
    checks: [],
    lastSave: {},
    deck: [],
    winner: null,
    events: [],
    createdAt: now,
    musicAt: now,
  };
}

function newPlayer(p: { id: string; name: string; avatar?: string; screen?: boolean; pk?: JsonWebKey }, now: number): Player {
  return {
    id: p.id,
    name: p.name || 'Player',
    avatar: p.avatar,
    screen: p.screen || undefined,
    pk: p.pk,
    joinedAt: now,
    lastSeen: now,
    role: null,
    alive: true,
    seen: false,
  };
}

export function isOnline(p: Pick<Player, 'lastSeen'>, now: number): boolean {
  return now - p.lastSeen < ONLINE_MS;
}

/** Everyone taking part in this game (not TV screens, not late arrivals). */
export function playing(s: Pick<MafiaState, 'players'>): Player[] {
  return s.players.filter((p) => !p.screen && !p.waiting);
}

export function alive(s: Pick<MafiaState, 'players'>): Player[] {
  return playing(s).filter((p) => p.alive);
}

export function sideOf(role: Role | null): Side {
  return role ? ROLE_INFO[role].side : 'town';
}

/** How many Mafia for this many players (when the host leaves it on Auto). */
export function autoMafia(n: number): number {
  return n <= 5 ? 1 : n <= 8 ? 2 : n <= 11 ? 3 : 4;
}

/** The roles that would be dealt for n players with these settings, most important first. */
export function lineup(n: number, settings: Settings): Role[] {
  if (n < MIN_PLAYERS) return [];
  // The Mafia must start well short of half.
  const maxMafia = Math.max(1, Math.ceil(n / 2) - 1);
  const mafia = Math.min(settings.mafia || autoMafia(n), maxMafia);
  const roles: Role[] = Array(mafia).fill('mafia');
  if (settings.doctor) roles.push('doctor');
  if (settings.detective && n >= 5) roles.push('detective');
  if (settings.jester && n >= 6) roles.push('jester');
  while (roles.length < n) roles.push('civilian');
  return roles.slice(0, n);
}

function shuffle<T>(list: T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pickOne<T>(list: T[], rand: () => number): T | undefined {
  return list.length ? list[Math.floor(rand() * list.length)] : undefined;
}

function find(s: MafiaState, id: string | null | undefined): Player | undefined {
  return id ? s.players.find((p) => p.id === id) : undefined;
}

/** Who wins now, if anyone: no Mafia left, or the Mafia match everyone else. */
export function winnerNow(s: Pick<MafiaState, 'players'>): Side | null {
  const live = alive(s);
  const mafia = live.filter((p) => p.role === 'mafia').length;
  if (mafia === 0) return 'town';
  if (mafia >= live.length - mafia) return 'mafia';
  return null;
}

/** Most-picked option; ties broken at random. */
function top(counts: Map<string, number>, rand: () => number): { id: string; n: number; tie: boolean } | null {
  let best = 0;
  let ids: string[] = [];
  for (const [id, n] of counts) {
    if (n > best) {
      best = n;
      ids = [id];
    } else if (n === best) ids.push(id);
  }
  if (!best) return null;
  return { id: ids.length > 1 ? pickOne(ids, rand)! : ids[0], n: best, tie: ids.length > 1 };
}

/** Whether `by` may pick `id` tonight. */
export function canPick(s: Pick<MafiaState, 'players' | 'lastSave'>, by: string, id: string): boolean {
  const me = s.players.find((p) => p.id === by);
  const them = s.players.find((p) => p.id === id);
  if (!me || !them || !me.alive || !them.alive || them.screen || them.waiting) return false;
  switch (me.role) {
    case 'mafia':
      return them.role !== 'mafia';
    case 'doctor':
      return s.lastSave[by] !== id;
    default:
      return id !== by;
  }
}

/** Whether a role may change its mind during the night (only the Mafia, who are agreeing on a name). */
const CHANGES_MIND = new Set<Role>(['mafia']);

/** Mafia picks tonight agree on one name. */
function mafiaAgree(s: MafiaState): boolean {
  const n = s.night;
  if (!n) return false;
  const mafia = alive(s).filter((p) => p.role === 'mafia');
  const picks = new Set(mafia.map((p) => n.picks[p.id]).filter(Boolean));
  return picks.size <= 1;
}

function emit(s: MafiaState, e: Omit<Feedback, 'n'>) {
  const n = (s.events[s.events.length - 1]?.n ?? 0) + 1;
  s.events = [...s.events.slice(-14), { ...e, n }];
}

// ---------------------------------------------------------------- reducer

/**
 * Applies one action. Returns the same object when nothing changed (so the host can skip a
 * broadcast), otherwise a new state with `v` bumped.
 */
export function reduce(prev: MafiaState, action: Action, ctx: Ctx): MafiaState {
  const s: MafiaState = structuredClone(prev);
  const changed = apply(s, action, ctx);
  if (!changed) {
    if (action.t === 'hello') {
      const p = prev.players.find((x) => x.id === action.id);
      if (p) p.lastSeen = ctx.now;
    }
    return prev;
  }
  s.v = prev.v + 1;
  if (isNight(s.phase) !== isNight(prev.phase)) s.musicAt = ctx.now;
  const lastN = prev.events[prev.events.length - 1]?.n ?? 0;
  for (const e of s.events) if (e.n > lastN && e.at === undefined) e.at = ctx.now;
  return s;
}

/** The night loop plays at night; the day theme the rest of the time. */
export function isNight(phase: Phase): boolean {
  return phase === 'night';
}

function apply(s: MafiaState, a: Action, ctx: Ctx): boolean {
  const { now } = ctx;
  const rand = ctx.rand ?? Math.random;

  switch (a.t) {
    case 'hello': {
      const p = find(s, a.id);
      if (p) {
        const wasOffline = !isOnline(p, now);
        const renamed = p.name !== a.name || p.avatar !== a.avatar;
        // A key is set on joining; it may only change in the lobby (so nobody can swap in their own key
        // mid-game and read someone else's role).
        const newKey = Boolean(a.pk) && JSON.stringify(a.pk) !== JSON.stringify(p.pk) && (!p.pk || s.phase === 'lobby' || s.phase === 'over');
        p.lastSeen = now;
        p.name = a.name || p.name;
        p.avatar = a.avatar;
        if (newKey) p.pk = a.pk;
        return wasOffline || renamed || newKey;
      }
      const np = newPlayer(a, now);
      if (s.phase !== 'lobby' && !a.screen) np.waiting = true;
      s.players.push(np);
      return true;
    }

    case 'leave':
    case 'remove': {
      if (a.id === s.hostId) return false;
      const p = find(s, a.id);
      if (!p) return false;
      if (s.phase === 'lobby' || p.screen || p.waiting || s.phase === 'over') {
        s.players = s.players.filter((x) => x.id !== a.id);
        return true;
      }
      // Mid-game: they're out (and their role is shown, so nobody wonders).
      if (!p.alive) {
        s.players = s.players.filter((x) => x.id !== a.id);
        return true;
      }
      p.alive = false;
      p.out = { how: 'left', day: s.nightNo };
      const n = s.night;
      if (n) {
        n.done = n.done.filter((id) => id !== a.id);
        if (n.allInAt === null && alive(s).every((x) => n.done.includes(x.id))) n.allInAt = now;
      }
      const d = s.day;
      if (d) {
        d.votes = Object.fromEntries(Object.entries(d.votes).filter(([voter, id]) => voter !== a.id && id !== a.id));
        if (s.phase === 'vote' && d.allInAt === null && alive(s).every((x) => d.votes[x.id])) d.allInAt = now;
      }
      settleWinner(s);
      if (s.phase === 'roles') maybeBeginNight(s, now);
      return true;
    }

    case 'settings':
      if (s.phase !== 'lobby') return false;
      s.settings = { ...a.settings };
      return true;

    case 'start': {
      if (s.phase !== 'lobby' && s.phase !== 'over') return false;
      const people = s.players.filter((p) => !p.screen);
      if (people.length < MIN_PLAYERS) return false;
      const roles = shuffle(lineup(people.length, s.settings), rand);
      const order = shuffle(people, rand);
      order.forEach((p, i) => {
        p.role = roles[i];
        p.alive = true;
        p.seen = false;
        p.waiting = undefined;
        p.out = undefined;
        p.exposed = undefined;
      });
      s.phase = 'roles';
      s.nightNo = 0;
      s.night = null;
      s.dawn = null;
      s.day = null;
      s.verdict = null;
      s.checks = [];
      s.lastSave = {};
      s.winner = null;
      s.deck = shuffle(Object.keys(TWISTS) as TwistId[], rand);
      emit(s, { kind: 'roles' });
      return true;
    }

    case 'seen': {
      if (s.phase !== 'roles') return false;
      const p = find(s, a.by);
      if (!p || p.seen || !p.role) return false;
      p.seen = true;
      maybeBeginNight(s, now);
      return true;
    }

    case 'beginNight':
      if (s.phase !== 'roles' && s.phase !== 'verdict' && s.phase !== 'revenge') return false;
      if (s.winner) return toOver(s);
      beginNight(s, now);
      return true;

    case 'pick': {
      const n = s.night;
      if (s.phase !== 'night' || !n) return false;
      const me = find(s, a.by);
      if (!me?.alive || !me.role || !canPick(s, a.by, a.id)) return false;
      const already = n.done.includes(a.by);
      if (already && !CHANGES_MIND.has(me.role)) return false;
      if (n.picks[a.by] === a.id) return false;
      n.picks[a.by] = a.id;
      if (!already) n.done.push(a.by);
      if (me.role === 'detective') {
        const them = find(s, a.id)!;
        s.checks.push({ by: a.by, about: a.id, mafia: them.role === 'mafia', night: n.no });
      }
      const everyone = alive(s).every((p) => n.done.includes(p.id));
      if (everyone && n.allInAt === null) n.allInAt = now;
      return true;
    }

    case 'wake':
      if (s.phase !== 'night') return false;
      resolveNight(s, now, rand);
      return true;

    case 'toDay': {
      if (s.phase !== 'dawn') return false;
      if (s.winner) return toOver(s);
      startDay(s, now);
      return true;
    }

    case 'toVote':
      if (s.phase !== 'day' || !s.day) return false;
      s.phase = 'vote';
      s.day.votingAt = now;
      s.day.votes = {};
      s.day.allInAt = null;
      emit(s, { kind: 'vote' });
      return true;

    case 'vote': {
      const d = s.day;
      if (s.phase !== 'vote' || !d) return false;
      const me = find(s, a.by);
      if (!me?.alive || me.waiting) return false;
      if (a.id !== 'skip') {
        const them = find(s, a.id);
        if (!them?.alive || them.screen || them.waiting || a.id === a.by) return false;
      }
      if (d.votes[a.by] === a.id) return false;
      d.votes[a.by] = a.id;
      const everyone = alive(s).every((p) => d.votes[p.id]);
      d.allInAt = everyone ? (d.allInAt ?? now) : null;
      return true;
    }

    case 'closeVote':
      if (s.phase !== 'vote') return false;
      resolveVote(s, rand);
      return true;

    case 'revenge': {
      const v = s.verdict;
      if (s.phase !== 'revenge' || !v || v.out !== a.by) return false;
      const them = find(s, a.id);
      if (!them?.alive || them.screen || them.waiting) return false;
      them.alive = false;
      them.out = { how: 'revenge', day: s.nightNo };
      v.revenge = a.id;
      s.phase = 'verdict';
      emit(s, { kind: 'revenge', by: a.id, role: s.settings.reveal ? them.role ?? undefined : undefined });
      settleWinner(s);
      return true;
    }

    case 'next':
      if (s.phase === 'dawn') return apply(s, { t: 'toDay' }, ctx);
      if (s.phase === 'revenge') {
        // The host skips the revenge (the player left, or can't choose).
        s.phase = 'verdict';
        settleWinner(s);
        return true;
      }
      if (s.phase === 'verdict' || s.phase === 'roles') return apply(s, { t: 'beginNight' }, ctx);
      return false;

    case 'tick':
      return tick(s, now, rand);

    case 'end':
      if (s.phase === 'lobby' || s.phase === 'over') return false;
      s.winner = null;
      return toOver(s);

    case 'rematch':
      if (s.phase !== 'over') return false;
      s.phase = 'lobby';
      s.players = s.players.map((p) => ({ ...p, role: null, alive: true, seen: false, out: undefined, exposed: undefined, waiting: undefined }));
      s.nightNo = 0;
      s.night = s.dawn = s.day = s.verdict = null;
      s.checks = [];
      s.lastSave = {};
      s.winner = null;
      return true;
  }
  return false;
}

function maybeBeginNight(s: MafiaState, now: number) {
  if (s.phase === 'roles' && alive(s).every((p) => p.seen)) beginNight(s, now);
}

function beginNight(s: MafiaState, now: number) {
  s.nightNo += 1;
  s.phase = 'night';
  const fullMoon = s.dawn?.twist === 'fullmoon';
  s.night = { no: s.nightNo, startedAt: now, picks: {}, done: [], allInAt: null, fullMoon };
  s.verdict = null;
  emit(s, { kind: 'night' });
}

/** Time-driven moves, run by the host's phone every second or so. */
function tick(s: MafiaState, now: number, rand: () => number): boolean {
  if (s.phase === 'night' && s.night) {
    const n = s.night;
    const timeUp = now >= n.startedAt + NIGHT_MS;
    const settled = n.allInAt !== null && now >= n.allInAt + (mafiaAgree(s) ? NIGHT_SETTLE_MS : NIGHT_AGREE_MS);
    if (timeUp || settled) {
      resolveNight(s, now, rand);
      return true;
    }
  }
  if (s.phase === 'day' && s.day && now >= s.day.endsAt) return apply(s, { t: 'toVote' }, { now, rand });
  if (s.phase === 'vote' && s.day?.allInAt != null && now >= s.day.allInAt + VOTE_SETTLE_MS) {
    resolveVote(s, rand);
    return true;
  }
  return false;
}

function resolveNight(s: MafiaState, now: number, rand: () => number) {
  const n = s.night!;
  const live = alive(s);
  const counts = (filter: (p: Player) => boolean) => {
    const m = new Map<string, number>();
    for (const p of live.filter(filter)) {
      const t = n.picks[p.id];
      if (t && find(s, t)?.alive) m.set(t, (m.get(t) ?? 0) + 1);
    }
    return m;
  };
  const target = top(counts((p) => p.role === 'mafia'), rand)?.id ?? null;
  const doctors = live.filter((p) => p.role === 'doctor');
  const saves = new Set(doctors.map((d) => n.picks[d.id]).filter(Boolean));
  s.lastSave = {};
  for (const d of doctors) if (n.picks[d.id]) s.lastSave[d.id] = n.picks[d.id];
  const saved = Boolean(target && !n.fullMoon && saves.has(target));
  const killed = target && !saved ? target : null;
  if (killed) {
    const k = find(s, killed)!;
    k.alive = false;
    k.out = { how: 'night', day: n.no };
  }
  const h = top(counts((p) => p.role === 'civilian' || p.role === 'jester'), rand);
  const hunch = h && !h.tie && h.n >= 2 && find(s, h.id)?.alive ? { id: h.id, n: h.n } : null;
  s.phase = 'dawn';
  s.dawn = { no: n.no, killed, saved, hunch, twist: null, who: null, whisper: null };
  s.night = { ...n, picks: {} };
  emit(s, { kind: 'dawn' });
  const k = find(s, killed);
  if (k) emit(s, { kind: 'kill', by: k.id, role: s.settings.reveal ? k.role ?? undefined : undefined });
  else emit(s, { kind: saved ? 'saved' : 'quiet' });
  settleWinner(s);
  if (!s.winner && s.settings.twists) drawTwist(s, rand);
  void now;
}

function drawTwist(s: MafiaState, rand: () => number) {
  const d = s.dawn!;
  const live = alive(s);
  const ok = (id: TwistId) => {
    if (id === 'fullmoon') return live.some((p) => p.role === 'doctor');
    if (id === 'whisper') return live.length >= 3 && live.some((p) => p.role !== 'mafia');
    // Revenge with 3 left could end the game in one swing: keep it for bigger towns.
    if (id === 'revenge') return live.length >= 5;
    return true;
  };
  for (let tries = 0; tries < 20; tries++) {
    if (!s.deck.length) s.deck = shuffle(Object.keys(TWISTS) as TwistId[], rand);
    const id = s.deck.shift()!;
    if (!ok(id)) continue;
    d.twist = id;
    if (id === 'mayor' || id === 'hotseat') d.who = pickOne(live, rand)!.id;
    if (id === 'whisper') {
      const to = pickOne(live, rand)!;
      const about = pickOne(live.filter((p) => p.id !== to.id && p.role !== 'mafia'), rand);
      d.whisper = about ? { to: to.id, about: about.id } : null;
    }
    emit(s, { kind: 'twist' });
    return;
  }
}

function startDay(s: MafiaState, now: number) {
  const twist = s.dawn?.twist ?? null;
  const secs = twist === 'speed' ? SPEED_SECONDS : s.settings.dayMinutes * 60;
  s.phase = 'day';
  s.day = {
    no: s.nightNo,
    startedAt: now,
    endsAt: now + secs * 1000,
    silentUntil: twist === 'silent' ? now + SILENT_SECONDS * 1000 : null,
    votingAt: null,
    votes: {},
    allInAt: null,
  };
}

/** How much each vote weighs today (the Mayor's counts twice). */
type VoteInfo = { dawn: { twist: TwistId | null; who: string | null } | null; day: { votes: Record<string, string> } | null };

export function voteWeight(s: Pick<VoteInfo, 'dawn'>, voter: string): number {
  return s.dawn?.twist === 'mayor' && s.dawn.who === voter ? 2 : 1;
}

export function tallyVotes(s: VoteInfo): { tally: { id: string; n: number }[]; skip: number } {
  const counts = new Map<string, number>();
  let skip = 0;
  for (const [voter, id] of Object.entries(s.day?.votes ?? {})) {
    const w = voteWeight(s, voter);
    if (id === 'skip') skip += w;
    else counts.set(id, (counts.get(id) ?? 0) + w);
  }
  const tally = [...counts].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n);
  return { tally, skip };
}

function resolveVote(s: MafiaState, rand: () => number) {
  void rand;
  const { tally, skip } = tallyVotes(s);
  const best = tally[0];
  // Out only with the most votes outright, and more than "skip".
  const out = best && best.n > skip && (tally[1]?.n ?? 0) < best.n ? best.id : null;
  s.verdict = { out, tally, skip, pardoned: false, revenge: null };
  s.phase = 'verdict';
  const p = find(s, out);
  if (!p) {
    emit(s, { kind: 'nobody' });
    return;
  }
  const twist = s.dawn?.twist;
  if (twist === 'pardon') {
    s.verdict.pardoned = true;
    p.exposed = true;
    emit(s, { kind: 'spared', by: p.id, role: p.role ?? undefined });
    return;
  }
  p.alive = false;
  p.out = { how: 'vote', day: s.nightNo };
  emit(s, { kind: 'out', by: p.id, role: s.settings.reveal || p.role === 'jester' ? p.role ?? undefined : undefined });
  if (p.role === 'jester') {
    s.winner = 'jester';
    emit(s, { kind: 'win', side: 'jester' });
    return;
  }
  if (twist === 'revenge' && alive(s).length > 0) {
    s.phase = 'revenge';
    return;
  }
  settleWinner(s);
}

function settleWinner(s: MafiaState) {
  if (s.winner || s.phase === 'lobby' || s.phase === 'over' || s.phase === 'revenge') return;
  const w = winnerNow(s);
  if (!w) return;
  s.winner = w;
  emit(s, { kind: 'win', side: w });
}

function toOver(s: MafiaState): boolean {
  s.phase = 'over';
  s.night = null;
  s.day = null;
  return true;
}

// ---------------------------------------------------------------- what each phone may see

export interface PublicPlayer extends Omit<Player, 'role' | 'pk'> {
  /** Shown once they're out (if the host chose to show roles), when exposed, and at the end. */
  role: Role | null;
}

export interface PublicState extends Omit<MafiaState, 'players' | 'night' | 'dawn' | 'day' | 'checks' | 'lastSave' | 'deck'> {
  players: PublicPlayer[];
  night: (Omit<Night, 'picks' | 'done'> & { doneCount: number; aliveCount: number }) | null;
  dawn: (Omit<Dawn, 'whisper'> & { whispered: boolean }) | null;
  /** Votes, unless it's a Secret ballot (then only who has voted, as 'hidden'). */
  day: Day | null;
  /** Host clock when sent, for countdowns. */
  now: number;
}

export function publicRole(s: MafiaState, p: Player): Role | null {
  if (s.phase === 'over' || p.exposed) return p.role;
  if (!p.alive && s.settings.reveal) return p.role;
  if (p.out?.how === 'vote' && p.role === 'jester') return p.role;
  return null;
}

export function publicView(s: MafiaState, now: number): PublicState {
  const { checks: _c, lastSave: _l, deck: _d, night, dawn, day, players, ...rest } = s;
  void _c;
  void _l;
  void _d;
  const live = alive(s);
  let pubDay: Day | null = day ? { ...day, votes: { ...day.votes } } : null;
  if (pubDay && s.phase === 'vote' && dawn?.twist === 'blind') {
    pubDay = { ...pubDay, votes: Object.fromEntries(Object.keys(pubDay.votes).map((k) => [k, 'hidden'])) };
  }
  return {
    ...rest,
    players: players.map(({ pk: _pk, ...p }) => {
      void _pk;
      return { ...p, role: publicRole(s, { ...p, pk: undefined }) };
    }),
    night: night
      ? { no: night.no, startedAt: night.startedAt, allInAt: night.allInAt, fullMoon: night.fullMoon, doneCount: live.filter((p) => night.done.includes(p.id)).length, aliveCount: live.length }
      : null,
    dawn: dawn ? { ...dawn, whisper: undefined, whispered: Boolean(dawn.whisper) } as PublicState['dawn'] : null,
    day: pubDay,
    now,
  };
}

/** What one player alone may know. Sealed for them by the host's phone. */
export interface PrivateView {
  id: string;
  role: Role | null;
  /** Fellow Mafia (Mafia only). */
  mafia?: string[];
  /** Tonight's Mafia picks, live (Mafia only). */
  mafiaPicks?: Record<string, string>;
  /** My pick tonight. */
  pick?: string | null;
  /** Detective: everything found out so far. */
  checks?: { about: string; mafia: boolean; night: number }[];
  /** Doctor: who they can't protect tonight. */
  noSave?: string | null;
  /** A whisper card: this player is NOT Mafia. */
  whisper?: string | null;
  /** Out of the game (or it's over): every role, to watch the rest knowingly. */
  roles?: Record<string, Role>;
}

export function privateView(s: MafiaState, id: string): PrivateView | null {
  const me = find(s, id);
  if (!me || me.screen) return null;
  const v: PrivateView = { id, role: me.role };
  if (!me.role) return v;
  const n = s.phase === 'night' ? s.night : null;
  if (me.role === 'mafia') {
    v.mafia = playing(s).filter((p) => p.role === 'mafia' && p.id !== id).map((p) => p.id);
    if (n) {
      v.mafiaPicks = {};
      for (const p of alive(s)) if (p.role === 'mafia' && n.picks[p.id]) v.mafiaPicks[p.id] = n.picks[p.id];
    }
  }
  if (n) v.pick = n.picks[id] ?? null;
  if (me.role === 'detective') v.checks = s.checks.filter((c) => c.by === id).map(({ about, mafia, night }) => ({ about, mafia, night }));
  if (me.role === 'doctor') v.noSave = s.lastSave[id] ?? null;
  if (s.dawn?.whisper?.to === id && s.phase !== 'night') v.whisper = s.dawn.whisper.about;
  if (!me.alive || s.phase === 'over') {
    v.roles = {};
    for (const p of playing(s)) if (p.role) v.roles[p.id] = p.role;
  }
  return v;
}
