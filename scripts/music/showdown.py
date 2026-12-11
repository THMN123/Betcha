"""Survey Showdown: an original brassy game-show theme (135 BPM, concert C), an intro sting,
and a slow, dark loop for the Lightning round. All melodies and harmony are original."""
import numpy as np
from synth import *  # noqa

BPM = 135
SPB = 60 / BPM
BARS = 16
LOOP_BEATS = BARS * 4
CYCLES = 3

# ---------------------------------------------------------------- harmony
CH = ['C', 'Eb', 'F', 'G7', 'C', 'Eb', 'F|G', 'C',
      'Am', 'Am/G', 'F', 'E7', 'Am', 'D7', 'Dm7|G7', 'G7']


def halves(bar):
    s = CH[bar]
    return s.split('|') if '|' in s else [s, s]


def chord_at(bar, beat):
    h = halves(bar)
    return h[0] if beat < 2 else h[1]


# ---------------------------------------------------------------- trumpet lead (bar, beat, dur, note, vel, fall)
TPT = {
    0: [(0, .5, 'G4', 96), (.5, .5, 'C5', 100), (1, .5, 'E5', 104), (1.5, 1, 'G5', 114), (2.5, .5, 'E5', 100)],
    1: [(0, 2, 'G5', 108, .6)],
    2: [(0, .5, 'A5', 104), (.5, .5, 'G5', 98), (1, .5, 'F5', 98), (1.5, 1, 'A5', 108), (2.5, .5, 'C6', 116), (3, 1, 'A5', 104)],
    3: [(0, 1, 'B5', 110), (1, .5, 'A5', 100), (1.5, .5, 'G5', 100), (2, .5, 'F5', 98), (2.5, 1.5, 'D5', 100)],
    4: [(0, .5, 'G4', 96), (.5, .5, 'C5', 100), (1, .5, 'E5', 104), (1.5, 1, 'G5', 114), (2.5, .5, 'A5', 104), (3, .5, 'G5', 100), (3.5, .5, 'E5', 98)],
    5: [(0, 1, 'Bb5', 112), (1, .5, 'G5', 100), (1.5, 1.5, 'Eb5', 104, .6)],
    6: [(0, .5, 'F5', 100), (.5, .5, 'A5', 104), (1, 1, 'C6', 114), (2, .5, 'B5', 104), (2.5, 1, 'D6', 118), (3.5, .5, 'B5', 104)],
    7: [(0, 2.25, 'C6', 120, .5)],
    9: [(.5, .5, 'E5', 100), (1, .5, 'A5', 104), (1.5, 1, 'C6', 114), (2.5, .5, 'B5', 104), (3, 1, 'A5', 106)],
    11: [(0, 1, 'G#5', 108), (1, .5, 'B5', 104), (1.5, 1, 'D6', 116), (2.5, .5, 'B5', 104), (3, .5, 'G#5', 100), (3.5, .5, 'E5', 98)],
    12: [(0, .5, 'A5', 106), (.5, .5, 'E5', 100), (1, .5, 'A5', 106), (1.5, 1.5, 'C6', 118), (3, 1, 'B5', 108)],
    13: [(0, .5, 'A5', 104), (.5, .5, 'F#5', 100), (1, .5, 'D5', 98), (1.5, 1, 'F#5', 106), (2.5, .5, 'A5', 106), (3, 1, 'C6', 114)],
    14: [(0, .5, 'C6', 112), (.5, .5, 'A5', 104), (1, 1, 'F5', 104), (2, .5, 'D6', 116), (2.5, .5, 'B5', 106), (3, 1, 'G5', 104)],
    15: [(0, .4, 'F5', 116), (.75, .25, 'F5', 110), (1.5, .6, 'G5', 122)],
}

# Trombone/horn calls in the B section: (beat, dur, tbn1, tbn2)
CALLS = {
    8: [(0, .5, 'A3', 'E3'), (.5, .5, 'C4', 'A3'), (1, 1, 'E4', 'C4'), (2, .5, 'D4', 'B3'), (2.5, .5, 'C4', 'A3'), (3, 1, 'A3', 'E3')],
    10: [(0, .5, 'F3', 'C3'), (.5, .5, 'A3', 'F3'), (1, 1, 'C4', 'A3'), (2, .5, 'E4', 'C4'), (2.5, .5, 'C4', 'A3'), (3, 1, 'A3', 'F3')],
}

