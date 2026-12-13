from __future__ import annotations

import base64
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from django.conf import settings
from django.test import SimpleTestCase, override_settings

from vault import crypto


class CryptoTestCase(SimpleTestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.key_file = Path(self.tmp.name) / f"{settings.LOCKARY_KEY_PREFIX}.txt"
        self.override = override_settings(LOCKARY_KEY_FILE=self.key_file)
        self.override.enable()
        self.addCleanup(self.override.disable)

    def test_roundtrip(self):
        key = crypto.generate_key()
        token = crypto.encrypt("p@ssw0rd-مثال-123", key)
        self.assertEqual(crypto.decrypt(token, key), "p@ssw0rd-مثال-123")

    def test_ciphertext_is_not_plaintext(self):
        key = crypto.generate_key()
        token = crypto.encrypt("SuperSecret123!", key)
        self.assertNotIn("SuperSecret123!", token)
        self.assertTrue(token.startswith("v1:"))

    def test_same_plaintext_gives_different_ciphertexts(self):
        key = crypto.generate_key()
        first = crypto.encrypt("same-password", key)
        second = crypto.encrypt("same-password", key)
        self.assertNotEqual(first, second)
        self.assertEqual(crypto.decrypt(first, key), crypto.decrypt(second, key))

    def test_wrong_key_is_rejected(self):
        token = crypto.encrypt("secret", crypto.generate_key())
        with self.assertRaises(crypto.DecryptionError):
            crypto.decrypt(token, crypto.generate_key())

    def test_tampered_token_is_rejected(self):
        key = crypto.generate_key()
        token = crypto.encrypt("secret", key)
        raw = bytearray(base64.urlsafe_b64decode(token[3:]))
        raw[-1] ^= 0xFF
        tampered = "v1:" + base64.urlsafe_b64encode(bytes(raw)).decode()
        with self.assertRaises(crypto.DecryptionError):
            crypto.decrypt(tampered, key)

    def test_bad_token_formats_are_rejected(self):
        key = crypto.generate_key()
        for token in ("", "plain-text", "v2:abcd", "v1:not-base64!!", "v1:AAAA"):
            with self.assertRaises(crypto.DecryptionError):
                crypto.decrypt(token, key)

    def test_key_file_roundtrip(self):
        key = crypto.generate_key()
        crypto.write_key(key, self.key_file)
        self.assertEqual(crypto.read_key(), key)
        self.assertTrue(crypto.key_status())

    def test_missing_key_file(self):
        with self.assertRaises(crypto.KeyFileError):
            crypto.read_key()
        self.assertFalse(crypto.key_status())

    def test_invalid_key_files(self):
        self.key_file.write_text("not a key\n", encoding="utf-8")
        with self.assertRaises(crypto.KeyFileError):
            crypto.read_key()
        self.key_file.write_text("", encoding="utf-8")
        with self.assertRaises(crypto.KeyFileError):
            crypto.read_key()
        short = base64.urlsafe_b64encode(b"short").decode()
        self.key_file.write_text(short + "\n", encoding="utf-8")
        with self.assertRaises(crypto.KeyFileError):
            crypto.read_key()

    def test_key_file_comments_are_ignored(self):
        key = crypto.generate_key()
        self.key_file.write_text(
            "# Lockary master key\n\n" + crypto.encode_key(key) + "\n", encoding="utf-8"
        )
        self.assertEqual(crypto.read_key(), key)

    def test_encrypt_requires_text(self):
        with self.assertRaises(TypeError):
            crypto.encrypt(b"bytes")  # type: ignore[arg-type]
