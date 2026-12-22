import hashlib
from pathlib import Path
import sqlite3
import tempfile
import unittest

import archive
import backup


class WeatherBackupTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        self.source = root / "live.sqlite3"
        self.source.with_suffix(".lock").touch()
        self.db = archive.connect(self.source)
        self.addCleanup(self.db.close)
        self.folder = root / "weather"
        self.index = self.folder / backup.INDEX
        self.target = root / "restored.sqlite3"
        self.now = 1_800_000_000
        self.a = dict(id="a", route="I25", updated=self.now, pavementF=32)
        self.b = dict(id="b", route="I70", updated=self.now, pavementF=0)
        self.record(self.now, [self.a, self.b])

    def record(self, at, rows, feed="stations"):
        seq = archive.reserve(self.db, feed, at)
        archive.finish(self.db, seq, at + 1, rows)

    def save(self):
        return backup.export(self.source, self.folder)

    def test_incremental_restore_preserves_history_across_parts_and_request_budget(self):
        first = self.save()
        first_index = self.index.read_bytes()
        self.assertEqual(first, hashlib.sha256(first_index).hexdigest())
        self.assertEqual(self.save(), first)
        self.record(self.now + 600, [self.a, dict(self.b, pavementF=-1)])
        self.record(self.now + 601, [dict(self.a, id="CO037", updated=self.now - 3600)], "iowa")
        self.record(self.now + 602, [], "pavement")
        seq = archive.reserve(self.db, "stations", self.now + 1200)
        archive.fail(self.db, seq, self.now + 1201, "HTTP 429", pause=True)
        checksum = self.save()
        self.assertTrue(self.index.read_bytes().startswith(first_index))
        self.assertEqual(len(self.index.read_bytes().splitlines()), 2)
        Path(str(self.index) + ".sha256").write_bytes(f"{checksum}  index.sha256\n".encode())
        self.assertEqual(backup.restore(self.folder, self.target), dict(readings=4, checks=5))
        restored = sqlite3.connect(self.target)
        self.addCleanup(restored.close)
        self.assertEqual(list(self.db.iterdump()), list(restored.iterdump()))
        for feed in ("stations", "pavement"):
            for seconds in (1, 603, 1201):
                at = self.now + seconds
                self.assertEqual(archive.snapshot(self.db, feed, at), archive.snapshot(restored, feed, at))
        self.assertIsNone(archive.reserve(restored, "pavement", self.now + 86400))
        self.assertIsNone(archive.reserve(restored, "iowa", self.now + 602))
        self.assertEqual(archive.readings(restored, "iowa", 0, self.now + 601), [])

    def test_damage_or_loss_blocks_restore_and_append_without_touching_live_data(self):
        self.save()
        self.record(self.now + 600, [self.a])
        checksum = self.save()
        intact = self.index.read_bytes()
        part = sorted(self.folder.glob("*.gz"))[-1]
        with self.assertRaises(FileExistsError):
            backup.restore(self.folder, self.source, checksum)
        with self.assertRaisesRegex(ValueError, "index checksum"):
            backup.restore(self.folder, self.target, "0" * 64)
        part.write_bytes(part.read_bytes()[:-1])
        for damage in ("truncated", "missing"):
            if damage == "missing":
                part.unlink()
            with self.assertRaises((ValueError, FileNotFoundError)):
                backup.restore(self.folder, self.target, checksum)
            self.assertFalse(self.target.exists())
            with self.assertRaises((ValueError, FileNotFoundError)):
                self.save()
            self.assertEqual(intact, self.index.read_bytes())
        self.assertEqual(self.db.execute("SELECT count(*) FROM checks").fetchone(), (2,))

    def test_unpublished_tail_does_not_replace_last_valid_restore_or_fork_history(self):
        first = self.save()
        index = self.index.read_bytes()
        self.record(self.now + 600, [self.a])
        self.save()
        self.index.write_bytes(index)
        with self.assertRaisesRegex(ValueError, "Unindexed"):
            self.save()
        self.assertEqual(backup.restore(self.folder, self.target, first)["checks"], 1)

    def test_mismatched_source_or_missing_prefix_cannot_extend_chain(self):
        self.save()
        self.record(self.now + 600, [self.a])
        self.save()
        index = self.index.read_bytes()
        with self.db:
            self.db.execute("UPDATE checks SET result='unexpected' WHERE seq=2")
        with self.assertRaisesRegex(ValueError, "History mismatch"):
            self.save()
        self.assertEqual(self.index.read_bytes(), index)
        self.index.write_bytes(index.splitlines(keepends=True)[1])
        with self.assertRaisesRegex(ValueError, "index entry"):
            self.save()

    def test_broken_new_snapshot_cannot_publish_an_unrestorable_part(self):
        first = self.save()
        self.record(self.now + 600, [self.a])
        for members in (None, archive.pack([]), archive.pack([99])):
            with self.db:
                self.db.execute("UPDATE checks SET members=? WHERE seq=2", (members,))
            with self.assertRaisesRegex(ValueError, "membership"):
                self.save()
            self.assertEqual(len(list(self.folder.glob("*.gz"))), 1)
        self.assertEqual(backup.restore(self.folder, self.target, first)["checks"], 1)

    def test_pause_change_alone_is_preserved(self):
        self.save()
        with self.db:
            self.db.execute("INSERT INTO paused VALUES('cdot','operator pause')")
        checksum = self.save()
        backup.restore(self.folder, self.target, checksum)
        with sqlite3.connect(self.target) as restored:
            self.addCleanup(restored.close)
            self.assertIsNone(archive.reserve(restored, "pavement", self.now + 900))
