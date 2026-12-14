"""Build a bilingual MP4 from an English MP4 and reviewed, local Mandarin recordings."""

import argparse
import json
import math
import os
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

from audit import stream_proof
from mix import level, solve, stretch
from speech import RATE


def timestamp(seconds):
    minutes, milliseconds = divmod(round(seconds * 1000), 60_000)
    hours, minutes = divmod(minutes, 60)
    seconds, milliseconds = divmod(milliseconds, 1000)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d},{milliseconds:03d}"


def captions(rows, lang, start, end):
    return "".join(
        f"{i}\n{timestamp(row[start])} --> {timestamp(row[end])}\n{row[lang]}\n\n"
        for i, row in enumerate(rows, 1)
    )


def plan(manifest, duration):
    entries = json.loads(manifest.read_text(encoding="utf-8"))
    if not isinstance(entries, list) or not entries:
        raise ValueError("Expected a nonempty JSON array of cues.")
    rows = []
    for i, item in enumerate(entries, 1):
        if not isinstance(item, dict):
            raise ValueError(f"Cue {i} must be an object.")
        for key in ("en", "zh", "take"):
            value = item.get(key)
            if not isinstance(value, str) or not value.strip() or len(value.splitlines()) != 1:
                raise ValueError(f"Cue {i}: supply a nonempty, single-line {key}.")
        for key in ("start", "end"):
            if type(item.get(key)) not in (int, float) or not math.isfinite(item[key]):
                raise ValueError(f"Cue {i}: {key} must be a time in seconds.")
        earliest = rows[-1]["end"] if rows else 0
        if not earliest <= item["start"] < item["end"] <= duration:
            raise ValueError(f"Cue {i}: use ordered, non-overlapping times inside the video.")
        if item["end"] - item["start"] < 0.10:
            raise ValueError(f"Cue {i}: measure intervals of at least 100 ms.")
        take = (manifest.parent / item["take"]).resolve()
        if not take.is_relative_to(manifest.parent) or not take.is_file():
            raise ValueError(f"Cue {i}: use a local WAV under the manifest directory.")
        info = sf.info(take)
        if info.format != "WAV" or info.samplerate != RATE or info.channels != 1 or info.frames < RATE // 10:
            raise ValueError(f"Cue {i}: supply a mono {RATE} Hz WAV of at least 100 ms.")
        rows.append(dict(start=item["start"], end=item["end"], en=item["en"].strip(),
                         zh=item["zh"].strip(), take=take, spoken=info.frames / RATE))
    solve(rows, duration)
    return rows


def mix(rows, duration, folder):
    track = np.zeros(round(duration * RATE), dtype=np.float32)
    last = 0
    for i, row in enumerate(rows, 1):
        first, stop = round(row["in"] * RATE), round(row["out"] * RATE)
        if not last <= first < stop <= len(track):
            raise ValueError(f"Cue {i}: check the source timing.")
        if row["speed"] > 1.30:
            raise ValueError(f"Cue {i}: record a shorter take to keep speech below 1.30x.")
        x, rate = sf.read(row["take"], dtype="float32")
        if rate != RATE or x.ndim != 1 or len(x) != round(row["spoken"] * RATE):
            raise ValueError(f"Cue {i}: the WAV changed. Retry with stable input.")
        track[first:stop] = level(stretch(x, stop - first))
        last = stop
    peak = float(np.max(np.abs(track)))
    if peak > 0.92:
        track *= 0.92 / peak
    sf.write(folder / "voice.wav", track, RATE, subtype="PCM_16")
    (folder / "zh.srt").write_text(captions(rows, "zh", "in", "out"), encoding="utf-8")
    (folder / "en.srt").write_text(captions(rows, "en", "start", "end"), encoding="utf-8")


def render(source, manifest, output):
    if output.exists() or output.is_symlink():
        raise FileExistsError("Output already exists. Choose a different .mp4 path.")
    if source.suffix.lower() != ".mp4" or output.suffix.lower() != ".mp4":
        raise ValueError("Use .mp4 for source and output.")
    source, manifest = source.resolve(strict=True), manifest.resolve(strict=True)
    probe = subprocess.run([
        "ffprobe", "-v", "error", "-of", "json", "-show_entries",
        "format=duration:stream=codec_type,codec_name", source,
    ], capture_output=True, check=True, timeout=120)
    meta = json.loads(probe.stdout)
    duration = float(meta["format"]["duration"])
    for kind, codec in (("audio", "aac"), ("video", "h264")):
        stream = next((s for s in meta["streams"] if s["codec_type"] == kind), None)
        if not stream or stream["codec_name"] != codec:
            raise ValueError(f"Input must have {codec} as the first {kind} stream.")
    rows = plan(manifest, duration)
    with tempfile.TemporaryDirectory(dir=output.parent) as work:
        folder = Path(work)
        mix(rows, duration, folder)
        tmp = folder / "bilingual.mp4"
        subprocess.run([
            "ffmpeg", "-nostdin", "-v", "error", "-xerror", "-copyts", "-i", source,
            "-i", folder / "voice.wav", "-i", folder / "zh.srt", "-i", folder / "en.srt",
            "-map", "0:v:0", "-map", "1:a:0", "-map", "0:a:0", "-map", "2:s:0", "-map", "3:s:0",
            "-map_metadata", "-1", "-map_chapters", "-1", "-c:v", "copy", "-c:a:1", "copy",
            "-c:a:0", "aac", "-b:a:0", "96k", "-ar:a:0", "48000", "-c:s", "mov_text",
            "-disposition:a:0", "default", "-disposition:a:1", "0",
            "-disposition:s:0", "default", "-disposition:s:1", "0",
            "-metadata:s:a:0", "language=zho", "-metadata:s:a:1", "language=eng",
            "-metadata:s:s:0", "language=zho", "-metadata:s:s:1", "language=eng",
            "-avoid_negative_ts", "disabled", "-movie_timescale", "720000", "-movflags", "+faststart", tmp,
        ], check=True, timeout=3600)
        for original, result in (("v:0", "v:0"), ("a:0", "a:1")):
            if stream_proof(source, original) != stream_proof(tmp, result):
                raise ValueError(f"{original}: packet or timestamp mismatch. No output written.")
        os.link(tmp, output)  # Publish atomically without replacing another job's file.
    return len(rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        count = render(args.source, args.manifest, args.output)
    except (ValueError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
        parser.error(str(exc))
    print(f"{count} take(s) aligned. Video and English stream verified.")
