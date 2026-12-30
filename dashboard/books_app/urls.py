"""URL routes for the local Flipbook dashboard."""

from django.urls import path

from books_app import views

urlpatterns = [
    path("", views.dashboard_home, name="dashboard_home"),
    path("upload/", views.upload_book, name="upload_book"),
    path("delete/<slug:slug>/", views.delete_book, name="delete_book"),
    path("api/status/", views.status_api, name="status_api"),
]
