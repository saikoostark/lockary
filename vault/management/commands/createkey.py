"""Create the master key file, or replace it safely.

Replacing a key re-encrypts every stored password with the new key:

Every key file uses the prefix from ``LOCKARY_KEY_PREFIX`` in .env

``<prefix>.tmp`` the new one and ``<prefix>_uneeded`` the old one.

1. Write the new key to a temporary file (``<prefix>.tmp``).
2. Decrypt every credential in memory with the old key and encrypt it with the
   new key. Nothing is written to the database in this step.
3. Save all rows in one transaction (bulk update).
4. Only after the commit, swap the key files: old -> ``<prefix>_uneeded``,
   temporary -> ``<prefix>.txt``.
5. Delete the old key file.

If a step fails before the commit, the old key file stays untouched.
"""

from __future__ import annotations

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction

from vault import crypto
from vault.models import Credential


class Command(BaseCommand):
    help = "Create the master encryption key file (or replace it safely)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--yes",
            "-y",
            action="store_true",
            help="Replace an existing key without asking for confirmation.",
        )
        parser.add_argument(
            "--path",
            default=None,
            help="Use a key file other than the configured one.",
        )

    def handle(self, *args, **options):
        key_file = crypto.key_path(options["path"])
        # The prefix comes from LOCKARY_KEY_PREFIX in .env via the key file name.
        prefix = key_file.stem
        tmp_file = key_file.with_name(f"{prefix}.tmp")
        backup_file = key_file.with_name(f"{prefix}_uneeded")
        existing_key = key_file.exists()

        if existing_key and not options["yes"]:
            answer = input(
                f"A key already exists at {key_file}. Press y to override: "
            ).strip().lower()
            if answer != "y":
                self.stdout.write("Cancelled. The key file was not changed.")
                return

        old_key = None
        if existing_key:
            try:
                old_key = crypto.read_key(key_file)
            except crypto.CryptoError as exc:
                raise CommandError(f"Cannot read the current key: {exc}") from exc

        credentials = self._load_credentials()
        if credentials and old_key is None:
            raise CommandError(
                "The database has credentials but the key file is missing. "
                "Refusing to create a new key because the data would be lost."
            )

        new_key = crypto.generate_key()
        try:
            crypto.write_key(new_key, tmp_file)
        except OSError as exc:
            raise CommandError(f"Cannot write the temporary key file: {exc}") from exc

        try:
            changed = self._reencrypt(credentials, old_key, new_key)
        except crypto.CryptoError as exc:
            tmp_file.unlink(missing_ok=True)
            raise CommandError(
                f"Aborted. Existing data cannot be re-encrypted: {exc}. "
                "The current key file was not changed."
            ) from exc

        if changed:
            try:
                with transaction.atomic():
                    Credential.objects.bulk_update(changed, ["password_cipher"])
            except Exception as exc:
                tmp_file.unlink(missing_ok=True)
                raise CommandError(
                    f"Aborted. The database update failed: {exc}. "
                    "The current key file was not changed."
                ) from exc

        # Double buffering: only now switch the files.
        try:
            if existing_key:
                backup_file.unlink(missing_ok=True)
                key_file.replace(backup_file)
            tmp_file.replace(key_file)
        except OSError as exc:
            self.stderr.write(
                self.style.ERROR(
                    "The database was updated, but the key files could not be swapped.\n"
                    f"Move {tmp_file} to {key_file} by hand before you use Lockary. "
                    f"The old key is at {backup_file}."
                )
            )
            raise CommandError(f"Key file swap failed: {exc}") from exc

        backup_file.unlink(missing_ok=True)

        if existing_key:
            self.stdout.write(
                self.style.SUCCESS(
                    f"Key replaced. Re-encrypted {len(changed)} credential(s). "
                    f"Key file: {key_file}"
                )
            )
        else:
            self.stdout.write(
                self.style.SUCCESS(f"Key created at {key_file}. Keep this file secret.")
            )

    def _load_credentials(self) -> list[Credential]:
        if not self._table_ready():
            return []
        return list(Credential.objects.all())

    def _table_ready(self) -> bool:
        try:
            return Credential._meta.db_table in connection.introspection.table_names()
        except Exception:
            return False

    def _reencrypt(self, credentials, old_key, new_key) -> list[Credential]:
        updated = []
        for credential in credentials:
            if old_key is None:
                raise crypto.KeyFileError("No old key to decrypt existing credentials.")
            password = crypto.decrypt(credential.password_cipher, old_key)
            credential.password_cipher = crypto.encrypt(password, new_key)
            updated.append(credential)
        return updated
