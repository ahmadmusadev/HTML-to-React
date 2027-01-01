## Mandatory Standards for Every Change

These standards apply to EVERY feature, bug fix, UI change, database change, refactor, or modification made anywhere in this project, unless the user explicitly tells you otherwise.

### 1. No Emojis or Decorative Icons

- Never add emojis anywhere in the application.
- Never use emoji characters as UI icons.
- Do not add decorative icons to buttons, headings, cards, alerts, badges, navigation, menus, empty states, or messages.
- Keep the interface professional, clean, and text-focused.
- Do not reintroduce emojis that were previously removed.

### 2. Light Mode and Dark Mode

Every UI change must work correctly in BOTH light mode and dark mode.

Before considering a UI change complete:

- Check text contrast in light mode.
- Check text contrast in dark mode.
- Check backgrounds, cards, borders, inputs, dropdowns, tables, modals, buttons, badges, and alerts in both modes.
- Ensure no text becomes invisible, too faint, or visually confusing in either mode.
- Do not solve a light-mode problem by creating a dark-mode problem, or vice versa.
- Preserve the existing theme system rather than introducing unnecessary independent colors.
- **Success, Error & Notification Alerts Styling in Both Modes**:
  - Every alert, notification, toast, banner, or confirmation message (such as "کامیابی سے محفوظ ہو گیا" or error notices) MUST have dedicated, distinct color styling for Light Mode and Dark Mode.
  - **Light Mode Alerts**: Use soft light-tinted backgrounds with dark text and pastel borders (e.g., success: background `#f0fdf4`, border `#bbf7d0`, text `#166534`).
  - **Dark Mode Alerts**: Never leave bright white or pale-pastel backgrounds in dark mode. Use deep, subtle dark tones with high-contrast readable light text and muted borders (e.g., success: background `#064e3b`, border `#047857`, text `#86efac` / `#6ee7b7`; error: background `#451a1a`, border `#7f1d1d`, text `#fca5a5`). Ensure alert banners blend harmoniously into dark mode without glaring white patches.
- **Large Heading Banners (`h2` / Page Heading Banners) Contrast in Light Mode & Dark Mode**:
  - In this application, page headings, large heading banners, and `<h2>` elements use a dark accent gradient background in Light Mode (`background: linear-gradient(135deg, var(--accent) 0%, var(--accent-light) 100%)`).
  - Therefore, the text color of these heading banners MUST ALWAYS BE CRISP PURE WHITE (`color: #ffffff !important;`, `-webkit-text-fill-color: #ffffff !important;`), NEVER black, dark gray, or dark blue (`var(--accent)` or `#000000`).
  - Never allow any component-specific class or heading style to inadvertently set dark text (`color: var(--accent)` or `color: var(--text)`) over the dark blue heading banner.
  - In Dark Mode, heading banners similarly maintain pure white text (`color: #ffffff !important;`) on their dark background.

### 3. Mobile Responsiveness

Every UI change must be responsive.

Check the feature at:

- Desktop width
- Tablet width
- Mobile width

Ensure that:

- No horizontal overflow is introduced.
- Tables remain usable on small screens.
- Forms remain readable and usable.
- Buttons do not become unnecessarily cramped.
- Text does not overlap.
- Modals and dialogs fit within the viewport.
- Navigation remains usable.
- Important content remains accessible without awkward scrolling or broken layouts.
- Touch targets are sufficiently usable on mobile devices.

Do not optimize only for desktop.

### 4. Professional UI/UX

Every new or modified interface must maintain a professional, modern, clean, and consistent design.

Follow these principles:

- Use consistent spacing.
- Use consistent typography.
- Use consistent border radius, borders, shadows, and component sizing.
- Maintain clear visual hierarchy.
- Keep layouts simple and uncluttered.
- Avoid unnecessary decorative elements.
- Use clear and meaningful labels.
- Keep primary actions visually distinguishable from secondary actions.
- Maintain consistency with the existing application design system.
- Do not introduce a completely different visual style for a single feature.

### 5. Accessibility and Readability

Whenever UI is modified:

