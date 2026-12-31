"""Application services for the vault.

This layer does not import Django REST Framework, so other interfaces (a
Telegram bot, a CLI) can reuse it.
"""

from __future__ import annotations

from django.db import transaction
from django.db.models import Count, Max, Q
from django.utils import timezone

from vault import crypto
from vault.dtos import (
    credential_dto,
    credential_group_dto,
    page_dto,
    secret_dto,
    token_secret_dto,
)
from vault.exceptions import (
    DomainError,
    KeyUnavailableError,
    NotFoundError,
    ValidationError,
)
from vault.models import ApiToken, Authenticator, Credential, Target, TargetKind
from vault.pagination import paginate
from vault.passwords import check_password, normalize_policy
from vault.qr import text_qr_data_url
from vault.search import apply_ordering, search_queryset

QR_FIELDS = ("password", "email", "username", "phone", "recovery_email")


class CredentialService:
    @staticmethod
    def get(credential_id: int) -> Credential:
        try:
            return (
                Credential.objects.select_related("target", "authenticator")
                .prefetch_related("tokens")
                .get(pk=credential_id)
            )
        except Credential.DoesNotExist as exc:
            raise NotFoundError(f"Credential {credential_id} was not found.") from exc

    @staticmethod
    def list(page: int = 1, page_size: int | None = None, ordering: str | None = None) -> dict:
        queryset = apply_ordering(
            Credential.objects.select_related("target", "authenticator").prefetch_related(
                "tokens"
            ),
            ordering,
        )
        items, pagination = paginate(queryset, page, page_size)
        return page_dto(items, pagination)

    @staticmethod
    def search(
        filters: dict,
        combine: str = "and",
        page: int = 1,
        page_size: int | None = None,
        ordering: str | None = None,
    ) -> dict:
        queryset = search_queryset(filters, combine)
        queryset = apply_ordering(queryset, ordering)
        items, pagination = paginate(queryset, page, page_size)
        return page_dto(items, pagination)

    @staticmethod
    def grouped(
        filters: dict,
        combine: str = "and",
        page: int = 1,
        page_size: int | None = None,
    ) -> dict:
        """Group the matching credentials by target and page over the groups.

        Groups come first when their newest credential is newer. Pagination
        counts groups, not credentials.
        """
        queryset = search_queryset(filters, combine)
        total_credentials = queryset.count()
        rows = (
            queryset.order_by()
            .values("target_id", "target__kind", "target__value")
            .annotate(
                credential_count=Count("id"),
                latest_created_at=Max("created_at"),
            )
            .order_by("-latest_created_at", "-target_id")
        )
        items, pagination = paginate(rows, page, page_size)
        return {
            "groups": [credential_group_dto(row) for row in items],
            "pagination": pagination,
            "total_credentials": total_credentials,
        }

    @staticmethod
    def by_target(
        target_id: int,
        filters: dict,
        combine: str = "and",
        page: int = 1,
        page_size: int | None = None,
        ordering: str | None = None,
    ) -> dict:
        if not Target.objects.filter(pk=target_id).exists():
            raise NotFoundError(f"Target {target_id} was not found.")
        queryset = search_queryset(filters, combine).filter(target_id=target_id)
        queryset = apply_ordering(queryset, ordering)
        items, pagination = paginate(queryset, page, page_size)
        return page_dto(items, pagination)

    @staticmethod
    def find_duplicates(
        kind: str,
        target_value: str,
        email: str = "",
        username: str = "",
        phone: str = "",
        exclude_id: int | None = None,
    ) -> list[Credential]:
        target_value = (target_value or "").strip()
        if not target_value:
            return []

        identity = Q(pk__in=[])
        for field, value in (("email", email), ("username", username), ("phone", phone)):
            value = (value or "").strip()
            if value:
                identity |= Q(**{f"{field}__iexact": value})

        queryset = Credential.objects.select_related("target").filter(
            target__kind=kind,
            target__value__iexact=target_value,
        )
        queryset = queryset.filter(identity)
        if exclude_id is not None:
            queryset = queryset.exclude(pk=exclude_id)
        return list(queryset.order_by("-created_at"))

    @staticmethod
    @transaction.atomic
    def create(data: dict) -> Credential:
        identity = {
            "email": (data.get("email") or "").strip(),
            "username": (data.get("username") or "").strip(),
            "phone": (data.get("phone") or "").strip(),
        }
        if not any(identity.values()):
            raise ValidationError(
                "Add at least one of email, username or phone.",
                details={"identity": ["Add at least one of email, username or phone."]},
            )

        policy = _policy_or_error(data.get("policy"))
        password = data.get("password") or ""
        if data.get("password_confirm") is not None and data.get("password_confirm") != password:
            raise ValidationError(
                "The password and its confirmation do not match.",
                details={"password_confirm": ["The passwords do not match."]},
            )
        _check_or_error(password, policy)

        target = _get_or_create_target(data.get("kind"), data.get("target_value"))
        try:
            cipher = crypto.encrypt(password)
        except crypto.KeyFileError as exc:
            raise KeyUnavailableError(str(exc)) from exc

        credential = Credential.objects.create(
            target=target,
            label=(data.get("label") or "").strip(),
            recovery_email=(data.get("recovery_email") or "").strip(),
            authenticator=_get_or_create_authenticator(data.get("authenticator")),
            password_cipher=cipher,
            password_policy=policy,
            **identity,
        )
        for item in data.get("tokens") or []:
            token_value = item.get("token") or ""
            if not token_value:
                raise ValidationError(
                    "A token string is required for each new token.",
                    details={"tokens": ["A token string is required for each new token."]},
                )
            ApiToken.objects.create(
                credential=credential,
                label=(item.get("label") or "").strip(),
                token_cipher=_encrypt_token(token_value),
            )
        return credential

    @staticmethod
    @transaction.atomic
    def update(credential: Credential, data: dict) -> Credential:
        changed = []

        if data.get("kind") is not None or data.get("target_value") is not None:
            kind = data.get("kind") or credential.target.kind
            target_value = data.get("target_value")
            if target_value is None:
                target_value = credential.target.value
            credential.target = _get_or_create_target(kind, target_value)
            changed.append("target")

        for field in ("label", "email", "username", "phone", "recovery_email"):
            if field in data and data[field] is not None:
                setattr(credential, field, str(data[field]).strip())
                changed.append(field)

        if "authenticator" in data and data["authenticator"] is not None:
            credential.authenticator = _get_or_create_authenticator(
                data["authenticator"]
            )
            changed.append("authenticator")

        identity_values = (
            credential.email.strip(),
            credential.username.strip(),
            credential.phone.strip(),
        )
        if not any(identity_values):
            raise ValidationError(
                "Add at least one of email, username or phone.",
                details={"identity": ["Add at least one of email, username or phone."]},
            )

        if data.get("password"):
            if data.get("password_confirm") is not None and data.get("password_confirm") != data["password"]:
                raise ValidationError(
                    "The password and its confirmation do not match.",
                    details={"password_confirm": ["The passwords do not match."]},
                )
            policy = (
                _policy_or_error(data["policy"])
                if data.get("policy") is not None
                else normalize_policy(credential.password_policy)
            )
            _check_or_error(data["password"], policy)
            try:
                credential.password_cipher = crypto.encrypt(data["password"])
            except crypto.KeyFileError as exc:
                raise KeyUnavailableError(str(exc)) from exc
            credential.password_policy = policy
            changed.extend(["password_cipher", "password_policy"])

        if changed:
            credential.save()
        if "tokens" in data and data["tokens"] is not None:
            _sync_tokens(credential, data["tokens"])
        return credential

    @staticmethod
    def delete(credential: Credential) -> None:
        credential.delete()

    @staticmethod
    def reveal(credential_id: int) -> dict:
        credential = CredentialService.get(credential_id)
        password = _decrypt_password(credential)

        credential.last_accessed_at = timezone.now()
        credential.save(update_fields=["last_accessed_at", "updated_at"])
        tokens = []
        for token in credential.tokens.all():
            try:
                value = crypto.decrypt(token.token_cipher)
            except crypto.KeyFileError as exc:
                raise KeyUnavailableError(str(exc)) from exc
            except crypto.DecryptionError as exc:
                raise DomainError(
                    str(exc), code="decryption_failed", status_code=500
                ) from exc
            tokens.append(
                {
                    "id": token.id,
                    "label": token.label,
                    "token": value,
                    "qr_code": text_qr_data_url(value),
                }
            )
        return secret_dto(credential, password, text_qr_data_url(password), tokens)

    @staticmethod
    def qr_code(credential_id: int, field: str) -> dict:
        field = (field or "").strip().lower()
        if field not in QR_FIELDS:
            raise ValidationError(
                "Field must be one of: password, email, username, phone.",
                details={"field": ["Field must be one of: password, email, username, phone."]},
            )
        credential = CredentialService.get(credential_id)
        if field == "password":
            value = _decrypt_password(credential)
        else:
            value = (getattr(credential, field) or "").strip()
        if not value:
            message = f"{field.capitalize()} is empty for this credential."
            raise ValidationError(message, details={"field": [message]})
        return {"field": field, "qr_code": text_qr_data_url(value)}

    @staticmethod
    def check_duplicate_warning(
        kind: str,
        target_value: str,
        email: str = "",
        username: str = "",
        phone: str = "",
        exclude_id: int | None = None,
    ) -> dict:
        matches = CredentialService.find_duplicates(
            kind, target_value, email, username, phone, exclude_id=exclude_id
        )
        return {
            "has_matches": bool(matches),
            "matches": [credential_dto(item) for item in matches],
        }


