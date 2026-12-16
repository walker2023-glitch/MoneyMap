import type { ModelCaller } from "../src/ai/runOperation";
import { handleCoachHttp, type ProxyDeps } from "./proxy";

type NodeRequest = {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined> & { host?: string };
  [Symbol.asyncIterator](): AsyncIterator<Uint8Array | string>;
};

type NodeResponse = {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
};

export async function nodeToWebRequest(req: NodeRequest, hostFallback = "localhost"): Promise<Request> {
  const hostHeader = req.headers.host;
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader ?? hostFallback;
  const url = `http://${host}${req.url ?? "/api/coach"}`;
  const method = req.method ?? "GET";
  if (method === "GET" || method === "HEAD") return new Request(url, { method, headers: headerPairs(req) });
  const chunks: Uint8Array[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? new TextEncoder().encode(chunk) : chunk);
  }
  const body = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return new Request(url, { method, headers: headerPairs(req), body });
}

function headerPairs(req: NodeRequest): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    headers.set(key, Array.isArray(value) ? value.join(", ") : value);
  }
  return headers;
}

export async function sendWebResponse(res: NodeResponse, response: Response): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(await response.text());
}

export async function handleNodeCoachRequest(req: NodeRequest, res: NodeResponse, deps: ProxyDeps & { callModel?: ModelCaller }): Promise<void> {
  const request = await nodeToWebRequest(req);
  const response = await handleCoachHttp(request, deps);
  await sendWebResponse(res, response);
}