# Section backings: (beat, dur, vel) chord hits/pads for tbn2/tbn1/horn
BACK = {
    0: [(0, .4, 104), (3, .4, 96), (3.5, .45, 104)],
    1: [(2, .4, 100), (2.5, .4, 100), (3.5, .5, 108)],
    2: [(0, 4, 62)],
    3: [(0, 2, 70), (3.5, .45, 104)],
    4: [(0, .4, 100), (1.5, .4, 96)],
    5: [(2, .4, 100), (2.5, .4, 100), (3.5, .5, 108)],
    6: [(0, 2, 70), (2, 2, 76)],
    7: [(0, 1.5, 108)],
    9: [(0, 4, 58)],
    11: [(0, 4, 64)],
    12: [(0, .4, 104), (1.5, .4, 100)],
    13: [(0, .4, 104), (1.5, .4, 100), (3, 1, 72)],
    14: [(0, 2, 72), (2, 2, 78)],
    15: [(0, .4, 114), (.75, .25, 108), (1.5, .6, 118)],
}
# Trombone runs: bar 8 lead-in to the B section, bar 16 lead-back to the top
RUNS = {
    7: [(2, .5, 'C4'), (2.5, .5, 'E4'), (3, .5, 'G4'), (3.5, .5, 'Bb4')],
    15: [(2.5, .5, 'D4'), (3, .33, 'F4'), (3.33, .33, 'G4'), (3.67, .33, 'B4')],
}


def brass_parts(offset_beats):
    tpt, tb1, tb2, hn = [], [], [], []
    for bar in range(BARS):
        b0 = offset_beats + bar * 4
        for n in TPT.get(bar, []):
            beat, du, m, v = n[:4]
            fall = n[4] if len(n) > 4 else 0
            tpt.append((b0 + beat, du, midi(m), v, fall))
        for beat, du, v in BACK.get(bar, []):
            lo, mid, hi = voicing(chord_at(bar, beat), 57, 3)
            tb2.append((b0 + beat, du, lo, v - 6))
            tb1.append((b0 + beat, du, mid, v - 2))
            hn.append((b0 + beat, du, hi + 12 if hi < 60 else hi, v - 8))
        for beat, du, a, b in CALLS.get(bar, []):
            tb1.append((b0 + beat, du, midi(a), 104))
            tb2.append((b0 + beat, du, midi(b), 98))
            hn.append((b0 + beat, du, midi(a) + 12, 92))
        for beat, du, m in RUNS.get(bar, []):
            tb1.append((b0 + beat, du, midi(m), 102))
            tb2.append((b0 + beat, du, midi(m) - 12, 96))
    # The run at the end of bar 16 lands on a C hit at the top of the loop.
    tb1.append((offset_beats, .5, midi('C4'), 108))
    tb2.append((offset_beats, .5, midi('C3'), 102))
    return tpt, tb1, tb2, hn


def bass_part(offset_beats):
    out = []
    for bar in range(BARS):
        b0 = offset_beats + bar * 4
        for beat in range(4):
            sym = chord_at(bar, beat)
            r = bass_note(sym)
            root, ivs, _ = chord(sym)
            fifth = r + 7
            pat = [r, fifth, r + 12, fifth]
            m = pat[beat]
            out.append((b0 + beat, .7, m, 108 if beat in (0, 2) else 96))
        # chromatic approach into the next bar's root on the "and" of 4
        nxt = bass_note(chord_at((bar + 1) % BARS, 0))
        if bar % 2 == 1:
            out[-1] = (b0 + 3, .45, out[-1][2], 96)
            out.append((b0 + 3.5, .45, nxt - 1, 92))
    return out


KICK, SNARE, CLAP, HH, OHH, TAMB, CRASH, TOMH, TOMM, TOML = 36, 38, 39, 42, 46, 54, 49, 50, 47, 43


