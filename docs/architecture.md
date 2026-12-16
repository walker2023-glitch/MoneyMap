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
  Service --> Proxy["/api/coach server proxy"]
  Proxy --> Gemini[Gemini 4 Hydrogen]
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

`demoGoalCoach` returns `provider: "demo-placeholder"` and a disclaimer that no model is connected. `createGeminiGoalCoach` calls `POST /api/coach` only when the on-device consent flag `remoteCoachEnabled` is true. Otherwise it returns the demo result and does not call `fetch`.

`api/coach.ts` is the Vercel function. In local dev, the Vite plugin in `vite.config.ts` serves the same path with `server/devMiddleware.ts` and `server/proxy.ts`. Both read `GEMINI_API_KEY` in Node. The client bundle does not.

The proxy posts to Google's Interactions API (`https://generativelanguage.googleapis.com/v1beta/interactions`) using model `gemini-4-hydrogen`, documented at [Gemini models](https://ai.google.dev/gemini-api/docs/models). The request sets `store: false`. No extra SDK is installed; the call is `fetch`. The model may call only `readSharedGoals`, `readSharedAssumptions`, `readCalculatedForecast`, and `proposeGoalDraft`. Those tools read the payload the user opted to share, or return a draft proposal. They do not write. `src/ai/runOperation.ts` checks every model reply with `src/ai/schema.ts`. Cent amounts, the cash buffer, and the target date are then set by `src/domain/coachMath.ts`.

`draftGoal` returns a `GoalDraft`. It does not write to IndexedDB. `approveGoalDraft` validates the required fields and returns a `Goal` plus an `AuditEvent`, still without writing. `approveCoachDraft` is the action that writes the goal, the audit event, and the updated chat session in one IndexedDB transaction. Calling it twice for the same draft does not create a second goal.

A suggested target-date change is also inert until `approveTargetDateChange` runs. A Gemini suggestion may only propose the forecast date the calculator already produced.

Manual goal, transaction, and assumption forms save immediately because the user submitted them. Those writes include audit events. Deleting or editing a financial record does too.

Chat can be saved while a draft is attached. That write touches `chatSessions` only.

Consent lives in `localStorage` under `moneymap.coachConsent.v1`. It is not financial data and it does not sync. The default is off. Optional checkboxes add goal summaries or monthly assumptions. Transaction lines are not part of the payload. `src/ai/sanitize.ts` rebuilds the request from known fields before the model sees it.

`src/ai/eval/cases.ts` is the fixed evaluation set. `npm test` runs it with a scripted model. `npm run eval:gemini` runs the same assertions against Gemini when `MONEYMAP_EVAL_LIVE=1` and `GEMINI_API_KEY` are set. CI does not run the live command.

The proxy rejects missing consent, oversized bodies, and excess request rates. Upstream failures become 502, 504, or 422 with a short error code. Logs are operation, status, code, and duration.

## What this version does not do

Authentication, live product research, bank sync, CSV import, receipt scanning, household accounts, automated transfers, proactive alerts, affiliate links, checkout, investment advice, and automated debt management are out of scope. Debt payoff is only a goal type with the same planning fields as any other goal. Deployment is not part of this phase; `vercel.json` only records the Vite output directory and leaves `api/coach.ts` for a later Vercel project.

A future research integration should ask the clarifying questions first, then show three informational options with price, source, pros, cons, and a checked date, and fall back to a user-supplied price if research fails. It still cannot save a goal without approval.
