import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { DraftValidationError } from "../domain/draft";
import { centsToInput, parseDollarsToCents } from "../domain/money";
import type { FieldSource } from "../domain/types";

export function settle(work: Promise<unknown>): void {
  void work.catch(() => undefined);
}

export function errorMessage(error: unknown): string {
  if (error instanceof DraftValidationError) return error.errors.join(" ");
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}

export function Badge({ kind, children }: { kind: "user" | "demo" | "gemini" | "draft" | "approved" | "calculated" | "sample"; children: ReactNode }) {
  return <span className={`badge ${kind}`}>{children}</span>;
}

export function SourceBadge({ source }: { source: FieldSource }) {
  if (source === "user-edit") return <Badge kind="user">You edited</Badge>;
  if (source === "calculated") return <Badge kind="calculated">Calculated</Badge>;
  if (source === "gemini-suggestion") return <Badge kind="gemini">Gemini</Badge>;
  return <Badge kind="demo">Demo suggestion</Badge>;
}

export function Legend() {
  return (
    <ul className="legend">
      <li><Badge kind="user">You entered</Badge> <span>Answers and edits you typed.</span></li>
      <li><Badge kind="demo">Demo suggestion</Badge> <span>Placeholder coach text. No model produced it.</span></li>
      <li><Badge kind="gemini">Gemini</Badge> <span>Text from Gemini. Amounts are still calculated here.</span></li>
      <li><Badge kind="draft">Draft</Badge> <span>A proposal that is not saved as a goal yet.</span></li>
      <li><Badge kind="approved">Approved</Badge> <span>Financial data you explicitly saved.</span></li>
      <li><Badge kind="calculated">Calculated</Badge> <span>Arithmetic done by the app, not by the coach.</span></li>
    </ul>
  );
}

export function StorageBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="storage-error" role="alert" data-testid="storage-error">
      <strong>IndexedDB problem</strong>
      <p>{message}</p>
      <button className="button secondary" type="button" onClick={onRetry}>Try storage again</button>
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const firstField = dialogRef.current?.querySelector<HTMLElement>("input, select, textarea, button");
    firstField?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previouslyFocused?.focus();
    };
  }, []);
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={dialogRef}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className="modal-close" type="button" onClick={onClose} aria-label="Close">×</button>
        <p className="eyebrow">MoneyMap</p>
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function DollarField({
  label,
  initialCents,
  onCents,
  source,
}: {
  label: string;
  initialCents: number;
  onCents: (cents: number) => void;
  source?: ReactNode;
}) {
  const [text, setText] = useState(() => centsToInput(initialCents));
  const [error, setError] = useState<string | null>(null);
  return (
    <label>
      <span className="field-heading"><span>{label}</span>{source}</span>
      <span className="money-input">
      <span aria-hidden="true">$</span>
      <input
        inputMode="decimal"
        value={text}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          if (!next.trim()) return;
          try {
            const cents = parseDollarsToCents(next);
            if (cents < 0) return;
            onCents(cents);
            setError(null);
          } catch {
            // Leave incomplete amounts in the field until they parse.
          }
        }}
        onBlur={() => {
          try {
            const cents = parseDollarsToCents(text);
            if (cents < 0) throw new Error("Use zero or a positive amount.");
            onCents(cents);
            setText(centsToInput(cents));
            setError(null);
          } catch (caught) {
            setError(caught instanceof Error ? caught.message : "Enter an amount.");
          }
        }}
      />
      </span>
      {error ? <span className="field-error">{error}</span> : null}
    </label>
  );
}

export function HistorySelect({ value, onChange }: { value: number; onChange: (months: number) => void }) {
  return (
    <label className="history-select">
      History window
      <select aria-label="History window" value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {Array.from({ length: 12 }, (_, index) => index + 1).map((months) => (
          <option key={months} value={months}>{months} month{months === 1 ? "" : "s"}</option>
        ))}
      </select>
    </label>
  );
}
