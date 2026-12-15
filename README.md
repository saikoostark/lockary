# Lockary

Lockary is a private vault for logins. You keep passwords, emails, usernames
and phone numbers in one place on your own computer or server. The passwords
are encrypted before they reach the database.

The app has two parts:

- a Django REST API with SQLite, in the project root
- a React + TypeScript single-page app, in `lockary-frontend/`

Lockary is made for one user on one machine. It has no sign-in yet, so keep it
on `127.0.0.1` or behind a private network.

## What it does

- Saves a login row for a **domain** (a website) or a **package** (a mobile
  app). Each row holds a password and at least one of email, username or
  phone.
- Encrypts every password with AES-256-GCM and a master key from a key file.
  The key is never stored in the database or in the code.
- Keeps the password out of the table. Identity fields in a row are masked:
  email keeps the first 2 and last 2 letters of the name part, the first 2 of
  the domain and the first 2 of the top-level domain; username keeps the first
  2 and last 2 characters; phone keeps the first 3 and last 3 digits. The rest
  is shown as `*`.
- A row shows a **Reveal** button. Reveal asks the API for the password and
  sets `last_accessed_at`. The dialog shows one row for each field that has a
  value (password, email, username, phone, recovery email). Each row has
  **Show / Hide**, **Copy** and **QR code** icons. A QR code shows only when
  you ask for it, so a normal copy does not put the code on the screen.
- Keeps a **recovery email** and an **authenticator** name for a login. Both are
  optional. The recovery email is masked in the dialog like the other email.
  The recovery email does not show in the table.
- The authenticator name is a searchable select in the add and edit forms. You
  can pick a saved name or type a new one and select **Add "..."**. The new
  name is saved for the next time.
- Checks passwords with a policy that is **on by default**: at least 12
  characters, with lowercase, uppercase, a number and a special character. You
  can change it for each row. You can also generate a password that fits the
  policy.
- Warns before a save when the same domain or package and the same email,
  username or phone already exist.
- Searches with "contains" matching and with AND / OR groups nested as deep as
  you need. Search is paginated. An empty search shows all rows.

## Requirements

| Tool | Version | Use |
| --- | --- | --- |
| Python | 3.11 or newer | Django API |
| uv | any recent | installs Python dependencies |
| Node.js | 20 or newer | frontend build |
| npm | comes with Node.js | installs frontend dependencies |

Lockary runs on Windows and Linux. The commands below use bash syntax.

## Install

Run these in the project root.

```bash
# 1. Python dependencies
uv sync

# 2. Settings file
cp .env.example .env
```

Open `.env` and set these values:

- `DJANGO_SECRET_KEY` — a long random value. Make one with:
  `python -c "import secrets; print(secrets.token_urlsafe(50))"`
- `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS` —
  the names and origins you use. Keep `127.0.0.1` and `localhost` for local
  work.
- `LOCKARY_VAR_DIR` — the folder for key files. Default `var`.
- `LOCKARY_KEY_PREFIX` — one name for all key files. For example `keeky`
  gives `var/keeky.txt`.

`.env` is in `.gitignore`. Never commit it.

```bash
# 3. Database tables
uv run python manage.py migrate

# 4. Master key file
uv run python manage.py createkey
```

The last command writes `var/<prefix>.txt`. The next section explains why that
file matters.

```bash
# 5. Admin user, optional
uv run python manage.py createsuperuser
```

## Key files: read this first

`createkey` writes one key file. The prefix in `LOCKARY_KEY_PREFIX` names all
of its versions:

| File | Meaning |
| --- | --- |
| `var/<prefix>.txt` | the current key |
| `var/<prefix>.tmp` | the new key while `createkey` runs |
| `var/<prefix>_uneeded` | the old key after a rotation, deleted at the end |

Rules:

1. **Back up `var/<prefix>.txt` now.** Without it the saved passwords cannot
   be read. No one can recover them. The key is the only way in.
2. **Never share the key file.** Anyone with the key file and the database
   can read every password.
3. **Keep the key file out of git.** `var/` is in `.gitignore`. Do not remove
   that line.
4. **Keep the key on a different place from the database backups.** A stolen
   backup that also holds the key is not encrypted at all.
