from __future__ import annotations

from vault.models import Credential


def _iso(value):
    return value.isoformat() if value else None


def target_dto(target) -> dict:
    return {
        "id": target.id,
        "kind": target.kind,
        "value": target.value,
    }


def authenticator_dto(authenticator) -> dict:
    return {
        "id": authenticator.id,
        "name": authenticator.name,
    }


def token_dto(token) -> dict:
    """Public DTO. It never contains the token string or its ciphertext."""
    return {
        "id": token.id,
        "label": token.label,
        "has_token": bool(token.token_cipher),
        "created_at": _iso(token.created_at),
        "updated_at": _iso(token.updated_at),
    }


def token_secret_dto(token, value: str) -> dict:
    return {
        "id": token.id,
        "label": token.label,
        "token": value,
        "credential_id": token.credential_id,
    }


def credential_dto(credential: Credential) -> dict:
    """Public DTO. It never contains the password or its ciphertext."""
    tokens = list(credential.tokens.all())
    return {
        "id": credential.id,
        "target": target_dto(credential.target),
        "label": credential.label,
        "email": credential.email,
        "username": credential.username,
        "phone": credential.phone,
        "recovery_email": credential.recovery_email,
        "authenticator": (
            credential.authenticator.name if credential.authenticator else ""
        ),
        "has_password": bool(credential.password_cipher),
        "password_policy": credential.password_policy,
        "token_count": len(tokens),
        "tokens": [token_dto(item) for item in tokens],
        "created_at": _iso(credential.created_at),
        "updated_at": _iso(credential.updated_at),
        "last_accessed_at": _iso(credential.last_accessed_at),
    }


def secret_dto(
    credential: Credential,
    password: str,
    qr_code: str,
    tokens: list[dict] | None = None,
) -> dict:
    return {
        "id": credential.id,
        "password": password,
        "qr_code": qr_code,
        "tokens": tokens or [],
        "last_accessed_at": _iso(credential.last_accessed_at),
    }


def page_dto(items: list, pagination: dict) -> dict:
    return {
        "items": [credential_dto(item) for item in items],
        "pagination": pagination,
    }


def credential_group_dto(row: dict) -> dict:
    return {
        "target": {
            "id": row["target_id"],
            "kind": row["target__kind"],
            "value": row["target__value"],
        },
        "credential_count": row["credential_count"],
        "latest_created_at": _iso(row["latest_created_at"]),
    }
