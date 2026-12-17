# LLM Findings and Best Practices

<!-- toc (updates automatically on commit) -->
- [LLM Findings and Best Practices](#llm-findings-and-best-practices) (L1)
  - [Manual testing](#manual-testing) (L29)
  - [Local database access](#local-database-access) (L33)
  - [Canvas user ids in LTI launches vs the Canvas API](#canvas-user-ids-in-lti-launches-vs-the-canvas-api) (L43)
  - [Custom Eslint rules](#custom-eslint-rules) (L47)
  - [Documentation tables of contents](#documentation-tables-of-contents) (L53)
  - [Prefer `useParams()` over `use(paramsPromise)` in client components](#prefer-useparams-over-useparamspromise-in-client-components) (L59)
  - [Formatting: `.tsx` files have no semicolons](#formatting-tsx-files-have-no-semicolons) (L85)
  - [Code style and review](#code-style-and-review) (L89)
  - [Canvas refresh tokens and `invalid_grant: refresh_token not found`](#canvas-refresh-tokens-and-invalid_grant-refresh_token-not-found) (L117)
  - [Chatbot embeddings for reason clustering](#chatbot-embeddings-for-reason-clustering) (L150)
  - [Frontend request queue and 429s](#frontend-request-queue-and-429s) (L171)
  - [Dummy embeddable-question usage data](#dummy-embeddable-question-usage-data) (L180)
  - [Insights feature gating and anchors](#insights-feature-gating-and-anchors) (L191)
<!-- toc:end -->

This document collects findings made while working on the codebase. It is
intended for future agents. `NEWDEVS_STARTHERE.md` (in the HelpMe repo) remains the
primary onboarding guide; this file focuses on things that are easy to get
wrong or that are not obvious from reading a single file.

IMPORTANT: a lot of this information may not be relevant to you. It is recommended to review the Table of Contents and only read relevant sections.

Note: I have gone ahead and removed the contents of this file and converted it into docs and comments in other files.

## Manual testing

If wanting to manually test the system, first check if the dev server is running. If it's not running, you can start it with `yarn dev`, but note that it runs continiously and the tools given to you might not give you an easy way to stop it without finding and killing the process manually. Then, use the chrome devtools MCP to access the site at `http://helpme.test:3100`.

## Local database access

`psql` is not installed on the host. Use the Postgres container instead:

```sh
docker exec -it helpme-postgresql-1 psql -U postgresa -d dev
```

The local `dev` database is owned by `postgresa`, so `-U helpmea` gives "permission denied for table ...". The `lti` database exists but the application tables (including embeddable questions and autograder) live in `dev` locally. Useful for toggling course features while testing (e.g. `UPDATE course_settings_model SET "queueEnabled" = false WHERE "courseId" = 78;`); remember to restore the value afterwards.

## Canvas user ids in LTI launches vs the Canvas API

Canvas's LTI 1.3 ID token `sub` is the user's `lti_id` (a UUID), stored in HelpMe as `UserLtiIdentityModel.ltiUserId`. The Canvas REST API identifies the same person by a numeric `user_id` (for example `quiz_submission.user_id`). These values are not interchangeable. The autograder stores the numeric Canvas user id on each attempt, so it cannot match feedback by `ltiUserId` alone. It fetches the course roster with `GET /courses/:id/users?include[]=email` and matches the Canvas email against `UserModel.email` or `UserLtiIdentityModel.ltiEmail`. If you add another LMS integration, expose an email/identity field from its attempt snapshot instead of assuming the LTI subject equals the API id.

## Custom Eslint rules

When adding new custom eslint rules, you can add them to `/infrastructure/lint/helpme-plugin.cjs`.

From there, you can import and enable them inside `eslint.fast.config.js` (runs on every save) and `eslint.full.config.js` (runs on every commit and appears in editor).

## Documentation tables of contents

Run `yarn docs:toc` after editing Markdown, or `yarn docs:toc:all` to add a ToC
to a file that does not have one. The script includes heading line numbers and
runs automatically on commit for staged Markdown files.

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

## Formatting: `.tsx` files have no semicolons

`.prettierrc` sets `"semi": false` globally, with an override that turns semicolons back on for `*.ts`. So `.tsx` files are formatted without semicolons while `.ts` files keep them. Editing a previously unformatted `.tsx` file can produce a large diff made entirely of semicolon removal; that is expected, not a regression.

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
  dependency deprecations (such as Zod 4's `.passthrough()` and `.finite()`).
  Editors use the full config, so they show these too.
- **Use the shared utilities.** For server fetch errors,
  `getFetchErrorMessage()` already handles JSON, text, and status-text bodies;
  do not reimplement it.
- **Adding a Postgres enum value can break TypeORM dev `synchronize`.** It may
  fail with `operator does not exist: ..._enum = ..._enum_old` when it tries to
  rebuild the enum. Run
  `ALTER TYPE <enum> ADD VALUE IF NOT EXISTS '<value>';` manually in dev (and
  use the same statement in the migration).
- **Use `resetDatabase(dataSource)` in tests, not `synchronize(true)`.** The
  parallel test setup is designed around the fast table reset; dropping the
  schema is much slower and can break other workers.
- **Prefer fewer, broader tests with specific assertion messages.** One test that
  checks several related behaviors avoids repeated database/module startup cost.
  When a test fails, the assertion should say what part of the contract broke.

## Canvas refresh tokens and `invalid_grant: refresh_token not found`

Canvas treats OAuth clients differently by type. Confidential clients (the LMS
integration) receive **reusable, non-rotating** refresh tokens: a refresh
response usually does not include a new `refresh_token`, so the stored one must
be kept. Public clients rotate theirs. HelpMe used to assume rotation, which
eventually produced exactly the `invalid_grant: refresh_token not found` error
professors saw after days or weeks.

When refreshing, send the original `redirect_uri` as Canvas expects. Treat
`invalid_grant` as "reconnect the LMS integration" rather than a generic HTTP
error.

The remaining `permanent_expires_at` trap is a **Canvas site-admin** feature:
`Account.site_admin.feature_enabled?(:site_admin_access_token_expiration)` plus
the private dynamic setting `site_admin_access_token_expires_in` (failsafe
604,800 seconds, i.e. one week). It applies to tokens belonging to users who can
read the site-admin account, so a normal professor is unaffected but an admin's
OAuth token gets a hard expiry. Disable it in the Canvas Rails console with
`Account.site_admin.disable_feature!(:site_admin_access_token_expiration)`, or
clear that token's `permanent_expires_at` in development. Separately,
re-authorizing while the Canvas developer key has "replace tokens" enabled
invalidates older tokens that other courses may still reference.
`LMSIntegrationService` now re-points those courses to the newest token on login;
do not remove that consolidation without checking the token lifecycle again.

Public clients (SPAs/mobile apps) cannot keep a client secret and use PKCE;
Canvas gives them a short rolling access-token window (two hours by default) and
rotates the refresh token on every use. Confidential clients (HelpMe's LMS
integration) keep a client secret, get non-rotating refresh tokens, and have no
default access-token expiry unless the developer key enables
`auto_expire_tokens` or the site-admin feature above applies.

## Chatbot embeddings for reason clustering

`POST /chatbot/embeddings` takes `{ texts: string[] }` (max 256) and returns
`{ embeddings: number[][] }`. It uses the same `VectorStoreService` embedding
model as the vector stores and requires only the chatbot API key. HelpMe calls
it through `ChatbotApiService.embedTexts`, which batches and validates that the
number of vectors matches the number of texts.

Embeddable-question reason clustering is deliberately **on demand**:
`GET /lti/embeddable-question/:courseId/usage/reason-clusters?questionId=...`.
It aggregates reason sentences, embeds the most common 400, and runs
deterministic greedy leader clustering (cosine threshold 0.85, at most 30
clusters). Missing sentence embeddings are backfilled lazily: each feedback row
stores its sentences and vectors in the nullable `reasonEmbeddings` JSONB
column, so later reads only embed new sentences. It is a GET because the
backfill write is an idempotent internal detail; concurrent requests for the
same course/question are deduplicated in memory while in flight. Do not embed
reasons inside the user-facing "Get Feedback" request: it adds latency for a
feature almost nobody uses immediately, and production already has rows that
would need lazy backfilling anyway.

## Frontend request queue and 429s

Insight pages render several charts, and each chart fetches independently.
`packages/frontend/app/api/requestQueue.ts` serialises all `APIClient` requests
(6 concurrent, at least 50 ms apart) and retries 429 responses respecting a
numeric `Retry-After`. New features should keep using `APIClient`/`API` rather
than raw axios so a burst of charts or rapid navigation cannot trip the server's
throttle. Raising the server limit is not a substitute for the queue.

## Dummy embeddable-question usage data

`scripts/grading-comparison/generate_dummy_data.py` builds realistic local usage
from the redacted answers in `submissions.csv`. It is a dry run unless
`--execute` is passed, logs dummy users in through the development SSO callback,
enrolls them with `psql`, rephrases answers with the chatbot, submits them
through the real feedback endpoint, and backdates rows into one sitting per
student. The optional `--phase canvas` attempts Canvas Classic quiz submissions.
The directory has its own `.gitignore` for every CSV and `.env`; never commit
student text or generated results.

## Insights feature gating and anchors

`InsightObject.requiredFeatures` (returned by `GET /insights/list`) is how
features such as `queueEnabled` or `asyncQueueEnabled` hide charts and whole
categories. The page waits for the insight directory, course features, and
embeddable-question existence before hiding anything, so an undefined value
means "show everything" while loading. The embeddable category only appears when
the course actually has embeddable questions.

Insight cards have `id`s but render after several async calls, so the browser
cannot scroll to a `#hash` target on its own. The insights page retries
`scrollIntoView` for a few seconds; keep that in mind when adding lazily loaded
sections that should be linkable.
