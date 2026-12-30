"""Minimal local Django settings (SQLite, no Redis, single-user by default)."""

from __future__ import annotations

import os
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
REPO_ROOT = BASE_DIR.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

SECRET_KEY = os.environ.get("FLIPBOOK_SECRET_KEY", "local-dev-only-flipbook-dashboard-key")
DEBUG = os.environ.get("FLIPBOOK_DEBUG", "1") == "1"
ALLOWED_HOSTS = ["127.0.0.1", "localhost", "testserver"]

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.staticfiles",
    "django.contrib.messages",
    "books_app",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
]

ROOT_URLCONF = "dashboard_project.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "books_app" / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
            ],
        },
    }
]

WSGI_APPLICATION = "dashboard_project.wsgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "db.sqlite3",
    }
}

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = False
USE_TZ = True

STATIC_URL = "static/"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Flipbook storage & live viewer base URL
FLIPBOOK_BOOKS_ROOT = Path(os.environ.get("FLIPBOOK_BOOKS_ROOT", str(REPO_ROOT / "books")))
FLIPBOOK_UPLOAD_ROOT = BASE_DIR / "uploads"
FLIPBOOK_VIEWER_BASE_URL = os.environ.get(
    "FLIPBOOK_VIEWER_BASE_URL", "https://flipbook.ramesh13.online"
).rstrip("/")
FLIPBOOK_MAX_UPLOAD_BYTES = 100 * 1024 * 1024  # 100 MiB
