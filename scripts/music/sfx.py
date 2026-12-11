"""Survey Showdown sound effects: original game-show stings, buzzers, bells and applause.
Brass and percussion come from the General MIDI sound font (fluidsynth); buzzers, bells, the clock
and the crowd are synthesized here. Everything is in the theme's key (C) and tempo (135 BPM).

    python3 scripts/music/sfx.py          # writes scripts/music/out/sfx/*.mp3
    cp scripts/music/out/sfx/*.mp3 public/sfx/
"""
import os
import numpy as np
from synth import *  # noqa

BPM = 135
OUT = os.path.join(os.path.dirname(__file__), 'out', 'sfx')
M = midi


def stereo(x):
    return np.stack([x, x]) if x.ndim == 1 else x


def pad(x, secs):
    """Stereo array of exactly `secs` seconds (cut or zero-padded)."""
    x = stereo(x)
    n = int(secs * SR)
    out = np.zeros((2, n))
    k = min(n, x.shape[1])
    out[:, :k] = x[:, :k]
    return out


def place(n, *items):
    """Mix (signal, at_seconds, gain[, pan]) into a stereo array of n samples."""
    b = Bus(n)
    for it in items:
        sig, at, g = it[:3]
        pan = it[3] if len(it) > 3 else 0.0
        sig = np.asarray(sig)
        if sig.ndim == 2:
            i = int(at * SR)
            j = min(n, i + sig.shape[1])
            if i < n:
                b.x[:, i:j] += sig[:, :j - i] * g
        else:
            b.add(sig, at, pan, g)
    return b.x


def add(*sigs):
    """Sum mono signals of different lengths."""
    n = max(len(x) for x in sigs)
    out = np.zeros(n)
    for x in sigs:
        out[:len(x)] += x
    return out


def fade_tail(x, secs):
    n = int(secs * SR)
    x = x.copy()
    x[:, -n:] *= np.linspace(1, 0, n) ** 2
    return x


def finish(x, name, peak_db=-1.0, room=0.0, room_secs=1.4, tail=0.25):
    """Optional room reverb, gentle limiting, peak-normalize, short fade, then mp3."""
    x = stereo(x)
    if room:
        x = x + reverb(x, seconds=room_secs, predelay=0.015, damp=6000) * room
    x = x - np.mean(x, axis=1, keepdims=True)
    # trim trailing silence (below -60 dB), keep a short tail
    env = np.max(np.abs(x), axis=0)
    loud = np.nonzero(env > 10 ** (-60 / 20) * np.max(env))[0]
    end = min(x.shape[1], (loud[-1] if len(loud) else x.shape[1]) + int(tail * SR))
    x = x[:, :end]
    x = x / (np.max(np.abs(x)) + 1e-12)
    th = 0.8
    x = np.where(np.abs(x) < th, x, np.sign(x) * (th + (1 - th) * np.tanh((np.abs(x) - th) / (1 - th))))
    x = x / np.max(np.abs(x)) * 10 ** (peak_db / 20)
    x = fade_tail(x, min(0.08, x.shape[1] / SR / 4))
    wav, mp3 = write_mp3(x, name, '128k', OUT)
    os.remove(wav)
    print(f'{name:10s} {x.shape[1] / SR:4.2f} s  peak {20 * np.log10(np.max(np.abs(x))):.1f} dBFS  rms {rms_db(x):.1f} dB')
    return x


# ---------------------------------------------------------------- building blocks
B = 60 / BPM  # one beat in seconds


def brass(notes, program=61, beats=6, gain_db=0.0, channel=0, bend=2):
    """notes: (beat, dur_beats, note name or midi, vel[, fall])."""
    ns = [(n[0], n[1], M(n[2]) if isinstance(n[2], str) else n[2], *n[3:]) for n in notes]
    return gm_stem(ns, program, bpm=BPM, length_beats=beats, channel=channel, bend_range=bend, gain_db=gain_db)


def drums(hits, beats=6, gain_db=0.0, kit=0):
    """hits: (beat, gm drum note, vel)."""
    return gm_stem([(b, 0.25, n, v) for b, n, v in hits], kit, bpm=BPM, length_beats=beats, channel=9, gain_db=gain_db)


