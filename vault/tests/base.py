from __future__ import annotations

import shutil
import tempfile
from pathlib import Path

from django.conf import settings
from django.test import TestCase, override_settings

from vault import crypto


class KeyFileTestCase(TestCase):
    """Base test case with a temporary key file."""

    def setUp(self):
        super().setUp()
        self.tmp_dir = Path(tempfile.mkdtemp(prefix="lockary-test-"))
        self.addCleanup(shutil.rmtree, self.tmp_dir, ignore_errors=True)
        self.key_prefix = settings.LOCKARY_KEY_PREFIX
        self.key_file = self.tmp_dir / f"{self.key_prefix}.txt"
        crypto.write_key(crypto.generate_key(), self.key_file)
        self.settings_override = override_settings(LOCKARY_KEY_FILE=self.key_file)
        self.settings_override.enable()
        self.addCleanup(self.settings_override.disable)
