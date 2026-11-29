# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.5.0] - 2026-11-29

### Added

- **Async config factories** ([#1](https://github.com/mitsuru17/ngx-umami/issues/1)):
  `provideUmamiWithFactory()` accepts a factory that returns a `Promise` of
  the config, e.g. when it is loaded from a backend. App bootstrap is not
  blocked: tracking calls made before the Promise resolves are queued and sent
  once the script loads, or dropped if tracking ends up disabled or the Promise
  rejects. Router page views also wait for the config so `excludeSearch` /
  `excludeHash` apply to early navigations. With an async factory, injecting
  `UMAMI_CONFIG` throws a descriptive error; inject `UmamiService` instead.
- **Typed factory parameters:** `provideUmamiWithFactory()` infers the factory
  parameter types from `deps`, so `(config) => ...` needs no annotation. An
  untyped overload remains for `deps` that use DI flags.
- **`UmamiService.loaded`**: a `Signal<boolean>` that turns `true` once the
  tracker script has loaded.
- **Development warnings** (`isDevMode()` only, data is sent unchanged):
  - `trackEvent()` warns when the event breaks Umami limits: names over 50
    characters, strings or stringified arrays over 500, more than 50
    properties, nesting deeper than 32 levels, numbers of 1e15 or more, and
    names starting with `=`, `+`, `-`, `@`, tab or CR (rejected by Umami v3.5+).
    The same prefix check applies to the `tag` option.
  - `withRouterTracking()` warns when automatic page views are still on, which
    counts each navigation twice.

### Fixed

- A `websiteId` containing quotes or other CSS special characters no longer
  throws a `SyntaxError` when looking for an already injected script.
- `injectUmami()` called outside an injection context now throws Angular's
  descriptive `NG0203` error naming `injectUmami()`.

## [1.4.1] - 2026-11-17

### Fixed

- **`withRouterTracking()` page views were rejected by Umami.** Umami's
  `umami.track(object)` sends the object as-is, without the default properties,
  and the collect API returns 400 when `website` is missing. The router tracker
  sent `{ url }` only, so no route change was recorded. `trackPageView(payload)`
  now merges the payload over the tracker defaults (`website`, `hostname`,
  `referrer`, `title`, ...) through the callback form, which fixes both the
  router tracker and manual calls such as `trackPageView({ url, title })`.
- `withRouterTracking()` now applies `excludeSearch` / `excludeHash` to the
  route URL. The tracker only normalizes URLs it reads from `history`.

### Documentation

- `withRouterTracking()`: recommend `autoPageview: false` (Umami v3.2+) to avoid
  double counting, instead of `autoTrack: false`, which disables the whole
  tracker in Umami v3 and freezes the referrer between routes.
- README: minimum Umami version table, Content Security Policy note, and the
  difference between `umamiTrack` and Umami's `data-umami-event` attributes.

## [1.4.0] - 2026-11-11

### Added

- **New config options** mapped to Umami tracker attributes: `autoPageview`
  (`data-auto-pageview`), `distinctId` (`data-distinct-id`), `performance`
  (`data-performance`), `beforeSend` (`data-before-send`) and `fetchCredentials`
  (`data-fetch-credentials`).
- **`trackPageView(modifier)` overload** accepting a callback that receives the
  default properties and returns the payload to send.
- **`UmamiPageViewPayload`** gains `website`, `language`, `screen`, `tag` and `id`.
- **New exported types**: `UmamiEventDataValue`, `UmamiEventPayload`, `UmamiTrackModifier`.
- `UmamiTracker.getSession()` typing.

### Changed

- `UmamiEventData` / `UmamiIdentifyData` now accept any JSON-like value
  (`null`, arrays, nested objects), matching what Umami supports. Existing
  `string | number | boolean` values remain valid.
- `UmamiTracker` `track()` / `identify()` now typed as `void | Promise<void>`,
  since the real tracker returns a promise. `UmamiService` methods still return `void`.

### Documentation

- README: documented the new options with their minimum Umami versions
  (`before-send` v2.18, `performance` v3.1, `auto-pageview` v3.2,
  `distinct-id` v3.4), the callback overload, and Umami's event data limits
  (50-char event names, 500-char strings, 50 properties).
- README: noted that `autoTrack: false` sets `data-auto-track="false"`, which
  disables the whole tracker in Umami v3 (including `data-umami-event`); use
  `autoPageview: false` on v3.2+ to stop only automatic page views.

## [1.3.0] - 2026-07-24

### Added

- **`onScriptError` config callback**: `UmamiConfig` now accepts an optional
  `onScriptError?: (src: string) => void`, invoked when the tracker script
  fails to load. Useful for reporting to an error tracking service.
- **Duplicate script guard**: if a script tag with the same `websiteId` is
  already in the DOM (double bootstrap, hot module replacement), the service
  reuses it instead of injecting a second copy.

### Changed

- **`provideUmami()` / `provideUmamiWithFactory()` now instantiate the service
  eagerly** via an environment initializer. Previously the tracker script only
  loaded once something injected `UmamiService`; apps relying solely on
  `autoTrack` never loaded it. No action needed — existing setups keep working.
- **`disable()` now actually stops tracking**: it sets the `umami.disabled`
  flag in localStorage (the mechanism the Umami script itself honors) in
  addition to removing the script tag. Previously an already-loaded tracker
  kept sending events after `disable()`. Note the opt-out now persists across
  page loads; re-enable with `localStorage.removeItem('umami.disabled')`.
- **Destroying the app no longer opts the user out**: `ngOnDestroy` performs
  cleanup (removes the script tag, clears the queue) without writing the
  persistent `umami.disabled` flag.
- **Broader Do Not Track detection**: the `doNotTrack` option now recognizes
  both `'1'` and `'yes'`, on `navigator.doNotTrack` as well as
  `window.doNotTrack`, covering more browsers.
- **`UmamiTrackDirective` modernized with signal inputs** and a single
  dynamically bound event listener instead of six permanent host listeners.
  Template usage is unchanged (`umamiTrack`, `umamiTrackData`, `umamiTrackOn`);
  only code reading the directive's properties programmatically needs to call
  them as signals (e.g. `dir.umamiTrack()`).
- Router tracking migrated from the deprecated `APP_INITIALIZER` token to
  Angular 19's `provideAppInitializer()`.

### Fixed

- **Unbounded event queue on invalid script URL**: when `src` failed
  validation, tracking calls were queued forever with nothing to flush them.
  They are now discarded, matching the failed-load behavior.
- Events queued before a script load failure are discarded and no further
  events are enqueued after the failure.

## [1.2.0] - 2025

### Added

- Script load queue: tracking calls made before the Umami script finishes
  loading are queued and flushed on load, instead of being dropped.
- Error logging when the tracker script fails to load.

### Changed

- Updated project to Angular 19.2.18.
- Added ESLint and Prettier tooling.

## [1.0.0]

### Added

- Initial release: `UmamiService` (`trackPageView`, `trackEvent`, `identify`,
  `isAvailable`, `disable`), `provideUmami()` / `provideUmamiWithFactory()`,
  `UmamiTrackDirective`, `withRouterTracking()`, `injectUmami()`, SSR-safe
  browser checks, script URL validation, Do Not Track and domain restrictions.

[1.5.0]: https://github.com/mitsuru17/ngx-umami/compare/v1.4.1...v1.5.0
[1.4.1]: https://github.com/mitsuru17/ngx-umami/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/mitsuru17/ngx-umami/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/mitsuru17/ngx-umami/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/mitsuru17/ngx-umami/compare/v1.0.0...v1.2.0
[1.0.0]: https://github.com/mitsuru17/ngx-umami/releases/tag/v1.0.0