def roll(start, beats, note, v0, v1, per_beat=8):
    k = int(beats * per_beat)
    return [(start + i / per_beat, note, int(v0 + (v1 - v0) * (i / max(1, k - 1)) ** 1.5)) for i in range(k)]


def whoosh(dur=0.22, lo=500, hi=6000, seed=3):
    """The card turning over: a quick band-passed noise sweep."""
    n = int(dur * SR)
    x = noise(n, seed)
    out = np.zeros(n)
    seg = 256
    for i in range(0, n, seg):
        k = i / n
        out[i:i + seg] = filt(x[i:i + seg], 'bp', lo + (hi - lo) * k ** 1.3, 1.1)
    t = np.arange(n) / SR
    return out * np.sin(np.pi * t / dur) ** 1.5


def shimmer(dur=1.2, seed=8):
    """A light cymbal-like sparkle."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = filt(filt(noise(n, seed), 'hp', 6000), 'peak', 9000, 1.2, 5)
    return x * np.exp(-t / (dur / 4)) * np.minimum(1, t / 0.004)


def buzzer(f0, dur, *, rasp=32.0, spread=1.0595, bright=2600, seed=0):
    """A game-show style electric buzzer: two clashing reed tones with a rattle."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = square(np.full(n, f0), n, 0.1, 0.42) + 0.8 * saw(np.full(n, f0 * spread), n, 0.37)
    x += 0.35 * square(np.full(n, f0 * 2.003), n, 0.6, 0.3)
    x *= 1 + 0.55 * np.sign(np.sin(2 * np.pi * rasp * t))  # rattle
    x = filt(x, 'bp', bright * 0.5, 0.5)
    x = filt(x, 'peak', bright, 1.4, 6)
    x = np.tanh(x * 1.8)
    env = np.minimum(1, t / 0.006) * np.minimum(1, (dur - t) / 0.03).clip(0, 1)
    return x * env


def wood(freq=1900, seed=0, vel=1.0):
    """Wood block (the Lightning clock)."""
    n = int(0.16 * SR)
    t = np.arange(n) / SR
    body = np.sin(2 * np.pi * freq * t) * np.exp(-t / 0.018)
    body += 0.45 * np.sin(2 * np.pi * freq * 2.71 * t) * np.exp(-t / 0.008)
    clk = filt(noise(n, 40 + seed), 'bp', freq * 1.5, 3) * np.exp(-t / 0.003)
    return (body + 0.6 * clk) * vel


def applause(dur, people=26, seed=5, rise=0.25, hold=None, fade=None, wash=0.18, rate=(3.4, 5.2)):
    """A small studio audience clapping: every person claps at their own speed, then tails off."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    out = np.zeros((2, n))
    hold = dur * 0.45 if hold is None else hold
    fade = dur - hold if fade is None else fade
    # a bank of clap sounds (hands differ)
    bank = []
    for k in range(40):
        m = int(0.07 * SR)
        tt = np.arange(m) / SR
        fc = rng.uniform(650, 2600)
        c = filt(noise(m, 1000 + k), 'bp', fc, rng.uniform(0.6, 1.3))
        c += 0.5 * filt(noise(m, 2000 + k), 'lp', 900)
        env = np.minimum(1, tt / 0.0008) * np.exp(-tt / rng.uniform(0.006, 0.014))
        bank.append(c * env)
    for p in range(people):
        r = rng.uniform(*rate)
        start = rng.uniform(0, rise)
        stop = hold + rng.uniform(0.15, 1.0) * fade  # people stop one by one
        pan = rng.uniform(-0.85, 0.85)
        dist = rng.uniform(0.35, 1.0)
        th = (pan + 1) * np.pi / 4
        t = start
        while t < min(stop, dur):
            c = bank[rng.integers(len(bank))]
            i = int(t * SR)
            j = min(n, i + len(c))
            g = dist * rng.uniform(0.55, 1.0)
            if t > hold:
                g *= max(0.0, 1 - (t - hold) / (stop - hold + 1e-9)) ** 0.7
            out[0, i:j] += c[:j - i] * g * np.cos(th)
            out[1, i:j] += c[:j - i] * g * np.sin(th)
            t += (1 / r) * rng.uniform(0.82, 1.18)
    # the wash of a room full of hands
    tt = np.arange(n) / SR
    bed_env = np.minimum(1, tt / max(rise, 0.05)) * np.clip(1 - (tt - hold) / max(fade, 0.1), 0, 1) ** 1.2
    bed = np.stack([filt(noise(n, seed + 7), 'bp', 1400, 0.4), filt(noise(n, seed + 8), 'bp', 1500, 0.4)])
    out += bed * bed_env * wash
    return out


def whistle(dur=0.45, f0=1900, f1=2900, seed=0):
    """Someone in the audience whistles."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = f0 + (f1 - f0) * np.clip(t / (dur * 0.6), 0, 1) ** 0.6
    f = f * (1 + 0.012 * np.sin(2 * np.pi * 6.5 * t))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.08 * filt(noise(n, 90 + seed), 'bp', f1, 6)
    env = np.minimum(1, t / 0.04) * np.minimum(1, (dur - t) / 0.08).clip(0, 1)
    return x * env


