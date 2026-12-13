from __future__ import annotations

from django.conf import settings

from vault.exceptions import ValidationError


def paginate(queryset, page: int = 1, page_size: int | None = None) -> tuple[list, dict]:
    """Slice a queryset and return (items, pagination metadata)."""
    default_size = getattr(settings, "LOCKARY_DEFAULT_PAGE_SIZE", 10)
    max_size = getattr(settings, "LOCKARY_MAX_PAGE_SIZE", 100)
    size = page_size if page_size is not None else default_size

    if page is None or page < 1:
        raise ValidationError("Page must be 1 or more.", details={"page": ["Must be 1 or more."]})
    if size < 1 or size > max_size:
        raise ValidationError(
            f"Page size must be between 1 and {max_size}.",
            details={"page_size": [f"Must be between 1 and {max_size}."]},
        )

    total = queryset.count()
    total_pages = (total + size - 1) // size if total else 0
    start = (page - 1) * size
    items = list(queryset[start : start + size])
    return items, {
        "page": page,
        "page_size": size,
        "total": total,
        "total_pages": total_pages,
        "has_next": page < total_pages,
        "has_previous": page > 1 and total > 0,
    }