def drum_part(offset_beats):
    kit, tamb = [], []
    for bar in range(BARS):
        b0 = offset_beats + bar * 4
        fill = bar in (7, 15)
        for beat in range(4):
            kit.append((b0 + beat, .25, KICK, 112 if beat == 0 else 104))
            if beat in (1, 3):
                kit.append((b0 + beat, .25, SNARE, 108))
                if bar >= 8:
                    kit.append((b0 + beat, .25, CLAP, 74))
            for e in (0, .5):
                t = beat + e
                tamb.append((b0 + t, .25, TAMB, 92 if e else 54))
                if e and not (fill and beat >= 2):
                    open_ = beat == 3 and bar % 2 == 1
                    kit.append((b0 + t, .25, OHH if open_ else HH, 86 if open_ else 82))
        if bar in (0, 8):
            kit.append((b0, 1, CRASH, 100))
        if bar == 7:
            for k, (t, n) in enumerate([(3, SNARE), (3.25, SNARE), (3.5, TOMH), (3.75, TOMM)]):
                kit.append((b0 + t, .25, n, 90 + 6 * k))
        if bar == 15:
            seq = [SNARE, SNARE, SNARE, SNARE, TOMH, TOMH, TOMM, TOMM, TOML, TOML]
            for k, n in enumerate(seq):
                kit.append((b0 + 1.5 + .25 * k, .25, n, 84 + 3 * k))
    return kit, tamb


def mono_pan(st, pan):
    m = st.mean(axis=0)
    th = (pan + 1) * np.pi / 4
    return np.stack([m * np.cos(th), m * np.sin(th)])


def fit(x, n):
    out = np.zeros((2, n))
    k = min(n, x.shape[1])
    out[:, :k] = x[:, :k]
    return out


def mix_brass_band(parts, total_beats, bpm, extra=None, levels=None, cycles=1):
    """parts: dict of note lists (one cycle). Renders the GM stems, tiles them `cycles` times
    (sample-exact, for loops), sets levels, pans, adds hall reverb."""
    cyc = int(round(total_beats * 60 / bpm * SR))
    n = (cycles - 1) * cyc + int((total_beats * 60 / bpm + 4) * SR)
    T = (lambda x: tile(x, cyc, cycles)) if cycles > 1 else (lambda x: x)
    L = levels or {}
    stems = {
        'tpt': (gm_stem(parts['tpt'], 56, bpm=bpm, length_beats=total_beats, channel=0, bend_range=5), -0.08, L.get('tpt', -19.5), .30),
        'tb1': (gm_stem(parts['tb1'], 57, bpm=bpm, length_beats=total_beats, channel=1), 0.38, L.get('tb1', -24.5), .30),
        'tb2': (gm_stem(parts['tb2'], 57, bpm=bpm, length_beats=total_beats, channel=2), 0.22, L.get('tb2', -25.5), .30),
        'hn': (gm_stem(parts['hn'], 60, bpm=bpm, length_beats=total_beats, channel=3), -0.42, L.get('hn', -26.5), .34),
        'bass': (gm_stem(parts['bass'], 33, bpm=bpm, length_beats=total_beats, channel=4), 0.0, L.get('bass', -21.0), .04),
    }
    kit = fit(T(gm_stem(parts['kit'], 0, bpm=bpm, length_beats=total_beats, channel=9)), n)
    tamb = fit(T(gm_stem(parts['tamb'], 0, bpm=bpm, length_beats=total_beats, channel=9)), n)
    dry = np.zeros((2, n))
    send = np.zeros((2, n))
    for name, (st, pan, lvl, rv) in stems.items():
        st = fit(T(st), n)
        if name in ('tpt', 'tb1', 'tb2', 'hn'):
            st = filt(st, 'highshelf', 4500, 0.7, 2.5)
            st = filt(st, 'hp', 90)
        if name == 'bass':
            st = filt(st, 'lowshelf', 120, 0.7, 2.0)
            st = filt(st, 'lp', 4000)
        x = mono_pan(st, pan)
        x = x * 10 ** ((lvl - rms_db(x[:, : int(n * 0.9)])) / 20)
        dry += x
        send += x * rv
    kit = kit * 10 ** ((L.get('kit', -19.0) - rms_db(kit)) / 20)
    tamb = mono_pan(tamb, 0.45)
    tamb = filt(tamb, 'hp', 3000) * 10 ** ((L.get('tamb', -29.0) - rms_db(filt(tamb, 'hp', 3000))) / 20)
    dry += kit + tamb
    send += kit * 0.12 + tamb * 0.1
    if extra is not None:
        dry += fit(extra, n)
    wet = reverb(send, seconds=1.7, predelay=0.02, damp=6500)
    return dry + wet * 0.55


