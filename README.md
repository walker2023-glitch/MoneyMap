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
- A demo goal coach behind a provider-neutral service boundary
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
- A real AI provider
- Live product research
- Authentication

## Goal-coach workflow

The coach is a **demo placeholder**. No AI provider is connected, and it does not use a real model. The screen says so.

1. The user types a vague goal, such as “Buy a computer”.
2. The coach asks what it will be used for, the preferred operating system or model, performance needs, a price range, and the desired date.
3. Those answers stay in editable fields labeled as something the user entered.
4. The user generates a draft. The draft is labeled as a draft and is not a saved goal.
5. The draft shows a goal name, description, goal type, target amount, target date, starting balance, cash buffer, priority, and the assumptions the placeholder used. The user can edit every field.
6. Saving the draft only keeps the conversation on this device.
7. **Approve and save goal** is the step that writes the goal. Until that click, no goal is created.
8. Approval also writes an audit event. Later edits and deletes of financial records write audit events too.

Badges separate four kinds of information:

- **You entered** — answers and edits the user typed
- **Demo suggestion** — placeholder coach text
- **Draft** — a proposal that is not saved as a goal
- **Approved** — financial data the user explicitly saved
- **Calculated** — arithmetic done by the app, not by the coach

A real provider can replace the demo adapter later without rewriting the screens. The UI calls one service with `sendChatMessage`, `generateGoalQuestions`, `draftGoal`, `explainForecast`, and `suggestGoalAdjustment`.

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

Start the development server:

```bash
npm run dev
```

Typecheck:

```bash
npm run lint
```

Production build:

```bash
npm run build
```

Tests (Vitest):

```bash
npm test
```

GitHub Actions runs `npm ci`, `npm run lint`, `npm run build`, and `npm test` on pull requests to `main`.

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

All coach output is a draft until the user approves it. Direct forms save because the user submitted them, and those saves are audited.

## Future work

- Authentication with a managed provider. Login must not be described as a backup while storage is device-local.
- A real AI provider behind the existing service interface, with constrained tools, an evaluation set, and privacy controls.
- Live product research: three informational options with price, source, pros, cons, and checked date, plus a fallback when research fails. No affiliate links or checkout.
- Export, browser hardening, security review, metrics, and deployment.

## Project status

Phase 2 is the goal-planning foundation: assumptions, IndexedDB for each entity, the demo coach, approval, audit history, calculation tests, and CI that installs from the lockfile. The phase 1 single-record store is replaced when the database upgrades to version 2.

See [AGENTS.md](AGENTS.md) for the product plan and [docs/architecture.md](docs/architecture.md) for the boundaries.
