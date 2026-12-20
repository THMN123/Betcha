import React, { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Moon, Sun, Settings2, Play, Users, Vote, Skull, Crown, Repeat, Hourglass, Gavel, Ghost, Flame, ShieldCheck, Sparkles, UserMinus } from 'lucide-react';
import {
  MIN_PLAYERS,
  NIGHT_MS,
  ROLE_INFO,
  TWISTS,
  VOTE_SETTLE_MS,
  alive as aliveOf,
  isOnline,
  lineup,
  playing as playingOf,
  tallyVotes,
  voteWeight,
  type Action,
  type PrivateView,
  type PublicPlayer,
  type PublicState,
  type Role,
  type Side,
} from '../../mafia/engine';
import { Avatar } from '../party/ui';
import { InviteCard } from '../party/Lobby';
import Sheet from '../ui/Sheet';
import { MafiaRules, MafiaSettingsForm } from './MafiaHub';

export interface ScreenProps {
  view: PublicState;
  secret: PrivateView | null;
  meId: string;
  isHost: boolean;
  isScreen: boolean;
  act: (a: Action) => void;
  /** The host's clock now. */
  hostNow: number;
}

export function nameOf(view: PublicState, id: string | null | undefined): string {
  if (!id) return 'Someone';
  return view.players.find((p) => p.id === id)?.name ?? 'Someone';
}

const SIDE_NAME: Record<Side, string> = { town: 'The town', mafia: 'The Mafia', jester: 'The Jester' };

