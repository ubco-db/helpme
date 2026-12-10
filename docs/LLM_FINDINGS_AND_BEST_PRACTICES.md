# LLM Findings and Best Practices

<!-- toc (updates automatically on commit) -->
- [LLM Findings and Best Practices](#llm-findings-and-best-practices) (L1)
  - [Manual testing](#manual-testing) (L30)
  - [Custom Eslint rules](#custom-eslint-rules) (L34)
  - [Documentation tables of contents](#documentation-tables-of-contents) (L40)
  - [Node 24 toolchain and upgraded tooling](#node-24-toolchain-and-upgraded-tooling) (L46)
  - [TypeScript 6 and CommonJS `export =` imports](#typescript-6-and-commonjs-export--imports) (L63)
  - [ES2023 target and `useDefineForClassFields`](#es2023-target-and-usedefineforclassfields) (L81)
  - [TypeORM must stay hoisted at the repository root](#typeorm-must-stay-hoisted-at-the-repository-root) (L90)
  - [Prettier formats `.tsx` without semicolons](#prettier-formats-tsx-without-semicolons) (L103)
  - [Prefer `useParams()` over `use(paramsPromise)` in client components](#prefer-useparams-over-useparamspromise-in-client-components) (L110)
  - [Code style and review](#code-style-and-review) (L136)
  - [Dependencies and security](#dependencies-and-security) (L166)
  - [LTI library and Canvas testing](#lti-library-and-canvas-testing) (L221)
  - [Tailwind 4 cascade layers and antd](#tailwind-4-cascade-layers-and-antd) (L253)
  - [Manual QA regressions found after the upgrade](#manual-qa-regressions-found-after-the-upgrade) (L320)
<!-- toc:end -->

This document collects findings made while working on the codebase. It is
intended for future agents. `NEWDEVS_STARTHERE.md` (in the HelpMe repo) remains the
primary onboarding guide; this file focuses on things that are easy to get
wrong or that are not obvious from reading a single file.

IMPORTANT: a lot of this information may not be relevant to you. It is recommended to review the Table of Contents and only read relevant sections.

Note: I have gone ahead and removed the contents of this file and converted it into docs and comments in other files.

## Manual testing

If wanting to manually test the system, first check if the dev server is running. If it's not running, you can start it with `yarn dev`, but note that it runs continiously and the tools given to you might not give you an easy way to stop it without finding and killing the process manually. Then, use the chrome devtools MCP to access the site at `http://helpme.test:3100`.

## Custom Eslint rules

When adding new custom eslint rules, you can add them to `/infrastructure/lint/helpme-plugin.cjs`.

From there, you can import and enable them inside `eslint.fast.config.js` (runs on every save) and `eslint.full.config.js` (runs on every commit and appears in editor).

## Documentation tables of contents

Run `yarn docs:toc` after editing Markdown, or `yarn docs:toc:all` to add a ToC
to a file that does not have one. The script includes heading line numbers and
runs automatically on commit for staged Markdown files.

## Node 24 toolchain and upgraded tooling

The repo now targets Node 24 (`.nvmrc`, Docker, and CI all use 24). The
upgraded tooling needs Node 24: TypeScript 6, ESLint 10, Jest 30, and some
native packages do not work reliably on older runtimes.

If the machine's default `node` is older, run commands with a Node 24 binary
explicitly, for example:

```sh
.node24/bin/node /usr/lib/node_modules/yarn/bin/yarn.js install
```

The local `.node24/` directory is gitignored. Native addons such as `bcrypt`
are ABI-stable via N-API, but if you reinstall with `--ignore-scripts` you must
rebuild them (`npm rebuild bcrypt`) or tests will fail to load `bcrypt_lib.node`.

## TypeScript 6 and CommonJS `export =` imports

TypeScript 6 no longer allows calling a namespace import (`import * as x`) of a
CommonJS module declared with `export =`. Runtime also breaks because the
compiled `__importStar` wrapper is an object, not the callable export.

Use the interop form for callable CommonJS modules (`sharp`,
`express-session`, `check-disk-space`, `cookie-parser`, `morgan`, `supertest`):

```ts
import sharp = require('sharp')
```

`@typescript-eslint/no-require-imports` forbids `require()` style imports, so
`eslint.fast.config.js` enables its `allowAsImport` option. This keeps the
callable value while remaining lint-clean. Mocks of these modules must export
the function itself, not `{ __esModule: true, default: fn }`.

## ES2023 target and `useDefineForClassFields`

The server and root tsconfigs target ES2023 but explicitly set
`"useDefineForClassFields": false`. With the ES2022+ default (`true`), every
declared field on a TypeORM entity or DTO becomes an own enumerable `undefined`
property. That changes serialization and test snapshots (relations suddenly
appear as `alerts: undefined`, etc.) without any functional benefit here.
Keep it `false` unless every entity/DTO field is migrated deliberately.

## TypeORM must stay hoisted at the repository root

The server's CLI script already points at `../../node_modules/typeorm`. When
`typeorm` is also a dependency of the `@koh/server` workspace, Yarn 1 nests a
second copy under `packages/server/node_modules`. That duplicate makes TypeScript
see two `DataSource`/`EntityTarget` types and, at runtime, `@nestjs/typeorm` and
application code get different `DataSource` tokens, so Nest fails with
`Nest can't resolve dependencies ... DataSource ... FactoryModule`.

`typeorm` therefore lives in the root `package.json` dependencies only. Do not
re-add it to `packages/server/package.json`; the workspace still imports it and
resolves the single root copy.

## Prettier formats `.tsx` without semicolons

`.prettierrc.json` sets `semi: false` globally and only overrides `*.ts` back to
`semi: true`. Staged `.tsx` files are therefore reformatted without semicolons
on commit, which can produce a large style-only diff the first time a file is
touched. This is expected; do not fight it.

## Prefer `useParams()` over `use(paramsPromise)` in client components

Next.js passes page `params` as a `Promise`. In client components this repo
commonly unwraps it with `use(props.params)`, but that makes the component
suspend and can interact badly with Next's navigation hooks in development.

`CourseLMSIntegrationPage` called `useSearchParams()`, `useRouter()`,
`usePathname()`, `useUserInfo()`, and then `use(props.params)`. Navigating to it
client-side produced:

> React has detected a change in the order of Hooks called by
> CourseLMSIntegrationPage

with an extra `useContext` between `useUserInfo()` and the first `useMemo`.
Adding any extra hook (or replacing the promise with `useParams()`) changed the
hook-type bookkeeping enough to hide the warning, which is why it looks like a
complex dependency-state problem. Switching the page to
`useParams<{ cid: string }>()` removed it. `useParams()` reads
`PathParamsContext` directly, so it is synchronous and does not suspend.

Rule of thumb: in client components, prefer `useParams()` over
`use(props.params)`. It is simpler, avoids a suspension, and avoids this
dev-only hook-order false positive. Server components should still
`await props.params`. When a page component such as `EmbeddableQuestionsPage`
is also rendered as a child component, `useParams()` works in both places.

## Code style and review

- **Prefer `satisfies` over `as`, and avoid `@ts-ignore`.** Fix the type problem
  instead of suppressing it. Assertions are still reasonable in test doubles
  where a partial object is intentionally being supplied.
- **Group user-facing messages.** String constants scattered across a worker,
  service, and pure logic file drift apart quickly. Keep them in one file and build messages with small functions, usually located near the bottom of `common/index.ts` inside the `ERROR_MESSAGES` object. If the error messages are only used in 1 spot, they should be just hardcoded in the spot they are used (though, with the backend your tests usually need to check for these error messages, so keeping them inside `common/index.ts` is almost always better).
- **TypeScript `@deprecated` warnings are only reported by type-aware linting.**
  `tsc` does not report them, and `eslint.fast.config.js` runs without type
  info. `eslint.full.config.js` therefore enables the type-aware
  `@typescript-eslint/no-deprecated` rule (warn) for each workspace; it flags
  dependency deprecations. Editors use the full config, so they show these too.
  Recent examples: Zod 4 deprecates `.passthrough()` (use `z.looseObject()`)
  and `.finite()` (Zod numbers are finite by default).
- **Use the shared utilities.** For server fetch errors,
  `getFetchErrorMessage()` already handles JSON, text, and status-text bodies;
  do not reimplement it.
- **Adding a Postgres enum value may still need a manual `ALTER TYPE`.**
  TypeORM 1 uses `ALTER TYPE ... ADD VALUE` where possible, but if dev
  `synchronize` still fails with `operator does not exist: ..._enum =
..._enum_old` while rebuilding the enum, run
  `ALTER TYPE <enum> ADD VALUE IF NOT EXISTS '<value>';` manually (and use the
  same statement in the migration).
- **Use `resetDatabase(dataSource)` in tests, not `synchronize(true)`.** The
  parallel test setup is designed around the fast table reset; dropping the
  schema is much slower and can break other workers.
- **Prefer fewer, broader tests with specific assertion messages.** One test that
  checks several related behaviors avoids repeated database/module startup cost.
  When a test fails, the assertion should say what part of the contract broke.

## Dependencies and security

- **`yarn audit` is clean because root `resolutions` pin transitive fixes.** Do
  not remove them casually: they update express/body-parser/qs/proxy-addr,
  axios, undici, fast-uri, xmldom, js-yaml, ws and friends. Re-run
  `yarn audit` after changing a dependency; the pinned versions were chosen to
  satisfy the patched ranges reported by the advisory database.
- **`@bhunt02/lti-typescript` now comes from a maintained fork.** Upstream is
  unmaintained and declared Express 4 / TypeORM 0.3 / body-parser 1.x (which the
  root resolutions were forcing to newer majors, causing a bodyless-request
  crash). HelpMe depends on `github:AdamFipke/lti-typescript#release` (0.2.0),
  which upgrades to Express 5, body-parser 2, Helmet 8 and TypeORM 1.1.4,
  replaces `fast-url-parser` with Node's `url`, and defaults `req.body` to `{}`.
  See the LTI section below for how to update/test the fork.
- **`nestjs-command` and `typeorm-factory` have stale peer ranges** (Nest <=11 /
  TypeORM 0.3). They are still on the supported side of the APIs we use and the
  CLI/test suites pass; replace them with maintained equivalents if they ever
  fail at runtime.
- **Sentry source maps require `SENTRY_AUTH_TOKEN` at build time.**
  `next.config.mjs` warns and keeps the maps when the token is absent; traces
  stay minified until a build runs with it. On Next 16 + Turbopack the Sentry
  SDK only auto-enables `productionBrowserSourceMaps` when upload credentials
  are present, so a build without the token really does not produce browser
  maps. Verify in Sentry that the release has artifacts before assuming
  symbolication works. The server runs the same check via
  `packages/server/scripts/sentry-sourcemaps.mjs`, which skips upload (exit 0)
  without the token.
- **`@sentry/cli` v4 ships the binary as `sentry`, not `sentry-cli`.** The old
  server `sentry:sourcemaps` script called `sentry-cli` and failed with
  `command not found` even though the dependency was installed. Use `sentry`
  (npm puts `node_modules/.bin` on `PATH`), as the wrapper does.
- **bcrypt 6 uses prebuilt bindings.** If `yarn install` drops the native
  binding and tests fail with `Cannot find module .../bcrypt_lib.node`, run
  `.node24/bin/node .node24/lib/node_modules/npm/bin/npm-cli.js rebuild bcrypt`.
- **Always spread `jest.requireActual('superagent')` in a `superagent` mock.**
  `supertest` does `class Test extends require('superagent').Request`. A factory
  that returns only `{ post }` makes that import throw
  `Class extends value undefined` as soon as a test also imports `testUtils`.
  This only surfaced when root `superagent` 10 deduped with supertest's copy;
  before that supertest had a nested copy the mock did not touch. Override just
  the methods you need:
  `jest.mock('superagent', () => ({ ...jest.requireActual('superagent'), post: jest.fn() }))`.
- **ioredis 6 defaults to RESP3 but keeps RESP2 reply shapes.** The default
  `replyMapping: "legacy"` returns maps as flat arrays and its built-in
  `hgetall` transformer still yields an object, so the existing `db`/`pub`/`sub`
  clients need no changes. Do not set `replyMapping: "resp3"` unless you audit
  every `config GET`/map-shaped reply.
- **`nestjs-command@3` needs yargs 17, but the repo otherwise pulls yargs 18.**
  `yargs@18`'s ESM entry exports an uninitialized factory, so
  `require('yargs').scriptName` is undefined and the server crashes on boot
  (`default.scriptName is not a function`). `yargs@^17` is a root devDependency
  so `nestjs-command` (hoisted at the root) resolves it; typeorm and
  concurrently get their nested 18 because they require it. Do not add a global
  `**/yargs` resolution to 17 — it breaks typeorm/concurrently.

## LTI library and Canvas testing

- **The LTI library lives in a fork:** https://github.com/AdamFipke/lti-typescript.
  `master` holds the TypeScript source (version 0.2.0); the `release` branch is
  the built `dist/` output (that is what the npm-style git dependency consumes).
  HelpMe's `packages/server/package.json` points at
  `github:AdamFipke/lti-typescript#release`. Upstream (`bhunt02`) is unmaintained.
- **Updating the library:** edit source in the local clone
  (`/home/adamf/Projects/lti-typescript`), then run `yarn install`,
  `yarn tsc --project tsconfig.json --noEmit`, and `yarn test`. The tests need a
  local Postgres with an `lti_test` database and a gitignored `postgres.env`
  (`POSTGRES_USER`/`POSTGRES_PASSWORD`; the HelpMe docker Postgres works). Some
  suites deploy a real server on port 3000, so free that port first (the HelpMe
  dev proxy uses it — stop `devProxy.js`, run tests, restart it). Run
  `yarn lint` to format. To publish, `yarn build:release` (writes `dist/` with a
  generated `package.json`) and update the fork's `release` branch with those
  files at the repo root; then reinstall HelpMe so the git commit changes.
- **Testing LTI/Canvas locally:** Canvas LMS runs in Docker on port 80, so it is
  at `http://helpme.test` (HelpMe is `http://helpme.test:3100`). Log in with
  `adamfipke@gmail.com` / password `password`. Open the **EUGH 100** Canvas
  course (`/courses/1`) and use the **HelpMe** item in the course navigation —
  this runs the full LTI 1.3 login/launch. Canvas flags the `http://` tool URL
  as insecure and may open it in a new window; that is expected in dev.
- **The Canvas REST API connection can go stale independently of LTI.** A
  toast reading `invalid_grant: refresh_token not found` means the stored OAuth
  refresh token no longer exists in Canvas (e.g. the Canvas DB was reset).
  Re-authorize via Organization Settings -> LMS Integrations; this path uses a
  separate OAuth/token flow and is unrelated to the lti-typescript library.
- **pg 8.23 logs a one-time deprecation** ("Calling client.query() when the
  client is already executing a query ... removed in pg@9.0") from the LTI/TypeORM
  stack. It is harmless for now but will need attention before moving to pg 9.

## Tailwind 4 cascade layers and antd

- **Unlayered CSS beats every `@layer`, regardless of specificity.** Tailwind v4
  puts utilities in `@layer utilities`. antd injects runtime CSS through
  `@ant-design/cssinjs`, which is unlayered unless you use
  `<StyleProvider layer>`. Without it, `.ant-btn` beat `.hidden`/`.rounded-*`,
  so both chatbot buttons rendered and the desktop button got antd's radius.
  `AntdProvider` now uses `<StyleProvider layer>`, and `globals.css` declares
  `@layer theme, base, antd, components, utilities;` so utilities win.
- **Keep custom global CSS inside a layer.** Element rules (`a`, `body`, `h1`)
  belong in `@layer base`; component classes (`organization-card`, `glowy`, ...)
  belong in `@layer components`. An unlayered `a { color: #1677ff }` overrides
  `text-black`, `hover:text-*`, etc., which is why nav links ignored their
  utilities.
- **Tailwind v4 preflight dropped the element margin resets.** v3 explicitly
  zeroed `blockquote, dl, dd, h1-h6, hr, figure, p, pre` (plus
  fieldset/legend/dialog and `ol, ul, menu { margin/padding: 0 }`). v4 relies
  on the universal `* { margin: 0 }` (specificity 0,0,0), so antd's reset rules
  for those elements (specificity 0,0,1) win instead: `p { margin-bottom: 1em }`
  adds a bottom gap under every paragraph, `ul` adds a navbar lip, and
  `h1-h6 { margin-bottom: .5em; font-weight: 500 }` changes heading spacing.
  `globals.css` restores the v3 resets in `@layer base`.
- **Tailwind 4.3 preflight also dropped the pointer-cursor and disabled-cursor
  rules.** v3 had `button, [role='button'] { cursor: pointer }` and
  `:disabled { cursor: default }`; v4 removed both, so plain `<button>` elements
  and shadcn navigation triggers (the navbar Queues/profile menus) showed the
  default arrow. `globals.css` restores both in `@layer base`. Other v3→v4
  preflight differences worth knowing: v4 now zeroes `margin`/`padding` on every
  element via the universal selector (v3 did it per element), adds
  `border-radius: 0` to form controls, and derives the placeholder color from
  the text color instead of v3's gray-400 (restored for native inputs). The
  `border-color` default and `::before/::after` content reset were already
  restored. When a “reset-style” regression appears, diff
  `node_modules/tailwindcss/preflight.css` against the v3 preflight rather than
  guessing.
- **FullCalendar 7's classic theme changed two things that look like app
  regressions.** Day headers are no longer bold by default (v6 was) — pass
  `dayHeaderClass="font-bold"`. And `palette.css` defines the
  `--fc-classic-button*` variables on `:root` _after_ `globals.css`, so the
  app's white/light-gray overrides silently lost; declare them on `html:root`
  (higher specificity) instead.
- **Do not drive the schedule spinner from FullCalendar's `loading`
  callback.** It left the overlay visible forever after the v7 upgrade even
  though the events request finished. Both schedule panels now own a
  `loadingEvents` state set around `API.calendar.getEvents()`.
- **antd 6 deprecates `Tag color="<name>-inverse"`.** Use the base color with
  `variant="solid"`. `getAntdTagProps()` in `generalUtils.ts` normalizes legacy
  semester colors stored in the database; the semester picker now offers only
  `STANDARD_ANTD_TAG_COLORS`.
- **Do not pass `defaultValue` to a control inside a named `Form.Item`.** For
  antd's `ColorPicker`, use the default `value` prop (not
  `valuePropName="color"`) and let `Form.Item`'s `initialValue` control it.
- **`Form.useForm` warns if its `Form` never mounts.** Modals render children
  lazily. Create the form inside a component that only mounts while the modal is
  open, or set `forceRender` (which mounts hidden content and can trigger its
  data fetches early).
- **Next's "Lazy-loaded images should have explicit dimensions" dev issue can be
  a false positive** with the custom image loader: the rendered `<img>` already
  has `width`/`height` attributes. Do not chase it by deleting the dimensions.
- **A custom image loader must vary its output with `width`.** Next.js warns
  `Image with src ... has a "loader" property that does not implement width`
  when the loader returns the same URL for every width. `loader.js` used to
  return external (Google) URLs unchanged. Google user content accepts a size
  suffix (`=s96-c`), so the loader now rewrites it to `=s<width>-c`; that both
  silences the warning and produces a meaningful `srcSet`. External hosts
  without such a suffix would still warn, so use `unoptimized` for those.

## Manual QA regressions found after the upgrade

These were found by clicking through the app after the dependency upgrade. They
are recorded here so future agents recognize the patterns.

- **`req.body` may be `undefined` on bodyless requests.** Express only fills it
  when a body parser runs, so a `GET` leaves it undefined. The LTI provider
  middleware (`@bhunt02/lti-typescript`) does `req.body.state` in
  `clearStateCookie`, so opening the admin LTI page (`GET /api/v1/lti/platform`)
  crashed the entire Nest process with `Cannot read properties of undefined`.
  `LtiMiddleware.enable` now installs a tiny middleware before `provider.app`
  that defaults `req.body` to `{}`. If the library is ever forked, fix it there.
- **Missing `rowKey` on antd `Table` is not just a React key warning.** Without
  it, `rowSelection` keys become row indices, so check-then-delete flows (course
  clone, drop user courses, delete chatbot documents) act on the wrong rows.
  Always set `rowKey` to a stable id and prefer a key that matches what the
  delete/remove handler expects.
- **`Select` options must not have `value: null`** in antd 6 (it warns). Use a
  sentinel such as `-1` with a comment, or `undefined` if an empty selection is
  acceptable.
- **Checkbox-style `defaultValue` in a named `Form.Item` warns**
  (`defaultValue will not work on controlled Field`). Put the value in the
  Form's `initialValues` instead (see the org SSO URL and queue-type fields).
- **Gate modal data effects on `isOpen`.** Modals are mounted while closed, so
  effects (and `Form.setFieldsValue`) run before the user opens them, firing
  API calls with defaults and triggering the "`useForm` is not connected"
  warning. `UpsertIntegrationModal` had exactly this bug (a 400 on page load).
- **antd 6 deprecates `List` in favor of `Listy`, but `Listy` is a different
  (virtualized) component** with `items`/`itemRender`/`rowKey` and no
  `List.Item.Meta`. Migrating the ~30 `List` usages is a deliberate refactor,
  not a rename; it is intentionally deferred. `Collapse.Panel` is similarly
  deprecated in favor of the `items` prop; the simple cases are migrated, and
  the demo-queue case that interleaves a `Divider` has a TODO because it likely
  needs two `Collapse` components.
- **The course-home “Wait Times” graph was rewritten on shadcn/recharts.** The
  old `@visx/*` implementation positioned bars with `xScale(hour)` against a
  band scale whose domain was `[firstHour, lastHour + 1]`, so hours outside
  that range returned `undefined` and every bar collapsed to one x position;
  it also dropped the last hour of the day (`slice(..., +24 - 1)`). `TimeGraph`
  now builds one entry per hour in `[firstHour, lastHour]` and renders a
  recharts `BarChart` via `ChartContainer`. This removed the last uses of
  `@visx`, so all seven `@visx/*` dependencies were deleted. Note that the
  graph is naturally empty for courses with no resolved queue questions in the
  last 8 weeks (the heatmap window), which is data, not a rendering bug.
