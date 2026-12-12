import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PublicLightningEntry } from '../../party/engine';
import confetti from 'canvas-confetti';
import { X, MoreHorizontal, Wifi, WifiOff, Loader2, RotateCcw, Shuffle, SkipForward, Undo2, Flag, Trophy, Zap, LogOut, Users, Repeat, Maximize, Minimize, PencilLine } from 'lucide-react';
import { useParty } from '../../party/PartyContext';
import { usePartyRoom, type Me } from '../../party/usePartyRoom';
import type { PartyState } from '../../party/engine';
import { LIGHTNING_SECONDS, isOnline, type Action, type Feedback, type PublicState, type TeamIdx } from '../../party/engine';
import { music, useMusic, type EffectId, type MusicLevel, type TrackId } from '../../lib/music';
import MusicButton from '../ui/MusicButton';
import { useBackHandler } from '../../native/backButton';
import { haptics, keepScreenAwake } from '../../native/bridge';
import Sheet from '../ui/Sheet';
import Lobby, { InviteCard, LobbyActions } from './Lobby';
import { NameField } from './PartyHub';
import { RoundActions, RoundBoard, Strikes } from './Board';
import LightningRound, { LightningBoard } from './LightningRound';
import AcceptSheet, { ChallengePrompt, type Candidate } from './AcceptSheet';
import { GAME_NAME, Scoreboard, TEAM, nameOf, useNow } from './ui';

/** Big transient overlays: a strike mark, "buzzed in", "already on the board". */
interface Flash {
  key: number;
  kind: 'strike' | 'buzz' | 'dup' | 'reveal' | 'steal';
  text: string;
  team?: TeamIdx | null;
}

/** How this device times the show's sounds. */
interface FxTiming {
  /** This device plays them (the TV, or every phone when there's no TV). */
  sound: boolean;
  /** Phones playing together: host clock time -> this device's clock. null: play on arrival. */
  toLocal: ((hostMs: number) => number) | null;
}
/** Phones play each sound this long after it happened on the host, so every phone has it in time. */
const FX_LEAD_MS = 300;

/** A card turning over: which answer, and how long to wait so it lands with its ding. */
export interface Flip {
  idx: number;
  delay: number;
  key: number;
}

