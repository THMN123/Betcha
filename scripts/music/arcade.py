"""Original themes for the arcade games, made with the numpy synth in synth.py.
Each is a 16-bar loop: one cycle (with tails) is rendered, tiled three times sample-exactly,
then effects run over it and the middle cycle is exported."""
import numpy as np
from synth import *  # noqa

CYCLES = 3


class Song:
    def __init__(self, bpm, bars=16):
        self.bpm = bpm
        self.spb = 60 / bpm
        self.bars = bars
        self.beats = bars * 4
        self.cyc = int(round(self.beats * self.spb * SR))
        self.n1 = self.cyc + int(4 * SR)  # one cycle plus tails
        self.buses = {}
        self.kicks = []
        self._cache = {}

    def bus(self, name):
        if name not in self.buses:
            self.buses[name] = Bus(self.n1)
        return self.buses[name]

    def t(self, beat):
        return beat * self.spb

    def hit(self, name, fn, beat, vel=1.0, pan=0.0, **kw):
        key = (fn.__name__, tuple(sorted(kw.items())))
        if key not in self._cache:
            self._cache[key] = fn(**kw)
        self.bus(name).add(self._cache[key], self.t(beat), pan, vel)

    def note(self, name, beat, dur_beats, m, vel=1.0, pan=0.0, kind='saw', **kw):
        sig = synth_note(kind, midi(m), dur_beats * self.spb, 1.0, **kw)
        self.bus(name).add(sig, self.t(beat), pan, vel)

    def tiled(self, name):
        n = (CYCLES - 1) * self.cyc + self.n1
        x = tile(self.buses[name].x, self.cyc, CYCLES)
        return x[:, :n]

    def kick_times(self):
        return [k * self.cyc / SR + self.t(b) for k in range(CYCLES) for b in self.kicks]


def level(x, db):
    return x * 10 ** ((db - rms_db(x)) / 20)


def chords_of(prog, bar, beat):
    s = prog[bar]
    if '|' in s:
        a, b = s.split('|')
        return a if beat < 2 else b
    return s


def lead_notes(song, name, melody, **kw):
    for bar, notes in melody.items():
        for beat, du, m, *v in notes:
            song.note(name, bar * 4 + beat, du, m, v[0] if v else 1.0, **kw)


