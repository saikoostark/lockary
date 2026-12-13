from __future__ import annotations

from django.test import SimpleTestCase

from vault.passwords import (
    DEFAULT_POLICY,
    check_password,
    default_policy,
    generate_password,
    normalize_policy,
)


def codes(errors):
    return [item["code"] for item in errors]


class PasswordPolicyTestCase(SimpleTestCase):
    def test_default_policy_requires_all_classes(self):
        self.assertEqual(default_policy(), DEFAULT_POLICY)
        self.assertEqual(DEFAULT_POLICY["min_length"], 12)
        self.assertTrue(all(DEFAULT_POLICY[key] for key in (
            "has_lowercase",
            "has_uppercase",
            "has_number",
            "has_special",
        )))

    def test_strong_password_is_valid(self):
        self.assertEqual(check_password("StrongPass123!", DEFAULT_POLICY), [])

    def test_short_password_is_rejected(self):
        errors = check_password("Ab1!", DEFAULT_POLICY)
        self.assertIn("min_length", codes(errors))

    def test_each_missing_class_is_reported(self):
        self.assertIn(
            "missing_has_uppercase",
            codes(check_password("lowercase123!", DEFAULT_POLICY)),
        )
        self.assertIn(
            "missing_has_lowercase",
            codes(check_password("UPPERCASE123!", DEFAULT_POLICY)),
        )
        self.assertIn(
            "missing_has_number",
            codes(check_password("NoNumbersHere!", DEFAULT_POLICY)),
        )
        self.assertIn(
            "missing_has_special",
            codes(check_password("NoSpecialsHere123", DEFAULT_POLICY)),
        )

    def test_disabled_class_is_forbidden(self):
        policy = {**DEFAULT_POLICY, "has_special": False}
        errors = check_password("LettersNumbers123", policy)
        self.assertEqual(errors, [])

        errors = check_password("LettersNumbers123!", policy)
        self.assertIn("forbidden_has_special", codes(errors))

    def test_empty_password(self):
        self.assertEqual(codes(check_password("", DEFAULT_POLICY)), ["password_required"])

    def test_policy_normalization(self):
        normalized = normalize_policy({"min_length": 20, "has_special": False})
        self.assertEqual(normalized["min_length"], 20)
        self.assertFalse(normalized["has_special"])
        self.assertTrue(normalized["has_uppercase"])

    def test_invalid_policies_are_rejected(self):
        for policy in (
            {"min_length": 2},
            {"min_length": 200},
            {"min_length": "twelve"},
            {"has_special": "yes"},
            {"has_lowercase": False, "has_uppercase": False, "has_number": False, "has_special": False},
            "policy",
        ):
            with self.assertRaises(ValueError):
                normalize_policy(policy)

    def test_generated_passwords_match_policy(self):
        policies = [
            DEFAULT_POLICY,
            {**DEFAULT_POLICY, "min_length": 32},
            {**DEFAULT_POLICY, "has_special": False},
            {
                "min_length": 8,
                "has_lowercase": True,
                "has_uppercase": True,
                "has_number": True,
                "has_special": False,
            },
            {
                "min_length": 16,
                "has_lowercase": True,
                "has_uppercase": False,
                "has_number": False,
                "has_special": False,
            },
        ]
        for policy in policies:
            for _ in range(20):
                password = generate_password(policy)
                self.assertEqual(check_password(password, policy), [], (policy, password))
                self.assertEqual(len(password), normalize_policy(policy)["min_length"])

    def test_generation_is_random(self):
        passwords = {generate_password(DEFAULT_POLICY) for _ in range(30)}
        self.assertGreater(len(passwords), 1)
