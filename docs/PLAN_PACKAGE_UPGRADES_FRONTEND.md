# Package Upgrade Plan — Frontend

<!-- toc (updates automatically on commit) -->
- [Package Upgrade Plan — Frontend](#package-upgrade-plan--frontend) (L1)
  - [What this workstream changes](#what-this-workstream-changes) (L61)
  - [Files that will definitely change](#files-that-will-definitely-change) (L83)
  - [Target dependency table](#target-dependency-table) (L143)
    - [Runtime dependencies](#runtime-dependencies) (L149)
    - [Dev dependencies](#dev-dependencies) (L205)
  - [Removals and rationale](#removals-and-rationale) (L228)
  - [Phantom dependencies to declare](#phantom-dependencies-to-declare) (L248)
  - [Next.js 16.5](#nextjs-165) (L284)
  - [Sentry 11 and the source-map fix](#sentry-11-and-the-source-map-fix) (L300)
    - [Why Sentry shows minified code](#why-sentry-shows-minified-code) (L302)
    - [Required manual step](#required-manual-step) (L317)
    - [`next.config.mjs` target shape](#nextconfigmjs-target-shape) (L324)
    - [Init files](#init-files) (L377)
    - [Verification (do not skip)](#verification-do-not-skip) (L387)
  - [antd 6 migration](#antd-6-migration) (L398)
    - [Install](#install) (L400)
    - [`AntdProvider.tsx`](#antdprovidertsx) (L407)
    - [Deprecated APIs used in this codebase](#deprecated-apis-used-in-this-codebase) (L418)
    - [Custom CSS audit](#custom-css-audit) (L450)
  - [Tailwind CSS 4 migration](#tailwind-css-4-migration) (L474)
    - [Recommended path](#recommended-path) (L476)
    - [Manual changes that are definitely needed](#manual-changes-that-are-definitely-needed) (L489)
    - [Files to verify visually after Tailwind 4](#files-to-verify-visually-after-tailwind-4) (L589)
  - [FullCalendar 6 → 7](#fullcalendar-6--7) (L595)
    - [Packages and imports](#packages-and-imports) (L597)
    - [Stylesheets](#stylesheets) (L628)
    - [API changes used here](#api-changes-used-here) (L642)
    - [Custom CSS](#custom-css) (L689)
    - [Type cleanup](#type-cleanup) (L735)
    - [FullCalendar smoke tests](#fullcalendar-smoke-tests) (L754)
  - [Other frontend majors](#other-frontend-majors) (L765)
    - [recharts 2 → 3](#recharts-2--3) (L767)
    - [react-markdown 9 → 10 + react-syntax-highlighter 16](#react-markdown-9--10--react-syntax-highlighter-16) (L785)
    - [@visx 3 → 4](#visx-3--4) (L802)
    - [react-easy-crop 5 → 6](#react-easy-crop-5--6) (L809)
    - [react-highlight-words 0.21 → 1](#react-highlight-words-021--1) (L822)
    - [react-linkify-it 1 → 2](#react-linkify-it-1--2) (L828)
    - [tailwind-merge 2 → 3](#tailwind-merge-2--3) (L832)
    - [json-to-csv-export 2 → 3](#json-to-csv-export-2--3) (L839)
    - [lucide-react 1](#lucide-react-1) (L845)
  - [Code-quality fixes to make while touching these files](#code-quality-fixes-to-make-while-touching-these-files) (L851)
  - [Verification commands](#verification-commands) (L867)
  - [Manual smoke-test checklist](#manual-smoke-test-checklist) (L896)
  - [Risks and fallbacks](#risks-and-fallbacks) (L914)
  - [Suggested commits](#suggested-commits) (L934)
  - [Sources researched](#sources-researched) (L945)
<!-- toc:end -->

> Companion to [`PLAN_PACKAGE_UPGRADES.md`](./PLAN_PACKAGE_UPGRADES.md).
> Scope: `packages/frontend` plus the root tooling files that the frontend
> build/lint commands use.
>
> **Prerequisite:** Phase 0 in the master plan (Node 24.15+, TypeScript 6.0.3,
> ESLint 10, Husky 9, dependency cleanup) must be merged first. The frontend
> workspace's `tsc`, `build`, and `lint` scripts depend on those versions.

## What this workstream changes

1. Next.js 16.4.6 → 16.5.0 (and `@next/eslint-plugin-next` in lockstep).
2. Sentry Next.js 9 → 11.23.0, **including a real fix for the broken
   source-map upload** (the current Sentry UI only shows minified code).
3. antd 5 → 6, `@ant-design/icons` 5 → 6, `@ant-design/cssinjs` 1 → 2, and the
   antd 6 deprecation cleanup.
4. Tailwind CSS 3 → 4 (PostCSS plugin, directives, config, renamed utilities).
5. FullCalendar 6 → 7 (package/import structure, theme CSS, toolbar/event API,
   `fc-*` CSS removal).
6. The remaining frontend majors: `recharts` 3, `react-markdown` 10,
   `react-syntax-highlighter` 16, `@visx/*` 4, `react-easy-crop` 6,
   `react-highlight-words` 1, `react-linkify-it` 2, `tailwind-merge` 3,
   `json-to-csv-export` 3, `lucide-react` 1.
7. Remove unused/abandoned packages and declare phantom dependencies.
8. Remove a few `any`/`@ts-expect-error`/deep-import warts that these upgrades
   make easy to fix.

The frontend currently has **no unit-test suite**: validation is `tsc`,
`yarn lint:full`, `yarn build`, the Node-based config tests, and manual smoke
tests. Do not invent a test runner just for this upgrade.

## Files that will definitely change

Config / tooling:

- `packages/frontend/package.json`
- `packages/frontend/next.config.mjs`
- `packages/frontend/postcss.config.mjs`
- `packages/frontend/tailwind.config.ts`
- `packages/frontend/app/globals.css`
- `packages/frontend/app/layout.tsx` (FullCalendar theme CSS imports)
- `packages/frontend/app/components/AntdProvider.tsx`
- `packages/frontend/tsconfig.json` (only if `target`/`lib` need to move)
- root `package.json` (`@next/eslint-plugin-next` 16.5.0,
  `prettier-plugin-tailwindcss` 0.8.1, `eslint` 10, `typescript` 6.0.3)

Sentry:

- `packages/frontend/next.config.mjs`
- `packages/frontend/instrumentation-client.ts`
- `packages/frontend/instrumentation.ts`
- `packages/frontend/sentry.server.config.ts`
- `packages/frontend/sentry.edge.config.ts`
- `packages/frontend/proxy.ts` (only if the tunnel route changes)

FullCalendar:

- `packages/frontend/app/(dashboard)/course/[cid]/(settings)/settings/check_in/page.tsx`
- `packages/frontend/app/(dashboard)/course/[cid]/schedule/components/TASchedulePanel.tsx`
- `packages/frontend/app/(dashboard)/course/[cid]/schedule/components/StudentSchedulePanel.tsx`
- `packages/frontend/app/(dashboard)/course/[cid]/schedule/components/EventTooltip.tsx`
- `packages/frontend/app/typings/types.ts`
- `packages/frontend/app/globals.css`

antd:

- Every file with `<Alert message=` (44 occurrences; see the deprecation table).
- `packages/frontend/app/components/CenteredSpinner.tsx` and direct `<Spin tip=`
  users.
- `packages/frontend/app/components/ImageCarousel.module.css`
- `packages/frontend/app/(dashboard)/course/[cid]/(settings)/settings/chatbot_settings/components/AddChatbotDocumentModal.module.css`
- `packages/frontend/app/(dashboard)/course/[cid]/(settings)/settings/chatbot_settings/components/ChatbotSettingsModal.tsx`
- `packages/frontend/app/components/ImageCarousel.tsx` (antd `CarouselRef` deep
  import and photoswipe types)

Other majors:

- `packages/frontend/app/components/Markdown.tsx` (react-markdown 10,
  react-syntax-highlighter 16, remove `any`)
- `packages/frontend/app/components/ui/chart.tsx` (recharts 3 types)
- `packages/frontend/app/(dashboard)/course/[cid]/(insights)/components/charts/*`
- `packages/frontend/app/(dashboard)/course/[cid]/components/popularTimes/*`
  (visx 4)
- `packages/frontend/app/(dashboard)/components/ImageCropperModal.tsx`
  (react-easy-crop 6 CSS)
- The `react-highlight-words` and `react-linkify-it` consumers
- `packages/frontend/app/(dashboard)/course/[cid]/async_centre/components/CommentSection.tsx`
- `packages/frontend/app/(dashboard)/course/[cid]/queue/[qid]/components/QueueInfoColumn.tsx`
- `packages/frontend/app/(dashboard)/course/[cid]/page.tsx`
  (the three `moment` usages; prefer `dayjs`)

## Target dependency table

Versions were checked against `registry.npmjs.org` on 2026-12-03. Prefer the
latest stable release; use `yarn outdated` after editing to catch anything that
moved.

### Runtime dependencies

| Package | Current | Target | Notes |
| --- | --- | --- | --- |
| `next` | 16.4.6 | **16.5.0** | Keep `@next/eslint-plugin-next` at the same minor |
| `react` / `react-dom` | 19.3.1 | **19.3.1** | Keep exact same version; the next-config test enforces this |
| `@sentry/nextjs` | 9.14.0 | **11.23.0** | Source-map fix below |
| `antd` | 5.26.2 | **6.7.2** | Requires React >= 18, CSS variables |
| `@ant-design/icons` | 5.3.7 | **6.3.4** | Must be upgraded with antd |
| `@ant-design/cssinjs` | 1.24.0 | **2.2.0** | antd 6 uses v2 internally |
| `@ant-design/v5-patch-for-react-19` | 1.0.3 | **remove** | Unneeded with antd 6 |
| `@ant-design/nextjs-registry` | 1.1.0 | **remove** | Unused; `StyleProvider` is used directly |
| `@fullcalendar/react` | 6.1.15 | **7.1.5** | Also add `temporal-polyfill@1.0.9` |
| `fullcalendar` | 6.1.15 | **remove** | v7 moves plugins to `@fullcalendar/react/*` |
| `@fullcalendar/common` | 5.11.5 | **remove** | v5 leftover |
| `tailwindcss` | 3.4.1 | **4.3.5** | Dev dependency |
| `@tailwindcss/postcss` | — | **4.3.5** | New PostCSS plugin |
| `tailwindcss-animate` | 1.0.7 | **remove** | Only config keyframes; no usage |
| `lucide-react` | 0.503.0 | **1.87.0** | Major; icon names used here are stable |
| `recharts` | 2.12.7 | **3.11.3** | Major; chart wrapper and types need review |
| `react-markdown` | 9.0.1 | **10.1.0** | Major; `code` renderer no longer gets `inline` |
| `react-syntax-highlighter` | 15.6.1 | **16.1.2** | Keep `@types/react-syntax-highlighter` |
| `@visx/axis` | 3.10.1 | **4.0.0** | Also declare `@visx/group`, `@visx/scale`, `@visx/shape` |
| `@visx/grid` | 3.5.0 | **4.0.0** | |
| `@visx/responsive` | 3.10.2 | **4.0.0** | |
| `@visx/tooltip` | 3.3.0 | **4.0.0** | |
| `react-easy-crop` | 5.0.8 | **6.2.5** | v6 exports its CSS explicitly |
| `react-highlight-words` | 0.21.0 | **1.0.0** | Ships types; remove `@types/react-highlight-words` |
| `react-linkify-it` | 1.0.8 | **2.0.0** | |
| `tailwind-merge` | 2.4.0 | **3.7.3** | |
| `katex` | 0.16.22 | **0.19.1** | |
| `json-to-csv-export` | 2.1.1 | **3.1.3** | Verify default export still works |
| `axios` | 1.11.0 | **1.22.0** | |
| `swr` | 2.2.5 | **2.5.1** | |
| `sonner` | 2.0.6 | **2.0.8** | |
| `@radix-ui/react-navigation-menu` | 1.2.0 | **1.4.1** | |
| `@radix-ui/react-dialog` | 1.1.1 | **remove** | Unused |
| `photoswipe` | 5.4.4 | **5.4.4** | Already latest |
| `photoswipe-dynamic-caption-plugin` | 1.2.7 | **1.2.7** | Already latest |
| `react-google-recaptcha` | 3.1.0 | **3.1.0** | Already latest |
| `jdenticon` | 3.3.0 | **3.3.0** | Already latest |
| `platform` | 1.3.6 | **1.3.6** | Already latest |
| `tinycolor2` | 1.6.0 | **1.6.0** | Already latest |
| `class-variance-authority` | 0.7.0 | **0.7.1** | |
| `clsx` | 2.1.1 | **2.1.1** | Already latest |
| `dayjs` | 1.11.13 | **1.11.x** | Keep |
| `vaul` | 1.1.2 | **1.1.2** | Already latest |
| `eventsource-client` | 1.2.0 | **1.2.0** | Already latest |
| `nanoid` | 5.1.5 | **remove direct** | Only transitive via `postcss`; keep a safe resolution |
| `prismjs` | 1.30.0 | **remove direct** | Only used through `react-syntax-highlighter`; keep a safe resolution |
| `date-fns` | — | **add (current 4.x)** | Phantom dependency; used by 4 files |
| `@ant-design/colors` | — | **add (8.x)** | Phantom; used by `ColorPickerWithPresets.tsx` |
| `lodash` | — | **add (or replace)** | Phantom; 8 files use `chunk`, `pick`, `debounce`, etc. |
| `@types/lodash` | — | **add if `lodash` is kept** | |
| `temporal-polyfill` | — | **add 1.0.9** | Required peer of FullCalendar 7 |

### Dev dependencies

| Package | Current | Target | Notes |
| --- | --- | --- | --- |
| `typescript` | ^5 | **6.0.3** | Phase 0 |
| `eslint` | 9.39.5 | **10.16.0** | Phase 0 |
| `@types/node` | 22.15.2 | **24.19.4** | Match Node 24 |
| `@types/react` | 19.3.3 | **19.3.3** | Keep in sync with `react`; next-config test checks this |
| `@types/react-dom` | 19.3.0 | **19.3.0** | Keep in sync |
| `@types/photoswipe` | 5.2.5 | **remove** | `photoswipe` ships types |
| `@types/react-highlight-words` | 0.20.0 | **remove** | v1 ships types |
| `@types/react-syntax-highlighter` | 15.5.13 | **keep** | v16 does not ship its own types |
| `@types/tinycolor2` | 1.4.6 | **keep** | |
| `@types/platform` | 1.3.6 | **keep** | |
| `@types/react-google-recaptcha` | 2.1.9 | **keep** | |
| `postcss` | 8.5.6 | **8.5.x** | |
| `@welldone-software/why-did-you-render` | 10.0.1 | **10.0.1** | Already latest |
| `tailwindcss` | 3.4.1 | **4.3.5** | Also `@tailwindcss/postcss` |

> `nanoid`, `katex`, `prismjs` currently appear as both direct dependencies and
> `resolutions`. Remove the direct entries only; keep the resolution while a
> transitive package still pulls them in.

## Removals and rationale

Remove from `packages/frontend/package.json`:

- `@ant-design/nextjs-registry` — no import in `packages/frontend/app`.
- `@ant-design/v5-patch-for-react-19` — antd 6 supports React 19 directly.
- `@fullcalendar/common` — v5 leftover, no imports.
- `fullcalendar` — v6 meta package; v7 plugins are subpath exports of
  `@fullcalendar/react`.
- `@radix-ui/react-dialog` — no import (only `react-navigation-menu` is used).
- `nanoid` — no import; only transitive through `postcss`.
- `prismjs` — no direct import; used through `react-syntax-highlighter`.
- `tailwindcss-animate` — only referenced by `tailwind.config.ts`; there is no
  `animate-accordion-*` usage anywhere.
- `@types/photoswipe` — deprecated stub; `photoswipe` ships types.
- `@types/react-highlight-words` — v1 of the package ships types.

Keep `@types/react-syntax-highlighter`: `react-syntax-highlighter@16` still does
not ship declarations.

## Phantom dependencies to declare

These are imported directly but only present transitively today:

- `date-fns` — `check_in/page.tsx`, `EventTooltip.tsx`,
  `StudentSchedulePanel.tsx`, `TASchedulePanel.tsx`.
- `@ant-design/colors` — `ColorPickerWithPresets.tsx`.
- `@visx/group`, `@visx/scale`, `@visx/shape` —
  `popularTimes/TimeGraph.tsx`; only `axis/grid/responsive/tooltip` are
  declared.
- `lodash` — `QueueInvite.tsx`, `PopularTimes.tsx`, `TimeGraph.tsx`,
  `EditQueueModal.tsx`, `commonCourseFunctions.tsx`,
  `popularTimesFunctions.ts`, `EditProfile.tsx`,
  `NotificationsSettings.tsx`.

Two options for `lodash`:

1. Declare `lodash` + `@types/lodash` explicitly (smallest change).
2. Replace it with `es-toolkit` (maintained, ESM, tree-shakable, similar API)
   or native array methods. This is a nice bundle-size win but slightly more
   churn. If you do it, keep it in a separate commit.

`moment` is also imported in three files but is **not** declared. Prefer
migrating those three call sites to `dayjs` (already a dependency) instead of
adding `moment`:

- `CommentSection.tsx`: `moment(a.createdAt).diff(moment(b.createdAt))` →
  `dayjs(a.createdAt).diff(dayjs(b.createdAt))`.
- `QueueInfoColumn.tsx`: `moment(lastUpdated).fromNow(true)` → use
  `dayjs(lastUpdated).fromNow(true)` with the `relativeTime` plugin, or the
  existing time-format utilities.
- `course/[cid]/page.tsx`: `moment().utcOffset() / 15` → `dayjs().utcOffset() / 15`.

If a dayjs plugin is needed, import and extend it once (for example in a small
`app/utils/dayjs.ts`) rather than per file.

## Next.js 16.5

This is a minor upgrade from 16.4.6. The next-config test already guards the
important invariants:

- Bump `@next/eslint-plugin-next` at the root to exactly **16.5.0**; the test
  requires the same major/minor as `next`.
- Keep `react` and `react-dom` at the same exact version (19.3.1) and keep
  `@types/react` / `@types/react-dom` major-aligned.
- `next.config.mjs` uses `reactCompiler`, `turbopackRustReactCompiler`,
  `turbopackGc`, `turbopackLazyDynamicImports`, and
  `turbopackPluginRuntimeStrategy`. If 16.5 renames or graduates one of these
  experimental flags, update `infrastructure/next/next-config.test.mjs` in the
  same commit. Do not delete the test.
- Keep the why-did-you-render webpack escape hatch (`next dev --webpack`).

## Sentry 11 and the source-map fix

### Why Sentry shows minified code

The current config is a v9 config:

- It never passes `authToken`. Sentry reads `SENTRY_AUTH_TOKEN` from the build
  environment, but no workflow or example env file defines it, so production
  builds almost certainly upload nothing.
- It uses v9-only options (`hideSourceMaps`, `disableLogger`,
  top-level `automaticVercelMonitors`) that v11 no longer accepts.
- Next 16 builds with Turbopack by default. Sentry 11 uploads Turbopack source
  maps after the build, but only when an auth token is available.

Sentry's own troubleshooting page says: if stack traces show minified code,
check that `SENTRY_AUTH_TOKEN` is set in the CI environment.

### Required manual step

`SENTRY_AUTH_TOKEN` must exist in the environment that runs `next build`
(CI or the production build machine). It needs release/source-map upload
permission for the `university-of-british-colum-p0/helpme` project. Do not
commit it. Add a commented placeholder to the frontend env example.

### `next.config.mjs` target shape

```js
import { withSentryConfig } from '@sentry/nextjs/config'

export default withSentryConfig(nextConfig, {
  org: 'university-of-british-colum-p0',
  project: 'helpme',
  sentryUrl: 'https://sentry.io/',
  authToken: process.env.SENTRY_AUTH_TOKEN,

  silent: !process.env.CI,
  widenClientFileUpload: true,
  reactComponentAnnotation: { enabled: true },

  // Replace v9 `hideSourceMaps: true`.
  sourcemaps: {
    upload: true,
    injectDebugIds: true,
    delete: true,
  },

  // Replace v9 `disableLogger: true`.
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
  },

  // `automaticVercelMonitors` moved under `webpack` and is irrelevant here
  // (HelpMe does not deploy on Vercel). Remove it.
})
```

Notes:

- `withSentryConfig` is exported from `@sentry/nextjs/config` in v11 (verified
  from the package's `exports` map). Importing it from `@sentry/nextjs` still
  works, but the `/config` entrypoint is the documented one.
- `tunnelRoute` is deprecated in v11 and removed in v12. Two choices:
  - Keep `tunnelRoute: '/sentry-tunnel'` for this upgrade. The Next proxy
    already excludes `/sentry-tunnel`, so it works.
  - Migrate now: remove `tunnelRoute`, set `tunnel: true` in the browser
    `Sentry.init`, add `Sentry.serveTunnelIntegration()` to the server
    `Sentry.init`, and confirm the tunnel path still matches the proxy matcher.
    `serveTunnelIntegration` is exported from `@sentry/nextjs` (verified in
    `index.types.d.ts`).
  If you migrate, test ad-blocker-style requests and the proxy exclusion.
- `sourcemaps.delete: true` removes client source maps after upload, matching
  the intent of the old `hideSourceMaps`. Server maps stay for runtime stack
  traces.
- v11 changed default data collection. If privacy requirements differ, set
  `dataCollection` explicitly in the init files. This is a review item, not a
  blocker for source maps.

### Init files

- `instrumentation-client.ts`: keep `Sentry.replayIntegration()` and
  `Sentry.captureConsoleIntegration()`. If migrating the tunnel, add
  `tunnel: true`.
- `sentry.server.config.ts` / `sentry.edge.config.ts`: if migrating the tunnel,
  add `Sentry.serveTunnelIntegration()` to the server config's `integrations`.
- `instrumentation.ts` should stay as-is (it already uses
  `Sentry.captureRequestError`).

### Verification (do not skip)

1. Run a production build with `SENTRY_AUTH_TOKEN` set and `CI=0` (or `CI=true`
   and inspect the upload logs).
2. Confirm the build log reports source-map upload for the expected release.
3. Open Sentry, trigger a test error from a production-like build, and confirm
   original function/variable names and file paths appear.
4. Confirm the client build still does not serve `.map` files publicly.
5. If upload still fails, inspect `next build` output for auth/permission
   errors and verify the token's project scope.

## antd 6 migration

### Install

- `antd@6.7.2`
- `@ant-design/icons@6.3.4` (must be upgraded together)
- `@ant-design/cssinjs@2.2.0`
- Remove `@ant-design/v5-patch-for-react-19`

### `AntdProvider.tsx`

- Remove `import '@ant-design/v5-patch-for-react-19'`.
- Keep `StyleProvider` from `@ant-design/cssinjs` and both `ConfigProvider`s.
- Update the stale comment that references Next 15 / the v5 patch.
- Verify `ConfigProvider.config({ holderRender })` still exists in antd 6 (the
  migration guide does not list it as removed). If it was renamed, update the
  static `message`/`notification`/`Modal.confirm` theming accordingly.
- `theme.components.Button.algorithm: true` and `hashed: false` are still valid
  in v6; keep unless TypeScript says otherwise.

### Deprecated APIs used in this codebase

The v6 migration guide marks these as deprecated (still functional, removed in
v7). Update them where the replacement is behavior-preserving. Run these
searches from the repo root:

```bash
grep -rEn "<Alert|message=" packages/frontend/app --include='*.tsx'
grep -rEn "tip=|trailColor|overlayStyle|overlayClassName|maskClosable|bordered=|direction=|addonBefore|addonAfter|size=\"middle\"|size=\"default\"|visible=" packages/frontend/app --include='*.tsx'
```

| Deprecated | Replacement | Notes |
| --- | --- | --- |
| `Alert message` | `Alert title` | 44 occurrences. Mechanical, high value. |
| `Spin tip` | `Spin description` | Centralize in `CenteredSpinner.tsx`; then fix the few direct `Spin` users. |
| `Progress trailColor` | `Progress railColor` | `ChatbotModelInfoTooltip.tsx`, `LegacyChatbotSettingsModal.tsx`. |
| `Tooltip overlayStyle` | `Tooltip styles.root` | Includes `Form.Item tooltip={{ overlayStyle }}` objects. |
| `Tooltip overlayClassName` | `Tooltip classNames.root` | `CourseRosterTable.tsx`, `StaffList.tsx`. |
| `Modal/Drawer maskClosable` | `mask.closable` (v6.3) | `AddChatbotDocumentModal.tsx`, `JoinZoomNowModal.tsx`, `BatchCourseCloneModal.tsx`. |
| `Space direction` | `Space orientation` | 4 real `Space` usages; `direction="left"` in `HeaderBar.tsx` is not a Space. |
| `Card bordered` | `Card variant="borderless"` | |
| `Tag bordered={false}` | `Tag variant="filled"` | |
| `Collapse bordered` | verify v6 `Collapse` API | If still supported, keep; otherwise use the v6 variant. |
| `Input/InputNumber bordered` | `variant` | |
| `InputNumber addonBefore/addonAfter` | `Space.Compact` | The official replacement is a layout change, not a rename. If it risks visual regressions, leave a `TODO` and keep the deprecated props. |
| `size="middle"` | `size="medium"` | `Table`, `Divider`, etc. |
| `size="default"` | `size="medium"` (or `large` for `Descriptions`) | |
| `Modal visible` | `Modal open` | Audit: some `visible` props here belong to custom modal components, not antd. |

Do **not** blindly replace `visible` or `direction`: check what component owns
the prop.

### Custom CSS audit

antd 6 changes internal DOM for several components. Re-check these selectors in
a real browser after upgrading:

- `packages/frontend/app/globals.css`
  - `.tag-group .ant-collapse-content-box`
  - `.ant-form-item-label`
  - `.ant-avatar .ant-avatar-string`
  - `.queueCard .ant-card-head`, `.asyncCentreCard .ant-card-head`,
    `.aiAssignmentFeedbackCard .ant-card-head`
  - `.ant-dropdown-menu-item.this-dropdown-has-popconfirm`
  - `.fix-antd-form-label .ant-form-item-horizontal ...`
- `packages/frontend/app/components/ImageCarousel.module.css` — all
  `.ant-carousel .slick-*` selectors, including the arrow/dot rules.
- `packages/frontend/app/(dashboard)/course/[cid]/(settings)/settings/chatbot_settings/components/AddChatbotDocumentModal.module.css`
  — `.ant-upload-list-item-done .ant-upload-list-item-name`.
- `packages/frontend/app/(dashboard)/course/[cid]/(settings)/settings/chatbot_settings/components/ChatbotSettingsModal.tsx`
  — inline `.ant-form-item-label > label` rule.

Also smoke-test modals, drawers, dropdowns, forms, uploads, carousels, tables,
and the color picker. antd 6 enables CSS variables by default and removes the
React 19 patch; this is where visual regressions are most likely.

## Tailwind CSS 4 migration

### Recommended path

Run the official upgrade tool on a dedicated branch:

```bash
cd packages/frontend
npx @tailwindcss/upgrade
```

It updates dependencies, migrates the config, rewrites `@tailwind` directives,
renames utilities, and updates template classes. **Review the diff**; do not
commit it blindly. The tool may pick newer versions than the table above.

### Manual changes that are definitely needed

1. **PostCSS plugin**
   - `packages/frontend/postcss.config.mjs`:
     ```js
     const config = {
       plugins: {
         '@tailwindcss/postcss': {},
       },
     }
     export default config
     ```
   - Add `@tailwindcss/postcss@4.3.5` to devDependencies.
   - Keep `tailwindcss@4.3.5`.
2. **CSS imports**
   - Replace:
     ```css
     @tailwind base;
     @tailwind components;
     @tailwind utilities;
     ```
     with:
     ```css
     @import "tailwindcss";
     ```
   - v4 no longer auto-detects `tailwind.config.ts`. Either migrate the theme
     into `@theme` / `@utility` CSS or load the existing config explicitly:
     ```css
     @config "../../tailwind.config.ts";
     ```
     The explicit `@config` route is the lowest-risk first step; migrate to CSS
     theme variables in a follow-up if desired.
3. **`theme()` call**
   - `globals.css` line 8 uses
     `border-color: theme('borderColor.DEFAULT', currentColor);`.
     v4's `theme()` only accepts CSS variable names. Since the default border
     color is now `currentColor`, replace the whole manual
     `::before/::after` preflight block with `currentColor`, or delete it and
     rely on v4 Preflight.
4. **Container**
   - v4 removed the JS `container` config (`center`, `padding`, `screens`).
     The codebase uses `container` in `LoginPage.tsx`, `register/page.tsx`, and
     `lti/(embed)/(pages)/page.tsx`. Recreate it:
     ```css
     @utility container {
       margin-inline: auto;
       padding-inline: 2rem;
       @variant 2xl {
         max-width: 1400px;
       }
     }
     ```
     Verify the 1400px behavior visually; remove `container` from
     `tailwind.config.ts` so it does not conflict.
5. **`important: '#html'`**
   - v4's compatibility layer still accepts `important: boolean | string`
     (verified in Tailwind's v4 compat config types), so `@config` should keep
     the `#html` scoping. If the upgrade tool or build rejects it, do not
     silently switch to global `!important`; investigate a scoped wrapper
     instead.
6. **`fontFamily.sans`**
   - `tailwind.config.ts` builds `sans` from `var(--font-sans)` and
     `tailwindcss/defaultTheme`. `app/layout.tsx` sets `--font-sans` via
     `next/font`. In v4, `--font-sans` is itself a theme variable. Define it
     with `@theme inline` so the utility resolves to the Next font variable
     without a self-reference:
     ```css
     @theme inline {
       --font-sans: var(--font-sans), ui-sans-serif, system-ui, sans-serif;
     }
     ```
     Confirm the rendered font in the browser.
7. **Removed/renamed utilities**
   - `shadow-sm` → `shadow-xs`, `shadow` → `shadow-sm`
   - `rounded-sm` → `rounded-xs`, `rounded` → `rounded-sm`
   - `blur-sm` → `blur-xs`, `blur` → `blur-sm`
   - `outline-none` → `outline-hidden`
   - `ring` → `ring-3`
   - `flex-shrink-*` → `shrink-*`, `flex-grow-*` → `grow-*`
   - `bg-opacity-*` / `text-opacity-*` / etc. → slash opacity
   - The upgrade tool handles most of these; grep for leftovers.
8. **Default border/ring color**
   - v4 defaults `border-*`/`divide-*` to `currentColor` and `ring` to
     `currentColor` at 1px. Add the v3 base styles if the app relies on
     `gray-200` borders:
     ```css
     @layer base {
       *, ::after, ::before, ::backdrop, ::file-selector-button {
         border-color: var(--color-gray-200, currentColor);
       }
     }
     ```
9. **CSS modules / `@apply`**
   - There is no `@apply` in this codebase today. If one is added later in a CSS
     module, it needs `@reference "../../app/globals.css";` under v4.
10. **`tailwindcss-animate`**
    - Remove the plugin and the `accordion-down`/`accordion-up` keyframes and
      animation entries from `tailwind.config.ts`. No component uses
      `animate-accordion-*`.

### Files to verify visually after Tailwind 4

Login/register/LTI pages (container), dashboard, course page, queue page,
insights charts, profile settings, schedule/check-in, chatbot settings, admin
pages, and any page with `border`, `ring`, `shadow`, or `outline` utilities.

## FullCalendar 6 → 7

### Packages and imports

`packages/frontend/package.json`:

```diff
- "@fullcalendar/common": "^5.11.5",
- "@fullcalendar/react": "^6.1.15",
- "fullcalendar": "^6.1.15",
+ "@fullcalendar/react": "7.1.5",
+ "temporal-polyfill": "^1.0.9",
```

Do not add `@fullcalendar/daygrid`, `timegrid`, `list`, or `interaction`; v7
moves them to subpath exports of `@fullcalendar/react`.

Import changes in all three calendar components:

```diff
- import timeGridPlugin from '@fullcalendar/timegrid'
- import listPlugin from '@fullcalendar/list'
- import dayGridPlugin from '@fullcalendar/daygrid'
- import interactionPlugin from '@fullcalendar/interaction'
+ import timeGridPlugin from '@fullcalendar/react/timegrid'
+ import listPlugin from '@fullcalendar/react/list'
+ import dayGridPlugin from '@fullcalendar/react/daygrid'
+ import interactionPlugin from '@fullcalendar/react/interaction'
+ import themePlugin from '@fullcalendar/react/themes/classic'
```

Add `themePlugin` to every `plugins` array.

### Stylesheets

v7 no longer bundles CSS. Add the classic theme stylesheets once, in
`packages/frontend/app/layout.tsx` (global CSS imports are allowed there):

```ts
import '@fullcalendar/react/skeleton.css'
import '@fullcalendar/react/themes/classic/theme.css'
import '@fullcalendar/react/themes/classic/palette.css'
```

If Next/Turbopack complains about importing node_modules CSS from the root
layout, import them in each of the three calendar components instead.

### API changes used here

| v6 | v7 | Files |
| --- | --- | --- |
| `customButtons` | `buttons` (each entry gets `text`) | `TASchedulePanel.tsx` |
| event/`eventInput` `backgroundColor` | `color` | `check_in/page.tsx`, `typings/types.ts`, `Event` |
| event `borderColor` | no separate border; use `color` | same |
| event `textColor` | `contrastColor` | same |
| `EventContentArg` | `EventDisplayInfo` (from `@fullcalendar/react`) | `EventTooltip.tsx`, `check_in/page.tsx` |
| `EventClickArg` | `EventClickInfo` | `TASchedulePanel.tsx` |
| `DateSelectArg` | `DateSelectInfo` | `TASchedulePanel.tsx` |
| `eventClassNames` | `eventClass` (single string) | none found |
| `headerToolbar` default | disabled by default; all three components already set it | okay |
| `eventContent` on background events | use `backgroundEventContent` | none of these events are background events |

`headerToolbar` is set in all three components, so the "toolbar disabled by
default" change does not require new code. `initialEvents` + `events` is
redundant; consider removing `initialEvents` while touching these files.

`TASchedulePanel.tsx`:

```diff
- customButtons={{
+ buttons={{
    addEventButton: {
+     text: 'Add Event',
      click: () => { ... },
    },
  }}
```

`check_in/page.tsx` and `typings/types.ts`:

```diff
- backgroundColor: away.inProgress ? '#d97706' : '#f59e0b',
+ color: away.inProgress ? '#d97706' : '#f59e0b',
```

```diff
- backgroundColor: event.inProgress ? '#087837' : event.forced ? '#9e115a' : undefined,
+ color: event.inProgress ? '#087837' : event.forced ? '#9e115a' : undefined,
```

Update the `FullCalendarEvent` interface (`backgroundColor`/`borderColor`/
`textColor` → `color`/`contrastColor`) or, preferably, stop hand-rolling the
event type and use FullCalendar's `EventInput` / `EventDisplayInfo` types.

### Custom CSS

`globals.css` uses v6 classic-theme CSS variables:

```css
--fc-button-active-bg-color: rgb(224, 224, 224);
--fc-button-active-border-color: rgb(180, 180, 180);
--fc-button-text-color: rgb(51, 51, 51);
--fc-button-bg-color: white;
--fc-button-border-color: lightgray;
--fc-button-hover-bg-color: rgb(245, 245, 245);
--fc-button-hover-border-color: rgb(211, 211, 211);
```

The v7 classic theme condenses these to:

```css
--fc-classic-button: white;
--fc-classic-button-border: lightgray;
--fc-classic-button-strong: rgb(245, 245, 245);        /* hover + active */
--fc-classic-button-strong-border: rgb(211, 211, 211); /* hover + active */
--fc-classic-button-foreground: rgb(51, 51, 51);
```

Two consequences:

- v7 no longer distinguishes hover and active button colors. If the darker
  active state matters, use `buttonClass={(info) => info.isSelected ? ... : ...}`
  and add a custom class. Otherwise accept the simpler look.
- The `.fc` root class and `fc-toolbar*` classes no longer exist. The existing
  responsive rules use `.ta-checkin-calendar .fc .fc-toolbar`,
  `.fc-toolbar-chunk`, and `.fc-toolbar-title`. Replace them with explicit
  classes:

  ```tsx
  <FullCalendar
    toolbarClass="ta-checkin-toolbar"
    toolbarSectionClass="ta-checkin-toolbar-chunk"
    toolbarTitleClass="ta-checkin-toolbar-title"
    ...
  />
  ```

  and update the CSS selectors to `.ta-checkin-calendar .ta-checkin-toolbar ...`.
  `headerToolbarClass` is the header-specific equivalent if you prefer it.

### Type cleanup

`EventTooltip.tsx` currently uses `any` because the author believed
`EventContentArg`/`EventImpl` were not exported. In v7 the callback types are
exported from `@fullcalendar/react`:

```ts
import type { EventDisplayInfo } from '@fullcalendar/react'

type EventTooltipProps = {
  info: EventDisplayInfo
}
```

Then read `info.event.title`, `info.event.start`, `info.event.end`, and cast
only `extendedProps` at the boundary (the data is created by our own code).
Prefer putting custom fields under `extendedProps` explicitly when building
events instead of relying on FullCalendar copying unknown top-level props.

### FullCalendar smoke tests

- Student schedule: month/week/day/list views, view switching, mobile
  (`timeGridDay`), event tooltip content, scrolling to 10:00, no events state.
- TA schedule: create event by selecting a range, "Add Event" button, event
  click opens edit modal, drag/resize restrictions, condensed mode.
- Check-in page: TA check-in/out events, away events, tooltips, responsive
  toolbar between 768–800px, loading spinner.
- Confirm the calendar is not unstyled (missing theme CSS) and that the
  "Today/Prev/Next" buttons are visible and readable.

## Other frontend majors

### recharts 2 → 3

`app/components/ui/chart.tsx` is a shadcn wrapper around Recharts. v3 changes
several types and removes some legacy props. Expect to adjust:

- `React.ComponentProps<typeof RechartsPrimitive.Tooltip>` and the
  `TooltipProps`/`Payload` imports.
- `ChartTooltipContent`'s destructured `active`, `payload`, `label`,
  `labelFormatter`, `formatter`, `color` props.
- `ChartLegendContent`'s `payload`/`verticalAlign`.
- `getPayloadConfigFromPayload`'s payload item shape.

Run `yarn workspace @koh/frontend tsc` after upgrading and fix the wrapper once;
the eight chart components should then compile. Visually check every insight
chart type: area, bar, line, pie, radar, radial, scatter, gantt, and the
dashboard preset. Pay attention to tooltips, legends, axis domains, and empty
data.

### react-markdown 9 → 10 + react-syntax-highlighter 16

`app/components/Markdown.tsx`:

- The `code` renderer no longer receives `inline`. The official v10 example
  chooses block vs inline from `className` (a fenced code block has a
  `language-*` class). Replace `!inline && match` with `match`.
- Remove `any` from the `code` and `table` renderers. Use
  `Components['code']` / `Components['table']` from `react-markdown` (or
  `ComponentProps<'code'> & ExtraProps`).
- Keep the existing syntax-highlighter style imports
  (`react-syntax-highlighter/dist/esm/styles/prism`) unless v16 changes them;
  verify by building.
- Verify math (`remark-math` + `rehype-katex` + `katex/dist/katex.min.css`),
  GFM tables, line breaks, and code blocks in the chatbot UI and question
  descriptions.

### @visx 3 → 4

`popularTimes/TimeGraph.tsx` and `PopularTimes.tsx`. v4 keeps the same
component APIs but requires React 18/19 and ships ESM/CJS exports. Add the
missing `@visx/group`, `@visx/scale`, and `@visx/shape` dependencies. Verify the
popular-times heatmap, axis ticks, tooltip positioning, and responsive sizing.

### react-easy-crop 5 → 6

v6 exports its stylesheet explicitly. Add:

```ts
import 'react-easy-crop/react-easy-crop.css'
```

in `ImageCropperModal.tsx` (or a global stylesheet) if the cropper renders
unstyled. The component props used here (`image`, `crop`, `zoom`,
`onCropChange`, `onZoomChange`, `onCropComplete`, `aspect`, `cropShape`) are
stable. Test avatar/banner upload and crop.

### react-highlight-words 0.21 → 1

v1 ships its own types and keeps the same component API. Remove
`@types/react-highlight-words`. Verify the chatbot knowledge base, questions,
and settings search highlighting.

### react-linkify-it 1 → 2

Same API; verify links in async-question comments and notifications.

### tailwind-merge 2 → 3

`cn()` in `app/utils/generalUtils.ts` should keep working. v3 only changes the
default config for new Tailwind versions; since Tailwind is also moving to 4,
this is the right pairing. Verify conflicting classes resolve correctly on a
few components that rely on `cn`.

### json-to-csv-export 2 → 3

`CourseExportData.tsx` and `ToolUsageExportModal.tsx` use the default export as
a function. v3 still exports `csvDownload` as the default; verify the generated
CSV shape and download behavior.

### lucide-react 1

Icon names used here are stable, but v1 is a major jump. Run `tsc`; any renamed
icon will fail at compile time. Render the insights/settings/chatbot pages to
confirm icon sizes and alignment.

## Code-quality fixes to make while touching these files

- **Remove `@ts-expect-error` in `ImageCarousel.tsx`.** Add a local
  declaration file for `photoswipe-dynamic-caption-plugin` (it genuinely has no
  types) and delete both the directive and the `as new (...) => any` cast.
- **Remove the `antd/lib/carousel` deep import.** Use
  `React.ComponentRef<typeof Carousel>` or the public `CarouselProps` type.
- **Remove `any` from `EventTooltip.tsx` and `Markdown.tsx`** as described
  above.
- **Replace the three `moment` calls with `dayjs`.**
- **Prefer `satisfies` over `as`** in new code. Keep assertions only at
  external-data boundaries (for example FullCalendar `extendedProps`), and
  explain why in a short comment.
- **Document recharts/antd DOM uncertainties with `TODO`s** if a visual issue
  cannot be resolved during the upgrade.

## Verification commands

Run from the repo root unless noted:

```bash
yarn workspace @koh/frontend tsc
yarn workspace @koh/frontend lint
yarn workspace @koh/frontend build
yarn tsc
yarn lint:config:test
yarn lint:full
yarn build
```

Also run the Node next-config test directly after changing `next.config.mjs`:

```bash
node --test infrastructure/next/next-config.test.mjs
```

For the linter, scope it to the files you changed, for example:

```bash
yarn eslint --config eslint.full.config.js \
  "packages/frontend/next.config.mjs" \
  "packages/frontend/app/components/Markdown.tsx" \
  "packages/frontend/app/(dashboard)/course/[cid]/schedule/components/TASchedulePanel.tsx"
```

## Manual smoke-test checklist

Run `yarn dev` (or the production simulation) and check:

- Login, logout, SSO error/redirect states, registration.
- Dashboard and organization pages.
- Course page, queue join/leave, staff actions, SSE updates.
- Question creation/editing, async centre, comments, linkify.
- Schedule page: student and TA calendars, create/edit events, check-in page.
- Chatbot settings, knowledge base search highlighting, document upload modal,
  markdown/math rendering.
- LMS integrations, autograder, quiz preview.
- Admin pages (users, LTI, organizations, semesters, alerts).
- Insights charts: every chart type, tooltips, legends.
- Profile settings, image crop/upload, notifications.
- Image carousel (antd carousel + PhotoSwipe).
- Sentry: trigger a production error and confirm readable stack traces.

## Risks and fallbacks

1. **Tailwind 4 is the highest-effort item.** If `important: '#html'` or the
   container migration cannot be made visually safe, keep Tailwind on 3.4 for
   this upgrade and document the exception. Do not mix Tailwind 4 with v3
   utility assumptions.
2. **antd 6 DOM changes can break custom CSS.** If a selector has no v6
   equivalent, prefer adding a public `classNames`/`styles` prop over targeting
   internals. Keep the old CSS until the new selector is verified.
3. **FullCalendar 7 removes `fc-*` classes.** Budget visual-regression time for
   the schedule and check-in pages, especially the 768–800px toolbar layout and
   the event tooltip.
4. **recharts 3 type changes.** Fix the shadcn wrapper once; if a chart-specific
   prop was removed, check the v3 migration notes rather than casting to `any`.
5. **Sentry source maps require the token.** Configuration alone cannot fix
   minified traces. Verify the build environment before declaring the issue
   fixed.
6. **Do not upgrade TypeScript to 7.** The lint/test toolchain does not support
   it yet (see the master plan).

## Suggested commits

1. `frontend: bumped Next/Sentry/antd/Tailwind/FullCalendar; fixed Next Sentry sourcemaps`
2. `frontend antd: migrated to v6 deprecations and audited custom CSS`
3. `frontend tailwind: migrated to v4 and removed tailwindcss-animate`
4. `frontend fullcalendar: migrated to v7 and removed fc-* CSS`
5. `frontend dependencies: upgraded recharts/markdown/visx and removed unused packages`
6. `frontend cleanup: removed @ts-expect-error/any, replaced moment with dayjs`

Keep the lockfile-only and Prettier-formatting churn in separate commits.

## Sources researched

Primary sources used for this plan:

- Next.js 16.5 package metadata and exports: `registry.npmjs.org/next/latest`.
- Sentry Next.js manual setup:
  <https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/>
- Sentry Next.js source maps:
  <https://docs.sentry.io/platforms/javascript/guides/nextjs/sourcemaps/>
- Sentry Next.js build options:
  <https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/build/>
- Sentry JavaScript v10 → v11 migration:
  <https://docs.sentry.io/platforms/javascript/migration/v10-to-v11/>
- Ant Design v5 → v6 migration:
  <https://ant.design/docs/react/migration-v6>
- Tailwind CSS v3 → v4 upgrade guide:
  <https://tailwindcss.com/docs/upgrade-guide>
- Tailwind v4 theme variables / `@theme`:
  <https://tailwindcss.com/docs/configuration>
- FullCalendar v7 JavaScript migration:
  <https://fullcalendar.io/docs/upgrading-from-v6-js>
- FullCalendar v7 CSS migration:
  <https://fullcalendar.io/docs/upgrading-from-v6-css>
- FullCalendar v7 overview:
  <https://fullcalendar.io/docs/upgrading-from-v6>
- FullCalendar render hooks:
  <https://fullcalendar.io/docs/render-hook-index>
- react-markdown v10 README:
  <https://github.com/remarkjs/react-markdown>
- npm registry metadata for every version in the tables (queried directly via
  `registry.npmjs.org`), including `@sentry/nextjs@11.23.0`'s `./config` and
  `serveTunnelIntegration` exports and `@fullcalendar/react@7.1.5`'s
  `temporal-polyfill` peer.
- `yarn outdated --json` and `yarn audit --level high --json`.
- Local import scan over `packages/frontend/app` and `packages/frontend/scripts`.

Sources deliberately not used:

- Random forks of abandoned packages with low download counts/stars.
- Blog posts/Stack Overflow for version compatibility; the npm metadata and
  official migration guides are authoritative.
- AI-generated migration advice.
