# Tailwind CSS 4 Migration Plan

<!-- toc (updates automatically on commit) -->
- [Tailwind CSS 4 Migration Plan](#tailwind-css-4-migration-plan) (L1)
  - [Context for a fresh agent](#context-for-a-fresh-agent) (L40)
  - [Target versions](#target-versions) (L58)
  - [Files that will definitely change](#files-that-will-definitely-change) (L77)
  - [Migration steps](#migration-steps) (L93)
    - [1. Run the official upgrade tool on a dedicated branch](#1-run-the-official-upgrade-tool-on-a-dedicated-branch) (L95)
    - [2. PostCSS plugin](#2-postcss-plugin) (L108)
    - [3. CSS imports](#3-css-imports) (L124)
    - [4. Load the existing JS config explicitly](#4-load-the-existing-js-config-explicitly) (L143)
    - [5. Replace the `theme()` call](#5-replace-the-theme-call) (L167)
    - [6. Recreate the `container` utility](#6-recreate-the-container-utility) (L193)
    - [7. Keep the `important: '#html'` scoping](#7-keep-the-important-html-scoping) (L232)
    - [8. Fix the font theme without a self-reference](#8-fix-the-font-theme-without-a-self-reference) (L244)
    - [9. Rename removed utilities](#9-rename-removed-utilities) (L273)
    - [10. Remove `tailwindcss-animate`](#10-remove-tailwindcss-animate) (L291)
    - [11. Update `tailwind-merge` and the Prettier plugin](#11-update-tailwind-merge-and-the-prettier-plugin) (L303)
    - [12. CSS modules and `@apply`](#12-css-modules-and-apply) (L322)
  - [Verification](#verification) (L354)
  - [Risks and fallbacks](#risks-and-fallbacks) (L387)
  - [Suggested commits](#suggested-commits) (L407)
  - [Sources researched](#sources-researched) (L417)
<!-- toc:end -->

> Status: **implemented** on `adam/update-packages`. The JS config is loaded
> through `@config`, `container`/font theme live in CSS, and the utility renames
> from this plan are applied. Visual checks are the remaining follow-up.
>
> Scope: `packages/frontend` Tailwind configuration, PostCSS, `globals.css`,
> class names, `tailwind-merge`, and `prettier-plugin-tailwindcss`. The root
> `package.json` is included only for the Prettier plugin version.
>
> Why it is separate: Tailwind 4 is the highest-effort, highest-visual-risk item
> in the package upgrade, and it is not required for the security fixes. Keeping
> it out of the main frontend upgrade lets the backend, frontend, and chatbot
> workstreams ship without waiting for a full CSS regression pass.

## Context for a fresh agent

- HelpMe is a yarn-classic monorepo. The frontend workspace is
  `@koh/frontend` at `packages/frontend`.
- Tailwind is currently v3.4 with a **TypeScript JS config**
  (`packages/frontend/tailwind.config.ts`). The CSS entry is
  `packages/frontend/app/globals.css`, imported once from
  `packages/frontend/app/layout.tsx`.
- Tailwind classes are used throughout `packages/frontend/app`. There is no
  `@apply` usage today.
- `app/globals.css` also contains substantial custom CSS for antd and
  FullCalendar. Do not rewrite or reorder those blocks as part of this task.
- The frontend has no unit-test suite. Validation is `tsc`, `lint`, `build`,
  and visual checks. A browser is the source of truth here.
- The frontend upgrade plan already moved antd to v6 and FullCalendar to v7.
  If those are not merged, stop: this plan assumes the post-upgrade DOM and
  theme CSS.

## Target versions

Check `registry.npmjs.org` before editing; use the latest 4.x patch if newer.

| Package                       | Current | Target    |
| ----------------------------- | ------- | --------- |
| `tailwindcss`                 | 3.4.1   | **4.3.5** |
| `@tailwindcss/postcss`        | —       | **4.3.5** |
| `tailwind-merge`              | 2.6.0   | **3.7.3** |
| `prettier-plugin-tailwindcss` | 0.5.14  | **0.8.1** |

Notes:

- `tailwind-merge@3` supports Tailwind v4.0–v4.3. That is why it is bumped only
  here. Do not bump it in the main frontend upgrade.
- `prettier-plugin-tailwindcss@0.6+` supports Tailwind 4 and needs the
  `tailwindStylesheet` option (see step 11).
- `tailwindcss-animate` is removed (step 10), not upgraded.

## Files that will definitely change

- `packages/frontend/package.json`
- `packages/frontend/postcss.config.mjs`
- `packages/frontend/tailwind.config.ts`
- `packages/frontend/app/globals.css`
- `packages/frontend/app/layout.tsx` (font variable rename)
- Every file with a renamed utility (`shadow`, `rounded`, `blur`, `ring`,
  `outline`, `flex-shrink`, `flex-grow`, opacity utilities). The official
  upgrade tool edits these.
- `packages/frontend/app/**/*.module.css` only if `@apply`/`@variant` is added;
  none exists today.
- Root `package.json` (`prettier-plugin-tailwindcss` 0.8.1) and the Prettier
  config that loads the plugin, if any.
- `docs/NEWDEVS_STARTHERE.md` if it describes the Tailwind 3 setup.

## Migration steps

### 1. Run the official upgrade tool on a dedicated branch

```bash
cd packages/frontend
npx @tailwindcss/upgrade
```

The tool updates dependencies, migrates the config, rewrites `@tailwind`
directives, renames utilities, and edits templates. **Review the diff**; do not
commit it blindly. It may pick a newer patch than the table above.

Do this on its own branch/commit so the visual-regression diff is reviewable.

### 2. PostCSS plugin

`packages/frontend/postcss.config.mjs`:

```js
const config = {
  plugins: {
    '@tailwindcss/postcss': {},
  },
}
export default config
```

Add `@tailwindcss/postcss@4.3.5` to `devDependencies` and keep
`tailwindcss@4.3.5`.

### 3. CSS imports

Replace the three v3 directives at the top of `app/globals.css`:

```css
@tailwind base;
@tailwind components;
@tailwind utilities;
```

with:

```css
@import 'tailwindcss';
```

Keep the import first (before any other CSS); CSS `@import` rules must precede
other rules.

### 4. Load the existing JS config explicitly

Tailwind v4 does **not** auto-detect `tailwind.config.ts`. Load it with
`@config`:

```css
@config "../tailwind.config.ts";
```

The path is resolved **relative to the CSS file**, not the project root.
`app/globals.css` is one directory below `tailwind.config.ts`, so the path is
`../tailwind.config.ts`. Verify it resolves (the build fails loudly if it does
not). Do not copy the `../../tailwind.config.ts` path from older examples; that
assumes a different CSS location.

If your PostCSS/Tailwind setup cannot load a `.ts` config through `@config`,
rename it to `tailwind.config.mjs` (or migrate the theme to CSS). Also note that
v4 does not support the `corePlugins`, `safelist`, or `separator` JS-config
options; the current config does not use them, but check the diff from the
upgrade tool.

The explicit `@config` route is the lowest-risk first step. Migrating the theme
to `@theme` / `@utility` CSS can be a follow-up; do not do both at once.

### 5. Replace the `theme()` call

`app/globals.css` uses:

```css
border-color: theme('borderColor.DEFAULT', currentColor);
```

Tailwind v4 still supports the `theme()` function for compatibility, but it is
deprecated in favor of CSS theme variables. Since v4's default border color is
`currentColor`, the simplest fix is to delete the manual `::before`/`::after`
preflight block and rely on v4 Preflight, or replace it with `currentColor`:

```css
*,
::after,
::before,
::backdrop,
::file-selector-button {
  border-color: currentColor;
}
```

Do not leave a `theme('borderColor.DEFAULT')` call behind; it is the first thing
the upgrade guide flags.

### 6. Recreate the `container` utility

v4 removed the JS `container` config (`center`, `padding`, `screens`). The
codebase uses `container` in at least:

- `app/(auth)/login/components/LoginPage.tsx`
- `app/(auth)/register/page.tsx`
- `app/lti/(embed)/(pages)/page.tsx`

Recreate it in CSS:

```css
@utility container {
  margin-inline: auto;
  padding-inline: 2rem;
  @variant 2xl {
    max-width: 1400px;
  }
}
```

If nested `@variant` inside `@utility` is rejected by the version you install,
use an explicit media query instead (Tailwind's `2xl` breakpoint is 96rem):

```css
@utility container {
  margin-inline: auto;
  padding-inline: 2rem;
  @media (min-width: 96rem) {
    max-width: 1400px;
  }
}
```

Remove `container` from `tailwind.config.ts` so it does not conflict with the
utility. Verify the login/register/LTI pages at desktop and mobile widths; the
old config centered the container and capped it at 1400px, so compare those
boundaries.

### 7. Keep the `important: '#html'` scoping

The JS config uses `important: '#html'` so utilities outrank antd's styles.
Tailwind's v4 compatibility layer (`@config`) accepts the v3 `important`
option. Verify the built CSS actually scopes utilities to `#html` (inspect a
couple of generated rules or temporarily add a `!` utility and inspect it).

If the option is rejected or silently ignored, do **not** switch to global
`!important`; that can break antd components everywhere. Investigate a scoped
wrapper (for example a dedicated `.tailwind-scope` container) or keep Tailwind
3.4 and document the exception.

### 8. Fix the font theme without a self-reference

`tailwind.config.ts` builds `fontFamily.sans` from `var(--font-sans)` and
`tailwindcss/defaultTheme`. `app/layout.tsx` also passes
`variable: '--font-sans'` to `next/font`. In v4, `--font-sans` is the theme
variable used by the `font-sans` utility, so keeping the Next font variable
named `--font-sans` creates a circular/ambiguous value.

Rename the Next font variable and define the theme value once:

```tsx
// app/layout.tsx
const interFontSans = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
})
```

```css
/* app/globals.css */
@theme inline {
  --font-sans: var(--font-inter), ui-sans-serif, system-ui, sans-serif;
}
```

Remove the `fontFamily.sans` entry from `tailwind.config.ts` (or leave the rest
of the config and let `@theme inline` override the font). Confirm in the browser
that `font-sans` renders Inter, not a fallback.

### 9. Rename removed utilities

The upgrade tool handles most of these, but grep for leftovers:

- `shadow-sm` → `shadow-xs`, `shadow` → `shadow-sm`
- `rounded-sm` → `rounded-xs`, `rounded` → `rounded-sm`
- `blur-sm` → `blur-xs`, `blur` → `blur-sm`
- `outline-none` → `outline-hidden`
- `ring` → `ring-3`
- `flex-shrink-*` → `shrink-*`, `flex-grow-*` → `grow-*`
- `bg-opacity-*` / `text-opacity-*` / `border-opacity-*` / `divide-opacity-*` →
  slash opacity (`bg-black/50`)
- `order-none` → `order-0` (if present)

Be careful with `shadow`/`rounded`/`blur`: the _unprefixed_ v3 class becomes the
_`-sm`_ v4 class, so a blind search-and-replace can double-apply. Prefer the
tool's rewrite and inspect the diff.

### 10. Remove `tailwindcss-animate`

No component uses `animate-accordion-*`. Remove:

- the `tailwindcss-animate` dependency,
- the `plugins: [require('tailwindcss-animate')]` entry,
- the `accordion-down` / `accordion-up` keyframes and animation entries in
  `tailwind.config.ts`.

If a future component needs those animations, define them with `@theme` in CSS
instead of adding an abandoned v3 plugin.

### 11. Update `tailwind-merge` and the Prettier plugin

- Bump `tailwind-merge` to `3.7.3`. `cn()` in
  `app/utils/generalUtils.ts` should keep working. Verify a few components that
  rely on conflicting classes (`p-2` vs `p-4`, `bg-*`, `text-*`).
- Bump root `prettier-plugin-tailwindcss` to `0.8.1`. Tailwind 4 requires the
  stylesheet entry point; add it to the Prettier config:

  ```json5
  {
    tailwindStylesheet: './packages/frontend/app/globals.css',
  }
  ```

  Resolve the path relative to the Prettier config file that contains it (the
  root `.prettierrc` or equivalent). If the plugin lives in a workspace-local
  config, adjust the path accordingly. Run `yarn prettier --check` and confirm
  class sorting still happens.

### 12. CSS modules and `@apply`

There is no `@apply` in the codebase today. If one is added later in a CSS
module, v4 requires a reference to the main stylesheet:

```css
@reference "../globals.css";
```

The path is relative to the module file, and the directive imports theme
variables/utilities without duplicating CSS. For example,
`app/components/ImageCarousel.module.css` uses `../globals.css`. For deeply
nested modules, count the directory levels carefully (or add a subpath alias to
`packages/frontend/package.json` and reference that instead):

```json
{
  "imports": {
    "#app.css": "./app/globals.css"
  }
}
```

```css
@reference "#app.css";
```

Tailwind's PostCSS integration resolves `#` subpath aliases. If the build does
not, fall back to the correct relative path. If the module only uses the
default theme and no project customizations, `@reference "tailwindcss";` is
enough.

## Verification

Run from the repo root unless noted:

```bash
yarn workspace @koh/frontend tsc
yarn workspace @koh/frontend lint
yarn workspace @koh/frontend build
yarn tsc
yarn lint:full
yarn build
```

Also run the Node next-config test if `next.config.mjs` changed (it should not
in this plan):

```bash
node --test infrastructure/next/next-config.test.mjs
```

Visual checks (use `yarn dev` and the Chrome DevTools MCP if available):

- Login, register, password reset, LTI embed pages — `container` width/padding.
- Dashboard, organization pages, course page, queue page.
- Insights charts: borders, shadows, rings, text sizes.
- Schedule and check-in pages: FullCalendar toolbar and event colors.
- Chatbot settings and knowledge base: cards, tags, modals, uploads.
- Profile settings, image crop, notifications.
- Admin pages: tables, dividers, descriptions, tags.
- Any page using `border`, `ring`, `shadow`, `outline`, or opacity utilities.
- Confirm antd components still outrank Tailwind where `important: '#html'`
  mattered (buttons, inputs, modals).

## Risks and fallbacks

1. **`important: '#html'` may not survive v4.** If it is ignored or produces
   broken antd styling, keep Tailwind 3.4 for this task and document the
   exception. Do not use global `!important`.
2. **The `container` utility is a behavior change.** The old config used
   `center`, padding, and a 1400px `2xl` cap. Compare the login/register/LTI
   layouts at 1400px and below.
3. **Utility renames can change spacing/shadows.** The v3 `shadow`, `rounded`,
   and `blur` classes map to the v4 `-sm` variants. Inspect the upgrade tool's
   diff rather than trusting a global find-and-replace.
4. **The font can silently fall back.** If `--font-inter`/`--font-sans` are
   miswired, the site renders a system font with no build error. Check the
   computed `font-family` in DevTools.
5. **Prettier plugin path.** `tailwindStylesheet` is resolved relative to the
   Prettier config. A wrong path makes class sorting silently stop; verify by
   formatting a file with unsorted classes.
6. **Do not mix Tailwind 3 and 4 assumptions.** This plan assumes the main
   frontend upgrade is already merged. If it is not, stop.

## Suggested commits

1. `frontend tailwind: migrated to v4 config, PostCSS plugin, and utilities`
2. `frontend tailwind: recreated container/font theme and removed tailwindcss-animate`
3. `frontend tailwind: bumped tailwind-merge to v3 and updated prettier plugin`
4. `docs: updated Tailwind setup notes`

Keep the upgrade-tool output, the hand-written CSS changes, and the lockfile
churn in separate commits where practical.

## Sources researched

- Tailwind CSS v3 → v4 upgrade guide:
  <https://tailwindcss.com/docs/upgrade-guide>
- Tailwind CSS functions and directives (`@config`, `@theme`, `@utility`,
  `@variant`, `@reference`, and the `theme()` deprecation):
  <https://tailwindcss.com/docs/functions-and-directives>
- Tailwind CSS font-family utilities and `@theme` variables:
  <https://tailwindcss.com/docs/font-family>
- Tailwind CSS theme variables / configuration:
  <https://tailwindcss.com/docs/configuration>
- `tailwind-merge` README (v3 supports Tailwind v4.0–v4.3; v3 users on Tailwind
  v3 should use v2.6.0):
  <https://github.com/dcastil/tailwind-merge>
- `prettier-plugin-tailwindcss` README (`tailwindStylesheet` for Tailwind v4,
  v0.5.x for Tailwind v3):
  <https://github.com/tailwindlabs/prettier-plugin-tailwindcss>
- Local inspection of `packages/frontend/tailwind.config.ts`,
  `packages/frontend/postcss.config.mjs`, `packages/frontend/app/globals.css`,
  and `packages/frontend/app/layout.tsx`.

Sources deliberately not used:

- Random forks of `tailwindcss-animate` or other abandoned v3 plugins.
- Blog posts/Stack Overflow for Tailwind 4 migration details; the official
  upgrade guide and directive reference are authoritative.