def theme():
    parts = {k: [] for k in ('tpt', 'tb1', 'tb2', 'hn', 'bass', 'kit', 'tamb')}
    for c in range(1):
        off = c * LOOP_BEATS
        tpt, tb1, tb2, hn = brass_parts(off)
        parts['tpt'] += tpt
        parts['tb1'] += tb1
        parts['tb2'] += tb2
        parts['hn'] += hn
        parts['bass'] += bass_part(off)
        k, t = drum_part(off)
        parts['kit'] += k
        parts['tamb'] += t
    x = mix_brass_band(parts, LOOP_BEATS, BPM, cycles=CYCLES)
    loop_s = LOOP_BEATS * SPB
    x = master(x, -16.5)
    report(x, loop_s, 'showdown-theme')
    return export_loop(x, loop_s, 'showdown-theme')


def intro():
    """Two-bar fanfare, a bar of groove, then a hit and a drum lead-in, ending where the loop starts."""
    P = {k: [] for k in ('tpt', 'tb1', 'tb2', 'hn', 'bass', 'kit', 'tamb')}

    def hit(beat, du, sym, v, top=None):
        lo, mid, hi = voicing(sym, 57, 3)
        P['tb2'].append((beat, du, lo, v - 6))
        P['tb1'].append((beat, du, mid, v - 2))
        P['hn'].append((beat, du, hi + 12 if hi < 60 else hi, v - 8))
        if top:
            P['tpt'].append((beat, du, midi(top), v + 4))
        P['bass'].append((beat, min(du, 1.5), bass_note(sym), v))
        P['kit'].append((beat, .25, KICK, 116))
        P['kit'].append((beat, 1, CRASH, 104))

    hit(0, 1.75, 'C6', 112, 'G5')
    for k in range(8):  # snare roll building up
        P['kit'].append((2 + .25 * k, .25, SNARE, 50 + 8 * k))
    hit(4, .5, 'Eb', 108, 'G5')
    hit(5, .5, 'F', 110, 'A5')
    hit(6, 1.5, 'G7', 116, 'B5')
    for k, n in enumerate([SNARE, SNARE, TOMH, TOMM]):
        P['kit'].append((7 + .25 * k, .25, n, 96 + 4 * k))
    # bar 3: the groove kicks in under brass stabs
    for beat in range(4):
        b = 8 + beat
        P['kit'].append((b, .25, KICK, 108))
        if beat in (1, 3):
            P['kit'].append((b, .25, SNARE, 106))
        P['kit'].append((b + .5, .25, HH, 82))
        P['tamb'].append((b, .25, TAMB, 54))
        P['tamb'].append((b + .5, .25, TAMB, 92))
        r = bass_note('C')
        P['bass'].append((b, .7, [r, r + 7, r + 12, r + 7][beat], 104))
    for beat, du, v in [(0, .4, 108), (1.5, .4, 104), (3, .4, 104), (3.5, .45, 110)]:
        hit(8 + beat, du, 'C6', v)
    # bar 4: big hit, then drums lead back in
    hit(12, 1, 'G7', 118, 'B5')
    for k in range(8):
        P['kit'].append((14 + .25 * k, .25, SNARE if k < 6 else TOMH, 70 + 6 * k))
    total = 16
    x = mix_brass_band(P, total + 8, BPM)
    n = int((total * SPB + 2.5) * SR)
    x = x[:, :n]
    fade = np.ones(n)
    fade[-int(.4 * SR):] = np.linspace(1, 0, int(.4 * SR))
    x = master(x * fade, -16.5)
    report(x, None, 'showdown-intro')
    print('intro length to loop start (s):', total * SPB)
    return write_mp3(x, 'showdown-intro')


