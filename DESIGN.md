# LifeTracker Design Language

A living reference for keeping every screen in LifeTracker calm, minimalist, fast, and consistent across all four themes (**Ancient Zen**, **Light**, **Dark**, **Midnight Ocean**).

Use this guide when designing new screens and when revisiting older pages that still use heavy cards, multi-tab docks, or noisy forms.

---

## 1. Core Principles

- **Calm over clever.** Strip away dashboards, decorative badges, and stats nobody checks regularly. Every element on the screen must answer a real question.
- **One scroll, not tab soup.** Avoid nested segmented tab bars inside pages. Lead with one focused `max-width: 560px` column; move deep charts and history into a dedicated **Trends** view (opened from a quiet header icon) and secondary controls into bottom sheets.
- **Plain human language.** Write like a thoughtful person, not a spreadsheet or banking app.
  - Prefer *"Today"*, *"Left"*, *"Safe / day"*, *"Fixed bills"*, *"One-off"*.
  - Avoid jargon like *"Burn rate"*, *"Runway"*, *"Discretionary"*, *"Variance"*, or *"Divide by 2"*.
- **Facts first, never repeat the same number.** Each figure should appear **once** in a view. Don't restate the hero amount inside the status sentence, a stat tile, and a single catch-all row below it. Prefer 2–4 word facts (`On track · ~₹882 spare`) over full sentences.
- **Speed is a design feature.** Never load an entire month or year of records just to open a page. Show only what answers the top question upfront, and load older activity on demand.

---

## 2. Surfaces: Soft Bands (Canonical Rule)

**Use Soft Bands — not ultra-flat hairlines alone, and not heavy nested cards.**

Approved from the `Calories` redesign (`src/styles/calories.css`, `.c-band`):

- Group related content into gentle translucent bands with a single `1px` border and `14px`–`16px` inner padding.
- Respect theme-specific surface tokens:
  - **Zen Paper:** flat rice-paper wash (`rgba(252, 249, 241, 0.82)`), ink hairline (`rgba(58, 46, 34, 0.14)`), `12px` radius, **no** `backdrop-filter`.
  - **Dark / Ocean / Light:** subtle translucent band (`--c-band-bg`), subtle hairline (`--c-band-border`), `18px` radius.
- **Never nest cards inside cards.** Inside a soft band, separate items purely with single hairline dividers (`border-top: 1px solid var(--border-subtle)`). Omit the border on the first item.
- Section titles inside bands are quiet uppercase micro-labels (`11.5px`–`12px`, `font-weight: 700`, `letter-spacing: 0.055em`, `--text-muted`).

---

## 3. Typography & Hierarchy

- **Display headings & hero numbers:** `var(--font-display)` (`Shippori Mincho` in Zen Paper; serif fallback).
- **Body & labels:** `var(--font-family)` (`Zen Maru Gothic` / system sans).
- **Tabular numerals everywhere:** `font-variant-numeric: lining-nums tabular-nums` on every number, column, chart label, and amount row.
- **Hero rhythm (shared by Habits, Calories, Finances):**
  1. **Top bar:** period switcher (`Label ▾ < >`) on the left, max 2–3 quiet circular icon buttons on the right (`Trends`, `Settings`, optional action).
  2. **One dominant serif figure** (`clamp(48px, 15vw, 72px)`–`88px`, `line-height: 0.9`, `letter-spacing: -0.035em`) paired with a short label and small subtitle.
  3. **One thin horizontal progress bar** (`5px`–`6px` height, rounded caps, optional subtle vertical pace tick showing expected progress through the period).
  4. **One plain-English status sentence** beneath the bar (when helpful).
  5. **3-column summary stats strip** directly underneath — bold serif figure + muted label, **no enclosing card box**.
  6. **2–3 Soft Bands** below for the actionable core only.

---

## 4. Color Restraint

- **One primary fill accent per theme** (`--zen-indigo` `#3b566f` in Zen Paper, `#8461dd` Dark, `#23a58d` Ocean, `#5a67d8` Light).
- **One warning/over accent** (`--c-over` / persimmon `#bd5f2b` in Zen Paper) used strictly when over a budget/limit or spending ahead of pace.
- **Danger red** (`--danger` / vermilion `#b4412c` in Zen Paper) strictly for destructive actions (`Delete`) and errors.
- Category indicators use small **`7px`–`8px` dots** and thin **`4px` progress bars** — never rainbow card borders, glowing outlines, gradient text, or neon shadows.

---

## 5. Persistent Actions & Navigation

