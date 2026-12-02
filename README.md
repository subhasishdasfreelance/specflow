![specflow logo](https://raw.githubusercontent.com/subhasishdasfreelance/specflow/main/planui/logo/specflow-logo-dark.svg)

# specflow: plan first, code second

Claude **reads and advises** by default. It writes only when you type a command, and only for that one message. Works for any stack.

## Setup (once per project)
1. Install Claude Code, Python 3 (`python3 --version` must work), git, and Node 18+ or Bun.
2. In your project, run `npx @subhasishdasfreelance/specflow init` or `bunx @subhasishdasfreelance/specflow init`. It lists every change and asks first. Pin a version with `npx @subhasishdasfreelance/specflow@0.1.0 init`.
3. Open (or restart) Claude Code and type `/hooks` to check the workflow hooks are listed.
4. Optional: `npx @subhasishdasfreelance/specflow ui` (or `bunx @subhasishdasfreelance/specflow ui`) shows your plans in the browser. See [Plans UI](#plans-ui).

**Commands** (`npx @subhasishdasfreelance/specflow <command>`, or `bunx`; with no command it shows this list)
- `init`: add specflow to the current repo. It lists every change and asks first.
- `update`: re-install specflow into the current repo from the latest version.
- `version`: show the version of the specflow command you ran.
- `version 1.2.3`: install that version of specflow into the current repo.
- `ui`: start the plans UI and open it in the browser.
- `uninstall`: remove specflow from the current repo. It lists what it removes and asks first.

| specflow adds | How |
|---|---|
| `.claude/hooks/`, `.claude/scripts/`, `.claude/skills/`, `.claude/settings.json` | Copied in. Same-name files are overwritten, including your own `.claude/settings.json`. |
| `.github/workflows/specflow-plans.yml` | A GitHub check that fails on every push while any plan item is not `verified` or `verified human skipped`. Your other workflow files are never touched. |
| `README-specflow.md` | This guide. Your `README.md` is never touched. |
| `CLAUDE.md`, `.gitignore` | A block is added at the end between `specflow:start` / `specflow:end` markers. The `CLAUDE.md` block is this repo's `CLAUDE.md`. Your text stays. Re-running replaces the block. |

## Day-to-day
```
talk  →  /plan  →  set items to todo  →  /build  →  /verify  →  you test, set items to verified  →  open the PR
```

| You | Claude |
|---|---|
| `How should we add reminders?` | Reads the code, asks questions, suggests an approach. Writes nothing. |
| `/plan` | Writes `tickets/<branch>.json` for the current branch: a one-sentence title, a goal, and items with their files and changes, all `not started`. New items go at the top of the plan. An item with an unclear point gets a question and is `blocked`. Run it again to revise the plan. |
| *(you)* set items to `todo` | That's your approval, item by item. |
| `/build` | Writes the code and tests for the `todo` items: `doing` while it works, `done` when finished. It skips the other items and lists them. |
| `/verify main` | Reviews the branch against `main` and the plan's `done` items, runs tests, lint and build, marks each item that passes `verified not human verified`, and gives a PR link. |
| *(you)* test it, set items to `verified` | That's your sign-off. Commit, push, open the PR. |

**Statuses**
Each item has its own status. The plan has none.
```
not started  →  todo  →  doing  →  done  →  verified not human verified  →  verified
```
plus `verified human skipped` and `blocked`.
- `/plan` writes new or changed items as `not started`. Items it doesn't touch keep their status.
- Only you set `todo` (approval), `verified` (sign-off) and `verified human skipped`. Claude can't.
- `verified human skipped`: Claude verified the item and you skip the hand test. Set it from `verified not human verified`; the GitHub check lets it pass.
- An item you won't build: re-run `/plan` to take it out.
- `blocked`: the item has a question. It keeps the GitHub check red until `/plan` solves it.
- `/build` won't start without a `todo` or `doing` item. The check is plain Python, so it costs no tokens.

**Questions and blockers**
- Only `/plan` writes plan text. Notes live inside the item they belong to: `questions`, `warnings` and `out_of_scope`.
- A question makes its item `blocked`. `/build` skips `blocked` and `not started` items. Talk it through, then run `/plan` to fold the answers in; the item goes back to `not started`.
- `/build` and `/verify` change only item statuses. When stuck or a check fails, they explain in chat and you run `/plan`.
- A Markdown plan (a `tickets/*.md` file with a `Status:` line) fails the plan check and blocks `/plan` and `/build` until you convert it: `python3 .claude/scripts/convert_plans.py`, or `npx @subhasishdasfreelance/specflow init`. Other `.md` files in `tickets/` are ignored.

**Other commands**
- `/verify <PR link or branch> <requirement>`: reviews any PR or branch against a requirement you paste. Touches no plan.
- `/vibe Fix the login typo`: a quick change without a plan.
- `/prd <product idea>`: writes `docs/PRD.md`, the big picture.
- `/history reminders`: finds earlier plans for similar work. Read-only.
- `/resolve-conflict main`: merges `main` in, fixes conflicts, runs tests, commits. You push.

## Plans UI
Read your plans and set statuses in the browser instead of editing the JSON.
- In your project, run `npx @subhasishdasfreelance/specflow ui` or `bunx @subhasishdasfreelance/specflow ui`. It opens your browser (and prints the link) on the current branch's plan; the sidebar lists the others, newest changed first, in their folder groups.
- It uses port 4600, or the next free one. Choose another with `PORT=5000 npx @subhasishdasfreelance/specflow ui`.
- The page updates by itself while Claude works. The header shows the plan's title (or its file name) with the goal under it. Open an item with its arrow button to see its changes, files and notes.
- Click an item's status to open its menu of moves, or tick several items (shift-click for a range) and click a button such as **Move 3 → todo** in the bar at the bottom; the number is how many of the ticked items will move. The ticks clear after each move, and `Ctrl+Z` undoes it. If the move empties the filter you're on, the view follows the items to their new status.
- The switch at the top right picks the **system**, **light** or **dark** theme; this browser remembers it. The **?** button (or the `?` key) opens the help, with **Keys**, **Statuses**, **README** and **Author** tabs.

With the **all** filter, cards are grouped by status in this order, which the filters, progress bars and legend follow too. Pills use deep colours with white text, and progress bars and dots use brighter colours, the same in light and dark.

| Color | Status | Who sets it |
|---|---|---|
| Light gray | `not started` | `/plan` |
| Red | `blocked` | `/plan` |
| Blue | `todo` | you |
| Orange | `doing` | `/build` |
| Purple | `done` | `/build` |
| Teal | `verified not human verified` | `/verify <target branch>` |
| Green | `verified` | you |
| Brown | `verified human skipped` | you |

The dropdown offers only your moves: `not started` → `todo`, `done` → `verified`, `verified not human verified` → `verified` or `verified human skipped`, plus undo (`todo` → `not started`, `verified` → `done`, `verified human skipped` → `verified not human verified`). Items that are `doing` or `blocked` can't be changed here; `/plan` solves `blocked` ones. If the plan changed meanwhile, nothing is saved and the page reloads it.

Keys act on the card under the mouse, or the focused card:

| Key | Does |
|---|---|
| `S` / `Shift+S` | Tick or untick the card / tick every card from the last ticked one |
| `A` | Tick all visible cards, again to untick them |
| `Esc` | Clear the ticks, or close a menu or the legend |
| `E` / `Shift+E` | Open or close the card / all cards |
| `D` | Open the card's status menu (arrow keys and `Enter` pick) |
| `M` | Go to the bulk bar of ticked cards; arrow keys pick a button, `Enter` presses it, `Esc` goes back |
| `1`–`5` | Filters: `1` is all, then the chips in the order shown |
| `Q` / `W` | Previous / next plan in the list |
| `G` | The current branch's plan |
| `B` | Next blocked card |
| `Ctrl+Z` | Undo your last move |
| `?` | The help: keys, statuses and this README |

Working on the UI itself: `bun run planui` in this repo, tests with `node --test planui/`. Open `/design` on the running server to see every color and component in light and dark.

## Good to know
- **Branch names** must look like `feature/<ticket-id>` or `bug/<ticket-id>`; `/plan` refuses `main` and anything else. To change the format, edit `branch-pattern:` at the top of `.claude/skills/plan/SKILL.md`.
- **One branch, one plan.** `feature/x` → `tickets/feature/x.json`.
- **Plain words never write.** "Please implement it" gets advice, not code.
- Check plans: `python3 .claude/scripts/validate_plan.py`. Add `--finished` to also fail unless every item is `verified` or `verified human skipped`, as the GitHub check does.
- Run the workflow's tests: `python3 -m unittest discover -s tests/workflow -t tests/workflow`. They also need Node, for `npm pack`.

## Changing the workflow itself
Claude can't edit `.claude/`, `CLAUDE.md` or `.git/`. To let it, put `{ "disableAllHooks": true }` in `.claude/settings.local.json`. Delete that file and restart Claude Code when done.

## Uninstall
Close Claude Code, then run `npx @subhasishdasfreelance/specflow uninstall` (or `bunx @subhasishdasfreelance/specflow uninstall`) in your project. It lists what it removes and asks first. It removes only what specflow added; a file or folder that still holds your own content is kept.
- If `.claude/settings.json` was yours before, restore it: `git checkout -- .claude/settings.json`.
- `docs/PRD.md` is Markdown and `tickets/` holds JSON plans. Keep or delete them.
- Reopen Claude Code and check `/hooks` lists no workflow hooks.

## Limits
- The hooks are guardrails, not a sandbox. A program run during `/build` or `/vibe` can still write files.
- `/verify` runs your test, lint and build commands, which may create build output.
- Claude Code must use Bash (Git Bash on Windows) because the hooks block PowerShell. Tests run on Linux and Windows.

## Releasing
Be on `main` with nothing uncommitted (untracked files count too). The message is required and goes in quotes.
```
bun run release:<patch|minor|major|alpha|beta> "what changed"
npm run release:<patch|minor|major|alpha|beta> -- "what changed"
```
The script bumps the version in `package.json`, commits with your message, creates the annotated tag `v<version>` with the same message, and pushes both to `origin main`. Then `publish.yml` puts it on npm: `-alpha.` versions under the npm tag `alpha`, `-beta.` under `beta`, all others under `latest`, so `npx @subhasishdasfreelance/specflow` keeps getting the latest stable version.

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
- Try a prerelease with `npx @subhasishdasfreelance/specflow@alpha init` or `npx @subhasishdasfreelance/specflow@beta init`.

This repo also holds `bin/specflow.js` (the installer), `package.json`, `.github/workflows/test.yml` and `publish.yml`, and `tests/workflow/`. These aren't installed. Its `CLAUDE.md` is the block added to your `CLAUDE.md`.
