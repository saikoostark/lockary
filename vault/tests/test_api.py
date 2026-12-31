from __future__ import annotations

import json

from django.test import override_settings
from rest_framework.test import APITestCase

from vault import crypto
from vault.models import Credential, TargetKind
from vault.tests.base import KeyFileTestCase

BASE = "/api"


class ApiTestCase(KeyFileTestCase, APITestCase):
    def payload(self, **overrides):
        data = {
            "kind": "domain",
            "target": "example.com",
            "email": "me@example.com",
            "username": "me",
            "phone": "+15551234567",
            "password": "StrongPass123!",
            "password_confirm": "StrongPass123!",
        }
        data.update(overrides)
        return data

    def create(self, **overrides):
        response = self.client.post(
            f"{BASE}/credentials/", self.payload(**overrides), format="json"
        )
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()["data"]

    def test_health_and_metadata(self):
        response = self.client.get(f"{BASE}/health/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["data"]["key_available"])

        response = self.client.get(f"{BASE}/metadata/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [item["value"] for item in response.json()["data"]["kinds"]],
            ["domain", "package"],
        )
        self.assertIn("default_policy", response.json()["data"])

    def test_create_returns_envelope_and_201(self):
        body = self.create()
        self.assertEqual(body["target"]["value"], "example.com")
        self.assertEqual(body["email"], "me@example.com")
        self.assertNotIn("password", body)
        self.assertNotIn("password_cipher", body)
        credential = Credential.objects.get(pk=body["id"])
        self.assertEqual(
            crypto.decrypt(credential.password_cipher), "StrongPass123!"
        )

    def test_create_validation_errors_are_deterministic(self):
        response = self.client.post(
            f"{BASE}/credentials/",
            self.payload(password="weak", password_confirm="weak"),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["error"]["code"], "validation_error")
        self.assertIn("password", body["error"]["details"])

        response = self.client.post(
            f"{BASE}/credentials/",
            self.payload(email="", username="", phone=""),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("identity", response.json()["error"]["details"])

        response = self.client.post(
            f"{BASE}/credentials/",
            self.payload(password_confirm="Mismatch123!"),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("password_confirm", response.json()["error"]["details"])

    def test_create_rejects_missing_fields(self):
        response = self.client.post(f"{BASE}/credentials/", {}, format="json")
        self.assertEqual(response.status_code, 400)
        details = response.json()["error"]["details"]
        for field in ("kind", "target", "password", "password_confirm"):
            self.assertIn(field, details)

    def test_list_is_paginated_and_hides_passwords(self):
        for index in range(12):
            self.create(
                target=f"site{index}.com",
                email=f"user{index}@example.com",
                username=f"user{index}",
            )

        response = self.client.get(f"{BASE}/credentials/?page=2&page_size=5")
        self.assertEqual(response.status_code, 200)
        data = response.json()["data"]
        self.assertEqual(len(data["items"]), 5)
        self.assertEqual(data["pagination"]["total"], 12)
        self.assertEqual(data["pagination"]["total_pages"], 3)
        self.assertTrue(data["pagination"]["has_next"])
        for item in data["items"]:
            self.assertNotIn("password", item)
            self.assertNotIn("password_cipher", item)
        self.assertNotIn("password_cipher", json.dumps(data))

    def test_invalid_pagination(self):
        response = self.client.get(f"{BASE}/credentials/?page=0")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"]["code"], "validation_error")

        response = self.client.get(f"{BASE}/credentials/?page_size=500")
        self.assertEqual(response.status_code, 400)

    def test_search_filters_and_combine(self):
        self.create(target="github.com", email="dev@example.com", username="dev")
        self.create(
            target="com.github.android",
            kind="package",
            email="mobile@example.com",
            username="mobile",
            phone="",
        )

        response = self.client.post(
            f"{BASE}/credentials/search/", {"target": "github"}, format="json"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["pagination"]["total"], 2)

        response = self.client.post(
            f"{BASE}/credentials/search/",
            {"domain": "github", "email": "mobile", "combine": "and"},
            format="json",
        )
        self.assertEqual(response.json()["data"]["pagination"]["total"], 0)

        response = self.client.post(
            f"{BASE}/credentials/search/",
            {"domain": "github", "email": "mobile", "combine": "or"},
            format="json",
        )
        self.assertEqual(response.json()["data"]["pagination"]["total"], 2)

        response = self.client.post(
            f"{BASE}/credentials/search/", {"package": "github"}, format="json"
        )
        self.assertEqual(response.json()["data"]["pagination"]["total"], 1)

    def test_search_invalid_combine_and_kind(self):
        response = self.client.post(
            f"{BASE}/credentials/search/", {"combine": "xor"}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("combine", response.json()["error"]["details"])

        response = self.client.post(
            f"{BASE}/credentials/search/",
            {"kind": "website"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_search_with_stacked_blocks(self):
        self.create(target="github.com", email="dev@example.com", username="dev")
        self.create(
            target="com.github.android",
            kind="package",
            email="mobile@example.com",
            username="mobile",
            phone="",
        )

        response = self.client.post(
            f"{BASE}/credentials/search/",
            {
                "blocks": [
                    {"field": "target", "value": "github"},
                    {"field": "email", "value": "mobile", "connector": "and"},
                ]
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["data"]["pagination"]["total"], 1)

        response = self.client.post(
            f"{BASE}/credentials/search/",
            {
                "blocks": [
                    {"field": "target", "value": "github"},
                    {"field": "email", "value": "mobile", "connector": "or"},
                ]
            },
            format="json",
        )
        self.assertEqual(response.json()["data"]["pagination"]["total"], 2)

        response = self.client.post(
            f"{BASE}/credentials/search/",
            {"blocks": [{"field": "kind", "value": "package"}]},
            format="json",
        )
        self.assertEqual(response.json()["data"]["pagination"]["total"], 1)

        response = self.client.post(
            f"{BASE}/credentials/search/",
            {"blocks": [{"field": "kind", "value": "app"}]},
            format="json",
        )
        self.assertEqual(response.status_code, 400)

        response = self.client.post(
            f"{BASE}/credentials/search/",
            {"blocks": [{"field": "wrong", "value": "x"}]},
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_search_with_nested_groups(self):
        self.create(target="github.com", email="dev@example.com", username="dev")
        self.create(target="github.com", email="other@example.com", username="other")
        self.create(target="gitlab.com", email="dev@example.com", username="dev2")
        self.create(target="gitlab.com", email="other@example.com", username="other2")

        # (target github AND email dev) OR (target gitlab AND email other)
        response = self.client.post(
            f"{BASE}/credentials/search/",
            {
                "groups": {
                    "type": "group",
                    "connector": "or",
                    "children": [
                        {
                            "type": "group",
                            "connector": "and",
                            "children": [
                                {"field": "target", "value": "github"},
                                {"field": "email", "value": "dev"},
                            ],
                        },
                        {
                            "type": "group",
                            "connector": "and",
                            "children": [
                                {"field": "target", "value": "gitlab"},
                                {"field": "email", "value": "other"},
                            ],
                        },
                    ],
                }
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["data"]["pagination"]["total"], 2)

        # (target github OR target gitlab) AND email dev
        response = self.client.post(
            f"{BASE}/credentials/search/",
            {
                "groups": {
                    "connector": "and",
                    "children": [
                        {
                            "type": "group",
                            "connector": "or",
                            "children": [
                                {"type": "condition", "field": "target", "value": "github"},
                                {"type": "condition", "field": "target", "value": "gitlab"},
                            ],
                        },
                        {"type": "condition", "field": "email", "value": "dev"},
                    ],
                }
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["data"]["pagination"]["total"], 2)

        # Empty conditions are ignored, so this is only email=dev.
        response = self.client.post(
            f"{BASE}/credentials/search/",
            {
                "groups": {
                    "type": "group",
                    "connector": "and",
                    "children": [
                        {"type": "condition", "field": "target", "value": ""},
                        {"type": "condition", "field": "email", "value": "dev"},
                    ],
                }
            },
            format="json",
        )
        self.assertEqual(response.json()["data"]["pagination"]["total"], 2)

    def test_search_rejects_bad_groups(self):
        for body in (
            {"groups": {"type": "xor"}},
            {"groups": {"type": "group", "connector": "xor", "children": []}},
            {"groups": {"type": "condition", "field": "wrong", "value": "x"}},
            {"groups": {"type": "condition", "field": "target", "value": 5}},
            {"groups": {"type": "group", "children": "nope"}},
        ):
            response = self.client.post(
                f"{BASE}/credentials/search/", body, format="json"
            )
            self.assertEqual(response.status_code, 400, body)

    def test_search_phone(self):
        self.create(phone="+201001234567")
        response = self.client.post(
            f"{BASE}/credentials/search/", {"phone": "0100123"}, format="json"
        )
        self.assertEqual(response.json()["data"]["pagination"]["total"], 1)

    def test_detail_get_update_and_404(self):
        created = self.create()
        response = self.client.get(f"{BASE}/credentials/{created['id']}/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["id"], created["id"])

        response = self.client.patch(
            f"{BASE}/credentials/{created['id']}/",
            {"email": "new@example.com"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["email"], "new@example.com")

        response = self.client.put(
            f"{BASE}/credentials/{created['id']}/",
            {"password": "AnotherPass456!", "password_confirm": "AnotherPass456!"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)

        response = self.client.get(f"{BASE}/credentials/999999/")
        self.assertEqual(response.status_code, 404)
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["error"]["code"], "not_found")

    def test_secret_route(self):
        created = self.create()
        response = self.client.get(f"{BASE}/credentials/{created['id']}/secret/")
        self.assertEqual(response.status_code, 200)
        data = response.json()["data"]
        self.assertEqual(data["password"], "StrongPass123!")
        self.assertTrue(data["qr_code"].startswith("data:image/png;base64,"))
        self.assertIsNotNone(data["last_accessed_at"])

        response = self.client.get(f"{BASE}/credentials/{created['id']}/")
        self.assertIsNotNone(response.json()["data"]["last_accessed_at"])

        response = self.client.post(f"{BASE}/credentials/{created['id']}/secret/")
        self.assertEqual(response.status_code, 405)

    def test_qr_route_for_each_field(self):
        created = self.create(
            email="me@example.com", username="johndoe", phone="+15551234567"
        )
        for field in ("password", "email", "username", "phone"):
            response = self.client.get(
                f"{BASE}/credentials/{created['id']}/qr/{field}/"
            )
            self.assertEqual(response.status_code, 200, field)
            data = response.json()["data"]
            self.assertEqual(data["field"], field)
            self.assertTrue(data["qr_code"].startswith("data:image/png;base64,"))

        response = self.client.get(f"{BASE}/credentials/{created['id']}/qr/unknown/")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"]["code"], "validation_error")

        empty = self.create(target="empty.com", email="", username="onlyuser", phone="")
        response = self.client.get(f"{BASE}/credentials/{empty['id']}/qr/email/")
        self.assertEqual(response.status_code, 400)

        response = self.client.get(f"{BASE}/credentials/999999/qr/email/")
        self.assertEqual(response.status_code, 404)

        response = self.client.delete(f"{BASE}/credentials/{created['id']}/qr/email/")
        self.assertEqual(response.status_code, 405)

    def test_recovery_email_is_stored_masked_in_dialog_and_has_qr(self):
        created = self.create(recovery_email="backup@example.com")
        self.assertEqual(created["recovery_email"], "backup@example.com")

        response = self.client.patch(
            f"{BASE}/credentials/{created['id']}/",
            {"recovery_email": "other@example.com"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["recovery_email"], "other@example.com")

        response = self.client.get(
            f"{BASE}/credentials/{created['id']}/qr/recovery_email/"
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()["data"]
        self.assertEqual(data["field"], "recovery_email")
        self.assertTrue(data["qr_code"].startswith("data:image/png;base64,"))

        empty = self.create(target="norecovery.com", email="me@example.com")
        self.assertEqual(empty["recovery_email"], "")
        response = self.client.get(
            f"{BASE}/credentials/{empty['id']}/qr/recovery_email/"
        )
        self.assertEqual(response.status_code, 400)

    def test_authenticator_list_and_create(self):
        response = self.client.get(f"{BASE}/authenticators/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["items"], [])

        response = self.client.post(
            f"{BASE}/authenticators/", {"name": "Authy"}, format="json"
        )
        self.assertEqual(response.status_code, 201, response.content)
        created = response.json()["data"]
        self.assertEqual(created["name"], "Authy")

        response = self.client.post(
            f"{BASE}/authenticators/", {"name": "  authy "}, format="json"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["id"], created["id"])

        self.client.post(
            f"{BASE}/authenticators/", {"name": "Google Authenticator"}, format="json"
        )
        response = self.client.get(f"{BASE}/authenticators/?search=auth")
        names = [item["name"] for item in response.json()["data"]["items"]]
        self.assertEqual(names, ["Authy", "Google Authenticator"])

        response = self.client.post(
            f"{BASE}/authenticators/", {"name": "  "}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("name", response.json()["error"]["details"])

        response = self.client.delete(f"{BASE}/authenticators/")
        self.assertEqual(response.status_code, 405)

    def test_credential_with_authenticator(self):
        created = self.create(authenticator="Authy")
        self.assertEqual(created["authenticator"], "Authy")

        response = self.create(target="other.com", authenticator="authy")
        self.assertEqual(response["authenticator"], "Authy")

        response = self.client.patch(
            f"{BASE}/credentials/{created['id']}/",
            {"authenticator": "Microsoft Authenticator"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["authenticator"], "Microsoft Authenticator")

        response = self.client.patch(
            f"{BASE}/credentials/{created['id']}/",
            {"authenticator": ""},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["authenticator"], "")

    def test_delete(self):
        created = self.create()
        response = self.client.delete(f"{BASE}/credentials/{created['id']}/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"], {"deleted": True, "id": created["id"]})
        self.assertFalse(Credential.objects.filter(pk=created["id"]).exists())

    def test_duplicates_endpoint(self):
        created = self.create()
        response = self.client.get(
            f"{BASE}/credentials/duplicates/",
            {
                "kind": "domain",
                "target": "Example.com",
                "email": "me@example.com",
            },
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()["data"]
        self.assertTrue(data["has_matches"])
        self.assertEqual(data["matches"][0]["id"], created["id"])

        response = self.client.get(
            f"{BASE}/credentials/duplicates/",
            {"kind": "domain", "target": "example.com", "email": "x@example.com"},
        )
        self.assertFalse(response.json()["data"]["has_matches"])

    def test_password_generate_and_validate(self):
        response = self.client.post(
            f"{BASE}/passwords/generate/",
            {"policy": {"min_length": 20, "has_special": False}},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        password = response.json()["data"]["password"]
        self.assertEqual(len(password), 20)

        response = self.client.post(
            f"{BASE}/passwords/validate/",
            {"password": password, "policy": {"min_length": 20, "has_special": False}},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["data"]["valid"])

        response = self.client.post(
            f"{BASE}/passwords/validate/", {"password": "weak"}, format="json"
        )
        self.assertFalse(response.json()["data"]["valid"])
        self.assertTrue(response.json()["data"]["errors"])

    def test_grouped_returns_targets_newest_first_and_pages_groups(self):
        self.create(target="old.com", email="a@example.com")
        self.create(target="old.com", email="b@example.com")
        self.create(target="mid.com", email="m@example.com")
        self.create(target="new.com", email="n@example.com")

        response = self.client.post(
            f"{BASE}/credentials/grouped/",
            {"page": 1, "page_size": 2},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        data = response.json()["data"]
        values = [group["target"]["value"] for group in data["groups"]]
        self.assertEqual(values, ["new.com", "mid.com"])
        self.assertEqual(data["groups"][0]["credential_count"], 1)
        self.assertIsNotNone(data["groups"][0]["latest_created_at"])
        self.assertEqual(data["pagination"]["total"], 3)
        self.assertEqual(data["pagination"]["total_pages"], 2)
        self.assertTrue(data["pagination"]["has_next"])
        self.assertEqual(data["total_credentials"], 4)
        self.assertNotIn("password_cipher", json.dumps(data))
        self.assertNotIn("password", json.dumps(data))

        response = self.client.post(
            f"{BASE}/credentials/grouped/",
            {"page": 2, "page_size": 2},
            format="json",
        )
        data = response.json()["data"]
        self.assertEqual([g["target"]["value"] for g in data["groups"]], ["old.com"])
        self.assertEqual(data["groups"][0]["credential_count"], 2)
        self.assertFalse(data["pagination"]["has_next"])

    def test_grouped_applies_search_filters(self):
        self.create(target="github.com", email="dev@example.com")
        self.create(target="github.com", email="other@example.com")
        self.create(target="gitlab.com", email="dev@example.com")

        response = self.client.post(
            f"{BASE}/credentials/grouped/",
            {"email": "dev"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        data = response.json()["data"]
        counts = {g["target"]["value"]: g["credential_count"] for g in data["groups"]}
        self.assertEqual(counts, {"gitlab.com": 1, "github.com": 1})
        self.assertEqual(data["pagination"]["total"], 2)
        self.assertEqual(data["total_credentials"], 2)

    def test_credentials_for_one_target(self):
        first = self.create(target="example.com", email="one@example.com")
        second = self.create(target="example.com", email="two@example.com")
        self.create(target="other.com", email="three@example.com")
        target_id = first["target"]["id"]

        response = self.client.post(
            f"{BASE}/credentials/target/{target_id}/", {}, format="json"
        )
        self.assertEqual(response.status_code, 200, response.content)
        data = response.json()["data"]
        self.assertEqual(data["pagination"]["total"], 2)
        self.assertEqual(
            {item["id"] for item in data["items"]},
            {first["id"], second["id"]},
        )
        self.assertTrue(all(item["target"]["id"] == target_id for item in data["items"]))

        response = self.client.post(
            f"{BASE}/credentials/target/{target_id}/",
            {"email": "one"},
            format="json",
        )
        self.assertEqual(response.json()["data"]["pagination"]["total"], 1)

        response = self.client.post(
            f"{BASE}/credentials/target/999999/", {}, format="json"
        )
        self.assertEqual(response.status_code, 404)

        response = self.client.get(f"{BASE}/credentials/target/{target_id}/")
        self.assertEqual(response.status_code, 405)

    def test_tokens_are_encrypted_and_managed_with_the_credential(self):
        created = self.create(
            tokens=[
                {"label": "Read", "token": "tok_one_123"},
                {"label": "Write", "token": "tok_two_456"},
            ]
        )
        self.assertEqual(created["token_count"], 2)
        self.assertEqual(len(created["tokens"]), 2)
        self.assertNotIn("tok_one_123", json.dumps(created))
        self.assertNotIn("token_cipher", json.dumps(created))
        by_label = {item["label"]: item["id"] for item in created["tokens"]}
        first_id = by_label["Read"]
        second_id = by_label["Write"]

        response = self.client.get(f"{BASE}/tokens/{first_id}/secret/")
        self.assertEqual(response.status_code, 200)
        data = response.json()["data"]
        self.assertEqual(data["token"], "tok_one_123")
        self.assertEqual(data["credential_id"], created["id"])

        # Update one label and keep its saved token, add one token, delete the other.
        response = self.client.patch(
            f"{BASE}/credentials/{created['id']}/",
            {
                "tokens": [
                    {"id": first_id, "label": "Read only", "token": ""},
                    {"label": "New", "token": "tok_three_789"},
                ]
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        body = response.json()["data"]
        self.assertEqual(body["token_count"], 2)
        labels = sorted(item["label"] for item in body["tokens"])
        self.assertEqual(labels, ["New", "Read only"])
        ids = {item["id"] for item in body["tokens"]}
        self.assertIn(first_id, ids)
        self.assertNotIn(second_id, ids)
        response = self.client.get(f"{BASE}/tokens/{first_id}/secret/")
        self.assertEqual(response.json()["data"]["token"], "tok_one_123")
        response = self.client.get(f"{BASE}/tokens/{second_id}/secret/")
        self.assertEqual(response.status_code, 404)

        # Empty list removes all tokens.
        response = self.client.patch(
            f"{BASE}/credentials/{created['id']}/", {"tokens": []}, format="json"
        )
        self.assertEqual(response.json()["data"]["token_count"], 0)

        # A token of another credential cannot be updated here.
        other = self.create(target="other.com", tokens=[{"label": "x", "token": "t"}])
        response = self.client.patch(
            f"{BASE}/credentials/{created['id']}/",
            {"tokens": [{"id": other["tokens"][0]["id"], "label": "y", "token": ""}]},
            format="json",
        )
        self.assertEqual(response.status_code, 400)

        response = self.client.post(
            f"{BASE}/credentials/",
            self.payload(target="notoken.com", tokens=[{"label": "x", "token": ""}]),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("tokens", response.json()["error"]["details"])

        response = self.client.post(f"{BASE}/tokens/{first_id}/secret/")
        self.assertEqual(response.status_code, 405)

        # The credential secret includes each token with its QR code.
        response = self.client.patch(
            f"{BASE}/credentials/{created['id']}/",
            {"tokens": [{"label": "Read only", "token": "tok_one_123"}]},
            format="json",
        )
        response = self.client.get(f"{BASE}/credentials/{created['id']}/secret/")
        self.assertEqual(response.status_code, 200)
        data = response.json()["data"]
        self.assertEqual(len(data["tokens"]), 1)
        self.assertEqual(data["tokens"][0]["label"], "Read only")
        self.assertEqual(data["tokens"][0]["token"], "tok_one_123")
        self.assertTrue(
            data["tokens"][0]["qr_code"].startswith("data:image/png;base64,")
        )

    def test_token_filters_and_ordering(self):
        with_tokens = self.create(
            target="has.com",
            email="a@example.com",
            tokens=[
                {"label": "one", "token": "t1"},
                {"label": "two", "token": "t2"},
            ],
        )
        one_token = self.create(
            target="one.com",
            email="b@example.com",
            tokens=[{"label": "one", "token": "t3"}],
        )
        no_token = self.create(target="none.com", email="c@example.com")

        def search(body):
            response = self.client.post(
                f"{BASE}/credentials/search/", body, format="json"
            )
            self.assertEqual(response.status_code, 200, response.content)
            return response.json()["data"]

        self.assertEqual(search({"tokens": "has"})["pagination"]["total"], 2)
        self.assertEqual(search({"tokens": "none"})["pagination"]["total"], 1)
        self.assertEqual(search({"tokens": "any"})["pagination"]["total"], 3)
        response = self.client.post(
            f"{BASE}/credentials/search/", {"tokens": "wrong"}, format="json"
        )
        self.assertEqual(response.status_code, 400)

        tree = search(
            {
                "groups": {
                    "type": "condition",
                    "field": "tokens",
                    "value": "has",
                }
            }
        )
        self.assertEqual(tree["pagination"]["total"], 2)

        # A credential with two tokens is not repeated.
        ordered = search({"tokens": "has", "ordering": "-token_count"})
        self.assertEqual(
            [item["target"]["value"] for item in ordered["items"]],
            ["has.com", "one.com"],
        )
        self.assertEqual(ordered["items"][0]["token_count"], 2)
        self.assertNotIn("t1", json.dumps(ordered))

        response = self.client.post(
            f"{BASE}/credentials/grouped/", {"tokens": "has"}, format="json"
        )
        data = response.json()["data"]
        self.assertEqual(data["pagination"]["total"], 2)
        self.assertEqual(data["total_credentials"], 2)

        response = self.client.post(
            f"{BASE}/credentials/grouped/", {"tokens": "none"}, format="json"
        )
        data = response.json()["data"]
        self.assertEqual([g["target"]["value"] for g in data["groups"]], ["none.com"])

        target_id = with_tokens["target"]["id"]
        response = self.client.post(
            f"{BASE}/credentials/target/{target_id}/", {"tokens": "none"}, format="json"
        )
        self.assertEqual(response.json()["data"]["pagination"]["total"], 0)
        response = self.client.post(
            f"{BASE}/credentials/target/{target_id}/", {"tokens": "has"}, format="json"
        )
        self.assertEqual(response.json()["data"]["pagination"]["total"], 1)
        self.assertEqual(response.json()["data"]["items"][0]["id"], with_tokens["id"])
        self.assertNotEqual(no_token["id"], one_token["id"])

    def test_method_not_allowed(self):
        response = self.client.put(f"{BASE}/credentials/", {}, format="json")
        self.assertEqual(response.status_code, 405)
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["error"]["code"], "method_not_allowed")

    def test_missing_key_returns_503(self):
        created = self.create()
        self.key_file.unlink()
        response = self.client.get(f"{BASE}/credentials/{created['id']}/secret/")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["error"]["code"], "key_unavailable")

        response = self.client.post(
            f"{BASE}/credentials/",
            self.payload(target="other.com"),
            format="json",
        )
        self.assertEqual(response.status_code, 503)

    def test_destroying_old_key_hides_password(self):
        created = self.create()
        self.key_file.write_text(crypto.encode_key(crypto.generate_key()) + "\n", encoding="utf-8")
        response = self.client.get(f"{BASE}/credentials/{created['id']}/secret/")
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json()["error"]["code"], "decryption_failed")
