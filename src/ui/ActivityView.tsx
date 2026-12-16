import { useState } from "react";
import type { TransactionInput } from "../app/actions";
import { formatCents } from "../domain/money";
import type { AppData, Transaction } from "../domain/types";
import { TransactionForm } from "./forms";
import { Modal, settle } from "./widgets";

export function ActivityView({
  data,
  onCreate,
  onUpdate,
  onDelete,
}: {
  data: AppData;
  onCreate: (input: TransactionInput) => Promise<void>;
  onUpdate: (transactionId: string, input: TransactionInput) => Promise<void>;
  onDelete: (transactionId: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const transactions = [...data.transactions].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const goalName = (id?: string) => data.goals.find((goal) => goal.id === id)?.name;

  return (
    <>
      <section className="page-header">
        <div>
          <p className="eyebrow">Activity</p>
          <h1 className="section-title">Money in and out</h1>
          <p className="muted">Income, expenses, contributions, and withdrawals stay on this device. Edits and deletions are audited.</p>
        </div>
        <button className="button" type="button" onClick={() => setOpen(true)}>+ Transaction</button>
      </section>
      <section className="panel">
        {transactions.length === 0 ? <p className="muted">No transactions yet.</p> : transactions.map((item) => (
          <div className="activity" key={item.id}>
            <span>
              <strong>{item.description || item.category || item.type}</strong>
              <small>
                {item.date} · {item.category} · {item.type}
                {item.goalId ? ` · ${goalName(item.goalId) ?? "Goal removed"}` : ""}
                {item.recurrence ? ` · repeats ${item.recurrence.frequency}` : ""}
                {item.irregular ? ` · irregular${item.expected ? ", expected" : ", not expected"}` : ""}
              </small>
            </span>
            <span className="activity-actions">
              <strong className={item.type === "expense" || item.type === "withdrawal" ? "negative" : "positive"}>
                {item.type === "expense" || item.type === "withdrawal" ? "-" : "+"}{formatCents(item.amountCents)}
              </strong>
              <button className="text-button" type="button" onClick={() => setEditing(item)}>Edit</button>
              {confirmId === item.id ? (
                <button className="text-button danger-text" type="button" onClick={() => settle(onDelete(item.id).then(() => setConfirmId(null)))}>Confirm</button>
              ) : (
                <button className="text-button" type="button" onClick={() => setConfirmId(item.id)}>Delete</button>
              )}
            </span>
          </div>
        ))}
      </section>
      {open ? (
        <Modal title="Add transaction" onClose={() => setOpen(false)}>
          <TransactionForm goals={data.goals} submitLabel="Save transaction" onSubmit={async (input) => { await onCreate(input); setOpen(false); }} />
        </Modal>
      ) : null}
      {editing ? (
        <Modal title="Edit transaction" onClose={() => setEditing(null)}>
          <TransactionForm
            goals={data.goals}
            initial={editing}
            submitLabel="Save changes"
            onSubmit={async (input) => {
              await onUpdate(editing.id, input);
              setEditing(null);
            }}
          />
        </Modal>
      ) : null}
    </>
  );
}
