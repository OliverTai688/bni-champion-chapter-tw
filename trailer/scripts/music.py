"""Synthesize a soft, royalty-free backing track for the trailer.

Reads src/timeline.json + src/timing.json so the arrangement follows the scenes:
pad only under the intro, pulse + arpeggio under the feature tour, a held breath
on the teaser line, then a brighter lift for the coming-soon modules.
Needs `pip install numpy`. Writes public/audio/bgm.wav.
"""

import json
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
timeline = json.loads((ROOT / "src" / "timeline.json").read_text(encoding="utf-8"))
timing = json.loads((ROOT / "src" / "timing.json").read_text(encoding="utf-8"))

SR = 44100
FPS = timing["fps"]
bounds = {}
cursor = 0.0
for scene in timeline["scenes"]:
    frames = timing["leadFrames"] + int(np.ceil(scene["duration"] * FPS)) + timing["tailFrames"]
    bounds[scene["id"]] = (cursor, cursor + frames / FPS)
    cursor += frames / FPS
TOTAL = cursor

BPM = 96
BEAT = 60 / BPM
BAR = BEAT * 4
n = int(TOTAL * SR)
t = np.arange(n) / SR
mix = np.zeros(n)


def hz(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


# C  –  G/B  –  Am7  –  Fmaj7, one bar each.
CHORDS = [
    [48, 55, 60, 64, 67],
    [47, 55, 59, 62, 67],
    [45, 52, 57, 60, 64],
    [41, 53, 57, 60, 64],
]


def add(signal: np.ndarray, start: float) -> None:
    a = int(start * SR)
    if a >= n:
        return
    b = min(n, a + len(signal))
    mix[a:b] += signal[: b - a]


def section(start: float, end: float, fade: float = 0.6) -> np.ndarray:
    """Envelope that is 1 inside [start, end] with soft edges."""
    return np.clip((t - start) / fade, 0, 1) * np.clip((end - t) / fade, 0, 1)


tour = section(bounds["home"][0], bounds["console"][1])
lift = section(bounds["one-to-one"][0], bounds["outro"][1] - 1.0)
rhythm = np.clip(tour + lift, 0, 1)

bars = int(np.ceil(TOTAL / BAR))
for bar in range(bars):
    chord = CHORDS[bar % 4]
    start = bar * BAR

    # Pad: slow attack, overlapping release.
    length = int((BAR + 1.2) * SR)
    tt = np.arange(length) / SR
    env = np.clip(tt / 0.9, 0, 1) * np.clip((BAR + 1.2 - tt) / 1.2, 0, 1)
    pad = np.zeros(length)
    for note in chord:
        f = hz(note)
        pad += np.sin(2 * np.pi * f * tt) + 0.5 * np.sin(2 * np.pi * f * 1.004 * tt)
        pad += 0.18 * np.sin(2 * np.pi * f * 2 * tt)
    add(pad * env * 0.05, start)

    # Arpeggio: eighth notes walking up the chord, one octave above.
    pattern = [1, 2, 3, 4, 3, 2, 3, 4]
    for step, index in enumerate(pattern):
        when = start + step * BEAT / 2
        f = hz(chord[index] + 12)
        length = int(0.5 * SR)
        tt = np.arange(length) / SR
        pluck = (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(2 * np.pi * f * 2 * tt)) * np.exp(-tt * 7)
        pluck *= np.clip(tt / 0.004, 0, 1)
        gate = rhythm[min(n - 1, int(when * SR))]
        bright = 1 + 0.5 * lift[min(n - 1, int(when * SR))]
        add(pluck * 0.085 * gate * bright, when)

    # Soft kick on every beat, bass on beats 1 and 3.
    for beat in range(4):
        when = start + beat * BEAT
        gate = rhythm[min(n - 1, int(when * SR))]
        length = int(0.28 * SR)
        tt = np.arange(length) / SR
        sweep = 46 + 70 * np.exp(-tt * 26)
        kick = np.sin(2 * np.pi * np.cumsum(sweep) / SR) * np.exp(-tt * 13)
        add(kick * 0.30 * gate, when)
        if beat in (0, 2):
            length = int(BEAT * 1.8 * SR)
            tt = np.arange(length) / SR
            bass = np.sin(2 * np.pi * hz(chord[0] - 12) * tt) * np.exp(-tt * 2.2) * np.clip(tt / 0.01, 0, 1)
            add(bass * 0.16 * gate, when)

# Master: fade in/out, gentle limiter, normalize.
mix *= np.clip(t / 1.5, 0, 1) * np.clip((TOTAL - t) / 2.5, 0, 1)
mix = np.tanh(mix * 1.6)
mix = mix / np.max(np.abs(mix)) * 0.7

stereo = np.stack([mix, np.roll(mix, int(0.012 * SR))], axis=1)
out = ROOT / "public" / "audio" / "bgm.wav"
with wave.open(str(out), "wb") as handle:
    handle.setnchannels(2)
    handle.setsampwidth(2)
    handle.setframerate(SR)
    handle.writeframes((stereo * 32767).astype("<i2").tobytes())
print(f"bgm {TOTAL:.2f}s -> {out}")