function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const RoleChip: React.FC<{ role: Role; size?: 'sm' | 'md' }> = ({ role, size = 'sm' }) => {
  const info = ROLE_INFO[role];
  const tone = role === 'mafia' ? 'bg-rose-500/15 text-rose-200 border-rose-400/30' : role === 'jester' ? 'bg-fuchsia-500/15 text-fuchsia-200 border-fuchsia-400/30' : 'bg-sky-500/10 text-sky-200 border-sky-400/25';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border font-bold whitespace-nowrap ${tone} ${size === 'sm' ? 'text-[11px] px-2 py-0.5' : 'text-sm px-3 py-1'}`}>
      {info.emoji} {info.name}
    </span>
  );
};

const Panel: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`rounded-3xl bg-zinc-900/80 border border-white/[0.07] p-5 ${className}`}>{children}</div>
);

/** A tappable grid of players. */
const PlayerGrid: React.FC<{
  players: PublicPlayer[];
  selected?: string | null;
  onPick?: (id: string) => void;
  can?: (id: string) => boolean;
  note?: (p: PublicPlayer) => React.ReactNode;
  meId?: string;
}> = ({ players, selected, onPick, can, note, meId }) => (
  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
    {players.map((p) => {
      const allowed = onPick && (can ? can(p.id) : true);
      const on = selected === p.id;
      return (
        <button
          key={p.id}
          type="button"
          disabled={!allowed}
          onClick={() => allowed && onPick!(p.id)}
          aria-pressed={on}
          className={`relative min-w-0 flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition-all ${
            on ? 'bg-violet-400/20 border-violet-300/70 shadow-[0_0_24px_-6px_rgba(167,139,250,0.6)]' : 'bg-zinc-800/60 border-white/[0.06]'
          } ${onPick && !allowed ? 'opacity-40' : ''}`}
        >
          <Avatar name={p.name} avatar={p.avatar} size={34} dim={!p.alive} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-white truncate">
              {p.name}
              {p.id === meId && <span className="text-zinc-400 font-semibold"> (you)</span>}
            </span>
            {note && <span className="block text-[11px] text-zinc-400 truncate">{note(p)}</span>}
          </span>
          {on && <Check className="w-4 h-4 text-violet-200 shrink-0" />}
        </button>
      );
    })}
  </div>
);

/** For players who are out: every role, so they can watch the rest knowingly (and keep quiet). */
const GhostPanel: React.FC<{ view: PublicState; secret: PrivateView | null }> = ({ view, secret }) => (
  <Panel className="border-zinc-600/40">
    <div className="flex items-center gap-2 text-zinc-200 font-black">
      <Ghost className="w-5 h-5" /> You're out. No talking, no hints!
    </div>
    <p className="mt-1 text-sm text-zinc-400">Ghosts see every role. Enjoy the show.</p>
    {secret?.roles && (
      <div className="mt-3 flex flex-wrap gap-1.5">
        {playingOf(view).map((p) =>
          secret.roles?.[p.id] ? (
            <span key={p.id} className={`inline-flex items-center gap-1.5 text-xs font-semibold rounded-full px-2 py-1 bg-zinc-800 ${p.alive ? 'text-white' : 'text-zinc-500 line-through'}`}>
              {p.name} {ROLE_INFO[secret.roles[p.id]].emoji}
            </span>
          ) : null
        )}
      </div>
    )}
  </Panel>
);

const Waiting: React.FC = () => (
  <Panel>
    <div className="flex items-center gap-2 font-black text-white">
      <Hourglass className="w-5 h-5 text-amber-300" /> You joined mid-game
    </div>
    <p className="mt-1 text-sm text-zinc-400">Watch this one quietly: you'll be dealt a role in the next game.</p>
  </Panel>
);

/** Town square: who's still in, who's out (and what they were, when it's shown). */
const Town: React.FC<{ view: PublicState; meId: string; compact?: boolean }> = ({ view, meId, compact }) => {
  const people = playingOf(view);
  const out = people.filter((p) => !p.alive);
  return (
    <div className="space-y-2">
      <PlayerGrid
        players={people.filter((p) => p.alive)}
        meId={meId}
        note={(p) => (p.exposed && p.role ? `${ROLE_INFO[p.role].emoji} ${ROLE_INFO[p.role].name} (exposed)` : !isOnline(p, view.now) ? 'Offline' : compact ? undefined : 'Alive')}
      />
      {out.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {out.map((p) => (
            <span key={p.id} className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 border border-white/[0.06] pl-1 pr-2.5 py-1 text-xs text-zinc-400">
              <Avatar name={p.name} avatar={p.avatar} size={20} dim />
              <span className="line-through">{p.name}</span>
              {p.role ? <RoleChip role={p.role} /> : <Skull className="w-3.5 h-3.5" />}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

// ================================================================ lobby
export const LobbyScreen: React.FC<ScreenProps & { onRename: () => void }> = ({ view, meId, isHost, isScreen, act, onRename }) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rules, setRules] = useState(false);
  const [who, setWho] = useState<string | null>(null);
  const people = view.players.filter((p) => !p.screen);
  const roles = lineup(Math.max(people.length, MIN_PLAYERS), view.settings);
  const counts = roles.reduce<Partial<Record<Role, number>>>((m, r) => ({ ...m, [r]: (m[r] ?? 0) + 1 }), {});
  const target = view.players.find((p) => p.id === who);
  return (
    <div className="space-y-4">
      <InviteCard code={view.code} big={isScreen} game="mafia" />
      <Panel>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-black text-white">
            <Users className="w-5 h-5 text-violet-300" /> {people.length} in the town
          </div>
          {isHost && (
            <button type="button" onClick={() => setSettingsOpen(true)} className="h-9 px-3 rounded-full bg-white/10 text-xs font-bold text-white inline-flex items-center gap-1.5">
              <Settings2 className="w-4 h-4" /> Settings
            </button>
          )}
        </div>
        <div className="mt-3">
          <PlayerGrid
            players={people}
            meId={meId}
            onPick={isScreen ? undefined : (id) => (id === meId ? onRename() : isHost ? setWho(id) : undefined)}
            can={(id) => id === meId || isHost}
            note={(p) => (p.id === view.hostId ? 'Host' : !isOnline(p, view.now) ? 'Offline' : 'Ready')}
          />
        </div>
        <div className="mt-4 text-xs font-bold uppercase tracking-wider text-zinc-400">
          {people.length >= MIN_PLAYERS ? 'Roles this game' : `Roles with ${MIN_PLAYERS} players`}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(Object.keys(counts) as Role[]).map((r) => (
            <span key={r} className="inline-flex items-center gap-1">
              <RoleChip role={r} size="md" />
              {counts[r]! > 1 && <span className="text-sm font-black text-zinc-300">×{counts[r]}</span>}
            </span>
          ))}
          {view.settings.twists && (
            <span className="inline-flex items-center gap-1 rounded-full border border-violet-300/30 bg-violet-400/10 text-violet-200 text-sm font-bold px-3 py-1">
              <Sparkles className="w-3.5 h-3.5" /> Twist cards
            </span>
          )}
        </div>
      </Panel>
      {!isScreen && (
        <button type="button" onClick={() => setRules((v) => !v)} className="text-sm font-bold text-zinc-300 underline underline-offset-4">
          {rules ? 'Hide the rules' : 'How to play'}
        </button>
      )}
      {(rules || isScreen) && (
        <Panel>
          <MafiaRules />
        </Panel>
      )}
      {!isHost && !isScreen && <p className="text-center text-sm text-zinc-400">Waiting for {nameOf(view, view.hostId)} to start the game…</p>}
      {isHost && (
        <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Game settings" size="sm">
          <MafiaSettingsForm settings={view.settings} onChange={(settings) => act({ t: 'settings', settings })} />
        </Sheet>
      )}
      <Sheet open={Boolean(target)} onClose={() => setWho(null)} title={target?.name} eyebrow="Player" size="sm">
        <button
          type="button"
          onClick={() => {
            if (target) act({ t: 'remove', id: target.id });
            setWho(null);
          }}
          className="w-full h-12 rounded-2xl bg-rose-500/15 text-rose-300 font-bold flex items-center justify-center gap-2"
        >
          <UserMinus className="w-4 h-4" /> Remove from the game
        </button>
      </Sheet>
    </div>
  );
};

export const LobbyFooter: React.FC<{ view: PublicState; act: (a: Action) => void }> = ({ view, act }) => {
  const n = view.players.filter((p) => !p.screen).length;
  const short = MIN_PLAYERS - n;
  return (
    <button
      type="button"
      disabled={short > 0}
      onClick={() => act({ t: 'start' })}
      className="w-full h-14 rounded-2xl bg-gradient-to-r from-rose-500 to-violet-500 text-white font-black text-lg flex items-center justify-center gap-2 disabled:opacity-40"
    >
      <Play className="w-5 h-5 fill-current" />
      {short > 0 ? `Need ${short} more player${short > 1 ? 's' : ''}` : 'Deal the roles'}
    </button>
  );
};

// ================================================================ roles
/** Your role card: hold it to peek, so the people next to you can't see. */
const RoleCard: React.FC<{ secret: PrivateView | null; view: PublicState }> = ({ secret, view }) => {
  const [peek, setPeek] = useState(false);
  const role = secret?.role ?? null;
  const info = role ? ROLE_INFO[role] : null;
  return (
    <button
      type="button"
      onPointerDown={() => setPeek(true)}
      onPointerUp={() => setPeek(false)}
      onPointerLeave={() => setPeek(false)}
      onPointerCancel={() => setPeek(false)}
      onContextMenu={(e) => e.preventDefault()}
      className={`select-none touch-none w-full min-h-[18rem] rounded-[2rem] border-2 p-6 text-center flex flex-col items-center justify-center transition-colors ${
        peek && info
          ? role === 'mafia'
            ? 'bg-gradient-to-b from-rose-950 to-zinc-950 border-rose-500/60'
            : role === 'jester'
              ? 'bg-gradient-to-b from-fuchsia-950 to-zinc-950 border-fuchsia-400/60'
              : 'bg-gradient-to-b from-sky-950 to-zinc-950 border-sky-400/50'
          : 'bg-[repeating-linear-gradient(45deg,#18181b,#18181b_12px,#1f1f24_12px,#1f1f24_24px)] border-white/10'
      }`}
    >
      {peek && info ? (
        <>
          <div className="text-6xl">{info.emoji}</div>
          <div className="mt-2 text-xs font-bold uppercase tracking-[0.2em] text-zinc-400">You are</div>
          <div className="text-4xl font-black text-white">{info.name}</div>
          <p className="mt-3 text-sm text-zinc-300 max-w-xs leading-relaxed">{info.goal}</p>
          {role === 'mafia' && (
            <p className="mt-3 text-sm font-bold text-rose-200">
              {secret?.mafia?.length ? `Your partners: ${secret.mafia.map((id) => nameOf(view, id)).join(', ')}` : "You're working alone."}
            </p>
          )}
        </>
      ) : (
        <>
          <Eye className="w-10 h-10 text-zinc-400" />
          <div className="mt-3 text-xl font-black text-white">{role ? 'Hold to see your role' : 'Dealing…'}</div>
          <p className="mt-1 text-sm text-zinc-400">Cover the screen. Let go to hide it again.</p>
        </>
      )}
    </button>
  );
};

export const RolesScreen: React.FC<ScreenProps> = ({ view, secret, meId, isHost, isScreen, act }) => {
  const me = view.players.find((p) => p.id === meId);
  const people = aliveOf(view);
  const ready = people.filter((p) => p.seen).length;
  if (isScreen || !me || me.waiting) {
    return (
      <div className="space-y-4">
        {me?.waiting && <Waiting />}
        <Panel className="text-center py-10">
          <div className="text-6xl">🃏</div>
          <h2 className="mt-3 text-3xl font-black text-white">Look at your role, in secret</h2>
          <p className="mt-2 text-zinc-400">
            {ready} of {people.length} have looked
          </p>
        </Panel>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <RoleCard secret={secret} view={view} />
      {me.seen ? (
        <p className="text-center text-sm text-zinc-400">
          Got it. Night falls once everyone has looked ({ready} of {people.length}).
        </p>
      ) : (
        <button
          type="button"
          disabled={!secret?.role}
          onClick={() => act({ t: 'seen', by: meId })}
          className="w-full h-14 rounded-2xl bg-white text-zinc-950 font-black text-lg disabled:opacity-40"
        >
          I know my role
        </button>
      )}
      {isHost && ready < people.length && (
        <button type="button" onClick={() => act({ t: 'beginNight' })} className="w-full h-11 rounded-2xl bg-white/10 text-white font-bold text-sm">
          Don't wait: start the night
        </button>
      )}
    </div>
  );
};

// ================================================================ night
const NIGHT_PROMPT: Record<Role, string> = {
  mafia: 'Who do the Mafia take tonight?',
  doctor: 'Who do you protect tonight?',
  detective: 'Who do you investigate?',
  jester: 'Who do you suspect?',
  civilian: 'Who do you suspect?',
};

export const NightScreen: React.FC<ScreenProps> = ({ view, secret, meId, isScreen, act, hostNow }) => {
  const n = view.night!;
  const me = view.players.find((p) => p.id === meId);
  const left = n.startedAt + NIGHT_MS - hostNow;
  const role = secret?.role ?? null;
  const [sent, setSent] = useState<string | null>(null);
  useEffect(() => setSent(null), [n.no]);
  const pick = secret?.pick ?? sent;
  const header = (
    <div className="text-center pt-2">
      <Moon className="w-12 h-12 mx-auto text-indigo-200 drop-shadow-[0_0_24px_rgba(165,180,252,0.6)]" />
      <h2 className="mt-2 text-3xl font-black text-white">Night {n.no}</h2>
      <p className="text-sm text-indigo-200/80">
        {n.doneCount} of {n.aliveCount} have chosen · {clock(left)}
      </p>
      {n.fullMoon && <p className="mt-1 text-sm font-bold text-amber-200">🌕 Full moon: nobody can be saved tonight</p>}
    </div>
  );
  if (isScreen || !me || me.waiting || !me.alive || !role) {
    return (
      <div className="space-y-4">
        {header}
        {me?.waiting && <Waiting />}
        {me && !me.alive && !me.waiting && <GhostPanel view={view} secret={secret} />}
        {isScreen && <p className="text-center text-lg text-indigo-100/80">Everyone, choose on your phone. Keep your screen to yourself.</p>}
      </div>
    );
  }
  const targets = aliveOf(view);
  const lastSave = secret?.noSave ?? null;
  // The same rules as the host's (engine.canPick), from what this phone knows.
  const can = (id: string) => (role === 'mafia' ? id !== meId && !secret?.mafia?.includes(id) : role === 'doctor' ? id !== lastSave : id !== meId);
  const locked = Boolean(pick) && role !== 'mafia';
  const mafiaPicks = secret?.mafiaPicks ?? {};
  const check = role === 'detective' ? secret?.checks?.find((c) => c.night === n.no) : undefined;
  const send = (id: string) => {
    setSent(id);
    act({ t: 'pick', by: meId, id });
  };
  return (
    <div className="space-y-4">
      {header}
      <Panel className="bg-indigo-950/40 border-indigo-300/15">
        <div className="text-lg font-black text-white">{NIGHT_PROMPT[role]}</div>
        <p className="text-xs text-zinc-400 mt-0.5">{ROLE_INFO[role].night}</p>
        <div className="mt-3">
          <PlayerGrid
            players={targets}
            meId={meId}
            selected={pick}
            onPick={locked ? undefined : send}
            can={can}
            note={(p) => {
              if (role === 'mafia') {
                const who = Object.entries(mafiaPicks)
                  .filter(([by, id]) => id === p.id && by !== meId)
                  .map(([by]) => nameOf(view, by));
                if (secret?.mafia?.includes(p.id)) return '🕶️ Mafia';
                if (who.length) return `${who.join(', ')} picked`;
              }
              if (role === 'doctor' && p.id === lastSave) return 'Protected last night';
              return undefined;
            }}
          />
        </div>
        {check && (
          <div className={`mt-4 rounded-2xl p-4 text-center font-black text-lg ${check.mafia ? 'bg-rose-500/20 text-rose-100' : 'bg-emerald-500/15 text-emerald-100'}`}>
            {nameOf(view, check.about)} is {check.mafia ? 'MAFIA 🕶️' : 'not Mafia'}
          </div>
        )}
        {pick && role === 'mafia' && <p className="mt-3 text-xs text-rose-200/80">You can change your pick until morning. Agree on one name with your partners.</p>}
        {locked && !check && <p className="mt-3 text-sm text-zinc-400 text-center">Done. Waiting for the others…</p>}
      </Panel>
      {role === 'detective' && (secret?.checks?.length ?? 0) > 0 && <Notebook view={view} secret={secret!} />}
    </div>
  );
};

/** The Detective's findings so far. */
const Notebook: React.FC<{ view: PublicState; secret: PrivateView }> = ({ view, secret }) => (
  <Panel>
    <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">Your notebook</div>
    <ul className="mt-2 space-y-1 text-sm">
      {secret.checks!.map((c) => (
        <li key={`${c.night}-${c.about}`} className="flex justify-between gap-2">
          <span className="text-zinc-300">
            Night {c.night}: {nameOf(view, c.about)}
          </span>
          <span className={c.mafia ? 'font-black text-rose-300' : 'text-emerald-300 font-bold'}>{c.mafia ? 'Mafia' : 'Not Mafia'}</span>
        </li>
      ))}
    </ul>
  </Panel>
);

/** Your own secrets, a tap away during the day (hidden by default). */
const MySecret: React.FC<{ view: PublicState; secret: PrivateView | null; meId: string }> = ({ view, secret, meId }) => {
  const [open, setOpen] = useState(false);
  const me = view.players.find((p) => p.id === meId);
  if (!secret?.role || !me || me.waiting) return null;
  return (
    <div className="rounded-2xl bg-zinc-900/60 border border-white/[0.06]">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full flex items-center justify-between px-4 py-3 text-sm font-bold text-zinc-300">
        <span className="inline-flex items-center gap-2">{open ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />} My role</span>
        {open && <RoleChip role={secret.role} />}
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-2 text-sm text-zinc-300">
          {secret.role === 'mafia' && <p>Partners: {secret.mafia?.length ? secret.mafia.map((id) => nameOf(view, id)).join(', ') : 'none, you work alone'}</p>}
          {secret.checks?.map((c) => (
            <p key={c.night}>
              Night {c.night}: {nameOf(view, c.about)} is <b className={c.mafia ? 'text-rose-300' : 'text-emerald-300'}>{c.mafia ? 'Mafia' : 'not Mafia'}</b>
            </p>
          ))}
          {secret.whisper && (
            <p>
              🗝️ The whisper: <b className="text-white">{nameOf(view, secret.whisper)}</b> is not Mafia.
            </p>
          )}
        </div>
      )}
    </div>
  );
};

// ================================================================ dawn
export const TwistCardView: React.FC<{ view: PublicState; big?: boolean }> = ({ view, big }) => {
  const d = view.dawn;
  if (!d?.twist) return null;
  const card = TWISTS[d.twist];
  return (
    <div key={`${d.no}-${d.twist}`} className="twist-flip rounded-3xl p-[2px] bg-gradient-to-br from-violet-400 via-fuchsia-400 to-amber-300">
      <div className="rounded-[calc(1.5rem-2px)] bg-zinc-950 px-5 py-4 flex gap-4 items-center">
        <div className={big ? 'text-6xl' : 'text-5xl'}>{card.emoji}</div>
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-violet-300">Today's twist</div>
          <div className={`${big ? 'text-3xl' : 'text-2xl'} font-black text-white`}>{card.title}</div>
          <p className="text-sm text-zinc-300 leading-relaxed">{card.text.replace('{who}', nameOf(view, d.who))}</p>
        </div>
      </div>
    </div>
  );
};

export const DawnScreen: React.FC<ScreenProps> = ({ view, secret, meId, isHost, isScreen, act }) => {
  const d = view.dawn!;
  const k = view.players.find((p) => p.id === d.killed);
  const big = isScreen;
  return (
    <div className="space-y-4">
      <div className="text-center pt-2">
        <Sun className="w-12 h-12 mx-auto text-amber-300 drop-shadow-[0_0_24px_rgba(252,211,77,0.6)]" />
        <h2 className="mt-2 text-3xl font-black text-white">Morning {d.no}</h2>
      </div>
      <Panel className={`text-center ${k ? 'border-rose-500/40 bg-rose-950/30' : ''}`}>
        {k ? (
          <>
            <div className={`${big ? 'text-4xl' : 'text-2xl'} font-black text-white`}>
              {k.id === meId ? 'You were taken in the night 👻' : `${k.name} was taken in the night.`}
            </div>
            {k.role ? (
              <p className="mt-2 text-zinc-300">
                They were <RoleChip role={k.role} size="md" />
              </p>
            ) : (
              <p className="mt-2 text-zinc-400">Their role stays a secret.</p>
            )}
          </>
        ) : d.saved ? (
          <>
            <ShieldCheck className="w-10 h-10 mx-auto text-emerald-300" />
            <div className={`${big ? 'text-4xl' : 'text-2xl'} mt-1 font-black text-white`}>The Mafia struck… and the Doctor saved them!</div>
            <p className="mt-1 text-zinc-400">Nobody was lost tonight.</p>
          </>
        ) : (
          <div className={`${big ? 'text-4xl' : 'text-2xl'} font-black text-white`}>A quiet night. Nobody was taken.</div>
        )}
        {d.hunch && (
          <p className="mt-3 text-sm text-amber-200">
            👀 The town's hunch last night: <b>{nameOf(view, d.hunch.id)}</b> ({d.hunch.n} suspicions)
          </p>
        )}
      </Panel>
      <TwistCardView view={view} big={big} />
      {secret?.whisper && (
        <Panel className="border-amber-300/40 bg-amber-950/20">
          <div className="text-sm font-black text-amber-200">🗝️ Psst… a whisper, for you alone</div>
          <p className="mt-1 text-white">
            <b>{nameOf(view, secret.whisper)}</b> is NOT Mafia.
          </p>
        </Panel>
      )}
      {!isScreen && <MySecret view={view} secret={secret} meId={meId} />}
      {view.winner ? (
        isHost && (
          <button type="button" onClick={() => act({ t: 'next' })} className="w-full h-14 rounded-2xl bg-white text-zinc-950 font-black text-lg">
            See who won
          </button>
        )
      ) : isHost ? (
        <button type="button" onClick={() => act({ t: 'toDay' })} className="w-full h-14 rounded-2xl bg-amber-400 text-zinc-950 font-black text-lg flex items-center justify-center gap-2">
          <Sun className="w-5 h-5" /> Start the day
        </button>
      ) : (
        !isScreen && <p className="text-center text-sm text-zinc-400">{nameOf(view, view.hostId)} starts the day when everyone has read this.</p>
      )}
    </div>
  );
};

// ================================================================ day
export const DayScreen: React.FC<ScreenProps> = ({ view, secret, meId, isHost, isScreen, act, hostNow }) => {
  const d = view.day!;
  const me = view.players.find((p) => p.id === meId);
  const left = d.endsAt - hostNow;
  const silent = d.silentUntil && hostNow < d.silentUntil ? d.silentUntil - hostNow : 0;
  return (
    <div className="space-y-4">
      <div className="text-center pt-2">
        <div className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">Day {d.no} · Talk it over</div>
        <div className={`font-black tabular-nums ${isScreen ? 'text-8xl' : 'text-6xl'} ${left < 10_000 ? 'text-rose-300' : 'text-white'}`}>{clock(left)}</div>
        <p className="text-sm text-zinc-400">Who's Mafia? Accuse, defend, bluff. Then vote.</p>
      </div>
      {silent > 0 && (
        <div className="rounded-3xl bg-zinc-100 text-zinc-950 p-5 text-center">
          <div className="text-4xl">🤫</div>
          <div className="text-2xl font-black">Silence! {Math.ceil(silent / 1000)}s</div>
          <p className="text-sm font-semibold text-zinc-600">No talking yet. Point, glare, raise an eyebrow.</p>
        </div>
      )}
      <TwistCardView view={view} big={isScreen} />
      {me && !me.alive && !me.waiting && <GhostPanel view={view} secret={secret} />}
      {me?.waiting && <Waiting />}
      <Panel>
        <Town view={view} meId={meId} />
      </Panel>
      {!isScreen && <MySecret view={view} secret={secret} meId={meId} />}
      {isHost && (
        <button type="button" onClick={() => act({ t: 'toVote' })} className="w-full h-14 rounded-2xl bg-white text-zinc-950 font-black text-lg flex items-center justify-center gap-2">
          <Gavel className="w-5 h-5" /> Vote now
        </button>
      )}
    </div>
  );
};

// ================================================================ vote
export const VoteScreen: React.FC<ScreenProps> = ({ view, secret, meId, isHost, isScreen, act, hostNow }) => {
  const d = view.day!;
  const me = view.players.find((p) => p.id === meId);
  const canVote = Boolean(me?.alive && !me.waiting && !isScreen);
  const live = aliveOf(view);
  const blind = view.dawn?.twist === 'blind';
  const mine = d.votes[meId] ?? null;
  const voted = Object.keys(d.votes).length;
  const closing = d.allInAt !== null ? Math.max(0, d.allInAt + VOTE_SETTLE_MS - hostNow) : null;
  const { tally, skip } = blind ? { tally: [], skip: 0 } : tallyVotes(view);
  const votesFor = (id: string) => tally.find((t) => t.id === id)?.n ?? 0;
  const votersFor = (id: string) => Object.entries(d.votes).filter(([, t]) => t === id).map(([v]) => nameOf(view, v));
  return (
    <div className="space-y-4">
      <div className="text-center pt-2">
        <Vote className="w-10 h-10 mx-auto text-amber-300" />
        <h2 className="mt-1 text-3xl font-black text-white">Who's out?</h2>
        <p className="text-sm text-zinc-400">
          {voted} of {live.length} voted{blind ? ' · secret ballot' : ''}
          {view.dawn?.twist === 'mayor' && view.dawn.who && ` · ${nameOf(view, view.dawn.who)}'s vote counts twice`}
        </p>
        {closing !== null && <p className="mt-1 text-lg font-black text-amber-200">Everyone's in. Closing in {Math.ceil(closing / 1000)}…</p>}
      </div>
      <TwistCardView view={view} />
      <Panel>
        <PlayerGrid
          players={live}
          meId={meId}
          selected={mine}
          onPick={canVote ? (id) => act({ t: 'vote', by: meId, id }) : undefined}
          can={(id) => id !== meId}
          note={(p) => {
            if (blind) return d.votes[p.id] ? 'Voted' : 'Thinking…';
            const n = votesFor(p.id);
            const names = votersFor(p.id);
            return n ? `${n} vote${n > 1 ? 's' : ''}: ${names.join(', ')}` : d.votes[p.id] ? 'Voted' : 'No votes';
          }}
        />
        <button
          type="button"
          disabled={!canVote}
          onClick={() => act({ t: 'vote', by: meId, id: 'skip' })}
          aria-pressed={mine === 'skip'}
          className={`mt-2 w-full h-12 rounded-2xl border font-bold ${mine === 'skip' ? 'bg-violet-400/20 border-violet-300/70 text-white' : 'bg-zinc-800/60 border-white/[0.06] text-zinc-300'} disabled:opacity-60`}
        >
          Skip: nobody today{!blind && skip ? ` (${skip})` : ''}
        </button>
        {canVote && <p className="mt-2 text-xs text-zinc-500 text-center">You can change your vote until it closes.{voteWeight(view, meId) > 1 ? ' You are the Mayor: your vote counts twice.' : ''}</p>}
      </Panel>
      {me && !me.alive && !me.waiting && <GhostPanel view={view} secret={secret} />}
      {isHost && (
        <button type="button" onClick={() => act({ t: 'closeVote' })} className="w-full h-12 rounded-2xl bg-white/10 text-white font-bold">
          Close the vote now
        </button>
      )}
    </div>
  );
};

