from contextlib import redirect_stdout
from datetime import UTC, datetime
import hashlib
import io
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

import checkpoint
import health


class WinterHealthTest(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.now = 1790000000
        self.live = dict(live=self.now, last=self.now, same=True, failure=False, gaps=0)
        self.enterContext(patch("health.checkpoint.query", return_value=[self.live]))
        self.enterContext(patch("health.time.time", return_value=self.now))
        self.enterContext(patch("health.WEATHER", root / "weather.sqlite3"))
        self.enterContext(patch("health.EXPORT", root))
        self.enterContext(patch("checkpoint.DATABASE", root / "plows.sqlite3"))
        checkpoint.initialize(checkpoint.DATABASE)
        at = datetime.fromtimestamp(self.now, UTC).strftime(checkpoint.STAMP)
        with patch("checkpoint.since", return_value=[dict(completedAt=at, latestSourceAt=None, reports=[])]), \
                patch("checkpoint.shutil.disk_usage") as usage:
            usage.return_value.free = 20 * 1024**3
            checkpoint.capture(checkpoint.DATABASE)
        self.db = sqlite3.connect(health.WEATHER)
        self.addCleanup(self.db.close)
        with self.db:
            self.db.execute("create table checks(feed, started, received, result)")
            self.db.execute("create table paused(provider)")
            for feed in health.INTERVALS:
                self.db.execute("insert into checks values (?,?,?, 'ok')", (feed, self.now, self.now))
        self.part = root / datetime.fromtimestamp(self.now, UTC).strftime("weather-00000001-%Y%m%dT%H%M%SZ.json.gz")
        self.part.write_bytes(b"weather")
        digest = hashlib.sha256(b"weather").hexdigest()
        (root / "index.sha256").write_text(f"{digest}  {self.part.name}\n")

    def test_empty_snapshot_is_not_failure(self):
        with redirect_stdout(io.StringIO()):
            self.assertEqual(health.main(), 0)
        self.assertEqual(list(health.plows(self.now)), [])

    def test_defer_archive_mismatch_while_current_snapshot_commits(self):
        self.live.update(same=False)
        self.assertEqual(list(health.plows(self.now + 5)), [])
        self.assertIn("PLOW_HISTORY", list(health.plows(self.now + 60))[0])
        self.live.update(same=True, failure=True)
        self.assertIn("PLOW_FETCH", list(health.plows(self.now))[0])
        self.assertIn("PLOW_STALE", list(health.plows(self.now + 901))[0])

    def test_pauses_stale_receipts_and_corrupt_exports_report_independently(self):
        with self.db:
            self.db.execute("insert into paused values ('cdot')")
            self.db.execute("update checks set received=? where feed='pavement'", (self.now - 2500,))
            self.db.execute("insert into checks values ('pavement', ?, ?, 'HTTP 502')", (self.now, self.now))
        self.part.write_bytes(b"tampered")
        output = io.StringIO()
        with patch("health.checkpoint.query", side_effect=RuntimeError("private detail")), redirect_stdout(output):
            self.assertEqual(health.main(), 1)
        self.assertNotIn("private detail", output.getvalue())
        for reason in ("WINTER_READ", "WEATHER_PAUSED", "WEATHER_STALE: check pavement", "WEATHER_EXPORT"):
            self.assertIn(reason, output.getvalue())

    def test_stale_checkpoint_and_export(self):
        self.assertIn("PLOW_CHECKPOINT", list(health.saved(self.now + 1801))[0])
        self.assertIn("30 hours", list(health.weather_export(self.now + 31 * 3600))[0])
