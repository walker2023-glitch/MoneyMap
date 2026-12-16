# MoneyMap

MoneyMap is a goal-based savings planning app for individuals. It helps users turn vague goals into specific savings plans, track progress, and understand how spending patterns affect those goals.

> MoneyMap provides planning assistance, not professional financial advice.

## Product vision

A user should be able to say:

> “I want to buy a computer.”

MoneyMap should help clarify what they need, estimate a realistic goal, show progress toward it, and explain what changes would help them stay on track.

## MVP scope

The first beta is a responsive web app/PWA for individual users.

Included:

- Multiple savings goals
- Debt payoff represented as an ordinary planning goal
- Manual income, expense, contribution, and withdrawal entry
- Monthly income, category spending, and recurring-expense assumptions
- Overall and per-goal dashboards
- Goal forecasts using assumptions blended with recent actuals
- Category overspending and spending-trend insights
- Extra-savings opportunities
- A goal coach behind a provider-neutral service boundary
- Optional Gemini replies through a server proxy, after an explicit opt-in
- A labeled demo coach when Gemini is off or unavailable
- Explicit approval before a coach draft is saved
- Device-local financial storage in IndexedDB
- Audit history for approved and direct financial changes

Not included in the MVP:

- Bank or credit-card syncing
- CSV import
- Receipt scanning/OCR
- Proactive alerts
- Automated transfers
- Affiliate links, checkout, or purchasing
- Household accounts
- Native mobile apps
- Cross-device financial-data sync
- Investment advice
- Automated debt management
- Tax reporting
- Bill negotiation
- Live product research
- Authentication

## Goal-coach workflow

The screen says which coach is active.

- **Demo placeholder** is the default. It is a local template. It is not a model, and the screen says so. It is also the fallback when the server has no `GEMINI_API_KEY`, the proxy cannot be reached, or a Gemini call fails.
- **Gemini** (`gemini-4-hydrogen`) runs only after you turn it on. The browser calls `/api/coach`. The API key stays on the server. Each Gemini reply is labeled Gemini. A failed call is labeled as the demo placeholder instead, never as Gemini.

The coach still cannot save a goal:

1. The user types a vague goal, such as “Buy a computer”.
2. The coach asks what it will be used for, the preferred operating system or model, performance needs, a price range, and the desired date.
3. Those answers stay in editable fields labeled as something the user entered.
4. The user generates a draft. The draft is labeled as a draft and is not a saved goal.
5. The draft shows a goal name, description, goal type, target amount, target date, starting balance, cash buffer, priority, and the assumptions that were used. The user can edit every field. Amounts are calculated in the app.
6. Saving the draft only keeps the conversation on this device.
7. **Approve and save goal** is the step that writes the goal. Until that click, no goal is created.
8. Approval also writes an audit event. Later edits and deletes of financial records write audit events too.

Badges separate these kinds of information:

- **You entered** — answers and edits the user typed
- **Demo suggestion** — placeholder coach text, including any fallback after Gemini fails
- **Gemini** — text from `gemini-4-hydrogen`
- **Draft** — a proposal that is not saved as a goal
- **Approved** — financial data the user explicitly saved
- **Calculated** — arithmetic done by the app, not by the coach

The UI calls one `GoalCoachProvider`: `sendChatMessage`, `generateGoalQuestions`, `draftGoal`, `explainForecast`, and `suggestGoalAdjustment`. Gemini and the demo adapter both implement it. Dollar amounts on a draft come from `src/domain/coachMath.ts`, not from the model.

## Local-only storage

Financial data, assumptions, chat, and audit history are stored in IndexedDB on this device.

**MoneyMap does not sync or back up financial data across devices.** Signing in, when it exists, will not restore this data. The same warning is shown in the app.

Demo goals, transactions, and assumptions are inserted only when the database is empty. Opening the app again does not duplicate them. If IndexedDB is missing or a read or write fails, the app shows an error instead of pretending the data was saved.

Money is stored as integer cents.

## Local development

Install dependencies from the lockfile:

```bash
npm ci
```

Copy the env example and leave the value empty to use the demo coach:

```bash
cp .env.example .env
```

`GEMINI_API_KEY` is read only by the dev server and by `api/coach.ts`. It is not a `VITE_` variable, and it is not bundled into the browser. Do not commit a real key.

