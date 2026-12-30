"""One-click publish workflow: build -> optional QR/single-file/encrypt -> index -> git push."""

from __future__ import annotations

import subprocess
from dataclasses import dataclass, field
from pathlib import Path

from flipbook.encrypt import encrypt_book_bundle
from flipbook.exceptions import FlipbookError
from flipbook.export_single import export_single_file
from flipbook.index_gen import build_books_index
from flipbook.models import Branding, BuildConfig
from flipbook.pipeline import build_book
from flipbook.qr import export_page_qrs

DEFAULT_BASE_URL = "https://flipbook.ramesh13.online"


@dataclass(frozen=True, slots=True)
class PublishResult:
    """Summary returned by `publish_book()`."""

    slug: str
    published_slug: str
    output_dir: Path
    share_url: str
    embed_html: str
    page_count: int
    index_path: Path | None = None
    qr_dir: Path | None = None
    single_file_path: Path | None = None
    encrypted_dir: Path | None = None
    git_pushed: bool = False
    warnings: list[str] = field(default_factory=list)


def _run_git(args: list[str], cwd: Path) -> None:
    proc = subprocess.run(
        ["git", *args],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout).strip() or f"exit {proc.returncode}"
        raise FlipbookError(f"git {' '.join(args)} failed: {detail}")


def publish_book(
    input_path: Path,
    *,
    output_root: Path = Path("books"),
    slug: str | None = None,
    title: str | None = None,
    category: str | None = None,
    backend: str = "pymupdf",
    scale: float = 1.5,
    quality: int = 80,
    base_url: str = DEFAULT_BASE_URL,
    enable_all: bool = False,
    generate_qr: bool = False,
    qr_pages: str = "all",
    export_single: bool = False,
    low_res: bool = False,
    encrypt_password: str | None = None,
    encrypt_hint: str | None = None,
    unlisted: bool = False,
    git_push: bool = False,
    branding: Branding | None = None,
    show_progress: bool = True,
) -> PublishResult:
    """Run the full local publish pipeline in one command."""
    resolved_root = output_root.expanduser().resolve()
    clean_base = base_url.strip().rstrip("/")
    warnings: list[str] = []

    features: dict[str, object] = {}
    if enable_all:
        features.update(
            {
                "qr": True,
                "pwa": True,
                "single_file": True,
                "read_aloud": True,
                "text_view": True,
                "presenter_mode": True,
                "reader_notes": True,
                "edition_diff": True,
            }
        )
    if generate_qr:
        features["qr"] = True

    build_res = build_book(
        BuildConfig(
            input_path=input_path,
            output_root=resolved_root,
            slug=slug,
            title=title,
            category=category,
            backend=backend,
            scale=scale,
            quality=quality,
            branding=branding or Branding(),
            features=features or None,
            show_progress=show_progress,
        )
    )

    # Set qr_base_url once we know the final collision-free slug
    final_slug = build_res.slug
    book_dir = build_res.output_dir
    if generate_qr or enable_all:
        import json

        from flipbook.pipeline import atomic_write_json

        manifest_data = json.loads((book_dir / "manifest.json").read_text(encoding="utf-8"))
        manifest_data.setdefault("features", {})["qr_base_url"] = (
            f"{clean_base}/viewer/?book={final_slug}"
        )
        atomic_write_json(book_dir / "manifest.json", manifest_data)

    qr_dir: Path | None = None
    if generate_qr:
        qr_res = export_page_qrs(
            book_dir,
            page_spec=qr_pages,
            fmt="both",
            base_url=f"{clean_base}/viewer/?book={final_slug}",
        )
        qr_dir = qr_res.out_dir

    single_file_path: Path | None = None
    if export_single:
        sf_res = export_single_file(book_dir, low_res=low_res)
        single_file_path = sf_res.output_path
        if sf_res.warned_large:
            warnings.append(
                f"Single-file export is {sf_res.size_bytes / (1024 * 1024):.1f} MiB (> 50 MiB). Consider --low-res."
            )

    encrypted_dir: Path | None = None
    published_slug = final_slug
    if encrypt_password:
        enc_res = encrypt_book_bundle(
            book_dir,
            password=encrypt_password,
            hint=encrypt_hint,
        )
        encrypted_dir = enc_res.output_dir
        published_slug = enc_res.output_dir.name

    index_path: Path | None = None
    if not unlisted:
        idx_res = build_books_index(resolved_root)
        index_path = idx_res.index_path

    share_url = f"{clean_base}/viewer/?book={published_slug}"
    embed_html = (
        f'<iframe src="{share_url}&embed=1" width="100%" height="640" '
        'style="border:0;border-radius:12px" allowfullscreen loading="lazy"></iframe>'
    )

    git_pushed = False
    if git_push:
        repo_root = resolved_root.parent
        paths_to_stage: list[str] = [str((resolved_root / published_slug).relative_to(repo_root))]
        if index_path is not None:
            paths_to_stage.append(str(index_path.relative_to(repo_root)))
        _run_git(["add", "-f", "--", *paths_to_stage], cwd=repo_root)
        _run_git(["commit", "-m", f"chore(books): publish {published_slug}"], cwd=repo_root)
        _run_git(["push", "origin", "HEAD"], cwd=repo_root)
        git_pushed = True

    return PublishResult(
        slug=final_slug,
        published_slug=published_slug,
        output_dir=encrypted_dir or book_dir,
        share_url=share_url,
        embed_html=embed_html,
        page_count=build_res.page_count,
        index_path=index_path,
        qr_dir=qr_dir,
        single_file_path=single_file_path,
        encrypted_dir=encrypted_dir,
        git_pushed=git_pushed,
        warnings=warnings,
    )
