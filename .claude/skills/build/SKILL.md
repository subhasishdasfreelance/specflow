---
name: build
description: Implement the approved todo list of the current branch's plan.
disable-model-invocation: true
---

Ticket: `tickets/<current-branch>.json`. A hook already checked it has a `todo` or `doing` item. Say "on `<current>`". Never create or switch branches, and never overwrite uncommitted changes you didn't make.

**Work:** build only the `todo` items (and `doing` ones left from an earlier run), using the `changes` of each. Skip every other item (`not started`, `blocked`, and the rest).
- Do only what the items need, following CLAUDE.md › Code. Add tests.
- Items that touch separate files run in parallel: one subagent each, started in a single message. Only you edit the ticket.
- Set an item to `doing` when you start it and to `done` as soon as it's finished, including each parallel one as its subagent reports back. Change nothing else in the ticket.
- Run the project's tests once at the end.

**Stuck** (unclear requirement, technical blocker, scope change): leave the plan as is (only `/plan` writes plan text), explain the problem in chat, stop, and say "Run `/plan`."

**Done:** no `todo` or `doing` item left and tests pass → validate. Reply in a few lines: files changed, tests, and the items you skipped (with their status). Then "Next: `/verify <base>`", where `<base>` is the branch this one was cut from (the other local branch whose `git merge-base` with HEAD is newest; default branch if unsure). No commits.
