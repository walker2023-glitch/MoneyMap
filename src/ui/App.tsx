import { useCallback, useEffect, useState } from "react";
import {
  approveCoachDraft,
  approveTargetDateChange,
  createAssumption,
  createManualGoal,
  createTransaction,
  deleteAllChatSessions,
  deleteAssumption,
  deleteChatMessage,
  deleteChatSession,
  deleteGoal,
  deleteTransaction,
  saveCoachSession,
  updateGoal,
  updateTransaction,
} from "../app/actions";
import type { GoalInput } from "../domain/draft";
import { DraftValidationError } from "../domain/draft";
import { todayISODate } from "../domain/dates";
import type { AppData, ChatSession, Goal, GoalDraft } from "../domain/types";
import { describeStorageError } from "../persistence/db";
import { loadOrSeed } from "../persistence/repository";
import { ActivityView } from "./ActivityView";
import { AssumptionsView } from "./AssumptionsView";
import { AuditView } from "./AuditView";
import { CoachConnectionProvider } from "./CoachPrivacy";
import { CoachView } from "./CoachView";
import { DashboardView } from "./DashboardView";
import { GoalView } from "./GoalView";
import { StorageBanner } from "./widgets";

type View =
  | { name: "dashboard" }
  | { name: "goal"; id: string }
  | { name: "activity" }
  | { name: "assumptions" }
  | { name: "audit" }
  | { name: "coach"; sessionId: string | null };

const NAV: { name: View["name"]; label: string }[] = [
  { name: "dashboard", label: "Overview" },
  { name: "activity", label: "Activity" },
  { name: "assumptions", label: "Assumptions" },
  { name: "audit", label: "Audit" },
  { name: "coach", label: "Goal coach" },
];

