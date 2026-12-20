// Background music for the games: one looping theme per game, loaded on first use.
// Loops are seamless (each file holds one exact musical cycle plus a quarter second either side),
// the level can be ducked while people play, and switching tracks crossfades.
//
// Synced mode (Survey Showdown): every device is given the same start time for the music (converted
// to its own clock), works out which part of the song should be coming out of its speaker right now,
// allows for its own output delay, and checks every few seconds that it hasn't drifted. That keeps a
// room full of phones playing in step.
import { useSyncExternalStore } from 'react';

export type TrackId = 'snake' | '2048' | 'neondodge' | 'showdown' | 'lightning' | 'mafia' | 'mafianight';

/** full: menus and title screens. play: under an arcade run. quiet: under the Survey Showdown board. */
export type MusicLevel = 'full' | 'play' | 'quiet';

interface Track {
  url: string;
  /** Musical loop length: beats at bpm. The file has 0.25 s of lead-in before the loop starts. */
  beats: number;
  bpm: number;
  /** An optional one-shot opening, after which the loop starts exactly on the beat. */
  intro?: { url: string; seconds: number };
}

const PRE = 0.25;
const TRACKS: Record<TrackId, Track> = {
  snake: { url: '/music/snake.mp3', beats: 64, bpm: 120 },
  '2048': { url: '/music/2048.mp3', beats: 64, bpm: 108 },
  neondodge: { url: '/music/neondodge.mp3', beats: 64, bpm: 140 },
  showdown: { url: '/music/showdown-theme.mp3', beats: 64, bpm: 135, intro: { url: '/music/showdown-intro.mp3', seconds: (16 * 60) / 135 } },
  lightning: { url: '/music/showdown-lightning.mp3', beats: 32, bpm: 72 },
  mafia: { url: '/music/mafia-theme.mp3', beats: 64, bpm: 116 },
  mafianight: { url: '/music/mafia-night.mp3', beats: 32, bpm: 60 },
};

const GAIN: Record<MusicLevel, number> = { full: 0.5, play: 0.3, quiet: 0.11 };

/** Party game sound effects (original stings, buzzers, bells and applause) in public/sfx/. */
export type EffectId =
  | 'reveal' | 'top' | 'strike' | 'buzz' | 'dup' | 'control' | 'steal' | 'bank' | 'teams' | 'win'
  | 'lyes' | 'lzero' | 'timeup' | 'tick' | 'tock'
  | MafiaEffect;
export const EFFECTS: EffectId[] = ['reveal', 'top', 'strike', 'buzz', 'dup', 'control', 'steal', 'bank', 'teams', 'win', 'lyes', 'lzero', 'timeup', 'tick', 'tock'];
/** Midnight Mafia's sounds (and the clock it shares with Survey Showdown). */
export type MafiaEffect =
  | 'mafia-roles' | 'mafia-night' | 'mafia-dawn' | 'mafia-kill' | 'mafia-saved' | 'mafia-quiet' | 'mafia-twist' | 'mafia-vote'
  | 'mafia-out' | 'mafia-spared' | 'mafia-nobody' | 'mafia-revenge' | 'mafia-jester' | 'mafia-townwin' | 'mafia-mafiawin';
export const MAFIA_EFFECTS: EffectId[] = [
  'mafia-roles', 'mafia-night', 'mafia-dawn', 'mafia-kill', 'mafia-saved', 'mafia-quiet', 'mafia-twist', 'mafia-vote',
  'mafia-out', 'mafia-spared', 'mafia-nobody', 'mafia-revenge', 'mafia-jester', 'mafia-townwin', 'mafia-mafiawin', 'tick', 'tock',
];
const effectUrl = (id: EffectId) => `/sfx/${id}.mp3`;
const FX_GAIN = 0.85;
/** An effect that would start more than this late (ms) is dropped rather than played out of place. */
const FX_MAX_LATE = 1500;
const PREF_KEY = 'betcha_music';
/** Synced devices re-align if they drift further than this (seconds). */
const MAX_DRIFT = 0.03;

const loopSeconds = (t: Track) => (t.beats * 60) / t.bpm;
const mod = (a: number, n: number) => ((a % n) + n) % n;

interface Want {
  id: TrackId;
  intro: boolean;
  /** Synced mode: this device's clock time (ms) when the track starts (its intro, or else its loop). */
  anchor: number | null;
}

interface Playing {
  id: TrackId;
  gain: GainNode;
  sources: AudioBufferSourceNode[];
  anchor: number | null;
  /** Seconds of track time before the loop (the intro's length, or 0). */
  lead: number;
  /** Audio-clock time the loop source starts, and the file position it starts from. */
  loopAt: number;
  loopOffset: number;
  introAt: number | null;
  introOffset: number;
}

