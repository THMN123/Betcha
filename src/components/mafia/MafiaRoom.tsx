import React, { useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { X, MoreHorizontal, Wifi, WifiOff, Loader2, Flag, LogOut, Users, PencilLine, Moon, Sun } from 'lucide-react';
import { useParty } from '../../party/PartyContext';
import type { Me } from '../../party/usePartyRoom';
import { useMafiaRoom } from '../../mafia/useMafiaRoom';
import { VOTE_SETTLE_MS, isNight, isOnline, type Action, type Feedback, type PublicState, type Settings } from '../../mafia/engine';
import { MAFIA_NAME } from '../../mafia/name';
import { MAFIA_EFFECTS, music, useMusic, type EffectId, type MusicLevel, type TrackId } from '../../lib/music';
import MusicButton from '../ui/MusicButton';
import Sheet from '../ui/Sheet';
import { useBackHandler } from '../../native/backButton';
import { haptics, keepScreenAwake } from '../../native/bridge';
import { InviteCard } from '../party/Lobby';
import { useNow } from '../party/ui';
import { FullScreenButton, RenameSheet, useFitScale } from '../party/shared';
import { DawnScreen, DayScreen, LobbyFooter, LobbyScreen, NightScreen, OverScreen, RolesScreen, VerdictScreen, VoteScreen, nameOf } from './MafiaScreens';

/** Phones play each sound this long after it happened on the host, so every phone has it in time. */
const FX_LEAD_MS = 300;

interface Flash {
  key: number;
  ms: number;
  text: string;
  tone: 'night' | 'dawn' | 'red' | 'gold' | 'violet';
}

/** Turns the game's events into sounds, buzzes and big pop-ups, in step on every phone. */
function useEvents(view: PublicState | null, meId: string, sound: boolean, toLocal: ((h: number) => number) | null) {
  const lastN = useRef<number | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);

  useEffect(() => {
    if (!view) return;
    const events = view.events ?? [];
    const newest = events[events.length - 1]?.n ?? 0;
    if (lastN.current === null || newest < lastN.current) {
      lastN.current = newest;
      return;
    }
    const fresh = events.filter((e) => e.n > (lastN.current ?? 0));
    lastN.current = newest;
    let gap = 0;
    for (const e of fresh) {
      const base = toLocal && e.at !== undefined ? toLocal(e.at) + FX_LEAD_MS : Date.now();
      gap += play(e, base + gap);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.v, view?.createdAt]);

  function show(f: Omit<Flash, 'key' | 'ms'>, ms: number, delay: number) {
    window.setTimeout(() => {
      const key = Date.now() + Math.random();
      setFlash({ ...f, key, ms });
      window.setTimeout(() => setFlash((cur) => (cur?.key === key ? null : cur)), ms);
    }, delay);
  }

  /** Plays one event at this device's clock time `when`; returns how long (ms) before the next may start. */
  function play(e: Feedback, when: number): number {
    const delay = Math.max(0, Math.round(when - Date.now()));
    const sfx = (id: EffectId) => sound && music.effect(id, when);
    const who = view ? nameOf(view, e.by) : '';
    switch (e.kind) {
      case 'roles':
        sfx('mafia-roles');
        show({ text: 'Roles are dealt', tone: 'violet' }, 1600, delay);
        return 1200;
      case 'night':
        sfx('mafia-night');
        show({ text: 'Night falls…', tone: 'night' }, 1800, delay);
        return 1500;
      case 'dawn':
        sfx('mafia-dawn');
        show({ text: 'The sun rises', tone: 'dawn' }, 1600, delay);
        return 2200;
      case 'kill':
        sfx('mafia-kill');
        window.setTimeout(() => haptics.notify(e.by === meId ? 'error' : 'warning'), delay);
        show({ text: e.by === meId ? 'You were taken 👻' : `${who} was taken`, tone: 'red' }, 2000, delay);
        return 2600;
      case 'saved':
        sfx('mafia-saved');
        show({ text: 'Saved by the Doctor!', tone: 'gold' }, 1800, delay);
        return 2400;
      case 'quiet':
        sfx('mafia-quiet');
        return 1500;
      case 'twist':
        sfx('mafia-twist');
        return 1200;
      case 'vote':
        sfx('mafia-vote');
        show({ text: 'Time to vote', tone: 'gold' }, 1300, delay);
        return 900;
      case 'out':
        sfx('mafia-out');
        window.setTimeout(() => haptics.notify(e.by === meId ? 'error' : 'warning'), delay);
        show({ text: e.role === 'mafia' ? `${who} was Mafia!` : `${who} is out`, tone: e.role === 'mafia' ? 'gold' : 'red' }, 2000, delay);
        return 2400;
      case 'spared':
        sfx('mafia-spared');
        show({ text: `${who} gets a second chance`, tone: 'gold' }, 1800, delay);
        return 2000;
      case 'nobody':
        sfx('mafia-nobody');
        return 1200;
      case 'revenge':
        sfx('mafia-revenge');
        show({ text: `Revenge! ${who} is taken too`, tone: 'red' }, 1800, delay);
        return 1800;
      case 'win': {
        sfx(e.side === 'jester' ? 'mafia-jester' : e.side === 'mafia' ? 'mafia-mafiawin' : 'mafia-townwin');
        const colors = e.side === 'mafia' ? ['#f43f5e', '#18181b', '#a1a1aa'] : e.side === 'jester' ? ['#e879f9', '#fbbf24', '#34d399'] : ['#38bdf8', '#fbbf24', '#34d399'];
        window.setTimeout(() => {
          haptics.notify('success');
          confetti({ particleCount: 140, spread: 80, origin: { y: 0.3 }, colors });
        }, delay);
        return 0;
      }
    }
    return 0;
  }

  return flash;
}

const FlashLayer: React.FC<{ flash: Flash | null }> = ({ flash }) => {
  if (!flash) return null;
  const tone = {
    night: 'bg-indigo-950/95 text-indigo-100 border-indigo-300/40',
    dawn: 'bg-amber-300 text-zinc-950 border-amber-200',
    red: 'bg-rose-600 text-white border-rose-300/50',
    gold: 'bg-amber-400 text-zinc-950 border-amber-200',
    violet: 'bg-violet-500 text-white border-violet-200/50',
  }[flash.tone];
  return (
    <div key={flash.key} className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+5.5rem)] z-[70] flex justify-center px-6">
      <div style={{ animationDuration: `${flash.ms}ms` }} className={`flash-pop rounded-full border px-6 py-3 text-xl font-black shadow-2xl text-center ${tone}`}>{flash.text}</div>
    </div>
  );
};

