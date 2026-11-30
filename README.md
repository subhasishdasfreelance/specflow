# specflow: plan first, code second

Claude **reads and advises** by default. It writes only when you type a command, and only for that one message. Works for any stack.

## Setup (once per project)
1. Install Claude Code, Python 3 (`python3 --version` must work), git, and Node 18+ or Bun.
2. In your project, run `npx specflow` or `bunx specflow`. It lists every change and asks first. Pin a version with `npx specflow@0.1.0`.
3. Open (or restart) Claude Code and type `/hooks` to check the workflow hooks are listed.

| specflow adds | How |
|---|---|
| `.claude/hooks/`, `.claude/scripts/`, `.claude/skills/`, `.claude/settings.json` | Copied in. Same-name files are overwritten, including your own `.claude/settings.json`. |
| `.github/workflows/specflow-plans.yml` | A GitHub check that fails on every push while any plan item is not `verified` or `skipped`. Your other workflow files are never touched. |
| `README-specflow.md` | This guide. Your `README.md` is never touched. |
| `CLAUDE.md`, `.gitignore` | A block is added at the end between `specflow:start` / `specflow:end` markers. The `CLAUDE.md` block is this repo's `CLAUDE.md`. Your text stays. Re-running replaces the block. |

## Day-to-day
```
talk  →  /plan  →  set items to todo  →  /build  →  /verify  →  you test, set items to verified  →  open the PR
```

| You | Claude |
|---|---|
| `How should we add reminders?` | Reads the code, asks questions, suggests an approach. Writes nothing. |
| `/plan` | Writes `tickets/<branch>.json` for the current branch: a goal, and items with their files and changes, all `not started`. An item with an unclear point gets a question and is `blocked`. Run it again to revise the plan. |
| *(you)* set items to `todo` | That's your approval, item by item. |
| `/build` | Writes the code and tests for the `todo` items: `doing` while it works, `done` when finished. It skips the other items and lists them. |
| `/verify main` | Reviews the branch against `main` and the plan's `done` items, runs tests, lint and build, marks each item that passes `verified (not human-verified)`, and gives a PR link. |
| *(you)* test it, set items to `verified` | That's your sign-off. Commit, push, open the PR. |

**Statuses**
Each item has its own status. The plan has none.
```
not started  →  todo  →  doing  →  done  →  verified (not human-verified)  →  verified
```
plus `skipped` and `blocked`.
- `/plan` writes new or changed items as `not started`. Items it doesn't touch keep their status.
- Only you set `todo` (approval), `verified` (sign-off) and `skipped`. Claude can't.
- `skipped`: set it by hand on an item you won't build; the GitHub check lets it pass.
- `blocked`: the item has a question. It keeps the GitHub check red until `/plan` solves it.
- `/build` won't start without a `todo` or `doing` item. The check is plain Python, so it costs no tokens.

**Questions and blockers**
- Only `/plan` writes plan text. Notes live inside the item they belong to: `questions`, `warnings` and `out_of_scope`.
- A question makes its item `blocked`. `/build` skips `blocked` and `not started` items. Talk it through, then run `/plan` to fold the answers in; the item goes back to `not started`.
- `/build` and `/verify` change only item statuses. When stuck or a check fails, they explain in chat and you run `/plan`.
- A Markdown plan (a `tickets/*.md` file with a `Status:` line) fails the plan check and blocks `/plan` and `/build` until you convert it: `python3 .claude/scripts/convert_plans.py`, or `npx specflow`. Other `.md` files in `tickets/` are ignored.

**Other commands**
- `/verify <PR link or branch> <requirement>`: reviews any PR or branch against a requirement you paste. Touches no plan.
- `/vibe Fix the login typo`: a quick change without a plan.
- `/prd <product idea>`: writes `docs/PRD.md`, the big picture.
- `/history reminders`: finds earlier plans for similar work. Read-only.
- `/resolve-conflict main`: merges `main` in, fixes conflicts, runs tests, commits. You push.