- Maintain sufficient text/background contrast.
- Ensure form labels are understandable.
- Do not rely only on color to communicate important information.
- Make interactive controls clearly identifiable.
- Preserve keyboard accessibility where applicable.
- Ensure text remains readable at different screen sizes.
- Avoid excessively small text.

### 6. RTL and Urdu Support (Strict Right-To-Left Table & File Direction)

This application uses RTL and Urdu content.

Whenever ANY UI component, table, document, or file import/export is handled:

- **Mandatory RTL Table & Document Direction for Import & Export**:
  - In Urdu, all tables, documents, spreadsheets, reports, and printouts MUST strictly read and count columns from **Right to Left (RTL)**, NEVER from Left to Right (LTR).
  - **File Import Parsing**: Column 1 / the primary identifier (e.g., Serial No `نمبر شمار`, Roll No `رول نمبر`) starts at the RIGHTMOST column of the visual document/table. The system must always parse and count columns in RTL order (or automatically reverse LTR extractions) so that Column 1 is on the right.
  - **File Export (Excel .xlsx, Word .docx, PDF / Print)**:
    - Every exported table MUST be configured for Right-to-Left (RTL) reading.
    - In Excel (.xlsx): The workbook MUST have right-to-left view enabled (`wb.Workbook = { Views: [{ RTL: true }] }`) so that Column A is situated at the far right and columns progress to the left.
    - In Word (.docx): Tables MUST have `visuallyRightToLeft: true` (`<w:bidiVisual/>`), with all text paragraphs marked `bidirectional: true` and aligned to the right/center, so that Column 1 (`نمبر شمار`) appears on the rightmost edge and columns flow from right to left.
    - In PDF & Print sheets: HTML document and tables MUST have `dir="rtl"` with right-to-left layout so Column 1 is at the far right.
- Preserve RTL layout behavior across all pages, components, and modals.
- Ensure Urdu text aligns correctly.
- Ensure Arabic/Urdu text does not overlap or break.
- Preserve appropriate Urdu typography.
- Check mixed Urdu/English content carefully.
- Do not introduce unnecessary LTR behavior into RTL interfaces.
- Ensure inputs, labels, dropdowns, tables, and dialogs behave correctly in RTL.
- **Mandatory AGENTS.md Adherence**: Every time, the agent MUST clearly read and strictly follow all instructions and standards in `AGENTS.md` before making any changes.

### 7. Existing Functionality Must Be Preserved

When implementing a requested change:

- Modify only what is necessary.
- Do not unnecessarily rewrite unrelated components.
- Do not remove existing functionality unless explicitly requested.
- Do not change unrelated UI or business logic.
- Do not silently alter existing database behavior.
- Check for regressions in related functionality before completing the change.

### 8. Database and Supabase Migration Rule

Whenever a database schema change requires a Supabase migration:

- Always create/update the corresponding migration file in `supabase/migrations/`.
- Verify that the migration file accurately represents the database change.
- Verify migration history alignment between Supabase and Git.
- Include the migration file in the same Git commit as the related application change.
- Never leave a Supabase migration applied remotely without its corresponding Git migration file.
- Never delete or rewrite historical migrations merely to make a Preview check pass.
- Never modify Supabase migration tracking metadata as a shortcut.
- Prefer safe, idempotent SQL where appropriate.
- Before committing, verify that all required migration files are present in Git.

### 9. Git and Commit Discipline

Before committing any change:

- Review `git status`.
- Review `git diff`.
- Confirm that only intended files were modified.
- Do not include unrelated changes in the commit.
- Use a clear and meaningful commit message.
- Push to the intended branch only.
- After pushing, verify the resulting GitHub check status when applicable.

### 10. Build and Regression Verification

Before declaring a change complete:

- Run the project's appropriate validation/build checks.
- Check for syntax or compilation errors.
- Check for obvious runtime errors.
- Verify the changed feature itself.
- Verify closely related functionality that could reasonably be affected.
- Do not claim that something is fixed unless it has actually been verified.

### 11. Do Not Guess

If an issue involves:

- Supabase
- GitHub
- Database schema
- Migration history
- Authentication
- Existing application behavior
- Build/deployment failures

Use the available MCP tools and repository information to investigate the actual current state before making assumptions.

Do not invent database state, Git history, file contents, check results, or deployment status.

### 12. Minimal and Focused Changes

For every user request:

- Focus primarily on the change the user explicitly requested.
- Do not unnecessarily modify previously completed features.
- Do not introduce unrelated refactoring.
- Do not redesign unrelated pages or components.
- Keep the change as small and controlled as reasonably possible.

### 13. Final Verification Checklist

Before reporting a change as complete, verify:

[ ] No emojis or decorative icons were introduced.
[ ] Light mode works correctly.
[ ] Dark mode works correctly.
[ ] Desktop layout works correctly.
[ ] Tablet layout works correctly.
[ ] Mobile layout works correctly.
[ ] RTL/Urdu layout works correctly.
[ ] Existing related functionality still works.
[ ] No unrelated files were unnecessarily modified.
[ ] Database migrations are synchronized with Git when applicable.
[ ] Git status/diff has been reviewed.
[ ] Appropriate build/tests/checks have been completed.
[ ] The actual result has been verified rather than assumed.

### Browser Verification Rule

Whenever you open a browser to inspect, test, verify, or interact with the application, **do not use the local `localhost` version of the project**.

Always use the **latest live version deployed on GitHub Pages** as the browser testing and verification environment. The live GitHub version may contain updates and changes that are not yet reflected in the local `localhost` version, so testing localhost can produce outdated or misleading results.

Before performing any browser-based verification, make sure you are accessing the correct **live GitHub Pages URL**. Use the live deployment as the source of truth for the application's current UI, behavior, and functionality.

Only use `localhost` when the task specifically requires testing an unreleased local change or when live deployment testing is not applicable.

### 14. Madrasa Lifecycle & Access Control Standards

Whenever madrasa status or lifecycle operations are modified:

- **Access Enforcement**: Access control for disabled madrasas is enforced at both route level (`ProtectedRoute.jsx`) and context level (`MadrasaContext.jsx`).
- **Urdu Suspension Notice**: When an institution status is `disabled`, access for regular users (admins and teachers) must remain blocked with an Urdu suspension notice and sign-out button, while `super_admin` retains unrestricted management access.
- **Permanent Deletion**: Permanent deletion of madrasas must always use the atomic `delete_madrasa_completely(p_madrasa_id UUID)` RPC function to cleanly delete child records across all 10 tables (`exam_results`, `exam_miqdar`, `staff_attendance`, `staff`, `student_attendance`, `hifz_half_year_records`, `hifz_records`, `fees`, `students`, `classes`) and delete associated child user accounts from `auth.users` (excluding `super_admin`) so emails can be re-registered without orphaned records.
- **Dark Mode Contrast for Badges**: The Mohtamim Admin badge under dark mode must maintain high contrast with a black background (`#09090b`), dark border (`#27272a`), and clear white text (`#f4f4f5`).
- **No Emojis**: All status pills, action buttons, modals, and suspension screens must remain strictly text-only without emojis or decorative icons.

### User-Facing Language Rule & Contemporary Common Urdu Standard

All messages displayed to the user within the application and assistant communications must be written in **Urdu**, not English.

