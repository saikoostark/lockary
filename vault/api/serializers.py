from __future__ import annotations

from rest_framework import serializers

from vault.models import TargetKind
from vault.passwords import (
    DEFAULT_POLICY,
    MAX_ALLOWED_LENGTH,
    MIN_ALLOWED_LENGTH,
    normalize_policy,
)
from vault.search import (
    BLOCK_FIELDS,
    COMBINE_CHOICES,
    MAX_GROUP_DEPTH,
    MAX_GROUP_NODES,
    NODE_TYPES,
)


class PolicySerializer(serializers.Serializer):
    min_length = serializers.IntegerField(
        min_value=MIN_ALLOWED_LENGTH, max_value=MAX_ALLOWED_LENGTH, required=False
    )
    has_lowercase = serializers.BooleanField(required=False)
    has_uppercase = serializers.BooleanField(required=False)
    has_number = serializers.BooleanField(required=False)
    has_special = serializers.BooleanField(required=False)


class TokenInputSerializer(serializers.Serializer):
    id = serializers.IntegerField(required=False, min_value=1)
    label = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    token = serializers.CharField(
        required=False, allow_blank=True, trim_whitespace=False, default=""
    )


class CredentialCreateSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=TargetKind.choices)
    target = serializers.CharField(max_length=255)
    label = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    email = serializers.CharField(max_length=254, required=False, allow_blank=True, default="")
    username = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    recovery_email = serializers.CharField(
        max_length=254, required=False, allow_blank=True, default=""
    )
    authenticator = serializers.CharField(
        max_length=120, required=False, allow_blank=True, default=""
    )
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    password_confirm = serializers.CharField(write_only=True, trim_whitespace=False)
    policy = PolicySerializer(required=False)
    tokens = TokenInputSerializer(many=True, required=False, default=list)

    def validate(self, attrs):
        attrs["kind"] = attrs["kind"].strip()
        attrs["target"] = attrs["target"].strip()
        if not attrs["target"]:
            raise serializers.ValidationError({"target": ["A domain or package is required."]})
        if not any(
            (attrs.get(field) or "").strip() for field in ("email", "username", "phone")
        ):
            raise serializers.ValidationError(
                {"identity": ["Add at least one of email, username or phone."]}
            )
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError(
                {"password_confirm": ["The passwords do not match."]}
            )
        if "policy" in attrs:
            try:
                attrs["policy"] = normalize_policy(attrs["policy"])
            except ValueError as exc:
                raise serializers.ValidationError({"policy": [str(exc)]}) from exc
        else:
            attrs["policy"] = dict(DEFAULT_POLICY)
        return attrs

    def to_service_data(self) -> dict:
        data = dict(self.validated_data)
        data["target_value"] = data.pop("target")
        return data


class CredentialUpdateSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=TargetKind.choices, required=False)
    target = serializers.CharField(max_length=255, required=False)
    label = serializers.CharField(max_length=120, required=False, allow_blank=True)
    email = serializers.CharField(max_length=254, required=False, allow_blank=True)
    username = serializers.CharField(max_length=150, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True)
    recovery_email = serializers.CharField(max_length=254, required=False, allow_blank=True)
    authenticator = serializers.CharField(max_length=120, required=False, allow_blank=True)
    password = serializers.CharField(
        write_only=True, required=False, allow_blank=True, trim_whitespace=False
    )
    password_confirm = serializers.CharField(
        write_only=True, required=False, allow_blank=True, trim_whitespace=False
    )
    policy = PolicySerializer(required=False)
    tokens = TokenInputSerializer(many=True, required=False)

    def validate(self, attrs):
        if "target" in attrs:
            attrs["target"] = attrs["target"].strip()
            if not attrs["target"]:
                raise serializers.ValidationError(
                    {"target": ["A domain or package is required."]}
                )
        if attrs.get("password") and attrs.get("password_confirm") != attrs["password"]:
            raise serializers.ValidationError(
                {"password_confirm": ["The passwords do not match."]}
            )
        if attrs.get("policy") is not None:
            try:
                attrs["policy"] = normalize_policy(attrs["policy"])
            except ValueError as exc:
                raise serializers.ValidationError({"policy": [str(exc)]}) from exc
        return attrs

    def to_service_data(self) -> dict:
        data = dict(self.validated_data)
        if "target" in data:
            data["target_value"] = data.pop("target")
        return data


class AuthenticatorSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120)

    def validate_name(self, value):
        name = value.strip()
        if not name:
            raise serializers.ValidationError("An authenticator name is required.")
        return name


class SearchBlockSerializer(serializers.Serializer):
    field = serializers.ChoiceField(
        choices=["target", "kind", "email", "username", "phone", "label", "tokens"]
    )
    value = serializers.CharField(max_length=255, allow_blank=True, default="")
    connector = serializers.ChoiceField(choices=["and", "or"], required=False, default="and")


class SearchNodeField(serializers.Field):
    """A recursive filter node: a group of children, or one condition."""

    def to_internal_value(self, data):
        return _clean_node(data, depth=0, count=[0])

    def to_representation(self, value):
        return value


def _clean_node(node, *, depth: int, count: list[int]):
    if not isinstance(node, dict):
        raise serializers.ValidationError("Use an object for each group and condition.")

    count[0] += 1
    if count[0] > MAX_GROUP_NODES:
        raise serializers.ValidationError(f"Use at most {MAX_GROUP_NODES} nodes.")
    if depth > MAX_GROUP_DEPTH:
        raise serializers.ValidationError(
            f"Groups can be nested at most {MAX_GROUP_DEPTH} levels deep."
        )

    node_type = str(node.get("type") or "").strip().lower()
    if not node_type:
        node_type = "group" if "children" in node else "condition"
    if node_type not in NODE_TYPES:
        raise serializers.ValidationError("Type must be 'condition' or 'group'.")

    if node_type == "condition":
        field = str(node.get("field") or "").strip()
        if field not in BLOCK_FIELDS:
            raise serializers.ValidationError(
                f"Field must be one of: {', '.join(BLOCK_FIELDS)}."
            )
        value = node.get("value")
        if value is None:
            value = ""
        if not isinstance(value, str):
            raise serializers.ValidationError("Value must be a string.")
        return {"type": "condition", "field": field, "value": value.strip()}

    connector = str(node.get("connector") or "and").strip().lower()
    if connector not in COMBINE_CHOICES:
        raise serializers.ValidationError("Connector must be 'and' or 'or'.")

    children = node.get("children")
    if children is None:
        children = []
    if not isinstance(children, list):
        raise serializers.ValidationError("Group children must be a list.")

    return {
        "type": "group",
        "connector": connector,
        "children": [
            _clean_node(child, depth=depth + 1, count=count) for child in children
        ],
    }


class SearchSerializer(serializers.Serializer):
    groups = SearchNodeField(required=False)
    blocks = SearchBlockSerializer(many=True, required=False)
    target = serializers.CharField(required=False, allow_blank=True, default="")
    domain = serializers.CharField(required=False, allow_blank=True, default="")
    package = serializers.CharField(required=False, allow_blank=True, default="")
    kind = serializers.ChoiceField(
        choices=["any", *TargetKind.values], required=False, default="any"
    )
    email = serializers.CharField(required=False, allow_blank=True, default="")
    username = serializers.CharField(required=False, allow_blank=True, default="")
    phone = serializers.CharField(required=False, allow_blank=True, default="")
    label = serializers.CharField(required=False, allow_blank=True, default="")
    tokens = serializers.CharField(required=False, allow_blank=True, default="any")
    combine = serializers.ChoiceField(choices=["and", "or"], required=False, default="and")
    ordering = serializers.CharField(required=False, allow_blank=True, default="-created_at")
    page = serializers.IntegerField(required=False, min_value=1, default=1)
    page_size = serializers.IntegerField(
        required=False, min_value=1, max_value=100, default=10
    )


class DuplicateQuerySerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=TargetKind.choices)
    target = serializers.CharField(max_length=255)
    email = serializers.CharField(required=False, allow_blank=True, default="")
    username = serializers.CharField(required=False, allow_blank=True, default="")
    phone = serializers.CharField(required=False, allow_blank=True, default="")
    exclude_id = serializers.IntegerField(required=False, min_value=1)


class GeneratePasswordSerializer(serializers.Serializer):
    policy = PolicySerializer(required=False)


class ValidatePasswordSerializer(serializers.Serializer):
    password = serializers.CharField(trim_whitespace=False)
    policy = PolicySerializer(required=False)
