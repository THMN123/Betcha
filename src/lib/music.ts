// Background music for the games: one looping theme per game, loaded on first use.
// Loops are seamless (each file holds one exact musical cycle plus a quarter second either side),
// the level can be ducked while people play, and switching tracks crossfades.
import { useSyncExternalStore } from 'react';

export type TrackId = 'snake' | '2048' | 'neondodge' | 'showdown' | 'lightning';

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
};

const GAIN: Record<MusicLevel, number> = { full: 0.5, play: 0.3, quiet: 0.11 };
const PREF_KEY = 'betcha_music';

interface Playing {
  id: TrackId;
  gain: GainNode;
  sources: AudioBufferSourceNode[];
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
  private want: { id: TrackId; intro: boolean } | null = null;
  private level: MusicLevel = 'full';
  private muted = false; // the app-wide sound switch
  private enabled = true; // the person's music setting
  private hidden = false;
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
        else if (this.playing) this.resume();
      });
    }
  }

  // ------------------------------------------------------------- state for the UI
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.snapshot;
  /** For tests: what's playing and how loud. */
  debug() {
    return { playing: this.playing?.id ?? null, sources: this.playing?.sources.length ?? 0, gain: this.playing?.gain.gain.value ?? 0, ctx: this.ctx?.state ?? 'none', level: this.level };
  }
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
    this.ctx.addEventListener?.('statechange', () => this.emit());
    return this.ctx;
  }

  private resume() {
    const ctx = this.ctx;
    if (!ctx || this.hidden || !this.want || !this.audible()) return;
    if (ctx.state !== 'running') ctx.resume().then(() => this.emit(), () => undefined);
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

  // ------------------------------------------------------------- controls
  /** Play a game's theme (no-op if it's already playing). intro: start with its opening fanfare. */
  play(id: TrackId, opts: { intro?: boolean } = {}) {
    if (this.want?.id === id && this.playing?.id === id) return;
    this.want = { id, intro: !!opts.intro };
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
    const ctx = this.ctx;
    if (ctx && this.playing) this.ramp(this.playing.gain, GAIN[level], 0.6);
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
    const ctx = this.ctx!;
    const now = ctx.currentTime;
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

  private async start() {
    const want = this.want;
    if (!want) return;
    const ctx = this.context();
    if (!ctx || !this.out) return;
    const my = ++this.token;
    const track = TRACKS[want.id];
    this.resume();
    const [loop, intro] = await Promise.all([this.load(track.url), want.intro && track.intro ? this.load(track.intro.url) : Promise.resolve(null)]);
    if (my !== this.token || !loop || !this.audible()) return;

    // Crossfade from whatever was playing.
    this.fadeOut(0.9);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.out);
    const sources: AudioBufferSourceNode[] = [];
    const t0 = ctx.currentTime + 0.05;
    let loopAt = t0;
    if (intro && track.intro) {
      const s = ctx.createBufferSource();
      s.buffer = intro;
      s.connect(gain);
      s.start(t0);
      sources.push(s);
      loopAt = t0 + track.intro.seconds;
    }
    const s = ctx.createBufferSource();
    s.buffer = loop;
    s.loop = true;
    s.loopStart = PRE;
    s.loopEnd = PRE + (track.beats * 60) / track.bpm;
    s.connect(gain);
    s.start(loopAt, PRE);
    sources.push(s);
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(GAIN[this.level], ctx.currentTime + (intro ? 0.05 : 0.8));
    this.playing = { id: want.id, gain, sources };
    this.emit();
  }
}

export const music = new MusicPlayer();
if (import.meta.env.DEV) (window as unknown as { __music: MusicPlayer }).__music = music;

export function useMusic(): MusicState {
  return useSyncExternalStore(music.subscribe, music.getState, music.getState);
}
