from __future__ import annotations

from django.db import IntegrityError, transaction
from django.test import TestCase

from vault.exceptions import NotFoundError, ValidationError
from vault.models import Authenticator, Credential, Target, TargetKind
from vault.services import AuthenticatorService, CredentialService
from vault.tests.base import KeyFileTestCase


class TargetModelTestCase(TestCase):
    def test_domain_is_lowercased_and_unique_ignoring_case(self):
        target = Target.objects.create(kind=TargetKind.DOMAIN, value="  Example.COM ")
        self.assertEqual(target.value, "example.com")
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Target.objects.create(kind=TargetKind.DOMAIN, value="EXAMPLE.com")

    def test_same_value_can_exist_as_domain_and_package(self):
        Target.objects.create(kind=TargetKind.DOMAIN, value="telegram.org")
        Target.objects.create(kind=TargetKind.PACKAGE, value="telegram.org")
        self.assertEqual(Target.objects.filter(value="telegram.org").count(), 2)


class AuthenticatorServiceTestCase(TestCase):
    def test_get_or_create_ignores_case_and_spaces(self):
        first, created = AuthenticatorService.get_or_create("  Authy ")
        self.assertTrue(created)
        self.assertEqual(first.name, "Authy")

        second, created = AuthenticatorService.get_or_create("authy")
        self.assertFalse(created)
        self.assertEqual(second.pk, first.pk)
        self.assertEqual(Authenticator.objects.count(), 1)

    def test_empty_name_is_rejected(self):
        with self.assertRaises(ValidationError):
            AuthenticatorService.get_or_create("   ")


