import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CLI_SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CLI_SRC_DIR, "../../..");
const TEMPLATES_DIR = path.join(REPO_ROOT, "templates");
const CORE_SRC_DIR = path.join(REPO_ROOT, "packages", "core", "src");

export const PRESETS = [
  { id: "bot-telegram", description: "Telegram feedback inbox (webhook + admin allowlist, D1)" },
  { id: "cms-github", description: "GitHub-authenticated content store (OAuth + admin allowlist, D1)" },
  { id: "proxy-api", description: "API-key-gated upstream proxy (no D1)" },
];

function copyDir(src, dest, { skip = [] } = {}) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (skip.includes(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath, { skip });
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * Copies a template and vendors @serverless-bot/core's source directly into
 * it, rather than depending on an npm package — core isn't published, and
 * vendoring at scaffold time keeps the output genuinely standalone outside
 * this monorepo without waiting on that.
 */
export function scaffold(presetId, projectName, targetDir) {
  const templateDir = path.join(TEMPLATES_DIR, presetId);
  if (!fs.existsSync(templateDir)) {
    throw new Error(`Unknown preset "${presetId}"`);
  }
  if (fs.existsSync(targetDir)) {
    throw new Error(`"${targetDir}" already exists`);
  }

  copyDir(templateDir, targetDir, { skip: ["node_modules", ".wrangler", ".dev.vars"] });
  copyDir(CORE_SRC_DIR, path.join(targetDir, "src", "core"));

  const indexPath = path.join(targetDir, "src", "index.ts");
  const indexSrc = fs.readFileSync(indexPath, "utf8").replaceAll('"@serverless-bot/core"', '"./core/index.js"');
  fs.writeFileSync(indexPath, indexSrc);

  // Templates' tsconfig.json extends "../../tsconfig.base.json", which only
  // resolves inside this monorepo. Outside it, tsc silently falls back to
  // ES5-with-no-lib defaults on a missing extends target instead of erroring
  // loudly, which cascades into hundreds of unrelated-looking errors. Copy
  // the base config alongside and point extends at the local copy instead.
  fs.copyFileSync(path.join(REPO_ROOT, "tsconfig.base.json"), path.join(targetDir, "tsconfig.base.json"));
  const tsconfigPath = path.join(targetDir, "tsconfig.json");
  const tsconfig = fs
    .readFileSync(tsconfigPath, "utf8")
    .replace('"../../tsconfig.base.json"', '"./tsconfig.base.json"');
  fs.writeFileSync(tsconfigPath, tsconfig);

  const pkgPath = path.join(targetDir, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  pkg.name = projectName;
  delete pkg.dependencies["@serverless-bot/core"];
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

  const wranglerPath = path.join(targetDir, "wrangler.toml");
  const wrangler = fs.readFileSync(wranglerPath, "utf8").replace(/^name = ".*"$/m, `name = "${projectName}"`);
  fs.writeFileSync(wranglerPath, wrangler);

  fs.writeFileSync(path.join(targetDir, ".gitignore"), "node_modules/\ndist/\n.wrangler/\n.dev.vars\n*.log\n");

  const hasD1 = fs.existsSync(path.join(targetDir, "migrations"));
  return { hasD1 };
}

export function readDevVarsKeys(targetDir) {
  const examplePath = path.join(targetDir, ".dev.vars.example");
  const content = fs.readFileSync(examplePath, "utf8");
  return content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
    .map((line) => line.split("=")[0].trim())
    .filter(Boolean);
}

export function writeDevVars(targetDir, values) {
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`);
  fs.writeFileSync(path.join(targetDir, ".dev.vars"), lines.join("\n") + "\n");
}