// ================================================================ verdict
export const VerdictScreen: React.FC<ScreenProps> = ({ view, secret, meId, isHost, isScreen, act }) => {
  const v = view.verdict!;
  const out = view.players.find((p) => p.id === v.out);
  const rev = view.players.find((p) => p.id === v.revenge);
  const big = isScreen;
  const revenge = view.phase === 'revenge';
  const [target, setTarget] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <Panel className={`text-center ${out?.role === 'mafia' ? 'border-rose-500/50 bg-rose-950/30' : ''}`}>
        {!out ? (
          <>
            <div className="text-5xl">🤷</div>
            <div className={`${big ? 'text-4xl' : 'text-2xl'} mt-1 font-black text-white`}>The town couldn't agree.</div>
            <p className="mt-1 text-zinc-400">Nobody is voted out today.</p>
          </>
        ) : v.pardoned ? (
          <>
            <div className="text-5xl">🕊️</div>
            <div className={`${big ? 'text-4xl' : 'text-2xl'} mt-1 font-black text-white`}>{out.name} gets a second chance!</div>
            <p className="mt-2 text-zinc-300">But now everyone knows: {out.role && <RoleChip role={out.role} size="md" />}</p>
          </>
        ) : (
          <>
            <Skull className="w-10 h-10 mx-auto text-zinc-300" />
            <div className={`${big ? 'text-4xl' : 'text-2xl'} mt-1 font-black text-white`}>{out.id === meId ? 'The town voted you out.' : `The town voted out ${out.name}.`}</div>
            {out.role ? (
              <p className="mt-2 text-zinc-300">
                They were <RoleChip role={out.role} size="md" />
              </p>
            ) : (
              <p className="mt-2 text-zinc-400">Their role stays a secret… for now.</p>
            )}
          </>
        )}
        {v.tally.length > 0 && (
          <div className="mt-4 flex flex-wrap justify-center gap-1.5 text-xs">
            {v.tally.map((t) => (
              <span key={t.id} className="rounded-full bg-zinc-800 px-2.5 py-1 text-zinc-300">
                {nameOf(view, t.id)}: <b className="text-white">{t.n}</b>
              </span>
            ))}
            {v.skip > 0 && <span className="rounded-full bg-zinc-800 px-2.5 py-1 text-zinc-300">Skip: {v.skip}</span>}
          </div>
        )}
      </Panel>
      {revenge && out && (
        <Panel className="border-orange-400/40 bg-orange-950/20">
          <div className="flex items-center gap-2 font-black text-orange-200">
            <Flame className="w-5 h-5" /> Revenge!
          </div>
          {out.id === meId ? (
            <>
              <p className="mt-1 text-sm text-zinc-300">Choose who goes down with you.</p>
              <div className="mt-3">
                <PlayerGrid players={aliveOf(view)} meId={meId} selected={target} onPick={setTarget} />
              </div>
              <button
                type="button"
                disabled={!target}
                onClick={() => target && act({ t: 'revenge', by: meId, id: target })}
                className="mt-3 w-full h-12 rounded-2xl bg-orange-500 text-zinc-950 font-black disabled:opacity-40"
              >
                Take {target ? nameOf(view, target) : '…'} with me
              </button>
            </>
          ) : (
            <p className="mt-1 text-sm text-zinc-300">{out.name} is choosing who to take down with them…</p>
          )}
        </Panel>
      )}
      {rev && (
        <Panel className="text-center border-orange-400/40">
          <Flame className="w-8 h-8 mx-auto text-orange-300" />
          <div className="mt-1 text-xl font-black text-white">
            {out?.name} took {rev.id === meId ? 'you' : rev.name} down with them!
          </div>
          {rev.role && (
            <p className="mt-1 text-zinc-300">
              They were <RoleChip role={rev.role} size="md" />
            </p>
          )}
        </Panel>
      )}
      {me(view, meId) && !me(view, meId)!.alive && !me(view, meId)!.waiting && <GhostPanel view={view} secret={secret} />}
      {isHost && (
        <button type="button" onClick={() => act({ t: 'next' })} className="w-full h-14 rounded-2xl bg-indigo-500 text-white font-black text-lg flex items-center justify-center gap-2">
          {view.winner ? (
            <>
              <Crown className="w-5 h-5" /> See who won
            </>
          ) : revenge ? (
            'Skip the revenge'
          ) : (
            <>
              <Moon className="w-5 h-5" /> Night falls
            </>
          )}
        </button>
      )}
    </div>
  );
};

