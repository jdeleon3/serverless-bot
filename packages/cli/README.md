# create-serverless-bot

Scaffolds a standalone Cloudflare Workers + D1 project from one of the presets in `../../templates`.

```bash
node src/index.js [preset] [project-name] [--deploy]
```

Both `preset` and `project-name` are prompted for interactively if omitted. `--deploy` runs the full one-command chain: apply D1 migrations remotely (if the preset uses D1), `wrangler secret put` for every value collected during setup, then `wrangler deploy`.

## Design notes

- **No build step.** Plain ESM JS, not TypeScript — the CLI has no Workers-specific typing needs, and adding a compile step here would be pure overhead.
- **Vendors `@serverless-bot/core` into the scaffolded project** (copied to `<project>/src/core/`) instead of depending on it as an npm package. Core isn't published, and vendoring at scaffold time makes the output genuinely standalone outside this monorepo without waiting on a publish — see `docs/DESIGN.md`.
- **Reads required secrets from the template's own `.dev.vars.example`** rather than hardcoding a per-preset list in the CLI — one source of truth. Any key containing `SECRET`, `TOKEN`, or `KEY` is prompted with a masked input.
- `wrangler d1 create` and `--deploy` talk to a real Cloudflare account (`wrangler login`) — there's no way to fake that locally the way `wrangler dev --local` can.
