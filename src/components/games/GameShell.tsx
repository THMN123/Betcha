import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LiveFeed } from '../../hooks/useLiveMatch';
import { Play, RotateCcw, Loader2, Trophy, LogOut, ShieldCheck, Sparkles, ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';
import type { RunHud, RunResult } from '../../hooks/useGameRun';
import type { InputEvent } from '../../../supabase/functions/_shared/games/index.ts';
import { RESUME_COUNTDOWN_MS } from '../../games/runCheckpoint';
import type { GameId } from '../../types';
import { GAMES_LIST } from '../../data/initialData';
import GameCover, { GAME_ACCENT } from '../ui/GameCover';
import { useApp } from '../../context/AppContext';
import { haptics } from '../../native/bridge';
import { music } from '../../lib/music';

/** A cut-off match run to continue (rebuilt from its recorded inputs). */
export interface ResumeFrom {
  ticks: number;
  inputs: InputEvent[];
}

/** Props every Betcha game component takes. */
export interface GameProps {
  timeLimitSeconds: number;
  isPractice: boolean;
  /** Returns the seed to play with (a match's shared seed, or a random one for practice). null = can't start. */
  getSeed: () => Promise<number | null>;
  onFinish: (result: RunResult) => void;
  /** Live feed of the other players in the match (display only). */
  live?: LiveFeed | null;
  /** Opponent ids, in a stable order, for ghost colors. */
  opponentIds?: string[];
  /** Local timestamp (Date.now() scale) when the synchronized match start fires; null = manual start. */
  autoStartAt?: number | null;
  /** Run progress so far, after every step and input (match runs save a resumable checkpoint). */
  onProgress?: (ticks: number, inputs: InputEvent[], kind: 'tick' | 'input') => void;
  /** Continue this cut-off run instead of starting a new one. */
  resumeFrom?: ResumeFrom | null;
}

/** A short buzz on phones that support it (a physical "click" for game controls). */
export function haptic(ms = 8): void {
  haptics.tap(ms > 12 ? 'medium' : 'light');
}

// ---------------------------------------------------------------------------
// Personal best (this device), per game
// ---------------------------------------------------------------------------
const bestKey = (g: GameId) => `betcha_best_${g}`;
export function readBest(g: GameId): number {
  try {
    return Number(localStorage.getItem(bestKey(g)) ?? 0) || 0;
  } catch {
    return 0;
  }
}
function writeBest(g: GameId, v: number): void {
  try {
    localStorage.setItem(bestKey(g), String(v));
  } catch {
    /* storage unavailable */
  }
}

/** Counts up to `to` once it's set (for the results screen). */
function useCountUp(to: number, active: boolean): number {
  const [v, setV] = useState(active ? 0 : to);
  useEffect(() => {
    if (!active) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce || to <= 0) {
      setV(to);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 700);
      setV(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, active]);
  return v;
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
/** Score, time and a time bar. survivalMode: show time survived instead of a countdown. */
export const GameHud: React.FC<{
  hud: RunHud;
  gameId: GameId;
  label: string;
  timeLimitSeconds: number;
  extra?: React.ReactNode;
  survivalMode?: boolean;
  formatScore?: (n: number) => string;
}> = ({ hud, gameId, label, timeLimitSeconds, extra, survivalMode, formatScore }) => {
  const accent = GAME_ACCENT[gameId];
  const urgent = !survivalMode && hud.running && hud.secondsLeft <= 10;
  const left = Math.max(0, Math.min(1, hud.secondsLeft / Math.max(1, timeLimitSeconds)));
  // Survival games show your best on the right (their score already is the time survived).
  const best = survivalMode ? Math.max(readBest(gameId), hud.over ? hud.score : 0) : 0;
  return (
    <div className="w-full mb-3">
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <div className="text-[11px] roomy:text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">{label}</div>
          <div className="text-4xl roomy:text-5xl font-extrabold tabular-nums leading-none mt-1" style={{ color: accent.glow, textShadow: `0 0 24px ${accent.glow}55` }}>
            {formatScore ? formatScore(hud.score) : hud.score.toLocaleString()}
          </div>
        </div>
        {extra}
        <div className="text-right">
          <div className="text-[11px] roomy:text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">{survivalMode ? 'Best' : 'Time'}</div>
          <div className={`text-2xl roomy:text-3xl font-extrabold tabular-nums leading-none mt-1 ${urgent ? 'text-rose-400 animate-pulse' : 'text-white'}`}>
            {survivalMode ? (best > 0 ? (formatScore ? formatScore(best) : best.toLocaleString()) : '–') : `${hud.secondsLeft}s`}
          </div>
        </div>
      </div>
      {!survivalMode && (
        <div className="mt-3 h-1.5 roomy:h-2 rounded-full bg-white/[0.07] overflow-hidden" aria-hidden="true">
          <div
            className="h-full rounded-full transition-[width] duration-1000 ease-linear"
            style={{ width: `${left * 100}%`, background: urgent ? '#fb7185' : accent.glow, boxShadow: `0 0 12px ${urgent ? '#fb7185' : accent.glow}` }}
          />
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Overlays: start, countdown, resume, results
// ---------------------------------------------------------------------------
export const GameOverlays: React.FC<{
  hud: RunHud;
  gameId: GameId;
  howTo: string;
  /** Short control hints for touch screens and for keyboards; each device sees the ones it can use. */
  controls: { touch: string[]; keys: string[] };
  isPractice: boolean;
  timeLimitSeconds: number;
  getSeed: () => Promise<number | null>;
  start: (seed: number) => void;
  autoStartAt?: number | null;
  resumeFrom?: ResumeFrom | null;
  resume?: (seed: number, ticks: number, inputs: InputEvent[]) => void;
  formatScore?: (n: number) => string;
}> = ({ hud, gameId, howTo, controls, isPractice, getSeed, start, autoStartAt, resumeFrom, resume, formatScore }) => {
  const { exitArena } = useApp();
  const input = useInputMode();
  const chips = [...(input.touch ? controls.touch : []), ...(input.keys ? controls.keys : [])];
  const game = GAMES_LIST.find((g) => g.id === gameId)!;
  const accent = GAME_ACCENT[gameId];
  const fmt = formatScore ?? ((n: number) => n.toLocaleString());

  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(Date.now());
  const autoFired = useRef(false);
  // A cut-off run continues by itself after a short countdown.
  const [resumeAt, setResumeAt] = useState<number | null>(null);
  useEffect(() => {
    if (resumeFrom && resume && !hud.running && !hud.over && resumeAt === null && !autoFired.current) setResumeAt(Date.now() + RESUME_COUNTDOWN_MS);
  }, [resumeFrom, resume, hud.running, hud.over, resumeAt]);
  // Opening the arena after the synchronized start has passed must not drop you into a running
  // game: late arrivals get the title screen and start their run when they're ready.
  const lateStart = useRef<boolean | null>(null);
  if (autoStartAt && lateStart.current === null) lateStart.current = autoStartAt < Date.now() - 1000;
  const fireAt = resumeAt ?? (autoStartAt && !lateStart.current ? autoStartAt : null);
  const countingDown = !!fireAt && !hud.running && !hud.over && fireAt > now - 1000 && !autoFired.current;

  // Personal best: compare once when a run ends.
  const [best, setBest] = useState(() => readBest(gameId));
  const [newBest, setNewBest] = useState(false);
  const wasOver = useRef(false);
  useEffect(() => {
    if (hud.over && !wasOver.current) {
      const prev = readBest(gameId);
      if (hud.score > prev) {
        writeBest(gameId, hud.score);
        setNewBest(prev > 0 || hud.score > 0);
        setBest(hud.score);
      } else setNewBest(false);
    }
    wasOver.current = hud.over;
  }, [hud.over, hud.score, gameId]);
  const shown = useCountUp(hud.score, hud.over);
  useEffect(() => music.setLevel(hud.running ? 'play' : 'full'), [hud.running]);

  // Synchronized start (or resume): count down, then the run starts at that moment.
  useEffect(() => {
    if (!fireAt || hud.running || hud.over || autoFired.current) return;
    const iv = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= fireAt && !autoFired.current) {
        autoFired.current = true;
        begin();
      }
    }, 100);
    return () => clearInterval(iv);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const begin = async () => {
    if (starting) return;
    setStarting(true);
    setError(false);
    try {
      const seed = await getSeed();
      if (seed === null) setError(true);
      else if (resumeFrom && resume) resume(seed, resumeFrom.ticks, resumeFrom.inputs);
      else start(seed);
    } finally {
      setStarting(false);
    }
  };

  const primary =
    'h-13 min-h-[52px] w-full rounded-2xl bg-white hover:bg-zinc-200 text-zinc-950 font-extrabold text-base flex items-center justify-center gap-2 shadow-[0_12px_32px_-12px_rgba(255,255,255,0.6)] disabled:opacity-60';

  // Countdown (match start or resume)
  if (countingDown && !starting) {
    const secs = Math.max(0, Math.ceil((fireAt! - now) / 1000));
    return (
      <div className="absolute inset-0 z-10 bg-zinc-950/75 backdrop-blur-[2px] flex flex-col items-center justify-center text-center p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-300 mb-4">
          {resumeFrom ? 'Picking up where you stopped' : 'Everyone starts together'}
        </p>
        <div className="relative w-36 h-36 @2xl:w-56 @2xl:h-56 flex items-center justify-center">
          <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden="true">
            <circle cx="50" cy="50" r="45" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="5" />
            <circle
              key={secs}
              cx="50"
              cy="50"
              r="45"
              fill="none"
              stroke={accent.glow}
              strokeWidth="5"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray="100"
              className="countdown-ring"
              style={{ filter: `drop-shadow(0 0 6px ${accent.glow})` }}
            />
          </svg>
          <span key={`n${secs}`} className="text-6xl @2xl:text-8xl font-extrabold tabular-nums text-white animate-countdown">
            {secs > 0 ? secs : 'GO'}
          </span>
        </div>
      </div>
    );
  }

  // A cut-off run waiting to be resumed by hand (if the automatic resume failed)
  if (!hud.running && !hud.over && resumeFrom) {
    return (
      <div className="absolute inset-0 z-10 bg-zinc-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
        <h3 className="text-2xl font-extrabold text-white mb-1">Your run was cut off</h3>
        <p className="text-sm text-zinc-400 mb-6 max-w-[280px]">
          {error ? "We couldn't reach the server to continue it. Check your connection and try again." : 'Nothing is lost: it continues exactly where it stopped.'}
        </p>
        <button type="button" onClick={begin} disabled={starting} className={primary}>
          {starting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-5 h-5 fill-current" />}
          {starting ? 'Resuming...' : 'Resume my run'}
        </button>
      </div>
    );
  }

  // Title screen
  if (!hud.running && !hud.over) {
    return (
      <div className="absolute inset-0 z-10 overflow-hidden">
        <GameCover gameId={gameId} className="absolute inset-0 opacity-60" />
        <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/85 to-zinc-950/30" />
        <div className="relative h-full flex flex-col p-5 sm:p-6 @xl:p-9 @3xl:p-12">
          <div className="mt-auto max-h-full w-full max-w-xl overflow-y-auto no-scrollbar">
          <div className="text-[11px] @xl:text-xs font-bold uppercase tracking-[0.18em]" style={{ color: accent.glow }}>
            {isPractice ? 'Practice' : 'Match run'}
          </div>
          <h3 className="text-3xl @xl:text-4xl @3xl:text-5xl font-extrabold text-white tracking-tight leading-tight">{game.title}</h3>
          <p className="text-sm @xl:text-base @3xl:text-lg text-zinc-300 mt-1.5 leading-relaxed">{howTo}</p>
          <div className="flex flex-wrap gap-1.5 mt-3">
            {chips.map((c) => (
              <span key={c} className="px-2.5 py-1 rounded-full bg-white/10 backdrop-blur text-xs @2xl:text-sm font-semibold text-zinc-100">
                {c}
              </span>
            ))}
            {best > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-amber-300/15 text-xs font-semibold text-amber-200 inline-flex items-center gap-1">
                <Trophy className="w-3 h-3" /> Best {fmt(best)}
              </span>
            )}
          </div>
          {!isPractice && (
            <p className="text-xs text-zinc-400 mt-3 flex gap-1.5">
              <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: accent.glow }} />
              One run per match. It starts when you tap, and everyone gets the exact same game.
            </p>
          )}
          {error && <p className="text-xs text-rose-300 mt-3">Your run didn't start. Check your connection and tap to try again.</p>}
          <button type="button" onClick={begin} disabled={starting} className={`${primary} mt-5`}>
            {starting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-5 h-5 fill-current" />}
            {starting ? 'Starting...' : isPractice ? 'Start' : 'Start my run'}
          </button>
          </div>
        </div>
      </div>
    );
  }

  // Results
  if (hud.over) {
    return (
      <div className="absolute inset-0 z-10 bg-zinc-950/85 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-in">
        <div className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-400">{hud.secondsLeft === 0 ? "Time's up" : 'Game over'}</div>
        <div className="mt-2 text-6xl @xl:text-7xl @3xl:text-8xl font-extrabold tabular-nums text-white" style={{ textShadow: `0 0 40px ${accent.glow}80` }}>
          {fmt(shown)}
        </div>
        <div className="mt-1 text-sm text-zinc-400">{formatScore ? 'survived' : 'points'}</div>
        {newBest ? (
          <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-300 text-zinc-950 text-sm font-extrabold animate-in zoom-in-95">
            <Sparkles className="w-4 h-4" /> New personal best
          </div>
        ) : (
          best > 0 && (
            <div className="mt-4 text-sm text-zinc-400 inline-flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-300" /> Best {fmt(best)}
            </div>
          )
        )}
        {isPractice ? (
          <div className="mt-7 w-full max-w-[300px] space-y-2">
            <button type="button" onClick={begin} className={primary}>
              <RotateCcw className="w-5 h-5" /> Play again
            </button>
            <button
              type="button"
              onClick={exitArena}
              className="w-full h-11 rounded-2xl bg-white/[0.08] hover:bg-white/[0.12] text-white font-bold text-sm flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" /> Exit
            </button>
          </div>
        ) : (
          <p className="mt-7 text-sm text-zinc-300 inline-flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Verifying your run...
          </p>
        )}
      </div>
    );
  }
  return null;
};

export type Dir = 'up' | 'down' | 'left' | 'right';

/**
 * On-screen arrow pad. Fires on pointer-down (no tap delay), with a small buzz on phones.
 * Laid out as a cross so thumbs find it without looking.
 */
export const DPad: React.FC<{ disabled: boolean; onDir: (d: Dir) => void }> = ({ disabled, onDir }) => {
  const btn = (d: Dir, Icon: React.FC<{ className?: string }>, label: string, area: string) => (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onPointerDown={(e) => {
        e.preventDefault();
        if (disabled) return;
        haptic();
        onDir(d);
      }}
      className={`pad w-[68px] h-14 roomy:w-20 roomy:h-16 ${area}`}
      style={{ touchAction: 'none' }}
    >
      <Icon className="w-6 h-6 roomy:w-7 roomy:h-7" />
    </button>
  );
  return (
    <div className="grid grid-cols-3 grid-rows-2 gap-1.5 justify-center" style={{ gridTemplateAreas: '". u ." "l d r"' }}>
      {btn('up', ArrowUp, 'Up', '[grid-area:u]')}
      {btn('left', ArrowLeft, 'Left', '[grid-area:l]')}
      {btn('down', ArrowDown, 'Down', '[grid-area:d]')}
      {btn('right', ArrowRight, 'Right', '[grid-area:r]')}
    </div>
  );
};

/** The play-field frame: rounded, with the game's glow. */
export const Board: React.FC<{ gameId: GameId; className?: string; children: React.ReactNode } & React.HTMLAttributes<HTMLDivElement>> = ({
  gameId,
  className = '',
  children,
  ...rest
}) => {
  const a = GAME_ACCENT[gameId];
  return (
    <div
      {...rest}
      className={`@container relative w-full rounded-3xl overflow-hidden touch-none select-none border border-white/10 ${className}`}
      style={{ boxShadow: `0 0 0 1px ${a.glow}22, 0 24px 60px -20px ${a.glow}55` }}
    >
      {children}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Adaptive layout: the board fills the screen on every device
// ---------------------------------------------------------------------------

/** What the arena shows with a game in a match: a race strip above the board (stacked) or a list beside it (wide). */
export interface ArenaSlotsValue {
  top?: React.ReactNode;
  side?: React.ReactNode;
}
export const ArenaSlots = createContext<ArenaSlotsValue>({});

/** Size of an element, kept current. Keeps the last size while the element is swapped. */
function useElementSize(el: HTMLElement | null): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => setSize((s) => (s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return size;
}

function useMedia(query: string): boolean {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

/**
 * Which controls this device can use: touch pads on touch screens, keyboard keys where there's a
 * mouse and keyboard. A touch-screen laptop gets both.
 */
export function useInputMode(): { touch: boolean; keys: boolean } {
  const coarse = useMedia('(any-pointer: coarse)');
  const mouse = useMedia('(hover: hover) and (pointer: fine)');
  return { touch: coarse || !mouse, keys: mouse };
}

/** Keyboard controls for a game: which arrows it uses, and what to do when a key cap is clicked. */
export interface KeyHints {
  dirs: Dir[];
  caption: string;
  onDir: (d: Dir) => void;
  disabled?: boolean;
}

const KEY_DIR: Record<string, Dir> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
};

/** Key caps that light up as you press the keys (and can be clicked), so PC players see how to play. */
const KeyCaps: React.FC<KeyHints> = ({ dirs, caption, onDir, disabled }) => {
  const [down, setDown] = useState<Dir | null>(null);
  const used = dirs.join(',');
  useEffect(() => {
    const dirOf = (e: KeyboardEvent) => KEY_DIR[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    const kd = (e: KeyboardEvent) => {
      const d = dirOf(e);
      if (d && used.includes(d)) setDown(d);
    };
    const ku = (e: KeyboardEvent) => {
      const d = dirOf(e);
      if (d) setDown((cur) => (cur === d ? null : cur));
    };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, [used]);

  const icons: Record<Dir, React.FC<{ className?: string }>> = { up: ArrowUp, down: ArrowDown, left: ArrowLeft, right: ArrowRight };
  const area: Record<Dir, string> = { up: 'u', down: 'd', left: 'l', right: 'r' };
  const four = dirs.length === 4;
  return (
    <div className="flex flex-col items-center gap-2.5">
      <div
        className="grid gap-1.5"
        style={{ gridTemplateAreas: four ? '". u ." "l d r"' : '"l r"', gridTemplateColumns: four ? 'repeat(3, auto)' : 'repeat(2, auto)' }}
      >
        {dirs.map((d) => {
          const Icon = icons[d];
          return (
            <button
              key={d}
              type="button"
              tabIndex={-1}
              aria-label={d}
              disabled={disabled}
              onPointerDown={(e) => {
                e.preventDefault();
                if (!disabled) onDir(d);
              }}
              className={`kbd ${down === d ? 'kbd-down' : ''}`}
              style={{ gridArea: area[d] }}
            >
              <Icon className="w-5 h-5" />
            </button>
          );
        })}
      </div>
      <p className="text-xs font-semibold text-zinc-400">{caption}</p>
    </div>
  );
};

/**
 * Lays a game out to fill whatever screen it's on.
 * - Stacked (phones, portrait tablets, narrow windows): score on top, the board as big as fits, controls below.
 * - Wide (landscape tablets, laptops, PCs, phones on their side): the board as tall as the screen, with the
 *   score, the live race and the controls in a panel beside it.
 * Whichever gives the bigger board wins. Touch screens get the on-screen pads; keyboards get key caps.
 */
export const GameLayout: React.FC<{
  /** Board width / height. */
  aspect: number;
  hud: React.ReactNode;
  board: React.ReactNode;
  /** On-screen touch controls. */
  pad: React.ReactNode;
  keys: KeyHints;
}> = ({ aspect, hud, board, pad, keys }) => {
  const slots = useContext(ArenaSlots);
  const input = useInputMode();
  const [areaEl, setAreaEl] = useState<HTMLDivElement | null>(null);
  const [topEl, setTopEl] = useState<HTMLDivElement | null>(null);
  const [hudEl, setHudEl] = useState<HTMLDivElement | null>(null);
  const [ctlEl, setCtlEl] = useState<HTMLDivElement | null>(null);
  const area = useElementSize(areaEl);
  const topH = useElementSize(topEl).h;
  const hudH = useElementSize(hudEl).h;
  const ctlH = useElementSize(ctlEl).h;

  const MAX = 1000;
  const gap = area.w >= 768 ? 28 : 16;
  const panelW = Math.round(Math.min(380, Math.max(250, area.w * 0.3)));
  const stacked = Math.min(area.w, (area.h - (slots.top ? topH || 60 : 0) - (hudH || 84) - (ctlH || 60) - gap - 8) * aspect, MAX);
  const beside = Math.min(area.w - panelW - gap, area.h * aspect, MAX);
  const wide = area.w > 0 && beside > stacked * 1.08;
  const bw = Math.max(0, Math.floor(wide ? beside : stacked));
  const bh = Math.floor(bw / aspect);
  const ready = area.w > 0;

  const controls = (
    <div ref={setCtlEl} className="w-full flex flex-col items-center gap-4">
      {input.touch && pad}
      {input.keys && <KeyCaps {...keys} />}
    </div>
  );
  // The board keeps its place in the tree in both layouts (keyed children of one parent), so turning a
  // tablet or resizing a window never re-creates it mid-run.
  const boardBox = (
    <div key="board" className="shrink-0" style={ready ? { width: bw, height: bh } : { width: 'min(100%, 24rem)' }}>
      {board}
    </div>
  );
  const capped = { maxWidth: ready ? bw : undefined };

  return (
    <div className="absolute inset-0 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] roomy:px-8 roomy:pb-8">
      <div
        ref={setAreaEl}
        className={`w-full h-full flex items-center ${wide ? 'flex-row justify-center' : 'flex-col'}`}
        style={wide ? { gap } : undefined}
      >
        {wide
          ? [
              boardBox,
              <aside key="panel" className="shrink-0 flex flex-col gap-3 overflow-y-auto no-scrollbar" style={{ width: panelW, height: bh }}>
                <div ref={setHudEl} className="rounded-3xl bg-zinc-900/60 border border-white/[0.07] px-4 pt-4 pb-1 backdrop-blur">
                  {hud}
                </div>
                {slots.side && <div className="rounded-3xl bg-zinc-900/60 border border-white/[0.07] p-4 backdrop-blur">{slots.side}</div>}
                <div className="mt-auto pt-3 pb-1">{controls}</div>
              </aside>,
            ]
          : [
              // Touch: keep the pad low, near the thumbs. Keyboard: center everything.
              <div key="s1" className={input.touch ? 'flex-1 max-h-[4vh]' : 'flex-1'} />,
              slots.top ? (
                <div key="top" ref={setTopEl} className="w-full" style={capped}>
                  {slots.top}
                </div>
              ) : null,
              <div key="hud" ref={setHudEl} className="w-full" style={capped}>
                {hud}
              </div>,
              boardBox,
              <div key="s2" className={input.touch ? 'flex-1' : ''} style={{ minHeight: gap }} />,
              <div key="ctl" className="w-full" style={capped}>
                {controls}
              </div>,
              <div key="s3" className={input.touch ? 'flex-1 max-h-[3vh]' : 'flex-1'} />,
            ]}
      </div>
    </div>
  );
};

/** Random seed for practice runs. */
export function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] & 0x7fffffff;
}
