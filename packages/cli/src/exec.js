import { spawnSync } from "node:child_process";

// npm/npx are .cmd shims on Windows. spawnSync-ing "npm.cmd" directly without
// a shell intermittently fails with EINVAL; shell:true routes it through
// cmd.exe, which resolves and quotes correctly.
const isWin = process.platform === "win32";

function spawnOpts(opts) {
  return isWin ? { shell: true, ...opts } : opts;
}

/** Runs a command with output streamed live. Throws on non-zero exit. */
export function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, { stdio: "inherit", ...spawnOpts(opts) });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(" ")} failed with exit code ${result.status}`);
  }
  return result;
}

/** Runs a command, echoes its output, and also returns stdout for parsing. */
export function runCapture(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, { encoding: "utf8", ...spawnOpts(opts) });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(" ")} failed with exit code ${result.status}`);
  }
  return result.stdout ?? "";
}

/** Runs a command feeding `input` on stdin (e.g. `wrangler secret put` reading a value). */
export function runWithInput(cmd, args, input, opts = {}) {
  const result = spawnSync(cmd, args, { input, stdio: ["pipe", "inherit", "inherit"], ...spawnOpts(opts) });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(" ")} failed with exit code ${result.status}`);
  }
  return result;
}
