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
- AI goal-coach UI and provider-neutral service boundary
- Live product research planned for a later integration
- Explicit approval before any financial change is saved
- Device-local financial storage
- CSV, JSON, and human-readable report export planned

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

## Core user flow

1. The user creates a goal manually or starts with a vague goal in the AI coach.
2. The coach asks clarifying questions and produces an editable structured draft.
3. For a purchase goal, a later research integration can present three informational product options with prices, sources, pros, cons, and checked dates.
4. The user selects, edits, and explicitly approves the goal.
5. MoneyMap saves the approved goal and records an audit event.
6. The user records transactions and assumptions.
7. Deterministic application code calculates balances, forecasts, confidence, and insights.
8. Dashboards and chat explain whether the user is on track.

## Technical architecture

- React + TypeScript + Vite
- Responsive, mobile-first PWA
- IndexedDB for device-local financial data
- Typed persistence adapters that can later be replaced or extended with Dexie
- Deterministic TypeScript calculation services
- Provider-neutral, server-side AI boundary
- Server-side live research boundary for future product recommendations
- Explicit approval workflow for all mutations
- Audit history for approved financial changes
- GitHub Actions for typecheck, build, and tests

Financial values must be represented as integer cents. The AI may explain results, but it must not perform the underlying financial arithmetic.

## Local development

Install dependencies:

~~~bash
npm install
~~~

Start the development server:

~~~bash
npm run dev
~~~

Run typechecking:

~~~bash
npm run lint
~~~

Run a production build:

~~~bash
npm run build
~~~

Run tests:

~~~bash
npm test
~~~

Financial data is stored on the current device. Signing in on another device will not restore or synchronize local financial data. Authentication and cloud sync are intentionally separate future decisions.

## Forecast rules

The initial forecast model:

- Default history window: three months
- User-selectable history window: one to twelve months
- Blend user assumptions with recent actuals
- Exclude irregular income unless explicitly marked as expected
- Deduct each goal's cash buffer before calculating available contributions
- Let users decide how to handle competing goals after the AI explains tradeoffs
- Show a confidence label, date range, assumptions, warnings, and supporting transactions
- Use exact arithmetic for known values and visible uncertainty for estimates

## Privacy and safety

MoneyMap should not collect bank credentials, account numbers, or full payment details.

The AI-data setting may allow the AI to use the user's full relevant financial history, but requests should still be minimized to the data needed for the current question. Users should be able to delete chat history and individual financial records.

All AI-generated financial changes are drafts until the user approves them.

## Project status

The repository contains the initial dashboard, goal views, transaction and goal forms, local persistence foundation, architecture documentation, and CI workflow. Authentication, production AI integration, live product research, and deployment hosting remain future work.

See [AGENTS.md](AGENTS.md) for the complete product plan and instructions for future coding agents.
