"""Small music toolkit: theory helpers, a numpy synthesizer, General MIDI stems via fluidsynth,
effects, mixing and seamless-loop export. Every loop is rendered three times over and the middle
copy is kept, so reverb and echo tails wrap around and the loop point is sample-continuous."""
import os
import subprocess
import tempfile
import numpy as np
from scipy import signal
import mido

SR = 44100
SF3 = '/usr/share/sounds/sf3/MuseScore_General_Full.sf3'

# ---------------------------------------------------------------- theory
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi(n):
    """'C4' -> 60, 'F#5' -> 78, 'Bb3' -> 58. Ints pass through."""
    if isinstance(n, (int, np.integer)):
        return int(n)
    pc = NAMES[n[0]]
    i = 1
    while i < len(n) and n[i] in '#b':
        pc += 1 if n[i] == '#' else -1
        i += 1
    return pc + 12 * (int(n[i:]) + 1)


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


QUAL = {
    '': [0, 4, 7], 'm': [0, 3, 7], '7': [0, 4, 7, 10], 'm7': [0, 3, 7, 10], 'maj7': [0, 4, 7, 11],
    '6': [0, 4, 7, 9], 'm6': [0, 3, 7, 9], 'dim': [0, 3, 6], 'dim7': [0, 3, 6, 9], 'sus4': [0, 5, 7],
    'sus2': [0, 2, 7], 'add9': [0, 4, 7, 14], 'm9': [0, 3, 7, 10, 14], '9': [0, 4, 7, 10, 14],
    'maj9': [0, 4, 7, 11, 14], '7b9': [0, 4, 7, 10, 13], 'm7b5': [0, 3, 6, 10], '5': [0, 7],
}


def chord(sym):
    """'Am7' -> (root pitch class, intervals, bass pitch class). Slash chords: 'C/G'."""
    bass = None
    if '/' in sym:
        sym, b = sym.split('/')
        bass = midi(b + '0') % 12
    root = NAMES[sym[0]]
    i = 1
    while i < len(sym) and sym[i] in '#b':
        root += 1 if sym[i] == '#' else -1
        i += 1
    root %= 12
    ivs = QUAL[sym[i:]]
    return root, ivs, (root if bass is None else bass)


def voicing(sym, center, n=3, spread=False):
    """Close voicing of n chord tones nearest `center` (midi). spread: open it up an octave."""
    root, ivs, _ = chord(sym)
    pcs = [(root + v) % 12 for v in ivs]
    cands = sorted({p + 12 * o for p in pcs for o in range(1, 9)}, key=lambda m: abs(m - center))
    picked = []
    for m in cands:
        if m % 12 not in [x % 12 for x in picked] or len(set(x % 12 for x in picked)) >= len(pcs):
            picked.append(m)
        if len(picked) == n:
            break
    picked.sort()
    if spread and len(picked) >= 3:
        picked[1] -= 12
        picked.sort()
    return picked