# ---------------------------------------------------------------- the sounds
def s_reveal():
    """An answer turns over: a whoosh, then a bright two-bell ding."""
    glock = brass([(0, 1, 'E6', 112), (0, 1, 'B6', 100)], program=9, beats=3, gain_db=2)
    vib = brass([(0, 1.5, 'E5', 96), (0, 1.5, 'B5', 90), (0, 1.5, 'G#5', 80)], program=11, beats=3)
    ding = add(bell(M('E6'), 0.1, 0.5, ratio=3.0, index=1.2, decay=0.9), bell(M('B6'), 0.1, 0.35, ratio=3.0, index=1.0, decay=0.8))
    x = place(int(1.8 * SR), (whoosh(0.16), 0.0, 0.32), (glock, 0.11, 1.0), (vib, 0.11, 0.7), (ding, 0.11, 0.6))
    return finish(x, 'reveal', -2.0, room=0.35)


def s_top():
    """The number one answer: a rising sparkle and a brass hit."""
    arp = brass([(0, .25, 'C6', 104), (.25, .25, 'E6', 108), (.5, .25, 'G6', 112), (.75, 1.25, 'C7', 120)], program=9, beats=4, gain_db=2)
    hit = brass([(.75, .9, 'C4', 118), (.75, .9, 'E4', 112), (.75, .9, 'G4', 112), (.75, .9, 'C5', 120)], program=61, beats=4)
    low = brass([(.75, .9, 'C3', 112), (.75, .9, 'G3', 104)], program=57, beats=4, channel=1)
    kit = drums([(.75, 49, 100), (.75, 36, 110)], beats=4)
    x = place(int(2.6 * SR), (whoosh(0.16), 0.0, 0.28), (arp, 0.08, 1.0), (hit, 0.08, 0.75), (low, 0.08, 0.5), (kit, 0.08, 0.45),
              (shimmer(1.2), 0.08 + .75 * B, 0.12))
    return finish(x, 'top', -1.5, room=0.3)


def s_strike():
    """A wrong answer: the big buzzer."""
    x = add(buzzer(146.8, 0.85, rasp=31, bright=2400), 0.5 * buzzer(73.4, 0.85, rasp=31, bright=900, spread=1.06))
    return finish(np.stack([x, x]), 'strike', -3.5, room=0.12, room_secs=0.6)


def s_buzz():
    """Face-off: someone hit the buzzer first."""
    n = int(0.42 * SR)
    t = np.arange(n) / SR
    f = 880 * (1 + 0.06 * np.minimum(1, t / 0.05))
    x = square(f, n, 0, 0.5) + 0.6 * square(f * 1.5, n, 0.3, 0.5)
    x *= 1 + 0.6 * np.sign(np.sin(2 * np.pi * 24 * t))
    x = filt(filt(x, 'lp', 5200), 'hp', 380)
    x = np.tanh(x) * np.minimum(1, t / 0.004) * np.minimum(1, (0.42 - t) / 0.04).clip(0, 1)
    ding = bell(M('A6'), 0.1, 0.8, ratio=2.0, index=1.4, decay=0.6)
    y = place(int(1.1 * SR), (x, 0, 0.55), (ding, 0.0, 0.5))
    return finish(y, 'buzz', -4.0, room=0.15, room_secs=0.8)


