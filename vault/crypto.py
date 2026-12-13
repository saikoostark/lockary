"""Encryption helpers for Lockary.

The master key lives in a file named by settings (``var/<prefix>.txt``, with
Secrets are encrypted with AES-256-GCM, which also protects them against
tampering.

Token format: ``v1:<base64url(nonce || ciphertext || tag)>``.
"""

from __future__ import annotations

import base64
import binascii
import os
from pathlib import Path

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from django.conf import settings

TOKEN_PREFIX = "v1:"
AAD = b"lockary:v1"
KEY_BYTES = 32
NONCE_BYTES = 12


class CryptoError(Exception):
    """Base class for encryption errors."""


class KeyFileError(CryptoError):
    """The master key file is missing, unreadable or invalid."""


class DecryptionError(CryptoError):
    """A stored secret cannot be decrypted."""


def key_path(path: str | Path | None = None) -> Path:
    """The current key file, built by settings from LOCKARY_KEY_PREFIX."""
    if path is not None:
        return Path(path)
    return Path(settings.LOCKARY_KEY_FILE)


def generate_key() -> bytes:
    return AESGCM.generate_key(bit_length=KEY_BYTES * 8)


def encode_key(key: bytes) -> str:
    return base64.urlsafe_b64encode(key).decode("ascii")


def decode_key(text: str) -> bytes:
    try:
        key = base64.urlsafe_b64decode(text.strip().encode("ascii"))
    except (binascii.Error, UnicodeEncodeError) as exc:
        raise KeyFileError("The key file does not contain a valid base64 key.") from exc
    if len(key) != KEY_BYTES:
        raise KeyFileError(
            f"The key must be {KEY_BYTES} bytes after base64 decoding, got {len(key)}."
        )
    return key


def read_key(path: str | Path | None = None) -> bytes:
    key_file = key_path(path)
    if not key_file.exists():
        raise KeyFileError(
            f"Key file not found at {key_file}. Run: python manage.py createkey"
        )
    try:
        text = key_file.read_text(encoding="utf-8")
    except OSError as exc:
        raise KeyFileError(f"Cannot read the key file at {key_file}: {exc}") from exc
    lines = [
        line.strip()
        for line in text.splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]
    if not lines:
        raise KeyFileError(f"The key file at {key_file} is empty.")
    return decode_key(lines[0])


def write_key(key: bytes, path: str | Path | None = None) -> Path:
    """Write the key atomically and restrict it to the current user."""
    key_file = key_path(path)
    key_file.parent.mkdir(parents=True, exist_ok=True)
    tmp = key_file.with_name(key_file.name + ".writing")
    tmp.write_text(encode_key(key) + "\n", encoding="utf-8")
    try:
        os.chmod(tmp, 0o600)
    except OSError:
        pass  # Not supported on every platform (for example Windows).
    os.replace(tmp, key_file)
    return key_file


def encrypt(plaintext: str, key: bytes | None = None) -> str:
    if not isinstance(plaintext, str):
        raise TypeError("Only text can be encrypted.")
    cipher_key = key if key is not None else read_key()
    nonce = os.urandom(NONCE_BYTES)
    ciphertext = AESGCM(cipher_key).encrypt(nonce, plaintext.encode("utf-8"), AAD)
    return TOKEN_PREFIX + base64.urlsafe_b64encode(nonce + ciphertext).decode("ascii")


def decrypt(token: str, key: bytes | None = None) -> str:
    cipher_key = key if key is not None else read_key()
    if not token or not token.startswith(TOKEN_PREFIX):
        raise DecryptionError("Unknown ciphertext format.")
    try:
        raw = base64.urlsafe_b64decode(token[len(TOKEN_PREFIX) :].encode("ascii"))
    except (binascii.Error, UnicodeEncodeError) as exc:
        raise DecryptionError("The ciphertext is not valid base64.") from exc
    nonce, ciphertext = raw[:NONCE_BYTES], raw[NONCE_BYTES:]
    if len(nonce) != NONCE_BYTES or len(ciphertext) < 16:
        raise DecryptionError("The ciphertext is too short.")
    try:
        plaintext = AESGCM(cipher_key).decrypt(nonce, ciphertext, AAD)
    except InvalidTag as exc:
        raise DecryptionError(
            "Cannot decrypt the data. The key is wrong or the data is damaged."
        ) from exc
    try:
        return plaintext.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise DecryptionError("The decrypted data is not valid text.") from exc


def key_status(path: str | Path | None = None) -> bool:
    """Return True when a usable key file exists."""
    try:
        read_key(path)
    except KeyFileError:
        return False
    return True
