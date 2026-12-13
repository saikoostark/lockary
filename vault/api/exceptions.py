from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

from vault.exceptions import DomainError

_STATUS_CODES = {
    400: "validation_error",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    406: "not_acceptable",
    409: "conflict",
    415: "unsupported_media_type",
    503: "unavailable",
}

_STATUS_MESSAGES = {
    400: "The request is invalid.",
    401: "Authentication is required.",
    403: "You are not allowed to do this.",
    404: "The requested resource was not found.",
    405: "This HTTP method is not allowed here.",
    406: "This response format is not available.",
    409: "The request conflicts with existing data.",
    415: "The content type is not supported.",
    503: "The service is not available.",
}


def error_response(
    message: str,
    code: str,
    details=None,
    status_code: int = status.HTTP_400_BAD_REQUEST,
) -> Response:
    return Response(
        {
            "success": False,
            "error": {
                "code": code,
                "message": message,
                "details": _normalize_details(details),
            },
        },
        status=status_code,
    )


def success_response(data, status_code: int = status.HTTP_200_OK) -> Response:
    return Response({"success": True, "data": data}, status=status_code)


def api_exception_handler(exc, context):
    if isinstance(exc, DomainError):
        return error_response(
            exc.message, exc.code, exc.details, status_code=exc.status_code
        )

    response = drf_exception_handler(exc, context)
    if response is None:
        return None  # Django turns this into a 500 response.

    status_code = response.status_code
    code = _STATUS_CODES.get(status_code, "error")
    message = _STATUS_MESSAGES.get(status_code, "The request could not be completed.")
    return error_response(message, code, response.data, status_code=status_code)


def _normalize_details(value):
    """Turn serializer errors into {field: [message, ...]} with plain strings."""
    if value is None:
        return {}
    if isinstance(value, dict):
        return {str(key): _normalize_details(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        result = []
        for item in value:
            if isinstance(item, (dict, list, tuple)):
                result.append(_normalize_details(item))
            else:
                result.append(str(item))
        return result
    return [str(value)]
