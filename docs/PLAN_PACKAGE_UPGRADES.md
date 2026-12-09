# Package Upgrade Plan (Master)

<!-- toc (updates automatically on commit) -->
- [Package Upgrade Plan (Master)](#package-upgrade-plan-master) (L1)
  - [Goals](#goals) (L44)
  - [Decision log (review 2026-12-03)](#decision-log-review-2026-12-03) (L61)
  - [Research baseline (2026-12-03)](#research-baseline-2026-12-03) (L77)
    - [Important version-selection findings](#important-version-selection-findings) (L91)
  - [Target dependency tables](#target-dependency-tables) (L157)
    - [Root / tooling](#root--tooling) (L163)
    - [Server](#server) (L195)
    - [Common](#common) (L280)
    - [Frontend](#frontend) (L289)
  - [Confirmed unused packages (remove)](#confirmed-unused-packages-remove) (L302)
  - [Phantom dependencies to declare explicitly](#phantom-dependencies-to-declare-explicitly) (L356)
  - [Phase 0 — shared prerequisites (do this first, merge separately)](#phase-0--shared-prerequisites-do-this-first-merge-separately) (L386)
  - [Workstream split](#workstream-split) (L447)
  - [Manual steps and secrets](#manual-steps-and-secrets) (L484)
  - [Verification matrix](#verification-matrix) (L501)
  - [Risks and decision gates](#risks-and-decision-gates) (L522)
  - [Sources researched](#sources-researched) (L562)
  - [Review decisions and remaining questions](#review-decisions-and-remaining-questions) (L605)
<!-- toc:end -->

> Status: **implemented** on `adam/update-packages` (backend + frontend).
> `yarn audit` reports 0 vulnerabilities. Tailwind 4 was completed in a later
> commit (see `PLAN_TAILWIND_V4.md`). The last backend majors, `ioredis` 6
> (RESP3 by default with legacy reply mapping) and `superagent` 10, were also
> applied; the manual smoke checklist is the remaining follow-up.
> Scope: the HelpMe monorepo at `/home/adamf/Projects/helpme new repo/helpme`.
> The chatbot repo has its own plan in `chatbot/docs/PLAN_PACKAGE_UPGRADES.md`.
>
> This document is the coordination point. The detailed work is split into:
>
> - [`PLAN_PACKAGE_UPGRADES_BACKEND.md`](./PLAN_PACKAGE_UPGRADES_BACKEND.md) — `packages/server` + `packages/common`
> - [`PLAN_PACKAGE_UPGRADES_FRONTEND.md`](./PLAN_PACKAGE_UPGRADES_FRONTEND.md) — `packages/frontend`
> - [`PLAN_TAILWIND_V4.md`](./PLAN_TAILWIND_V4.md) — Tailwind CSS 4, deferred to a
>   separate task **after** the frontend upgrade
>
> The backend and frontend workstreams are mostly independent after the shared
> Phase 0. Two agents can run them in parallel if Phase 0 is merged first. The
> Tailwind 4 workstream starts only after the frontend workstream is merged.

## Goals

1. Upgrade every dependency to a current, maintained version where practical,
   including major versions. Prefer the latest stable release, not the newest
   pre-release.
2. Resolve version conflicts and peer-dependency mismatches explicitly rather
   than suppressing them.
3. Remove packages that are unused, abandoned, or deprecated.
4. Replace abandoned packages with maintained alternatives.
5. Take advantage of genuinely useful new features where they reduce code or
   fix a known problem.
6. Fix the broken Next.js Sentry source-map setup.
7. Keep the codebase type-safe and lint-clean. Prefer `satisfies` over `as`;
   do not add `@ts-ignore`/`@ts-expect-error` unless there is no alternative.
8. Leave the repository in a state where `yarn tsc`, `yarn lint:full`, the
   server test suites, and the production build all pass.

## Decision log (review 2026-12-03)

These decisions resolve the questions from the first draft. Do not re-open them
without a reason.

| Topic                                | Decision                                                                                                                                | Detail                                                                                                    |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Node.js                              | Target **24.15+ LTS** for local, CI, and Docker                                                                                         | Nest 12 + Jest and TypeORM 1 require it; see Phase 0                                                      |
| Module system                        | Keep the apps **CommonJS**; Node 24's `require(esm)` loads the ESM-only Nest 12 packages                                                | Do not convert to ESM in this task                                                                        |
| TypeORM `invalidWhereValuesBehavior` | Keep TypeORM 1's default **throw**; fix the failing query call sites                                                                    | Do **not** set `null`/`undefined` to `ignore`; see the backend plan §2                                    |
| Tailwind CSS                         | **Defer Tailwind 4** to `PLAN_TAILWIND_V4.md`; stay on Tailwind 3.4 here                                                                | `tailwind-merge` stays 2.6.x and `prettier-plugin-tailwindcss` stays 0.5.14 until then                    |
| antd 6 static `message`              | Preserve the ergonomic API with a local `App.useApp()` store: `import { message } from '@/app/utils/antdApp'` then `message.error(...)` | The static `antd` export still exists in v6 but is deprecated and cannot consume `ConfigProvider` context |
| antd 6 `<App component={false}>`     | Render a real DOM element (the default `div`) because v6 CSS variables need one; make it layout-neutral                                 | See the frontend plan's antd section                                                                      |
| Chatbot vector store                 | Vendor `TypeORMVectorStore` from `@langchain/community@1.1.29`; upgrade to TypeORM 1                                                    | See the chatbot plan                                                                                      |
| Sentry source maps                   | `SENTRY_AUTH_TOKEN` is **required** in the `next build` environment                                                                     | Config changes alone cannot fix minified traces                                                           |

## Research baseline (2026-12-03)

- Branch: `adam/update-packages`
- Installed Node: `v22.23.1`; `.nvmrc` says `v20.13.1`.
- Yarn: `1.22.22` (classic).
- HelpMe workspaces: `@koh/frontend`, `@koh/common`, `@koh/server`.
- `packages/app` is stale build output with no `package.json` or source. It is
  not a workspace and should be ignored (or removed later if you are sure it is
  unused; it is not part of this task).
- `yarn outdated --json` was run for the whole monorepo. The registry data
  showed many majors behind, including NestJS 10 → 12, TypeORM 0.3 → 1,
  Next 16.4 → 16.5, Sentry 9 → 11, antd 5 → 6, Tailwind 3 → 4 (deferred to
  `PLAN_TAILWIND_V4.md`), FullCalendar 6 → 7, and TypeScript 5 → 7.

### Important version-selection findings

- **Target Node.js is 24.15+ LTS.** This is not optional:
  - NestJS 12 packages are ESM-only. Running a CommonJS Nest 12 app needs
    Node `^20.19` or `^22.12+`, but **Jest can only load the ESM-only Nest 12
    packages on Node 24.9+**.
  - `@nestjs/schematics@12` requires Node `^22.22.3 || ^24.15.0 || >=26`.
  - TypeORM 1.1.4 declares `^20.19 || ^22.13 || >=24.11` (1.1.4 is the
    current latest 1.1.x; use the newest 1.1.x patch).
  - ESLint 10 requires `^20.19 || ^22.13 || >=24`.
  - Several other packages (`@keyv/redis`, `pdfjs-dist`, etc.) require modern
    Node 22/24.
  - Use **Node 24.15.x or newer** (latest 24 LTS) for local, CI, and Docker.
- **Target TypeScript is 6.0.3, not 7.0.2.** Although 7.0.2 is the registry
  `latest`, the toolchain does not support it yet:
  - `@nestjs/schematics@12` peer is `typescript ^6.0.0`.
  - `@typescript-eslint@8.74.0` peer is `typescript >=4.8.4 <6.1.0`.
  - `ts-jest@29.4.15` peer is `typescript >=4.3 <7`.
  - TypeScript 6.0.3 is the newest 6.0.x release. Revisit TypeScript 7 only
    after the lint/test toolchain adds support.
- **Babel 8 is intentionally not adopted in HelpMe.** HelpMe has no Babel
  config or Babel-powered transform; its Babel dependencies are unused. Remove
  them instead of upgrading to Babel 8. (Babel 8 is ESM-only and requires
  Node 24.11+; the chatbot still uses Babel 7 for a Jest `.mjs` transform.)
- **NestJS 12 is ESM-only but the application can stay CommonJS.** Node 24's
  `require(esm)` support handles it. Do not convert the whole app to ESM in
  this task; that is a separate migration.
- **`@nestjs/cli@12` deprecates `--webpack`/`--webpackPath`** in favor of
  Rspack. The server currently uses a custom webpack + HMR setup. Keep the
  webpack setup for this upgrade if it still builds, and document the
  deprecation. Migrating to Rspack is a follow-up, not a blocker.
- **`@liaoliaots/nestjs-redis@10` only peers with Nest 10.** It has not been
  updated for Nest 11/12. Replace it with a small local Redis module backed by
  `ioredis` (details in the backend plan).
- **`@langchain/community` is deprecated/sunset** (announced 2026-05-27).
  HelpMe does not use it. The chatbot does; its plan vendors the one class it
  needs.
- **`@nest-modules/mailer` is deprecated and unused here.** The code uses
  `nodemailer` directly. Remove it.
- **`passport-saml` is deprecated in favor of `@node-saml/passport-saml` and is
  unused here.** It is also the source of a critical audit finding. Remove it.
  LTI code uses `@bhunt02/lti-typescript`.
- **`connect-redis`, `redis`, `redlock`, `res`, `co`, `openai`, `jsdom`,
  `yargs`, `minimist`, `readline-sync`, `source-map-support`, `pg-query-stream`
  are unused in HelpMe.** Remove them.
- **`typeorm-factory` is a GitHub fork of a small library.** Its implementation
  only uses `dataSource.getRepository()`, `repository.merge()`, and
  `repository.save()`; these still exist in TypeORM 1. Its peer range says
  `typeorm ^0.3.20`, so yarn may warn. Test it against TypeORM 1 and, if needed,
  update the fork's peer range to `^0.3.20 || ^1.0.0`.
- **`@sentry/nextjs@11` source-map upload requires `authToken`.** The current
  Next config does not pass one and still uses the v9 `hideSourceMaps` option.
  That is the most likely reason the Sentry UI shows minified code.
- **`tailwindcss-animate` is unused.** The only Tailwind config reference is the
  plugin and two accordion keyframes; no component uses `animate-accordion-*`.
  Remove both in `PLAN_TAILWIND_V4.md` instead of finding a v4 fork. Do not
  remove it during the main frontend upgrade, because the Tailwind 3 config
  still references it.
- **`tailwind-merge@3` only supports Tailwind 4.** Its README says v3 supports
  Tailwind v4.0–v4.3 and that Tailwind v3 users should use
  `tailwind-merge@2.6.0`. Since Tailwind 4 is deferred, keep
  `tailwind-merge@2.6.0` in the main frontend upgrade and move the v3 bump into
  `PLAN_TAILWIND_V4.md`.
- **`prettier-plugin-tailwindcss@0.6+` targets Tailwind 4.** Keep `0.5.14`
  (the latest 0.5.x) for Tailwind 3.4. Move to 0.8.x only with Tailwind 4.

## Target dependency tables

These are the target versions. Where a package is marked **remove**, see the
removal rationale below. Use `yarn outdated --json` after editing to catch
anything that moved between research and implementation.

### Root / tooling

| Package                       | Current      | Target               | Notes                                                    |
| ----------------------------- | ------------ | -------------------- | -------------------------------------------------------- |
| `typescript`                  | 5.9.3        | **6.0.3**            | Toolchain ceiling; do not take 7.x                       |
| `eslint`                      | 9.39.5       | **10.16.0**          | Flat config already used                                 |
| `@eslint/js`                  | 9.39.5       | **10.0.1**           | Peer eslint 10                                           |
| `@eslint/eslintrc`            | 3.3.6        | **remove**           | No `FlatCompat` usage                                    |
| `@typescript-eslint/*`        | 8.65         | **8.74.0**           | Supports eslint 10, TS < 6.1                             |
| `@next/eslint-plugin-next`    | 16.4.6       | **16.5.0**           | Match Next                                               |
| `eslint-config-prettier`      | 10.1.8       | **10.1.9**           |                                                          |
| `eslint-plugin-import`        | 2.31         | **remove**           | Not used by any config                                   |
| `globals`                     | 16.5.0       | **17.15.0**          |                                                          |
| `husky`                       | 7.0.4        | **9.1.7**            | Update `.husky/pre-commit` format                        |
| `lint-staged`                 | 16.4.0       | **17.6.3**           | Requires Node >= 22.22.1                                 |
| `concurrently`                | 5.3.0        | **10.1.0**           |                                                          |
| `cross-env`                   | 7.0.3        | **10.1.0**           |                                                          |
| `prettier`                    | 3.9.6        | **3.10.2**           |                                                          |
| `prettier-plugin-tailwindcss` | 0.5.14       | **keep 0.5.14**      | Tailwind 3 compatible; 0.8.x is in `PLAN_TAILWIND_V4.md` |
| `pretty-quick`                | 4.2.2        | current              |                                                          |
| `pm2`                         | 6.0.14       | **7.1.3**            |                                                          |
| `rimraf`                      | 3.0.2        | **6.1.4**            | CLI-compatible                                           |
| `http-proxy-middleware`       | 3.0.7        | **4.2.2**            | Check `infrastructure/dev/devProxy.js`                   |
| `express`                     | 5.2.1        | **5.3.0**            | Dev proxy                                                |
| `axios`                       | 1.18.1       | **1.22.0**           |                                                          |
| `brace-expansion`             | 2.1.4 direct | **remove direct**    | Keep a safe resolution                                   |
| `cross-spawn`                 | 7.0.6 direct | **remove direct**    | Keep resolution `^7.1.2`                                 |
| `form-data`                   | 4.0.4 direct | **remove direct**    | Keep resolution                                          |
| `@babel/*`                    | 7.29.x       | **remove**           | Unused in HelpMe                                         |
| `http-proxy-cli`              | 2.1.0        | **remove if unused** | Verify proxy script                                      |
| `reflect-metadata`            | 0.2.2        | keep                 | Also in server/common                                    |

### Server

| Package                                                                               | Current        | Target                   | Notes                                                                  |
| ------------------------------------------------------------------------------------- | -------------- | ------------------------ | ---------------------------------------------------------------------- |
| `@nestjs/common/core/platform-express`                                                | 10 / 11        | **12.6.3**               | ESM-only, Node 24                                                      |
| `@nestjs/config`                                                                      | 4.0.4          | **12.1.1**               |                                                                        |
| `@nestjs/jwt`                                                                         | 10.2.0         | **12.0.5**               |                                                                        |
| `@nestjs/passport`                                                                    | 7.1.6          | **12.0.2**               | Fixes current Nest 10 mismatch                                         |
| `@nestjs/schedule`                                                                    | 0.4.3          | **12.0.4**               | Large jump; decorators stable                                          |
| `@nestjs/typeorm`                                                                     | 10.0.2         | **12.0.3**               | Supports TypeORM 1                                                     |
| `@nestjs/bullmq`                                                                      | 10.2.3         | **12.0.2**               |                                                                        |
| `@nestjs/cache-manager`                                                               | 3.1.3          | **12.0.5**               | Peer `keyv >= 5`                                                       |
| `@nestjs/throttler`                                                                   | 6.5.0          | **6.8.0**                |                                                                        |
| `@nestjs/cli`                                                                         | 10.4.9         | **12.0.15**              | Webpack flags deprecated                                               |
| `@nestjs/schematics`                                                                  | 7.3.1          | **12.0.17**              | Peer TS 6, prettier 3                                                  |
| `@nestjs/testing`                                                                     | 10.4.22        | **12.6.3**               |                                                                        |
| `@liaoliaots/nestjs-redis`                                                            | 8.2.2          | **remove; local module** | Not Nest 12 compatible                                                 |
| `@nest-modules/mailer`                                                                | 1.3.22         | **remove**               | Deprecated + unused                                                    |
| `passport-saml`                                                                       | 3.2.4          | **remove**               | Deprecated + unused                                                    |
| `connect-redis`                                                                       | 5.2.0          | **remove**               | Unused                                                                 |
| `redis`                                                                               | 3.1.2          | **remove**               | Unused                                                                 |
| `redlock`                                                                             | 4.2.0          | **remove**               | Unused                                                                 |
| `res`                                                                                 | 0.4.0          | **remove**               | Unused, unmaintained                                                   |
| `co`                                                                                  | 4.6.0          | **remove**               | Unused                                                                 |
| `openai`                                                                              | 4.104.0        | **remove**               | Unused; chatbot calls OpenAI directly                                  |
| `jsdom`                                                                               | 26.1.0         | **remove**               | Unused                                                                 |
| `yargs`                                                                               | 17.7.3         | **remove**               | Unused                                                                 |
| `minimist`                                                                            | 1.2.8          | **remove**               | Unused                                                                 |
| `readline-sync`                                                                       | 1.4.10         | **remove**               | Unused                                                                 |
| `source-map-support`                                                                  | 0.5.21         | **remove**               | Unused                                                                 |
| `pg-query-stream`                                                                     | 4.16.0         | **remove**               | Unused (only a comment)                                                |
| `cors`                                                                                | 2.8.5          | **remove**               | Nest/Express provides CORS                                             |
| `pug`                                                                                 | 3.0.3          | **remove direct**        | Unused; keep resolution only if transitive                             |
| `inline-css`                                                                          | 4.0.3          | **remove direct**        | Unused; keep resolution only if transitive                             |
| `xml2js` / `xml-crypto` / `nth-check` / `degenerator` / `pac-resolver` / `formidable` | old            | **remove direct**        | Security pins; keep minimal resolutions for remaining transitive users |
| `typeorm`                                                                             | 0.3.31         | **1.1.4**                | Codemod + manual fixes; use newest 1.1.x                               |
| `cache-manager`                                                                       | 6.4.3          | **7.2.9**                | ESM; `get/set/del/wrap` still exist                                    |
| `bullmq`                                                                              | 6.0.3          | **6.7.11**               |                                                                        |
| `bcrypt`                                                                              | 5.1.1          | **6.0.0**                |                                                                        |
| `uuid`                                                                                | 9.0.1          | **remove or 14.0.3**     | Prefer `crypto.randomUUID()`                                           |
| `nodemailer`                                                                          | 6.10.1         | **10.6.3**               | ESM entry; ships types                                                 |
| `google-auth-library`                                                                 | 9.15.1         | **11.3.4**               | Node >= 22                                                             |
| `superagent`                                                                          | 8.1.2          | **10.4.2**               |                                                                        |
| `multer`                                                                              | 2.0.2          | **2.5.0**                | Security fixes                                                         |
| `html-to-text`                                                                        | 9.0.5          | **10.0.1**               | ESM; verify types                                                      |
| `cheerio`                                                                             | 1.1.2          | **1.2.0**                |                                                                        |
| `mammoth`                                                                             | 1.12.0         | **1.13.0**               |                                                                        |
| `web-push`                                                                            | 3.4.4          | **4.0.0**                |                                                                        |
| `check-disk-space`                                                                    | 2.1.0          | **4.0.0**                | ESM                                                                    |
| `chromiumly`                                                                          | 4.5.0          | **7.0.0**                | Verify API                                                             |
| `dotenv`                                                                              | 16.6.1         | **18.0.10**              |                                                                        |
| `ioredis`                                                                             | 5.11.1         | **6.1.1**                |                                                                        |
| `morgan`                                                                              | 1.11.0         | **1.12.1**               |                                                                        |
| `cron`                                                                                | 3.5.0          | **4.4.2**                |                                                                        |
| `express`                                                                             | 5.2.1          | **5.3.0**                |                                                                        |
| `express-session`                                                                     | 1.18.2         | **1.19.0**               |                                                                        |
| `lodash`                                                                              | 4.17.21        | **4.18.1**               | Audit fix                                                              |
| `moment`                                                                              | 2.30.1         | **2.31.0**               | Legacy but maintained                                                  |
| `moment-timezone`                                                                     | 0.5.48         | **0.6.6**                |                                                                        |
| `sharp`                                                                               | 0.33.5         | **0.35.6**               | Audit fix                                                              |
| `zod`                                                                                 | 4.4.3          | **4.6.7**                | Audit fix                                                              |
| `sentry` packages                                                                     | 9.x / 3.x      | **11.23.0**              | Profiling options changed                                              |
| `@sentry/cli`                                                                         | 2.58.6         | **3.8.2**                |                                                                        |
| `@types/cache-manager`                                                                | 5.0.0          | **remove**               | Deprecated stub                                                        |
| `@types/connect-redis`                                                                | 0.0.23         | **remove**               | Package removed                                                        |
| `@types/redlock`                                                                      | 4.0.1          | **remove**               | Package removed                                                        |
| `@types/jsdom`                                                                        | 21.1.7         | **remove**               | Package removed                                                        |
| `@types/readline-sync`                                                                | 1.4.3          | **remove**               | Package removed                                                        |
| `@types/nodemailer`                                                                   | 6.4.24         | **remove**               | Nodemailer 10 ships types                                              |
| `@types/supertest`                                                                    | 2.0.16         | **7.2.1**                |                                                                        |
| `@types/jest`                                                                         | 29.5.14        | **30.0.0**               |                                                                        |
| `@types/bcrypt`                                                                       | 5.0.2          | **6.0.0**                |                                                                        |
| `@types/express`                                                                      | 5.0.0          | **5.0.6**                |                                                                        |
| `@types/multer`                                                                       | 1.4.13         | **2.3.0**                |                                                                        |
| `@types/node`                                                                         | 22.20.1        | **24.19.4**              | Match Node 24                                                          |
| `supertest`                                                                           | 4.0.2          | **7.3.2**                |                                                                        |
| `jest`                                                                                | 30.4.2         | **30.5.2**               |                                                                        |
| `ts-jest`                                                                             | 29.4.12        | **29.4.15**              |                                                                        |
| `ts-node`                                                                             | 8.10.2         | **10.9.2**               |                                                                        |
| `ts-loader`                                                                           | 9.5.2          | **9.6.2**                |                                                                        |
| `webpack-node-externals`                                                              | 2.5.2          | **3.0.0**                |                                                                        |
| `razzle-start-server-webpack-plugin`                                                  | 4.0.0-canary.7 | **4.2.18**               |                                                                        |
| `json5`                                                                               | 2.2.3          | **remove if unused**     | Verify                                                                 |
| `tsx`                                                                                 | 4.23.1         | **4.23.15**              | Only keep if used                                                      |

### Common

| Package                                 | Current | Target                              |
| --------------------------------------- | ------- | ----------------------------------- |
| `class-validator`                       | 0.14.4  | **0.15.1**                          |
| `zod`                                   | 4.4.3   | **4.6.7**                           |
| `typescript`                            | 5.9.3   | **6.0.3** (move to devDependencies) |
| `class-transformer`, `reflect-metadata` | current | keep                                |

### Frontend

See the frontend plan for the full table. Headline versions:
`next@16.5.0`, `@sentry/nextjs@11.23.0`, `antd@6.7.2`,
`@ant-design/icons@6.3.4`, `@ant-design/cssinjs@2.2.0`,
`@fullcalendar/react@7.1.5`, `typescript@6.0.3`, `eslint@10.16.0`,
`lucide-react@1.87.0`, `recharts@3.11.3`, `react-markdown@10.1.0`,
`react-syntax-highlighter@16.1.2`, `@visx/*@4.0.0`.

**Tailwind stays on `3.4.x` in this upgrade.** `tailwindcss@4.3.5`,
`@tailwindcss/postcss@4.3.5`, `tailwind-merge@3.7.3`, and
`prettier-plugin-tailwindcss@0.8.1` are targets of `PLAN_TAILWIND_V4.md`.

## Confirmed unused packages (remove)

These were checked with an import/require scan over `packages/**` plus targeted
`grep`s. Before removing, re-run the scan after any large refactor.

**Root**

- `@babel/cli`, `@babel/core`, `@babel/plugin-proposal-class-properties`,
  `@babel/plugin-proposal-decorators`, `@babel/preset-env`,
  `@babel/preset-typescript` — no Babel config in HelpMe.
- `@eslint/eslintrc` — no `FlatCompat` usage.
- `eslint-plugin-import` — not used by either ESLint config.
- `brace-expansion`, `cross-spawn`, `form-data` — direct pins only; the
  resolutions do the security work. Remove direct entries and keep a safe
  resolution.
- `http-proxy-cli` — verify against `infrastructure/dev/devProxy.js`; remove if
  unused.

**Server**

- `@nest-modules/mailer`, `passport-saml`, `connect-redis`, `redis`,
  `redlock`, `res`, `co`, `openai`, `jsdom`, `yargs`, `minimist`,
  `readline-sync`, `source-map-support`, `pg-query-stream`, `cors`, `pug`,
  `inline-css`, `xml2js`, `xml-crypto`, `nth-check`, `degenerator`,
  `pac-resolver`, `formidable`, `json5`.
- `@babel/*`, `eslint-plugin-import`, `prettier`,
  `prettier-plugin-tailwindcss`, `pretty-quick`, `tsx` — not used by the
  server; these are root/tooling concerns. Move `prettier`/`typescript` to
  `devDependencies` if you keep workspace-local copies.
- `@types/connect-redis`, `@types/redlock`, `@types/jsdom`,
  `@types/readline-sync`, `@types/cache-manager`, `@types/nodemailer`.

**Frontend**

- `@ant-design/nextjs-registry` — they use `StyleProvider` directly.
- `@ant-design/v5-patch-for-react-19` — unnecessary with antd 6.
- `@fullcalendar/common` — v5 leftover.
- `@radix-ui/react-dialog` — no usage.
- `fullcalendar` — v6 meta package; plugins are imported directly in v6 and
  from `@fullcalendar/react/*` in v7.
- `nanoid` — only transitive via `postcss`; remove the direct dependency and
  keep a safe resolution.
- `prismjs` — only used through `react-syntax-highlighter`; remove the direct
  dependency and keep a safe resolution.
- `@types/photoswipe` — deprecated stub; `photoswipe` ships types.
- `tailwindcss-animate` — only referenced by the config; no `animate-accordion`
  classes exist. Remove it in `PLAN_TAILWIND_V4.md`, not in this upgrade.

> Note: `nanoid`, `prismjs`, `katex`, `brace-expansion`, `cross-spawn`,
> `form-data`, `js-yaml`, `xml-crypto`, `nth-check`, `degenerator`,
> `pac-resolver` and similar entries currently exist as both direct
> dependencies and `resolutions`. Direct dependence is what is unnecessary;
> keep a resolution only while a transitive package still pulls the package in.

## Phantom dependencies to declare explicitly

These are imported directly but are only present transitively today. A future
upgrade can remove them from the tree without warning; add them to the owning
`package.json`.

**Server**

- `@sentry/node` and `@sentry/browser` — imported directly in
  `calendar.service.ts`, `role.guard.ts`, `lmsIntegration.service.ts`,
  `429-exception.filter.ts`, `queue-staff.service.ts`. Prefer changing these
  imports to `@sentry/nestjs` (which re-exports the Node SDK) instead of adding
  two direct dependencies. Do not use the browser SDK on the server.
- `body-parser` — imported in `bootstrap.ts`. Either add it as a direct
  dependency or switch to the Express/Nest built-in body parser.
- `jsonwebtoken` — imported in two integration tests. Add as a dev dependency
  or use `jsonwebtoken` through `@nestjs/jwt`.

**Frontend**

- `date-fns` — imported in three schedule/check-in pages.
- `@ant-design/colors` — used by `ColorPickerWithPresets.tsx`.
- `@visx/group`, `@visx/scale`, `@visx/shape` — used by
  `popularTimes/TimeGraph.tsx`; only `axis/grid/responsive/tooltip` are declared.
- `@fullcalendar/daygrid`, `interaction`, `list`, `timegrid` — in v6 these are
  transitive via `fullcalendar`; in v7 they move to `@fullcalendar/react/*`
  entrypoints and are no longer separate packages.
- `postcss-load-config` — type-only import in `postcss.config.mjs`; Next
  provides it. Add as a dev dependency if TypeScript complains.

## Phase 0 — shared prerequisites (do this first, merge separately)

No feature work should start until this phase is green.

1. **Node 24**
   - Update `.nvmrc` to `v24.15.0` (or the latest 24.x LTS).
   - Update all GitHub workflows (`node-version: 24`), especially the test
     workflow currently on Node 20.
   - Update `Dockerfile` from `node:20-alpine` to `node:24-alpine` (or a
     specific 24.15+ tag).
   - Update documentation that says Node 20 (`docs/DEVELOPING.md`).
   - Locally run `nvm install 24 && nvm use 24` before installing.
2. **TypeScript 6.0.3**
   - Update all four `typescript` declarations (root, frontend, common,
     server). Prefer `6.0.3` exactly or `~6.0.3` so a future 7.x is not picked
     up accidentally.
   - Update `@types/node` to `24.19.4` in the frontend and server.
   - Optionally update server/common `target` to `ES2023` and `lib` to
     `["ES2023","DOM"]` to match Node 24. Do not change `strictNullChecks`
     in this task.
3. **ESLint 10 + flat config**
   - `eslint@10.16.0`, `@eslint/js@10.0.1`, `@typescript-eslint/*@8.74.0`,
     `globals@17.15.0`.
   - The configs already use `defineConfig`, `globalIgnores`, and
     `context.sourceCode`; no FlatCompat migration is needed.
   - Remove `@eslint/eslintrc` and `eslint-plugin-import` if unused.
   - Run `yarn lint:config:test` and `yarn lint:full`. Fix new
     `eslint:recommended` findings (`no-unassigned-vars`,
     `no-useless-assignment`, `preserve-caught-error`) and JSX reference
     changes.
4. **Husky 9 + lint-staged 17**
   - `prepare` script becomes `husky` (not `husky install`).
   - `.husky/pre-commit` should be just `yarn lint-staged` (remove the
     `_/husky.sh` loader; Husky 9 no longer ships it that way).
   - Verify `yarn lint-staged` manually.
5. **Prettier 3.10.2**
   - Update root, server, and frontend formatting configs.
   - Run `yarn prettier --check` / `--write` once. Expect formatting churn;
     keep it in its own commit.
6. **Dependency hygiene**
   - Remove the unused/Babel/phantom entries listed above.
   - Regenerate `yarn.lock` carefully:
     - Edit `package.json` files first.
     - Run `yarn install` and let Yarn update the lock.
     - For a specific transitive security pin, prefer `yarn upgrade
package@version` or a targeted `resolutions` entry rather than deleting
       the lock.
   - Run `yarn audit --level high` and record the before/after counts. The
     current baseline is roughly: HelpMe 195 high + 13 critical; chatbot
     386 high + 13 critical (audit is noisy and includes dev/transitive
     packages). Target: no high/critical findings that are reachable from
     production code, and document any remaining dev-only findings.
7. **Verification gate**
   - `yarn tsc`
   - `yarn lint:config:test`
   - `yarn lint:full`
   - `yarn test` (server unit + integration)
   - `yarn build`
   - Commit this phase separately (for example,
     `tooling: Node 24 + TypeScript 6 + ESLint 10; remove unused deps`).

## Workstream split

After Phase 0:

- **Backend agent**: follow `PLAN_PACKAGE_UPGRADES_BACKEND.md`.
  Files: `packages/server/**`, `packages/common/**`, root scripts used by the
  server, `ormconfig.ts`, `typeORMCLI.config.ts`, `webpack*.js`,
  `jest.config.js`, server test setup.
- **Frontend agent**: follow `PLAN_PACKAGE_UPGRADES_FRONTEND.md`.
  Files: `packages/frontend/**`, `next.config.mjs`, Sentry files, frontend
  `package.json`. Tailwind files stay on 3.4 in this workstream.
- **Tailwind agent**: follow `PLAN_TAILWIND_V4.md` **after** the frontend
  workstream is merged. Files: `packages/frontend/tailwind.config.ts`,
  `packages/frontend/postcss.config.mjs`, `packages/frontend/app/globals.css`,
  root `prettier-plugin-tailwindcss`, and any renamed utility classes.

The **backend and frontend** agents can run in parallel because they touch
disjoint files. The Tailwind agent runs after the frontend agent is merged.
Exceptions:

- Both may need to adjust root `resolutions` / `yarn.lock`. Coordinate lockfile
  edits: land one workstream's lockfile change first, then rebase the other.
- `packages/common` is consumed by both. Keep common changes limited to
  dependency versions and TypeScript tags; if a shared type change is needed,
  coordinate before merging.
- The root `build` script runs server then frontend. Verify the full build
  after both merge.

Suggested commit sequence (from the user's examples):

1. `tooling: Node 24 + TypeScript 6 + ESLint 10; removed ~N unused deps`
2. `backend nestjs: bumped v10 -> v12 and TypeORM v0.3 -> v1; replaced abandoned redis package`
3. `frontend: bumped Next/Sentry/antd/FullCalendar; fixed Next Sentry sourcemaps`
4. `chatbot: upgraded Nest/LangChain/TypeORM; removed deprecated community package`
5. `frontend tailwind: migrated to v4` (separate task, after #3)
6. Smaller follow-ups for audit resolutions, formatting, and docs.

## Manual steps and secrets

- **Sentry auth token**: `SENTRY_AUTH_TOKEN` must be present in the environment
  that runs `next build` (CI or production build machine). Without it, Sentry
  silently skips source-map upload even though the build succeeds. This is the
  most likely root cause of the minified-code issue. Do not commit the token.
- **Database**: TypeORM 1 may change `synchronize` behaviour. Reset the dev
  database before testing, and run migrations with `TYPEORM_CLI=true`.
  `yarn dev:db:reset` / `/dev` seed page are the existing workflows.
- **Redis**: the local Redis module needs a running Redis for integration
  tests. The existing CI service on port 6379 is enough.
- **Node 24**: after switching, reinstall native modules (`bcrypt`, `sharp`)
  with `yarn install`; do not copy `node_modules` from Node 22.
- **Build environment**: the frontend `build` script uses
  `NODE_OPTIONS=--max-old-space-size=2048`; verify it still fits after the
  Next 16.5 / Sentry 11 changes.

## Verification matrix

Run these after each workstream and again after both merge:

| Command                                       | What it covers                            |
| --------------------------------------------- | ----------------------------------------- |
| `yarn tsc`                                    | All workspaces, TypeScript 6              |
| `yarn lint:config:test`                       | Custom ESLint rules and config plumbing   |
| `yarn lint:full`                              | ESLint 10, type-aware rules, deprecations |
| `yarn workspace @koh/server test:unit`        | 36 server unit suites                     |
| `yarn workspace @koh/server test:integration` | 36 server integration suites              |
| `yarn workspace @koh/frontend tsc`            | Next typegen + frontend types             |
| `yarn workspace @koh/frontend build`          | Next 16.5 + Sentry 11 build               |
| `yarn workspace @koh/frontend lint`           | Frontend ESLint config                    |
| `yarn build`                                  | Full production build                     |
| `yarn audit --level high`                     | Security regression check                 |

Manual smoke tests are listed in the backend/frontend plans. At minimum:
login, dashboard, course page, queue, schedule/calendar, async questions,
chatbot settings, LMS integrations, admin pages, and the Sentry test error.

## Risks and decision gates

1. **Nest 12 + Jest ESM**: if Jest cannot load Nest 12 on Node 24.15 even after
   reinstalling, the fallback is either:
   - move the tests to Vitest (Nest 12's recommended ESM test runner), or
   - stay on Nest 11 for the server and upgrade the rest.
     Try Node 24.15+ first; do not switch test runners casually.
2. **TypeORM 1 behaviour changes**: the high-risk items are
   `invalidWhereValuesBehavior` (default now throws on `undefined`/`null`),
   string-based `relations`/`select`, `nullable: false` relations now using
   INNER JOIN, and `BaseEntity.getRepository()`.
   - Run `npx @typeorm/codemod v1 packages/server/src packages/server/test`
     with `--dry` first.
   - Keep the default `throw` for `invalidWhereValuesBehavior` and fix the
     failing call sites (guard, drop optional properties, or use `IsNull()`).
     Do not set `ignore`. See the backend plan §2 for the audit patterns.
3. **Nest CLI 12 webpack deprecation**: if the custom webpack/HMR build breaks,
   fall back to `nest start --watch` for development and keep the production
   webpack build until Rspack migration. Do not block the whole upgrade on
   Rspack.
4. **Tailwind 4 is deferred.** The main upgrade keeps Tailwind 3.4 and the
   Tailwind-3-compatible `tailwind-merge@2.6.0` /
   `prettier-plugin-tailwindcss@0.5.14`. Scheduling it separately removes the
   highest-effort, highest-visual-risk item from the critical path. See
   `PLAN_TAILWIND_V4.md`.
5. **FullCalendar 7**: it removes `fc-*` class names and changes event prop
   names. The project has custom CSS for FullCalendar button colors and uses
   `eventContent`. Budget visual regression time for the schedule and check-in
   pages.
6. **antd 6**: DOM changes can break custom `.ant-*` selectors in
   `globals.css`, `ImageCarousel.module.css`, and a few component files.
   Remove the React 19 patch, upgrade icons in lockstep, and visually check
   modals/drawers/forms. Also verify the new layout-neutral `<App>` element and
   the `App.useApp()` message store (see the frontend plan).
7. **Sentry 11**: source-map upload must be verified, not assumed. Check the
   build log for upload messages and open a test error in Sentry to confirm
   original function/variable names.
8. **TypeScript 7**: do not upgrade until `@typescript-eslint`, `ts-jest`, and
   `@nestjs/schematics` support it. The plan deliberately stops at 6.0.3.

## Sources researched

Primary sources used for the decisions above:

- NestJS migration guide (v11 → v12): <https://docs.nestjs.com/migration-guide>
- TypeORM 1.0 upgrade guide:
  <https://typeorm.io/docs/releases/1.0/upgrading-from-0.3>
- TypeORM 1.0 release notes:
  <https://typeorm.io/docs/releases/1.0/release-notes>
- Sentry Next.js manual setup:
  <https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/>
- Sentry Next.js source maps:
  <https://docs.sentry.io/platforms/javascript/guides/nextjs/sourcemaps/>
- Sentry Next.js build options:
  <https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/build/>
- Sentry JavaScript v10 → v11 migration:
  <https://docs.sentry.io/platforms/javascript/migration/v10-to-v11/>
- Sentry NestJS setup: <https://docs.sentry.io/platforms/javascript/guides/nestjs/>
- Ant Design v5 → v6 migration: <https://ant.design/docs/react/migration-v6>
- Tailwind CSS v3 → v4 upgrade guide:
  <https://tailwindcss.com/docs/upgrade-guide>
- FullCalendar v7 changelog:
  <https://fullcalendar.io/docs/upgrading-from-v6>
- FullCalendar v7 JS API migration:
  <https://fullcalendar.io/docs/upgrading-from-v6-js>
- FullCalendar v7 CSS migration:
  <https://fullcalendar.io/docs/upgrading-from-v6-css>
- ESLint v10 migration: <https://eslint.org/docs/latest/use/migrate-to-10.0.0>
- npm registry metadata for engines/peers/deprecation (queried directly via
  `registry.npmjs.org` for every package above).
- `yarn outdated --json`, `yarn audit --level high --json`, and `yarn why` in
  both repos.

Sources deliberately not used:

- Random fork packages with low download counts/stars for abandoned packages.
  For example, we did not replace `@liaoliaots/nestjs-redis` with an obscure
  fork; we use a local `ioredis` module instead.
- Blog posts/Stack Overflow for version compatibility. The npm registry
  metadata and official migration guides are authoritative.
- Copilot/AI-generated migration advice. The plans above are based on the
  official docs and the actual repository code.

## Review decisions and remaining questions

Resolved in the 2026-12-03 review (also listed in the decision log above):

1. **Node 24.15+** is approved for local, CI, and production hosts. Nest 12 +
   Jest effectively requires 24.9+, and the schematics/TypeORM engines require
   24.11–24.15+.
2. **TypeORM `invalidWhereValuesBehavior`** stays at TypeORM 1's default
   `throw`. Fix the failing call sites; do not set `ignore`.
3. **Module system** stays CommonJS. Nest 12 is ESM-only, but Node 24's
   `require(esm)` loads it.
4. **Tailwind 4** is a separate task in `PLAN_TAILWIND_V4.md`, after the main
   frontend upgrade.
5. **antd static `message`** is preserved through a local `App.useApp()`
   wrapper, so call sites keep the `message.error(...)` ergonomics.

Still open:

- Is `packages/app` safe to delete? It is stale build output, but the plan does
  not remove it.
