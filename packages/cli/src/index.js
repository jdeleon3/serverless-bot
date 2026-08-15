#!/usr/bin/env node
import path from "node:path";
import * as clack from "@clack/prompts";
import { PRESETS, scaffold, readDevVarsKeys, writeDevVars } from "./scaffold.js";
import { promptPreset, promptProjectName, promptSecrets } from "./prompts.js";
import { run } from "./exec.js";
import { createD1Database, injectDatabaseId, applyMigrations } from "./wrangler-setup.js";
import { putSecrets, deploy } from "./deploy.js";
import { printNextSteps } from "./next-steps.js";

async function main() {
  const args = process.argv.slice(2);
  const deployFlagIndex = args.indexOf("--deploy");
  const wantsDeploy = deployFlagIndex !== -1;
  if (wantsDeploy) args.splice(deployFlagIndex, 1);

  const [presetArg, projectNameArg] = args;

  clack.intro("create-serverless-bot");

  const presetId = PRESETS.some((p) => p.id === presetArg) ? presetArg : await promptPreset(PRESETS);
  const projectName = projectNameArg ?? (await promptProjectName(presetId));
  const targetDir = path.resolve(process.cwd(), projectName);

  const scaffoldSpinner = clack.spinner();
  scaffoldSpinner.start(`Scaffolding ${presetId} into ./${projectName}`);
  const { hasD1 } = scaffold(presetId, projectName, targetDir);
  scaffoldSpinner.stop(`Scaffolded ./${projectName}`);

  clack.log.step("Installing dependencies (npm install)...");
  run("npm", ["install"], { cwd: targetDir });

  const secretKeys = readDevVarsKeys(targetDir);
  clack.log.step("Configure secrets for local dev (written to .dev.vars, gitignored):");
  const secretValues = await promptSecrets(secretKeys);
  writeDevVars(targetDir, secretValues);

  if (hasD1) {
    const d1Spinner = clack.spinner();
    d1Spinner.start("Creating D1 database and applying migrations (local)");
    const databaseId = createD1Database(targetDir, projectName);
    injectDatabaseId(targetDir, databaseId);
    applyMigrations(targetDir, { remote: false });
    d1Spinner.stop("D1 database created and migrated (local)");
  }

  let deployedUrl = null;
  if (wantsDeploy) {
    clack.log.step("Deploying...");
    if (hasD1) applyMigrations(targetDir, { remote: true });
    putSecrets(targetDir, secretValues);
    deployedUrl = deploy(targetDir);
  }

  clack.outro(wantsDeploy ? "Deployed." : `Done. cd ${projectName} && npm run dev`);
  printNextSteps(presetId, { deployedUrl, secretValues });
}

main().catch((err) => {
  clack.log.error(err.message ?? String(err));
  process.exit(1);
});
