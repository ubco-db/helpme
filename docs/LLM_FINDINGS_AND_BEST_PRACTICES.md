# LLM Findings and Best Practices

<!-- toc (updates automatically on commit) -->
- [LLM Findings and Best Practices](#llm-findings-and-best-practices) (L1)
  - [Manual testing](#manual-testing) (L25)
  - [Local database access](#local-database-access) (L29)
  - [Canvas user ids in LTI launches vs the Canvas API](#canvas-user-ids-in-lti-launches-vs-the-canvas-api) (L39)
  - [Custom Eslint rules](#custom-eslint-rules) (L43)
  - [Documentation tables of contents](#documentation-tables-of-contents) (L49)
  - [Prefer `useParams()` over `use(paramsPromise)` in client components](#prefer-useparams-over-useparamspromise-in-client-components) (L55)
  - [Code style and review](#code-style-and-review) (L81)
  - [Frontend request queue and 429s](#frontend-request-queue-and-429s) (L109)
  - [SWR `keepPreviousData` does not change `isLoading`](#swr-keeppreviousdata-does-not-change-isloading) (L123)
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

The local `dev` database is owned by `postgresa`, so `-U helpmea` gives "permission denied for table ...". The `lti` database exists but the application tables live in `dev` locally.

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

## Frontend request queue and 429s

`packages/frontend/app/api/requestQueue.ts` serialises queued `APIClient`
requests (10 concurrent, at least 40 ms apart). GET/HEAD requests are queued by
default so a dashboard with many charts cannot burst past the server's per-IP
throttle; POST/PUT/PATCH/DELETE bypass the queue so a user action never waits
behind chart reads, and SSE uses `eventsource-client` directly. Callers can opt
a GET out of the queue or opt a mutation in with `RequestOptions`. The client
retries a 429 respecting a numeric `Retry-After`, except for endpoints with
their own long-window throttle such as login. Rapid navigation only re-fetches
`/profile`, which has a much more lenient server throttle. New features should
keep using `APIClient`/`API` rather than raw axios. Raising the server limit is
not a substitute for the queue.

## SWR `keepPreviousData` does not change `isLoading`

`keepPreviousData` keeps the previous `data` when the key changes, but SWR still
reports `isLoading: true` while the new key has no cache. A page that renders its
full-page spinner from `isLoading` alone will unmount its content on every filter
change, collapsing the page height and resetting scroll (this affected the
Embeddable Question Insights chart toggles).

Gate the full-page spinner on `isLoading && !data` (or `data === undefined`), and
use `isValidating` for chart-local "updating" states. For URL-backed filters,
update the query string with `window.history.replaceState` rather than
`router.replace`; `router.replace(..., { scroll: false })` cannot prevent the
jump if the content unmounts.
