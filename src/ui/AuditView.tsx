import type { AppData } from "../domain/types";
import { Badge } from "./widgets";

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function AuditView({ data }: { data: AppData }) {
  const events = [...data.auditEvents].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <>
      <section className="page-header">
        <div>
          <p className="eyebrow">Audit history</p>
          <h1 className="section-title">What changed, and when</h1>
          <p className="muted">An audit event is written only after you save or approve a financial change. Drafts do not appear here.</p>
        </div>
      </section>
      <section className="panel" data-testid="audit-list">
        {events.length === 0 ? (
          <p className="muted">No audit events yet. Approving a coach draft, or saving a goal, transaction, or assumption, records one on this device.</p>
        ) : events.map((event) => {
          const assumptions = Array.isArray(event.snapshot.assumptions) ? event.snapshot.assumptions.filter((item) => typeof item === "string") : [];
          return (
            <article className="activity" key={event.id}>
              <span>
                <strong>{event.summary}</strong>
                <small>{formatWhen(event.createdAt)} · {event.action} · {event.entityType}</small>
                {assumptions.length > 0 ? (
                  <span className="audit-notes">
                    <Badge kind="approved">Approved assumptions</Badge>
                    {assumptions.map((item) => <small key={item}>{item}</small>)}
                  </span>
                ) : null}
              </span>
              <Badge kind={event.action === "approve" ? "approved" : "calculated"}>{event.action}</Badge>
            </article>
          );
        })}
      </section>
    </>
  );
}
