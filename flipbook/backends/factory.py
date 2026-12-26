"""Factory for selecting a PDF rendering backend by name."""

from __future__ import annotations

from flipbook.backends.base import PdfBackend
from flipbook.exceptions import BackendNotAvailableError

_BACKEND_REGISTRY: dict[str, tuple[str, str]] = {
    "pymupdf": (
        "flipbook.backends.pymupdf_backend:PyMuPdfBackend",
        "AGPL-3.0 (commercial licence available; fine for personal self-hosted use)",
    ),
    "pypdfium2": (
        "flipbook.backends.pypdfium2_backend:PyPdfium2Backend",
        "Apache-2.0 / BSD-3-Clause (permissive alternative; best-effort link extraction)",
    ),
}


def list_backends() -> dict[str, str]:
    """Return mapping of supported backend names to their licence notes."""
    return {name: info[1] for name, info in _BACKEND_REGISTRY.items()}


def get_backend(name: str = "pymupdf") -> PdfBackend:
    """Instantiate and return a registered `PdfBackend` by name."""
    key = name.strip().lower()
    if key not in _BACKEND_REGISTRY:
        supported = ", ".join(sorted(_BACKEND_REGISTRY))
        raise BackendNotAvailableError(
            f"Unknown PDF backend '{name}'. Supported backends: {supported}."
        )

    target, _ = _BACKEND_REGISTRY[key]
    module_name, class_name = target.split(":")
    try:
        module = __import__(module_name, fromlist=[class_name])
        backend_cls = getattr(module, class_name)
        backend: PdfBackend = backend_cls()
    except ImportError as exc:
        raise BackendNotAvailableError(
            f"PDF backend '{key}' is not installed ({exc}). "
            f"Install it with `pip install {key}`."
        ) from exc
    return backend
