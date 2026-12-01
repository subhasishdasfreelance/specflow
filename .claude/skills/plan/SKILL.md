---
name: plan
description: Create or revise the plan for the current branch (tickets/<branch>.json).
disable-model-invocation: true
argument-hint: "[change or answers]"
branch-pattern: ^(feature|bug)/[A-Za-z0-9-]+$
---

Args: `$ARGUMENTS`. Branch: the current git branch (a hook already checked it against `branch-pattern` above; edit that line to change the format). Write only `tickets/<branch>.json` (`feature/login` → `tickets/feature/login.json`). Never code, never the PRD.

1. Use the analysis from this conversation and the args. Read `docs/PRD.md` (if any) and the ticket (if any). If another branch already covers this (`git grep -i <term> <branch> -- tickets`), stop and report it. If it conflicts with the PRD, say "Run `/prd <change>` first" and stop.
2. **No ticket:** write it from [plan-template.json](plan-template.json).
   **Ticket exists:** revise it. Keep the items you don't touch as they are, status included. New or changed items become `not started`. New items go at the top of the items list, in the order written; existing items keep their order. Work the answers into the goal and items, and remove answered questions. Add a title when the plan has none. A solved blocker sets that item back to `not started`.
   Set only `not started` or `blocked`; never `todo`, `doing`, `done`, `verified` or `verified human skipped`.
3. Anything unclear about the requirement or the technical approach? Add it to `questions` on the item it belongs to, and set that item to `blocked`. Never guess. Notes about the whole plan go on the closest item. Risks go in `warnings`, things left out on purpose in `out_of_scope`. Only `/plan` writes plan text.
4. Keep it brief and skimmable:
   - Plain, everyday words. Short sentences, no jargon, no filler.
   - The title is one very short sentence, at most 60 characters, that says what the change does, never just the branch name; the goal is one sentence and becomes the caption.
   - Items: no overlap, together they deliver the whole goal, nothing beyond it. Each is a testable outcome and lists its `files`.
   - Follow the template: each item has a `status`, a `text` in plain words (no backticks or other markup), its `files`, and `changes`, a list of short sentences without numbers. `questions`, `warnings` and `out_of_scope` are optional lists of plain sentences; leave them out when empty. Write the JSON with a 2-space indent, emoji as is, and a final newline.
   - Each change is short but technical: the file, the function or field, and what changes, in words a junior developer understands. The developer must always know which code will change.
   - Easy reading beats everything else.
5. Validate. Reply in 2-3 lines, then: "Review it, set the items you approve to todo, then run `/build`."
