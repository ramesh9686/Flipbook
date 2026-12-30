"""Root URL configuration for the local Flipbook dashboard."""

from django.urls import include, path

urlpatterns = [
    path("", include("books_app.urls")),
]