function useEvents(view: PublicState | null, meId: string, timing: FxTiming) {
  const lastN = useRef<number | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [flip, setFlip] = useState<Flip | null>(null);
  const [rejectN, setRejectN] = useState(0);

  useEffect(() => {
    if (!view) return;
    const events = view.events ?? [];
    const newest = events[events.length - 1]?.n ?? 0;
    if (lastN.current === null || newest < lastN.current) {
      lastN.current = newest; // first state (or a new game): don't replay old events
      return;
    }
    const fresh = events.filter((e) => e.n > (lastN.current ?? 0));
    lastN.current = newest;
    // Sounds that happen together follow one another (a ding, then the fanfare) instead of piling up.
    const kinds = new Set(fresh.map((e) => e.kind));
    let gap = 0;
    for (const e of fresh) {
      const base = timing.toLocal && e.at !== undefined ? timing.toLocal(e.at) + FX_LEAD_MS : Date.now();
      gap += play(e, base + gap, kinds);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.v, view?.createdAt]);

  function show(f: Omit<Flash, 'key'>, ms = 1400) {
    const key = Date.now() + Math.random();
    setFlash({ ...f, key });
    setTimeout(() => setFlash((cur) => (cur?.key === key ? null : cur)), ms);
  }

  /** Plays one event at this device's clock time `when`; returns how long (ms) before the next sound may start. */
  function play(e: Feedback, when: number, kinds: Set<Feedback['kind']>): number {
    const who = view ? nameOf(view, e.by) : '';
    const delay = Math.max(0, Math.round(when - Date.now()));
    const sfx = (id: EffectId) => {
      if (timing.sound) music.effect(id, when);
    };
    // The pop-ups and buzz in the hand land with the sound.
    const later = (fn: () => void) => (delay ? window.setTimeout(fn, delay) : fn());
    const turn = () => e.idx !== undefined && setFlip({ idx: e.idx, delay, key: e.n });
    switch (e.kind) {
      case 'reveal': {
        const top = e.idx === 0;
        sfx(top ? 'top' : 'reveal');
        turn();
        later(() => {
          haptics.notify('success');
          const ruled = e.ok ? `"${e.text}" counts! ` : '';
          show({ kind: 'reveal', text: top ? `${ruled}#1 answer! +${e.points}` : `${ruled}+${e.points}`, team: e.team }, e.ok ? 1800 : 1100);
        });
        return top ? 900 : 550;
      }
      case 'steal':
        sfx('steal');
        turn();
        later(() => {
          haptics.notify('success');
          show({ kind: 'steal', text: 'Stolen!', team: e.team }, 1600);
        });
        return 1500;
      case 'strike':
        sfx('strike');
        later(() => {
          haptics.notify('error');
          show({ kind: 'strike', text: e.text ? `"${e.text}"` : '' }, 1300);
        });
        return 850;
      case 'dup':
        sfx('dup');
        later(() => {
          haptics.notify('warning');
          show({ kind: 'dup', text: `"${e.text}" is already on the board` }, 1600);
        });
        return 400;
      case 'buzz':
        sfx('buzz');
        later(() => {
          haptics.tap('medium');
          show({ kind: 'buzz', text: `${who} buzzed in!`, team: e.team }, 1200);
        });
        return 400;
      case 'control':
        sfx('control');
        return 600;
      case 'roundWin':
        // A steal or the end of the game has its own crowd.
        if (!kinds.has('steal') && !kinds.has('win')) sfx('bank');
        return 0;
      case 'teams':
        sfx('teams');
        return 0;
      case 'lreveal':
        sfx((e.points ?? 0) > 0 ? 'lyes' : 'lzero');
        if (e.ok) later(() => show({ kind: 'reveal', text: `"${e.text}" counts! +${e.points}` }, 1800));
        return 500;
      case 'lreject':
        if (e.by === meId) setRejectN((n) => n + 1);
        return 0;
      case 'win':
        sfx('win');
        later(() => {
          haptics.notify('success');
          confetti({ particleCount: 140, spread: 80, origin: { y: 0.3 }, colors: ['#fbbf24', '#38bdf8', '#34d399', '#f472b6'] });
        });
        return 0;
    }
    return 0;
  }

  return { flash, flip, rejectN };
}

const FlashLayer: React.FC<{ flash: Flash | null }> = ({ flash }) => {
  if (!flash) return null;
  if (flash.kind === 'strike') {
    return (
      <div key={flash.key} className="pointer-events-none fixed inset-0 z-[70] flex flex-col items-center justify-center">
        <div className="strike-pop w-40 h-40 rounded-[2.5rem] border-[6px] border-rose-500 bg-rose-500/20 flex items-center justify-center shadow-[0_0_80px_rgba(244,63,94,0.6)]">
          <X className="w-28 h-28 text-rose-500" strokeWidth={5} />
        </div>
        {flash.text && <div className="mt-4 text-xl font-black text-white/90 strike-pop px-6 text-center">{flash.text}</div>}
      </div>
    );
  }
  const tone =
    flash.team === 0 || flash.team === 1 ? `${TEAM[flash.team].solid} text-zinc-950` : flash.kind === 'dup' ? 'bg-zinc-100 text-zinc-900' : 'bg-emerald-400 text-zinc-950';
  return (
    <div key={flash.key} className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+5.5rem)] z-[70] flex justify-center px-6">
      <div className={`flash-pop rounded-full px-5 py-2.5 font-black shadow-2xl text-center ${flash.kind === 'reveal' ? 'text-2xl' : 'text-base'} ${tone}`}>
        {flash.text}
      </div>
    </div>
  );
};

