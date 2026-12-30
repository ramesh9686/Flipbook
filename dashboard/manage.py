#!/usr/bin/env python
"""Django management entrypoint for the local Flipbook dashboard."""

from __future__ import annotations

import os
import sys
from pathlib import Path

# Ensure repo root (containing `flipbook/`) is importable
REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def main() -> None:
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "dashboard_project.settings")
    from django.core.management import execute_from_command_line

    execute_from_command_line(sys.argv)


if __name__ == "__main__":
    main()
