from django.urls import path

from vault.api import views

urlpatterns = [
    path("health/", views.health, name="health"),
    path("metadata/", views.metadata, name="metadata"),
    path("credentials/", views.credential_collection, name="credential-collection"),
    path("credentials/search/", views.credential_search, name="credential-search"),
    path("credentials/duplicates/", views.credential_duplicates, name="credential-duplicates"),
    path("credentials/grouped/", views.credential_grouped, name="credential-grouped"),
    path(
        "credentials/target/<int:target_id>/",
        views.credential_by_target,
        name="credential-by-target",
    ),
    path("credentials/<int:credential_id>/", views.credential_detail, name="credential-detail"),
    path(
        "credentials/<int:credential_id>/secret/",
        views.credential_secret,
        name="credential-secret",
    ),
    path(
        "credentials/<int:credential_id>/qr/<str:field>/",
        views.credential_qr,
        name="credential-qr",
    ),
    path("tokens/<int:token_id>/secret/", views.token_secret, name="token-secret"),
    path(
        "authenticators/",
        views.authenticator_collection,
        name="authenticator-collection",
    ),
    path("passwords/generate/", views.password_generate, name="password-generate"),
    path("passwords/validate/", views.password_validate, name="password-validate"),
]