def bass_note(sym, low=midi('E1'), high=midi('D#2')):
    _, _, b = chord(sym)
    m = b + 12 * ((low // 12))
    while m < low:
        m += 12
    while m > high:
        m -= 12
    return m


# ---------------------------------------------------------------- oscillators
def _blep(p, dt):
    out = np.zeros_like(p)
    a = p < dt
    x = p[a] / dt[a]
    out[a] = x + x - x * x - 1
    b = p > 1 - dt
    x = (p[b] - 1) / dt[b]
    out[b] = x * x + x + x + 1
    return out


def phase_of(freq, n, phase0=0.0):
    f = np.broadcast_to(np.asarray(freq, dtype=np.float64), (n,))
    dt = f / SR
    p = (phase0 + np.concatenate([[0.0], np.cumsum(dt)[:-1]])) % 1.0
    return p, dt


def saw(freq, n, phase0=0.0):
    p, dt = phase_of(freq, n, phase0)
    return 2 * p - 1 - _blep(p, dt)


def square(freq, n, phase0=0.0, width=0.5):
    p, dt = phase_of(freq, n, phase0)
    s1 = 2 * p - 1 - _blep(p, dt)
    p2 = (p + width) % 1.0
    s2 = 2 * p2 - 1 - _blep(p2, dt)
    return (s1 - s2) * 0.5


def tri(freq, n, phase0=0.0):
    p, _ = phase_of(freq, n, phase0)
    return 4 * np.abs(p - 0.5) - 1


def sine(freq, n, phase0=0.0):
    p, _ = phase_of(freq, n, phase0)
    return np.sin(2 * np.pi * p)


def noise(n, seed):
    return np.random.default_rng(seed).uniform(-1, 1, n)


# ---------------------------------------------------------------- envelopes & filters
def adsr(n, a=0.005, d=0.1, s=0.7, r=0.1, gate=None):
    """Envelope n samples long; the note is held for `gate` samples then released."""
    gate = n if gate is None else min(gate, n)
    t = np.arange(n) / SR
    A = max(a, 1e-4)
    D = max(d, 1e-4)
    env = np.where(t < A, t / A, s + (1 - s) * np.exp(-(t - A) / (D / 3)))
    g = gate / SR
    lvl = env[gate - 1] if gate > 0 else 0
    rel = lvl * np.exp(-(t - g) / max(r / 4, 1e-4))
    return np.where(t < g, env, rel)


def rbj(kind, fc, q=0.707, gain_db=0.0):
    fc = min(max(fc, 20), SR * 0.45)
    w = 2 * np.pi * fc / SR
    c, s = np.cos(w), np.sin(w)
    al = s / (2 * q)
    A = 10 ** (gain_db / 40)
    if kind == 'lp':
        b = [(1 - c) / 2, 1 - c, (1 - c) / 2]
        a = [1 + al, -2 * c, 1 - al]
    elif kind == 'hp':
        b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]
        a = [1 + al, -2 * c, 1 - al]
    elif kind == 'bp':
        b = [al, 0, -al]
        a = [1 + al, -2 * c, 1 - al]
    elif kind == 'peak':
        b = [1 + al * A, -2 * c, 1 - al * A]
        a = [1 + al / A, -2 * c, 1 - al / A]
    elif kind == 'lowshelf':
        sq = 2 * np.sqrt(A) * al
        b = [A * ((A + 1) - (A - 1) * c + sq), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - sq)]
        a = [(A + 1) + (A - 1) * c + sq, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - sq]
    elif kind == 'highshelf':
        sq = 2 * np.sqrt(A) * al
        b = [A * ((A + 1) + (A - 1) * c + sq), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - sq)]
        a = [(A + 1) - (A - 1) * c + sq, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - sq]
    else:
        raise ValueError(kind)
    return np.array(b) / a[0], np.array(a) / a[0]


def filt(x, kind, fc, q=0.707, gain_db=0.0):
    b, a = rbj(kind, fc, q, gain_db)
    return signal.lfilter(b, a, x, axis=-1)


# ---------------------------------------------------------------- instruments (numpy)
def synth_note(kind, m, dur, vel=1.0, *, a=0.005, d=0.15, s=0.6, r=0.12, cut=(6000, 900), fenv=0.12, q=1.2,
               unison=1, detune=0.12, glide_from=None, vib=0.0, sub=0.0, tail=None, seed=0):
    """One synth note (mono). cut=(bright, dark): the tone opens at `bright` and settles to `dark`
    with time constant fenv (a pluck/brass 'bwah'); the two filtered copies are crossfaded."""
    tail = r * 1.2 + 0.02 if tail is None else tail
    n = int((dur + tail) * SR)
    gate = int(dur * SR)
    f0 = hz(m)
    t = np.arange(n) / SR
    freq = np.full(n, f0)
    if glide_from is not None:
        freq = hz(glide_from) + (f0 - hz(glide_from)) * (1 - np.exp(-t / 0.04))
    if vib:
        freq = freq * (1 + vib * np.sin(2 * np.pi * 5.5 * t) * np.clip((t - 0.15) / 0.3, 0, 1))
    rng = np.random.default_rng(seed + m)
    osc = np.zeros(n)
    for u in range(unison):
        dt_ = 0 if unison == 1 else (u / (unison - 1) - 0.5) * 2 * detune
        ph = rng.uniform()
        f = freq * 2 ** (dt_ / 12)
        if kind == 'saw':
            osc += saw(f, n, ph)
        elif kind == 'square':
            osc += square(f, n, ph)
        elif kind == 'pulse':
            osc += square(f, n, ph, 0.25)
        elif kind == 'tri':
            osc += tri(f, n, ph)
        elif kind == 'sine':
            osc += sine(f, n, ph)
    osc /= np.sqrt(unison)
    if sub:
        osc += sub * sine(freq / 2, n)
    if cut:
        bright = filt(osc, 'lp', cut[0], q)
        dark = filt(osc, 'lp', cut[1], q)
        k = np.exp(-t / max(fenv, 1e-3))
        osc = bright * k + dark * (1 - k)
    return osc * adsr(n, a, d, s, r, gate) * vel


