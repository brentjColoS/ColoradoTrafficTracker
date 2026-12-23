from contextlib import closing
import json
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from unittest.mock import patch

import checkpoint as cp


def frame(minutes, count=1):
    stamp = f"2026-11-30T14:{minutes:02d}:01.123456Z"
    reports = [dict(id=f"{n:032x}", route="I25", direction="NORTHBOUND", longitude=-105,
                    latitude=40, speed=None, bearing=None, observedAt=stamp) for n in range(count)]
    return dict(completedAt=stamp, latestSourceAt=stamp if count else None, reports=reports)


class CheckpointTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.archive = Path(directory.name) / "test.sqlite3"
        self.target = Path(directory.name) / "replay.json"
        self.disk = self.enterContext(patch("checkpoint.shutil.disk_usage", return_value=SimpleNamespace(free=20 * 1024**3)))
        cp.initialize(self.archive)

    def capture(self, frames):
        with patch("checkpoint.query", return_value=iter(frames)) as query:
            result = cp.capture(self.archive)
            self.sql = query.call_args.args[0]
            return result

    def test_restore_private_incremental_and_repeat_after_live_retention(self):
        first = [frame(0), frame(5, 0), frame(15, 4)]
        added, last, digest = self.capture(first)
        self.assertEqual(added, 3)
        self.assertEqual(self.capture(first[-1:]), (0, last, digest))
        self.assertIn(last, self.sql)
        added, _, digest = self.capture([first[-1], frame(20)])
        self.assertEqual(added, 1)
        self.assertEqual(cp.verify(self.archive), (4, digest))
        self.assertEqual(cp.restore(self.archive, self.target, digest), 4)
        self.assertEqual(json.loads(self.target.read_text()), first + [frame(20)])
        for path in (self.archive, self.target):
            self.assertEqual(path.stat().st_mode & 0o077, 0)
        with self.assertRaises(FileExistsError):
            cp.initialize(self.archive)
        with self.assertRaises(cp.CheckpointError):
            cp.restore(self.archive, self.target, digest)

    def test_failure_mid_read_rolls_back_without_filling_missing_frames(self):
        _, _, digest = self.capture([frame(0)])

        def interrupted():
            yield frame(0)
            yield frame(5)
            raise cp.CheckpointError("Read failed")

        with self.assertRaises(cp.CheckpointError):
            self.capture(interrupted())
        self.assertEqual(cp.verify(self.archive), (1, digest))

    def test_bad_anchor_order_or_raw_id_rejected(self):
        _, _, digest = self.capture([frame(0)])
        bad = frame(5)
        bad["reports"][0]["id"] = "unexpected"
        for rows in ([frame(5)], [frame(0, 2)], [frame(0), frame(5), frame(5)], [frame(0), bad]):
            with self.assertRaises(cp.CheckpointError):
                self.capture(rows)
            self.assertEqual(cp.verify(self.archive), (1, digest))

    def test_tamper_and_truncation_fail_without_partial_output(self):
        _, _, digest = self.capture([frame(0), frame(5), frame(10)])
        for stamp in (frame(10)["completedAt"], frame(0)["completedAt"]):
            with closing(cp.open_private(self.archive, writable=True)) as db, db:
                db.execute("delete from frames where completed=?", (stamp,))
            with self.assertRaises(cp.CheckpointError):
                cp.restore(self.archive, self.target, digest)
            self.assertFalse(self.target.exists())

    def test_refuse_low_space_missing_or_exposed_archive(self):
        self.disk.return_value = SimpleNamespace(free=1)
        with self.assertRaisesRegex(cp.CheckpointError, "storage"):
            self.capture([frame(0)])
        self.archive.chmod(0o644)
        with self.assertRaisesRegex(cp.CheckpointError, "private"):
            cp.verify(self.archive)
        with self.assertRaises(cp.CheckpointError):
            cp.verify(self.target)
        self.assertFalse(self.target.exists())
