"""Time local takes against source cues, preserve pitch and normalize speech."""

import subprocess

import numpy as np
import osqp
import pyloudnorm as pyln
from scipy import signal, sparse

from speech import RATE

METER = pyln.Meter(RATE, block_size=0.25)


def solve(rows, total):
    # Variables per row: start, end, extra time that would be needed at 1.2x.
    # Soft pace limit lets us flag overly dense translations for re-recording.
    n = len(rows)
    penalties = []
    bounds = []

    def goal(c, target, weight):
        penalties.append((c, target, weight))

    def bound(c, lo, hi):
        bounds.append((c, lo, hi))

    for i, r in enumerate(rows):
        s, e, k = i * 3, i * 3 + 1, i * 3 + 2
        a, b = r["start"], r["end"]
        native = r["spoken"]
        goal({s: 1}, a, 3.5)
        goal({e: 1}, b, 1.25)
        goal({e: 1, s: -1}, native, 0.32)
        goal({k: 1}, 0, 21.0)
        bound({s: 1}, max(0.012, a - 2.15), min(total, a + 2.45))
        bound({e: 1}, max(0, b - 50), min(total - 0.015, b + 2.3))
        # Leave room for the demonstration instead of slowing down the voice.
        bound({e: 1, s: -1}, min(0.13, native), native)
        bound({e: 1, s: -1, k: 1}, native / 1.20, np.inf)
        bound({k: 1}, 0, np.inf)
        if i:
            prev = rows[i - 1]
            orig_gap = max(0.0, a - prev["end"])
            min_gap = 0.088 if orig_gap < 0.8 else min(0.24, orig_gap * 0.5)
            bound({s: 1, s - 2: -1}, min_gap, np.inf)
            goal({s: 1, s - 2: -1}, max(0.18, orig_gap), 3.2 if orig_gap < 0.8 else 0.35)

    def mat(data):
        values = []
        ii = []
        jj = []
        for i, (vec, _, _) in enumerate(data):
            for j, w in vec.items():
                ii.append(i)
                jj.append(j)
                values.append(float(w))
        return sparse.csc_matrix((values, (ii, jj)), shape=(len(data), n * 3))

    coeff = mat(penalties)
    trans = coeff.T @ sparse.diags([j[2] for j in penalties])
    q = -2 * trans @ np.array([j[1] for j in penalties])
    qp = osqp.OSQP()
    qp.setup(
        P=sparse.triu(2 * trans @ coeff, format="csc"),
        q=q,
        A=mat(bounds),
        l=np.array([j[1] for j in bounds]),
        u=np.array([j[2] for j in bounds]),
        eps_abs=0.00001,
        eps_rel=1e-8,
        max_iter=25000,
        polishing=True,
        verbose=False,
    )
    sol = qp.solve()
    if not sol.info.status.startswith("solved"):
        raise ValueError(sol.info.status)
    for r, (s, e, k) in zip(rows, sol.x.reshape(n, 3)):
        r["in"] = round(float(s), 5)
        r["out"] = round(float(e), 5)
        r["speed"] = round(r["spoken"] / (r["out"] - r["in"]), 4)


def stretch(x, count):
    """Preserve pitch with WSOLA. Pad before tempo processing so the last consonant survives."""
    scale = len(x) / count
    if abs(scale - 1) < 0.0005:
        return signal.resample(x, count).astype("float32")
    before = round(0.03 * RATE)
    data = np.pad(x, (before, round(0.11 * RATE))).astype("<f4")
    cmd = [
        "ffmpeg",
        "-nostdin",
        "-v",
        "error",
        "-f",
        "f32le",
        "-ar",
        str(RATE),
        "-ac",
        "1",
        "-i",
        "-",
        "-af",
        f"atempo={scale:.9f}",
        "-ar",
        str(RATE),
        "-f",
        "f32le",
        "-",
    ]
    buf = subprocess.run(cmd, check=True, input=data.tobytes(), capture_output=True, timeout=60).stdout
    out = np.frombuffer(buf, dtype="<f4")
    pos = max(0, round(before / scale) - int(0.012 * RATE))
    if np.max(np.abs(out[:pos]), initial=0) > 0.008:
        pos = 0
    out = out[pos:]
    nonzero = np.flatnonzero(np.abs(out) > 0.002)
    if not len(nonzero):
        raise ValueError("silent audio")
    # Shorten only padding. In case of tempo rounding, resample the remaining audio to fit.
    useful = min(len(out), max(count, int(nonzero[-1]) + int(0.006 * RATE)))
    return signal.resample(out[:useful], count).astype("float32") if useful != count else out[:count].copy()


def level(x):
    x = signal.sosfilt(signal.butter(2, 72, "highpass", fs=RATE, output="sos"), x)
    x = signal.lfilter([1.08, -0.08], [1], x).astype("float32")
    loud = METER.integrated_loudness(np.pad(x, (0, max(0, int(RATE * 0.3) - len(x)))))
    if not np.isfinite(loud):
        raise ValueError("invalid loudness")
    x = x * 10 ** ((-18.6 - loud) / 20)
    # A small lookahead avoids hard-clipping consonants. Reserve 3 dB for
    # interpolated and AAC reconstruction peaks, without lowering whole takes.
    if np.max(np.abs(x)) > 0.70:
        from scipy.ndimage import maximum_filter1d

        step = RATE // 500
        peaks = np.maximum.reduceat(np.abs(x), np.arange(0, len(x), step))
        # At least 8ms before and 24ms after each peak are held at full gain reduction.
        span = maximum_filter1d(peaks, size=23, origin=5, mode="nearest")
        g = np.minimum(1.0, 0.70 / np.maximum(span, 1e-7))
        smooth = np.convolve(np.pad(g, (4, 4), mode="edge"), np.hanning(9) / 4, mode="valid")
        x *= np.interp(np.arange(len(x)), (np.arange(len(g)) + 0.5) * step, smooth)
    ramps = np.linspace(0, 1, 100)
    x[:100] *= ramps
    x[-100:] *= ramps[::-1]
    return x
