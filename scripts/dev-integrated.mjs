// npm run dev:integrated
// Starts Person A's backend (person-a-backend) and the dashboard in live mode, wired together.
//
// - Uses FLAGJANITOR_API_TOKEN from your environment if set; otherwise generates a random
//   one for this session. The token is passed to both servers as a process environment
//   variable only: it is never printed, written to disk, or exposed to the browser.
// - Flagsmith / GitHub / AI credentials for live scans go in person-a-backend/.env;
//   without them the backend scans its offline fixture (shown as "Backend fixture").
// - Ctrl+C stops both.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const backendDir = fileURLToPath(new URL("../person-a-backend/", import.meta.url));
const port = process.env.PORT_BACKEND || "4317";
const token = process.env.FLAGJANITOR_API_TOKEN || randomBytes(32).toString("hex");

if (!existsSync(new URL("../person-a-backend/node_modules/typescript", import.meta.url))) {
  console.error("person-a-backend dependencies are missing. Run: npm --prefix person-a-backend ci");
  process.exit(1);
}

const children = [];
const stopAll = (code = 0) => {
  for (const c of children) if (!c.killed) c.kill();
  process.exit(code);
};
process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));

const backend = spawn(process.execPath, ["--env-file-if-exists=.env", "src/server.mjs"], {
  cwd: backendDir,
  env: { ...process.env, PORT: port, FLAGJANITOR_API_TOKEN: token },
  stdio: ["ignore", "pipe", "inherit"],
});
children.push(backend);
backend.on("exit", (code) => {
  console.error(`[backend] exited (${code}).`);
  stopAll(code ?? 1);
});

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Person A's backend did not start within 15 s.")), 15000);
  backend.stdout.on("data", (chunk) => {
    process.stdout.write(`[backend] ${chunk}`);
    if (/listening/i.test(String(chunk))) {
      clearTimeout(timer);
      resolve();
    }
  });
}).catch((e) => {
  console.error(e.message);
  stopAll(1);
});

const nextBin = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const dashboard = spawn(process.execPath, [nextBin, "dev"], {
  cwd: root,
  env: {
    ...process.env,
    NEXT_PUBLIC_FLAGJANITOR_API_MODE: "live",
    NEXT_PUBLIC_FLAGJANITOR_API_URL: "",
    FLAGJANITOR_BACKEND_URL: `http://127.0.0.1:${port}`,
    FLAGJANITOR_API_TOKEN: token,
  },
  stdio: "inherit",
});
children.push(dashboard);
dashboard.on("exit", (code) => stopAll(code ?? 0));
console.log(`[dev:integrated] backend on http://127.0.0.1:${port} (token set, not shown) - dashboard starting on http://localhost:3000`);
