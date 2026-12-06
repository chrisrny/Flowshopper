# Flowshopper — Instrumentation

## 1. Purposes

The store measures two things, each with its own consent and its own destination:

1. **Feeding the recommendation system** (consent "Suggest products for me, based on my orders and what I look at"): what the villager adds to the cart, searches, opens, and does with suggestions, so the service can suggest the right products and learn which suggestions help. These events follow CONTRACT.md section 4.
2. **Product analytics** (consent "Count which parts of the store I use, to help improve it"): which store features are used, discovered or never used, so the Web team knows what to improve. These events never go to the recommendation service.

Nothing is recorded before the villager answers the first visit, and nothing is recorded for a purpose they refused (PRIVACY.md section 3).

## 2. Event catalog

Every event carries `event_id` (unique), `type`, `villager_id`, `timestamp` and a `payload`. In `http` mode the backend receives recommendation events through `POST /api/v1/telemetry`, translated to its vocabulary (last column).

| Event | Trigger | Payload | Purpose | Consent | Destination (`http` mode) |
|---|---|---|---|---|---|
| `add_to_cart` | A product is added, or a quantity raised | `product_id`, `quantity`, `source` (suggestion list or `none`), `request_id` when it comes from a suggestion | Recommendations | Personalization | Backend, `CART_ADD` |
| `remove_from_cart` | A product is removed, or a quantity lowered | `product_id`, `quantity` | Recommendations | Personalization | Backend, `CART_REMOVE` |
| `search` | A search is submitted | `query`, `result_product_ids` (first 20) | Recommendations | Personalization | Backend, `SEARCH` |
| `product_view` | A product page is opened | `product_id`, `source`, `request_id` when it comes from a suggestion | Recommendations | Personalization | Backend, `CLICK_ARTICLE` |
| `reco_shown` | A suggestion list is displayed | `feature`, `request_id`, `product_ids` | Recommendations and back-office indicators | Personalization | Not sent: the backend has no field for it |
| `reco_clicked` | A suggested product is opened | `feature`, `request_id`, `product_id`, `rank` | Recommendations | Personalization | Backend, `CLICK_RECOMMEND` |
| `reco_dismissed` | "Not for me" on a suggestion | `feature`, `request_id`, `product_id` | Recommendations | Personalization | Backend, `DISMISS` |
| `feature_used` | A store feature is used (list below) | `feature` | Product analytics | Usage statistics | Not sent yet: the backend has no analytics route |

Store features counted by `feature_used`: preferences on the first visit, search, search filters, sorting search results, comparing products, adding from a product card, adding a whole suggestion list, changing the profile, larger text, fewer suggestions, the "My data" page.

The suggestion lists (`source` and `feature`) are `popular`, `usual`, `buy_it_again`, `similar`, `replace`, `for_you`, `cold_start` and `search`, as in the contract; the backend's vocabulary groups them into `POPULAR`, `USUAL`, `BUY_IT_AGAIN`, `FOR_YOU` and `SIMILAR`.

In mock mode, every event is kept in the browser with its batch, so the back-office and "My data" can show it.

## 3. Collection

- **Batching.** Events wait in memory, one queue per purpose, and leave in batches of 20, or every 10 seconds, whichever comes first (`VITE_EVENT_BATCH_SIZE`, `VITE_EVENT_FLUSH_MS`). Collecting never blocks browsing.
- **One at a time.** In `http` mode, the events of a batch are sent to the backend one after another, never two at once, because the backend rewrites the villager's file for each event.
- **When the page closes.** When the page is hidden or closed, the remaining events are written to the device (`fs.http.outbox.<villager>`) and sending starts at once; whatever could not leave before the page closed is sent at the villager's next sign-in.
- **Retries.** A batch that fails is tried again at the next send, up to 3 attempts. After the third failure it is kept on the device (at most 50 per villager) and listed in the back-office data flow.
- **Change of villager.** When a villager signs out or another signs in, the remaining events of the previous villager are sent first, so events are never attached to the wrong villager.

## 4. Failure behavior

| What is down | What the villager sees | What happens to the events |
|---|---|---|
| Recommendation service | The suggestion rows are not shown (each row gives up after 500 ms); search, cart and every other page keep working | They are still kept by the backend in the villager's file; the events that could not be forwarded while the service was down are not sent again |
| Web backend, while browsing | Pages that need it say so in plain words; the cart stays on the device | Batches are tried 3 times, then kept on the device as failed batches |
| Web backend, when the page closes | Nothing | Events stay in the device's outbox and are sent at the next sign-in |
| Analytics consent refused or withdrawn | Nothing changes | `feature_used` events are not created; waiting ones are dropped |
| Personalization consent refused or withdrawn | Popular suggestions, still filtered by allergies | Recommendation events are not created; waiting ones are dropped |

## 5. Indicators

The back-office computes its indicators from accepted events only; rejected events and failed batches are left out. "Real sessions only" is the default on the two views that use events; simulated sessions can be included with a checkbox, and are then marked "Simulated".

| View | Indicator | How it is computed | How to read it |
|---|---|---|---|
| Sales and stock | Units sold and revenue | Units of each article over the last 30 days of the purchase history, plus online orders; revenue = units × price | The 10 best and worst sellers, filtered by aisle |
| Sales and stock | Stock alerts | Articles with 10 or fewer left; out of stock at 0 | Act on the lowest first |
| Sales and stock | Reported out of stock | Articles whose `stock_changed` (in stock: no) was sent to the recommendation service | These are never suggested, except as the product to replace |
| Villager data | Purchases, events, consents | For one villager, under their pseudonym: orders in the history and online, the 5 articles bought most often, the last 20 batches with their result | What the recommendation service knows about that villager |
| Data flow | Events received, accepted, rejected | Events of the recommendation queue; rejected = events that break the contract (unknown product, missing `request_id`, unknown event type…), with the reason | A rise in rejections means the site or the simulator broke the contract |
| Data flow | Failed batches | Batches not delivered after 3 attempts | A rise means the backend or the service is down |
| Data flow | Accepted events per day | Over the last 7 days | Traffic trend |
| Recommendations and usage | Shown, clicked, added, dismissed per suggestion list | Counts of `reco_shown`, `reco_clicked`, `add_to_cart` with that `source`, and `reco_dismissed` | The chart ranks lists by products added per 100 lists shown: higher means the list helps villagers; many dismissals mean it suggests the wrong things |
| Recommendations and usage | Store features used, discovered, never used | Uses = `feature_used` events; discovered = villagers who used the feature at least once; never used = no use at all | A feature nobody discovers needs to be easier to find; one nobody uses may be removed |

## 6. Decisions taken from the data

**To fill in after real sessions.** No decision has been taken from real sessions yet: the store has only run in mock mode and in tests, and simulated sessions must not be used for this.

How to take one: let real villagers (the team, testers) use the store, open "Recommendations and usage" with simulated sessions left out, and write here the figure, the decision and its date. For example: if "Adding a whole suggestion list" is never used while "Your usual products" is shown often, move the button next to the list title.

| Date | Figure observed (real sessions) | Decision |
|---|---|---|
| To fill in | To fill in | To fill in |
