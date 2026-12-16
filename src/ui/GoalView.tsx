import { useEffect, useMemo, useState } from "react";
import type { GoalInput } from "../domain/draft";
import { goalBalanceCents, progressPercent } from "../domain/balance";
import { forecastGoal } from "../domain/forecast";
import { formatCents } from "../domain/money";
import type { AppData, Goal } from "../domain/types";
import type { ExplainForecastResult, GoalAdjustmentSuggestion, ProviderId } from "../ai/types";
import { confidenceLabel, originLabel, patternSentence } from "./copy";
import { CoachPrivacyPanel, useCoachConnection } from "./CoachPrivacy";
import { GoalForm } from "./forms";
import { Badge, HistorySelect, Modal, errorMessage, settle } from "./widgets";

export function GoalView({
  goal,
  data,
  asOf,
  historyMonths,
  onHistoryMonths,
  onBack,
  onUpdate,
  onDelete,
  onApproveDate,
}: {
  goal: Goal;
  data: AppData;
  asOf: string;
  historyMonths: number;
  onHistoryMonths: (months: number) => void;
  onBack: () => void;
  onUpdate: (goal: Goal, patch: Partial<GoalInput> & { status?: Goal["status"] }) => Promise<void>;
  onDelete: (goalId: string) => Promise<void>;
  onApproveDate: (goal: Goal, targetDate: string, provider: ProviderId) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { coach, mode } = useCoachConnection();
  const [explanation, setExplanation] = useState<ExplainForecastResult | null>(null);
  const [suggestion, setSuggestion] = useState<GoalAdjustmentSuggestion | null>(null);
  const [coachError, setCoachError] = useState<string | null>(null);
  const forecast = useMemo(
    () => forecastGoal({ goal, goals: data.goals, transactions: data.transactions, assumptions: data.assumptions, historyMonths, asOf }),
    [goal, data.goals, data.transactions, data.assumptions, historyMonths, asOf],
  );
  const balance = forecast.goalBalanceCents;
  const progress = progressPercent(balance, goal.targetCents);
  const supporting = data.transactions.filter((item) => forecast.supportingTransactionIds.includes(item.id));
  const approval = data.auditEvents.find((event) => event.action === "approve" && event.entityId === goal.id);

  useEffect(() => {
    let cancelled = false;
    setCoachError(null);
    Promise.all([
      coach.explainForecast({ goalName: goal.name, targetDate: goal.targetDate, cashBufferCents: goal.cashBufferCents, forecast }),
      coach.suggestGoalAdjustment({ goalName: goal.name, targetDate: goal.targetDate, cashBufferCents: goal.cashBufferCents, forecast }),
    ]).then(([nextExplanation, nextSuggestion]) => {
      if (!cancelled) {
        setExplanation(nextExplanation);
        setSuggestion(nextSuggestion);
      }
    }).catch((error: unknown) => {
      if (!cancelled) {
        setExplanation(null);
        setSuggestion(null);
        setCoachError(errorMessage(error));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [coach, goal.id, goal.name, goal.targetDate, goal.cashBufferCents, forecast]);

  return (
    <>
      <button className="back-link" type="button" onClick={onBack}>← All goals</button>
      <header className="page-header">
        <div>
          <p className="eyebrow">Goal details</p>
          <h1 className="section-title">{goal.name}</h1>
          <p className="muted">{goal.description || "No description yet."}</p>
          <div className="badge-row">
            <Badge kind={goal.origin === "approved-coach-draft" ? "approved" : goal.origin === "seed" ? "sample" : "user"}>{originLabel(goal.origin)}</Badge>
            {goal.status === "complete" ? <Badge kind="approved">Complete</Badge> : null}
          </div>
        </div>
        <div className="actions">
          <HistorySelect value={historyMonths} onChange={onHistoryMonths} />
          <button className="button secondary" type="button" onClick={() => setEditing(true)}>Edit goal</button>
          {goal.status === "active" ? (
            <button className="button secondary" type="button" onClick={() => settle(onUpdate(goal, { status: "complete" }))}>Mark complete</button>
          ) : (
            <button className="button secondary" type="button" onClick={() => settle(onUpdate(goal, { status: "active" }))}>Reopen</button>
          )}
        </div>
      </header>
      <section className="hero-card">
        <div className="hero-row">
          <div>
            <span className="label">Balance</span>
            <strong className="hero-number">{formatCents(balance)}</strong>
          </div>
          <Badge kind="calculated">{confidenceLabel(forecast.confidence)}</Badge>
        </div>
        <div className="progress-track" aria-hidden="true"><span style={{ width: `${Math.min(Math.max(progress, 0), 100)}%` }} /></div>
        <div className="stat-grid">
          <div><span className="label">Target</span><strong>{formatCents(goal.targetCents)}</strong></div>
          <div><span className="label">Target date</span><strong>{goal.targetDate}</strong></div>
          <div><span className="label">Forecast date</span><strong>{forecast.forecastDate ?? "Not enough surplus"}</strong></div>
          <div><span className="label">Required pace</span><strong>{formatCents(forecast.requiredMonthlyCents)}/mo</strong></div>
          <div><span className="label">Cash buffer</span><strong>{formatCents(goal.cashBufferCents)}</strong></div>
          <div><span className="label">Available to contribute</span><strong>{formatCents(forecast.availableContributionCents)}</strong></div>
          <div><span className="label">Still to save</span><strong>{formatCents(forecast.remainingCents)}</strong></div>
          <div><span className="label">On track</span><strong>{forecast.onTrack ? "Yes" : "Not yet"}</strong></div>
        </div>
        {forecast.warning ? <p className="warning" role="status">{forecast.warning}</p> : null}
      </section>
      <section className="two-column">
        <div className="panel">
          <h2>Calculated assumptions</h2>
          <p className="muted">Window {forecast.dateRange.start} through {forecast.dateRange.end}. These numbers come from the forecast code.</p>
          <ul className="plain-list">
            {forecast.assumptions.map((line) => <li key={line}>{line}</li>)}
          </ul>
          <h3>Patterns that affect this goal</h3>
          {forecast.patterns.length === 0 ? <p className="muted">No category assumptions to compare yet.</p> : (
            <ul className="plain-list">
              {forecast.patterns.map((pattern) => <li key={pattern.category}>{patternSentence(pattern)}</li>)}
            </ul>
          )}
        </div>
        <div className={explanation?.provider === "gemini" ? "panel" : "panel demo-panel"}>
          <CoachPrivacyPanel />
          <div className="badge-row">
            {explanation?.provider === "gemini" ? <Badge kind="gemini">Gemini</Badge> : <Badge kind="demo">Demo suggestion</Badge>}
          </div>
          <h2>{explanation?.provider === "gemini" ? "Gemini explanation" : "Placeholder explanation"}</h2>
          {mode === "gemini" && explanation?.provider === "demo-placeholder" ? (
            <p className="warning" role="status">Gemini was unavailable, so this note is the demo placeholder.</p>
          ) : null}
          <p className="disclaimer">{explanation?.disclaimer ?? "Preparing the note from the active coach."}</p>
          {coachError ? <p className="field-error" role="alert">{coachError}</p> : null}
          {explanation ? explanation.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>) : <p className="muted">Preparing the note…</p>}
          {suggestion ? (
            <div className="suggestion">
              <p>{suggestion.summary}</p>
              <p className="muted">{suggestion.rationale}</p>
              {suggestion.proposedTargetDate ? (
                <button className="button" type="button" onClick={() => settle(onApproveDate(goal, suggestion.proposedTargetDate!, suggestion.provider))}>
                  Approve date change to {suggestion.proposedTargetDate}
                </button>
              ) : null}
              <p className="muted">The saved target date stays {goal.targetDate} until you approve a change.</p>
            </div>
          ) : null}
        </div>
      </section>
      <section className="panel">
        <h2>Supporting transactions</h2>
        {supporting.length === 0 ? <p className="muted">No transactions in this window support the forecast yet.</p> : supporting.map((item) => (
          <div className="activity" key={item.id}>
            <span><strong>{item.description || item.category || item.type}</strong><small>{item.date} · {item.category} · {item.type}{item.irregular && !item.expected ? " · irregular, excluded from income" : ""}</small></span>
            <strong className={item.type === "expense" || item.type === "withdrawal" ? "negative" : "positive"}>
              {item.type === "expense" || item.type === "withdrawal" ? "-" : "+"}{formatCents(item.amountCents)}
            </strong>
          </div>
        ))}
        {approval ? <p className="muted">Approval record: {approval.summary}</p> : null}
        <div className="danger-row">
          {confirmDelete ? (
            <>
              <span>Delete this goal from this device?</span>
              <button className="button danger" type="button" onClick={() => settle(onDelete(goal.id))}>Delete goal</button>
              <button className="button secondary" type="button" onClick={() => setConfirmDelete(false)}>Cancel</button>
            </>
          ) : (
            <button className="text-button danger-text" type="button" onClick={() => setConfirmDelete(true)}>Delete goal</button>
          )}
        </div>
      </section>
      {editing ? (
        <Modal title="Edit goal" onClose={() => setEditing(false)}>
          <p className="muted">Saving updates the goal and writes an audit event.</p>
          <GoalForm
            initial={goal}
            submitLabel="Save changes"
            onSubmit={async (input) => {
              await onUpdate(goal, input);
              setEditing(false);
            }}
          />
        </Modal>
      ) : null}
    </>
  );
}