# ============================================================ Cyber Snake: "Neon Serpent"
def snake():
    S = Song(120)
    prog = ['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'E', 'Dm', 'F', 'C', 'G', 'Dm', 'F', 'E', 'E']
    for bar in range(16):
        b0 = bar * 4
        last = bar == 15
        for beat in range(4):
            if not (last and beat >= 2):
                S.hit('kick', kick, b0 + beat, 1.0, tone=50, punch=1.0, decay=0.38)
                S.kicks.append(b0 + beat)
            if beat in (1, 3) and not (last and beat == 3):
                S.hit('snare', snare, b0 + beat, 1.0, tone=200, snap=1.0)
                S.hit('snare', clap, b0 + beat, 0.6)
            for s16 in range(4):
                b = b0 + beat + s16 / 4
                if last and beat >= 2:
                    continue
                v = 0.55 if s16 == 2 else 0.28
                S.hit('hats', hat, b, v, pan=0.2)
            if bar >= 8 and beat in (0, 2):
                pass
        if last:  # snare roll into the top
            for k in range(8):
                S.hit('snare', snare, b0 + 2 + k / 4, 0.35 + 0.08 * k, tone=210)
        # pulsing octave bass, 8ths
        sym = prog[bar]
        r = bass_note(sym, midi('E1'), midi('D#2')) + 12
        for e in range(8):
            m = r if e % 2 == 0 else r + 12
            S.note('bass', b0 + e / 2, 0.42, m, 0.9 if e % 2 == 0 else 0.7, kind='saw',
                   a=0.002, d=0.12, s=0.5, r=0.04, cut=(2600, 480), fenv=0.05, q=1.4, unison=2, detune=0.06, sub=0.5)
        # pads: wide supersaw chord
        for m in voicing(sym, 62, 4 if len(chord(sym)[1]) > 3 else 3):
            S.note('pad', b0, 4, m, 0.5, pan=0.0, kind='saw', a=0.08, d=0.5, s=0.8, r=0.4,
                   cut=(2600, 1700), fenv=0.3, unison=7, detune=0.16)
        # 16th arpeggio (up-down through the chord), stronger in the B section
        tones = voicing(sym, 69, 3)
        seq = tones + [tones[-1] + 12] + tones[::-1][1:] + [tones[0] - 12 + 12]
        for s16 in range(16):
            m = seq[s16 % len(seq)]
            S.note('arp', b0 + s16 / 4, 0.2, m, 0.55 if bar < 8 else 0.75, kind='square',
                   a=0.002, d=0.08, s=0.2, r=0.05, cut=(5200, 1200), fenv=0.05, unison=1)
    mel = {
        0: [(0, .75, 'E5'), (.75, .75, 'D5'), (1.5, .5, 'C5'), (2, 1, 'A4'), (3, .5, 'C5'), (3.5, .5, 'D5')],
        1: [(0, .75, 'E5'), (.75, .75, 'F5'), (1.5, 1.5, 'E5'), (3, .5, 'D5'), (3.5, .5, 'C5')],
        2: [(0, .75, 'G5'), (.75, .75, 'E5'), (1.5, .5, 'C5'), (2, 1, 'G4'), (3, .5, 'C5'), (3.5, .5, 'E5')],
        3: [(0, 1.5, 'D5'), (1.5, .5, 'B4'), (2, 2, 'D5')],
        4: [(0, .75, 'E5'), (.75, .75, 'D5'), (1.5, .5, 'C5'), (2, 1, 'A4'), (3, .5, 'C5'), (3.5, .5, 'D5')],
        5: [(0, .75, 'E5'), (.75, .75, 'F5'), (1.5, .5, 'A5'), (2, 1.5, 'G5'), (3.5, .5, 'F5')],
        6: [(0, .75, 'E5'), (.75, .75, 'G5'), (1.5, .5, 'C6'), (2, 1, 'B5'), (3, 1, 'G5')],
        7: [(0, 2, 'G#5'), (2, .5, 'B5'), (2.5, .5, 'G#5'), (3, 1, 'E5')],
        8: [(0, 2, 'F5'), (2, 1, 'E5'), (3, 1, 'D5')],
        9: [(0, 2, 'C5'), (2, 1, 'A4'), (3, 1, 'C5')],
        10: [(0, 2, 'E5'), (2, 1, 'G5'), (3, 1, 'E5')],
        11: [(0, 3, 'D5'), (3, .5, 'B4'), (3.5, .5, 'D5')],
        12: [(0, 2, 'F5'), (2, 1, 'A5'), (3, 1, 'F5')],
        13: [(0, 2, 'A5'), (2, 1, 'C6'), (3, 1, 'A5')],
        14: [(0, 2, 'B5'), (2, 2, 'G#5')],
        15: [(0, 2, 'E5')],
    }
    lead_notes(S, 'lead', mel, kind='saw', a=0.01, d=0.25, s=0.75, r=0.15, cut=(6000, 2800), fenv=0.15,
               unison=3, detune=0.09, vib=0.005)
    S.bus('fx').add(riser(S.t(4)), S.t(60), 0.0, 0.5)

    sc = sidechain((CYCLES - 1) * S.cyc + S.n1, S.kick_times(), depth=0.55, release=0.16)
    kick_ = level(S.tiled('kick'), -17)
    snare_ = level(S.tiled('snare'), -22)
    gated = reverb(snare_, seconds=0.45, predelay=0.005, damp=7000)
    hats_ = level(filt(S.tiled('hats'), 'hp', 6000), -31)
    bass_ = level(S.tiled('bass'), -21) * sc
    pad_ = level(S.tiled('pad'), -27) * sc
    arp_ = level(S.tiled('arp'), -30)
    arp_ = delay(arp_, S.spb * 0.75, fb=0.4, mix=0.35)
    lead_ = level(S.tiled('lead'), -20.5)
    lead_ = delay(lead_, S.spb * 0.75, fb=0.3, mix=0.22)
    fx_ = level(S.tiled('fx'), -32)
    dry = kick_ + snare_ + gated * 0.9 + hats_ + bass_ + pad_ + arp_ + lead_ + fx_
    wet = reverb(pad_ * 0.4 + lead_ * 0.35 + arp_ * 0.4 + snare_ * 0.2, seconds=2.2, damp=6000)
    x = master(dry + wet * 0.5, -16)
    report(x, S.cyc / SR, 'snake')
    return export_loop(x, S.cyc / SR, 'snake')


# ============================================================ 2048 Neon Rush: "Merge Party"
def puzzle():
    S = Song(108)
    prog = ['Fmaj7', 'Em7|A7', 'Dm7', 'Cm7|F7', 'Bbmaj7', 'A7', 'Dm7|G7', 'Gm7|C7',
            'Bbmaj7', 'Am7', 'Gm7', 'C7', 'Bbmaj7', 'Am7|D7', 'Gm7', 'C7']
    for bar in range(16):
        b0 = bar * 4
        for beat, v in ((0, 1.0), (1.5, 0.75), (2, 0.95)):
            S.hit('kick', kick, b0 + beat, v, tone=52, punch=0.9, decay=0.32, click=0.4)
            S.kicks.append(b0 + beat)
        for beat in (1, 3):
            S.hit('clap', clap, b0 + beat, 1.0)
        for s16 in range(16):
            S.hit('shaker', shaker, b0 + s16 / 4, 0.75 if s16 % 2 else 0.45, pan=0.35)
        S.hit('hats', hat, b0 + 3.5, 0.6, pan=-0.2, open_=True)
        # funky octave bass
        for half in (0, 2):
            sym = chords_of(prog, bar, half)
            r = bass_note(sym, midi('E1'), midi('D#2')) + 12
            root, ivs, _ = chord(sym)
            fifth = r + 7
            sev = r + (ivs[3] if len(ivs) > 3 else 10)
            pat = [(0, .4, r, 1.0), (.75, .2, r + 12, 0.8), (1.25, .25, fifth, 0.75), (1.5, .4, sev if half else r + 12, 0.85)]
            for beat, du, m, v in pat:
                S.note('bass', b0 + half + beat, du, m, v, kind='square', a=0.002, d=0.1, s=0.55, r=0.03,
                       cut=(1900, 600), fenv=0.05, q=1.6, sub=0.6)
        # syncopated electric-piano chord stabs
        for beat in (0.5, 1.75, 2.5, 3.5):
            sym = chords_of(prog, bar, beat)
            for m in voicing(sym, 64, 4 if len(chord(sym)[1]) > 3 else 3):
                sig = bell(m, 0.25 * S.spb, 0.5, ratio=1.0, index=1.4, decay=0.45)
                S.bus('keys').add(sig, S.t(b0 + beat), 0.0, 1.0)
        # soft pad
        sym = chords_of(prog, bar, 0)
        for m in voicing(sym, 60, 4 if len(chord(sym)[1]) > 3 else 3):
            S.note('pad', b0, 4, m, 0.4, kind='saw', a=0.15, d=0.4, s=0.8, r=0.4, cut=(1800, 1200), fenv=0.3,
                   unison=5, detune=0.12)
    mel = {
        0: [(0, .5, 'C6'), (.5, .5, 'A5'), (1, .5, 'F5'), (1.5, .5, 'G5'), (2, 1, 'A5'), (3, .5, 'C6'), (3.5, .5, 'E6')],
        1: [(0, 1, 'D6'), (1, .5, 'C6'), (1.5, .5, 'B5'), (2, .5, 'C#6'), (2.5, .5, 'E6'), (3, 1, 'G5')],
        2: [(0, .5, 'F5'), (.5, .5, 'A5'), (1, .5, 'C6'), (1.5, 1, 'D6'), (2.5, .5, 'C6'), (3, 1, 'A5')],
        3: [(0, .5, 'G5'), (.5, .5, 'Bb5'), (1, 1, 'Eb6'), (2, .5, 'C6'), (2.5, .5, 'A5'), (3, 1, 'F5')],
        4: [(0, .5, 'D6'), (.5, .5, 'F6'), (1, 1, 'D6'), (2, .5, 'C6'), (2.5, .5, 'A5'), (3, 1, 'F5')],
        5: [(0, .5, 'E5'), (.5, .5, 'G5'), (1, .5, 'A5'), (1.5, .5, 'C#6'), (2, 1, 'E6'), (3, 1, 'C#6')],
        6: [(0, 1, 'D6'), (1, .5, 'F6'), (1.5, .5, 'E6'), (2, .5, 'D6'), (2.5, .5, 'B5'), (3, 1, 'G5')],
        7: [(0, .5, 'Bb5'), (.5, .5, 'A5'), (1, .5, 'G5'), (1.5, .5, 'F5'), (2, 1, 'E5'), (3, .5, 'G5'), (3.5, .5, 'Bb5')],
        8: [(2, .5, 'F5', .7), (2.5, .5, 'A5', .7), (3, 1, 'D6', .7)],
        9: [(2, .5, 'E5', .7), (2.5, .5, 'G5', .7), (3, 1, 'C6', .7)],
        10: [(2, .5, 'D5', .7), (2.5, .5, 'F5', .7), (3, 1, 'Bb5', .7)],
        11: [(2, .5, 'E5', .7), (2.5, .5, 'G5', .7), (3, .5, 'Bb5', .7), (3.5, .5, 'C6', .7)],
        12: [(0, 1.5, 'F6'), (1.5, .5, 'E6'), (2, 1, 'D6'), (3, 1, 'A5')],
        13: [(0, 1.5, 'C6'), (1.5, .5, 'B5'), (2, 1, 'A5'), (3, 1, 'F#5')],
        14: [(0, 1, 'G5'), (1, 1, 'Bb5'), (2, 1, 'D6'), (3, 1, 'F6')],
        15: [(0, 1.5, 'E6'), (1.5, .5, 'D6'), (2, 1, 'C6'), (3, .5, 'Bb5'), (3.5, .5, 'G5')],
    }
    for bar, notes in mel.items():
        for beat, du, m, *v in notes:
            sig = bell(midi(m), du * S.spb, v[0] if v else 1.0, ratio=3.5, index=1.6, decay=0.7)
            sig2 = synth_note('tri', midi(m), du * S.spb, 0.5, a=0.01, d=0.2, s=0.6, r=0.1, cut=None)
            k = min(len(sig), len(sig2))
            S.bus('lead').add(sig[:k] + sig2[:k], S.t(bar * 4 + beat), 0.1, 1.0)

    sc = sidechain((CYCLES - 1) * S.cyc + S.n1, S.kick_times(), depth=0.35, release=0.14)
    kick_ = level(S.tiled('kick'), -18)
    clap_ = level(S.tiled('clap'), -22)
    shaker_ = level(S.tiled('shaker'), -31)
    hats_ = level(filt(S.tiled('hats'), 'hp', 5000), -33)
    bass_ = level(S.tiled('bass'), -20) * sc
    keys_ = level(filt(S.tiled('keys'), 'hp', 200), -25) * sc
    pad_ = level(S.tiled('pad'), -30) * sc
    lead_ = level(S.tiled('lead'), -21)
    lead_ = delay(lead_, S.spb * 0.5, fb=0.3, mix=0.25)
    dry = kick_ + clap_ + shaker_ + hats_ + bass_ + keys_ + pad_ + lead_
    wet = reverb(keys_ * 0.35 + lead_ * 0.35 + clap_ * 0.25 + pad_ * 0.3, seconds=1.8, damp=6500)
    x = master(dry + wet * 0.5, -16.5)
    report(x, S.cyc / SR, 'puzzle')
    return export_loop(x, S.cyc / SR, '2048')


# ============================================================ Neon Reflex Dodge: "Overdrive"
def dodge():
    S = Song(140)
    prog = ['Em', 'C', 'D', 'B7', 'Em', 'C', 'D', 'B7', 'C', 'D', 'Em', 'Em', 'C', 'D', 'B7', 'B7']
    for bar in range(16):
        b0 = bar * 4
        last = bar == 15
        for beat in range(4):
            if not (last and beat >= 2):
                S.hit('kick', kick, b0 + beat, 1.0, tone=52, punch=1.2, decay=0.3, click=0.8)
                S.kicks.append(b0 + beat)
            if beat in (1, 3):
                S.hit('clap', clap, b0 + beat, 1.0, decay=0.2)
                S.hit('clap', snare, b0 + beat, 0.5, tone=220)
            S.hit('hats', hat, b0 + beat + .5, 0.7, open_=True, pan=0.15)
            for s16 in (1, 3):
                S.hit('hats', hat, b0 + beat + s16 / 4, 0.35, pan=-0.2)
        if last:
            for k in range(8):
                S.hit('clap', snare, b0 + 2 + k / 4, 0.4 + 0.08 * k, tone=230)
        sym = prog[bar]
        r = bass_note(sym, midi('E1'), midi('D#2'))
        # off-beat reese bass
        for beat in range(4):
            if last and beat >= 2:
                continue
            S.note('bass', b0 + beat + .5, 0.45, r + 12, 1.0, kind='saw', a=0.003, d=0.1, s=0.85, r=0.04,
                   cut=(1500, 650), fenv=0.06, q=1.3, unison=4, detune=0.22, sub=0.8)
        # syncopated supersaw stabs
        for beat in (0, .75, 1.5, 2.5, 3.25):
            if last and beat >= 2:
                continue
            for m in voicing(sym, 66, 3):
                S.note('stab', b0 + beat, 0.3, m, 0.6, kind='saw', a=0.002, d=0.15, s=0.3, r=0.08,
                       cut=(7000, 1800), fenv=0.06, unison=7, detune=0.2)
        # B section: fast high arpeggio
        if bar >= 8:
            tones = voicing(sym, 76, 3) + [voicing(sym, 76, 3)[0] + 12]
            for s16 in range(16):
                if last and s16 >= 8:
                    continue
                S.note('arp', b0 + s16 / 4, 0.18, tones[s16 % 4], 0.6, kind='pulse', a=0.001, d=0.06, s=0.1,
                       r=0.03, cut=(7000, 1500), fenv=0.04)
    mel = {
        0: [(0, .5, 'B5'), (.5, .25, 'B5'), (.75, .25, 'A5'), (1, .5, 'G5'), (1.5, .5, 'E5'), (2, .5, 'G5'), (2.5, .5, 'A5'), (3, 1, 'B5')],
        1: [(0, .5, 'C6'), (.5, .25, 'C6'), (.75, .25, 'B5'), (1, .5, 'G5'), (1.5, .5, 'E5'), (2, 1, 'G5'), (3, .5, 'E5'), (3.5, .5, 'G5')],
        2: [(0, .5, 'A5'), (.5, .25, 'A5'), (.75, .25, 'G5'), (1, .5, 'F#5'), (1.5, .5, 'D5'), (2, .5, 'F#5'), (2.5, .5, 'A5'), (3, 1, 'D6')],
        3: [(0, 1, 'D#6'), (1, .5, 'C6'), (1.5, .5, 'B5'), (2, .5, 'A5'), (2.5, .5, 'F#5'), (3, 1, 'D#5')],
        4: [(0, .5, 'B5'), (.5, .25, 'B5'), (.75, .25, 'A5'), (1, .5, 'G5'), (1.5, .5, 'E5'), (2, .5, 'G5'), (2.5, .5, 'A5'), (3, 1, 'B5')],
        5: [(0, .5, 'C6'), (.5, .25, 'C6'), (.75, .25, 'B5'), (1, .5, 'G5'), (1.5, .5, 'E5'), (2, 1, 'G5'), (3, .5, 'E5'), (3.5, .5, 'G5')],
        6: [(0, .5, 'A5'), (.5, .25, 'A5'), (.75, .25, 'G5'), (1, .5, 'F#5'), (1.5, .5, 'D5'), (2, .5, 'F#5'), (2.5, .5, 'A5'), (3, 1, 'D6')],
        7: [(0, .5, 'B5'), (.5, .5, 'D#6'), (1, .5, 'F#6'), (1.5, .5, 'D#6'), (2, 2, 'B5')],
        12: [(0, 2, 'E6', .8), (2, 2, 'G6', .8)],
        13: [(0, 2, 'F#6', .8), (2, 2, 'A6', .8)],
        14: [(0, 4, 'F#6', .8)],
        15: [(0, 2, 'D#6', .8)],
    }
    lead_notes(S, 'lead', mel, kind='square', a=0.004, d=0.2, s=0.7, r=0.08, cut=(6500, 2600), fenv=0.1,
               unison=2, detune=0.08, vib=0.004)
    S.bus('fx').add(riser(S.t(8)), S.t(56), 0.0, 0.7)

    sc = sidechain((CYCLES - 1) * S.cyc + S.n1, S.kick_times(), depth=0.7, release=0.13)
    kick_ = level(S.tiled('kick'), -16.5)
    clap_ = level(S.tiled('clap'), -21)
    hats_ = level(filt(S.tiled('hats'), 'hp', 6000), -29)
    bass_ = level(S.tiled('bass'), -19.5) * sc
    stab_ = level(S.tiled('stab'), -25) * sc
    arp_ = level(S.tiled('arp'), -29)
    arp_ = delay(arp_, S.spb * 0.75, fb=0.35, mix=0.3)
    lead_ = level(S.tiled('lead'), -21)
    lead_ = delay(lead_, S.spb * 0.75, fb=0.3, mix=0.2)
    fx_ = level(S.tiled('fx'), -28)
    dry = kick_ + clap_ + hats_ + bass_ + stab_ + arp_ + lead_ + fx_
    wet = reverb(stab_ * 0.35 + lead_ * 0.3 + clap_ * 0.25 + arp_ * 0.3, seconds=1.6, damp=7000)
    x = master(dry + wet * 0.45, -15.5)
    report(x, S.cyc / SR, 'dodge')
    return export_loop(x, S.cyc / SR, 'neondodge')


if __name__ == '__main__':
    import sys
    for w in sys.argv[1:] or ['snake', 'puzzle', 'dodge']:
        print(globals()[w]())
