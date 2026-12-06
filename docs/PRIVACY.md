# Flowshopper — Privacy

## 1. Data register

"Backend" means the web backend's files (`src-web/Backend/Data`). "Device" means the villager's browser storage (`localStorage`), which never leaves the device.

| Data | Purpose | Legal basis (GDPR) | Storage | Retention | Access |
|---|---|---|---|---|---|
| Villager identifier (`V-0042`, or a code for a new account) | Sign-in, linking orders and preferences | Contract (art. 6(1)(b)) | Backend | Until the villager erases their account | The villager; the backend; staff see a pseudonym only |
| Sign-in token (JWT, valid 60 min) | Authenticating each request | Contract | Browser memory only | Until the page is closed or 60 minutes | The villager's browser; the backend checks it |
| Signed-in identifier | Staying signed in after a reload | Strictly necessary for the service requested | Device | Until sign-out | The villager's browser |
| Allergies to avoid | Never suggesting a product that lists them, and warning on product pages | Explicit consent (art. 9(2)(a)): optional, declared by the villager, used only for that (the form says so) | Backend; recommendation service once connected | Until changed or erased | The villager; the backend; the recommendation service; support and manager staff under a pseudonym |
| Diets, favorite aisles | Matching suggestions to what the villager stated | Consent: optional, declared by the villager | Backend; recommendation service once connected | Until changed or erased | Same as above |
| The two consents | Knowing what may be recorded and sent | Legal obligation to prove consent (art. 7(1)) | Backend and device | Until changed or erased | The villager; the backend; support and manager staff under a pseudonym |
| Orders (articles and quantities, date) | Purchase history, "Buy it again" and other suggestions, "My data" | Contract | Backend | Until the account is erased (see section 8 for paid orders) | The villager; the backend; staff as totals (sales) and under a pseudonym |
| Recorded actions (cart additions and removals, searches, product pages opened, suggestions clicked or dismissed) | Feeding the recommendation system | Consent to personalized suggestions (art. 6(1)(a)) | Backend; recommendation service once connected | Until the villager withdraws consent or erases their data | The villager ("My data"); the backend; the recommendation service; staff as totals and under a pseudonym |
| Store features used (search, filters, comparison…) | Product analytics: improving the store | Consent to usage statistics (art. 6(1)(a)) | Device and back-office in mock mode; the backend has no route for it yet | Until erased | The analyst and manager staff, as totals |
| Display settings (text size, fewer suggestions) | Showing the store the way the villager asked | Strictly necessary for the service requested | Device | Until changed | The villager's browser |
| Cart and comparison list | Shopping | Contract | Device | Until emptied, or erased with the account | The villager's browser |
| Events not sent yet | Sending them at the next sign-in | Same as the event they hold | Device | Until sent (or erased with the account) | The villager's browser |
| Staff identifier and role | Back-office access | Legitimate interest (art. 6(1)(f)): running the store | Device (signed-in staff) | Until sign-out | The staff member |

## 2. Minimization

- **No name, email, postal address, phone number, birth date or password.** A villager signs in with their identifier only (ARCHITECTURE.md section 5), so none of these is needed.
- **No payment card data.** When online payment is built, card details will be typed on the payment provider's page and never reach Flowshopper.
- **No time on recorded actions.** The backend keeps what was done, not when.
- **No "suggestion shown" events sent to the backend**, and no record of mouse movements, scrolling or time spent on a page.
- **No third-party scripts, fonts or trackers.** Fonts are served by Flowshopper itself; the villager's browser contacts no other company.
- **Nothing guessed.** Diets, allergies and favorite aisles are only what the villager ticked; the store never infers them from purchases.

## 3. Consents

| Consent | Wording on the site | What it allows | If refused |
|---|---|---|---|
| Personalized suggestions | "Suggest products for me, based on my orders and what I look at" | Recording actions for the recommendation system, and personalized suggestions | No action is recorded; suggestions are the products popular on the island, still filtered by declared allergies |
| Usage statistics | "Count which parts of the store I use, to help improve it" | Counting which store features are used | Nothing is counted |