def bell(m, dur, vel=1.0, ratio=3.5, index=2.2, decay=1.2):
    """FM bell / electric-piano tine."""
    n = int((dur + decay) * SR)
    t = np.arange(n) / SR
    f = hz(m)
    env_i = np.exp(-t / (decay * 0.35))
    mod = np.sin(2 * np.pi * f * ratio * t) * index * env_i
    x = np.sin(2 * np.pi * f * t + mod)
    return x * np.exp(-t / decay) * np.minimum(1, t / 0.002) * vel


def kick(vel=1.0, tone=48, punch=1.0, decay=0.42, click=0.6):
    n = int(0.6 * SR)
    t = np.arange(n) / SR
    f = tone + (150 * punch) * np.exp(-t / 0.035) + 60 * np.exp(-t / 0.006)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / (decay / 3))
    cl = filt(noise(n, 11), 'hp', 2500) * np.exp(-t / 0.004) * click
    return np.tanh((body + cl) * 1.6) * vel


def snare(vel=1.0, tone=190, snap=1.0, decay=0.18, seed=21):
    n = int(0.5 * SR)
    t = np.arange(n) / SR
    body = np.sin(2 * np.pi * tone * t) * np.exp(-t / 0.05) * 0.7
    nz = filt(noise(n, seed), 'bp', 3200, 0.6) * np.exp(-t / (decay / 2.5)) * snap
    return np.tanh((body + nz) * 1.4) * vel


def clap(vel=1.0, decay=0.16, seed=31):
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    env = np.zeros(n)
    for off in (0.0, 0.009, 0.018, 0.027):
        k = t >= off
        env[k] += np.exp(-(t[k] - off) / (0.004 if off < 0.027 else decay / 2.5))
    return filt(noise(n, seed), 'bp', 1500, 0.9) * env * vel * 1.4


def hat(vel=1.0, open_=False, seed=41):
    n = int((0.5 if open_ else 0.12) * SR)
    t = np.arange(n) / SR
    x = filt(filt(noise(n, seed), 'hp', 7500), 'peak', 10000, 1.0, 4)
    return x * np.exp(-t / (0.12 if open_ else 0.018)) * vel * 0.8


def shaker(vel=1.0, seed=51):
    n = int(0.09 * SR)
    t = np.arange(n) / SR
    x = filt(noise(n, seed), 'bp', 6500, 0.7)
    env = np.minimum(1, t / 0.012) * np.exp(-t / 0.025)
    return x * env * vel


def tick(vel=1.0, freq=2600):
    n = int(0.05 * SR)
    t = np.arange(n) / SR
    return (np.sin(2 * np.pi * freq * t) + 0.5 * filt(noise(n, 61), 'bp', freq * 1.7, 4)) * np.exp(-t / 0.006) * vel


def riser(dur, seed=71):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = noise(n, seed)
    out = np.zeros(n)
    seg = 2048
    for i in range(0, n, seg):
        k = i / n
        out[i:i + seg] = filt(x[i:i + seg], 'bp', 400 + 7000 * k ** 2, 1.5)
    return out * (t / dur) ** 2


# ---------------------------------------------------------------- arrangement
class Bus:
    """A stereo track: notes are dropped in at times (seconds) with pan (-1..1)."""

    def __init__(self, n):
        self.x = np.zeros((2, n))

    def add(self, sig, at, pan=0.0, gain=1.0):
        i = int(round(at * SR))
        if i >= self.x.shape[1] or i + len(sig) <= 0:
            return
        j = min(self.x.shape[1], i + len(sig))
        s0 = max(0, -i)
        seg = sig[s0:j - i] * gain
        th = (pan + 1) * np.pi / 4
        self.x[0, i + s0:j] += seg * np.cos(th)
        self.x[1, i + s0:j] += seg * np.sin(th)