def s_dup():
    """Already on the board: a soft double blip."""
    a = synth_note('tri', M('G5'), 0.09, 1.0, a=0.003, d=0.05, s=0.6, r=0.06, cut=None)
    b = synth_note('tri', M('D5'), 0.14, 1.0, a=0.003, d=0.05, s=0.6, r=0.1, cut=None)
    x = place(int(0.6 * SR), (a, 0, 0.8), (b, 0.12, 0.8))
    return finish(x, 'dup', -6.0, room=0.15, room_secs=0.6)


def s_control():
    """A team wins the face-off: a quick brass pickup and a timpani bump."""
    tpt = brass([(0, .45, 'G4', 104), (.5, 1.2, 'C5', 116, .3)], program=56, beats=4, bend=5)
    tbn = brass([(.5, 1.0, 'E3', 100), (.5, 1.0, 'C4', 104)], program=57, beats=4, channel=1)
    tim = brass([(.5, .5, 'C2', 118)], program=47, beats=4, channel=2)
    x = place(int(1.6 * SR), (tpt, 0, 1.0), (tbn, 0, 0.6), (tim, 0, 0.8))
    return finish(x, 'control', -3.0, room=0.3)


def s_steal():
    """The other team steals the points: drum roll, 'dun dun DAAA', and the crowd."""
    roll_ = drums(roll(0, 1.5, 38, 40, 100, 8), beats=6)
    hits = [(1.5, .4, 'Ab'), (2.0, .4, 'Bb'), (2.5, 2.2, 'C')]
    brs = brass([(b, d, M(r + '4') + iv, 118 if r == 'C' else 106) for b, d, r in hits for iv in (0, 4, 7, 12)], program=61, beats=6)
    low = brass([(b, d, M(r + '2'), 118) for b, d, r in hits], program=57, beats=6, channel=1)
    tim = brass([(1.5, .5, 'Ab1', 110), (2.0, .5, 'Bb1', 112), (2.5, 1, 'C2', 124)], program=47, beats=6, channel=2)
    crash = drums([(2.5, 49, 120), (2.5, 57, 100)], beats=6)
    clap = applause(2.6, people=22, seed=12, rise=0.15, hold=0.9)
    x = place(int(4.2 * SR), (roll_, 0, 0.55), (brs, 0, 0.9), (low, 0, 0.6), (tim, 0, 0.8), (crash, 0, 0.5),
              (clap, 2.5 * B + 0.1, 0.55))
    return finish(x, 'steal', -1.0, room=0.3)


def s_bank():
    """A round is won: a short brass fanfare and applause."""
    tpt = brass([(0, 1 / 3, 'G4', 100), (1 / 3, 1 / 3, 'G4', 100), (2 / 3, 1 / 3, 'G4', 104), (1, .5, 'C5', 110), (1.5, .5, 'E5', 112),
                 (2, 2.4, 'G5', 122, .3)], program=56, beats=7, bend=5)
    tpt2 = brass([(1, .5, 'G4', 100), (1.5, .5, 'C5', 104), (2, 2.4, 'E5', 112)], program=56, beats=7, channel=3)
    hn = brass([(2, 2.4, n, 104) for n in ('C4', 'E4', 'G4')], program=60, beats=7, channel=1)
    tbn = brass([(2, 2.4, 'C3', 110), (2, 2.4, 'G3', 104)], program=57, beats=7, channel=2)
    tim = brass([(1, .5, 'G1', 100), (2, 1, 'C2', 122)], program=47, beats=7, channel=4)
    kit = drums(roll(0, 1, 38, 50, 96, 8) + [(2, 49, 118), (2, 36, 110)], beats=7)
    clap = applause(3.4, people=28, seed=21, rise=0.2, hold=1.4)
    x = place(int(5.6 * SR), (tpt, 0, 1.0), (tpt2, 0, 0.55), (hn, 0, 0.55), (tbn, 0, 0.55), (tim, 0, 0.7), (kit, 0, 0.45),
              (clap, 2 * B, 0.5))
    return finish(x, 'bank', -1.0, room=0.3)