5. **Do not rename or delete the prefix in `.env`** while rows exist. A new
   prefix means a new file name, and the app then reports a missing key.

### Rotate the key

If the key may be exposed, make a new one:

```bash
uv run python manage.py createkey
```

Type `y` to confirm. The command decrypts every row in memory, encrypts it
with the new key, saves all rows in one transaction, and only then swaps the
files. If a step fails, the old key file stays in place.

Do not start a rotation and stop it halfway. Do not edit the key file by hand.
Move the whole `var/` folder, not single files.

### If the key is lost or wrong

The API answers with `key_available: false` from `/api/health/` when the key
file is missing. Reveal returns an error and no password. Put the correct key
file back at `var/<prefix>.txt`. Do not run `createkey` to "fix" this: a new key
cannot read the old rows. `createkey` refuses to run when the database has rows
and no key file exists.

## Run it locally

Use two terminals.

Terminal 1 — the API on port 8000:

```bash
uv run python manage.py runserver 127.0.0.1:8000 --noreload
```

Terminal 2 — the frontend on port 5173:

```bash
cd lockary-frontend
npm install
npm run dev
```

Open <http://127.0.0.1:5173>. The dev server sends `/api` to port 8000, so the
app and the API work together without more setup.

The Django admin is at <http://127.0.0.1:8000/admin/>. It can edit rows but it
cannot show passwords: the password column is hidden there.

## Run it on a server

`serve.py` starts Django with waitress. It reads `LOCKARY_HOST`,
`LOCKARY_PORT` and `LOCKARY_THREADS` from `.env`.

```bash
uv run python serve.py
```

The defaults are `127.0.0.1:9865` and 8 threads. Keep the host on the loopback
address: nginx on port 80 sends `/api/` and `/admin/` to it.

The full nginx setup, the build steps and the checks are in
[`deploy/README.md`](deploy/README.md). Before a public server:

- set `DJANGO_DEBUG=false` in `.env`
- make a new `DJANGO_SECRET_KEY`
- copy `var/` and `db.sqlite3` by hand, because git ignores both
- open port 80 only; keep port 9865 closed

## Settings in `.env`

`.env` is read by `core/settings.py` and by `serve.py`. A real environment
variable wins over the same name in the file.

| Variable | Meaning |
| --- | --- |
| `DJANGO_SECRET_KEY` | Django signing key. Keep it secret. |
| `DJANGO_DEBUG` | `true` shows error pages. Use `false` on a server. |
| `DJANGO_ALLOWED_HOSTS` | Host names Django answers to, comma separated. |
| `CORS_ALLOWED_ORIGINS` | Origins allowed to call the API from a browser. |
| `CSRF_TRUSTED_ORIGINS` | Origins trusted for the admin and other form posts. |
| `LOCKARY_VAR_DIR` | Folder for key files, default `var`. A relative path starts at the project root. |
| `LOCKARY_KEY_PREFIX` | Base name of the key files. |
| `LOCKARY_KEY_FILE` | Full path of one key file. It wins over the prefix. Use it for tests and one-off runs. |
| `LOCKARY_HOST` | waitress host, default `127.0.0.1`. |
| `LOCKARY_PORT` | waitress port, default `9865`. |
| `LOCKARY_THREADS` | waitress worker threads, default `8`. |

## API

All answers use the same shape:

```json
{ "success": true, "data": {} }
```