def reverb_ir(seconds=1.8, predelay=0.018, damp=5000, seed=91, width=1.0):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    env = np.exp(-t / (seconds / 6.9))
    L = filt(noise(n, seed), 'lp', damp) * env
    R = filt(noise(n, seed + 1), 'lp', damp) * env
    M = (L + R) / 2
    L, R = M + (L - M) * width, M + (R - M) * width
    pd = int(predelay * SR)
    ir = np.zeros((2, n + pd))
    ir[0, pd:] = L
    ir[1, pd:] = R
    return ir / np.sqrt(np.sum(ir ** 2) / 2) * 0.35


def reverb(x, **kw):
    ir = reverb_ir(**kw)
    out = np.stack([signal.fftconvolve(x[0], ir[0])[:x.shape[1]], signal.fftconvolve(x[1], ir[1])[:x.shape[1]]])
    return out


def delay(x, secs, fb=0.35, mix=0.3, pingpong=True, lp=4000):
    out = x.copy()
    n = x.shape[1]
    d = int(secs * SR)
    tap = filt(x, 'lp', lp)
    g = mix
    for k in range(1, 7):
        sh = d * k
        if sh >= n:
            break
        ch = (k % 2) if pingpong else None
        if ch is None:
            out[:, sh:] += tap[:, :n - sh] * g
        else:
            m = (tap[0, :n - sh] + tap[1, :n - sh]) / 2
            out[ch, sh:] += m * g
        g *= fb
    return out


def sidechain(n, beat_times, depth=0.6, release=0.18, attack=0.004):
    """Gain curve that dips at every kick (the 'pumping' of modern dance music)."""
    g = np.ones(n)
    t = np.arange(n) / SR
    for bt in beat_times:
        i = int(bt * SR)
        if i >= n:
            continue
        seg = t[i:min(n, i + int(release * 5 * SR))] - bt
        curve = 1 - depth * np.where(seg < attack, seg / attack, np.exp(-(seg - attack) / release))
        g[i:i + len(seg)] = np.minimum(g[i:i + len(seg)], curve)
    return g


def rms_db(x):
    return 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-12)


def master(x, target_rms_db=-17.0, drive=1.15):
    x = x - np.mean(x, axis=1, keepdims=True)
    x = x * 10 ** ((target_rms_db - rms_db(x)) / 20)
    # soft limiter: transparent below -3 dBFS, rounds peaks above
    th = 0.7
    y = np.where(np.abs(x) < th, x, np.sign(x) * (th + (1 - th) * np.tanh((np.abs(x) - th) / (1 - th) * drive)))
    return y * 0.97