- **Keep `+` at the very top right inside a gentle sticky header.** Rather than a floating bottom-right button (which feels awkwardly stranded on short views), keep the quiet top bar sticky while scrolling so the period switcher, **Search**, **Trends**, **Settings**, and **`+`** stay reachable everywhere without cluttering the bottom edge.
- **Top bar layout (compact even on `360px` mobile):** period switcher (`Label ▾ < >`) on the left; quiet icon buttons (`Search`, `Trends`, `Settings`, `+`) on the right.
- Use bottom sheets (mobile) / centered rounded sheets (desktop, `max-width: 500px`) for adding, editing, global search, settings, and category/subcategory management.

---

## 6. Forms & Inputs (Strict User Preferences)

- **No auto-focus blinking caret on sheet open** for hero numeric / amount inputs. Opening an Add or Edit sheet should feel calm — let the user tap the input when ready to type.
- **No numeric stepper arrows (`▲` / `▼`).** Never use bare `type="number"` inputs for money, budgets, limits, or counts. Use `type="text"` with `inputmode="decimal"` (amounts) or `inputmode="numeric"` (whole numbers), stripping invalid characters in JS so users simply type or erase.
- **Natural split-bill wording.** Show tappable chips: **`Just me`**, **`Between 2`**, **`Between 3`**, **`Between 4`**, and **`Custom`** (which reveals a clean inline whole-number input and previews each person's share). Avoid dropdowns with `"÷2"` or `"Divide by"`.
- **Underline inputs & pill chips** inside sheets instead of heavy boxed input grids.
- **Categories & subcategories management:** Every category row in Settings opens a detail view (with `‹ Back`) where the user can edit name/color, **add or remove subcategories**, and safely delete the category at the bottom. Also offer a quiet **`+ New`** chip inside Add forms so users never hit a dead end.

---

## 7. Trends & Comparisons

- **Keep multi-month bar charts and deep category breakdowns off the main page.** They belong in **Trends**, accessed via the quiet chart icon in the top bar.
- **Period consistency rule:** Every insight, top category, biggest day, and delta label in Trends must compare **like with like** for the active tab:
  - `6 Months` tab (picking e.g. `Oct`) compares **`Oct` vs `Sep`**.
  - `Last 7 Days` tab compares **`this week` vs `last week` (the prior 7 days)** — never vs last month.
- Limit insights to the **3 most useful plain-English takeaways** (e.g., top category, weekends vs weekdays, biggest single day with category).

---

## 8. Budgets, Fixed Bills, Search & Performance

- **Support multiple user-defined budgets** (for example, **`Needs`** and **`Wants`**, each linked to chosen categories), rather than assuming only one monolithic cap.
- **Keep fixed recurring bills separate** from daily discretionary spending (e.g., one quiet row: *"Fixed bills & subscriptions · tracked separately"*), so daily pace stays honest.
- **Allow ignoring big one-offs** (configurable threshold, e.g., `Off`, `≥₹2k`, `≥₹3k`, `≥₹5k`) from the daily pace calculation, while still counting them in actual monthly totals.
- **Global on-demand search (any month, any day):** Provide a **Search** icon in the top bar that opens a dedicated search sheet querying *all* transactions across every month and day (by note, category, subcategory, month, or specific date) via a targeted server query only when used.
- **On-demand Activity — one clean action, not button spam:**
  - Never load full historical lists on initial paint.
  - Current month: show summary totals + **today's entries** first, with **one** clean `Show earlier in <Month>` toggle/action (rather than repeated stacked `"Load more"` buttons).
  - Past months: show summary totals first, with **one** clean `Show <Month> activity` action to load that month on demand.
- **Newcomer empty states:** Provide a calm headline, one-line explanation, primary CTA, and secondary outline CTA — zero dead charts or intimidating jargon.

---

## 9. Audit Checklist for Revisiting Older Pages

When updating older screens in this repo to match this design language:

- [ ] Replace multi-card grids and nested rounded cards with **Soft bands** + hairline-divided rows.
- [ ] Replace stacked sub-tabs with a single `560px` column + quiet top-bar icons (`Trends` / `Settings`).
- [ ] Replace bare `type="number"` inputs (spinner arrows) with `type="text" inputmode="decimal|numeric"`.
- [ ] Remove auto-focus on sheet open where a blinking cursor hurts calm presentation.
- [ ] Remove neon glows, gradient text fills, and colored top/left card border accents.
- [ ] Ensure every number uses `font-variant-numeric: lining-nums tabular-nums`.
- [ ] Replace upfront bulk history fetches with lightweight summary data + one clean on-demand show/load action and a global search sheet.
- [ ] Ensure every category/parent group lets users add and remove subcategories cleanly inside its detail sheet.
- [ ] Confirm Trends/analytics tabs compare matching periods (week vs last week, month vs last month).
- [ ] Check all four themes (**Ancient Zen**, **Light**, **Dark**, **Midnight Ocean**) plus **360px mobile** width and the **newcomer empty state**.
