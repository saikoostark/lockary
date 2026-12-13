"""Django settings for the Lockary project."""

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

# Read the project .env file. Real environment variables win over the file.
load_dotenv(BASE_DIR / ".env")


def _env_list(name: str, default: str = "") -> list[str]:
    raw = os.environ.get(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


# SECURITY WARNING: keep this key secret in production.
SECRET_KEY = os.environ.get(
    "DJANGO_SECRET_KEY",
    "django-insecure-l0znr61@+y9j(wrfh+5o)#vb*uf%2h&wrzx3c1mi7+4m=a08cu",
)

# SECURITY WARNING: do not use DEBUG = True in production.
DEBUG = os.environ.get("DJANGO_DEBUG", "true").strip().lower() in (
    "1",
    "true",
    "yes",
    "on",
)

ALLOWED_HOSTS = _env_list(
    "DJANGO_ALLOWED_HOSTS",
    "127.0.0.1,localhost,lockary.saikoo.com",
)

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "vault",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "core.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "core.wsgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "db.sqlite3",
    }
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"

# Collected by `python manage.py collectstatic` and served by nginx in deploy/.
STATIC_ROOT = BASE_DIR / "staticfiles"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- Lockary -----------------------------------------------------------------

# Key files live in var/, which .gitignore skips. One prefix names them all:
#   var/<prefix>.txt      the current key
#   var/<prefix>.tmp      the new key while `createkey` runs
#   var/<prefix>_uneeded  the old key after a rotation
# The key is created by `python manage.py createkey`.
_var_dir = Path(os.environ.get("LOCKARY_VAR_DIR", "var"))
LOCKARY_VAR_DIR = _var_dir if _var_dir.is_absolute() else BASE_DIR / _var_dir
LOCKARY_KEY_PREFIX = os.environ.get("LOCKARY_KEY_PREFIX", "kekoy")

# A full key path still wins, for tests and one-off runs.
_key_file = os.environ.get("LOCKARY_KEY_FILE", "").strip()
LOCKARY_KEY_FILE = (
    Path(_key_file)
    if _key_file
    else LOCKARY_VAR_DIR / f"{LOCKARY_KEY_PREFIX}.txt"
)
if not LOCKARY_KEY_FILE.is_absolute():
    LOCKARY_KEY_FILE = BASE_DIR / LOCKARY_KEY_FILE

# The frontend development server.
CORS_ALLOWED_ORIGINS = _env_list(
    "CORS_ALLOWED_ORIGINS",
    "http://127.0.0.1:5173,http://localhost:5173",
)
CSRF_TRUSTED_ORIGINS = _env_list(
    "CSRF_TRUSTED_ORIGINS",
    "http://127.0.0.1:5173,http://localhost:5173,"
    "https://lockary.saikoo.com,http://lockary.saikoo.com",
)

REST_FRAMEWORK = {
    # Lockary is a single-user, local-first vault. There is no login yet.
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "EXCEPTION_HANDLER": "vault.api.exceptions.api_exception_handler",
    "UNAUTHENTICATED_USER": None,
}

LOCKARY_DEFAULT_PAGE_SIZE = 10
LOCKARY_MAX_PAGE_SIZE = 100
