<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./apps/web/public/protonlog-white.svg">
    <img src="./apps/web/public/protonlog-black.svg" alt="ProtonLog logo" width="112" height="112">
  </picture>
</p>

# ProtonLog

Find and share compatibility reports for Steam games on Linux and Steam Deck.

[![Checks](https://github.com/its4lion/protonlog/actions/workflows/checks.yml/badge.svg)](https://github.com/its4lion/protonlog/actions/workflows/checks.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

## Why ProtonLog?

See which devices, Proton versions, and settings worked for other players. The catalog combines ProtonLog community reports with attributed ProtonDB reports.

## Using ProtonLog

1. **Find a report.** Search by game title or Steam App ID in Explore, then filter reports by device, Proton version, or issue.
2. **Submit a report.** Sign in with Steam, choose a game under Contribute, select a device, and record how the game played.

## Contributing

Open an issue for a reproducible bug or submit a pull request with a short description of the change.

### Local development

From the repository root, run the following with Bun 1.4.2 and Node.js 22.12 or later.

```sh
bun install --frozen-lockfile
bun run db:migrate
bun run dev
```

Open [localhost:5173](http://localhost:5173). A fresh local database starts with an empty catalog.

To test Steam sign-in, create `apps/worker/.dev.vars` from the [example](apps/worker/.dev.vars.example) and set `BETTER_AUTH_SECRET` to a random value of at least 32 characters before starting the app.

In production the Worker is served at `https://protonlog.its4lion.dev`: `wrangler.jsonc` sets `APP_ORIGIN` to that canonical origin, binds the custom domain route, and disables alternate Worker hostnames (`workers.dev`, preview URLs). Auth and non-GET API requests fail closed when `APP_ORIGIN` is missing.

### Deployment

Run the deploy script from the repository root to build the web assets, apply pending remote D1 migrations, and deploy the Worker:

```sh
bun run deploy
```

### Local API

Fetch a page of published reports.

```sh
curl 'http://localhost:8787/api/v1/reports?limit=10'
```

See the [local API reference](http://localhost:8787/api/v1/docs) for pagination and game queries.

### Project layout

- `apps/web` — React frontend
- `apps/worker` — Cloudflare Worker and API
- `packages` — Shared UI, database schema, authentication, and Steam integration

### Checks

Run the same checks as [GitHub Actions](.github/workflows/checks.yml) before submitting a pull request.

```sh
bun run lint
bun run typecheck
bun test
bun run build
```

## License

The app code is licensed under [AGPL-3.0](LICENSE). The public report database is available under ODbL 1.0, with report contents under the Database Contents License 1.0. See [NOTICE.md](NOTICE.md) for attribution and data sources.
