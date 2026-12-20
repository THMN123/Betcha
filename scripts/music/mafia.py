"""Midnight Mafia: an original noir-swing theme for the day (D minor, 116 BPM, swung), a hushed night
loop (D minor, 60 BPM: low strings, a music-box celesta, crickets and wind), and the game's sound
effects. All melodies, harmony and sounds were written for Betcha.

    python3 scripts/music/mafia.py            # writes scripts/music/out/mafia-*.mp3 and out/sfx/mafia-*.mp3
    cp scripts/music/out/mafia-theme.mp3 scripts/music/out/mafia-night.mp3 public/music/
    cp scripts/music/out/sfx/mafia-*.mp3 public/sfx/

Instruments are General MIDI (MuseScore's sound font) rendered by fluidsynth; crickets, wind, the gavel,
the owl and the crowd are synthesized here.
"""
import numpy as np
from synth import *  # noqa
from sfx import add, place, finish, whoosh, shimmer, applause, whistle, roll  # noqa

M = midi
CYCLES = 3

# ================================================================ the day theme: noir swing
BPM = 116
SPB = 60 / BPM
BARS = 16
LB = BARS * 4
SW = 2 / 3  # swung eighth: the off-beat lands two thirds through the beat

CH = ['Dm', 'Dm', 'Gm', 'Gm', 'Bb7', 'A7', 'Dm', 'A7',
      'Dm', 'Dm/C', 'Bbmaj7', 'A7', 'Gm7', 'Em7b5|A7', 'Dm', 'Em7b5|A7']


def chord_at(bar, beat):
    s = CH[bar % BARS]
    if '|' in s:
        a, b = s.split('|')
        return a if beat < 2 else b
    return s


# muted trumpet: (beat, dur, note, vel)
LEAD = {
    0: [(0, .67, 'D5', 92), (.67, .33, 'E5', 84), (1, .67, 'F5', 96), (1.67, .33, 'E5', 84), (2, 1.5, 'D5', 94), (3.67, .33, 'C#5', 86)],
    1: [(0, 1, 'D5', 96), (1.67, .33, 'A4', 82), (2, .67, 'C5', 90), (2.67, .33, 'B4', 86), (3, 1, 'Bb4', 92)],
    2: [(0, .67, 'A4', 88), (.67, .33, 'Bb4', 84), (1, .67, 'D5', 94), (1.67, .33, 'G5', 100), (2, 2, 'F5', 96)],
    3: [(0, .67, 'E5', 90), (.67, .33, 'F5', 86), (1, .67, 'E5', 90), (1.67, .33, 'D5', 86), (2, 2, 'Bb4', 92)],
    4: [(0, .67, 'D5', 90), (.67, .33, 'F5', 88), (1, .67, 'Ab5', 100), (1.67, 1.33, 'G5', 98), (3, 1, 'F5', 92)],
    5: [(0, 1.5, 'E5', 96), (1.67, .33, 'C#5', 86), (2, .67, 'E5', 92), (2.67, .33, 'G5', 96), (3, 1, 'Bb5', 104)],
    6: [(0, 2, 'A5', 104), (2.67, .33, 'F5', 88), (3, .67, 'D5', 90), (3.67, .33, 'F5', 88)],
    7: [(0, 1, 'E5', 94), (1, .5, 'C#5', 88), (2, 1.75, 'A4', 90)],
    8: [(2, .67, 'A4', 86), (2.67, .33, 'D5', 90), (3, .67, 'F5', 94), (3.67, .33, 'A5', 98)],
    9: [(0, 1.5, 'F5', 98), (1.67, .33, 'E5', 86), (2, .67, 'D5', 90), (2.67, .33, 'E5', 86), (3, 1, 'C5', 90)],
    10: [(0, 2, 'D5', 94), (2, .67, 'F5', 92), (2.67, .33, 'A5', 98), (3, 1, 'G5', 94)],
    11: [(0, .67, 'G5', 96), (.67, .33, 'F5', 88), (1, .67, 'E5', 92), (1.67, .33, 'C#5', 88), (2, 2, 'E5', 96)],
    12: [(0, .67, 'Bb4', 88), (.67, .33, 'D5', 90), (1, .67, 'F5', 94), (1.67, .33, 'A5', 98), (2, 1.5, 'G5', 98)],
    13: [(0, .67, 'G5', 94), (.67, .33, 'Bb5', 100), (1, 1, 'G5', 96), (2, .67, 'C#5', 90), (2.67, .33, 'E5', 92), (3, 1, 'G5', 98)],
    14: [(0, 2.5, 'F5', 100), (3, .67, 'E5', 90), (3.67, .33, 'D5', 86)],
    15: [(0, 1, 'D5', 92), (1, .67, 'E5', 90), (1.67, .33, 'F5', 90), (2, .67, 'G5', 94), (2.67, .33, 'A5', 96), (3, 1, 'C#5', 92)],
}