# ---------------------------------------------------------------- General MIDI stems
def gm_stem(notes, program, *, bpm, length_beats, channel=0, bank=0, bend_range=2, ccs=None, gain_db=0.0):
    """Render one General MIDI instrument with fluidsynth (no built-in reverb/chorus).
    notes: (beat, dur_beats, midi, vel 1-127[, fall_beats]) - fall: pitch drops a few semitones at the end.
    Returns a stereo array long enough for length_beats + 4 s of tail."""
    # Exact timing: the file's "quarter note" is one second split into 22050 ticks (2 samples each),
    # and musical beats are converted to ticks here. (MIDI tempo is stored in whole microseconds,
    # which would make every loop cycle drift by a sample or two.)
    tpb = 22050
    tick_per_beat = tpb * 60 / bpm
    mf = mido.MidiFile(ticks_per_beat=tpb)
    tr = mido.MidiTrack()
    mf.tracks.append(tr)
    ev = []
    ev.append((0, mido.MetaMessage('set_tempo', tempo=1_000_000)))
    if channel != 9:
        ev.append((0, mido.Message('control_change', channel=channel, control=0, value=bank)))
        ev.append((0, mido.Message('program_change', channel=channel, program=program)))
        # pitch-bend range (RPN 0)
        for c, v in ((101, 0), (100, 0), (6, bend_range), (38, 0), (101, 127), (100, 127)):
            ev.append((0, mido.Message('control_change', channel=channel, control=c, value=v)))
    else:
        ev.append((0, mido.Message('program_change', channel=9, program=program)))
    for c, v in (ccs or {}).items():
        ev.append((0, mido.Message('control_change', channel=channel, control=c, value=v)))
    ev.append((0, mido.Message('control_change', channel=channel, control=91, value=0)))
    ev.append((0, mido.Message('control_change', channel=channel, control=93, value=0)))
    for nt in notes:
        b, du, m, v = nt[:4]
        fall = nt[4] if len(nt) > 4 else 0
        on = int(round(b * tick_per_beat))
        off = int(round((b + du) * tick_per_beat))
        ev.append((on, mido.Message('note_on', channel=channel, note=int(m), velocity=int(max(1, min(127, v))))))
        if fall:
            # bend down over the last `fall` beats, then reset after the note
            steps = 12
            fs = int(round((b + du - fall) * tick_per_beat))
            for k in range(steps + 1):
                val = int(-8191 * (k / steps) ** 1.6)
                ev.append((fs + (off - fs) * k // steps, mido.Message('pitchwheel', channel=channel, pitch=val)))
            ev.append((off + 1, mido.Message('pitchwheel', channel=channel, pitch=0)))
        ev.append((off, mido.Message('note_off', channel=channel, note=int(m), velocity=0)))
    ev.sort(key=lambda e: (e[0], 0 if e[1].type == 'note_off' else 1))
    last = 0
    for t, msg in ev:
        msg.time = t - last
        last = t
        tr.append(msg)
    end = int((length_beats * tick_per_beat) + 4 * tpb)
    tr.append(mido.MetaMessage('end_of_track', time=max(0, end - last)))
    with tempfile.TemporaryDirectory() as d:
        mp = os.path.join(d, 's.mid')
        wp = os.path.join(d, 's.wav')
        mf.save(mp)
        subprocess.run(['fluidsynth', '-ni', '-q', '-R', '0', '-C', '0', '-g', '0.5', '-r', str(SR), '-F', wp, SF3, mp],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        from scipy.io import wavfile
        sr, data = wavfile.read(wp)
    data = data.astype(np.float64) / 32768.0
    x = data.T if data.ndim == 2 else np.stack([data, data])
    n = int((length_beats * 60 / bpm + 4) * SR)
    out = np.zeros((2, n))
    k = min(n, x.shape[1])
    out[:, :k] = x[:, :k]
    return out * 10 ** (gain_db / 20)


def tile(x, L, cycles=3):
    """Overlap-add one rendered cycle (with its tail) at sample-exact offsets: exactly periodic."""
    n = x.shape[-1]
    out = np.zeros(x.shape[:-1] + ((cycles - 1) * L + n,))
    for k in range(cycles):
        out[..., k * L:k * L + n] += x
    return out


# ---------------------------------------------------------------- export
def export_loop(x, loop_s, name, pre=0.25, post=0.25, bitrate='128k', outdir=None):
    """x holds three back-to-back cycles of a loop of loop_s seconds. Keeps [L - pre, 2L + post):
    playing from `pre` and looping between pre and pre + L is seamless."""
    L = int(round(loop_s * SR))
    a = L - int(pre * SR)
    b = 2 * L + int(post * SR)
    seg = x[:, a:b]
    return write_mp3(seg, name, bitrate, outdir)


def write_mp3(seg, name, bitrate='128k', outdir=None):
    from scipy.io import wavfile
    outdir = outdir or os.path.join(os.path.dirname(__file__), 'out')
    os.makedirs(outdir, exist_ok=True)
    wav = os.path.join(outdir, name + '.wav')
    mp3 = os.path.join(outdir, name + '.mp3')
    wavfile.write(wav, SR, (np.clip(seg.T, -1, 1) * 32767).astype(np.int16))
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', bitrate, '-ar', str(SR), mp3], check=True)
    return wav, mp3


def report(x, loop_s=None, label=''):
    pk = np.max(np.abs(x))
    msg = f'{label}: peak {20*np.log10(pk+1e-12):.1f} dBFS, rms {rms_db(x):.1f} dB'
    if loop_s:
        L = int(round(loop_s * SR))
        a, b = x[:, L - 2:L + 2], x[:, 2 * L - 2:2 * L + 2]
        msg += f', loop seam diff {np.max(np.abs(a - b)):.2e}'
    print(msg)