No Gemini SDK is installed. The proxy uses `fetch` against Google's Interactions API. The only new package is the dev dependency `@types/node`, so the serverless function, the Vite middleware, and the bundle test can be typechecked.

Start the app. The Vite server also serves `POST /api/coach` and `GET /api/coach`:

```bash
npm run dev
```

With no key, `GET /api/coach` reports the demo placeholder. With a key in `.env`, the goal coach can be turned on from the privacy panel. `npm run dev` loads `GEMINI_` variables for that proxy only.

Typecheck:

```bash
npm run lint
```

Production build:

```bash
npm run build
```

Tests (Vitest). These mock Gemini and do not call the network:

```bash
npm test
```

Live evaluation against Gemini, only when `GEMINI_API_KEY` is set in the environment. This is not part of `npm test` or CI:

```bash
npm run eval:gemini
```

If the key is missing, the command prints that the live run was skipped and exits successfully. CI runs `npm ci`, `npm run lint`, `npm run build`, and `npm test` on pull requests to `main`.

## Forecast rules

The forecast is ordinary TypeScript. The coach only restates those numbers.

- Default history window: three months
- User-selectable history window: one to twelve months
- Blend monthly assumptions with recent actuals when both exist
- Exclude irregular income unless it is marked as expected
- Goal balance = starting balance + contributions − withdrawals
- Reserve an unfunded cash buffer before calling surplus an available contribution. If the balance already covers the buffer, the positive monthly surplus is available. The forecast date still adds the full positive surplus to the balance, because buffer money stays in the goal.
- If income or spending data is missing, show a warning and a best-effort estimate
- Show a confidence label, date range, assumptions, and the transactions that supported the math
- Competing goals are named. The user decides how to split surplus.

## Privacy and safety

MoneyMap does not collect bank credentials, account numbers, or full payment details.

Chat stays on the device until the user deletes a message, a conversation, or all chat history. Individual goals, transactions, and assumptions can be deleted too.

Nothing is sent to Gemini until the user turns it on. The privacy panel lists what would be included and what stays on the device. Transaction history is not included. Goal summaries and monthly assumptions are included only if those boxes are checked. Turning Gemini off stops later requests. The choice is stored in this browser only.

The proxy limits request size and rate, times out the upstream call, and logs only an operation name, status, and duration. It does not log prompts or financial fields. Gemini is called with `store: false` so the Interactions API is asked not to keep the conversation. Google still processes the prompt to produce a reply. A key that is present has not been treated as a fully tested production connection: CI uses a mock, and each reply is labeled with the provider that actually produced it.

All coach output is a draft until the user approves it. The model cannot write IndexedDB. Direct forms save because the user submitted them, and those saves are audited.

The coach refuses requests for investment advice. It does not recommend securities, funds, or portfolio allocations.

## Limitations

- There is no bank sync, CSV import, receipt scanning, authentication, or live product research.
- The in-memory rate limit applies to one server instance. It is not a global quota.
- Gemini output that fails schema validation is discarded. It is not shown and it is not relabeled as a successful Gemini answer.
- Forecast explanations may repeat only the dollar amounts MoneyMap calculated. A reply that invents another amount is rejected.
- Debt payoff is an ordinary planning goal. There is no automated debt-management logic.
- This build does not deploy the app or spend money. Hosting, secrets in a dashboard, and preview deployments are still future work.

## Future work

Phase 4 and later:

- Live product research: three informational options with price, source, pros, cons, and a checked date, plus a fallback when research fails. No affiliate links or checkout.
- Authentication with a managed provider. Login must not be described as a backup while storage is device-local.
- Export, browser hardening, security review, and metrics.
- Deployment: choose hosting, configure `GEMINI_API_KEY` as a server secret, and add preview and production deployments. `api/coach.ts` is the Vercel function layout. `vercel.json` points the static build at `dist`.

## Project status

Phase 2, the goal-planning foundation, is on `main`: assumptions, IndexedDB, the demo coach, approval, audit history, and CI.

Phase 3 adds Gemini behind that boundary: a server proxy, constrained tools, schema checks, an opt-in privacy control, and an evaluation set. CI runs the evaluation against a mock. `npm run eval:gemini` is the live command and is not in CI.

See [AGENTS.md](AGENTS.md) for the product plan and [docs/architecture.md](docs/architecture.md) for the boundaries.
