from __future__ import annotations

from django.db.models import Count, Q

from vault.exceptions import ValidationError
from vault.models import ApiToken, Credential, TargetKind

ORDERING_FIELDS = {
    "created_at": "created_at",
    "updated_at": "updated_at",
    "last_accessed_at": "last_accessed_at",
    "target": "target__value",
    "kind": "target__kind",
}

COMBINE_CHOICES = ("and", "or")

BLOCK_FIELDS = ("target", "kind", "email", "username", "phone", "label", "tokens")

TOKEN_FILTERS = ("any", "has", "none")

NODE_TYPES = ("condition", "group")

MAX_GROUP_DEPTH = 20
MAX_GROUP_NODES = 200


def search_queryset(filters: dict, combine: str = "and"):
    """Build the search queryset.

    Every text filter uses a case-insensitive "contains" match. ``combine``
    chooses how the flat filters join together: all of them (AND) or any of
    them (OR).

    ``filters["groups"]`` is a tree of groups and conditions and wins over the
    flat filters. A group holds a connector and a list of children; the
    connector joins the children, and the children can be groups again. So
    ``(a and b) or (c and d)`` is one OR group with two AND groups inside.

    ``filters["blocks"]`` is the older flat list. Each block's ``connector``
    joins it to the block before it. It still works when ``groups`` is absent.
    """
    combine = (combine or "and").lower()
    if combine not in COMBINE_CHOICES:
        raise ValidationError(
            "Combine must be 'and' or 'or'.",
            details={"combine": ["Must be 'and' or 'or'."]},
        )

    groups = filters.get("groups")
    if groups:
        return _search_tree(groups)

    blocks = filters.get("blocks") or []
    if blocks:
        return _search_blocks(blocks)

    clauses: list[Q] = []

    target = _text(filters.get("target"))
    if target:
        clauses.append(Q(target__value__icontains=target))

    domain = _text(filters.get("domain"))
    if domain:
        clauses.append(Q(target__kind=TargetKind.DOMAIN, target__value__icontains=domain))

    package = _text(filters.get("package"))
    if package:
        clauses.append(
            Q(target__kind=TargetKind.PACKAGE, target__value__icontains=package)
        )

    kind = _text(filters.get("kind"))
    if kind and kind != "any":
        if kind not in TargetKind.values:
            raise ValidationError(
                "Kind must be 'domain', 'package' or 'any'.",
                details={"kind": ["Must be 'domain', 'package' or 'any'."]},
            )
        clauses.append(Q(target__kind=kind))

    for field in ("email", "username", "phone", "label"):
        value = _text(filters.get(field))
        if value:
            clauses.append(Q(**{f"{field}__icontains": value}))

    token_clause = _token_q(filters.get("tokens"))
    if token_clause is not None:
        clauses.append(token_clause)

    queryset = _base_queryset()
    if not clauses:
        return queryset

    combined = clauses[0]
    for clause in clauses[1:]:
        combined = (combined & clause) if combine == "and" else (combined | clause)
    return queryset.filter(combined)


def _base_queryset():
    return Credential.objects.select_related("target", "authenticator").prefetch_related(
        "tokens"
    )


def _token_q(raw):
    """Build the query for the tokens filter: any, has or none."""
    value = (_text(raw) or "any").lower()
    if value == "any":
        return None
    if value not in TOKEN_FILTERS:
        raise ValidationError(
            "Tokens must be 'any', 'has' or 'none'.",
            details={"tokens": ["Must be 'any', 'has' or 'none'."]},
        )
    # A subquery avoids a join, so a credential with many tokens is not repeated.
    if value == "has":
        return Q(pk__in=ApiToken.objects.values("credential_id"))
    return ~Q(pk__in=ApiToken.objects.values("credential_id"))


