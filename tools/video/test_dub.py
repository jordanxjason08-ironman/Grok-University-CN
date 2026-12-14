"""Offline integration check using synthetic tones and a three-second test pattern."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from dub import render


class DubTest(unittest.TestCase):
    def test_local_round_trip(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            source, manifest, output = (folder / name for name in ("en.mp4", "cues.json", "result.mp4"))
            subprocess.run([
                "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=128x72:r=24:d=3",
                "-f", "lavfi", "-i", "sine=f=440:d=3:r=48000",
                "-c:v", "libx264", "-c:a", "aac", source,
            ], check=True, timeout=30)
            subprocess.run([
                "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=f=600:d=1:r=24000", folder / "take.wav",
            ], check=True, timeout=30)
            rows = [
                dict(start=0.1, end=1.0, en="One", zh="一", take="take.wav"),
                dict(start=1.2, end=2.4, en="Two", zh="二", take="take.wav"),
            ]
            manifest.write_text(json.dumps(rows), encoding="utf-8")
            self.assertEqual(render(source, manifest, output), 2)
            streams = subprocess.check_output([
                "ffprobe", "-v", "error", "-of", "json", "-show_entries",
                "stream=codec_type:stream_tags=language", output,
            ], timeout=30)
            self.assertEqual(
                [(s["codec_type"], s["tags"]["language"]) for s in json.loads(streams)["streams"][1:]],
                [("audio", "zho"), ("audio", "eng"), ("subtitle", "zho"), ("subtitle", "eng")],
            )
            with self.assertRaisesRegex(FileExistsError, "different .mp4 path"):
                render(source, manifest, output)
            rows[1]["start"] = 0.5
            manifest.write_text(json.dumps(rows), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Cue 2: use ordered, non-overlapping times"):
                render(source, manifest, folder / "bad.mp4")
            self.assertFalse((folder / "bad.mp4").exists())


if __name__ == "__main__":
    unittest.main()