def s_teams():
    """Teams are made: a snare build into a big brass chord."""
    kit = drums(roll(0, 2, 38, 30, 110, 8) + [(2, 49, 124), (2, 36, 120), (2, 57, 100)], beats=6)
    brs = brass([(2, 1.6, n, 120) for n in ('C4', 'E4', 'G4', 'C5', 'E5')], program=61, beats=6)
    tbn = brass([(2, 1.6, 'C2', 120), (2, 1.6, 'C3', 116)], program=57, beats=6, channel=1)
    tim = brass([(b / 4, .25, 'G1', 60 + int(b * 7)) for b in range(8)] + [(2, 1, 'C2', 124)], program=47, beats=6, channel=2)
    x = place(int(3.4 * SR), (kit, 0, 0.6), (brs, 0, 0.85), (tbn, 0, 0.6), (tim, 0, 0.7))
    return finish(x, 'teams', -1.0, room=0.3)


def s_win():
    """The game is won: big applause and whistles (the theme's fanfare plays over it)."""
    clap = applause(6.5, people=48, seed=33, rise=0.35, hold=3.2, wash=0.22, rate=(3.8, 6.0))
    w = [(whistle(0.42, 1900, 3000, 1), 0.5, 0.16, -0.5), (whistle(0.5, 2100, 3200, 2), 1.4, 0.13, 0.6),
         (whistle(0.35, 1800, 2700, 3), 2.6, 0.12, 0.1)]
    x = place(int(7.0 * SR), (clap, 0, 1.0), *w)
    return finish(x, 'win', -2.0, room=0.25, room_secs=1.8)


def s_lyes():
    """Lightning round: an answer scores points."""
    glock = brass([(0, .3, 'G6', 110), (.3, 1.2, 'C7', 118)], program=9, beats=3, gain_db=2)
    vib = brass([(.3, 1.4, 'C5', 96), (.3, 1.4, 'E5', 90), (.3, 1.4, 'G5', 86)], program=11, beats=3)
    x = place(int(1.8 * SR), (glock, 0, 1.0), (vib, 0, 0.6), (shimmer(0.8, 4), .3 * B, 0.035))
    return finish(x, 'lyes', -2.0, room=0.35)


def s_lzero():
    """Lightning round: no points ('eh-eh')."""
    a = buzzer(185, 0.17, rasp=28, bright=1800)
    b = buzzer(185, 0.24, rasp=28, bright=1800)
    x = place(int(0.7 * SR), (a, 0, 1.0), (b, 0.25, 1.0))
    return finish(x, 'lzero', -5.0, room=0.12, room_secs=0.6)


def s_timeup():
    """Lightning round: the clock runs out (a horn)."""
    n = int(1.0 * SR)
    t = np.arange(n) / SR
    drop = 1 - 0.04 * np.clip((t - 0.75) / 0.25, 0, 1)
    x = np.zeros(n)
    for f, g in ((233.1, 1.0), (329.6, 0.8), (466.2, 0.5), (116.5, 0.6)):
        x += g * saw(f * drop, n, f / 1000)
    x = filt(x, 'lp', 2200, 0.9)
    x = np.tanh(x * 1.2) * np.minimum(1, t / 0.02) * np.minimum(1, (1.0 - t) / 0.12).clip(0, 1)
    return finish(np.stack([x, x]), 'timeup', -9.0, room=0.2, room_secs=0.9)


def s_tick():
    x = wood(1900, 0)
    return finish(np.stack([x, x]), 'tick', -5.0, room=0.1, room_secs=0.4, tail=0.05)


def s_tock():
    x = wood(1350, 1)
    return finish(np.stack([x, x]), 'tock', -5.0, room=0.1, room_secs=0.4, tail=0.05)


if __name__ == '__main__':
    for f in (s_reveal, s_top, s_strike, s_buzz, s_dup, s_control, s_steal, s_bank, s_teams, s_win, s_lyes, s_lzero, s_timeup, s_tick, s_tock):
        f()
