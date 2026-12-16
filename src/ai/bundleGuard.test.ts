import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const secret = "mm-test-key-9f3c2a";

async function filesIn(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesIn(full) : [full];
  }));
  return files.flat();
}

describe("client bundle", () => {
  it("does not contain the Gemini key, host, or header", async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), "moneymap-dist-"));
    const previousKey = process.env.GEMINI_API_KEY;
    const previousVite = process.env.VITE_GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = secret;
    process.env.VITE_GEMINI_API_KEY = secret;
    try {
      await execFileAsync(path.resolve("node_modules/.bin/vite"), ["build", "--outDir", outDir, "--emptyOutDir"], {
        cwd: path.resolve("."),
        env: process.env,
      });
      const built = (await filesIn(outDir)).filter((file) => /\.(js|css|html|map)$/.test(file));
      expect(built.length).toBeGreaterThan(0);
      const contents = await Promise.all(built.map(async (file) => readFile(file, "utf8")));
      const bundle = contents.join("\n");
      expect(bundle).not.toContain(secret);
      expect(bundle).not.toContain("GEMINI_API_KEY");
      expect(bundle).not.toContain("generativelanguage.googleapis.com");
      expect(bundle).not.toContain("x-goog-api-key");
    } finally {
      if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = previousKey;
      if (previousVite === undefined) delete process.env.VITE_GEMINI_API_KEY;
      else process.env.VITE_GEMINI_API_KEY = previousVite;
      await rm(outDir, { recursive: true, force: true });
    }
  }, 90_000);
});
