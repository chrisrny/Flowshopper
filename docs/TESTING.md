# Flowshopper — Testing (Web)

## 1. Strategy

| Level | What is tested | Why at this level |
|---|---|---|
| Unit (Vitest, jsdom) | Pure logic (allergen wording, search, mock recommendations, event queue, recommendation client), each store client against fake server answers shaped like CONTRACT.md, and whole pages rendered in memory | Fast (a few seconds), precise when something breaks, and the only level that can test every error case of the backend and the recommendation service |
| End-to-end (Playwright) | The built site in a real browser, in mock mode: the reference journey, failure cases, keyboard-only use, the back-office | Checks what a villager really does, on a computer and on a phone, including the layout |
| Accessibility (axe, in the end-to-end tests) | WCAG 2.2 A and AA rules on every page | Catches the problems a machine can see, on every pull request |
| Manual | A real smartphone and a screen reader | What no automated tool can judge: whether the store is understandable when heard, and comfortable on a real phone |

The tests run against the mock, not against the backend or the recommendation service, so they need no server and give the same result on every machine. The HTTP client is tested at unit level with fake answers that follow the contract; it was also run against the real backend with a scripted journey (sign-in, first visit, search, cart, "My data", new account, erasure).

## 2. Unit tests

Tests live in `test/web/unit`.

| File | Main areas covered |
|---|---|
| `product.test.ts` | Allergen wording (a product without listed allergens is never called safe; only declared allergens are warned about), product names, prices, sizes, food and non-food |
| `search.test.ts` | Matching words in names first (plurals included), word normalization, aisle filter, sorting by price, unit price and name |
| `mockReco.test.ts` | Mock recommendations: allergen and diet filters, cold start, "Buy it again" intervals, "Replace with…", reasons |
| `reco.test.ts` | Recommendation client: time limits, empty answers, search reordering that falls back to the original order |
| `events.test.ts` | Event queue: consents per purpose, batches, retries, failed batches, sending when the page closes, change of villager |
| `stores.test.ts` | Mock store; HTTP client: every route of CONTRACT.md section 11, the token, `/api/v1/telemetry` one event at a time, the outbox, error shapes, missing routes |
| `app.test.tsx` | Whole pages: sign-in, first visit and consents, suggestions and "Not for me", cart, checkout, profile, "My data", erasure |
| `backoffice.test.ts` | Pseudonyms, roles, event validation against the contract, simulated traffic, the four back-office reports, the HTTP back-office client |
| `backoffice-app.test.tsx` | Staff sign-in, views refused to a role, simulated sessions left out by default, store features counted only with consent |

## 3. End-to-end tests

Every journey runs on two screens: a desktop (Chrome, 1280 × 900) and a phone (Pixel 7, 412 × 915, touch). The site is built and served in mock mode: the in-browser mock of the backend and of the recommendation service, built from the CSV files by `npm run mock:data`. The recommendation service being down is simulated with the mock's `fs.mock.recoDown` switch.

| Journey | File |
|---|---|
| Search, compare, fill the cart, redo the usual cart and pay | `journey.spec.ts` |
| The store keeps working when the recommendation service is down | `journey.spec.ts` |
| A villager who avoids gluten is warned and offered a replacement | `journey.spec.ts` |
| The whole journey with the keyboard only (desktop) | `journey.spec.ts` |
| Accessibility of every store page | `accessibility.spec.ts` |
| Staff sign-in and every back-office page are accessible | `backoffice.spec.ts` |
| A villager's actions reach the back-office, under a reference, for the support role | `backoffice.spec.ts` |
| The back-office with the keyboard only | `backoffice.spec.ts` |

## 4. Accessibility checks

- **Automated, in the continuous integration:** axe with the WCAG 2.0, 2.1 and 2.2 rules (A and AA) on every store and back-office page, desktop and phone; any violation fails the build. The keyboard-only journeys check that everything can be reached without a mouse. In the unit tests, elements are found by their role and accessible name, so a missing label fails a test.
- **Manual:** screen reader journeys (NVDA, VoiceOver, TalkBack) and checks on a real phone, described in ACCESSIBILITY.md section 3 and in section 7 below.

## 5. Coverage

- **Threshold:** 60 % of lines, functions, branches and statements, checked by `npm run test:coverage`; below it, the command fails and so does the continuous integration.
- **Why 60 %:** it is the minimum the subject asks for, and it is enough to catch a large part of the code added without tests, without pushing tests on code that only wires things together. The suite is well above it: about 93 % of lines and 81 % of branches.
- **Least covered part:** `src/api/store.ts` (about 33 %), the code that picks the mock or the HTTP client when the site starts. Unit tests give the clients directly to the pages, so this choice only runs in a real browser, where the end-to-end tests cover it. The "page not found" page is not covered by any test.

## 6. Continuous integration

The workflow `.github/workflows/web.yml` runs on every pull request to `main-web` or `main` that changes `src-web`, `test/web`, `assets` or the workflow, and on every push to `main-web`:

1. Install the dependencies (`npm ci`).
2. Build the mock data from the CSV files (`npm run mock:data`).
3. Check the types (`npm run typecheck`).
4. Run the unit tests with the coverage threshold (`npm run test:coverage`).
5. Install Chromium for Playwright.
6. Run the end-to-end and accessibility tests (`npm run test:e2e`).
7. If anything failed, upload the Playwright report (kept 7 days).

Any failing step marks the pull request as failed: a type error, a failing unit test, coverage under 60 %, a failing journey or an accessibility violation. **To fill in:** confirm that branch protection on `main-web` requires this check (GitHub → Settings → Branches), so that a failed check blocks the merge.

## 7. Manual checks

**To fill in after the checks.**

| Check | Device and browser | When | By whom | Result |
|---|---|---|---|---|
| Reference journey on a real smartphone, portrait and landscape | To fill in | To fill in | To fill in | To fill in |
| Reference journey with a screen reader | To fill in (see ACCESSIBILITY.md section 3) | To fill in | To fill in | To fill in |
| Back-office with a screen reader | To fill in | To fill in | To fill in | To fill in |
| Store connected to the real backend (`VITE_API_MODE=http`) | Desktop, Chromium | 2026-12-06 | Scripted journey | Sign-in, first visit, search, cart, "My data", new account and erasure work; checkout says ordering is not open yet (no route on the backend). To repeat by a team member once the backend serves every route |

## 8. Running the tests

```bash
cd src-web
npm run typecheck
npm test
npm run test:coverage
npx playwright install chromium
npm run test:e2e
```

| Kind of test | Command |
|---|---|
| Types | `npm run typecheck` |
| Unit | `npm test` |
| Unit with coverage | `npm run test:coverage` |
| End-to-end and accessibility | `npm run test:e2e` (`PW_CHROMIUM_PATH=/path/to/chromium` to use an installed browser) |