# vibraphone answers in the gaps (B section)
VIB = {
    7: [(2.67, .33, 'A5', 70), (3, .33, 'C#6', 72), (3.33, .33, 'E6', 74), (3.67, .33, 'G6', 76)],
    8: [(0, .67, 'F6', 72), (.67, .33, 'E6', 66), (1, 1, 'D6', 70)],
    15: [(0, .67, 'A5', 64), (1, .67, 'G5', 62)],
}


def walking_bass(off):
    out = []
    for bar in range(BARS):
        b0 = off + bar * 4
        for beat in range(4):
            sym = chord_at(bar, beat)
            root, ivs, bpc = chord(sym)
            r = bass_note(sym, M('D2') - 2, M('C#3'))
            if beat == 3:
                nxt = bass_note(chord_at(bar + 1, 0), M('D2') - 2, M('C#3'))
                m = nxt + (1 if (bar % 2) else -1)  # chromatic approach, from above or below
            elif beat == 0:
                m = r
            elif beat == 1:
                m = r + ivs[1]
            else:
                m = r + ivs[2] if '|' not in CH[bar] else r
            out.append((b0 + beat, .9, m, 100 if beat == 0 else 88))
            if bar in (7, 15) and beat == 2:
                out.append((b0 + beat + SW, .3, m - 2, 70))  # a little skip into the turnaround
    return out


RIDE, PEDAL, KICK, STICK, SNARE, CRASH, TOML, TOMH = 51, 44, 36, 37, 38, 49, 45, 50


def drums(off):
    kit = []
    for bar in range(BARS):
        b0 = off + bar * 4
        for beat in range(4):
            kit.append((b0 + beat, .25, RIDE, 84 if beat in (1, 3) else 72))
            if beat in (1, 3):
                kit.append((b0 + beat + SW, .25, RIDE, 62))
                kit.append((b0 + beat, .25, PEDAL, 64))
            kit.append((b0 + beat, .25, KICK, 46))  # feathered
            if beat == 3 and bar < 8:
                kit.append((b0 + beat, .25, STICK, 70))
        if bar >= 8:
            kit.append((b0 + 1 + SW, .25, SNARE, 42))  # ghost comping
            kit.append((b0 + 3 + SW, .25, SNARE, 50))
        if bar in (7, 15):
            for t, n, v in [(2 + SW, SNARE, 70), (3, TOMH, 78), (3 + SW, TOML, 84)]:
                kit.append((b0 + t, .25, n, v))
        if bar in (0, 8):
            kit.append((b0, 1, CRASH, 70))
    return kit


def piano(off):
    """Rootless comping, Charleston rhythm (1, and-of-2)."""
    out = []
    for bar in range(BARS):
        b0 = off + bar * 4
        hits = [(0, .5), (1 + SW, .4)] if bar < 8 else [(0, .5), (1 + SW, .4), (3 + SW, .3)]
        for t, du in hits:
            sym = chord_at(bar, int(t))
            for m in voicing(sym, 60, 4):
                out.append((b0 + t, du, m, 64 if t else 70))
    return out


def sax(off):
    """Tenor sax pads the B section with guide tones."""
    out = []
    for bar in range(8, BARS):
        b0 = off + bar * 4
        s = CH[bar]
        halves = s.split('|') if '|' in s else [s]
        du = 4 / len(halves)
        for k, sym in enumerate(halves):
            for m in voicing(sym, 56, 2):
                out.append((b0 + k * du, du - .1, m, 62))
    return out


