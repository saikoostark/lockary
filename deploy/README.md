# Deploy Lockary

Nginx serves the site on port **80** for the hostname **lockary.saikoo.com**.
Django runs on port **9865** on `127.0.0.1` and nginx proxies to it.
Nginx handles these paths:

| Path | Served by | What it is |
| --- | --- | --- |
| `/` | nginx, `lockary-frontend/dist` | the React app (single-page fallback to `index.html`) |
| `/assets/` | nginx, `lockary-frontend/dist/assets` | the built JavaScript and CSS |
| `/api/` | Django on `127.0.0.1:9865` | the REST API |
| `/admin/` | Django on `127.0.0.1:9865` | the Django admin |
| `/static/` | nginx, `staticfiles/` | Django admin CSS and JS |

The frontend calls the API with the relative base `/api`, so the app and the API
must stay on the same hostname. Do not set `VITE_API_BASE`.

## 1. Build the frontend

```bash
cd lockary-frontend
npm ci
npm run build          # writes lockary-frontend/dist
```

## 2. Prepare Django

Run these in the project root:

```bash
uv sync
uv run python manage.py migrate
uv run python manage.py collectstatic --noinput   # writes staticfiles/
```

The key files in `var/` and `db.sqlite3` must exist on the server. Keep a backup
of `var/<prefix>.txt` (the `LOCKARY_KEY_PREFIX` name in `.env`, `kekoy` by
default): without it the stored passwords cannot be read. `var/` is in
`.gitignore`, so copy it by hand.

Copy the project `.env` to the server too. Django settings and `serve.py` read
it on startup: secret key, `DEBUG`, allowed hosts, CORS and CSRF origins, the
key file path, and the waitress host, port and threads. Set
`DJANGO_DEBUG=false` there for a public server.

## 3. Start Django

Django must listen on `127.0.0.1:9865`, not on a public address. `serve.py` uses
waitress, which runs on Windows and on Linux:

```bash
uv run python serve.py
```

The defaults are host `127.0.0.1`, port `9865` and 8 threads. Change them with
environment variables:

```bash
LOCKARY_HOST=127.0.0.1 LOCKARY_PORT=9865 LOCKARY_THREADS=8 uv run python serve.py
```

waitress has no service mode. Keep it running with a process manager, such as
NSSM on Windows or a systemd unit on Linux.

## 4. Install the nginx config

The config uses full paths to this project:

- frontend: `D:/My_Projects/FullStack/lockary/lockary-frontend/dist`
- static: `D:/My_Projects/FullStack/lockary/staticfiles/`

Use full paths when you include the file in the main `nginx.conf`. nginx reads
relative paths from its own prefix folder, not from the included file. A
relative path then points inside the nginx install and the home page returns
404.

Add the file to the `http` block of the main `nginx.conf`:

```nginx
include D:/My_Projects/FullStack/lockary/deploy/nginx.conf;
```

Then test and reload:

```bash
nginx -t
nginx -s reload
```

If the project moves, change `root` and `alias` in `deploy/nginx.conf`.

On Linux, port 80 needs root rights: `sudo nginx -t` and `sudo nginx -s reload`.

## 5. Check it

```bash
curl -I http://lockary.saikoo.com/
curl http://lockary.saikoo.com/api/health/
```

The first must return `200` and the second must return the health JSON.
Open `http://lockary.saikoo.com/admin/` to sign in to the admin.

## Notes

- Port 80 must be open in the firewall. Port 9865 stays closed: only nginx
  reaches Django, on the loopback address.
- Port 80 needs root rights to bind. If a TLS proxy sits in front of nginx,
  forward to `127.0.0.1:80` and keep the `Host` header.
- `DEBUG` is still `True` in `core/settings.py`. Set it to `False` on a public
  server and generate a new `SECRET_KEY`.
- If the home page returns 404, run `nginx -T` and look at the `root` value.
  Also look in `logs/error.log` for `open() ... failed (2: No such file or
  directory)`: it shows the path nginx tried to open.
- If admin pages have no CSS or JS, run `collectstatic` again. `staticfiles/`
  is a build output and is not in git.
