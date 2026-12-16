# MoneyMap architecture

MoneyMap is a responsive savings-goal app for one person. During the beta, financial data lives in IndexedDB on the current device. It does not sync or restore on another device. The app says that on every screen.

```mermaid
flowchart TD
  User[Individual user] --> Client[Responsive web app]
  Client --> Local[IndexedDB on this device]
  Client --> Dashboard[Overall and per-goal dashboards]
  Client --> Forms[Goal, transaction, and assumption forms]
  Client --> Coach[Goal coach screens]
  Coach --> Service[GoalCoachProvider service]
  Service --> Demo[Demo placeholder adapter]
  Service --> Future[Future provider, not connected]
  Forms --> Records[Explicit save]
  Coach --> Draft[Editable draft]
  Draft --> Approval[Explicit approval]
  Approval --> Records
  Records --> Local
  Records --> Audit[Audit history]
  Local --> Engine[Deterministic forecast]
  Engine --> Dashboard
  Demo --> Draft
  Engine --> Explain[explainForecast restates numbers]
  Explain --> Dashboard
```

## What is stored

IndexedDB database `moneymap`, version 2, with one object store per entity:

| Store | Contents |
| --- | --- |
| `goals` | Target, date, starting balance, cash buffer, priority, type, status, origin |
| `transactions` | Income, expense, contribution, or withdrawal, in integer cents |
| `assumptions` | Monthly income, category spending, and recurring expenses |
| `chatSessions` | Coach conversations, answers, and unsaved drafts |
| `auditEvents` | Creates, updates, deletes, and approvals |
| `meta` | A marker written when demo data is seeded |

Upgrading from the phase 1 database deletes the old single-blob store and creates these stores. That prototype data is not migrated.

Demo goals, transactions, and assumptions are inserted only when every entity store is empty. Seed ids are stable, so a repeated seed overwrites the same rows instead of duplicating them. Chat and audit history are not seeded.

If `indexedDB` is missing, or `open` fails, reads and writes throw `PersistenceError`. The UI shows that message and the no-sync warning. It does not fill the screen with sample data that was never saved.

## Money and forecasts

All money is integer cents. Dollar inputs are parsed from the text, not with binary floating-point multiplication.

Goal balance is the starting balance plus contributions minus withdrawals for that goal. Income and expenses do not change it.

`forecastGoal` in `src/domain/forecast.ts`:

- Uses a history window of 1–12 months, default 3, ending on the as-of date.
- Averages a monthly assumption with the per-month actual when both exist. Actual income ignores irregular transactions unless `expected` is true.
- Treats missing assumptions or missing actuals as unknown. If either income or spending is unknown, confidence is low and the UI shows a best-effort warning.
- Available contribution = monthly surplus minus any still-unfunded cash buffer, floored at zero. Progress toward the target still uses the full balance. The forecast date adds the full positive surplus to that balance, because reserved buffer money remains in the goal.
- Names other active goals instead of splitting surplus automatically.

The coach does not redo this math. `explainForecast` prints the numbers it was given.

## Goal coach boundary

`src/ai/types.ts` defines `GoalCoachProvider`:

- `sendChatMessage`
- `generateGoalQuestions`
- `draftGoal`
- `explainForecast`
- `suggestGoalAdjustment`

`createGoalCoachService` in `src/ai/service.ts` is what the UI imports. The default implementation is `demoGoalCoach`, which returns `provider: "demo-placeholder"` and a disclaimer that no model is connected. Replacing that object is the integration point for a real provider. The provider can stay in the browser or move server-side later. The screens should not need to change.

`draftGoal` returns a `GoalDraft`. It does not write to IndexedDB. `approveGoalDraft` validates the required fields and returns a `Goal` plus an `AuditEvent`, still without writing. `approveCoachDraft` is the action that writes the goal, the audit event, and the updated chat session in one IndexedDB transaction. Calling it twice for the same draft does not create a second goal.

A suggested target-date change is also inert until `approveTargetDateChange` runs.

Manual goal, transaction, and assumption forms save immediately because the user submitted them. Those writes include audit events. Deleting or editing a financial record does too.

Chat can be saved while a draft is attached. That write touches `chatSessions` only.

## What this version does not do

Authentication, live product research, bank sync, CSV import, receipt scanning, household accounts, automated transfers, proactive alerts, affiliate links, checkout, investment advice, and automated debt management are out of scope. Debt payoff is only a goal type with the same planning fields as any other goal.

A future research integration should ask the clarifying questions first, then show three informational options with price, source, pros, cons, and a checked date, and fall back to a user-supplied price if research fails. It still cannot save a goal without approval.
