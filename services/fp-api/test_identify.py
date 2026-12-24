"""Run with `python -m unittest discover -s services/fp-api -p 'test_*.py'`."""
from __future__ import annotations

import tempfile
import unittest
import wave
from pathlib import Path

from fastapi import HTTPException, UploadFile

import main
from fingerprint import SR, decode_mono


class IdentifyTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "clip.wav"

    def test_only_the_start_of_a_long_clip_is_decoded(self):
        with wave.open(str(self.path), "wb") as wav:
            wav.setparams((1, 2, SR, 0, "NONE", "not compressed"))
            wav.writeframes(bytes(SR * 2 * 90))
        samples = decode_mono(self.path, max_seconds=main.MAX_CLIP_SECONDS)
        self.assertAlmostEqual(len(samples) / SR, main.MAX_CLIP_SECONDS, delta=0.1)
        self.assertAlmostEqual(len(decode_mono(self.path)) / SR, 90, delta=0.1)

    def test_unreadable_clip_does_not_expose_the_decoder_command(self):
        self.path.write_bytes(b"not audio")
        with self.path.open("rb") as file, self.assertLogs(main.logger):
            with self.assertRaises(HTTPException) as raised:
                main.identify(UploadFile(file, filename="clip"), top_n=5)
        self.assertEqual((raised.exception.status_code, raised.exception.detail),
                         (400, "Could not read this recording."))


if __name__ == "__main__":
    unittest.main()
