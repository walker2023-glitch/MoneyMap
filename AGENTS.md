# MoneyMap agent plan

This file is the source of truth for future coding agents. Preserve these product decisions unless the user explicitly changes them.

## Product goal

MoneyMap helps individual users create savings goals, understand whether they are on track, and identify spending patterns that affect those goals. It is based on the existing Variance concept, with AI added as a goal coach and pattern explainer.

The core loop is:

Create or clarify a goal -> record income, expenses, contributions, and withdrawals -> calculate progress -> forecast completion -> explain patterns -> let the user decide what to change.

## Audience and beta

- Individual users only
- Small private beta
- Responsive web app/PWA usable on phone and desktop
- Basic email login is planned
- Financial data is device-local during beta; login does not imply cross-device sync or recovery

## Goal policy

- Multiple goals are supported.
- Goals have a target amount, target date, starting balance, cash buffer, priority, description, and status.
- Starting balance, contributions, and withdrawals are explicit, auditable transaction concepts.
- Goal balance is starting balance plus contributions minus withdrawals.
- Transfers between goals are deferred.
- Editing or deleting financial records recalculates forecasts and creates audit history.
- A completed goal is marked complete.
- Debt payoff is allowed only as an ordinary planning goal; do not build automated debt-management logic.

## Data entry

The MVP uses a hybrid model:

- Dated transactions for actual income and expenses
- Explicit contributions and withdrawals tied to goals
- Monthly assumptions for expected income, category spending, and recurring expenses
- Manual entry only; no bank sync, CSV import, or receipt scanning
- Default categories plus user-created custom categories

Minimum transaction fields:

- Amount in integer cents
- Income, expense, contribution, or withdrawal
- Date
- Category where relevant
- Optional description
- Optional goal
- Optional recurrence details

## AI goal coach

The interaction is hybrid:

- Chat asks natural clarifying questions.
- Structured fields show the current answers.
- The user can edit the draft.
- Nothing financial is saved directly from model output.
- Every financial mutation requires explicit approval.
- Approval creates an audit event.

For a vague goal such as “buy a computer,” the coach asks about use case, operating system/model preferences, performance needs, price range, and desired date. It then proposes a structured goal with target amount, date, starting balance, cash buffer, priority, and assumptions.

The AI must be provider-neutral. Use typed service interfaces for:

- sendChatMessage
- generateGoalQuestions
- draftGoal
- explainForecast
- suggestGoalAdjustment

A demo adapter is acceptable, but it must be visibly labeled as a placeholder. Do not claim a real AI provider is connected unless it is configured and tested.

## Product research

Live research is planned for computer/product goals:

- Ask clarifying questions first.
- Present three informational options.
- Show price, source link, pros, cons, and checked date.
- Prefer the most reputable source, not automatically the cheapest.
- Warn that prices can change.
- If research fails, ask for a product link or product details plus a price.
- Require user approval or adjustment before saving the proposed goal.
- No affiliate links, checkout, purchasing, or vendor actions.

## Forecasting and insights

All arithmetic belongs in deterministic application code, not the AI.

Forecast defaults:

- Blend assumptions with recent actuals.
- Default history window is three months.
- Let the user choose one to twelve months.
- Exclude irregular income unless the user marks it as expected.
- Deduct the per-goal cash buffer before calculating available contributions.
- If data is insufficient, show both a clear warning and a best-effort estimate.
- Show a confidence label, date range, assumptions, and supporting transactions.
- Use exact arithmetic for known values.

Initial insight types:

1. Goal forecast and spending trends
2. Category overspending affecting a goal
3. Underspending or extra savings that could accelerate a goal

Competing goals should produce tradeoff explanations; the user makes the final decision.

## Dashboards and chat

The app includes:

- Overall dashboard with total savings, surplus, goal priorities, and spending trends
- Per-goal dashboard with balance, target, progress, target date, forecast date, required pace, buffer, confidence, and affecting patterns
- Charts plus plain-language explanations
- Links from insights to supporting transactions
- Read-only financial chat plus approval-based draft actions
- No proactive alerts in the MVP

Financial answers should show relevant numbers, date range, assumptions, confidence where relevant, and planning-assistance language when making recommendations.

## Privacy and security

- Do not collect bank credentials, account numbers, or full payment details.
- Use HTTPS in deployed environments.
- Keep financial data in IndexedDB during the beta.
- Clearly disclose that local data does not sync across devices.
- Store chat until the user deletes it; support deletion of individual records and chat history.
- Use a managed authentication provider when auth is implemented.
- Authentication must not be presented as data backup while storage remains device-local.
- Preserve audit history for approved financial mutations.

## Engineering rules

- Use integer cents for money.
- Keep financial calculations in ordinary tested TypeScript functions.
- Keep AI behind typed service interfaces and constrained tools.
- Never allow model output to mutate data without approval.
- Prefer small, reviewable commits and pull requests.
- Add tests for calculations, persistence, seed behavior, draft validation, approval, and audit events.
- Update README and architecture documentation when product boundaries change.
- Do not add out-of-scope features merely because an integration makes them convenient.

## Success criteria

The beta should help users:

- Enter expenses quickly enough to keep using the app
- Understand and directionally trust forecasts
- Make concrete savings decisions from AI insights

Recommended measurements:

- Expense-entry completion under 30 seconds
- Goal-creation completion rate
- Percentage of users making a concrete savings decision
- User rating of forecast trustworthiness
- Forecast correction rate
- One-week return rate

Accuracy standard:

- Exact arithmetic with no unexplained errors
- Visible assumptions and date ranges
- At least 90% directionally correct results on a fixed test dataset

## Current phases

1. Foundation: PWA, goals, transactions, local persistence, dashboards, CI
2. Goal-planning foundation: assumptions, complete persistence, goal-coach boundary, approval workflow, tests
3. AI integration: real provider, constrained tools, evaluation set, privacy controls
4. Product research: live search, source ranking, three-option comparison, fallback flow
5. Beta hardening: auth, exports, browser testing, security review, metrics
6. Deployment: choose hosting, configure secrets, add preview and production deployments

Before merging, agents must report changed files, tests, CI results, deferred work, and any assumptions.