export interface MusicState {
  /** The person's music setting (saved on this device). */
  enabled: boolean;
  /** The browser is holding audio back until the next tap or key press. */
  blocked: boolean;
  /** A track is wanted right now (whether or not it's audible yet). */
  active: boolean;
}

class MusicPlayer {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private playing: Playing | null = null;
  private want: Want | null = null;
  private level: MusicLevel = 'full';
  private muted = false; // the app-wide sound switch
  private enabled = true; // the person's music setting
  private hidden = false;
  private fxOn = false; // this device plays the show's sound effects
  private fxOut: GainNode | null = null;
  private decoded = new Map<string, AudioBuffer>();
  /** Recent effects and the clock time (ms) each comes out of the speaker (for tests). */
  private fxLog: { id: EffectId; at: number }[] = [];
  private token = 0;
  private listeners = new Set<() => void>();
  private snapshot: MusicState;

  constructor() {
    let enabled = true;
    try {
      enabled = localStorage.getItem(PREF_KEY) !== 'off';
    } catch {
      /* storage unavailable */
    }
    this.enabled = enabled;
    this.snapshot = { enabled, blocked: false, active: false };
    if (typeof document !== 'undefined') {
      // Browsers only allow sound after the person interacts with the page.
      const unlock = () => this.resume();
      window.addEventListener('pointerdown', unlock, { capture: true });
      window.addEventListener('keydown', unlock, { capture: true });
      // Silence when the app goes to the background (phone locked, app switched).
      document.addEventListener('visibilitychange', () => {
        this.hidden = document.visibilityState === 'hidden';
        if (!this.ctx) return;
        if (this.hidden) this.ctx.suspend().catch(() => undefined);
        else this.resume();
      });
      // Synced playback: make sure this device is still in step.
      window.setInterval(() => this.checkSync(), 3000);
    }
  }

  // ------------------------------------------------------------- state for the UI
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.snapshot;
  private emit() {
    const blocked = !!this.want && this.audible() && (!this.ctx || this.ctx.state !== 'running') && !this.hidden;
    const next = { enabled: this.enabled, blocked, active: !!this.want };
    if (next.enabled !== this.snapshot.enabled || next.blocked !== this.snapshot.blocked || next.active !== this.snapshot.active) {
      this.snapshot = next;
      this.listeners.forEach((l) => l());
    }
  }

  private audible() {
    return this.enabled && !this.muted;
  }

