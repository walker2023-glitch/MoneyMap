# MoneyMap architecture

MoneyMap is a responsive savings-goal PWA for individual users. Financial data is stored on the current device during the beta; signing in on another device does not restore or synchronize that data.

~~~mermaid
flowchart TD
  User[Individual user] --> Client[Responsive web app / PWA]
  Client --> Local[IndexedDB device-local storage]
  Client --> Dashboard[Overall and per-goal dashboards]
  Client --> Forms[Goal and transaction forms]
  Client --> Chat[AI chat coach placeholder]
  Forms --> Approval[Explicit user approval]
  Approval --> Local
  Local --> Engine[Deterministic financial engine]
  Engine --> Forecast[Goal forecasts and confidence]
  Engine --> Insights[Trends, category variance, extra savings]
  Forecast --> Dashboard
  Insights --> Dashboard
  Chat --> AI[Server-side AI orchestration]
  AI --> Tools[Read-only tools and draft mutations]
  Tools --> Approval
  AI --> Research[Live product research]
  Research --> Sources[Three options, source, price, checked date]
  Research --> Fallback[Product link or user-provided price if research fails]
  Local --> Audit[Audit history]
~~~

## Boundaries

- The client owns the responsive UI, forms, local persistence, and dashboard rendering.
- The financial engine performs all arithmetic using integer cents; AI only explains deterministic results.
- AI suggestions become financial data only after the user reviews and approves them.
- Live research is informational and must show a reputable source and checked date.
- Audit history records approved financial changes.
- Bank syncing, imports, OCR, alerts, purchasing, household accounts, and cross-device sync are deferred.