def _search_blocks(blocks):
    queryset = _base_queryset()
    combined: Q | None = None

    for block in blocks:
        clause = _condition_q(block) if isinstance(block, dict) else None
        if clause is None:
            continue
        if combined is None:
            combined = clause
        elif (_text(block.get("connector")) or "and").lower() == "or":
            combined |= clause
        else:
            combined &= clause

    if combined is None:
        return queryset
    return queryset.filter(combined)


def _search_tree(root):
    queryset = _base_queryset()
    combined = _node_q(root, depth=0, count=[0])
    if combined is None:
        return queryset
    return queryset.filter(combined)


def _node_q(node, *, depth: int, count: list[int]) -> Q | None:
    """Turn one group or condition into a query. Empty conditions are skipped."""
    if not isinstance(node, dict):
        raise ValidationError(
            "Each filter must be a group or a condition.",
            details={"groups": ["Use an object for every group and condition."]},
        )

    count[0] += 1
    if count[0] > MAX_GROUP_NODES:
        raise ValidationError(
            f"A search can hold at most {MAX_GROUP_NODES} conditions.",
            details={"groups": [f"At most {MAX_GROUP_NODES} nodes."]},
        )
    if depth > MAX_GROUP_DEPTH:
        raise ValidationError(
            f"Groups can be nested at most {MAX_GROUP_DEPTH} levels deep.",
            details={"groups": [f"At most {MAX_GROUP_DEPTH} levels."]},
        )

    node_type = _text(node.get("type")).lower()
    if not node_type:
        node_type = "group" if "children" in node else "condition"
    if node_type not in NODE_TYPES:
        raise ValidationError(
            "A filter node must be 'condition' or 'group'.",
            details={"groups": ["Type must be 'condition' or 'group'."]},
        )

    if node_type == "condition":
        return _condition_q(node)

    children = node.get("children")
    if children in (None, ""):
        return None
    if not isinstance(children, (list, tuple)):
        raise ValidationError(
            "Group children must be a list.",
            details={"groups": ["Use a list of children."]},
        )

    connector = (_text(node.get("connector")) or "and").lower()
    if connector not in COMBINE_CHOICES:
        raise ValidationError(
            "Connector must be 'and' or 'or'.",
            details={"groups": ["Connector must be 'and' or 'or'."]},
        )

    combined: Q | None = None
    for child in children:
        clause = _node_q(child, depth=depth + 1, count=count)
        if clause is None:
            continue
        if combined is None:
            combined = clause
        elif connector == "or":
            combined |= clause
        else:
            combined &= clause
    return combined


def _condition_q(block) -> Q | None:
    field = _text(block.get("field"))
    value = _text(block.get("value"))
    if not value or field not in BLOCK_FIELDS:
        return None

    if field == "kind":
        if value == "any":
            return None
        if value not in TargetKind.values:
            raise ValidationError(
                "Kind must be 'domain', 'package' or 'any'.",
                details={"kind": ["Must be 'domain', 'package' or 'any'."]},
            )
        return Q(target__kind=value)
    if field == "target":
        return Q(target__value__icontains=value)
    if field == "tokens":
        return _token_q(value)
    return Q(**{f"{field}__icontains": value})


def apply_ordering(queryset, ordering: str | None):
    ordering = (ordering or "-created_at").strip()
    descending = ordering.startswith("-")
    field = ordering[1:] if descending else ordering
    allowed_fields = (*ORDERING_FIELDS, "token_count")
    if field not in allowed_fields:
        allowed = ", ".join(sorted(allowed_fields))
        raise ValidationError(
            f"Ordering must be one of: {allowed} (with an optional '-').",
            details={"ordering": [f"Allowed values: {allowed}."]},
        )
    if field == "token_count":
        queryset = queryset.annotate(ordering_token_count=Count("tokens"))
        expression = "ordering_token_count"
    else:
        expression = ORDERING_FIELDS[field]
    return queryset.order_by(("-" if descending else "") + expression, "-id")


def _text(value) -> str:
    return str(value).strip() if value is not None else ""