def _encrypt_token(value: str) -> str:
    try:
        return crypto.encrypt(value)
    except crypto.KeyFileError as exc:
        raise KeyUnavailableError(str(exc)) from exc


def _sync_tokens(credential: Credential, items: list[dict]) -> None:
    """Add, update and delete the tokens of one credential.

    An item without an id adds a token. An item with an id updates that token;
    an empty token string keeps the saved value. A saved token that is not in
    the list is deleted.
    """
    existing = {token.id: token for token in credential.tokens.all()}
    kept_ids: list[int] = []
    for item in items:
        token_id = item.get("id")
        token_value = item.get("token") or ""
        if token_id is not None:
            token = existing.get(token_id)
            if token is None:
                raise ValidationError(
                    "This token does not belong to this credential.",
                    details={"tokens": ["This token does not belong to this credential."]},
                )
            token.label = (item.get("label") or "").strip()
            if token_value:
                token.token_cipher = _encrypt_token(token_value)
            token.save()
            kept_ids.append(token.id)
            continue
        if not token_value:
            raise ValidationError(
                "A token string is required for each new token.",
                details={"tokens": ["A token string is required for each new token."]},
            )
        created = ApiToken.objects.create(
            credential=credential,
            label=(item.get("label") or "").strip(),
            token_cipher=_encrypt_token(token_value),
        )
        kept_ids.append(created.id)
    credential.tokens.exclude(pk__in=kept_ids).delete()
    if hasattr(credential, "_prefetched_objects_cache"):
        credential._prefetched_objects_cache.pop("tokens", None)