const GameOver: React.FC<{
  view: PublicState;
  isHost: boolean;
  act: (a: Action) => void;
  onEnd: () => void;
  onLeave: () => void;
  onRule?: (player: 0 | 1, slot: number) => void;
}> = ({ view, isHost, act, onEnd, onLeave, onRule }) => {
  const [a, b] = view.teams;
  const winner: TeamIdx | null = view.winner ?? (a.score === b.score ? null : a.score > b.score ? 0 : 1);
  const l = view.lightning;
  const lTotal = l ? [...l.entries[0], ...l.entries[1]].reduce((sum: number, e: PublicLightningEntry | null) => sum + (e?.points ?? 0), 0) : 0;
  const lDone = l && l.stage === 'done';
  return (
    <div className="space-y-5">
      <div className={`rounded-3xl border p-6 text-center ${winner !== null ? `${TEAM[winner].soft} ${TEAM[winner].border}` : 'bg-zinc-900 border-white/10'}`}>
        <Trophy className={`w-14 h-14 mx-auto ${winner !== null ? TEAM[winner].text : 'text-zinc-300'}`} />
        <h2 className="mt-2 text-3xl font-black text-white">{winner !== null ? `${view.teams[winner].name} win!` : "It's a draw!"}</h2>
        <p className="mt-1 text-zinc-300 tabular-nums">
          {a.name} {a.score} · {b.name} {b.score}
        </p>
      </div>
      {l && lDone && (
        <div className={`rounded-3xl border p-5 ${lTotal >= l.target ? 'bg-emerald-400/10 border-emerald-400/50' : 'bg-zinc-900/80 border-white/[0.07]'}`}>
          <div className="flex items-center gap-2 text-sm font-bold text-zinc-300">
            <Zap className="w-4 h-4 text-amber-300" /> Lightning round
          </div>
          <p className="mt-1 text-2xl font-black text-white">
            {lTotal >= l.target ? `${lTotal} points: they did it!` : `${lTotal} points: so close!`}
          </p>
          <div className="mt-4">
            <LightningBoard view={view} hideFirst={false} onRule={onRule} />
          </div>
        </div>
      )}
      {isHost ? (
        <div className="grid gap-2">
          <button type="button" onClick={() => act({ t: 'rematch', newTeams: false })} className="h-14 rounded-2xl bg-emerald-400 text-zinc-950 font-black text-lg flex items-center justify-center gap-2">
            <Repeat className="w-5 h-5" /> Play again, same teams
          </button>
          <button type="button" onClick={() => act({ t: 'rematch', newTeams: true })} className="h-12 rounded-2xl bg-white/10 text-white font-bold flex items-center justify-center gap-2">
            <Shuffle className="w-4 h-4" /> New teams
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

/** Host tools: fix things on the fly. */
const HostMenu: React.FC<{ open: boolean; onClose: () => void; view: PublicState; act: (a: Action) => void; onEnd: () => void; onRename: () => void }> = ({
  open,
  onClose,
  view,
  act,
  onEnd,
  onRename,
}) => {
  const [invite, setInvite] = useState(false);
  const p = view.phase;
  const item = (label: string, Icon: React.FC<{ className?: string }>, onClick: () => void, hint?: string, danger?: boolean) => (
    <button
      type="button"
      onClick={() => {
        onClick();
        onClose();
      }}
      className={`w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-left ${danger ? 'bg-rose-500/10 text-rose-300' : 'bg-zinc-800/70 text-white'}`}
    >
      <Icon className="w-5 h-5 shrink-0" />
      <span>
        <span className="block font-bold">{label}</span>
        {hint && <span className="block text-xs text-zinc-400">{hint}</span>}
      </span>
    </button>
  );
  return (
    <>
      <Sheet open={open} onClose={onClose} eyebrow="Host" title="Game controls" size="sm">
        <div className="grid gap-2">
          {item('Change my name', PencilLine, onRename, 'Everyone sees the new name straight away')}
          {item('Invite more people', Users, () => setInvite(true), 'Show the code and QR')}
          {p === 'faceoff' && item('Next two players', SkipForward, () => act({ t: 'skipPair' }), "If someone at the buzzer isn't here")}
          {['faceoff', 'decide', 'play', 'steal'].includes(p) && item('New question', RotateCcw, () => act({ t: 'newQuestion' }), 'Replay this round with another question')}
          {(p === 'play' || p === 'steal') && (view.round?.strikes ?? 0) > 0 && item('Take back a strike', Undo2, () => act({ t: 'undoStrike' }), 'When everyone agrees the answer should count')}
          {p !== 'lobby' && p !== 'teams' && p !== 'gameOver' && item('Finish now', Flag, () => act({ t: 'end' }), 'Go to the final scores')}
          {item('End the game for everyone', LogOut, onEnd, undefined, true)}
        </div>
      </Sheet>
      <Sheet open={invite} onClose={() => setInvite(false)} title="Invite more people" size="sm">
        <InviteCard code={view.code} />
      </Sheet>
    </>
  );
};

/** Change your name, any time (the lobby, mid-game, game over). Saved on this phone for next time. */
const RenameSheet: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { me, setPlayerName, profileName, signedIn } = useParty();
  const [draft, setDraft] = useState('');
  useEffect(() => {
    if (open) setDraft(me?.name ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const ok = draft.trim().length > 0 || signedIn;
  const save = () => {
    if (!ok) return;
    setPlayerName(draft);
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Change your name"
      size="sm"
      footer={
        <button type="button" disabled={!ok} onClick={save} className="w-full py-3.5 rounded-2xl bg-emerald-400 text-zinc-950 font-black text-base disabled:opacity-40">
          Save
        </button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <NameField
          value={draft}
          onChange={setDraft}
          placeholder={profileName || 'e.g. Aunt Lindi'}
          hint="Everyone in the game sees the new name straight away, and this phone keeps it for your next games."
          autoFocus
        />
      </form>
    </Sheet>
  );
};

/** Players' menu: change your name, invite people, leave. */
const PlayerMenu: React.FC<{ open: boolean; onClose: () => void; code: string; onRename: () => void; onLeave: () => void }> = ({
  open,
  onClose,
  code,
  onRename,
  onLeave,
}) => {
  const [invite, setInvite] = useState(false);
  const item = (label: string, Icon: React.FC<{ className?: string }>, onClick: () => void, hint?: string, danger?: boolean) => (
    <button
      type="button"
      onClick={() => {
        onClose();
        onClick();
      }}
      className={`w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-left ${danger ? 'bg-rose-500/10 text-rose-300' : 'bg-zinc-800/70 text-white'}`}
    >
      <Icon className="w-5 h-5 shrink-0" />
      <span>
        <span className="block font-bold">{label}</span>
        {hint && <span className="block text-xs text-zinc-400">{hint}</span>}
      </span>
    </button>
  );
  return (
    <>
      <Sheet open={open} onClose={onClose} title="Menu" size="sm">
        <div className="grid gap-2">
          {item('Change my name', PencilLine, onRename, 'Everyone sees the new name straight away')}
          {item('Invite more people', Users, () => setInvite(true), 'Show the code and QR')}
          {item('Leave the game', LogOut, onLeave, undefined, true)}
        </div>
      </Sheet>
      <Sheet open={invite} onClose={() => setInvite(false)} title="Invite more people" size="sm">
        <InviteCard code={code} />
      </Sheet>
    </>
  );
};

const RoomInner: React.FC<{ me: Me; code: string; isHost: boolean; screen?: boolean; settings?: Parameters<typeof usePartyRoom>[0]['settings'] }> = ({
  me,
  code,
  isHost,
  screen,
  settings,
}) => {
  const { leave } = useParty();
  const { view, status, act, clockOffset, syncOffset, endForEveryone, secret } = usePartyRoom({ code, me, isHost, settings, screen });
  const now = useNow(250);
  const hostNow = now - (isHost ? 0 : clockOffset);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const isScreen = Boolean(screen);
  // The show's sounds come from the same place as the music: the TV, or every phone (in step) without one.
  const tvConnected = !!view?.players.some((p) => p.screen && isOnline(p, hostNow));
  const soundDevice = isScreen || !tvConnected;
  // This device's clock minus the host's (rounded so tiny refinements don't reschedule anything).
  const lead = isHost ? 0 : Math.round((syncOffset ?? clockOffset) / 10) * 10;
  const toLocal = useMemo(() => (tvConnected ? null : (h: number) => h + lead), [tvConnected, lead]);
  const { flash, flip, rejectN } = useEvents(view, me.id, { sound: soundDevice, toLocal });
  useEffect(() => {
    music.setEffectsOn(soundDevice);
    return () => music.setEffectsOn(false);
  }, [soundDevice]);
  // Lightning round clock: tick-tock through the last five seconds, then a horn if time runs out.
  const lStage = view?.lightning?.stage;
  const lStarted = view?.lightning?.startedAt ?? null;
  useEffect(() => {
    if (!soundDevice || (lStage !== 'p1' && lStage !== 'p2') || lStarted === null) return;
    const end = lStarted + LIGHTNING_SECONDS[lStage === 'p2' ? 1 : 0] * 1000 + lead;
    const cancels = [5, 4, 3, 2, 1].map((k) => music.effect(k % 2 ? 'tick' : 'tock', end - k * 1000, 80));
    cancels.push(music.effect('timeup', end, 80));
    return () => cancels.forEach((c) => c());
  }, [soundDevice, lStage, lStarted, lead]);
  const tv = useFitScale(isScreen);
  const myTeam = useMemo(() => view?.players.find((p) => p.id === me.id)?.team ?? null, [view, me.id]);

  useEffect(() => {
    keepScreenAwake(true);
    return () => keepScreenAwake(false);
  }, []);

  const endGame = () => {
    if (!window.confirm('End the game for everyone?')) return;
    endForEveryone();
    leave();
  };
  // The host's phone runs the game, so the host leaving ends it. (Switching apps only pauses it.)
  const exit = () => {
    if (isHost) return endGame();
    if (view && view.phase !== 'gameOver' && status !== 'closed' && !window.confirm('Leave the game?')) return;
    if (!isScreen) act({ t: 'leave', id: me.id });
    leave();
  };
  useBackHandler(true, exit);

  // Music: the theme loud between rounds and quiet under the board, and a slow, dark loop for the
  // Lightning round. Without a TV every phone plays it, all in step (each works out the same spot in
  // the song from the host's clock). Like the real show, once a TV is connected only the TV plays.
  // Anyone can switch it on or off for their own device.
  const musicSt = useMusic();
  const musicDevice = soundDevice;
  // When this stretch of music started, on this device's clock (host time + this clock's lead).
  const musicAnchor = view ? (view.musicAt ?? view.createdAt) + (isHost ? 0 : syncOffset ?? clockOffset) : null;
  const [musicChoice, setMusicChoice] = useState<boolean | null>(null);
  // A TV arriving or leaving decides afresh where the music plays (an earlier tap doesn't stick).
  useEffect(() => setMusicChoice(null), [tvConnected]);
  const musicOn = (musicChoice ?? musicDevice) && musicSt.enabled;
  const phase = status === 'closed' || !view ? null : view.phase;
  const track: TrackId | null = !phase ? null : phase === 'lightning' ? 'lightning' : 'showdown';
  const level: MusicLevel =
    phase === 'lightning'
      ? lStage === 'p1' || lStage === 'p2'
        ? 'play'
        : 'full'
      : phase === 'faceoff' || phase === 'decide' || phase === 'play' || phase === 'steal'
        ? 'quiet'
        : 'full';
  useEffect(() => {
    music.preload('showdown');
    music.preload('lightning');
    return () => music.stop();
  }, []);
  useEffect(() => {
    if (musicOn && track && musicAnchor !== null) music.play(track, { intro: track === 'showdown', anchor: musicAnchor });
    else music.stop();
  }, [musicOn, track, musicAnchor]);
  useEffect(() => music.setLevel(level), [level]);
  const toggleMusic = () => {
    const next = !musicOn;
    setMusicChoice(next);
    if (next && !musicSt.enabled) music.setEnabled(true);
  };

  // The host's call: an answer the game turned down counts after all.
  const [ruling, setRuling] = useState<null | { player?: 0 | 1; slot?: number }>(null);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const strikeN = view?.challenge ? ([...view.events].reverse().find((e) => e.kind === 'strike')?.n ?? 0) : null;
  const canRule = isHost && !isScreen;
  const challengePrompt =
    canRule && view?.challenge && strikeN !== dismissed ? (
      <ChallengePrompt guess={view.challenge.text} onOpen={() => setRuling({})} onDismiss={() => setDismissed(strikeN)} />
    ) : null;
  const ruleLightning = canRule ? (player: 0 | 1, slot: number) => setRuling({ player, slot }) : undefined;
  const sheet = ruling ? rulingSheet(secret(), ruling, view) : null;

  let body: React.ReactNode;
  let footer: React.ReactNode = null;
  if (!view) {
    body = (
      <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-20">
        {status === 'noHost' ? (
          <>
            <WifiOff className="w-10 h-10 text-zinc-500" />
            <p className="text-lg font-black text-white">Can't find game {code}</p>
            <p className="text-sm text-zinc-400 max-w-xs">Check the code, and make sure the host has the game open on their phone.</p>
            <button type="button" onClick={leave} className="mt-2 h-11 px-6 rounded-full bg-white/10 text-white font-bold">
              Back
            </button>
          </>
        ) : (
          <>
            <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
            <p className="text-sm text-zinc-400">{isHost ? 'Setting up your game…' : `Joining game ${code}…`}</p>
          </>
        )}
      </div>
    );
  } else if (status === 'closed') {
    body = (
      <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-20">
        <Flag className="w-10 h-10 text-zinc-400" />
        <p className="text-lg font-black text-white">The host ended the game</p>
        <button type="button" onClick={leave} className="mt-2 h-11 px-6 rounded-full bg-white text-zinc-950 font-bold">
          Close
        </button>
      </div>
    );
  } else if (view.phase === 'lobby' || view.phase === 'teams') {
    body = <Lobby view={view} meId={me.id} isHost={isHost} isScreen={isScreen} now={hostNow} act={act} onRename={() => setRenaming(true)} />;
    if (isHost) footer = <LobbyActions view={view} act={act} />;
  } else if (view.phase === 'lightning') {
    body = (
      <LightningRound view={view} meId={me.id} myTeam={myTeam} isHost={isHost} isScreen={isScreen} act={act} hostNow={hostNow} rejectN={rejectN} onRule={ruleLightning} />
    );
  } else if (view.phase === 'gameOver') {
    body = <GameOver view={view} isHost={isHost} act={act} onEnd={endGame} onLeave={() => leave()} onRule={ruleLightning} />;
  } else if (view.round) {
    body = <RoundBoard view={view} flip={flip} big={isScreen} />;
    if (!isScreen)
      footer = (
        <>
          {challengePrompt}
          <RoundActions view={view} meId={me.id} myTeam={myTeam} isHost={isHost} isScreen={isScreen} act={act} />
        </>
      );
  }

  const showScores = view && view.phase !== 'lobby' && view.phase !== 'teams' && status !== 'closed';

  return (
    <div className="fixed inset-0 z-[55] bg-zinc-950 text-zinc-100 flex flex-col party-room">
      <div className="pointer-events-none absolute -top-40 -left-24 w-[28rem] h-[28rem] rounded-full bg-amber-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-24 w-[28rem] h-[28rem] rounded-full bg-sky-500/10 blur-3xl" />

      <header className="relative shrink-0 pt-[env(safe-area-inset-top)]">
        <div className={`mx-auto h-14 flex items-center gap-3 ${isScreen ? 'max-w-none px-6' : 'max-w-3xl px-4'}`}>
          <button type="button" onClick={exit} aria-label="Leave the game" className="w-10 h-10 -ml-2 rounded-full hover:bg-white/10 flex items-center justify-center">
            <X className="w-6 h-6" />
          </button>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-500 truncate">{GAME_NAME}</div>
            <div className="text-sm font-black text-white tracking-[0.2em] leading-tight">{code}</div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full ${
              status === 'live' ? 'bg-emerald-400/10 text-emerald-300' : 'bg-amber-400/10 text-amber-300'
            }`}
          >
            {status === 'live' ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {status === 'live' ? (isScreen ? 'Screen' : isHost ? 'Hosting' : 'Live') : status === 'noHost' ? 'Host away' : 'Connecting'}
          </span>
          <MusicButton on={musicOn} onToggle={toggleMusic} />
          {isScreen && <FullScreenButton />}
          {!isScreen && view && (
            <button
              type="button"
              onClick={() => setMenu(true)}
              aria-label={isHost ? 'Game controls' : 'Menu'}
              className="w-10 h-10 -mr-2 rounded-full hover:bg-white/10 flex items-center justify-center"
            >
              <MoreHorizontal className="w-6 h-6" />
            </button>
          )}
        </div>
        {status === 'noHost' && view && (
          <div className="mx-4 mb-2 rounded-xl bg-amber-400/10 border border-amber-400/30 px-3 py-2 text-xs font-semibold text-amber-200 text-center">
            Waiting for the host's phone… ask {nameOf(view, view.hostId)} to keep the game open.
          </div>
        )}
      </header>

      <main ref={tv.setMain} className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain">
        {isScreen ? (
          // TV: the board is scaled to fill the screen, whatever its size, without scrolling.
          <div style={{ height: tv.h ? tv.h * tv.scale : undefined }}>
            <div
              ref={tv.setInner}
              className="mx-auto px-4 pb-6 max-w-5xl space-y-4"
              style={{ transform: `scale(${tv.scale})`, transformOrigin: 'top center', transition: 'transform 300ms ease' }}
            >
              {showScores && view && <Scoreboard view={view} myTeam={null} />}
              {body}
            </div>
          </div>
        ) : (
          <div className="mx-auto px-4 pb-6 max-w-3xl space-y-4">
            {showScores && view && <Scoreboard view={view} myTeam={myTeam} />}
            {body}
          </div>
        )}
      </main>

      {footer && (
        <footer className="relative shrink-0 border-t border-white/[0.06] bg-zinc-950/95 backdrop-blur">
          <div className="max-w-3xl mx-auto px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>
        </footer>
      )}

      <FlashLayer flash={flash} />
      {isHost && view && <HostMenu open={menu} onClose={() => setMenu(false)} view={view} act={act} onEnd={endGame} onRename={() => setRenaming(true)} />}
      {!isHost && !isScreen && view && (
        <PlayerMenu open={menu} onClose={() => setMenu(false)} code={view.code} onRename={() => setRenaming(true)} onLeave={exit} />
      )}
      {!isScreen && <RenameSheet open={renaming} onClose={() => setRenaming(false)} />}
      {canRule && (
        <AcceptSheet
          open={Boolean(sheet)}
          onClose={() => setRuling(null)}
          guess={sheet?.guess ?? ''}
          who={sheet?.who}
          question={sheet?.question ?? ''}
          candidates={sheet?.candidates ?? []}
          onPick={(idx) => {
            if (!ruling) return;
            if (ruling.slot !== undefined && ruling.player !== undefined) act({ t: 'laccept', player: ruling.player, slot: ruling.slot, idx });
            else act({ t: 'accept', idx });
          }}
        />
      )}
    </div>
  );
};

/** What the host's call is about: the guess, the question and the answers it could be (host only). */
function rulingSheet(
  s: PartyState | null,
  ruling: { player?: 0 | 1; slot?: number },
  view: PublicState | null
): { guess: string; who?: string; question: string; candidates: Candidate[] } | null {
  if (!s || !view) return null;
  if (ruling.slot === undefined || ruling.player === undefined) {
    const c = s.challenge;
    if (!c) return null;
    const r = c.before.round;
    const candidates = r.answers.map((a, idx) => ({ idx, text: a.text, points: a.points })).filter((a) => !r.revealed[a.idx]);
    return { guess: c.text, who: nameOf(view, c.by), question: r.question, candidates };
  }
  const l = s.lightning;
  const q = l?.questions[ruling.slot];
  const e = l?.entries[ruling.player][ruling.slot];
  if (!l || !q || !e || e.hit !== null) return null;
  const taken = l.entries[1 - ruling.player][ruling.slot]?.hit;
  const candidates = q.answers.map((a, idx) => ({ idx, text: a.text, points: a.points })).filter((a) => a.idx !== taken);
  return { guess: e.text, who: nameOf(view, l.players[ruling.player]), question: q.q, candidates };
}

/** TV screen: how much to scale the board so it fills the screen (down a little if it's too tall). */
function useFitScale(on: boolean) {
  const [main, setMain] = useState<HTMLElement | null>(null);
  const [inner, setInner] = useState<HTMLElement | null>(null);
  const [fit, setFit] = useState({ scale: 1, h: 0 });
  useLayoutEffect(() => {
    if (!on || !main || !inner) return;
    const measure = () => {
      // Layout sizes, which the transform doesn't change.
      const w = inner.offsetWidth;
      const h = inner.offsetHeight;
      if (!w || !h) return;
      const s = Math.max(0.7, Math.min(2.4, main.clientWidth / w, (main.clientHeight - 8) / h));
      const scale = Math.round(s * 50) / 50;
      setFit((f) => (f.scale === scale && f.h === h ? f : { scale, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [on, main, inner]);
  return { setMain, setInner, ...fit };
}

/** TV screen: hide the browser's bars so the board fills the TV. */
const FullScreenButton: React.FC = () => {
  const [full, setFull] = useState(() => Boolean(document.fullscreenElement));
  useEffect(() => {
    const onChange = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  if (!document.fullscreenEnabled) return null;
  const toggle = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else document.documentElement.requestFullscreen().catch(() => undefined);
  };
  return (
    <button
      type="button"
      onClick={toggle}
      className="h-9 px-3 rounded-full bg-white/10 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5"
    >
      {full ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
      {full ? 'Exit full screen' : 'Full screen'}
    </button>
  );
};

/** The game room, full screen. Rendered while this phone is in a game. */
const PartyRoom: React.FC = () => {
  const { session, me } = useParty();
  // A TV screen joins under its own id (so it never takes a player's place) and needs no name.
  const [screenId] = useState(() => `screen-${crypto.randomUUID()}`);
  if (!session) return null;
  const who: Me | null = session.screen ? { id: screenId, name: me ? `${me.name}'s screen` : 'TV screen' } : me;
  if (!who) return null;
  return <RoomInner key={`${session.code}-${session.isHost}`} me={who} code={session.code} isHost={session.isHost} screen={session.screen} settings={session.settings} />;
};

export { Strikes };
export default PartyRoom;
