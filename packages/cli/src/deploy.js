import { runWithInput, runCapture } from "./exec.js";

export function putSecrets(targetDir, values) {
  for (const [name, value] of Object.entries(values)) {
    console.log(`Setting secret ${name}...`);
    runWithInput("npx", ["wrangler", "secret", "put", name], value, { cwd: targetDir });
  }
}

/** Returns the deployed *.workers.dev URL if it can be parsed from wrangler's output. */
export function deploy(targetDir) {
  const stdout = runCapture("npx", ["wrangler", "deploy"], { cwd: targetDir });
  const match = stdout.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i);
  return match ? match[0] : null;
}