/** Menu: change your name, invite people, and (host) move the game on or end it. */
const RoomMenu: React.FC<{
  open: boolean;
  onClose: () => void;
  view: PublicState;
  isHost: boolean;
  act: (a: Action) => void;
  onRename: () => void;
  onLeave: () => void;
  onEnd: () => void;
}> = ({ open, onClose, view, isHost, act, onRename, onLeave, onEnd }) => {
  const [invite, setInvite] = useState(false);
  const p = view.phase;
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
      <Sheet open={open} onClose={onClose} eyebrow={isHost ? 'Host' : undefined} title={isHost ? 'Game controls' : 'Menu'} size="sm">
        <div className="grid gap-2">
          {item('Change my name', PencilLine, onRename, 'Everyone sees the new name straight away')}
          {item('Invite more people', Users, () => setInvite(true), p === 'lobby' ? 'Show the code and QR' : 'Late arrivals join the next game')}
          {isHost && p === 'night' && item('Wake the town now', Sun, () => act({ t: 'wake' }), "Don't wait for anyone still choosing")}
          {isHost && p === 'day' && item('Vote now', Moon, () => act({ t: 'toVote' }), 'End the talking early')}
          {isHost && p !== 'lobby' && p !== 'over' && item('Finish now', Flag, () => act({ t: 'end' }), 'Show everyone who was who')}
          {isHost ? item('End the game for everyone', LogOut, onEnd, undefined, true) : item('Leave the game', LogOut, onLeave, undefined, true)}
        </div>
      </Sheet>
      <Sheet open={invite} onClose={() => setInvite(false)} title="Invite more people" size="sm">
        <InviteCard code={view.code} game="mafia" />
      </Sheet>
    </>
  );
};

