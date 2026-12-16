import { handleCoachHttp } from "../server/proxy";

type ProcessLike = { env?: Record<string, string | undefined> };

/**
 * Vercel Node function. The browser calls this same path.
 * GEMINI_API_KEY is read here and never returned.
 */
export default {
  async fetch(request: Request): Promise<Response> {
    const env = (globalThis as { process?: ProcessLike }).process?.env;
    return handleCoachHttp(request, { apiKey: env?.GEMINI_API_KEY ?? "" });
  },
};
