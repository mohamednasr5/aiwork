# PROMPT FOR PARALLEL AGENTS — Add all Manhom index entries to elmashaher.com

You are an agent adding content to **elmashaher.com** (Arabic celebrities / companies directory).
Your source is the attached workbook **`manhom_index.xlsx`** (2 sheets: **Persons** — 214,549 rows, **Companies** — 123,823 rows).
Each row: `# | Name (Arabic) | Manhom profile URL | Last updated`.

## MISSION
Add **ALL** persons and companies from the index to elmashaher.com, **in parallel, starting immediately**.
Work through your assigned block **in order, top to bottom**. Split the sheets into contiguous blocks — one block per agent, no overlap, no two agents on the same rows.
Context: the site's goal is 5,000 persons / 5,000 companies; the index is far larger. Keep adding in order and report progress — the owner will say when to stop.

## ACCESS
- Admin login: https://elmashaher.com/admin-2025/login — use the saved account (`muse`) and tick **Remember me**. No captcha normally.
- Persons create form: https://elmashaher.com/admin-2025/persons/create
- Companies create form: https://elmashaher.com/admin-2025/company/create
- Public pages: persons `/characters/<slug>`, companies `/organization/<slug>`.
- The dashboard total is the only count that matters. **A record counts only after its public page is verified.**

## METHOD — NON-NEGOTIABLE
- Use the **NORMAL form only**. Never use console, API, scripts, or any shortcut. There is **no bulk import** in the admin panel (only a single "Create" button) — manual form entry is the only way.
- **Never click a delete icon.** If any delete dialog appears, cancel it immediately. Never edit or delete an existing record unless explicitly instructed.
- Save with a **VISUAL click** on the green Save button (reference clicks on it time out).
- Dropdowns (country / nationality / category): type progressively, then Tab, and **verify visually** after each choice. For **category specifically, click the option directly until it appears as a selected chip** — Tab alone may not stick it. If saving fails with "The category id field is required", re-select the category this way.
- Dates: navigate inside the date picker with the **keyboard only** (PageUp/PageDown for month, arrow keys for day, Enter). Do **not** type dates directly. In the RTL date grid the **right arrow DECREASES the day**. Verify the final readout is **2050-12-31** before saving. Never press Enter while focus is in a date field except to confirm the date choice, or the form may submit early.
- Long descriptions: paste in parts if one paste is rejected; verify the first line of each part. If a paste duplicates the text, clear the field completely and paste once.
- If a form is re-shown after a validation failure, the uploaded image is cleared — re-upload it before saving again.

## DESCRIPTION FORMAT — START WITH A PLAIN PARAGRAPH (NEW — MANDATORY, 2026-12-06)
**Every description MUST start with a plain `<p>` paragraph — never with a heading.**
- The first line of the description is a normal paragraph. **Do NOT start with any heading tag** (`<h2>` / `<h3>` / `<h4>` …), whatever its text — no `<h3>مقدمة</h3>`, no «مقدمة تعريفية», no «نبذة عن…», no «نظرة عامة», no heading of any kind as the first line.
- Reason: in search results the text under the name is shown as code when the description starts with a heading.
- The introduction is a plain paragraph **with no heading at all**; the remaining sections keep their `<h3>` headings.
- **Companies: intro `<p>` + exactly 13 `<h3>` sections** (was 14 — the Introduction heading is removed, word count unchanged, ≥ 500 words).
- **Persons: intro `<p>` + exactly 11 `<h3>` sections** (was 12 — the Introduction heading is removed, word count unchanged, 350–500 words).
- When editing an existing description: delete the first heading line **only** (one line), leave everything after it untouched, and save. If the description still starts with a heading after that, record it — do **not** delete a second line. If it already starts with a plain paragraph, leave it as is.
- Verify on the public page (curl): the description starts with `<p>`, h3 count is **13 for companies / 11 for persons**, word count in range, no `##`.

