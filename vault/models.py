from django.db import models
from django.db.models.functions import Lower

from vault.passwords import default_policy


class TargetKind(models.TextChoices):
    DOMAIN = "domain", "Domain"
    PACKAGE = "package", "Package"


class Target(models.Model):
    """A website domain or a mobile app package name.

    One table holds both kinds, separated by ``kind``. The pair
    (kind, value) is unique, ignoring case.
    """

    kind = models.CharField(max_length=16, choices=TargetKind.choices)
    value = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["kind", "value"]
        constraints = [
            models.UniqueConstraint(
                Lower("value"),
                "kind",
                name="uniq_target_kind_value",
            )
        ]

    def save(self, *args, **kwargs):
        self.value = (self.value or "").strip()
        if self.kind == TargetKind.DOMAIN:
            self.value = self.value.lower()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.kind}:{self.value}"


class Authenticator(models.Model):
    """The name of an authenticator app, for example "Authy".

    Names are unique, ignoring case. A credential points to one name.
    """

    name = models.CharField(max_length=120)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                name="uniq_authenticator_name",
            )
        ]

    def save(self, *args, **kwargs):
        self.name = (self.name or "").strip()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return self.name


class Credential(models.Model):
    """One login. A site can share email, username and phone in the same row."""

    target = models.ForeignKey(
        Target, on_delete=models.CASCADE, related_name="credentials"
    )
    label = models.CharField(max_length=120, blank=True, default="")
    email = models.CharField(max_length=254, blank=True, default="")
    username = models.CharField(max_length=150, blank=True, default="")
    phone = models.CharField(max_length=32, blank=True, default="")
    recovery_email = models.CharField(max_length=254, blank=True, default="")
    authenticator = models.ForeignKey(
        Authenticator,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="credentials",
    )
    password_cipher = models.TextField()
    password_policy = models.JSONField(default=default_policy)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    last_accessed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["target", "-created_at"]),
            models.Index(fields=["email"]),
            models.Index(fields=["username"]),
            models.Index(fields=["phone"]),
        ]

    def __str__(self) -> str:
        who = self.email or self.username or self.phone
        return f"{self.target.value} ({who})"

    @property
    def identity_fields(self) -> list[str]:
        return [value for value in (self.email, self.username, self.phone) if value]


class ApiToken(models.Model):
    """An API token that belongs to one credential.

    The token string is stored encrypted. The site comes from the credential.
    """

    credential = models.ForeignKey(
        Credential, on_delete=models.CASCADE, related_name="tokens"
    )
    label = models.CharField(max_length=120, blank=True, default="")
    token_cipher = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["credential", "-created_at"])]

    def __str__(self) -> str:
        return f"{self.credential_id}:{self.label or self.pk}"
