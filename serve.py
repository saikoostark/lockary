"""Serve Lockary with waitress on the loopback address.

Start it from the project root:

    uv run python serve.py

Host, port and threads come from the project `.env` file, which is read here
and by Django's settings. Real environment variables win over the file:

    LOCKARY_PORT=9870 uv run python serve.py

nginx (see deploy/nginx.conf) listens on port 80 and sends /api/ and /admin/
to this server. Keep the host on 127.0.0.1 so only nginx can reach it.
"""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv
from waitress import serve

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

from core.wsgi import application  # noqa: E402  (after load_dotenv)

HOST = os.environ.get("LOCKARY_HOST", "127.0.0.1")
PORT = int(os.environ.get("LOCKARY_PORT", "9865"))
THREADS = int(os.environ.get("LOCKARY_THREADS", "8"))


def main() -> None:
    print(f"Lockary is served on http://{HOST}:{PORT} with {THREADS} threads.")
    serve(application, host=HOST, port=PORT, threads=THREADS)


if __name__ == "__main__":
    main()
