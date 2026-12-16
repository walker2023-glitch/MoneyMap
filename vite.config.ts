import react from "@vitejs/plugin-react";
import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { handleNodeCoachRequest } from "./server/devMiddleware";

function coachApiPlugin(): Plugin {
  return {
    name: "moneymap-coach-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split("?")[0] ?? "";
        if (path !== "/api/coach") {
          next();
          return;
        }
        try {
          const env = loadEnv(server.config.mode, server.config.root, "GEMINI_");
          await handleNodeCoachRequest(
            req as unknown as Parameters<typeof handleNodeCoachRequest>[0],
            res as unknown as Parameters<typeof handleNodeCoachRequest>[1],
            { apiKey: env.GEMINI_API_KEY ?? "" },
          );
        } catch {
          res.statusCode = 500;
          res.setHeader("content-type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ error: "proxy_failed" }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), coachApiPlugin()],
  test: {
    environment: "node",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.ts"],
    exclude: ["**/*.live.test.ts", "**/node_modules/**", "**/dist/**"],
  },
});