def mono_pan(st, pan):
    m = st.mean(axis=0)
    th = (pan + 1) * np.pi / 4
    return np.stack([m * np.cos(th), m * np.sin(th)])


def fit(x, n):
    out = np.zeros((2, n))
    k = min(n, x.shape[1])
    out[:, :k] = x[:, :k]
    return out


def theme():
    lead, vib = [], []
    for bar in range(BARS):
        b0 = bar * 4
        lead += [(b0 + t, d, M(m), v) for t, d, m, v in LEAD.get(bar, [])]
        vib += [(b0 + t, d, M(m), v) for t, d, m, v in VIB.get(bar, [])]
    cyc = int(round(LB * SPB * SR))
    n = (CYCLES - 1) * cyc + int((LB * SPB + 4) * SR)
    T = lambda x: fit(tile(x, cyc, CYCLES), n)
    stems = [
        # (notes, program, pan, level dB, reverb send)
        (lead, 59, -0.1, -21.0, .32),       # muted trumpet
        (vib, 11, 0.45, -29.0, .4),         # vibraphone
        (walking_bass(0), 32, 0.05, -21.5, .06),  # upright bass
        (piano(0), 0, 0.3, -27.0, .25),     # piano
        (sax(0), 66, -0.4, -29.5, .35),     # tenor sax
    ]
    dry = np.zeros((2, n))
    send = np.zeros((2, n))
    for ch, (notes, prog, pan, lvl, rv) in enumerate(stems):
        st = T(gm_stem(notes, prog, bpm=BPM, length_beats=LB, channel=ch))
        if prog == 32:
            st = filt(filt(st, 'lowshelf', 110, 0.7, 2.5), 'lp', 3500)
        else:
            st = filt(st, 'hp', 110)
        x = mono_pan(st, pan)
        x = x * 10 ** ((lvl - rms_db(x[:, : int(n * 0.9)])) / 20)
        dry += x
        send += x * rv
    kit = T(gm_stem(drums(0), 40, bpm=BPM, length_beats=LB, channel=9))  # brush kit
    kit = kit * 10 ** ((-24.5 - rms_db(kit)) / 20)
    dry += kit
    send += kit * 0.15
    x = dry + reverb(send, seconds=1.9, predelay=0.025, damp=5500) * 0.55
    loop_s = LB * SPB
    x = master(x, -17.5)
    report(x, loop_s, 'mafia-theme')
    return export_loop(x, loop_s, 'mafia-theme')


# ================================================================ the night loop
def crickets(n, seed=3):
    """A field of crickets: little bursts of chirps, each cricket at its own pitch and pace."""
    rng = np.random.default_rng(seed)
    out = np.zeros((2, n))
    t_all = np.arange(n) / SR
    for c in range(5):
        f = rng.uniform(4200, 5600)
        pan = rng.uniform(-0.8, 0.8)
        th = (pan + 1) * np.pi / 4
        gain = rng.uniform(0.25, 0.6)
        t = rng.uniform(0, 1.5)
        while t < n / SR - 0.5:
            for k in range(3):  # chirp-chirp-chirp
                a = int((t + k * 0.055) * SR)
                L = int(0.035 * SR)
                if a + L >= n:
                    break
                tt = np.arange(L) / SR
                pulse = np.sin(2 * np.pi * f * tt) * np.sin(np.pi * tt / 0.035) ** 2
                pulse *= 1 + 0.6 * np.sin(2 * np.pi * 330 * tt)  # the wings' rattle
                out[0, a:a + L] += pulse * gain * np.cos(th)
                out[1, a:a + L] += pulse * gain * np.sin(th)
            t += rng.uniform(0.9, 2.4)
    return out * 0.2 * (0.8 + 0.2 * np.sin(2 * np.pi * t_all / 7.3))


def wind(n, seed=5):
    x = noise(n, seed)
    out = np.zeros(n)
    seg = 4096
    t = np.arange(n) / SR
    for i in range(0, n, seg):
        k = i / SR
        out[i:i + seg] = filt(x[i:i + seg], 'bp', 380 + 220 * np.sin(2 * np.pi * k / 11), 0.9)
    env = 0.55 + 0.45 * np.sin(2 * np.pi * t / 16 + 1) ** 2
    return np.stack([out * env, np.roll(out, 900) * env])


