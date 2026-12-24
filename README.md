# cutdeep
Shazam for club remix bangers — name that battle remix, not the original.

## Quickstart (local, $0)

```sh
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Password for Upload and Settings

To enable the lock, put a long password in a `.env` file beside
`docker-compose.yml`, then run `docker compose up --build -d web`.

```dotenv
CUTDEEP_ADMIN_PASSWORD='replace-with-your-password'
```

Sign in once to unlock Upload and Settings. The browser remembers the
session for 30 days. **Log out** in Settings clears it from that browser.
Changing the password expires existing sessions. Scan, Search, and Library
remain available without signing in.

When the lock is enabled, automation can call the protected API routes with
an `Authorization: Bearer <password>` header. Use HTTPS for remote access.

### Scan limits

Scan is open to everyone, so `/api/identify` limits what callers can use:

- Recordings can be up to 10 MB, and only the first 30 seconds are matched.
- Each network address can make 30 scans a minute. Set `IDENTIFY_PER_MINUTE` in
  `.env` to change this.
- Eight scans are matched at once. Further scans are asked to try again.

The counts are kept in memory by a single web container. For a public site, put one
reverse proxy in front and do not expose port 3000 directly, because the proxy
supplies the caller's address. Behind a CDN, configure the proxy to pass on the
visitor's address, or all visitors will share one limit.

## Seed the catalog

Open Upload to import a link or add a reference audio file. You can also drop
reference MP3/WAVs into `music/`. The worker checks the folder every 30 seconds.
To seed the catalog from the command line, use the web API:

```sh
curl -F "file=@remix.mp3" -F "title=Song X — DJ Y Bootleg" \
  -F "source_url=https://soundcloud.com/..." \
  http://localhost:3000/api/ingest
```

### Auto-add API

Submit a file or a public YouTube, SoundCloud, or Bandcamp track URL. Both
requests return HTTP `202` with an `import_id` and a `status_url`.

```sh
curl -F "file=@remix.mp3" -F "title=Song X — DJ Y Bootleg" \
  http://localhost:3000/api/catalog/imports

curl -H "Content-Type: application/json" \
  -d '{"url":"https://www.youtube.com/watch?v=VIDEO_ID"}' \
  http://localhost:3000/api/catalog/imports
```

Poll the returned `status_url` until it reports `ready` or `failed`.
A ready import includes the `track_id` now available in Search and Scan.
A failure includes an `error` message. The optional metadata fields are
`title`, `artist`, `album`, and `year`. Audio uploads default to a 256 MiB limit.

CutDeep keeps fingerprints and track details. Audio files are staged for
fingerprinting and discarded after processing. Link imports also store the
source URL and any artwork URL returned by the provider. CutDeep loads artwork
from that URL and uses the source link for playback.

Repeated submissions of the same normalized URL or file bytes reuse the
active import and return `reused_import: true`. A ready job also reports
whether its run reused an existing catalog track in `deduped`.

## How it works

Record 10s in the browser → Next.js forwards the clip to `fp-api` →
landmark fingerprint (spectrogram peaks → peak-pair hashes → offset voting)
→ ranked remix candidates. The top result is saved in the device's Library
when landmark overlap exceeds 10%.

## Layout

- `apps/web/` — Next.js recording, library, catalog search, and upload UI with `/api/*` proxy routes
- `apps/extension/` — Chrome and Firefox extension that identifies the audio in the current tab ([setup](apps/extension/README.md))
- `services/fp-api/` — FastAPI fingerprint service, SQLite metadata, worker
- `music/` — drop reference tracks here (git-ignored)
