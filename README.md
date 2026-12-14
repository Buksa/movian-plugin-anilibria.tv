# AniLibria for Movian

Movian (M7) plugin for [AniLibria](https://anilibria.top): catalog, search, Release pages with episodes, franchise and torrents, and resume of the last watched Episode.

## Layout

- `plugin.json`: manifest. Entry point `anilibria.js`, version 1.0.0.
- `anilibria.js`: service, settings and routes: `anilibria:start`, `anilibria:catalog`, `anilibria:release:<id>`, and the searcher. `anilibria:schedule` exists, but no menu links to it.
- `lib/`: one module per concern. API and HTTP: `api.js`, `api-session.js`, `transport.js`, `mirror-resolver.js`. Pages: `catalog-page-operations.js`, `pagination.js`, `release-*.js`, `episode-*.js`. Resume: `viewing-continuation.js`. Settings: `plugin-setting-policy.js`, `settings-state.js`.
- `views/`: GLW views. Catalog grid styles live in `grid_video_switcher.view`, the Release page in `release.view`.
- `tests/`: Node unit tests, one file per module.
- `v1.json`: the AniLibria API v1 OpenAPI schema.

Domain terms (Release, Episode, Franchise, Продолжение просмотра, …) are defined in `CONTEXT.md`. Agent conventions are in `CLAUDE.md` and `docs/agents/`.

## Run and test

```sh
mdev run -p . anilibria:start                # M7 with this plugin, see movian-plugin-sdk
for f in tests/*.test.js; do node "$f"; done # unit tests
```

## Gotchas

- Search returns at most about 20 results (an API limit), so it has no paging.
- Plugin JS can read prop links such as `global.navigators.current.currentpage.url` only through a `prop.subscribeValue` made at module load. `lib/viewing-continuation.js` relies on this.
- After Back, a page stays alive so that Forward works. A delayed action that a route starts must check that its page is still shown.
