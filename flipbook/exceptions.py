"""Domain exceptions for the flipbook converter."""


class FlipbookError(Exception):
    """Base exception for all flipbook converter errors."""


class ValidationError(FlipbookError):
    """Raised when input files, paths, slugs, or options are invalid."""


class EncryptedPdfError(FlipbookError):
    """Raised when attempting to convert a password-protected or encrypted PDF."""


class PdfConversionError(FlipbookError):
    """Raised when a PDF cannot be opened, parsed, or rendered."""


class BackendNotAvailableError(FlipbookError):
    """Raised when a requested PDF backend is unknown or not installed."""


class ResumeMismatchError(FlipbookError):
    """Raised when resuming a build whose source file or settings do not match."""


class CollisionError(FlipbookError):
    """Raised when a destination book directory already exists and cannot be overwritten."""
