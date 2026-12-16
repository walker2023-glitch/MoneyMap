import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { demoGoalCoach } from "../ai/demoAdapter";
import { createGeminiGoalCoach } from "../ai/geminiCoach";
import { GEMINI_MODEL } from "../ai/model";
import {
  buildSharePacket,
  DEFAULT_CONSENT,
  previewOutbound,
  readConsent,
  writeConsent,
  type CoachConsent,
  type OutboundPreview,
} from "../ai/privacy";
import type { GoalCoachProvider } from "../ai/types";
import { emptyAppData, type AppData } from "../domain/types";
import { Badge } from "./widgets";

export type CoachAvailability = "checking" | "available" | "unavailable";

type CoachConnectionValue = {
  availability: CoachAvailability;
  consent: CoachConsent;
  setConsent: (next: CoachConsent) => void;
  mode: "demo" | "gemini";
  coach: GoalCoachProvider;
  preview: OutboundPreview;
};

const CoachConnectionContext = createContext<CoachConnectionValue | null>(null);

function browserStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function CoachConnectionProvider({ data, children }: { data: AppData | null; children: ReactNode }) {
  const [availability, setAvailability] = useState<CoachAvailability>("checking");
  const [consent, setConsentState] = useState<CoachConsent>(() => readConsent(browserStorage()));
  const dataRef = useRef(data);
  const consentRef = useRef(consent);
  dataRef.current = data;
  consentRef.current = consent;

  useEffect(() => {
    let cancelled = false;
    fetch("/api/coach")
      .then(async (response) => {
        if (!response.ok) throw new Error("status");
        return response.json() as Promise<{ configured?: boolean }>;
      })
      .then((body) => {
        if (!cancelled) setAvailability(body.configured === true ? "available" : "unavailable");
      })
      .catch(() => {
        if (!cancelled) setAvailability("unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const mode: "demo" | "gemini" = availability === "available" && consent.remoteCoachEnabled ? "gemini" : "demo";
  const coach = useMemo(() => {
    if (mode !== "gemini") return demoGoalCoach;
    return createGeminiGoalCoach({
      consent: () => consentRef.current,
      share: () => buildSharePacket(consentRef.current, dataRef.current ?? emptyAppData()),
    });
  }, [mode]);

  function setConsent(next: CoachConsent) {
    const stored = {
      remoteCoachEnabled: next.remoteCoachEnabled === true,
      shareGoalSummaries: next.shareGoalSummaries === true,
      shareAssumptions: next.shareAssumptions === true,
    };
    setConsentState(stored);
    const storage = browserStorage();
    if (storage) writeConsent(storage, stored);
  }

  const packet = buildSharePacket(consent, data ?? emptyAppData());
  const preview = previewOutbound({
    consent,
    goals: packet.goals ?? [],
    assumptions: packet.assumptions ?? [],
  });

  const value = { availability, consent, setConsent, mode, coach, preview };
  return <CoachConnectionContext.Provider value={value}>{children}</CoachConnectionContext.Provider>;
}

export function useCoachConnection(): CoachConnectionValue {
  const value = useContext(CoachConnectionContext);
  if (!value) {
    return {
      availability: "unavailable",
      consent: { ...DEFAULT_CONSENT },
      setConsent: () => undefined,
      mode: "demo",
      coach: demoGoalCoach,
      preview: previewOutbound({ consent: DEFAULT_CONSENT, goals: [], assumptions: [] }),
    };
  }
  return value;
}

export function CoachPrivacyPanel() {
  const { availability, consent, setConsent, mode, preview } = useCoachConnection();
  const geminiAvailable = availability === "available";
  return (
    <section className="privacy-panel" data-testid="gemini-consent" aria-label="Goal coach privacy">
      <div className="provider-banner" data-testid="coach-provider-banner" role="note">
        {mode === "gemini" ? <Badge kind="gemini">Gemini</Badge> : <Badge kind="demo">Demo placeholder</Badge>}
        <p>
          {availability === "checking"
            ? "Checking whether Gemini is configured. Until then, the coach is the demo placeholder and nothing is sent."
            : mode === "gemini"
              ? `Gemini is on. Requests go to the server, which calls ${GEMINI_MODEL}. Replies from that call are labeled Gemini. If the call fails, the reply is labeled as the demo placeholder instead. Nothing is saved until you approve it.`
              : geminiAvailable
                ? `A server key for Gemini (${GEMINI_MODEL}) is set, and Gemini is off. This screen uses the demo placeholder. Nothing is sent until you turn Gemini on.`
                : "Demo placeholder. No AI provider is connected, and these notes were not produced by a real model."}
        </p>
      </div>
      <h2>What can leave this device</h2>
      <p className="muted">Financial data stays in this browser unless you opt in. Turning Gemini off stops further requests immediately.</p>
      <label className="check">
        <input
          type="checkbox"
          data-testid="gemini-toggle"
          checked={geminiAvailable && consent.remoteCoachEnabled}
          disabled={!geminiAvailable}
          onChange={(event) => setConsent({ ...consent, remoteCoachEnabled: event.target.checked })}
        />
        Use Gemini for the goal coach
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={consent.shareGoalSummaries}
          disabled={!geminiAvailable || !consent.remoteCoachEnabled}
          onChange={(event) => setConsent({ ...consent, shareGoalSummaries: event.target.checked })}
        />
        Also share goal names, targets, balances, and priorities
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={consent.shareAssumptions}
          disabled={!geminiAvailable || !consent.remoteCoachEnabled}
          onChange={(event) => setConsent({ ...consent, shareAssumptions: event.target.checked })}
        />
        Also share monthly assumptions
      </label>
      <div data-testid="outbound-preview">
        <h3>Sent if Gemini is on</h3>
        <ul className="preview-list">
          {preview.included.map((line) => <li key={line}>{line}</li>)}
        </ul>
        <h3>Stays on this device</h3>
        <ul className="preview-list">
          {preview.excluded.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </div>
    </section>
  );
}