  // ------------------------------------------------------------- audio plumbing
  private context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    this.out = this.ctx.createGain();
    this.out.connect(this.ctx.destination);
    this.ctx.addEventListener?.('statechange', () => {
      this.emit();
      // Sound scheduled while the browser held it back (or the app was in the background) starts late:
      // re-align as soon as it's running again.
      if (this.ctx?.state === 'running') setTimeout(() => this.checkSync(), 250);
    });
    return this.ctx;
  }

  private resume() {
    const ctx = this.ctx;
    if (!ctx || this.hidden) return;
    const needed = (this.want && this.audible()) || (this.fxOn && !this.muted);
    if (needed && ctx.state !== 'running') ctx.resume().then(() => this.emit(), () => undefined);
  }

  /** This device's clock time (ms) at which audio scheduled for audio-clock time `c` comes out of the speaker. */
  private wallAt(c: number): number {
    const ctx = this.ctx!;
    const ts = ctx.state === 'running' && typeof ctx.getOutputTimestamp === 'function' ? ctx.getOutputTimestamp() : null;
    if (ts && ts.performanceTime && ts.contextTime !== undefined) {
      return Date.now() + (ts.performanceTime - performance.now()) + (c - ts.contextTime) * 1000;
    }
    const latency = (ctx as AudioContext & { outputLatency?: number }).outputLatency || ctx.baseLatency || 0;
    return Date.now() + (c - ctx.currentTime + latency) * 1000;
  }

  private load(url: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(url);
    if (!p) {
      const ctx = this.context();
      p = !ctx
        ? Promise.resolve(null)
        : fetch(url)
            .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
            .then((data) => ctx.decodeAudioData(data))
            .then((buf) => {
              this.decoded.set(url, buf);
              return buf;
            })
            .catch(() => {
              this.buffers.delete(url); // try again next time
              return null;
            });
      this.buffers.set(url, p);
    }
    return p;
  }

  /** Fetch a track ahead of time so it starts instantly later. */
  preload(id: TrackId) {
    const t = TRACKS[id];
    void this.load(t.url);
    if (t.intro) void this.load(t.intro.url);
  }

  // ------------------------------------------------------------- sound effects
  /** Whether this device plays the show's sound effects (the TV, or every phone without one), and which set to load. */
  setEffectsOn(on: boolean, set: EffectId[] = EFFECTS) {
    this.fxOn = on;
    if (on) {
      set.forEach((id) => void this.load(effectUrl(id)));
      this.resume();
    }
  }

  /**
   * Play a sound effect, at this device's clock time `at` (ms) so that phones play it together, or now.
   * maxLate (ms): drop it if it would start later than this (a clock tick that's already gone by).
   * Returns a cancel function, which stops it only if it hasn't started yet.
   */
  effect(id: EffectId, at?: number, maxLate = FX_MAX_LATE): () => void {
    if (!this.fxOn || this.muted || this.hidden) return () => undefined;
    const ctx = this.context();
    if (!ctx || !this.out) return () => undefined;
    this.resume();
    if (!this.fxOut) {
      this.fxOut = ctx.createGain();
      this.fxOut.gain.value = FX_GAIN;
      this.fxOut.connect(this.out);
    }
    const url = effectUrl(id);
    let src: AudioBufferSourceNode | null = null;
    let startAt = 0;
    let cancelled = false;
    const go = (buf: AudioBuffer | null) => {
      if (!buf || cancelled || ctx.state !== 'running' || this.muted || !this.fxOn) return;
      const now = ctx.currentTime;
      const want = at === undefined ? now : now + (at - this.wallAt(now)) / 1000;
      if (now - want > maxLate / 1000) return; // too late (a reconnect, a sleeping phone, a tick gone by)
      startAt = Math.max(want, now + 0.005);
      src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.fxOut!);
      src.start(startAt);
      this.fxLog = [...this.fxLog.slice(-29), { id, at: Math.round(this.wallAt(startAt)) }];
    };
    const ready = this.decoded.get(url);
    if (ready) go(ready);
    else void this.load(url).then(go);
    return () => {
      cancelled = true;
      if (src && ctx.currentTime < startAt) {
        try {
          src.stop();
        } catch {
          /* already stopped */
        }
      }
    };
  }

  // ------------------------------------------------------------- controls
  /**
   * Play a game's theme. intro: start with its opening fanfare.
   * anchor (synced mode): this device's clock time (ms) at which the track started for everyone;
   * playback joins at the matching spot. Without it the track starts from the top.
   */
  play(id: TrackId, opts: { intro?: boolean; anchor?: number | null } = {}) {
    const anchor = opts.anchor ?? null;
    const w = this.want;
    if (w && w.id === id) {
      if (anchor === null && w.anchor === null && this.playing?.id === id) return;
      // The same stretch of music with a refined clock: keep playing, re-align only if needed.
      if (anchor !== null && w.anchor !== null && Math.abs(anchor - w.anchor) < 1000) {
        w.anchor = anchor;
        if (this.playing?.id === id) {
          this.playing.anchor = anchor;
          this.checkSync();
        }
        return;
      }
    }
    this.want = { id, intro: !!opts.intro, anchor };
    this.emit();
    if (this.audible()) void this.start();
  }

  /** Stop the music (fades out). */
  stop(fade = 0.7) {
    this.want = null;
    this.token++;
    this.fadeOut(fade);
    this.emit();
  }

  setLevel(level: MusicLevel) {
    if (level === this.level) return;
    this.level = level;
    if (this.ctx && this.playing) this.ramp(this.playing.gain, GAIN[level], 0.6);
  }

  /** The person's music switch (saved). */
  setEnabled(on: boolean) {
    try {
      localStorage.setItem(PREF_KEY, on ? 'on' : 'off');
    } catch {
      /* storage unavailable */
    }
    this.enabled = on;
    this.applyAudible();
  }

  /** The app-wide sound switch. */
  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.fxOut && this.ctx) this.ramp(this.fxOut, muted ? 0 : FX_GAIN, 0.1);
    this.applyAudible();
  }

  private applyAudible() {
    if (this.audible()) {
      if (this.want && !this.playing) void this.start();
      this.resume();
    } else {
      this.token++;
      this.fadeOut(0.3);
    }
    this.emit();
  }

  private ramp(g: GainNode, to: number, secs: number) {
    const now = this.ctx!.currentTime;
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.linearRampToValueAtTime(to, now + secs);
  }

  private fadeOut(secs: number) {
    const p = this.playing;
    this.playing = null;
    if (!p || !this.ctx) return;
    this.ramp(p.gain, 0, secs);
    const end = this.ctx.currentTime + secs + 0.05;
    p.sources.forEach((s) => {
      try {
        s.stop(end);
      } catch {
        /* already stopped */
      }
    });
    setTimeout(() => p.gain.disconnect(), (secs + 0.2) * 1000);
  }

  /** Synced mode: if this device has drifted from where the song should be, re-align it (quick crossfade). */
  private checkSync() {
    const p = this.playing;
    const ctx = this.ctx;
    if (!p || !ctx || p.anchor === null || ctx.state !== 'running' || this.hidden) return;
    const track = TRACKS[p.id];
    const L = loopSeconds(track);
    const c = ctx.currentTime + 0.05;
    const expected = (this.wallAt(c) - p.anchor) / 1000;
    let drift: number;
    if (c < p.loopAt) {
      if (p.introAt === null) return; // waiting for a start time that hasn't come yet
      drift = p.introOffset + (c - p.introAt) - expected;
    } else {
      const actual = p.loopOffset - PRE + (c - p.loopAt);
      drift = mod(actual - (expected - p.lead) + L / 2, L) - L / 2;
    }
    if (Math.abs(drift) > MAX_DRIFT) void this.start({ fadeOut: 0.12, fadeIn: 0.12 });
  }

  private async start(fades: { fadeOut?: number; fadeIn?: number } = {}) {
    const first = this.want;
    if (!first) return;
    const ctx = this.context();
    if (!ctx || !this.out) return;
    const my = ++this.token;
    const track = TRACKS[first.id];
    const withIntro = first.intro && !!track.intro;
    this.resume();
    const [loop, intro] = await Promise.all([this.load(track.url), withIntro ? this.load(track.intro!.url) : Promise.resolve(null)]);
    const w = this.want;
    if (my !== this.token || !w || w.id !== first.id || !loop || !this.audible()) return;

    const L = loopSeconds(track);
    const lead = withIntro ? track.intro!.seconds : 0;
    const c0 = ctx.currentTime + 0.1;
    let introAt: number | null = null;
    let introOffset = 0;
    let loopAt = c0;
    let loopOffset = PRE;
    let joining = false;
    if (w.anchor === null) {
      if (withIntro) {
        introAt = c0;
        loopAt = c0 + lead;
      }
    } else {
      // Where should the song be at the moment c0 comes out of this speaker?
      const e = (this.wallAt(c0) - w.anchor) / 1000;
      joining = e > 0.3;
      if (e < lead) {
        introAt = e >= 0 ? c0 : c0 - e;
        introOffset = Math.max(0, e);
        loopAt = introAt + (lead - introOffset);
      } else {
        loopOffset = PRE + mod(e - lead, L);
      }
    }

    this.fadeOut(fades.fadeOut ?? 0.9);
    const gain = ctx.createGain();
    gain.connect(this.out);
    const sources: AudioBufferSourceNode[] = [];
    if (introAt !== null && intro) {
      const s = ctx.createBufferSource();
      s.buffer = intro;
      s.connect(gain);
      s.start(introAt, introOffset);
      sources.push(s);
    }
    const s = ctx.createBufferSource();
    s.buffer = loop;
    s.loop = true;
    s.loopStart = PRE;
    s.loopEnd = PRE + L;
    s.connect(gain);
    s.start(loopAt, loopOffset);
    sources.push(s);
    const fadeIn = fades.fadeIn ?? (joining ? 0.6 : introAt !== null ? 0.03 : 0.8);
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(GAIN[this.level], c0 + fadeIn);
    this.playing = { id: w.id, gain, sources, anchor: w.anchor, lead, loopAt, loopOffset, introAt, introOffset };
    this.emit();
  }

  /** For tests: what's playing, how loud, and which part of the song is heard at clock time `at` (ms). */
  debug(at = Date.now()) {
    const p = this.playing;
    const ctx = this.ctx;
    let heard: number | null = null;
    if (p && ctx) {
      const c = ctx.currentTime + (at - this.wallAt(ctx.currentTime)) / 1000;
      const L = loopSeconds(TRACKS[p.id]);
      if (c >= p.loopAt) heard = p.lead + mod(p.loopOffset - PRE + (c - p.loopAt), L);
      else if (p.introAt !== null && c >= p.introAt) heard = p.introOffset + (c - p.introAt);
    }
    return {
      playing: p?.id ?? null,
      synced: p?.anchor != null,
      anchor: p?.anchor ?? null,
      heard,
      gain: p?.gain.gain.value ?? 0,
      ctx: ctx?.state ?? 'none',
      level: this.level,
      fx: this.fxOn,
      fxLoaded: EFFECTS.filter((id) => this.decoded.has(effectUrl(id))).length,
      fxLog: this.fxLog,
    };
  }
}

export const music = new MusicPlayer();
// Tests and troubleshooting: window.__music (dev server, or localStorage betcha_debug = 1).
try {
  if (import.meta.env.DEV || localStorage.getItem('betcha_debug') === '1') (window as unknown as { __music: MusicPlayer }).__music = music;
} catch {
  /* storage unavailable */
}

export function useMusic(): MusicState {
  return useSyncExternalStore(music.subscribe, music.getState, music.getState);
}
