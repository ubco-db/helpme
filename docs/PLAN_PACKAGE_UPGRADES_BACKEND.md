# Package Upgrade Plan — Backend

<!-- toc (updates automatically on commit) -->
- [Package Upgrade Plan — Backend](#package-upgrade-plan--backend) (L1)
  - [What this workstream changes](#what-this-workstream-changes) (L59)
  - [Files that will definitely change](#files-that-will-definitely-change) (L73)
  - [1. NestJS 10 → 12](#1-nestjs-10--12) (L137)
    - [Package edits](#package-edits) (L139)
    - [Behaviour changes to check](#behaviour-changes-to-check) (L185)
  - [2. TypeORM 0.3 → 1.1.4 (newest 1.1.x) ✅ implemented](#2-typeorm-03--114-newest-11x--implemented) (L200)
    - [Automated migration](#automated-migration) (L202)
    - [Manual changes that are definitely needed](#manual-changes-that-are-definitely-needed) (L216)
    - [Verification](#verification) (L298)
  - [3. Replace `@liaoliaots/nestjs-redis`](#3-replace-liaoliaotsnestjs-redis) (L309)
    - [New files](#new-files) (L314)
    - [Files to update](#files-to-update) (L337)
    - [Tests to add](#tests-to-add) (L351)
    - [Do not change](#do-not-change) (L359)
  - [4. Remove abandoned/unused packages](#4-remove-abandonedunused-packages) (L365)
  - [5. Other server library upgrades](#5-other-server-library-upgrades) (L432)
    - [`nodemailer` 6 → 10](#nodemailer-6--10) (L434)
    - [`web-push` 3.4.4 → 4.0.0](#web-push-344--400) (L453)
    - [`check-disk-space` 2 → 4](#check-disk-space-2--4) (L460)
    - [`chromiumly` 4 → 7](#chromiumly-4--7) (L470)
    - [`multer` 2.0.2 → 2.5.0](#multer-202--250) (L482)
    - [`sharp` 0.33.5 → 0.35.6](#sharp-0335--0356) (L487)
    - [`uuid` 9 → remove](#uuid-9--remove) (L493)
    - [`html-to-text` 9 → 10](#html-to-text-9--10) (L507)
    - [`class-validator` 0.14.4 → 0.15.1](#class-validator-0144--0151) (L514)
    - [`zod` 4.4.3 → 4.6.7](#zod-443--467) (L519)
    - [`lodash` → 4.18.1](#lodash--4181) (L524)
    - [Sentry 9 → 11](#sentry-9--11) (L529)
    - [`@nestjs/schedule` and BullMQ](#nestjsschedule-and-bullmq) (L555)
  - [6. Phantom dependencies](#6-phantom-dependencies) (L562)
  - [7. TypeScript / config changes](#7-typescript--config-changes) (L575)
  - [8. Tests to add or update](#8-tests-to-add-or-update) (L587)
  - [9. Verification checklist](#9-verification-checklist) (L609)
    - [Documentation updates](#documentation-updates) (L611)
  - [10. Known likely failures and fixes](#10-known-likely-failures-and-fixes) (L661)
  - [11. Suggested commits](#11-suggested-commits) (L677)
<!-- toc:end -->

> Companion to [`PLAN_PACKAGE_UPGRADES.md`](./PLAN_PACKAGE_UPGRADES.md).
> Scope: `packages/server`, `packages/common`, and the root files that the
> server build/test commands use.
>
> **Prerequisite:** Phase 0 in the master plan (Node 24, TypeScript 6.0.3,
> ESLint 10, Husky 9, dependency cleanup) must be merged first.
>
> **Status (branch `adam/update-packages`): implemented.** Nest 12, TypeORM
> 1.1.4, the local Redis module, unused-package removal, the security library
> upgrades, Sentry 11, and the uuid/phantom-dependency cleanup are committed.
> `tsc`, `lint:full`, unit + integration tests, and the server webpack build are
> green. Remaining follow-ups: migrate the build to Rspack (Nest CLI 12
> deprecates webpack), audit `yarn audit --level high`, and do the manual smoke
> checklist below. `strictNullChecks` is still off and should stay a separate
> project.

## What this workstream changes

1. NestJS 10 → 12 (plus the companion Nest packages).
2. TypeORM 0.3 → 1.1.4 (newest 1.1.x), using the official codemod plus
   manual fixes.
3. Replace `@liaoliaots/nestjs-redis` with a local `ioredis` module.
4. Remove abandoned/unused backend packages.
5. Upgrade Sentry NestJS to v11 and update profiling options.
6. Upgrade the remaining server libraries (multer, nodemailer, sharp,
   `web-push`, `check-disk-space`, `chromiumly`, etc.).
7. Declare phantom dependencies (`body-parser`, `jsonwebtoken`) and stop
   importing `@sentry/browser`/`@sentry/node` directly.
8. Keep `yarn tsc`, `yarn lint:full`, `yarn test`, and `yarn build` green.

## Files that will definitely change

- `packages/server/package.json`
- `packages/common/package.json`
- `packages/server/tsconfig.json` (optional ES2023 target)
- `packages/server/src/app.module.ts`
- `packages/server/src/bootstrap.ts`
- `packages/server/src/instrument.ts`
- `packages/server/ormconfig.ts`
- `packages/server/typeORMCLI.config.ts`
- `packages/server/webpack.config.js`
- `packages/server/webpack-hmr.config.js`
- `packages/server/nest-cli.json` (only if CLI 12 requires it)
- `packages/server/jest.config.js`
- `packages/server/test/jest-integration.config.js`
- `packages/server/test/setup/*`
- New: `packages/server/src/redis/redis.module.ts`
- New: `packages/server/src/redis/redis.service.ts`
- Redis consumers:
  - `packages/server/src/queueChats/queue-chats.service.ts` + `.spec.ts`
  - `packages/server/src/redisProfile/redis-profile.service.ts` + `.spec.ts`
  - `packages/server/src/redisQueue/redis-queue.service.ts` + `.spec.ts`
  - `packages/server/src/sse/sse.service.ts`
  - `packages/server/test/util/testUtils.ts`
  - Specs that import `RedisModule`: `question.service.spec.ts`,
    `auth.service.spec.ts`, `course.service.spec.ts`
- TypeORM-heavy files (codemod + manual review):
  - `packages/server/src/**/*.entity.ts`
  - `packages/server/src/question/question.controller.ts`
  - `packages/server/src/asyncQuestion/asyncQuestion.controller.ts`
  - `packages/server/src/course/course.controller.ts`
  - `packages/server/src/organization/organization.controller.ts`
  - `packages/server/src/lmsIntegration/**`
  - `packages/server/src/chatbot/chatbot.service.ts`
  - `packages/server/src/chatbot/chatbot-infrastructure-models/*.entity.ts`
  - `packages/server/src/lti/autograder/autograder.store.ts`
  - `packages/server/src/lti/lti.controller.ts`
  - `packages/server/src/queue/queue.service.ts`
  - `packages/server/src/questionType/questionType.controller.ts` /
    `.service.ts`
  - `packages/server/src/organization/organization.subscriber.ts`
  - `packages/server/src/queue/queue.service.ts` (string `select`)
- Sentry imports:
  - `packages/server/src/calendar/calendar.service.ts`
  - `packages/server/src/guards/role.guard.ts`
  - `packages/server/src/lmsIntegration/lmsIntegration.service.ts`
  - `packages/server/src/exception_filters/429-exception.filter.ts`
  - `packages/server/src/queue/queue-staff/queue-staff.service.ts`
- `packages/server/src/mail/mailer.service.ts`
- `packages/server/src/auth/auth.service.ts` (uuid)
- `packages/server/src/factory/factory.service.ts` (typeorm-factory + uuid)
- `packages/server/src/lmsIntegration/lmsIntegration.adapter.ts` (uuid)
- `packages/server/src/notification/notification.service.ts` (web-push)
- `packages/server/src/chatbot/chatbot.controller.ts`,
  `organization/organization.controller.ts`, `profile/profile.service.ts`
  (check-disk-space)
- `packages/server/src/chatbot/chatbot-document-upload.consumer.ts`
  (chromiumly)
- `packages/server/src/assignment-feedback/lib/file-extractor.ts`
  (mammoth/pdf-parse/word-extractor)
- `packages/server/src/mail/weekly-summary.builder.ts` (cheerio)
- `packages/server/src/lmsIntegration/lmsIntegration.adapter.ts`
  (cheerio/html-to-text)

## 1. NestJS 10 → 12

### Package edits

Upgrade all `@nestjs/*` packages together. Do not mix Nest 10 and 12.

```
@nestjs/common            ^12.6.3
@nestjs/core              ^12.6.3
@nestjs/platform-express  ^12.6.3
@nestjs/config            ^12.1.1
@nestjs/jwt               ^12.0.5
@nestjs/passport          ^12.0.2
@nestjs/schedule          ^12.0.4
@nestjs/typeorm           ^12.0.3
@nestjs/bullmq            ^12.0.2
@nestjs/cache-manager     ^12.0.5
@nestjs/throttler         ^6.8.0
@nestjs/testing           ^12.6.3   (dev)
@nestjs/cli               ^12.0.15  (dev)
@nestjs/schematics        ^12.0.17  (dev)
```

Notes:

- Nest 12 packages are ESM-only. Keep the app CommonJS; Node 24's
  `require(esm)` handles it. Do not run `nest upgrade` blindly in this
  workspace; it is designed for a single-package project and may not understand
  yarn workspaces. Edit the manifests and run `yarn install`.
- `@nestjs/passport` was on v7 while Nest was on v10; this upgrade finally
  aligns it.
- `@nestjs/schedule` jumps from 0.4 to 12. The decorators used here
  (`@Cron`, `@Interval`, `@Timeout`) are stable, but run the scheduler tests
  and verify the `ScheduleModule.forRoot()` import.
- `@nestjs/config` v12 can validate via any Standard Schema (e.g. Zod), but
  this codebase does not currently pass `validationSchema`. No change is
  required. If you add validation later, use Zod (already a dependency).
- `@nestjs/cache-manager@12` peers `keyv >= 5` and `cache-manager >= 6`.
  `cache-manager@7` is ESM and still exposes `get`, `set`, `del`, and `wrap`.
  The existing `CacheModule.register()`, `CACHE_MANAGER`, and TTL-in-ms usage
  should work. If yarn warns about `keyv`, add `keyv@^6` explicitly.
- `@nestjs/cli@12` deprecates `--webpack`/`--webpackPath`. Keep the current
  scripts for now; if the CLI refuses the custom webpack config, use
  `nest start --watch` for dev and keep the production webpack build. Migrating
  to Rspack is a follow-up.
- `@nestjs/schematics@12` requires `prettier ^3` and `typescript ^6.0.0`.
  Those are already in Phase 0.

### Behaviour changes to check

- Lifecycle hooks are now called by hierarchy level. Review
  `onModuleInit`/`onApplicationBootstrap`/shutdown hooks, especially
  `VectorStoreService` in the chatbot repo, Redis clients, and BullMQ workers.
- `@Optional()` is no longer inherited by a redeclared constructor. Search for
  subclass constructors that rely on optional parent parameters.
- `ValidationPipe` remains supported. If you want to adopt the new
  `StandardSchemaValidationPipe`, keep it out of this upgrade; the DTOs are
  class-validator based.
- Structured logging is on by default; `ConsoleLogger` objects passed after a
  message are now attached as structured params. The custom logger in
  `bootstrap.ts` overrides `getTimestamp()` only, so it should be fine, but
  verify log output.

## 2. TypeORM 0.3 → 1.1.4 (newest 1.1.x) ✅ implemented

### Automated migration

Run the official codemod first, with a dry run:

```bash
npx @typeorm/codemod v1 packages/server/src --dry
npx @typeorm/codemod v1 packages/server/src
npx @typeorm/codemod v1 packages/server/test --dry
npx @typeorm/codemod v1 packages/server/test
```

The codemod handles most import renames, find-option syntax, and many removed
APIs. Review every change; it can leave TODO comments for manual work.

### Manual changes that are definitely needed

1. **String-based `relations` → object syntax (49 occurrences).**
   Example: `relations: ['queue', 'creator']` → `relations: { queue: true,
creator: true }`. This is a hard removal in TypeORM 1, not a deprecation.
2. **String-based `select` → object syntax (2 occurrences).**
   `select: ['userId']` → `select: { userId: true }`.
   Files: `organization/organization.subscriber.ts`,
   `queue/queue.service.ts`.
3. **`manager.connection` → `manager.dataSource` (3 occurrences).**
   Files: `chatbot/chatbot-infrastructure-models/course-chatbot-settings.entity.ts`,
   `lti/autograder/autograder.store.ts`.
   The deprecated getter may still work, but the type-aware
   `@typescript-eslint/no-deprecated` rule will flag it.
4. **`invalidWhereValuesBehavior` now throws on `null`/`undefined` — keep it.**
   TypeORM 1's default is `throw`, and the review decided to keep that default
   (**do not set it to `ignore`**). This is the biggest runtime risk because
   there are hundreds of `where: { ... }` objects and some values can be
   `undefined` at runtime.
   - Run the codemod and the full integration suite first to get the list of
     failing queries. Expect `TypeORMError` messages naming the invalid where
     property.
   - Fix each call site with one of these patterns:
     - Drop the property when the value is `undefined`/`null` and the filter is
       optional:
       ```ts
       where: {
         queueId,
         ...(status ? { status } : {}),
       }
       ```
     - Guard before the query when the value is required:
       ```ts
       if (queueId == null) throw new BadRequestException(...)
       ```
     - Use `IsNull()` when the query genuinely means "match null":
       ```ts
       where: {
         resolvedAt: IsNull()
       }
       ```
     - Use `In([...])` / `Raw(...)` for deliberate set/raw predicates.
   - Do not silently coerce `undefined` to `null`; that changes the meaning of
     the query.
   - Do not add `invalidWhereValuesBehavior` to `ormconfig.ts` just to silence
     errors. The default is the desired behavior. If you add an explicit
     `{ null: 'throw', undefined: 'throw' }` to document intent, add a comment
     and a test.
   - Prioritize the high-traffic services: question, queue, asyncQuestion,
     calendar, organization, LMS, chatbot.
   - The option only guards find options and `queryBuilder.setFindOptions()`.
     `.where()` / `.andWhere()` / `.orWhere()` are **not** guarded; audit those
     predicates separately for accidental `undefined` interpolation.
5. **`nullable: false` relations now use INNER JOIN.**
   Audit `@ManyToOne`/`@OneToOne` decorators with `nullable: false` and make
   sure the database has no orphaned rows. If a relation is actually optional,
   change it to `nullable: true`. The guide warns that rows violating the
   constraint are now excluded.
6. **`BaseEntity.getRepository()`** is used heavily (for example
   `QuestionModel.getRepository()`, `AutograderRunModel.getRepository()`).
   TypeORM 1 removed the _global_ `getRepository`, but the static `BaseEntity`
   method may still work. Test it. If it fails:
   - Prefer injecting `DataSource`/`EntityManager` and using
     `dataSource.getRepository(Model)`.
   - As a stopgap, call `BaseEntity.useDataSource(dataSource)` during app
     bootstrap if that API still exists. Do not rely on a global default.
7. **`typeorm-factory`** is a GitHub fork (`github:AdamFipke/typeorm-factory`,
   v0.0.16). Its implementation only uses `dataSource.getRepository`,
   `repository.merge`, and `repository.save`, which still exist. Its peer range
   says `typeorm ^0.3.20`; yarn will warn. Test the factory-heavy integration
   suite. If needed, update the fork's `peerDependencies` to
   `"typeorm": "^0.3.20 || ^1.0.0"` (or vendor the tiny library).
8. **`select: false` columns** are now correctly excluded from read queries.
   If any code relied on the old behaviour, use `addSelect`/`select` explicitly.
9. **Eager relations** now respect `relationLoadStrategy: 'query'`; explicitly
   listing an eager relation no longer joins it twice. Verify the chat/queue
   hot paths.
10. **Enum migrations**: TypeORM 1 uses `ALTER TYPE ... ADD VALUE` when
    possible. This should fix the old dev `synchronize` quirk, but existing
    migrations are still valid. Regenerate only if `migration:generate` reports
    a real diff.

### Verification

- `yarn workspace @koh/server tsc`
- `yarn workspace @koh/server test:unit`
- `yarn workspace @koh/server test:integration`
- `yarn workspace @koh/server migration:run` against a fresh dev DB
- `yarn workspace @koh/server build`
- Manual: login, queue join/leave, question create/edit/delete, calendar
  create/update, async question create/answer, chatbot settings, LMS
  integration, admin pages.

## 3. Replace `@liaoliaots/nestjs-redis`

`@liaoliaots/nestjs-redis@10` peers only with Nest 10 and has not been updated
for Nest 11/12. Do not pick a random fork. Implement a small local module.

### New files

`packages/server/src/redis/redis.service.ts`

- Wraps `ioredis`.
- Holds a `Map<string, Redis>` keyed by namespace (`db`, `pub`, `sub`).
- `getClient(namespace = 'db'): Redis` creates the client lazily or during
  module init.
- `onApplicationShutdown()` quits all clients (`await client.quit()`), so Jest
  workers can exit and app restarts do not leak connections.
- Accepts `host`, `port`, `db`, and other `RedisOptions` from
  `commonOptions`.
- Optional `readyLog`/`errorLog` flags to mirror the old module's logging.

`packages/server/src/redis/redis.module.ts`

- `@Global()` dynamic module.
- `RedisModule.forRoot({ config: [{ namespace: 'db' }, ...],
commonOptions: { host, port }, readyLog, errorLog })`.
- Provides `RedisService`; exports it.
- Keep the same `getClient(namespace)` API so service code changes are
  minimal.

### Files to update

- `src/app.module.ts`: import `RedisModule` from `./redis/redis.module`
  instead of `@liaoliaots/nestjs-redis`.
- `src/queueChats/queue-chats.service.ts` and spec.
- `src/redisProfile/redis-profile.service.ts` and spec.
- `src/redisQueue/redis-queue.service.ts` and spec.
- `src/sse/sse.service.ts`.
- `test/util/testUtils.ts`.
- Specs that import `RedisModule`: `question.service.spec.ts`,
  `auth.service.spec.ts`, `course.service.spec.ts`.
- `queue-chats.service.spec.ts` has `jest.mock('@liaoliaots/nestjs-redis')`;
  remove or replace it with a mock of the local module/service.

### Tests to add

- One unit test that `forRoot` creates one client per namespace and that
  `getClient` returns the same instance for the same namespace.
- One test that shutdown quits every client (mock `quit`).
- Existing integration tests already exercise pub/sub and Redis-backed
  profiles; keep them.

### Do not change

- The custom ESLint rule `helpme/no-redis-flushall` stays. Tests must still use
  `flushdb()`.
- Keep `ioredis@6.1.1` as the client. Do not add `redis@6` back.

## 4. Remove abandoned/unused packages

Remove from `packages/server/package.json`:

```
@nest-modules/mailer
passport-saml
connect-redis
redis
redlock
res
co
openai
jsdom
yargs
minimist
readline-sync
source-map-support
pg-query-stream
cors
pug
inline-css
xml2js
xml-crypto
nth-check
degenerator
pac-resolver
formidable
json5
@babel/*
eslint-plugin-import
prettier
prettier-plugin-tailwindcss
pretty-quick
tsx
@types/connect-redis
@types/redlock
@types/jsdom
@types/readline-sync
@types/cache-manager
@types/nodemailer
```

Rationale and evidence:

- `@nest-modules/mailer` is deprecated and not imported. Mail is sent via
  `nodemailer` in `mail/mailer.service.ts`.
- `passport-saml` is deprecated in favor of `@node-saml/passport-saml` and is
  not imported. LTI uses `@bhunt02/lti-typescript`.
- `connect-redis`, `redis`, `redlock`, `res`, `co`, `openai`, `jsdom`,
  `yargs`, `minimist`, `readline-sync`, `source-map-support`,
  `pg-query-stream`, `cors`: no imports/uses. `pg-query-stream` only appears in
  a comment.
- `pug`, `inline-css`, `xml2js`, `xml-crypto`, `nth-check`, `degenerator`,
  `pac-resolver`, `formidable`: security pins; the `resolutions` block already
  pins the safe versions for remaining transitive users. Remove the direct
  duplicates, then run `yarn why <pkg>` to decide whether a resolution is still
  needed.
- `@babel/*`/`eslint-plugin-import`/`prettier`/`prettier-plugin-tailwindcss`/
  `pretty-quick`/`tsx`: server build/test uses `ts-loader`, `ts-jest`, and the
  root tooling. Remove duplicates. Keep `typescript` in devDependencies.
- `@types/cache-manager` is a deprecated stub; `cache-manager` ships types.
- `@types/nodemailer` is unnecessary for nodemailer 10, which ships types.

After removal, run `yarn install` and `yarn why` for any package that still
appears in the lockfile. Keep only the resolutions that are still used.

## 5. Other server library upgrades

### `nodemailer` 6 → 10

`mail/mailer.service.ts` currently imports:

```ts
import * as nodemailer from 'nodemailer'
import SMTPTransport from 'nodemailer/lib/smtp-transport'
```

Nodemailer 10 is dual ESM/CJS and still exports `./lib/smtp-transport`.
However, prefer the public types:

```ts
import type { SendMailOptions, Transporter, TransportOptions } from 'nodemailer'
```

and use `TransportOptions`/`Transporter` instead of the internal class type.
`createTransport()` and `sendMail()` remain. Remove `@types/nodemailer`.

### `web-push` 3.4.4 → 4.0.0

`notification/notification.service.ts` uses `webPush.setVapidDetails` and
`sendNotification`. These are stable. `@types/web-push@3.6.4` may still work; if
it does not, add a local declaration or use the types shipped by the package
(check `web-push@4` first).

### `check-disk-space` 2 → 4

v4 is ESM. The current `import * as checkDiskSpace from 'check-disk-space'`
may become a default import. Check the package's export shape and update:

- `src/chatbot/chatbot.controller.ts`
- `src/organization/organization.controller.ts`
- `src/profile/profile.service.ts`
- `src/profile/profile.service.spec.ts` (mock shape)

### `chromiumly` 4 → 7

Used in `src/bootstrap.ts` (`Chromiumly.configure`) and
`src/chatbot/chatbot-document-upload.consumer.ts`
(`LibreOffice`, `MarkdownConverter`). Verify the v7 README:

- `Chromiumly.configure({ endpoint })` is still the configuration entry point.
- `LibreOffice` / `MarkdownConverter` constructors and `convert` signatures may
  have changed.
  Fix the calls and add a smoke test that exercises the document upload consumer
  with a small DOCX/PDF if feasible.

### `multer` 2.0.2 → 2.5.0

API stable. This is a security update. `@types/multer` 2.3.0. Verify the file
upload endpoints: assignment feedback, chatbot, organization, profile.

### `sharp` 0.33.5 → 0.35.6

Native module; reinstall after switching Node. Verify image processing in
profile/chatbot uploads. `sharp` 0.35 requires Node 18+ and ships prebuilds for
Node 24.

### `uuid` 9 → remove

Prefer Node's built-in crypto:

- `src/auth/auth.service.ts`: `v4()` → `crypto.randomUUID()`.
- `src/factory/factory.service.ts`: `v4()` → `crypto.randomUUID()`.
- `src/lmsIntegration/lmsIntegration.service.ts`: `v4()` →
  `crypto.randomUUID()`.
- `src/lmsIntegration/lmsIntegration.adapter.ts`: `validate as isUuid` →
  a small UUID regex or `isUUID` from `class-validator` (already a common
  dependency). Keep the same accepted UUID versions.

This removes an ESM-only dependency and one more package to keep current.

### `html-to-text` 9 → 10

ESM, Node >= 20.19. The server imports `{ convert }`. It compiles to
`require()` and Node 24 loads the ESM build. Check whether v10 ships types; if
not, keep `@types/html-to-text@9` only if it is accurate, otherwise add a local
declaration.

### `class-validator` 0.14.4 → 0.15.1

Used in `packages/common`. Verify DTO validation still works; the decorators
are stable. Run the DTO/validation tests and `yarn tsc`.

### `zod` 4.4.3 → 4.6.7

Security fix (oversized constrained collections). Check for deprecated APIs
with the type-aware `@typescript-eslint/no-deprecated` rule.

### `lodash` → 4.18.1

Audit fix. It is a transitive/direct dependency in the server; upgrade the
lockfile or add `lodash@^4.18.1`.

### Sentry 9 → 11

- `src/instrument.ts`:
  - Keep `nodeProfilingIntegration()`.
  - Replace `profilesSampleRate: 1.0` with
    `profileSessionSampleRate: 1.0` and `profileLifecycle: 'trace'`.
  - `tracesSampleRate` stays.
- `src/app.module.ts`: `SentryModule.forRoot()` from
  `@sentry/nestjs/setup` stays.
- `webpack.config.js`: `@sentry/webpack-plugin@11` re-exports from
  `@sentry/bundler-plugins/webpack`. The named export is
  `sentryWebpackPlugin`. Update:
  ```js
  const { sentryWebpackPlugin } = require('@sentry/webpack-plugin')
  ```
  if the old `SentryWebpackPlugin.sentryWebpackPlugin` access breaks.
- Keep the `SENTRY_AUTH_TOKEN` guard. The server source-map script
  (`sentry-cli sourcemaps inject/upload`) stays; `@sentry/cli@3` has the same
  CLI commands.
- Replace direct `@sentry/browser`/`@sentry/node` imports with
  `@sentry/nestjs` (it re-exports the Node SDK). Using the browser SDK on the
  server is incorrect.
- Sentry v11 changes default data collection (`sendDefaultPii` →
  `dataCollection`). If the server should keep the old privacy defaults, set
  `dataCollection` explicitly. Review before shipping.

### `@nestjs/schedule` and BullMQ

`ScheduleModule.forRoot()` and `BullModule.forRoot()` remain. BullMQ 6 is
supported by `@nestjs/bullmq@12` (peer allows 3–6). Verify cron jobs, queue
processors, and worker shutdown. The test setup manually opts into BullMQ
registration; keep that behaviour.

## 6. Phantom dependencies

- `src/bootstrap.ts` imports `body-parser`. Add `body-parser` as a direct
  dependency, or switch to Nest/Express built-ins:
  `app.useBodyParser('json', { limit: '50mb' })` and
  `app.useBodyParser('urlencoded', { limit: '50mb', extended: true })`.
  Prefer the Nest built-in to avoid the phantom dependency.
- `test/auth-cookie-selection.integration.ts` and
  `test/lti.part1.integration.ts` import `jsonwebtoken`. Add it as a dev
  dependency, or decode/verify JWTs through `@nestjs/jwt`.
- `@sentry/browser`/`@sentry/node` are transitive from `@sentry/nestjs`.
  Change the imports rather than declaring both.

## 7. TypeScript / config changes

- `packages/server/tsconfig.json`:
  - Optional: `target: "ES2023"`, `lib: ["ES2023", "DOM"]`.
  - Keep `strictNullChecks: false` for now; changing it is a separate project.
  - `module: "CommonJS"` stays. Nest 12 works from CommonJS on Node 24.
- `packages/common/tsconfig.json` extends the root config; update only if the
  root target changes.
- `packages/server/nest-cli.json`: no change expected. If CLI 12 complains
  about the webpack config, keep the existing `collection`/`sourceRoot` and use
  the CLI's `--webpackPath` until Rspack migration.

## 8. Tests to add or update

- **Redis module** (new): namespace creation, singleton per namespace,
  shutdown cleanup. Put it in `packages/server/src/redis/redis.service.spec.ts`
  or `redis.module.spec.ts`.
- **TypeORM where behavior**: add a broad integration test that
  `repository.find({ where: { text: undefined } })` (or an equivalent
  nullable/optional column) throws the TypeORM 1 error by default, and that
  the guarded/`IsNull()` call sites return the expected rows. This documents
  the intentional `throw` behavior without adding an `ignore` config. Prefer
  one test with specific assertion messages over per-service duplicates.
- **Factory**: the existing factory-heavy integration tests should catch
  `typeorm-factory` incompatibilities. If they do not, add a factory smoke
  test.
- **Mail**: `mailer.service` currently has no direct spec; add one that mocks
  `nodemailer.createTransport` and asserts `sendMail` passes the expected
  options. This protects the v10 migration.
- **Health/upload**: a smoke test for `check-disk-space` and `multer` is useful
  because both are ESM/native upgrades.
- Keep tests broad and assertion messages specific, per
  `LLM_FINDINGS_AND_BEST_PRACTICES.md`.

## 9. Verification checklist

### Documentation updates

Update these while the relevant code is fresh. Run `yarn docs:toc` afterwards.

- `docs/DEVELOPING.md`:
  - The Node version (`20.x` → `24.x`); this is also a Phase 0 item.
  - The Redis section: remove the `@liaoliaots/nestjs-redis` v8 reference and
    describe the local `ioredis` module (`RedisModule.forRoot(...)`,
    `RedisService.getClient(namespace)`).
- `docs/NEWDEVS_STARTHERE.md`:
  - Redis section: replace the third-party module docs with the local module.
  - TypeORM section: note the TypeORM 1 defaults (`invalidWhereValuesBehavior`
    throws, object-form `relations`/`select`, `manager.dataSource`), and update
    or remove the Postgres-enum/`synchronize` quirk if TypeORM 1 fixed it.
  - Sentry section: replace `profilesSampleRate` with
    `profileSessionSampleRate` + `profileLifecycle`.
  - NestJS section: note ESM-only Nest 12 on Node 24 CommonJS apps, and the
    `@nestjs/cli` webpack deprecation/Rspack follow-up.
- `docs/LLM_FINDINGS_AND_BEST_PRACTICES.md`:
  - The Zod 4 `.passthrough()`/`.finite()` note is stale once common/server
    move to Zod 4.6; update it to the current `z.looseObject`/`z.number()`
    guidance.
  - The Postgres-enum + TypeORM dev `synchronize` note may no longer apply;
    verify against TypeORM 1 before keeping it.

Run from the repo root:

```bash
yarn workspace @koh/server tsc
yarn workspace @koh/server test:unit
yarn workspace @koh/server test:integration
yarn workspace @koh/server build
yarn lint:full
yarn audit --level high
```

Then run the app (`yarn dev`) and manually check:

- Login/logout, session cookies, JWT auth.
- Course list/dashboard.
- Queue join/leave, staff actions, SSE updates.
- Question create/edit/delete, async questions.
- Calendar schedule create/update/recurring events.
- Chatbot settings, document upload (PDF/DOCX/PPTX), OpenAI model list.
- LMS integration connect/sync.
- Admin (users, LTI platforms, organizations).
- Email sending (use the test mode that writes to a file, not real email).
- Sentry: trigger an error in production mode and confirm the stack trace is
  readable.

## 10. Known likely failures and fixes

| Symptom                                                   | Likely cause                            | Fix                                                                 |
| --------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------- |
| `ERR_REQUIRE_ESM` / `ERR_REQUIRE_ASYNC_MODULE`            | Running tests on Node < 24.9            | Use Node 24.15+; reinstall                                          |
| `Cannot find module '@liaoliaots/nestjs-redis'`           | Package removed but imports remain      | Finish the local Redis module migration                             |
| `UnknownDependenciesException` for `RedisService`         | Local module not global or not imported | Mark `@Global()` and export `RedisService`                          |
| `TypeORMError: Cannot query across ...` / relation errors | String `relations` still present        | Convert all 49 occurrences to object syntax                         |
| `TypeORMError: ... where ... undefined`                   | TypeORM 1 default throw                 | Guard/drop the property, or use `IsNull()`; do not set `ignore`     |
| `getRepository is not a function`                         | `BaseEntity` static method removed      | Inject `DataSource`; or call `useDataSource` if available           |
| `nodemailer` type errors on `SMTPTransport`               | Internal path types changed             | Use public `TransportOptions`/`Transporter`                         |
| `checkDiskSpace is not a function`                        | ESM default export                      | Use default import or adjust mock                                   |
| `profileSessionSampleRate` type error                     | Sentry v11 profiling API                | Use `profileLifecycle: 'trace'`                                     |
| `sentryWebpackPlugin is not a function`                   | v11 export shape                        | `const { sentryWebpackPlugin } = require('@sentry/webpack-plugin')` |
| `Cannot find module 'body-parser'` after pruning          | Phantom dependency                      | Use Nest body parser or declare it                                  |

## 11. Suggested commits

1. `backend nestjs: bumped v10 -> v12 and TypeORM v0.3 -> v1`
2. `backend dependencies: upgraded multer/nodemailer/sentry and removed abandoned packages`
3. `backend redis: replaced abandoned @liaoliaots/nestjs-redis with a local ioredis module`
4. `backend typeorm: converted string relations/select and fixed invalid where values`
5. `backend tests: added redis/mail/typeorm regression tests`

Keep lockfile-only changes and formatting changes in separate commits so they
are easy to review/revert.
