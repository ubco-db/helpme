# Frontend Manual Test Checklist

Reusable goals for manually smoke-testing the HelpMe frontend after a large
dependency upgrade (especially Tailwind/antd/FullCalendar/Next majors). Each
area lists what to open and what to look for. Update the **Status** column as
you go.

## Local setup

Ports used locally:

- HelpMe dev server: `:3000` (Next `:3001`, Nest API `:3002`, dev proxy `:3000`)
- Chatbot microservice: `:3003` (start it from the chatbot repo with `yarn dev`)
- Forwarder `:3100 -> :3000`: needed for the `.env` URLs
  (`NEXT_PUBLIC_API_BASE_URL=http://helpme.test:3100`,
  `NEXT_PUBLIC_DEV_PORT=3100`). See `docs/LOCAL_CANVAS_SETUP.md` for the one-liner.

```sh
# HelpMe
yarn dev

# Forwarder (:3100 -> :3000)
node -e 'const net=require("net"); net.createServer(c=>{const u=net.connect(3000,"127.0.0.1");c.pipe(u).pipe(c);c.on("error",()=>u.destroy());u.on("error",()=>c.destroy())}).listen(3100,"0.0.0.0")'

# Chatbot (separate repo), so /chat/* works
cd ../chatbot\ repo/chatbot && yarn dev
```

Open `http://helpme.test:3100`. Dev SSO: **Login with UBC**, email
`ramon.lawrence@ubctest.ca`, first name `Ramon`, last name `Lawrence`.
The test course is **EUGH 100** (`/course/78`).

## Checklist

| Area                 | What to check                                                                                                        | Status |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- | ------ |
| Login / SSO          | Login page renders; dev SSO signs in; redirect to `/courses` works.                                                  | Pass   |
| Landing page         | `/` hero, YouTube embeds, nav links (black, blue on hover), footer.                                                  | Pass   |
| My Courses (card)    | Banner/logo, semester tags (incl. legacy `*-inverse`), role tags, cards.                                             | Pass   |
| My Courses (table)   | Segmented table view, semester group headers, role tags, buttons.                                                    | Pass   |
| Course home          | Chatbot panel, Anytime Question card purple header, responsive layout.                                               | Pass   |
| Anytime Questions    | Settings modal + tag editor, Post Question modal, AI answer, delete.                                                 | Pass   |
| Course Settings      | Sidebar, form fields, switches, invite link, clone modal, danger zone.                                               | Pass   |
| Insights             | Charts (empty + data), filters, layout does not overflow.                                                            | Pass   |
| Schedule             | Week/Month/List views; no infinite spinner; white toolbar buttons; bold day headers; Add Event modal + color picker. | Pass   |
| Profile menu/drawer  | Desktop menu (black text, hover), mobile drawer (spacing, active item, logout).                                      | Pass   |
| Chatbot              | Suggested questions, ask a question, feedback/convert controls.                                                      | Pass   |
| Mobile               | Nav drawer, chatbot button (single, circular), course/async layouts.                                                 | Pass   |
| Queue page           | Queue card, tags, Edit Queue modal (color pickers), start/help flow.                                                 | Pass   |
| Org Users / Courses  | Tables, role selects, archived tags, edit flows, batch clone.                                                        | Pass   |
| Org General Settings | Logo/banner upload, SSO fields, save.                                                                                | Pass   |
| Admin Panel          | Cron jobs, alerts, users, course tables, LTI platforms.                                                              | Pass   |
| LMS / LTI            | LTI 1.3 launch from Canvas, integration page, deep links.                                                            | Pass*  |

## Things that are expected, not bugs

- `GET /api/v1/questionType/:cid/null` returns **404** when a course has no
  async-centre question types; the UI handles it.
- Next's _"Lazy-loaded images should have explicit dimensions"_ dev issue is a
  false positive with the custom image loader; the rendered `<img>` has
  `width`/`height`.
- The chatbot endpoints 500 if the chatbot service on `:3003` is not running.
- `*` The Canvas REST API roster/quizzes need a valid OAuth token. A toast like
  `invalid_grant: refresh_token not found` means the stored token is stale
  (re-authorize via Organization Settings -> LMS Integrations). The LTI 1.3
  launch itself does not use that token and works independently.

## When you find a visual regression

1. Check the cascade first: Tailwind v4 utilities live in `@layer utilities`,
   and **unlayered CSS beats every layer**. antd is wrapped in `@layer antd`
   via `<StyleProvider layer>`; custom global CSS must live in `@layer base` or
   `@layer components` (see `docs/LLM_FINDINGS_AND_BEST_PRACTICES.md`).
2. Compare computed styles against what the utility classes say, then check
   whether an unlayered dependency stylesheet (antd reset, FullCalendar theme,
   a third-party CSS import) is winning.
3. For dependency CSS that is imported after `globals.css` and sets variables
   on `:root`, override with `html:root` or move the app's CSS last.