export default function App() {
  const [data, setData] = useState<AppData | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ name: "dashboard" });
  const [coachSessionId, setCoachSessionId] = useState<string | null>(null);
  const [historyMonths, setHistoryMonths] = useState(3);
  const [asOf] = useState(() => todayISODate());

  const refresh = useCallback(() => {
    loadOrSeed()
      .then((loaded) => {
        setData(loaded);
        setStorageError(null);
      })
      .catch((error: unknown) => setStorageError(describeStorageError(error)));
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadOrSeed()
      .then((loaded) => {
        if (!cancelled) setData(loaded);
      })
      .catch((error: unknown) => {
        if (!cancelled) setStorageError(describeStorageError(error));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const run = useCallback(async (work: () => Promise<AppData>) => {
    try {
      const next = await work();
      setData(next);
      setStorageError(null);
      return next;
    } catch (error) {
      if (!(error instanceof DraftValidationError)) setStorageError(describeStorageError(error));
      throw error;
    }
  }, []);

  const current = view.name === "goal" ? "dashboard" : view.name;

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">M</span><span>MoneyMap</span></div>
        <p className="device-note">On this device only</p>
      </header>
      <CoachConnectionProvider data={data}>
      <p className="disclosure-bar" data-testid="sync-disclosure">
        Stored only on this device. MoneyMap does not sync or back up financial data across devices. A Gemini request leaves this device only after you turn Gemini on, and it does not include your transaction history.
      </p>
      {data ? (
      <nav className="nav" aria-label="Primary">
        {NAV.map((item) => (
          <button
            key={item.name}
            type="button"
            aria-current={current === item.name ? "page" : undefined}
            onClick={() => {
              if (item.name === "coach") {
                const sessionId = view.name === "coach" ? view.sessionId : coachSessionId;
                setCoachSessionId(sessionId);
                setView({ name: "coach", sessionId });
                return;
              }
              if (item.name === "dashboard") setView({ name: "dashboard" });
              else if (item.name === "activity") setView({ name: "activity" });
              else if (item.name === "assumptions") setView({ name: "assumptions" });
              else if (item.name === "audit") setView({ name: "audit" });
            }}
          >
            {item.label}
          </button>
        ))}
      </nav>
      ) : null}
      {storageError ? <StorageBanner message={storageError} onRetry={refresh} /> : null}
      {!data && !storageError ? <p className="muted" role="status">Loading the data stored on this device…</p> : null}
      {!data && storageError ? (
        <section className="panel">
          <h1 className="section-title">MoneyMap can’t reach IndexedDB</h1>
          <p>Goals, transactions, assumptions, chat, and audit history stay in this browser’s IndexedDB. Until storage works, nothing can be saved, and nothing is synced to another device.</p>
        </section>
      ) : null}
      {data ? (
        <Views
          data={data}
          view={view}
          asOf={asOf}
          historyMonths={historyMonths}
          setHistoryMonths={setHistoryMonths}
          setView={setView}
          run={run}
          coachSessionId={coachSessionId}
          setCoachSessionId={setCoachSessionId}
        />
      ) : null}
      <footer className="footer">
        <p>Planning assistance, not financial or investment advice. Gemini does not run unless you turn it on, and it cannot save a goal. Demo replies stay labeled as a placeholder. Sign-in, live product research, and cross-device sync are future work.</p>
      </footer>
      </CoachConnectionProvider>
    </main>
  );
}

function Views({
  data,
  view,
  asOf,
  historyMonths,
  setHistoryMonths,
  setView,
  run,
  coachSessionId,
  setCoachSessionId,
}: {
  data: AppData;
  view: View;
  asOf: string;
  historyMonths: number;
  setHistoryMonths: (months: number) => void;
  setView: (view: View | ((current: View) => View)) => void;
  run: (work: () => Promise<AppData>) => Promise<AppData>;
  coachSessionId: string | null;
  setCoachSessionId: (sessionId: string | null | ((current: string | null) => string | null)) => void;
}) {
  if (view.name === "activity") {
    return (
      <ActivityView
        data={data}
        onCreate={(input) => run(() => createTransaction(input)).then(() => undefined)}
        onUpdate={(id, input) => run(() => updateTransaction(id, input)).then(() => undefined)}
        onDelete={(id) => run(() => deleteTransaction(id)).then(() => undefined)}
      />
    );
  }
  if (view.name === "assumptions") {
    return (
      <AssumptionsView
        data={data}
        onCreate={(input) => run(() => createAssumption(input)).then(() => undefined)}
        onDelete={(id) => run(() => deleteAssumption(id)).then(() => undefined)}
      />
    );
  }
  if (view.name === "audit") return <AuditView data={data} />;
  if (view.name === "coach") {
    return (
      <CoachView
        sessions={[...data.chatSessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))}
        activeSessionId={view.sessionId}
        asOf={asOf}
        onSelect={(sessionId) => {
          setCoachSessionId(sessionId);
          setView({ name: "coach", sessionId });
        }}
        onStartNew={() => {
          setCoachSessionId(null);
          setView({ name: "coach", sessionId: null });
        }}
        onPersist={(session: ChatSession) => run(() => saveCoachSession(session)).then(() => {
          setCoachSessionId((current) => current && current !== session.id ? current : session.id);
          setView((current) => {
            if (current.name !== "coach") return current;
            if (current.sessionId && current.sessionId !== session.id) return current;
            return { name: "coach", sessionId: session.id };
          });
        })}
        onApprove={(session: ChatSession, draft: GoalDraft) => run(() => approveCoachDraft(session, draft)).then(() => {
          setCoachSessionId(session.id);
          setView({ name: "coach", sessionId: session.id });
        })}
        onDeleteSession={(sessionId) => run(() => deleteChatSession(sessionId)).then(() => {
          if (coachSessionId === sessionId) setCoachSessionId(null);
          if (view.name === "coach" && view.sessionId === sessionId) setView({ name: "coach", sessionId: null });
        })}
        onDeleteMessage={(sessionId, messageId) => run(() => deleteChatMessage(sessionId, messageId)).then(() => undefined)}
        onDeleteAll={() => run(() => deleteAllChatSessions()).then(() => {
          setCoachSessionId(null);
          setView({ name: "coach", sessionId: null });
        })}
        onOpenGoal={(id) => setView({ name: "goal", id })}
      />
    );
  }
  if (view.name === "goal") {
    const goal = data.goals.find((item) => item.id === view.id);
    if (!goal) {
      return (
        <section className="panel">
          <h1 className="section-title">That goal is not on this device</h1>
          <button className="button" type="button" onClick={() => setView({ name: "dashboard" })}>Back to overview</button>
        </section>
      );
    }
    return (
      <GoalView
        goal={goal}
        data={data}
        asOf={asOf}
        historyMonths={historyMonths}
        onHistoryMonths={setHistoryMonths}
        onBack={() => setView({ name: "dashboard" })}
        onUpdate={(current: Goal, patch: Partial<GoalInput> & { status?: Goal["status"] }) => run(() => updateGoal(current, patch)).then(() => undefined)}
        onDelete={(goalId) => run(() => deleteGoal(goalId)).then(() => setView({ name: "dashboard" }))}
        onApproveDate={(current, targetDate, provider) => run(() => approveTargetDateChange(current, targetDate, provider)).then(() => undefined)}
      />
    );
  }
  return (
    <DashboardView
      data={data}
      asOf={asOf}
      historyMonths={historyMonths}
      onHistoryMonths={setHistoryMonths}
      onOpenGoal={(id) => setView({ name: "goal", id })}
      onOpenCoach={() => {
        setView({ name: "coach", sessionId: coachSessionId });
      }}
      onCreateGoal={(input) => run(() => createManualGoal(input)).then(() => undefined)}
      onCreateTransaction={(input) => run(() => createTransaction(input)).then(() => undefined)}
    />
  );
}
