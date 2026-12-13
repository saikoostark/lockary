"""Password policy, validation and generation.

Each policy flag means "this character class is allowed and must appear".
When a flag is off, the matching characters are not accepted at all. This
supports sites that allow only letters and numbers, for example.
"""

from __future__ import annotations

import secrets
import string
from typing import Any

SPECIAL_CHARS = "!@#$%^&*()-_=+[]{};:,.?/|~"

MIN_ALLOWED_LENGTH = 4
MAX_ALLOWED_LENGTH = 128

_POLICY_FLAGS = ("has_lowercase", "has_uppercase", "has_number", "has_special")

DEFAULT_POLICY: dict[str, Any] = {
    "min_length": 12,
    "has_lowercase": True,
    "has_uppercase": True,
    "has_number": True,
    "has_special": True,
}

_LOWER = string.ascii_lowercase
_UPPER = string.ascii_uppercase
_NUMBERS = string.digits


def default_policy() -> dict[str, Any]:
    return dict(DEFAULT_POLICY)


def normalize_policy(raw: Any = None) -> dict[str, Any]:
    """Return a complete, valid policy. Raise ValueError on bad input."""
    policy = default_policy()
    if raw is None:
        return policy
    if not isinstance(raw, dict):
        raise ValueError("The password policy must be an object.")

    for flag in _POLICY_FLAGS:
        if flag in raw:
            if not isinstance(raw[flag], bool):
                raise ValueError(f"Policy field '{flag}' must be true or false.")
            policy[flag] = raw[flag]

    if "min_length" in raw:
        value = raw["min_length"]
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError("Policy field 'min_length' must be a number.")
        if not MIN_ALLOWED_LENGTH <= value <= MAX_ALLOWED_LENGTH:
            raise ValueError(
                f"'min_length' must be between {MIN_ALLOWED_LENGTH} and {MAX_ALLOWED_LENGTH}."
            )
        policy["min_length"] = value

    if not any(policy[flag] for flag in _POLICY_FLAGS):
        raise ValueError("At least one character class must be allowed.")

    return policy


def _classes_used(password: str) -> dict[str, bool]:
    return {
        "has_lowercase": any(char in _LOWER for char in password),
        "has_uppercase": any(char in _UPPER for char in password),
        "has_number": any(char in _NUMBERS for char in password),
        "has_special": any(char in SPECIAL_CHARS for char in password),
    }


def check_password(password: str, policy: dict[str, Any] | None = None) -> list[dict[str, str]]:
    """Return a stable list of problems. An empty list means the password is valid."""
    rules = normalize_policy(policy)
    errors: list[dict[str, str]] = []

    if not isinstance(password, str) or not password:
        return [{"code": "password_required", "message": "The password is required."}]

    if len(password) < rules["min_length"]:
        errors.append(
            {
                "code": "min_length",
                "message": f"The password must be at least {rules['min_length']} characters.",
            }
        )

    used = _classes_used(password)
    labels = {
        "has_lowercase": "lowercase letter",
        "has_uppercase": "uppercase letter",
        "has_number": "number",
        "has_special": "special character",
    }
    for flag in _POLICY_FLAGS:
        if rules[flag] and not used[flag]:
            errors.append(
                {
                    "code": f"missing_{flag}",
                    "message": f"The password needs at least one {labels[flag]}.",
                }
            )
        if not rules[flag] and used[flag]:
            errors.append(
                {
                    "code": f"forbidden_{flag}",
                    "message": f"This password policy does not allow a {labels[flag]}.",
                }
            )

    return errors


def generate_password(policy: dict[str, Any] | None = None) -> str:
    """Generate a password that fits the policy."""
    rules = normalize_policy(policy)
    pools = {
        "has_lowercase": _LOWER,
        "has_uppercase": _UPPER,
        "has_number": _NUMBERS,
        "has_special": SPECIAL_CHARS,
    }
    required = [pools[flag] for flag in _POLICY_FLAGS if rules[flag]]
    everything = "".join(required)

    characters = [secrets.choice(pool) for pool in required]
    while len(characters) < rules["min_length"]:
        characters.append(secrets.choice(everything))

    secrets.SystemRandom().shuffle(characters)
    password = "".join(characters)

    # Extremely unlikely, but guarantee a valid result.
    if check_password(password, rules):
        return generate_password(rules)
    return password