def night():
    bpm = 60
    spb = 60 / bpm
    bars = 8
    lb = bars * 4
    prog = ['Dm', 'Dm', 'Bbmaj7', 'Bbmaj7', 'Gm', 'Gm', 'A7b9', 'A7b9']
    P = {k: [] for k in ('trem', 'pizz', 'cel', 'low')}
    for bar in range(bars):
        b0 = bar * 4
        sym = prog[bar]
        if bar % 2 == 0:
            for m in voicing(sym, 52, 3):
                P['trem'].append((b0, 8, m, 40 + 3 * (bar // 2)))
            P['low'].append((b0, 8, bass_note(sym, M('D2'), M('C#3')), 46))
        for beat in (0, 2):
            P['pizz'].append((b0 + beat, .5, bass_note(sym, M('D2'), M('C#3')) + (0 if beat == 0 else 7), 70 if beat == 0 else 56))
    # music box: a slow, lonely tune (original), answered by its echo
    tune = [(0, 'A5'), (1, 'D6'), (1.5, 'F6'), (2, 'E6'), (3, 'D6'),
            (6, 'C#6'), (7, 'A5'),
            (8, 'F6'), (9, 'D6'), (10, 'A5'), (11, 'Bb5'),
            (16, 'G5'), (17, 'Bb5'), (18, 'D6'), (19, 'G6'), (20, 'F6'), (22, 'E6'),
            (24, 'C#6'), (25, 'E6'), (26, 'G6'), (27, 'Bb6'), (28, 'A6')]
    for beat, m in tune:
        P['cel'].append((beat, 1.5, M(m), 60))
    cyc = int(round(lb * spb * SR))
    n = (CYCLES - 1) * cyc + int((lb * spb + 5) * SR)
    T = lambda x: fit(tile(x, cyc, CYCLES), n)
    trem = T(gm_stem(P['trem'], 44, bpm=bpm, length_beats=lb, channel=0))
    pizz = T(gm_stem(P['pizz'], 45, bpm=bpm, length_beats=lb, channel=1))
    cel = T(gm_stem(P['cel'], 8, bpm=bpm, length_beats=lb, channel=2))
    low = T(gm_stem(P['low'], 42, bpm=bpm, length_beats=lb, channel=3))
    trem = filt(trem, 'lp', 2200) * 10 ** ((-25 - rms_db(trem)) / 20)
    pizz = mono_pan(pizz, -0.25) * 10 ** ((-26 - rms_db(pizz)) / 20)
    low = mono_pan(low, 0.1) * 10 ** ((-28 - rms_db(low)) / 20)
    cel = mono_pan(cel, 0.3)
    cel = delay(cel, spb * 0.75, fb=0.4, mix=0.35, lp=3500)
    cel = cel * 10 ** ((-26 - rms_db(cel)) / 20)
    # crickets and wind: made for one cycle, then tiled like everything else so the loop is seamless
    n1 = int((lb * spb + 5) * SR)
    edge = int(1.0 * SR)
    nature = crickets(cyc + edge) + 0.06 * wind(cyc + edge)
    env = np.ones(cyc + edge)
    env[:edge] = np.linspace(0, 1, edge)
    env[cyc:] = np.linspace(1, 0, edge)
    # each cycle's tail crossfades into the next cycle's start, so the loop has no seam
    nat = T(fit(nature * env, n1))
    nat = filt(nat, 'hp', 150) * 10 ** ((-31 - rms_db(nat)) / 20)
    sub = Bus(n1)
    for b in range(0, lb, 8):
        sym = prog[(b // 4) % bars]
        f = bass_note(sym, M('D1'), M('C#2'))
        sub.add(synth_note('sine', f, 8 * spb - 0.1, 1.0, a=1.0, d=1, s=1, r=1.0, cut=None), b * spb)
    sx = T(sub.x)
    sx = sx * 10 ** ((-29 - rms_db(sx)) / 20)
    dry = trem + pizz + low + cel + nat + sx
    send = trem * .45 + pizz * .3 + low * .3 + cel * .55
    x = dry + reverb(send, seconds=3.4, predelay=0.03, damp=3800) * 0.65
    loop_s = lb * spb
    x = master(x, -20)
    report(x, loop_s, 'mafia-night')
    return export_loop(x, loop_s, 'mafia-night')


# ================================================================ sound effects
SB = 60 / 90  # the effects are written at 90 BPM


def gm(notes, program, beats=6, channel=0, gain_db=0.0, bend=2):
    ns = [(t, d, M(m) if isinstance(m, str) else m, *rest) for t, d, m, *rest in notes]
    return gm_stem(ns, program, bpm=90, length_beats=beats, channel=channel, bend_range=bend, gain_db=gain_db)


def kit(hits, beats=6, gain_db=0.0, program=0):
    return gm_stem([(b, 0.5, n, v) for b, n, v in hits], program, bpm=90, length_beats=beats, channel=9, gain_db=gain_db)


def gong(f=55.0, dur=4.0, seed=2):
    """A deep tam-tam: inharmonic partials that bloom, then a long shimmer."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    rng = np.random.default_rng(seed)
    for k, r in enumerate([1, 1.52, 2.03, 2.74, 3.41, 4.18, 5.03, 6.2, 7.4]):
        bloom = np.minimum(1, t / (0.02 + 0.05 * k))
        x += np.sin(2 * np.pi * f * r * t * (1 + 0.002 * np.sin(2 * np.pi * 0.7 * t)) + rng.uniform(0, 6)) * bloom * np.exp(-t / (dur * (0.5 - 0.04 * k))) / (1 + 0.4 * k)
    x += filt(noise(n, seed), 'bp', 900, 0.7) * np.exp(-t / 0.6) * 0.15
    return x * np.minimum(1, t / 0.003)


def owl(seed=0):
    """'Hoo… hoo-hoo': a soft breathy owl call."""
    out = np.zeros(int(1.6 * SR))
    for at, dur, f in [(0.0, 0.42, 410), (0.62, 0.2, 395), (0.88, 0.48, 380)]:
        n = int(dur * SR)
        t = np.arange(n) / SR
        fr = f * (1 + 0.04 * np.sin(np.pi * t / dur)) * (1 - 0.05 * t / dur)
        ph = 2 * np.pi * np.cumsum(fr) / SR
        tone = np.sin(ph) + 0.15 * np.sin(2 * ph)
        breath = filt(noise(n, seed + int(f)), 'bp', f * 2, 2.0) * 0.25
        env = np.sin(np.pi * t / dur) ** 1.4
        a = int(at * SR)
        out[a:a + n] += (tone + breath) * env
    return out


def birds(dur=1.8, seed=4):
    """Morning birds: quick chirps that sweep up and down."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    out = np.zeros((2, n))
    t = 0.05
    while t < dur - 0.3:
        L = rng.uniform(0.05, 0.12)
        k = int(L * SR)
        tt = np.arange(k) / SR
        f0, f1 = rng.uniform(2500, 3600), rng.uniform(3800, 5200)
        if rng.uniform() < 0.5:
            f0, f1 = f1, f0
        fr = f0 + (f1 - f0) * tt / L
        x = np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.sin(np.pi * tt / L) ** 2
        pan = rng.uniform(-0.7, 0.7)
        th = (pan + 1) * np.pi / 4
        a = int(t * SR)
        out[0, a:a + k] += x * np.cos(th)
        out[1, a:a + k] += x * np.sin(th)
        t += rng.uniform(0.07, 0.25)
    return out * 0.35


def knock(vel=1.0, seed=0):
    """A wooden gavel on its block."""
    n = int(0.25 * SR)
    t = np.arange(n) / SR
    body = np.sin(2 * np.pi * 180 * t * (1 + 0.3 * np.exp(-t / 0.01))) * np.exp(-t / 0.05)
    wood_ = filt(noise(n, seed), 'bp', 1100, 2.5) * np.exp(-t / 0.025)
    click = filt(noise(n, seed + 1), 'hp', 3000) * np.exp(-t / 0.003)
    return np.tanh((body + 1.2 * wood_ + 0.5 * click) * 1.5) * vel


def thunder(dur=3.5, seed=9):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = noise(n, seed)
    rumble = filt(filt(x, 'lp', 160), 'lp', 160) * 6
    crack = filt(x, 'bp', 1400, 0.5) * np.exp(-t / 0.15)
    env = np.minimum(1, t / 0.05) * np.exp(-t / 1.2) * (1 + 0.5 * np.sin(2 * np.pi * 3 * t) ** 2)
    return (rumble + crack) * env


def fire(dur=1.4, seed=6):
    """A burst of flame: a noise roar with crackles."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    roar = filt(noise(n, seed), 'lp', 900) * np.minimum(1, t / 0.08) * np.exp(-t / 0.6) * 2
    cr = np.zeros(n)
    for _ in range(40):
        a = rng.integers(0, n - 400)
        cr[a:a + 200] += filt(noise(200, int(a)), 'hp', 2500) * np.exp(-np.arange(200) / 30)
    return roar + cr * np.exp(-t / 0.8) * 0.6


def s_roles():
    """Roles are dealt: a harp sweeps down into a low, mysterious string chord."""
    harp = gm([(i * 0.09, 1.5, m, 90 - i * 2) for i, m in enumerate(['D7', 'A6', 'F6', 'D6', 'A5', 'F5', 'D5', 'A4', 'F4', 'D4'])], 46, beats=6)
    strings = gm([(0.9, 3, 'D3', 80), (0.9, 3, 'A3', 74), (0.9, 3, 'F4', 70), (0.9, 3, 'C#4', 60)], 49, beats=6, channel=1)
    x = place(int(4.0 * SR), (harp, 0, 0.9), (strings, 0, 0.6), (shimmer(1.5, 11), 0.0, 0.08))
    return finish(x, 'mafia-roles', -2.0, room=0.5, room_secs=2.2)


def s_night():
    """Night falls: a deep gong, then an owl in the dark."""
    g = gong(49.0, 4.5)
    o = owl()
    x = place(int(4.6 * SR), (g, 0, 0.9), (o, 1.1, 0.35, -0.4))
    return finish(x, 'mafia-night', -2.0, room=0.55, room_secs=2.8)


def s_dawn():
    """Morning: birds, and a horn call rising in D major."""
    horn = gm([(0, .5, 'A3', 84), (.5, .5, 'D4', 90), (1, .5, 'F#4', 94), (1.5, 2.2, 'A4', 100)], 60, beats=6)
    low = gm([(1.5, 2.2, 'D3', 70), (1.5, 2.2, 'A3', 64), (1.5, 2.2, 'F#3', 62)], 48, beats=6, channel=1)
    bell_ = add(bell(M('D6'), 0.1, 0.4, ratio=3.0, index=1.0, decay=1.4), bell(M('A6'), 0.1, 0.3, ratio=3.0, index=0.8, decay=1.2))
    x = place(int(4.2 * SR), (birds(2.6), 0.0, 0.7), (horn, 0.15, 0.9), (low, 0.15, 0.55), (bell_, 0.15 + 1.5 * SB, 0.35))
    return finish(x, 'mafia-dawn', -2.0, room=0.45, room_secs=2.0)


def s_kill():
    """Someone was taken: 'dun… dun… DUNNN' in low brass and timpani."""
    brass_ = gm([(0, .45, 'D3', 104), (0, .45, 'D2', 100), (1, .45, 'F3', 108), (1, .45, 'F2', 104),
                 (2, 2.5, 'C#3', 118), (2, 2.5, 'C#2', 112), (2, 2.5, 'G3', 110)], 57, beats=6)
    tuba = gm([(0, .45, 'D1', 100), (1, .45, 'F1', 104), (2, 2.5, 'C#1', 116)], 58, beats=6, channel=1)
    timp = gm([(0, .6, 'D2', 110), (1, .6, 'F2', 112), (2, 2.0, 'A1', 124)], 47, beats=6, channel=2)
    hits = kit([(2, 49, 96), (2, 36, 110)], beats=6)
    x = place(int(4.0 * SR), (brass_, 0, 0.9), (tuba, 0, 0.6), (timp, 0, 0.8), (hits, 0, 0.35))
    return finish(x, 'mafia-kill', -1.5, room=0.4, room_secs=2.0)


def s_saved():
    """The Doctor saved them: a harp sweeps up into a warm choir chord."""
    harp = gm([(i * 0.08, 1.6, m, 80 + i * 2) for i, m in enumerate(['D4', 'F#4', 'A4', 'D5', 'F#5', 'A5', 'D6', 'F#6', 'A6'])], 46, beats=6)
    choir = gm([(0.75, 2.6, 'D4', 84), (0.75, 2.6, 'F#4', 80), (0.75, 2.6, 'A4', 80), (0.75, 2.6, 'D5', 84)], 52, beats=6, channel=1)
    x = place(int(4.2 * SR), (harp, 0, 0.9), (choir, 0, 0.6), (shimmer(1.6, 3), 0.75 * SB, 0.08))
    return finish(x, 'mafia-saved', -2.0, room=0.55, room_secs=2.4)


def s_quiet():
    """A quiet night: nobody was targeted. Two soft bells."""
    b = add(bell(M('A5'), 0.1, 0.5, ratio=3.0, index=0.9, decay=1.6), np.pad(bell(M('D6'), 0.1, 0.45, ratio=3.0, index=0.9, decay=1.8), (int(0.35 * SR), 0)))
    x = place(int(3.0 * SR), (b, 0, 0.8))
    return finish(x, 'mafia-quiet', -4.0, room=0.5, room_secs=2.0)


def s_twist():
    """A twist card flips: a whoosh and a celesta sparkle."""
    cel = gm([(i * 0.12, 1.2, m, 90) for i, m in enumerate(['A5', 'C#6', 'E6', 'G6', 'Bb6', 'D7'])], 8, beats=4)
    x = place(int(2.6 * SR), (whoosh(0.3, 400, 7000, 5), 0, 0.45), (cel, 0.18, 0.9), (shimmer(1.4, 6), 0.2, 0.1))
    return finish(x, 'mafia-twist', -2.0, room=0.4, room_secs=1.6)


def s_vote():
    """Time to vote: three raps of the gavel."""
    x = place(int(1.6 * SR), (knock(0.9, 1), 0.0, 1.0), (knock(0.9, 2), 0.32, 1.0), (knock(1.0, 3), 0.64, 1.1))
    return finish(x, 'mafia-vote', -2.0, room=0.3, room_secs=1.2)


def s_out():
    """Voted out: a church-organ chord over a gong."""
    org = gm([(0, 2.6, 'D3', 100), (0, 2.6, 'A3', 96), (0, 2.6, 'D4', 96), (0, 2.6, 'F4', 92), (0, 2.6, 'A4', 92)], 19, beats=6)
    x = place(int(4.6 * SR), (org, 0.05, 0.75), (gong(55.0, 4.0, 7), 0.0, 0.5))
    return finish(x, 'mafia-out', -1.5, room=0.6, room_secs=2.8)


def s_spared():
    """Second chance: bells ring out and the crowd gasps (with relief)."""
    bells = gm([(0, 1.5, 'D5', 96), (.33, 1.5, 'F#5', 96), (.67, 1.5, 'A5', 98), (1, 2, 'D6', 104)], 14, beats=6)
    harp = gm([(i * 0.07, 1.4, m, 80) for i, m in enumerate(['A4', 'D5', 'F#5', 'A5', 'D6', 'F#6'])], 46, beats=6, channel=1)
    x = place(int(3.6 * SR), (bells, 0, 0.7), (harp, 0, 0.6), (applause(2.2, people=18, seed=12, rise=0.2), 0.6, 0.25))
    return finish(x, 'mafia-spared', -2.0, room=0.45, room_secs=2.0)


def s_nobody():
    """Nobody voted out: a shrug from the bass clarinet."""
    cl = gm([(0, .5, 'A2', 90), (.6, 1.4, 'D2', 92, .5)], 71, beats=4, bend=3)
    x = place(int(2.4 * SR), (cl, 0, 1.0))
    return finish(x, 'mafia-nobody', -3.0, room=0.35, room_secs=1.4)


def s_revenge():
    """Revenge: a burst of flame and a low brass stab."""
    stab = gm([(0.5, 1.6, 'D2', 120), (0.5, 1.6, 'G#2', 116), (0.5, 1.6, 'D3', 116)], 61, beats=4)
    x = place(int(3.0 * SR), (fire(1.6), 0, 0.6), (stab, 0, 0.8), (kit([(0.5, 49, 110), (0.5, 36, 120)], beats=4), 0, 0.4))
    return finish(x, 'mafia-revenge', -1.5, room=0.4, room_secs=1.8)


def s_jester():
    """The Jester wins: a slide whistle and a cheeky circus oom-pah."""
    n = int(0.6 * SR)
    t = np.arange(n) / SR
    slide = np.sin(2 * np.pi * np.cumsum(700 + 1400 * (t / 0.6) ** 1.5) / SR) * np.sin(np.pi * t / 0.6) ** 0.5 * 0.6
    tune = [(0, 'D5'), (.5, 'F#5'), (1, 'A5'), (1.5, 'F#5'), (2, 'G5'), (2.5, 'E5'), (3, 'D5')]
    cal = gm([(1 + b, .45, m, 100) for b, m in tune], 82, beats=6)
    oom = gm([(1 + b, .3, 'D2' if b % 2 == 0 else 'A2', 96) for b in range(4)], 58, beats=6, channel=1)
    x = place(int(4.4 * SR), (slide, 0, 0.8), (cal, 0, 0.55), (oom, 0, 0.55), (applause(2.4, people=20, seed=3), 1.6, 0.25))
    return finish(x, 'mafia-jester', -1.5, room=0.3, room_secs=1.4)


def s_townwin():
    """The town wins: a bright brass fanfare in D major and the room cheering."""
    tpt = gm([(0, .33, 'A4', 104), (.33, .33, 'D5', 108), (.67, .33, 'F#5', 110), (1, 1, 'A5', 116), (2, .5, 'F#5', 108), (2.5, 2, 'D6', 120)], 56, beats=6)
    tbn = gm([(1, 1, 'D3', 104), (1, 1, 'A3', 100), (2.5, 2, 'D3', 110), (2.5, 2, 'F#3', 104), (2.5, 2, 'A3', 104)], 57, beats=6, channel=1)
    hits = kit([(1, 49, 100), (1, 36, 110), (2.5, 49, 110), (2.5, 36, 116)] + roll(1.5, 1, 38, 60, 100), beats=6, program=0)
    x = place(int(5.5 * SR), (tpt, 0, 0.8), (tbn, 0, 0.6), (hits, 0, 0.45), (applause(4.0, people=26, seed=9), 1.0, 0.4), (whistle(0.5, 2000, 3000, 2), 2.2, 0.12))
    return finish(x, 'mafia-townwin', -1.5, room=0.35, room_secs=1.8)


def s_mafiawin():
    """The Mafia win: thunder, and a sinister organ and low brass sinking down."""
    org = gm([(0.5, 3.5, 'D3', 104), (0.5, 3.5, 'F3', 100), (0.5, 3.5, 'Ab3', 100), (0.5, 3.5, 'C#4', 96)], 19, beats=6)
    low = gm([(0, 1, 'A2', 108), (1, 1, 'Ab2', 110), (2, 3, 'D2', 120)], 58, beats=6, channel=1)
    x = place(int(5.5 * SR), (thunder(3.8), 0, 0.5), (org, 0, 0.7), (low, 0, 0.7))
    return finish(x, 'mafia-mafiawin', -1.5, room=0.5, room_secs=2.6)


SOUNDS = [s_roles, s_night, s_dawn, s_kill, s_saved, s_quiet, s_twist, s_vote, s_out, s_spared, s_nobody, s_revenge, s_jester, s_townwin, s_mafiawin]

if __name__ == '__main__':
    import sys
    which = sys.argv[1:] or ['theme', 'night', 'sfx']
    for w in which:
        if w == 'sfx':
            for f in SOUNDS:
                f()
                print('sfx', f.__name__)
        else:
            print(globals()[w]())
