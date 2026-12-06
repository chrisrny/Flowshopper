# Flowshopper — Accessibility

## 1. Reference

The store and the back-office follow **WCAG 2.2, level AA**.

They were designed for the villager profiles of CONTRACT.md section 3, and for the needs the subject describes:

| Profile | Need | What the store does |
|---|---|---|
| Tortimer, wary beginner | Few steps, plain words, understand and ignore suggestions | Short lists (3 suggestions when asked, or on a phone), one plain sentence of reason per suggestion, a visible "Not for me" on each one, no animations |
| Gulliver, forgetful regular | Get the usual cart back | "Your usual products" and "Don't forget…" first on the home page, one button to add a whole list |
| Resetti, in a hurry | One look, done | Suggestions on the home page, nothing shown when the service is unsure |
| Villagers who can't read small prices | Larger text | A text size setting (normal, large, larger) on the profile page, on top of browser zoom |
| Villagers using a screen reader (Blathers wants to hear what is in his cart) | Everything reachable and announced | Labels on every control, headings and landmarks, announcements of cart changes and updates |
| Villagers who don't use a mouse | Everything by keyboard | Full keyboard journeys, visible focus, a skip link |

## 2. Conventions applied

| Convention (WCAG 2.2) | Where it applies | How it was checked | Status |
|---|---|---|---|
| 1.1.1 Text alternatives | Product icons are decorative and hidden from screen readers; charts have a name and an equivalent table | axe on every page | Done |
| 1.3.1 Information and relationships | Headings, landmarks (`header`, `nav`, `main`, `footer`), labelled form fields, tables with a caption and header cells | axe; unit tests find every element by its role and name | Done |
| 1.3.4 Orientation | Every page, in portrait and landscape | Phone tests run in portrait only | Landscape to check by hand |
| 1.4.3 Contrast (minimum) | All text, including prices and badges | axe colour contrast rule, desktop and phone | Done |
| 1.4.4 Resize text | Every page | Text size setting (up to "larger") and browser zoom | Setting done; 200 % zoom to check by hand |
| 1.4.10 Reflow | Every page | End-to-end tests on a phone-sized screen (412 px wide) | Done at 412 px; 320 px to check by hand |
| 1.4.11 Non-text contrast | Focus outlines, field borders, buttons | Chosen colours; axe where it applies | Done |
| 1.4.13 Content on hover or focus | Nothing appears on hover; no tooltips | By design | Done |
| 2.1.1 Keyboard | Store and back-office | Keyboard-only end-to-end journeys | Done |
| 2.2 / 2.3 No time limits, nothing flashing | Every page | No animations at all; `prefers-reduced-motion` also respected | Done |
| 2.4.1 Bypass blocks | Every page | "Skip to main content" link, tested in the keyboard journey | Done |
| 2.4.2 Page titled | Every page | Each page sets its title ("Your cart \| Flowshopper") | Done |
| 2.4.3 Focus order | On every page change, focus moves to the page heading | Keyboard journeys | Done |
| 2.4.7 Focus visible | Every control | `:focus-visible` outline in the theme colours | Done; to check by hand on a phone with a keyboard |
| 2.4.11 Focus not obscured | The phone cart bar and the comparison bar stay at the bottom of the screen | Not checked yet | To check by hand |
| 2.5.8 Target size | Buttons, links, checkboxes | Targets of at least 44 × 44 px; axe target size rule | Done |
| 3.1.1 Language of page | Every page | `lang="en"`; axe | Done |
| 3.3.1 / 3.3.2 Errors and labels | Sign-in, first visit, profile, checkout, "My data" | Errors in plain words, announced as alerts; on sign-in the error is also linked to its field | Done |
| 3.3.8 Accessible authentication | Sign-in | No password and no puzzle: the villager types their identifier | Done |
| 4.1.2 Name, role, value | Every control | axe; unit tests by role and name | Done |
| 4.1.3 Status messages | Cart changes, suggestions loaded or dismissed, back-office updates | One polite live region; messages that arrive within 0.5 s are grouped, more than three become "… and N other updates" | Done |

## 3. Screen reader tests

**To fill in after the tests.** The journey to test is the same for every row: sign in as `V-0042`, answer the first visit, listen to the home suggestions and their reasons, dismiss one with "Not for me", search "milk", open a product, add it to the cart, listen to the cart, change a quantity, go to checkout.

| Screen reader | Device and browser | Journey tested | Result |
|---|---|---|---|
| NVDA | Windows computer, Firefox | Store journey above | To fill in |
| VoiceOver | iPhone, Safari | Store journey above | To fill in |
| TalkBack | Android phone, Chrome | Store journey above | To fill in |
| NVDA or VoiceOver | Computer | Back-office: sign in as `nook`, read the best sellers chart through its table, open a villager | To fill in |

## 4. Automated checks

| Tool | What it covers | When it runs |
|---|---|---|
| axe (`@axe-core/playwright`), rules WCAG 2.0, 2.1 and 2.2, levels A and AA | Every store page (sign-in, first visit, home, search, product, cart, comparison, profile, "My data") and every back-office page, each on a desktop screen (1280 × 900) and a phone (Pixel 7). Any violation fails the test, and charts' tables are opened before the check | `npm run test:e2e`, in the continuous integration on every pull request to `main-web` and `main` |
| Playwright keyboard journeys | The reference journey and the back-office, with the keyboard only | Same |
| Testing Library (unit tests) | Elements are found by their role and accessible name, so a missing label fails a test | `npm test` and `npm run test:coverage`, in the continuous integration |

A pull request whose accessibility checks fail cannot be merged (TESTING.md section 6).

## 5. Back-office

- **Charts.** Each chart is a set of horizontal bars, with the value written at the end of each bar, one colour checked for contrast, and no hover effect. Its name ("Units sold, top 10", "Accepted events, last 7 days"…) is given to screen readers together with where to find the values. Under every chart, "Show as a table" opens a table with exactly the same values, with a caption and header cells.
- **Tables.** Every table has a caption. Wide tables scroll sideways inside a region that has a name and can be reached with the keyboard.
- **Status.** Stock and batch states ("Out of stock", "Low: 3 left", "Failed", "Accepted") are written in words next to a symbol, never shown by colour alone.
- **Updates.** The views update with their "Refresh" button. The update is announced once through the polite live region ("Data flow updated."), without moving the focus. Live updates through WebSockets are not built yet; when they are, they will go through the same grouped announcements, so a burst of updates is read as one message.
- **Roles.** A staff member only sees the views of their role; opening another one shows a plain message instead of an empty page.

## 6. Known limits

- The screen reader tests and the checks on a real phone are not done yet (section 3): until they are, problems that axe cannot see may affect screen reader users.
- Landscape, 320 px wide screens, 200 % zoom and text spacing are not checked yet: they may affect villagers who zoom in or use a small phone.
- Focus may be hidden behind the bottom bars on a phone (cart bar, comparison bar), which would affect keyboard users on a phone; not checked yet.
- On the back-office, chart values are in a table that has to be opened first: one more step for screen reader users.
- A new account's identifier is a long code, read out character by character in "Hello, villager …".
- Product names and descriptions come from the catalog and are in English only.
