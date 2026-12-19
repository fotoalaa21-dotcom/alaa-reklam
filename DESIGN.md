# DESIGN.md — Alaa Reklam (علاء ريكلام) Visual & UX System

> Plain-text design contract for **Alaa Reklam** (Arabic / Turkish / English e-commerce storefront & printing-house ERP). Every new page, modal, toolbar, and component must follow these tokens and rules.

---

## 1. Visual Direction & 60-30-10 Palette
- **Style:** Editorial Print-House — crisp light surfaces, subtle hairline borders, zero heavy drop-shadows, high contrast, dense-but-breathable admin tools.
- **60% Neutral Surfaces:**
  - Page background: `#fafafa` (`--bg-page`)
  - Card / modal surface: `#ffffff` (`--bg-card`)
  - Soft secondary surface: `#f4f4f5` (`--bg-soft-grey`)
  - Hairline border: `#e4e4e7` (`--border-card`)
- **30% Structural Typography:**
  - Primary strong text: `#18181b` (`--text-strong`)
  - Body text: `#27272a`
  - Secondary / muted text: `#52525b` (`--text-muted`)
- **10% Brand Accent (Brand Orange):**
  - Primary CTA / active accent: `#ea580c` (`--brand`)
  - Hover / pressed accent: `#c2410c` (`--brand-strong`)
  - Soft tint background: `#fff7ed` (`--brand-soft`)
  - Soft accent border: `#fed7aa` (`--brand-border`)
- **Semantic Feedback:**
  - Success: `#15803d` on `#dcfce7` (`--ok` / `--ok-soft`)
  - Warning: `#b45309` on `#fef3c7` (`--warn` / `--warn-soft`)
  - Danger / Delete: `#dc2626` on `#fee2e2` / border `#fecaca` (`--danger`)

## 2. Typography & Numbers
- **Font Family:** `'Cairo', system-ui, -apple-system, sans-serif` across both RTL and LTR.
- **Numbers:** Always use `font-variant-numeric: lining-nums tabular-nums;` for prices, counters, SKUs, and dimensions so columns align cleanly.
- **Bold Cap:** Treat `.font-black` as crisp `800` weight on Arabic Cairo (avoid synthetic over-bolding).
- **Heading Balance:** Apply `text-wrap: balance` on `h1`–`h4`.

## 3. Shape, Spacing & Elevation
- **Cards / Modals:** `rounded-2xl` (`16px` / `--radius-card`) with `1px solid #e4e4e7` and subtle shadow (`0 1px 2px rgba(24, 24, 27, 0.04)`).
- **Controls (inputs, selects, buttons):** `rounded-xl` (`10px`–`12px` / `--radius-control`), standard height `h-9` (compact toolbars) or `h-10` (primary search/filters).
- **Focus Ring:** `2px solid #ea580c` with `2px` offset on all focusable elements.

## 4. RTL / LTR & BiDi Rules (CRITICAL)
1. **Logical Positioning Only:** ALWAYS use `start-*`, `end-*`, `ps-*`, `pe-*`, `ms-*`, `me-*`, `text-start`, `text-end` instead of hardcoded `left-*`, `right-*`, `pl-*`, `pr-*`.
   - Search input icon sits at `start-3.5` with input padding `ps-10 pe-9` (never `right-3` + `pe-10`).
2. **Custom Select Chevrons:** Because global CSS removes native select arrows (`appearance: none; background-image: none;`), always place an explicit chevron icon at `end-2.5` with `pointer-events-none` and padding `pe-8` on `<select>` elements.
3. **Latin Measurement Units in Arabic Text:**
   - Wrap every number + Latin unit/dimension (e.g., `3 mm`, `4 mm`, `50x70 cm`, `23x32x6 cm`, `350gr`, `1.5 m²`) in **`<bdi dir="ltr">`** in UI previews (or `formatUnitsLtr()` for storefront strings) so browsers never visually flip `3 mm` into `mm 3`.
   - Always call `stripBidiMarks()` before saving edited text to Firestore so invisible BiDi control characters never pollute database records.
4. **Raw `<textarea>` / `<input>` Editing:** When an editable Arabic field contains Latin units, show a clean live preview bar (`المعاينة للزبون`) using `<bdi dir="ltr">` directly above the input box.

## 5. Admin Toolbar, Modals & Feedback
- **Centered Auto-Dismiss Popups:** Transient open/save notifications (`ActionCompletionModal` with `autoDismissMs > 0`) render **centered on screen** (`fixed inset-0 flex items-center justify-center pointer-events-none`) so the user never misses them and never has to click to dismiss.
- **Heavy Views (Excel Sheet):** Immediately show a centered loading overlay on click, auto-scroll to the sheet container once mounted, display a centered progress card while saving, and confirm in the center on completion.
- **Single-Row Action Toolbars:** Keep navigation tabs and primary action buttons cleanly aligned on one row (`overflow-x-auto` fallback on narrow screens), full-width search bar on its own row, and balanced responsive grid (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-5`) for filters.
- **Folder Review Badges:** Clearly distinguish customer-visible sidebar folders (`ظاهر للزبون في القائمة`) from internal table-only paths (`داخلي في الجدول فقط`).

## 6. Mobile UX
- **Mobile Keyboard Accessory Bar (`MobileKeyboardBar`):** Shown only on touch/mobile viewports (`md:hidden`) when an input/textarea is focused; tracks `window.visualViewport` to float directly above the keyboard with **Previous / Next** (scoped to the active modal/form), a field counter (`1/4`), and a prominent orange **Done (`تم`)** button using `preventDefault()` on pointer/mouse down to avoid keyboard flicker.
- **Smart Keyboard Hints:** Automatically supply `inputMode` (`tel` / `decimal` / `email`) and `enterKeyHint` (`search` / `next` / `done`) when missing.
