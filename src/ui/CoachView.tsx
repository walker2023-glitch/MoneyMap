import { useEffect, useRef, useState } from "react";
import type { GoalCoachProvider, ProviderId } from "../ai/types";
import { validateGoalDraft } from "../domain/draft";
import { formatCents } from "../domain/money";
import { createId } from "../domain/ids";
import {
  GOAL_TYPES,
  type ChatMessage,
  type ChatSession,
  type CoachAnswers,
  type DraftField,
  type GoalDraft,
  type GoalType,
} from "../domain/types";
import { CoachPrivacyPanel, useCoachConnection } from "./CoachPrivacy";
import { Badge, DollarField, Legend, SourceBadge, errorMessage, settle } from "./widgets";

const emptyAnswers = (vagueGoal = ""): CoachAnswers => ({
  vagueGoal,
  useCase: "",
  osOrModel: "",
  performanceNeeds: "",
  priceRange: "",
  desiredDate: "",
});

export function CoachView({
  sessions,
  activeSessionId,
  asOf,
  onPersist,
  onSelect,
  onApprove,
  onDeleteSession,
  onDeleteMessage,
  onDeleteAll,
  onOpenGoal,
  onStartNew,
}: {
  sessions: ChatSession[];
  activeSessionId: string | null;
  asOf: string;
  onPersist: (session: ChatSession) => Promise<void>;
  onSelect: (sessionId: string) => void;
  onApprove: (session: ChatSession, draft: GoalDraft) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onDeleteMessage: (sessionId: string, messageId: string) => Promise<void>;
  onDeleteAll: () => Promise<void>;
  onOpenGoal: (goalId: string) => void;
  onStartNew: () => void;
}) {
  const { coach, mode } = useCoachConnection();
  const session = sessions.find((item) => item.id === activeSessionId) ?? null;
  const [vagueGoal, setVagueGoal] = useState("Buy a computer");
  const [answers, setAnswers] = useState<CoachAnswers>(emptyAnswers());
  const [draft, setDraft] = useState<GoalDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmSessionId, setConfirmSessionId] = useState<string | null>(null);

  const chain = useRef(Promise.resolve());
  const saveSeq = useRef(0);

  useEffect(() => {
    setAnswers(session?.answers ?? emptyAnswers());
    setDraft(session?.draft ?? null);
    setError(null);
  }, [session?.id, session?.phase, session?.draft?.id]);

  function enqueue(work: () => Promise<void>): Promise<void> {
    const next = chain.current.then(work, work);
    chain.current = next.then(() => undefined, () => undefined);
    return next;
  }

  function queueProgress(base: ChatSession, nextAnswers: CoachAnswers, nextDraft: GoalDraft | null) {
    if (base.phase === "approved") return;
    const seq = ++saveSeq.current;
    void enqueue(async () => {
      if (seq !== saveSeq.current) return;
      await onPersist({
        ...base,
        answers: nextAnswers,
        draft: nextDraft,
        phase: nextDraft ? "draft" : base.phase,
        updatedAt: new Date().toISOString(),
      });
    });
  }

  function changeDraft<K extends DraftField>(field: K, value: GoalDraft[K]) {
    if (!draft || !session || session.phase === "approved") return;
    const next: GoalDraft = {
      ...draft,
      [field]: value,
      fieldSources: { ...draft.fieldSources, [field]: "user-edit" },
    };
    setDraft(next);
    queueProgress(session, answers, next);
  }

  function changeAnswer(patch: Partial<CoachAnswers>) {
    if (!session || session.phase === "approved") return;
    const next = { ...answers, ...patch };
    setAnswers(next);
    queueProgress(session, next, draft);
  }

  const errors = draft ? validateGoalDraft(draft) : [];
  const answersReady = Boolean(answers.useCase.trim() && answers.osOrModel.trim() && answers.performanceNeeds.trim() && answers.priceRange.trim() && answers.desiredDate);

  async function run(work: () => Promise<void>) {
    setPending(true);
    setError(null);
    try {
      await work();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <div data-testid="coach-panel">
      <section className="page-header">
        <div>
          <p className="eyebrow">Goal coach</p>
          <h1 className="section-title">Shape a vague goal</h1>
          <p className="muted">The coach asks a few questions, shows a draft, and waits for your approval. Nothing financial is saved before that.</p>
        </div>
        <button className="button secondary" type="button" onClick={onStartNew}>New conversation</button>
      </section>
      <CoachPrivacyPanel />
      <Legend />
      <div className="coach-layout">
        <div>
          {!session ? (
            <section className="panel">
              <h2>1. Describe the goal</h2>
              <p className="muted">Start with something broad. “Buy a computer” is enough.</p>
              <form
                className="form-grid"
                onSubmit={(event) => {
                  event.preventDefault();
                  const topic = vagueGoal.trim();
                  if (!topic) {
                    setError("Describe the goal you want to plan.");
                    return;
                  }
                  void run(async () => {
                    const now = new Date().toISOString();
                    const [questions, reply] = await Promise.all([
                      coach.generateGoalQuestions({ vagueGoal: topic }),
                      coach.sendChatMessage({ vagueGoal: topic, messages: [{ role: "user", content: topic }] }),
                    ]);
                    const created: ChatSession = {
                      id: createId(),
                      title: topic,
                      phase: "questions",
                      provider: questions.provider,
                      questions: questions.questions,
                      answers: emptyAnswers(topic),
                      draft: null,
                      approvedGoalId: null,
                      createdAt: now,
                      updatedAt: now,
                      messages: [
                        { id: createId(), role: "user", origin: "user", content: topic, createdAt: now },
                        { id: createId(), role: "coach", origin: messageOrigin(reply.provider), content: reply.reply, createdAt: now },
                      ],
                    };
                    await onPersist(created);
                  });
                }}
              >
                <label>What are you saving for?
                  <textarea value={vagueGoal} onChange={(event) => setVagueGoal(event.target.value)} rows={3} />
                </label>
                {error ? <p className="field-error" role="alert">{error}</p> : null}
                <button className="button" type="submit" disabled={pending}>{mode === "gemini" ? "Ask Gemini" : "Ask the demo coach"}</button>
              </form>
            </section>
          ) : (
            <section className="stack">
              <ol className="steps" aria-label="Coach progress">
                <li className="done">Describe</li>
                <li className={session.phase === "questions" ? "current" : "done"}>Clarify</li>
                <li className={session.phase === "draft" ? "current" : session.phase === "approved" ? "done" : ""}>Draft</li>
                <li className={session.phase === "approved" ? "current" : ""}>Approve</li>
              </ol>
              <section className="panel" aria-label="Conversation">
                <h2>Conversation</h2>
                {session.messages.map((message) => (
                  <article key={message.id} className={`message ${message.origin}`}>
                    <div className="badge-row">{messageBadge(message.origin)}</div>
                    <p>{message.content}</p>
                    <button className="text-button" type="button" onClick={() => settle(onDeleteMessage(session.id, message.id))}>Delete message</button>
                  </article>
                ))}
              </section>
              <section className="panel user-panel" data-testid="coach-answers">
                <div className="badge-row"><Badge kind="user">You entered</Badge></div>
                <h2>2. Your answers</h2>
                <p className="muted">What you type here is yours. It stays on this device until you turn Gemini on. It is not a goal until you approve a draft.</p>
                <div className="form-grid">
                  {session.questions.map((question) => (
                    <label key={question.id}>
                      <span>{question.prompt}</span>
                      {question.input === "date" ? (
                        <input
                          type="date"
                          value={answers.desiredDate}
                          disabled={session.phase === "approved"}
                          onChange={(event) => changeAnswer({ desiredDate: event.target.value })}
                        />
                      ) : (
                        <input
                          value={answers[question.id]}
                          disabled={session.phase === "approved"}
                          onChange={(event) => changeAnswer({ [question.id]: event.target.value })}
                        />
                      )}
                      <span className="hint">{question.hint}</span>
                    </label>
                  ))}
                </div>
                {session.phase !== "approved" ? (
                  <div className="actions inline-actions">
                    <button
                      className="button"
                      type="button"
                      disabled={!answersReady || pending}
                      onClick={() => void run(async () => {
                        ++saveSeq.current;
                        await enqueue(() => refreshDraft(coach, session, answers, asOf, onPersist));
                      })}
                    >
                      {session.draft
                        ? mode === "gemini" ? "Replace draft with a new Gemini suggestion" : "Replace draft with a new demo suggestion"
                        : "Generate draft"}
                    </button>
                  </div>
                ) : null}
                {!answersReady ? <p className="muted">Answer each question, including a price and a date, to generate a draft.</p> : null}
              </section>
              {draft && session.phase !== "approved" ? (
                <section className="panel draft-panel" data-testid="coach-draft">
                  <div className="badge-row"><Badge kind="draft">Draft — not saved</Badge></div>
                  <h2>3. Draft proposal</h2>
                  <p className="muted">This is a draft. Edit it here. It becomes a goal only when you approve it, which also writes an audit event.</p>
                  <div className="form-grid">
                    <label>
                      <span className="field-heading"><span>Goal name</span><SourceBadge source={draft.fieldSources.name} /></span>
                      <input value={draft.name} onChange={(event) => changeDraft("name", event.target.value)} />
                    </label>
                    <label>
                      <span className="field-heading"><span>Description</span><SourceBadge source={draft.fieldSources.description} /></span>
                      <textarea value={draft.description} onChange={(event) => changeDraft("description", event.target.value)} />
                    </label>
                    <label>
                      <span className="field-heading"><span>Goal type</span><SourceBadge source={draft.fieldSources.goalType} /></span>
                      <select value={draft.goalType} onChange={(event) => changeDraft("goalType", event.target.value as GoalType)}>
                        {GOAL_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                      </select>
                    </label>
                    <DollarField
                      key={`${draft.id}-target`}
                      label="Target amount"
                      initialCents={draft.targetCents}
                      source={<SourceBadge source={draft.fieldSources.targetCents} />}
                      onCents={(cents) => changeDraft("targetCents", cents)}
                    />
                    <label>
                      <span className="field-heading"><span>Target date</span><SourceBadge source={draft.fieldSources.targetDate} /></span>
                      <input type="date" value={draft.targetDate} onChange={(event) => changeDraft("targetDate", event.target.value)} />
                    </label>
                    <DollarField
                      key={`${draft.id}-start`}
                      label="Starting balance"
                      initialCents={draft.startingBalanceCents}
                      source={<SourceBadge source={draft.fieldSources.startingBalanceCents} />}
                      onCents={(cents) => changeDraft("startingBalanceCents", cents)}
                    />
                    <DollarField
                      key={`${draft.id}-buffer`}
                      label="Cash buffer"
                      initialCents={draft.cashBufferCents}
                      source={<SourceBadge source={draft.fieldSources.cashBufferCents} />}
                      onCents={(cents) => changeDraft("cashBufferCents", cents)}
                    />
                    <label>
                      <span className="field-heading"><span>Priority</span><SourceBadge source={draft.fieldSources.priority} /></span>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={draft.priority}
                        onChange={(event) => changeDraft("priority", Number(event.target.value))}
                      />
                    </label>
                    <label>
                      <span className="field-heading"><span>Assumptions used</span><SourceBadge source={draft.fieldSources.assumptions} /></span>
                      <textarea
                        value={draft.assumptions.join("\n")}
                        onChange={(event) => changeDraft("assumptions", event.target.value.split("\n").map((line) => line.trim()).filter(Boolean))}
                      />
                    </label>
                  </div>
                  <p className="draft-total">Draft target <strong>{formatCents(draft.targetCents)}</strong> by {draft.targetDate || "a date you still need to choose"}.</p>
                  {errors.length > 0 ? (
                    <ul className="field-error" role="alert">
                      {errors.map((item) => <li key={item}>{item}</li>)}
                    </ul>
                  ) : null}
                  {error ? <p className="field-error" role="alert">{error}</p> : null}
                  <div className="actions inline-actions">
                    <button
                      className="button secondary"
                      type="button"
                      disabled={pending}
                      onClick={() => void run(async () => {
                        ++saveSeq.current;
                        await enqueue(() => onPersist({ ...session, answers, draft, phase: "draft", updatedAt: new Date().toISOString() }));
                      })}
                    >
                      Save draft on this device
                    </button>
                    <button
                      className="button"
                      type="button"
                      data-testid="approve-goal"
                      disabled={pending || errors.length > 0}
                      onClick={() => void run(async () => {
                        ++saveSeq.current;
                        await enqueue(() => onApprove({ ...session, answers, draft, phase: "draft" }, draft));
                      })}
                    >
                      Approve and save goal
                    </button>
                  </div>
                  <p className="muted">Edits stay in this conversation on this device. Approval is the step that creates the goal.</p>
                </section>
              ) : null}
              {session.phase === "approved" && session.approvedGoalId ? (
                <section className="panel approved-panel" data-testid="approved-goal">
                  <div className="badge-row"><Badge kind="approved">Approved financial data</Badge></div>
                  <h2>Saved on this device</h2>
                  <p>You approved this goal. An audit event was recorded. The coach did not save it on its own.</p>
                  <button className="button" type="button" onClick={() => onOpenGoal(session.approvedGoalId!)}>View saved goal</button>
                </section>
              ) : null}
              {error && session.phase !== "draft" ? <p className="field-error" role="alert">{error}</p> : null}
            </section>
          )}
        </div>
        <aside className="panel">
          <h2>Chat on this device</h2>
          <p className="muted">Conversations stay in IndexedDB until you delete them. They are not synced.</p>
          {sessions.length === 0 ? <p className="muted">No conversations yet.</p> : (
            <ul className="plain-list">
              {sessions.map((item) => (
                <li key={item.id} className="session-row">
                  <button className="text-button" type="button" onClick={() => onSelect(item.id)} aria-current={item.id === session?.id ? "page" : undefined}>
                    {item.title}
                  </button>
                  <span className="muted">{item.phase}</span>
                  {confirmSessionId === item.id ? (
                    <button className="text-button danger-text" type="button" onClick={() => settle(onDeleteSession(item.id).then(() => setConfirmSessionId(null)))}>Confirm delete</button>
                  ) : (
                    <button className="text-button" type="button" onClick={() => setConfirmSessionId(item.id)}>Delete</button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {sessions.length > 0 ? (
            confirmClear ? (
              <button className="button danger" type="button" onClick={() => settle(onDeleteAll().then(() => setConfirmClear(false)))}>Delete all chat history</button>
            ) : (
              <button className="text-button danger-text" type="button" onClick={() => setConfirmClear(true)}>Delete all chat history</button>
            )
          ) : null}
        </aside>
      </div>
    </div>
  );
}

async function refreshDraft(
  coach: GoalCoachProvider,
  session: ChatSession,
  answers: CoachAnswers,
  asOf: string,
  onPersist: (session: ChatSession) => Promise<void>,
) {
  const draft = await coach.draftGoal({ answers: { ...answers, vagueGoal: answers.vagueGoal || session.title }, asOf });
  const now = new Date().toISOString();
  const label = draft.source === "gemini"
    ? "Gemini drafted this. The amounts were calculated by MoneyMap."
    : "Demo placeholder. No AI provider is connected, and this was not produced by a real model.";
  await onPersist({
    ...session,
    provider: draft.source === "gemini" ? "gemini" : "demo-placeholder",
    answers: { ...answers, vagueGoal: answers.vagueGoal || session.title },
    draft,
    phase: "draft",
    updatedAt: now,
    messages: [
      ...session.messages,
      {
        id: createId(),
        role: "coach",
        origin: draft.source === "gemini" ? "gemini-suggestion" : "demo-suggestion",
        content: `${label} Draft “${draft.name}” is ${formatCents(draft.targetCents)} by ${draft.targetDate}. It is not saved until you approve it.`,
        createdAt: now,
      },
    ],
  });
}

function messageOrigin(provider: ProviderId): ChatMessage["origin"] {
  return provider === "gemini" ? "gemini-suggestion" : "demo-suggestion";
}

function messageBadge(origin: ChatMessage["origin"]) {
  if (origin === "user") return <Badge kind="user">You entered</Badge>;
  if (origin === "gemini-suggestion") return <Badge kind="gemini">Gemini</Badge>;
  if (origin === "demo-suggestion") return <Badge kind="demo">Demo suggestion</Badge>;
  return <Badge kind="approved">Saved</Badge>;
}
