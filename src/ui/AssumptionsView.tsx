import { useState } from "react";
import type { AssumptionInput } from "../domain/draft";
import { formatCents } from "../domain/money";
import type { AppData, AssumptionKind } from "../domain/types";
import { AssumptionForm } from "./forms";
import { Badge, settle } from "./widgets";

const kindLabel: Record<AssumptionKind, string> = {
  income: "Expected income",
  "category-spending": "Category spending",
  "recurring-expense": "Recurring expense",
};

export function AssumptionsView({
  data,
  onCreate,
  onDelete,
}: {
  data: AppData;
  onCreate: (input: AssumptionInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const assumptions = [...data.assumptions].sort((a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label));
  return (
    <>
      <section className="page-header">
        <div>
          <p className="eyebrow">Assumptions</p>
          <h1 className="section-title">What you expect each month</h1>
          <p className="muted">Forecasts blend these amounts with recent actuals. They are saved only when you submit them.</p>
        </div>
      </section>
      <div className="two-column">
        <section className="panel" data-testid="assumption-list">
          <div className="badge-row"><Badge kind="user">You entered</Badge></div>
          <h2>Saved assumptions</h2>
          {assumptions.length === 0 ? <p className="muted">No assumptions yet. Add income, category spending, or a recurring expense.</p> : assumptions.map((item) => (
            <div className="activity" key={item.id}>
              <span>
                <strong>{item.label}</strong>
                <small>{kindLabel[item.kind]} · {item.category}{item.notes ? ` · ${item.notes}` : ""}</small>
              </span>
              <span className="activity-actions">
                <strong>{formatCents(item.monthlyAmountCents)}/mo</strong>
                {confirmId === item.id ? (
                  <button className="text-button danger-text" type="button" onClick={() => settle(onDelete(item.id).then(() => setConfirmId(null)))}>Confirm</button>
                ) : (
                  <button className="text-button" type="button" onClick={() => setConfirmId(item.id)}>Delete</button>
                )}
              </span>
            </div>
          ))}
        </section>
        <section className="panel">
          <h2>Add an assumption</h2>
          <AssumptionForm onSubmit={onCreate} />
        </section>
      </div>
    </>
  );
}