const RoomInner: React.FC<{ me: Me; code: string; isHost: boolean; screen?: boolean; settings?: Settings }> = ({ me, code, isHost, screen, settings }) => {
  const { leave } = useParty();
  const { view, secret, status, act, clockOffset, syncOffset, endForEveryone } = useMafiaRoom({ code, me, isHost, settings, screen });
  const now = useNow(250);
  const hostNow = now - (isHost ? 0 : clockOffset);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const isScreen = Boolean(screen);

  // Sounds and music come from the TV when there is one, otherwise from every phone in step.
  const tvConnected = !!view?.players.some((p) => p.screen && isOnline(p, hostNow));
  const soundDevice = isScreen || !tvConnected;
  const lead = isHost ? 0 : Math.round((syncOffset ?? clockOffset) / 10) * 10;
  const toLocal = useMemo(() => (tvConnected ? null : (h: number) => h + lead), [tvConnected, lead]);
  const flash = useEvents(view, me.id, soundDevice, toLocal);
  useEffect(() => {
    music.setEffectsOn(soundDevice, MAFIA_EFFECTS);
    return () => music.setEffectsOn(false);
  }, [soundDevice]);

  // The last five seconds of the day's talk, and of an all-in vote: tick-tock.
  const dayEnds = view?.phase === 'day' ? view.day?.endsAt ?? null : null;
  const voteEnds = view?.phase === 'vote' && view.day?.allInAt != null ? view.day.allInAt + VOTE_SETTLE_MS : null;
  useEffect(() => {
    const end = dayEnds ?? voteEnds;
    if (!soundDevice || end === null) return;
    const local = end + lead;
    const cancels = [5, 4, 3, 2, 1].map((k) => music.effect(k % 2 ? 'tick' : 'tock', local - k * 1000, 80));
    return () => cancels.forEach((c) => c());
  }, [soundDevice, dayEnds, voteEnds, lead]);

  useEffect(() => {
    keepScreenAwake(true);
    return () => keepScreenAwake(false);
  }, []);

  const endGame = () => {
    if (!window.confirm('End the game for everyone?')) return;
    endForEveryone();
    leave();
  };
  const exit = () => {
    if (isHost) return endGame();
    if (view && view.phase !== 'over' && view.phase !== 'lobby' && status !== 'closed' && !window.confirm('Leave the game? You will be out.')) return;
    if (!isScreen) act({ t: 'leave', id: me.id });
    leave();
  };
  useBackHandler(true, exit);

  // Music: the noir theme by day (quiet while people talk and vote), the hushed night loop at night.
  const musicSt = useMusic();
  const musicAnchor = view ? view.musicAt + (isHost ? 0 : syncOffset ?? clockOffset) : null;
  const [musicChoice, setMusicChoice] = useState<boolean | null>(null);
  useEffect(() => setMusicChoice(null), [tvConnected]);
  const musicOn = (musicChoice ?? soundDevice) && musicSt.enabled;
  const phase = status === 'closed' || !view ? null : view.phase;
  const track: TrackId | null = !phase ? null : isNight(phase) ? 'mafianight' : 'mafia';
  const level: MusicLevel = phase === 'day' || phase === 'vote' ? 'quiet' : phase === 'night' || phase === 'roles' ? 'play' : 'full';
  useEffect(() => {
    music.preload('mafia');
    music.preload('mafianight');
    return () => music.stop();
  }, []);
  useEffect(() => {
    if (musicOn && track && musicAnchor !== null) music.play(track, { anchor: musicAnchor });
    else music.stop();
  }, [musicOn, track, musicAnchor]);
  useEffect(() => music.setLevel(level), [level]);
  const toggleMusic = () => {
    const next = !musicOn;
    setMusicChoice(next);
    if (next && !musicSt.enabled) music.setEnabled(true);
  };

  const tv = useFitScale(isScreen);
  const props = view ? { view, secret, meId: me.id, isHost, isScreen, act, hostNow } : null;

  let body: React.ReactNode;
  let footer: React.ReactNode = null;
  if (!view || !props) {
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
            <Loader2 className="w-8 h-8 text-violet-400 animate-spin" />
            <p className="text-sm text-zinc-400">{isHost ? 'Setting up the town…' : `Joining game ${code}…`}</p>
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
  } else {
    switch (view.phase) {
      case 'lobby':
        body = <LobbyScreen {...props} onRename={() => setRenaming(true)} />;
        if (isHost) footer = <LobbyFooter view={view} act={act} />;
        break;
      case 'roles':
        body = <RolesScreen {...props} />;
        break;
      case 'night':
        body = <NightScreen {...props} />;
        break;
      case 'dawn':
        body = <DawnScreen {...props} />;
        break;
      case 'day':
        body = <DayScreen {...props} />;
        break;
      case 'vote':
        body = <VoteScreen {...props} />;
        break;
      case 'verdict':
      case 'revenge':
        body = <VerdictScreen {...props} />;
        break;
      case 'over':
        body = <OverScreen {...props} onEnd={endGame} onLeave={() => leave()} />;
        break;
    }
  }

  const night = view?.phase === 'night' || view?.phase === 'roles';

  return (
    <div className={`fixed inset-0 z-[55] text-zinc-100 flex flex-col party-room transition-colors duration-1000 ${night ? 'bg-[#07071a]' : 'bg-zinc-950'}`}>
      <div className={`pointer-events-none absolute -top-40 -left-24 w-[28rem] h-[28rem] rounded-full blur-3xl transition-colors duration-1000 ${night ? 'bg-indigo-500/15' : 'bg-rose-500/10'}`} />
      <div className={`pointer-events-none absolute -bottom-40 -right-24 w-[28rem] h-[28rem] rounded-full blur-3xl transition-colors duration-1000 ${night ? 'bg-violet-600/10' : 'bg-amber-500/10'}`} />

      <header className="relative shrink-0 pt-[env(safe-area-inset-top)]">
        <div className={`mx-auto h-14 flex items-center gap-3 ${isScreen ? 'max-w-none px-6' : 'max-w-3xl px-4'}`}>
          <button type="button" onClick={exit} aria-label="Leave the game" className="w-10 h-10 -ml-2 rounded-full hover:bg-white/10 flex items-center justify-center">
            <X className="w-6 h-6" />
          </button>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-500 truncate">{MAFIA_NAME}</div>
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
            <button type="button" onClick={() => setMenu(true)} aria-label={isHost ? 'Game controls' : 'Menu'} className="w-10 h-10 -mr-2 rounded-full hover:bg-white/10 flex items-center justify-center">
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
          <div style={{ height: tv.h ? tv.h * tv.scale : undefined }}>
            <div ref={tv.setInner} className="mx-auto px-4 pb-6 max-w-4xl space-y-4" style={{ transform: `scale(${tv.scale})`, transformOrigin: 'top center', transition: 'transform 300ms ease' }}>
              {body}
            </div>
          </div>
        ) : (
          <div className="mx-auto px-4 pb-6 max-w-3xl space-y-4">{body}</div>
        )}
      </main>

      {footer && (
        <footer className="relative shrink-0 border-t border-white/[0.06] bg-zinc-950/95 backdrop-blur">
          <div className="max-w-3xl mx-auto px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>
        </footer>
      )}

      <FlashLayer flash={flash} />
      {!isScreen && view && (
        <RoomMenu open={menu} onClose={() => setMenu(false)} view={view} isHost={isHost} act={act} onRename={() => setRenaming(true)} onLeave={exit} onEnd={endGame} />
      )}
      {!isScreen && <RenameSheet open={renaming} onClose={() => setRenaming(false)} />}
    </div>
  );
};

/** The Mafia game room, full screen. Rendered while this phone is in a Mafia game. */
const MafiaRoom: React.FC = () => {
  const { session, me } = useParty();
  const [screenId] = useState(() => `screen-${crypto.randomUUID()}`);
  if (!session) return null;
  const who: Me | null = session.screen ? { id: screenId, name: me ? `${me.name}'s screen` : 'TV screen' } : me;
  if (!who) return null;
  return <RoomInner key={`${session.code}-${session.isHost}`} me={who} code={session.code} isHost={session.isHost} screen={session.screen} settings={session.mafiaSettings} />;
};

export default MafiaRoom;
