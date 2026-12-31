from __future__ import annotations

from rest_framework import status
from rest_framework.decorators import api_view

from vault import crypto
from vault.api.exceptions import success_response
from vault.api.serializers import (
    AuthenticatorSerializer,
    CredentialCreateSerializer,
    CredentialUpdateSerializer,
    DuplicateQuerySerializer,
    GeneratePasswordSerializer,
    SearchSerializer,
    ValidatePasswordSerializer,
)
from vault.dtos import authenticator_dto, credential_dto
from vault.exceptions import ValidationError
from vault.models import TargetKind
from vault.passwords import (
    DEFAULT_POLICY,
    MAX_ALLOWED_LENGTH,
    MIN_ALLOWED_LENGTH,
    check_password,
    generate_password,
    normalize_policy,
)
from vault.services import AuthenticatorService, CredentialService, TokenService


@api_view(["GET"])
def health(request):
    return success_response(
        {"status": "ok", "key_available": crypto.key_status()}
    )


@api_view(["GET"])
def metadata(request):
    return success_response(
        {
            "kinds": [{"value": value, "label": label} for value, label in TargetKind.choices],
            "default_policy": dict(DEFAULT_POLICY),
            "password_policy_limits": {
                "min_length": MIN_ALLOWED_LENGTH,
                "max_length": MAX_ALLOWED_LENGTH,
            },
        }
    )


@api_view(["GET", "POST"])
def credential_collection(request):
    if request.method == "GET":
        query = SearchSerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = query.validated_data
        result = CredentialService.search(
            filters=data,
            combine="and",
            page=data["page"],
            page_size=data["page_size"],
            ordering=data["ordering"],
        )
        return success_response(result)

    serializer = CredentialCreateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    credential = CredentialService.create(serializer.to_service_data())
    return success_response(credential_dto(credential), status.HTTP_201_CREATED)


@api_view(["GET", "PUT", "PATCH", "DELETE"])
def credential_detail(request, credential_id: int):
    credential = CredentialService.get(credential_id)

    if request.method == "GET":
        return success_response(credential_dto(credential))

    if request.method == "DELETE":
        CredentialService.delete(credential)
        return success_response({"deleted": True, "id": credential_id})

    serializer = CredentialUpdateSerializer(
        data=request.data, partial=request.method == "PATCH"
    )
    serializer.is_valid(raise_exception=True)
    updated = CredentialService.update(credential, serializer.to_service_data())
    return success_response(credential_dto(updated))


@api_view(["GET"])
def credential_secret(request, credential_id: int):
    return success_response(CredentialService.reveal(credential_id))


@api_view(["GET"])
def token_secret(request, token_id: int):
    return success_response(TokenService.reveal(token_id))


@api_view(["GET"])
def credential_qr(request, credential_id: int, field: str):
    return success_response(CredentialService.qr_code(credential_id, field))


@api_view(["GET", "POST"])
def authenticator_collection(request):
    if request.method == "GET":
        items = AuthenticatorService.list(request.query_params.get("search", ""))
        return success_response({"items": [authenticator_dto(item) for item in items]})

    serializer = AuthenticatorSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    authenticator, created = AuthenticatorService.get_or_create(
        serializer.validated_data["name"]
    )
    return success_response(
        authenticator_dto(authenticator),
        status.HTTP_201_CREATED if created else status.HTTP_200_OK,
    )


@api_view(["POST"])
def credential_search(request):
    serializer = SearchSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    result = CredentialService.search(
        filters=data,
        combine=data["combine"],
        page=data["page"],
        page_size=data["page_size"],
        ordering=data["ordering"],
    )
    return success_response(result)


@api_view(["POST"])
def credential_grouped(request):
    serializer = SearchSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    result = CredentialService.grouped(
        filters=data,
        combine=data["combine"],
        page=data["page"],
        page_size=data["page_size"],
    )
    return success_response(result)


@api_view(["POST"])
def credential_by_target(request, target_id: int):
    serializer = SearchSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    result = CredentialService.by_target(
        target_id=target_id,
        filters=data,
        combine=data["combine"],
        page=data["page"],
        page_size=data["page_size"],
        ordering=data["ordering"],
    )
    return success_response(result)


@api_view(["GET"])
def credential_duplicates(request):
    serializer = DuplicateQuerySerializer(data=request.query_params)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    warning = CredentialService.check_duplicate_warning(
        kind=data["kind"],
        target_value=data["target"],
        email=data.get("email", ""),
        username=data.get("username", ""),
        phone=data.get("phone", ""),
        exclude_id=data.get("exclude_id"),
    )
    return success_response(warning)


@api_view(["POST"])
def password_generate(request):
    serializer = GeneratePasswordSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    raw_policy = serializer.validated_data.get("policy")
    try:
        password = generate_password(raw_policy)
    except ValueError as exc:
        raise ValidationError(str(exc)) from exc
    return success_response({"password": password, "policy": normalize_policy(raw_policy)})


@api_view(["POST"])
def password_validate(request):
    serializer = ValidatePasswordSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    errors = check_password(data["password"], data.get("policy"))
    return success_response({"valid": not errors, "errors": errors})