# ---------------------------------------------------------------- Lightning round: slow, dark loop
def lightning():
    bpm = 72
    spb = 60 / bpm
    bars = 8
    lb = bars * 4
    prog = ['Cm', 'Cm', 'Ab', 'Ab', 'Fm', 'Fm', 'G7b9', 'G7b9']
    P = {k: [] for k in ('trem', 'pad', 'low', 'vib')}
    for c in range(1):
        off = c * lb
        for bar in range(bars):
            b0 = off + bar * 4
            sym = prog[bar]
            if bar % 2 == 0:
                for m in voicing(sym, 50, 3):
                    P['trem'].append((b0, 8, m, 46))
                for m in voicing(sym, 62, 3):
                    P['pad'].append((b0, 8, m, 52))
                P['low'].append((b0, 8, bass_note(sym, midi('C2'), midi('B2')), 40 + 8 * (bar // 2)))
        # vibraphone motif: the theme's rising arpeggio, in minor and slowed right down
        motif = [(0, 'G4'), (1, 'C5'), (2, 'Eb5'), (3, 'G5'), (8, 'Ab4'), (9, 'C5'), (10, 'Eb5'), (11, 'Ab5'),
                 (16, 'F4'), (17, 'Ab4'), (18, 'C5'), (19, 'F5'), (24, 'G4'), (25, 'B4'), (26, 'D5'), (27, 'Ab5')]
        for beat, m in motif:
            P['vib'].append((off + beat, 2.5, midi(m), 58))
    cyc = int(round(lb * spb * SR))
    n = (CYCLES - 1) * cyc + int((lb * spb + 4) * SR)
    T = lambda x: fit(tile(x, cyc, CYCLES), n)
    trem = T(gm_stem(P['trem'], 44, bpm=bpm, length_beats=lb, channel=0))
    pad = T(gm_stem(P['pad'], 49, bpm=bpm, length_beats=lb, channel=1))
    low = T(gm_stem(P['low'], 60, bpm=bpm, length_beats=lb, channel=2))
    vib = T(gm_stem(P['vib'], 11, bpm=bpm, length_beats=lb, channel=3))
    trem = filt(trem, 'lp', 2500) * 10 ** ((-24 - rms_db(trem)) / 20)
    pad = filt(pad, 'lp', 3000) * 10 ** ((-27 - rms_db(pad)) / 20)
    low = mono_pan(low, -0.2) * 10 ** ((-27 - rms_db(low)) / 20)
    vib = mono_pan(vib, 0.25)
    vib = delay(vib, spb * 0.75, fb=0.45, mix=0.35, lp=3000)
    vib = vib * 10 ** ((-25 - rms_db(vib)) / 20)
    n1 = int((lb * spb + 4) * SR)
    beats = Bus(n1)
    sub = Bus(n1)
    for b in range(lb):
        t = b * spb
        # heartbeat: lub-dub on every beat
        beats.add(kick(0.9, tone=42, punch=0.4, decay=0.5, click=0.1), t)
        beats.add(kick(0.55, tone=40, punch=0.3, decay=0.4, click=0.05), t + 0.26)
        # clock: tick-tock on the 8ths
        beats.add(tick(0.5, 2900), t, pan=-0.3)
        beats.add(tick(0.32, 2200), t + spb / 2, pan=0.3)
    for b in range(0, lb, 8):
        sym = prog[(b // 4) % bars]
        f = bass_note(sym, midi('C1'), midi('B1'))
        s = synth_note('sine', f, 8 * spb - 0.1, 1.0, a=0.6, d=1, s=1, r=0.6, cut=None)
        sub.add(s, b * spb)
    beats.x = T(beats.x)
    sub.x = T(sub.x)
    bx = filt(beats.x, 'lp', 7000)
    bx = bx * 10 ** ((-24 - rms_db(bx)) / 20)
    sx = sub.x * 10 ** ((-26 - rms_db(sub.x)) / 20)
    dry = trem + pad + low + vib + bx + sx
    send = trem * .4 + pad * .5 + low * .3 + vib * .5 + bx * .15
    x = dry + reverb(send, seconds=3.2, predelay=0.03, damp=4000) * 0.6
    loop_s = lb * spb
    x = master(x, -19)
    report(x, loop_s, 'showdown-lightning')
    return export_loop(x, loop_s, 'showdown-lightning')


if __name__ == '__main__':
    import sys
    which = sys.argv[1:] or ['theme', 'intro', 'lightning']
    for w in which:
        print(globals()[w]())
