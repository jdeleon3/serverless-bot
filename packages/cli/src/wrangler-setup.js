import fs from "node:fs";
import path from "node:path";
import { runCapture, run } from "./exec.js";

/** Provisions a real D1 database via the Cloudflare API — requires `wrangler login`. */
export function createD1Database(targetDir, projectName) {
  const stdout = runCapture("npx", ["wrangler", "d1", "create", `${projectName}-db`], { cwd: targetDir });
  const match = stdout.match(/database_id\s*=\s*"([0-9a-f-]+)"/i);
  if (!match) {
    throw new Error("Could not parse database_id from `wrangler d1 create` output");
  }
  return match[1];
}

export function injectDatabaseId(targetDir, databaseId) {
  const wranglerPath = path.join(targetDir, "wrangler.toml");
  const wrangler = fs.readFileSync(wranglerPath, "utf8").replace("REPLACE_WITH_D1_DATABASE_ID", databaseId);
  fs.writeFileSync(wranglerPath, wrangler);
}

export function applyMigrations(targetDir, { remote = false } = {}) {
  run("npx", ["wrangler", "d1", "migrations", "apply", "DB", remote ? "--remote" : "--local"], { cwd: targetDir });
}
