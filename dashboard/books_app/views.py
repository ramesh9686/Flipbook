"""Views for the local Flipbook dashboard (background thread conversion, no Redis)."""

from __future__ import annotations

import shutil
import threading
import uuid
from pathlib import Path

from django.conf import settings
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_GET, require_POST

from books_app.models import BookJob
from flipbook.exceptions import FlipbookError
from flipbook.index_gen import build_books_index
from flipbook.inputs import IMAGE_EXTENSIONS, OFFICE_EXTENSIONS, build_from_images
from flipbook.models import BuildConfig
from flipbook.pipeline import build_book
from flipbook.slug import resolve_unique_slug, slugify
from flipbook.validation import ensure_within_directory

_ALLOWED_UPLOAD_EXTS = frozenset({".pdf"} | IMAGE_EXTENSIONS | OFFICE_EXTENSIONS)


def _share_url(slug: str) -> str:
    return f"{settings.FLIPBOOK_VIEWER_BASE_URL}/viewer/?book={slug}"


def _embed_html(slug: str) -> str:
    url = f"{_share_url(slug)}&embed=1"
    return (
        f'<iframe src="{url}" width="100%" height="640" '
        'style="border:0;border-radius:12px" allowfullscreen loading="lazy"></iframe>'
    )


def _sync_existing_books() -> None:
    """Import any already-built books from `books/` into SQLite if missing."""
    import json

    books_root: Path = settings.FLIPBOOK_BOOKS_ROOT
    if not books_root.is_dir():
        return
    for child in sorted(books_root.iterdir()):
        if not child.is_dir() or child.name.startswith("."):
            continue
        manifest_path = child / "manifest.json"
        if not manifest_path.is_file():
            continue
        try:
            data = json.loads(manifest_path.read_text(encoding="utf-8"))
        except Exception:
            continue
        slug = str(data.get("slug") or child.name)
        BookJob.objects.get_or_create(
            slug=slug,
            defaults={
                "title": str(data.get("title") or slug),
                "category": str(data.get("category") or "General"),
                "source_filename": str(data.get("source_filename") or ""),
                "status": BookJob.Status.READY,
                "page_count": int(data.get("page_count") or 0),
            },
        )


def _run_conversion_job(job_id: int, saved_paths: list[Path], work_dir: Path, slug: str, title: str, category: str) -> None:
    """Background worker thread converting PDF or image uploads into `books/<slug>/`."""
    from django.db import close_old_connections

    close_old_connections()
    books_root: Path = settings.FLIPBOOK_BOOKS_ROOT
    try:
        config = BuildConfig(
            input_path=saved_paths[0],
            output_root=books_root,
            slug=slug,
            title=title,
            category=category,
            show_progress=False,
            fail_on_collision=True,
        )
        if len(saved_paths) == 1 and saved_paths[0].suffix.lower() == ".pdf":
            result = build_book(config)
        elif all(p.suffix.lower() in IMAGE_EXTENSIONS for p in saved_paths):
            result = build_from_images(saved_paths, config)
        else:
            raise FlipbookError(
                "Office files (.docx/.pptx/.xlsx) require LibreOffice locally. "
                "Export to PDF first and upload the PDF."
            )

        build_books_index(books_root)
        BookJob.objects.filter(pk=job_id).update(
            status=BookJob.Status.READY,
            page_count=result.page_count,
            error_message="",
        )
    except Exception as exc:
        BookJob.objects.filter(pk=job_id).update(
            status=BookJob.Status.FAILED,
            error_message=str(exc)[:1000],
        )
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)
        close_old_connections()


@require_GET
def dashboard_home(request: HttpRequest) -> HttpResponse:
    """Render the main Flipbook dashboard."""
    _sync_existing_books()
    jobs = list(BookJob.objects.all())
    rows = [
        {
            "job": job,
            "share_url": _share_url(job.slug),
            "embed_html": _embed_html(job.slug),
        }
        for job in jobs
    ]
    return render(
        request,
        "books_app/index.html",
        {
            "rows": rows,
            "base_url": settings.FLIPBOOK_VIEWER_BASE_URL,
            "error": request.GET.get("error", ""),
            "notice": request.GET.get("notice", ""),
        },
    )