- **Contemporary & Common Urdu Terminology Rule (مروجہ و آسان فہم اردو اصطلاحات کا ضابطہ)**:
  - کوئی بھی اردو جو لکھی یا ترجمہ کی جائے گی، وہ اتنی زیادہ کتابی یا فصیح و بلیغ نہیں ہونی چاہیے کہ موجودہ رواج کے مطابق صارف کے لیے اس لفظ کو سمجھنا ہی مشکل یا مبہم ہو جائے۔
  - عام تکنیکی اور یوزر انٹرفیس اصطلاحات (Technical & UI terms) کے لیے غیر مانوس، مبہم یا پرانے کلاسیکی الفاظ کے بجائے آج کل مروجہ الفاظ کو **اردو رسم الخط** میں لکھا جائے تاکہ ہر صارف آسانی سے سمجھ سکے:
    * مثلاً **"طباعت"** کے بجائے **"پرنٹ"** / **"پرنٹ نکالیں"**۔
    * **"کلید"** / **"کلید دبائیں"** کے بجائے **"بٹن"** / **"بٹن پر کلک کریں"**۔
    * **"برقی ڈاک"** کے بجائے **"ای میل"**۔
    * **"خفیہ کلمہ"** کے بجائے **"پاسورڈ"**۔
    * **"داخلہِ نشست"** کے بجائے **"لاگ ان"** اور **"خروج"** کے بجائے **"لاگ آؤٹ"**۔
    * **"اجتماعی درآمد و برآمد"** کے بجائے **"بلک امپورٹ اور ایکسپورٹ"**۔
    * **"محفوظات"** کے بجائے **"ڈیٹا بیس"** / **"ریکارڈز"**۔
    * **"ہم وقت سازی"** کے بجائے **"آٹو سنک (Auto-Sync)"**۔
    * **"تاریک منظر"** اور **"روشن منظر"** کے بجائے **"ڈارک موڈ"** اور **"لائٹ موڈ"**۔
    * **"گراری"** اور **"فہرست نامہ"** کے بجائے **"سیٹنگز مینو"** اور **"ڈراپ ڈاؤن مینو"**۔
  - بنیادی مقصد یہ ہے کہ تمام پیغامات اور رہنمائی اردو رسم الخط میں ہی رہے لیکن روزمرہ کے سافٹ ویئر استعمال کے لیے زبان واضح، جدید، عام فہم اور فطری ہو، غیر ضروری طور پر ثقیل یا مبہم نہ ہو۔

This includes, without limitation:

* Error messages
* Success messages
* Confirmation messages
* Warning messages
* Validation messages
* Alerts and notifications
* Form submission messages
* Permission/access messages
* Empty-state messages
* Loading/status messages
* Delete, update, save, and other action confirmations

The user-facing interface should use clear, natural, and professional **Urdu** throughout. English should not appear in user-facing messages unless it is technically necessary, such as a proper name, standard technical term, or user-provided content.

**Important:** This rule applies to all current and future features and changes. Whenever you add or modify functionality, check that every new user-facing message follows this Urdu-language requirement.

## Print / Report Printing Rules

- This rule applies to all reports and prints, except Fee Print.
- Page Size: Must be A4.
- Color Mode: Must be Black & White only. Do not use colored prints.
- Background: Must always be White. Do not use colored background, gradient, or dark sections.
- Text Color: Must always be Black.
- For tables and headings, use only Black text on White background. Light Gray border is allowed.
- Design must be clean and print-friendly with low ink usage.
- Always ensure the print comes out neat and clear.
- This rule does NOT apply to Fee Print.

## Branching Rule - MUST FOLLOW

1. NEVER work directly on `main` branch.
2. For EVERY new conversation / session, create a separate branch FIRST before writing any code:
   `conversation/<date>-<short-topic>`
   Example: `conversation/2026-11-19-hide-ai-ustad`
3. Complete the full work of THAT conversation in that branch only. Do NOT mix two conversations in one branch.
4. Test it fully in that branch before merging.
5. Merge to `main` ONLY after work is 100% complete, no old feature is broken, and user confirms: "Merge it"
6. If user asks for a small fix in same conversation, stay in the SAME conversation branch. Only use `fix/<fix-name>` if user starts a NEW conversation only for a fix.
7. Do NOT merge without user approval. Do NOT push directly to `main`.
8. If user starts a NEW conversation, ALWAYS check current branch first. If still on old conversation branch, switch to `main`, pull latest, then create new conversation branch.


## Local Testing Rule - MUST FOLLOW

After completing ANY new feature, update, or fix:

1. Run the project locally first.
2. ALWAYS provide the local host link at the end, for example:
   `http://localhost:5173` or `http://localhost:3000`
3. Do NOT ask for deployment until user has checked it locally.
4. Wait for user confirmation after local check.
   Only deploy / merge after user says: "OK, deploy it"

Do NOT skip local testing.