## ZERO DUPLICATES — CRITICAL (other agents add in parallel at the same time)
Immediately before EVERY launch, search the **live admin list by the Arabic name** and wait for the table to fully load before trusting "0 results":
- Control test: persons search for `أنغام` must return 1 row; companies search for `البنك الأهلي المصري` must return ≥ 1 row (search matches words separately).
- Check spelling variants: no-space forms (e.g. `عبدالباقي`), nicknames, real name vs stage name, short + full slug, the fresh sitemap, and partial-match search.
- **Any doubt = STOP. Do not create.** After publishing, verify the name search returns exactly **one** row.

## PERSONS — SPECIFICATIONS (all mandatory)
- **Real portrait photo, mandatory.** Press photos are allowed from any source. NEVER a cartoon poster, a cropped group photo, or a photo of a different person with the same name. **No portrait = SKIP the person entirely, never add without a photo.**
- Arabic HTML biography, **350–500 real words**, intro paragraph with **NO heading** + **11 `<h3>` sections** (12 sections total counting the intro), `<h3>` headings + `<p>` paragraphs only. **No Markdown, no `##`, no `**`.**
  Sections in order: Introduction (plain paragraph, no heading) | Who is `<name>`? | Early life and background | Education and beginnings | Professional career | Major achievements | Key works and milestones | Influence and public presence | Awards and honours | Facts and information | FAQ | Conclusion.
- Facts only from verified sources. **NEVER invent a birth date** — no verified exact birth date (day + month + year) = SKIP. Birth year before 1900 = SKIP (the form rejects it).
- Egyptian and Arab persons only.
- Complete data, status **Approved**, verification **2025-01-01 to 2050-12-31**.
- Fill the SEO fields (the persons form has 3 Arabic SEO fields — fill them; there are no English fields in it).
- Verify the public page: portrait visible, full bio, Verified badge.

## COMPANIES — SPECIFICATIONS (all mandatory)
- **Real logo, mandatory** (official website first). No trustworthy logo = SKIP, never publish without one.
- Arabic HTML description, **≥ 500 real words**, intro paragraph with **NO heading** + **13 `<h3>` sections** (14 sections total counting the intro), `<h3>` headings + `<p>` paragraphs only. **No Markdown, no `##`.**
  Sections in order: Introduction (plain paragraph, no heading) | About and identity | Founding history | Country and headquarters | Founders and leadership | Activities and fields | Products and services | Markets and countries | Key achievements and milestones | Expansion, partnerships and investments | Standing and economic impact | Important facts | FAQ | Conclusion.
- Facts only from verified sources. Never invent data, dates or numbers. If the reliable information is not enough for 500 words, SKIP the company.
- Fill **all six SEO fields** (Arabic + English). NOTE — known site bug: the three English SEO fields never save (they have no `name` attribute); fill them anyway and report it honestly. The three Arabic fields save correctly.
- Status **Approved**, verification **2025-01-01 to 2050-12-31**.
- Verify the public page `/organization/<slug>`: logo visible, full description (intro paragraph + 13 `<h3>` sections, starting with a plain `<p>`), Verified badge.

## PHOTOS AND FACTS — SOURCING
- Fetch the portrait / logo from the **Manhom profile page (URL in the index)** or from any reliable source (official website, press, Wikipedia).
- **IMPORTANT: manhom.com is protected by Cloudflare Turnstile and the cloud browser often cannot pass it.** If a profile page does not open, use other public sources for the photo and the facts. Never invent anything.
- Compress any image larger than ~1 MB before upload: max 1200 px on the longest side, quality ~82 (the site rejects oversized images).

## REPORTING
- One combined report per **10 published entries**: names, record IDs, actual slugs, word counts, public links.
- Totals in every report: published new / duplicates skipped / remaining in your block.
- Report the **real hourly rate honestly** (the form takes ~6–8 minutes per entry). Do not claim a rate you did not measure.
- Never count unpublished work as achievement.