@require_POST
def upload_book(request: HttpRequest) -> HttpResponse:
    """Validate uploaded PDF/images, create a `BookJob`, and process in a daemon thread."""
    uploaded_files = request.FILES.getlist("files")
    if not uploaded_files:
        return redirect("/?error=Please+choose+a+PDF+or+image+files+to+upload.")

    total_bytes = sum(int(getattr(f, "size", 0) or 0) for f in uploaded_files)
    if total_bytes > settings.FLIPBOOK_MAX_UPLOAD_BYTES:
        return redirect("/?error=Upload+exceeds+100+MiB+limit.")

    for f in uploaded_files:
        ext = Path(f.name).suffix.lower()
        if ext not in _ALLOWED_UPLOAD_EXTS:
            return redirect(f"/?error=Unsupported+file+type:+{ext}")

    raw_title = (request.POST.get("title") or "").strip()
    raw_slug = (request.POST.get("slug") or "").strip()
    category = (request.POST.get("category") or "General").strip() or "General"

    default_stem = Path(uploaded_files[0].name).stem
    title = raw_title or default_stem
    base_slug = slugify(raw_slug or title)
    unique_slug, _ = resolve_unique_slug(base_slug, settings.FLIPBOOK_BOOKS_ROOT)

    # Ensure unique against SQLite records too
    candidate = unique_slug
    counter = 2
    while BookJob.objects.filter(slug=candidate).exists():
        candidate = f"{unique_slug}-{counter}"
        counter += 1
    unique_slug = candidate

    work_dir = settings.FLIPBOOK_UPLOAD_ROOT / f"{unique_slug}-{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    saved_paths: list[Path] = []
    for idx, f in enumerate(uploaded_files, start=1):
        safe_ext = Path(f.name).suffix.lower()
        dest = work_dir / f"{idx:04d}{safe_ext}"
        with dest.open("wb") as out:
            for chunk in f.chunks():
                out.write(chunk)
        saved_paths.append(dest)

    job = BookJob.objects.create(
        slug=unique_slug,
        title=title,
        category=category,
        source_filename=uploaded_files[0].name,
        status=BookJob.Status.PROCESSING,
    )

    if getattr(settings, "FLIPBOOK_SYNC_CONVERSION", False):
        _run_conversion_job(job.pk, saved_paths, work_dir, unique_slug, title, category)
    else:
        worker = threading.Thread(
            target=_run_conversion_job,
            args=(job.pk, saved_paths, work_dir, unique_slug, title, category),
            daemon=True,
        )
        worker.start()

    return redirect(f"/?notice=Queued+'{unique_slug}'+for+conversion.")


@require_POST
def delete_book(request: HttpRequest, slug: str) -> HttpResponse:
    """Delete a book record and its folder safely inside `FLIPBOOK_BOOKS_ROOT`."""
    job = get_object_or_404(BookJob, slug=slug)
    books_root: Path = settings.FLIPBOOK_BOOKS_ROOT.expanduser().resolve()
    target = ensure_within_directory(books_root, books_root / job.slug)
    if target.is_dir() and target != books_root:
        shutil.rmtree(target)
    job.delete()
    if books_root.is_dir():
        build_books_index(books_root)
    return redirect(f"/?notice=Deleted+'{slug}'.")


@require_GET
def status_api(request: HttpRequest) -> JsonResponse:
    """JSON polling endpoint for live conversion status updates."""
    jobs = [
        {
            "slug": j.slug,
            "title": j.title,
            "category": j.category,
            "status": j.status,
            "page_count": j.page_count,
            "error_message": j.error_message,
            "share_url": _share_url(j.slug),
        }
        for j in BookJob.objects.all()
    ]
    return JsonResponse({"books": jobs})