class TokenService:
    @staticmethod
    def reveal(token_id: int) -> dict:
        try:
            token = ApiToken.objects.get(pk=token_id)
        except ApiToken.DoesNotExist as exc:
            raise NotFoundError(f"Token {token_id} was not found.") from exc
        try:
            value = crypto.decrypt(token.token_cipher)
        except crypto.KeyFileError as exc:
            raise KeyUnavailableError(str(exc)) from exc
        except crypto.DecryptionError as exc:
            raise DomainError(
                str(exc), code="decryption_failed", status_code=500
            ) from exc
        return token_secret_dto(token, value)


def _decrypt_password(credential: Credential) -> str:
    try:
        return crypto.decrypt(credential.password_cipher)
    except crypto.KeyFileError as exc:
        raise KeyUnavailableError(str(exc)) from exc
    except crypto.DecryptionError as exc:
        raise DomainError(
            str(exc),
            code="decryption_failed",
            status_code=500,
        ) from exc


class AuthenticatorService:
    @staticmethod
    def list(search: str = "") -> list[Authenticator]:
        queryset = Authenticator.objects.all()
        search = (search or "").strip()
        if search:
            queryset = queryset.filter(name__icontains=search)
        return list(queryset.order_by("name"))

    @staticmethod
    def get_or_create(name: str | None) -> tuple[Authenticator, bool]:
        name = (name or "").strip()
        if not name:
            raise ValidationError(
                "An authenticator name is required.",
                details={"name": ["An authenticator name is required."]},
            )
        existing = Authenticator.objects.filter(name__iexact=name).first()
        if existing:
            return existing, False
        return Authenticator.objects.create(name=name), True


def _get_or_create_authenticator(name: str | None) -> Authenticator | None:
    name = (name or "").strip()
    if not name:
        return None
    authenticator, _ = AuthenticatorService.get_or_create(name)
    return authenticator


def _get_or_create_target(kind: str | None, value: str | None) -> Target:
    kind = (kind or "").strip()
    value = (value or "").strip()
    if kind not in TargetKind.values:
        raise ValidationError(
            "Kind must be 'domain' or 'package'.",
            details={"kind": ["Must be 'domain' or 'package'."]},
        )
    if not value:
        raise ValidationError(
            "A domain or package is required.",
            details={"target": ["A domain or package is required."]},
        )

    lookup = {"kind": kind, "value__iexact": value}
    existing = Target.objects.filter(**lookup).first()
    if existing:
        return existing
    target = Target(kind=kind, value=value)
    target.save()
    return target


def _policy_or_error(raw) -> dict:
    try:
        return normalize_policy(raw)
    except ValueError as exc:
        raise ValidationError(str(exc), details={"policy": [str(exc)]}) from exc


def _check_or_error(password: str, policy: dict) -> None:
    errors = check_password(password, policy)
    if errors:
        raise ValidationError(
            "The password does not match the policy.",
            details={"password": errors},
        )
