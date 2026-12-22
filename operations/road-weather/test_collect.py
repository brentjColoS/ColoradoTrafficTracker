import contextlib
import io
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import Mock, patch

import archive
import collect


class CollectionTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "archive.sqlite3"
        self.db = archive.connect(self.path)
        self.addCleanup(self.db.close)
        self.now = 1_800_000_000

    def record(self, rows, start, feed="pavement"):
        seq = archive.reserve(self.db, feed, start)
        self.assertIsNotNone(seq)
        archive.finish(self.db, seq, start + 2, rows)

    def test_rolling_limits_charge_failed_and_interrupted_requests_across_restarts(self):
        # One check per minute with a second process arriving at the same moment.
        with contextlib.closing(sqlite3.connect(self.path)) as other:
            for feed, ceiling in (("stations", 144), ("pavement", 96), ("iowa", 24)):
                for minute in range(1440):
                    at = self.now + minute * 60
                    seq = archive.reserve(self.db, feed, at)
                    self.assertIsNone(archive.reserve(other, feed, at))
                    if seq and minute % 3 == 0:
                        archive.fail(self.db, seq, at + 1, "timeout")
                self.assertEqual(other.execute(
                    "SELECT count(*) FROM checks WHERE feed=?", (feed,)).fetchone()[0], ceiling)
                self.assertIsNone(archive.reserve(other, feed, self.now + 86399))
                self.assertIsNotNone(archive.reserve(other, feed, self.now + 86400))

    def test_refusal_stops_both_cdot_endpoints_but_not_iowa(self):
        client = Mock(return_value=(429, None))
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertFalse(collect.collect(self.db, "stations", client, lambda: self.now))
        with contextlib.closing(archive.connect(self.path)) as reopened:
            for feed in ("stations", "pavement"):
                collect.collect(reopened, feed, client, lambda: self.now + 86401)
            self.assertIsNotNone(archive.reserve(reopened, "iowa", self.now))
        client.assert_called_once()

    def test_malformed_timeout_and_redirect_are_not_retried_or_empty_reports(self):
        client = Mock(side_effect=[(200, b"{}"), TimeoutError(), (302, None)])
        with contextlib.redirect_stderr(io.StringIO()):
            for i, expected in enumerate(("ValueError", "TimeoutError", "HTTP 302")):
                now = self.now + 900 * i
                self.assertFalse(collect.collect(self.db, "pavement", client, lambda: now))
                check = archive.snapshot(self.db, "pavement", now)
                self.assertEqual((check["rows"], check["result"]), (None, expected))
                collect.collect(self.db, "pavement", client, lambda: now + 899)
        self.assertEqual(client.call_count, 3)

    def test_corrections_empty_checks_and_interrupted_checks_in_replay(self):
        row = dict(id="1", route="I70", updated=self.now - 5, text="Wet")
        corrected = dict(row, text="Snow")
        self.record([row], self.now)
        self.record([row], self.now + 900)
        self.record([corrected], self.now + 1800)
        self.record([], self.now + 2700)
        archive.reserve(self.db, "pavement", self.now + 3600)
        def at(offset):
            return archive.snapshot(self.db, "pavement", self.now + offset)
        self.assertIsNone(at(1))
        self.assertEqual(at(1801)["rows"], [row])
        self.assertEqual(at(1802)["rows"], [corrected])
        self.assertEqual(at(2702)["rows"], [])
        self.assertEqual(at(3601)["result"], "interrupted")
        self.assertIsNone(at(3601)["rows"])
        self.assertEqual(self.db.execute("SELECT count(*) FROM readings").fetchone()[0], 2)

    def test_late_iowa_backfill_does_not_rewrite_cdot_or_earlier_knowledge(self):
        station = dict(id="a", route="I70", updated=self.now, latitude=39.5,
                       longitude=-105.8, airF=30, pavementF=None)
        other = dict(station, id="b", updated=self.now - 50, airF=29, pavementF=24)
        self.record([station], self.now, "stations")
        self.record([other], self.now + 600, "iowa")
        self.record([other], self.now + 4200, "iowa")
        self.assertEqual(collect.summary(self.db, self.now + 601)["comparisons24h"], [])
        summary = collect.summary(self.db, self.now + 4300)
        report, = summary["comparisons24h"]
        self.assertEqual((report["iemReceived"], report["airDeltaF"]), (self.now + 602, 1))
        self.assertIsNone(report["pavementDeltaF"])
        self.assertEqual(summary["iowa24h"], 1)
        self.assertEqual(archive.snapshot(self.db, "stations", self.now + 4300)["rows"], [station])

    def test_restored_archive_keeps_snapshot_due_times_and_provider_pause(self):
        row = dict(route="I25", id="a", updated=self.now, airF=35)
        self.record([row], self.now, "stations")
        self.record([], self.now + 1, "pavement")
        seq = archive.reserve(self.db, "iowa", self.now + 2)
        archive.fail(self.db, seq, self.now + 3, "HTTP 429", pause=True)
        target = self.path.with_name("handoff.sqlite3")
        with contextlib.closing(sqlite3.connect(target)) as restored:
            self.db.backup(restored)
            self.assertEqual(restored.execute("PRAGMA integrity_check").fetchone(), ("ok",))
            self.assertEqual(archive.snapshot(restored, "stations", self.now + 5)["rows"], [row])
            client = Mock()
            for feed in collect.SOURCES:
                collect.collect(restored, feed, client, lambda: self.now + 599)
            client.assert_not_called()
            self.assertIsNotNone(archive.reserve(restored, "stations", self.now + 600))
            self.assertIsNone(archive.reserve(restored, "iowa", self.now + 86400))

    def test_missing_archive_cannot_silently_restart_with_fresh_allowances(self):
        missing = self.path.with_name("missing.sqlite3")
        with patch("sys.argv", ["collect", str(missing)]), patch("shutil.disk_usage") as usage:
            usage.return_value.free = collect.MIN_FREE + 1
            with self.assertRaises(sqlite3.OperationalError):
                collect.main()
        self.assertFalse(missing.exists())


if __name__ == "__main__":
    unittest.main()
