"""Module entrypoint for `python -m flipbook`."""

import sys

from flipbook.cli import main

if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
