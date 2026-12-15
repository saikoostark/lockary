from django.contrib import admin

from vault.models import Authenticator, Credential, Target


@admin.register(Target)
class TargetAdmin(admin.ModelAdmin):
    list_display = ("kind", "value", "created_at")
    search_fields = ("value",)
    list_filter = ("kind",)


@admin.register(Authenticator)
class AuthenticatorAdmin(admin.ModelAdmin):
    list_display = ("name", "created_at")
    search_fields = ("name",)


@admin.register(Credential)
class CredentialAdmin(admin.ModelAdmin):
    list_display = (
        "target",
        "email",
        "username",
        "phone",
        "authenticator",
        "created_at",
        "last_accessed_at",
    )
    search_fields = ("target__value", "email", "username", "phone", "recovery_email")
    list_filter = ("target__kind",)
    exclude = ("password_cipher",)
    readonly_fields = ("password_policy", "created_at", "updated_at", "last_accessed_at")