## A4 Print Standard (every print, report and sheet EXCEPT Fee Print)

Reference implementation: src/pages/PayrollPrint.jsx and PayrollPrint.css. Shared files:
src/styles/a4-print.css and src/utils/printPage.js.

1. Page setup (mandatory): do NOT use named @page rules or the CSS `page:` property (Chrome ignored them
   here and the global A5 landscape rule in print.css won). Call applyPrintPage('portrait' | 'landscape')
   from src/utils/printPage.js inside the same requestAnimationFrame callback, immediately before adding
   the printing-<feature> body class and calling window.print(). Run the returned cleanup everywhere the
   body class is removed (afterprint, close button, Escape, effect cleanup, unmount). It injects
   `@page { size: A4 ...; margin: 12mm 15mm; }` as the last element of <head>, which overrides the global
   A5 rule. NEVER edit or remove the global @page A5 landscape rule or any Fee rule in print.css.
2. Margins: 15 mm left and right, 12 mm top and bottom. Never 0 and never smaller.
3. Type scale (equal to the Fee receipt's printed text): use the variables in a4-print.css, pt units only.
   Standard tier: title 20pt (800), heading 16pt, table header 14pt, table cell 13.5pt, meta/footer 12pt,
   line-height 1.35 (never below 1.3; Nastaliq needs it). Dense tier (wide landscape tables): header
   11pt, cell 10.5pt, line-height 1.3. Nothing in any print may be smaller than 10pt.
4. Compact rows: cell padding 2px 6px (dense 1.5px 3px). No min-height, no spacer blocks, no decorative
   gaps. Goal: the fewest pages at this text size.
5. Structure: wrap the document in .print-a4-sheet plus .print-a4-sheet--portrait or --landscape; tables
   use .print-a4-table (plus .print-a4-table--dense); every amount or number cell gets .print-a4-num
   (never wrapped, never clipped: no ellipsis, no overflow hidden). The table header repeats on every
   page, rows never split across pages, the signature block stays together. Shared class names carry the
   print-a4- prefix because generic names such as .a4-table collide with Admissions.css.
6. Colour: pure white page, black text, 1px light-gray (#bdbdbd) borders only. No fills, gradients,
   shadows, print-color-adjust or theme colours. Screen decoration (for example the body::before texture
   in index.css) and the dark-mode, Entry and Admissions table rules are neutralized by the isolation
   rules (a4-print.css plus a body.printing-<feature> block in print.css): add such a block for every new
   feature class, additive only.
7. Print path: render through <PrintPortal>; add and always remove the printing-<feature> class on
   document.body; use StrictMode-safe print-once logic (marker set inside the animation frame, keyed per
   target); show an on-screen toast with a close button and support Escape; apply role checks the feature
   needs.
8. Language and fonts: Urdu-only labels; use the app's font stack ('Alvi Nastaleeq' first).
9. The browser's own header/footer (date, title, URL) cannot be removed by CSS: users untick
   "Headers and footers" in the Chrome print dialog.
10. Automated guards: add every new print stylesheet to src/styles/A4PrintStandard.test.js (no margin 0,
    no print-color-adjust, minimum font sizes, white/transparent backgrounds, no ellipsis). Tests cannot
    prove the paper output.
11. Acceptance (required before any print is called done): save as PDF with Paper size A4, Margins
    Default, Headers and footers off, Background graphics off, then check: page size 595x842 pt (portrait)
    or 842x595 pt (landscape), margins about 15 mm left/right and 12 mm top, every amount printed in
    full, expected page count, and owner approval of the PDF.
12. Fee Print is exempt: never touch Fees.jsx, Fees.css, FeeReceiptModal.jsx or the Fee rules in print.css;
    the global A5 landscape @page stays for it.
13. No English text: every label, title, subtitle, column heading and note printed on an A4 document
    must be Urdu only. Only values entered by users (names, numbers, dates) may contain Latin
    characters. Fee Print is exempt. A test must fail if a print's static labels contain Latin
    letters.

Note: The exam forms (blank and filled) are an approved exception to this A4 standard (6mm margins on all sides, fonts below 10pt).