```json
{
  "success": false,
  "error": {
    "code": "validation_error",
    "message": "The request is invalid.",
    "details": { "password": ["..."] }
  }
}
```

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health/` | liveness and `key_available` |
| GET | `/api/metadata/` | target kinds, default policy, policy limits |
| GET | `/api/credentials/` | list and search with query strings |
| POST | `/api/credentials/` | add a row |
| POST | `/api/credentials/search/` | search with a JSON body |
| GET | `/api/credentials/duplicates/` | duplicate warning before a save |
| GET | `/api/credentials/<id>/` | one row, no password |
| PUT, PATCH | `/api/credentials/<id>/` | edit a row |
| DELETE | `/api/credentials/<id>/` | delete a row |
| GET | `/api/credentials/<id>/secret/` | decrypt the password, add the QR code |
| GET | `/api/credentials/<id>/qr/<field>/` | QR code for one field: password, email, username, phone or recovery_email |
| GET | `/api/authenticators/` | list authenticator names, with optional `search` |
| POST | `/api/authenticators/` | add an authenticator name; returns the existing one if the name matches |
| POST | `/api/passwords/generate/` | make a password that fits a policy |
| POST | `/api/passwords/validate/` | check a password against a policy |

Add a row:

```bash
curl -X POST http://127.0.0.1:8000/api/credentials/ \
  -H "Content-Type: application/json" \
  -d '{
    "kind": "domain",
    "target": "example.com",
    "email": "me@example.com",
    "password": "Str0ng!pass",
    "password_confirm": "Str0ng!pass"
  }'
```

Search with nested groups. This means
`(email contains "me" AND target contains "mail") OR (phone contains "555")`:

```bash
curl -X POST http://127.0.0.1:8000/api/credentials/search/ \
  -H "Content-Type: application/json" \
  -d '{
    "groups": {
      "type": "group",
      "connector": "or",
      "children": [
        {
          "type": "group",
          "connector": "and",
          "children": [
            { "type": "condition", "field": "email", "value": "me" },
            { "type": "condition", "field": "target", "value": "mail" }
          ]
        },
        { "type": "condition", "field": "phone", "value": "555" }
      ]
    },
    "page": 1,
    "page_size": 10,
    "ordering": "-created_at"
  }'
```

Search fields: `target`, `kind`, `email`, `username`, `phone`, `label`.
Groups can be nested at most 20 levels deep, with at most 200 nodes.
`page_size` is 10 by default and 100 at most.

## Project layout

| Path | What is there |
| --- | --- |
| `core/` | Django settings and URLs |
| `vault/` | models, services, crypto, password policy, search, API |
| `vault/api/` | serializers, views, routes, error handler |
| `vault/management/commands/createkey.py` | key creation and rotation |
| `lockary-frontend/` | React + TypeScript app |
| `deploy/` | nginx config and deploy guide |
| `var/` | key files, git ignored |
| `db.sqlite3` | the database, git ignored |

Layering: views call `vault/services.py`, services call the models and
`vault/crypto.py`. The database stores only `password_cipher`, in the form
`v1:<base64 nonce + ciphertext + tag>`.

## Tests

Backend:

```bash
uv run python manage.py test
uv run python manage.py check
```

Frontend:

```bash
cd lockary-frontend
npm run typecheck
npm test
npm run build
```

## Safety

- Lockary has **no login**. Do not put it on a public address as it is. Use
  `127.0.0.1`, a private network or a VPN, or add authentication first.
- Any program on the machine that can read `var/<prefix>.txt` can read every
  password. Use a separate user account for the server and keep its file
  permissions narrow. On Linux, `createkey` writes the key with mode `600`.
- The password travels to the browser in plain text inside the JSON answer on
  reveal. Use HTTPS in front of the app before you use it over a network.
- Each QR code holds the plain value of one field (password, email, username or
  phone). It stays hidden until you press its QR code icon. Do not show it on a
  shared screen and do not save screenshots of it.
- SQLite is a single file. Stop the server before you copy it.
- Set `DJANGO_DEBUG=false` on a server. Debug pages show settings and stack
  traces.

## Problems

| Symptom | Cause and fix |
| --- | --- |
| `Key file not found at ...` | Run `uv run python manage.py createkey`, or restore the key file to `var/<prefix>.txt`. |
| `Cannot decrypt the data.` | The key file does not match the rows. Put back the original key. Do not create a new one. |
| `key_available: false` in `/api/health/` | The key file is missing, empty or not valid base64. |
| Home page shows only the API, no app | Start the frontend with `npm run dev`, or build it and serve `dist` with nginx. |
| CORS or CSRF error in the browser | Add the origin of the frontend to `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS` in `.env`, then restart. |
| Port already in use | Stop the other process, or set `LOCKARY_PORT` for `serve.py`. |
| Admin page has no CSS | Run `uv run python manage.py collectstatic` and check `/static/` in nginx. |