class CredentialServiceTestCase(KeyFileTestCase):
    def valid_data(self, **overrides):
        data = {
            "kind": TargetKind.DOMAIN,
            "target_value": "example.com",
            "email": "me@example.com",
            "username": "me",
            "phone": "+15551234567",
            "password": "StrongPass123!",
            "password_confirm": "StrongPass123!",
            "policy": None,
            "label": "Personal",
        }
        data.update(overrides)
        return data

    def test_create_encrypts_the_password(self):
        credential = CredentialService.create(self.valid_data())
        stored = Credential.objects.get(pk=credential.pk)
        self.assertNotIn("StrongPass123!", stored.password_cipher)
        self.assertTrue(stored.password_cipher.startswith("v1:"))
        self.assertEqual(credential.target.value, "example.com")
        self.assertEqual(credential.email, "me@example.com")
        self.assertEqual(credential.username, "me")
        self.assertEqual(credential.phone, "+15551234567")

    def test_create_reuses_the_target(self):
        first = CredentialService.create(self.valid_data())
        second = CredentialService.create(
            self.valid_data(email="other@example.com", username="", phone="")
        )
        self.assertEqual(first.target_id, second.target_id)
        self.assertEqual(Target.objects.count(), 1)

    def test_create_requires_an_identity(self):
        with self.assertRaises(ValidationError) as ctx:
            CredentialService.create(self.valid_data(email="", username="", phone=""))
        self.assertIn("identity", ctx.exception.details)

    def test_create_requires_a_matching_confirmation(self):
        with self.assertRaises(ValidationError):
            CredentialService.create(self.valid_data(password_confirm="Different123!"))

    def test_create_rejects_weak_password(self):
        with self.assertRaises(ValidationError) as ctx:
            CredentialService.create(self.valid_data(password="weak", password_confirm="weak"))
        self.assertIn("password", ctx.exception.details)

    def test_create_rejects_bad_kind(self):
        with self.assertRaises(ValidationError):
            CredentialService.create(self.valid_data(kind="website"))

    def test_update_reencrypts_when_password_changes(self):
        credential = CredentialService.create(self.valid_data())
        old_cipher = credential.password_cipher

        updated = CredentialService.update(
            credential,
            {"password": "NewStrong456!", "password_confirm": "NewStrong456!"},
        )
        self.assertNotEqual(updated.password_cipher, old_cipher)
        self.assertEqual(CredentialService.reveal(credential.pk)["password"], "NewStrong456!")

    def test_update_identity(self):
        credential = CredentialService.create(self.valid_data())
        updated = CredentialService.update(credential, {"email": "new@example.com"})
        self.assertEqual(updated.email, "new@example.com")

    def test_recovery_email_and_authenticator(self):
        credential = CredentialService.create(
            self.valid_data(
                recovery_email="backup@example.com", authenticator="Authy"
            )
        )
        self.assertEqual(credential.recovery_email, "backup@example.com")
        self.assertEqual(credential.authenticator.name, "Authy")

        updated = CredentialService.update(
            credential, {"recovery_email": "", "authenticator": ""}
        )
        self.assertEqual(updated.recovery_email, "")
        self.assertIsNone(updated.authenticator)

        result = CredentialService.qr_code(
            CredentialService.update(
                credential, {"recovery_email": "backup@example.com"}
            ).pk,
            "recovery_email",
        )
        self.assertEqual(result["field"], "recovery_email")

    def test_update_rejects_empty_identity(self):
        credential = CredentialService.create(self.valid_data())
        with self.assertRaises(ValidationError):
            CredentialService.update(
                credential, {"email": "", "username": "", "phone": ""}
            )

    def test_reveal_returns_password_qr_and_updates_last_access(self):
        credential = CredentialService.create(self.valid_data())
        self.assertIsNone(credential.last_accessed_at)

        result = CredentialService.reveal(credential.pk)
        self.assertEqual(result["password"], "StrongPass123!")
        self.assertTrue(result["qr_code"].startswith("data:image/png;base64,"))
        self.assertIsNotNone(result["last_accessed_at"])

        credential.refresh_from_db()
        self.assertIsNotNone(credential.last_accessed_at)

    def test_reveal_missing_credential(self):
        with self.assertRaises(NotFoundError):
            CredentialService.reveal(999999)

    def test_duplicates_are_detected(self):
        credential = CredentialService.create(self.valid_data())
        result = CredentialService.check_duplicate_warning(
            kind=TargetKind.DOMAIN,
            target_value="EXAMPLE.com",
            email="ME@example.com",
        )
        self.assertTrue(result["has_matches"])
        self.assertEqual(result["matches"][0]["id"], credential.pk)

        none = CredentialService.check_duplicate_warning(
            kind=TargetKind.DOMAIN, target_value="example.com", email="nobody@example.com"
        )
        self.assertFalse(none["has_matches"])

    def test_duplicates_require_the_same_target(self):
        CredentialService.create(self.valid_data())
        result = CredentialService.check_duplicate_warning(
            kind=TargetKind.DOMAIN, target_value="other.com", email="me@example.com"
        )
        self.assertFalse(result["has_matches"])

    def test_delete(self):
        credential = CredentialService.create(self.valid_data())
        CredentialService.delete(credential)
        self.assertFalse(Credential.objects.filter(pk=credential.pk).exists())

    def test_list_and_search(self):
        CredentialService.create(self.valid_data())
        CredentialService.create(
            self.valid_data(
                kind=TargetKind.PACKAGE,
                target_value="com.example.app",
                email="other@example.com",
                username="other",
                phone="",
            )
        )
        listing = CredentialService.list(page=1, page_size=10)
        self.assertEqual(listing["pagination"]["total"], 2)
        self.assertNotIn("password", listing["items"][0])

        found = CredentialService.search({"target": "example"}, page=1, page_size=10)
        self.assertEqual(found["pagination"]["total"], 2)

        found = CredentialService.search(
            {"target": "example", "email": "other"}, combine="and", page=1, page_size=10
        )
        self.assertEqual(found["pagination"]["total"], 1)

        found = CredentialService.search(
            {"domain": "example", "package": "example"}, combine="or", page=1, page_size=10
        )
        self.assertEqual(found["pagination"]["total"], 2)