function me(view: PublicState, id: string) {
  return view.players.find((p) => p.id === id);
}

// ================================================================ game over
export const OverScreen: React.FC<ScreenProps & { onEnd: () => void; onLeave: () => void }> = ({ view, meId, isHost, act, onEnd, onLeave }) => {
  const w = view.winner;
  const people = playingOf(view).filter((p) => p.role);
  const mine = people.find((p) => p.id === meId);
  const iWon = Boolean(w && mine?.role && ROLE_INFO[mine.role].side === w);
  const tone = w === 'mafia' ? 'from-rose-950 border-rose-500/50' : w === 'jester' ? 'from-fuchsia-950 border-fuchsia-400/50' : w === 'town' ? 'from-sky-950 border-sky-400/50' : 'from-zinc-900 border-white/10';
  return (
    <div className="space-y-4">
      <div className={`rounded-3xl border bg-gradient-to-b to-zinc-950 p-6 text-center ${tone}`}>
        <div className="text-6xl">{w === 'mafia' ? '🕶️' : w === 'jester' ? '🃏' : w === 'town' ? '🏆' : '🌙'}</div>
        <h2 className="mt-2 text-3xl font-black text-white">{w ? `${SIDE_NAME[w]} win${w === 'jester' ? 's' : ''}!` : 'Game over'}</h2>
        {w === 'jester' && <p className="mt-1 text-fuchsia-200">They tricked you into voting them out.</p>}
        {w && mine?.role && <p className={`mt-2 font-bold ${iWon ? 'text-emerald-300' : 'text-zinc-400'}`}>{iWon ? 'You won!' : 'Better luck next time.'}</p>}
      </div>
      <Panel>
        <div className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">Who was who</div>
        <ul className="space-y-2">
          {people.map((p) => (
            <li key={p.id} className="flex items-center gap-3">
              <Avatar name={p.name} avatar={p.avatar} size={32} dim={!p.alive} />
              <span className="flex-1 min-w-0 truncate font-bold text-white">
                {p.name}
                <span className="block text-xs font-semibold text-zinc-500">
                  {p.alive ? 'Survived' : p.out?.how === 'night' ? `Taken on night ${p.out.day}` : p.out?.how === 'vote' ? `Voted out on day ${p.out.day}` : p.out?.how === 'revenge' ? `Taken by revenge on day ${p.out.day}` : 'Left'}
                </span>
              </span>
              {p.role && <RoleChip role={p.role} />}
            </li>
          ))}
        </ul>
      </Panel>
      {isHost ? (
        <div className="grid gap-2">
          <button type="button" onClick={() => act({ t: 'rematch' })} className="h-14 rounded-2xl bg-gradient-to-r from-rose-500 to-violet-500 text-white font-black text-lg flex items-center justify-center gap-2">
            <Repeat className="w-5 h-5" /> Play again
          </button>
          <button type="button" onClick={onEnd} className="h-12 rounded-2xl text-zinc-400 font-bold">
            End the game for everyone
          </button>
        </div>
      ) : (
        <button type="button" onClick={onLeave} className="w-full h-12 rounded-2xl bg-white/10 text-white font-bold">
          Leave the game
        </button>
      )}
    </div>
  );
};

