import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vitest/config";

function loadEnvLocal(): Record<string, string> {
  const envPath = path.resolve(__dirname, ".env.local");
  if (!fs.existsSync(envPath)) return {};
  const out: Record<string, string> = {};
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && !(key in process.env)) {
      out[key] = val;
    }
  }
  return out;
}

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "src/**/*.test.ts",
      "frontend/**/*.test.ts",
      "backend/**/*.test.ts",
    ],
    env: loadEnvLocal(),
  },
  resolve: {
    alias: {
      "@/frontend": path.resolve(__dirname, "./frontend"),
      "@/backend": path.resolve(__dirname, "./backend"),
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
