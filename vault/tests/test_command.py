from __future__ import annotations

from io import StringIO
from unittest import mock

from django.core.management import CommandError, call_command

from vault import crypto
from vault.models import Credential
from vault.services import CredentialService
from vault.tests.base import KeyFileTestCase


def make_credential(password="StrongPass123!"):
    return CredentialService.create(
        {
            "kind": "domain",
            "target_value": "example.com",
            "email": "me@example.com",
            "username": "me",
            "phone": "",
            "password": password,
            "password_confirm": password,
            "policy": None,
            "label": "",
        }
    )


class CreateKeyCommandTestCase(KeyFileTestCase):
    def test_creates_key_when_missing(self):
        self.key_file.unlink()
        out = StringIO()
        call_command("createkey", stdout=out)
        self.assertTrue(self.key_file.exists())
        self.assertEqual(len(crypto.read_key()), 32)
        self.assertIn("Key created", out.getvalue())
        self.assertFalse((self.tmp_dir / f"{self.key_prefix}.tmp").exists())

    def test_cancel_keeps_existing_key(self):
        old_key = crypto.read_key()
        out = StringIO()
        with mock.patch("builtins.input", return_value="n"):
            call_command("createkey", stdout=out)
        self.assertEqual(crypto.read_key(), old_key)
        self.assertIn("Cancelled", out.getvalue())

    def test_override_with_confirmation_reencrypts(self):
        credential = make_credential()
        old_key = crypto.read_key()
        out = StringIO()
        with mock.patch("builtins.input", return_value="y"):
            call_command("createkey", stdout=out)

        new_key = crypto.read_key()
        self.assertNotEqual(old_key, new_key)
        stored = Credential.objects.get(pk=credential.pk)
        self.assertEqual(crypto.decrypt(stored.password_cipher, new_key), "StrongPass123!")
        with self.assertRaises(crypto.DecryptionError):
            crypto.decrypt(stored.password_cipher, old_key)
        self.assertIn("Re-encrypted 1 credential(s)", out.getvalue())
        self.assertFalse((self.tmp_dir / f"{self.key_prefix}.tmp").exists())
        self.assertFalse((self.tmp_dir / f"{self.key_prefix}_uneeded").exists())

    def test_override_with_yes_flag_reencrypts_all(self):
        passwords = ["FirstPass123!", "SecondPass456!", "ThirdPass789!"]
        for index, password in enumerate(passwords):
            CredentialService.create(
                {
                    "kind": "package",
                    "target_value": f"com.example.app{index}",
                    "email": f"user{index}@example.com",
                    "username": "",
                    "phone": "",
                    "password": password,
                    "password_confirm": password,
                    "policy": None,
                    "label": "",
                }
            )

        call_command("createkey", "--yes", stdout=StringIO())
        new_key = crypto.read_key()
        stored = Credential.objects.all()
        self.assertEqual(stored.count(), 3)
        self.assertEqual(
            {crypto.decrypt(item.password_cipher, new_key) for item in stored},
            set(passwords),
        )

    def test_override_refuses_when_data_cannot_be_decrypted(self):
        make_credential()
        other_key_file = self.tmp_dir / "other.txt"
        crypto.write_key(crypto.generate_key(), other_key_file)
        self.key_file.write_bytes(other_key_file.read_bytes())
        key_before = self.key_file.read_bytes()
        credential = Credential.objects.get()

        with self.assertRaises(CommandError):
            call_command("createkey", "--yes", stdout=StringIO())

        self.assertEqual(self.key_file.read_bytes(), key_before)
        self.assertFalse((self.tmp_dir / f"{self.key_prefix}.tmp").exists())
        credential.refresh_from_db()
        self.assertNotEqual(credential.password_cipher, "")

    def test_missing_key_with_existing_data_is_refused(self):
        make_credential()
        self.key_file.unlink()
        with self.assertRaises(CommandError):
            call_command("createkey", "--yes", stdout=StringIO())
        self.assertFalse(self.key_file.exists())