- **When.** Both are asked on the first visit, on the "Before you start" page, **unticked**, before anything is recorded. The store does not record anything before the villager answers.
- **Storage.** On the backend (`Consent_Personalization`, `Consent_Analytics`) and on the device.
- **Withdrawal.** At any time on the profile page, in "Suggestions and your data", with the same two checkboxes. From that moment nothing more is recorded or counted; events waiting to be sent for that purpose are dropped.
- **Without consent.** The account, declared preferences, cart and orders do not depend on these consents: they are needed to provide the store (contract), or declared by the villager for that purpose (section 1).

## 4. Pseudonymization and roles

In the back-office, a villager never appears under their identifier. They appear under a reference such as `P-0003S8Q`, computed from the identifier with a hash: the same villager always gets the same reference, so support can follow a request, but the reference cannot be read back into a villager number without the list of identifiers. Staff search villagers by reference only.

| Role | Sales and stock | Villager data | Data flow | Recommendations and usage |
|---|---|---|---|---|
| Manager | Yes | Yes | Yes | Yes |
| Stock | Yes | No | No | No |
| Support | No | Yes | Yes | No |
| Analyst | Yes | No | Yes | Yes |

"Sales and stock" and "Recommendations and usage" only show totals. "Villager data" shows one villager's declared preferences, consents, purchases and events, under their reference. A view outside the staff member's role is not offered, and opening it shows that it is not available.

## 5. Villagers' rights

- **Access.** The "My data" page shows everything the store keeps about the villager: what they declared (identifier, allergies, diets, favorite aisles, both consents), their orders, and the actions recorded for the recommendation system.
- **Rectification.** Declared preferences and consents can be changed at any time on the profile page.
- **Erasure.** "Erase my data" on the "My data" page, after a confirmation, calls `DELETE /api/v1/user`: the backend deletes the villager's file and their order files, and the store deletes the cart, the dismissed suggestions, the events not sent yet and the failed batches kept on the device, then signs the villager out. On the recommendation service's side, the backend must call `DELETE /villagers/{villager_id}` (CONTRACT.md section 6), after which the service answers `unknown_villager` for them and rejects their events; this call is not implemented in the backend yet (section 8).

## 6. Data shared with third parties

| Recipient | What is sent | Why |
|---|---|---|
| Recommendation service (AI team) | Villager identifier, declared preferences and personalization consent, recorded actions (only with consent), orders, erasure requests | Computing suggestions and their reason; respecting allergies and refusals |
| Payment provider (Stripe, test mode, not built yet) | Order amount and articles, never the villager's preferences or actions; the card is typed on the provider's page | Taking the payment |

No other party receives anything.

## 7. GDPR compliance

| Principle | How Flowshopper complies |
|---|---|
| Lawfulness, fairness, transparency | Each piece of data has a legal basis (section 1); consents are asked before anything is recorded, unticked, in plain words; "My data" shows what is kept |
| Purpose limitation | Allergies are used only to filter and warn, as the form says; recorded actions only for suggestions; usage counts only for improving the store |
| Data minimization | No name, email, address, password, card number or time of actions (section 2) |
| Accuracy | The villager can change what they declared at any time; nothing is guessed |
| Storage limitation | Data is kept while the account exists and deleted on erasure; device data is limited (at most 50 failed batches) |
| Integrity and confidentiality | Every request after sign-in carries a signed token; the browser only talks to Flowshopper; staff see pseudonyms and only the views of their role |
| Rights | Access, rectification and erasure from the store itself (section 5); withdrawal of consent at any time |
| Accountability | This register, CONTRACT.md and DECISIONS.md record what is collected and why |

## 8. Known limits

A real store would still need:

- **Stronger sign-in.** Knowing a villager identifier is enough to sign in as them.
- **A set signing key.** The backend uses a default key when `JWT_SECRET` is not set; it must always be set in production.
- **Erasure on the recommendation service.** The backend's `DELETE /v1/user` does not call the service yet, so a villager's data stays there until it does.
- **Retention periods.** There is no automatic deletion; recorded actions are kept as long as the account. Paid orders must also be kept for accounting (in France, 10 years), which conflicts with deleting them on erasure: they would need to be kept, separated from the villager's identity.
- **Backend logs.** The backend writes the client's address and the requested URL for every request to its console; their retention is not defined.
- **A keyed pseudonym.** The back-office reference is a plain hash of the identifier: anyone holding the list of identifiers could rebuild the references. A real store would use a secret key.
- **A data protection officer, a record of processing activities and a published privacy notice.**
