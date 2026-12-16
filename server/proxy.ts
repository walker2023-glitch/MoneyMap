import { GEMINI_MODEL } from "../src/ai/model";
import { CoachOutputError } from "../src/ai/schema";
import { sanitizeCoachRequest } from "../src/ai/sanitize";
import { runCoachOperation, type ModelCaller } from "../src/ai/runOperation";
import { createGeminiCaller, GeminiCallError } from "./gemini";

export const MAX_BODY_BYTES = 24_000;
export const RATE_LIMIT = 20;
export const RATE_WINDOW_MS = 60_000;

type LogFields = { operation: string; status: number; code: string; ms: number };

export type RateLimiter = {
  allow(key: string): boolean;
};

export function createRateLimiter(limit = RATE_LIMIT, windowMs = RATE_WINDOW_MS, now = () => Date.now()): RateLimiter {
  const hits = new Map<string, number[]>();
  return {
    allow(key: string) {
      const current = now();
      const recent = (hits.get(key) ?? []).filter((stamp) => current - stamp < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return false;
      }
      recent.push(current);
      hits.set(key, recent);
      return true;
    },
  };
}

export type ProxyDeps = {
  apiKey: string;
  fetchImpl?: typeof fetch;
  callModel?: ModelCaller;
  timeoutMs?: number;
  maxBodyBytes?: number;
  rateLimiter?: RateLimiter;
  log?: (entry: LogFields) => void;
  now?: () => number;
};

const defaultLimiter = createRateLimiter();

export async function handleCoachHttp(request: Request, deps: ProxyDeps): Promise<Response> {
  const started = deps.now?.() ?? Date.now();
  const url = new URL(request.url);
  if (url.pathname !== "/api/coach") {
    return finish(deps, started, "unknown", json(404, { error: "not_found" }), "not_found");
  }
  if (isCrossOrigin(request)) {
    return finish(deps, started, "status", json(403, { error: "cross_origin" }), "cross_origin");
  }
  if (request.method === "GET") {
    const configured = deps.apiKey.trim().length > 0;
    return finish(deps, started, "status", json(200, {
      configured,
      provider: configured ? "gemini" : "demo-placeholder",
      model: configured ? GEMINI_MODEL : null,
    }), "ok");
  }
  if (request.method !== "POST") {
    return finish(deps, started, "unknown", json(405, { error: "method_not_allowed" }), "method_not_allowed");
  }
  if (!deps.apiKey.trim()) {
    return finish(deps, started, "unconfigured", json(503, { error: "unconfigured", provider: "demo-placeholder" }), "unconfigured");
  }
  const limiter = deps.rateLimiter ?? defaultLimiter;
  if (!limiter.allow(clientKey(request))) {
    return finish(deps, started, "rate_limited", json(429, { error: "rate_limited" }), "rate_limited");
  }
  const raw = await request.text();
  if (raw.length > (deps.maxBodyBytes ?? MAX_BODY_BYTES)) {
    return finish(deps, started, "too_large", json(413, { error: "too_large" }), "too_large");
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw) as unknown;
  } catch {
    return finish(deps, started, "invalid_json", json(400, { error: "invalid_json" }), "invalid_json");
  }
  const body = asRecord(payload);
  if (!body || asRecord(body.consent)?.remoteCoachEnabled !== true) {
    return finish(deps, started, "consent", json(403, { error: "consent_required" }), "consent_required");
  }
  const operation = sanitizeCoachRequest(body);
  if (!operation) {
    return finish(deps, started, "invalid_request", json(400, { error: "invalid_request" }), "invalid_request");
  }
  try {
    const callModel = deps.callModel ?? createGeminiCaller({ apiKey: deps.apiKey, fetchImpl: deps.fetchImpl, timeoutMs: deps.timeoutMs });
    const result = await runCoachOperation(operation, callModel);
    return finish(deps, started, operation.operation, json(200, result), "ok");
  } catch (error) {
    if (error instanceof CoachOutputError) {
      return finish(deps, started, operation.operation, json(422, { error: error.code }), error.code);
    }
    if (error instanceof GeminiCallError && error.code === "timeout") {
      return finish(deps, started, operation.operation, json(504, { error: "timeout" }), "timeout");
    }
    return finish(deps, started, operation.operation, json(502, { error: "upstream_failed" }), "upstream_failed");
  }
}

function finish(deps: ProxyDeps, started: number, operation: string, response: Response, code: string): Response {
  const entry = { operation, status: response.status, code, ms: (deps.now?.() ?? Date.now()) - started };
  if (deps.log) deps.log(entry);
  else console.info(JSON.stringify({ service: "coach-proxy", ...entry }));
  return response;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function isCrossOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== request.headers.get("host");
  } catch {
    return true;
  }
}

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "local";
}