## Good to know
- **Branch names** must look like `feature/<ticket-id>` or `bug/<ticket-id>`; `/plan` refuses `main` and anything else. To change the format, edit `branch-pattern:` at the top of `.claude/skills/plan/SKILL.md`.
- **One branch, one plan.** `feature/x` → `tickets/feature/x.json`.
- **Plain words never write.** "Please implement it" gets advice, not code.
- Check plans: `python3 .claude/scripts/validate_plan.py`. Add `--finished` to also fail unless every item is `verified` or `skipped`, as the GitHub check does.
- Run the workflow's tests: `python3 -m unittest discover -s tests/workflow -t tests/workflow`. They also need Node, for `npm pack`.

## Changing the workflow itself
Claude can't edit `.claude/`, `CLAUDE.md` or `.git/`. To let it, put `{ "disableAllHooks": true }` in `.claude/settings.local.json`. Delete that file and restart Claude Code when done.

## Uninstall
Close Claude Code, then run `npx specflow --uninstall` (or `bunx specflow --uninstall`) in your project. It lists what it removes and asks first. It removes only what specflow added; a file or folder that still holds your own content is kept.
- If `.claude/settings.json` was yours before, restore it: `git checkout -- .claude/settings.json`.
- `docs/PRD.md` is Markdown and `tickets/` holds JSON plans. Keep or delete them.
- Reopen Claude Code and check `/hooks` lists no workflow hooks.

## Limits
- The hooks are guardrails, not a sandbox. A program run during `/build` or `/vibe` can still write files.
- `/verify` runs your test, lint and build commands, which may create build output.
- Claude Code must use Bash (Git Bash on Windows) because the hooks block PowerShell. Tests run on Linux, macOS and Windows.

## Releasing
Be on `main` with nothing uncommitted (untracked files count too). The message is required and goes in quotes.
```
bun run release:<patch|minor|major|alpha|beta> "what changed"
npm run release:<patch|minor|major|alpha|beta> -- "what changed"
```
The script bumps the version in `package.json`, commits with your message, creates the annotated tag `v<version>` with the same message, and pushes both to `origin main`. Then `publish.yml` puts it on npm: `-alpha.` versions under the npm tag `alpha`, `-beta.` under `beta`, all others under `latest`, so `npx specflow` keeps getting the latest stable version.

**How versions move**
- `alpha` or `beta` on a stable version starts at the next minor, with `.0`: `0.1.0` → `0.2.0-alpha.0`, `1.1.4` → `1.2.0-beta.0`.
- The same kind again only raises the last number: `0.2.0-beta.0` → `0.2.0-beta.1`.
- `beta` on an alpha keeps the version and starts at `beta.0`. `alpha` on a beta is refused.
- `minor` or `patch` on a prerelease drops the `-alpha.n` / `-beta.n` part.

| Command | Version |
|---|---|
| *(start)* | `0.1.0` |
| `release:alpha` | `0.2.0-alpha.0` |
| `release:alpha` | `0.2.0-alpha.1` |
| `release:beta` | `0.2.0-beta.0` |
| `release:beta` | `0.2.0-beta.1` |
| `release:minor` | `0.2.0` |
| `release:patch` | `0.2.1` |

- The script can't make a prerelease of the next major (`1.0.0-beta.0`) or of a patch (`1.2.3-beta.1`), and can't jump to a chosen version.
- Versions are semver, so a beta is written `1.2.0-beta.1`, not `1.2.0.beta.1`.
- Try a prerelease with `npx specflow@alpha` or `npx specflow@beta`.

This repo also holds `bin/specflow.js` (the installer), `package.json`, `.github/workflows/test.yml` and `publish.yml`, and `tests/workflow/`. These aren't installed. Its `CLAUDE.md` is the block added to your `CLAUDE.md`.
