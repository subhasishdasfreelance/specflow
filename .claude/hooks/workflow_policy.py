"""File-write policy: who may write which path in which mode.

Returns a deny reason (str) or None when allowed.
"""
import os
import re
import sys
import tempfile
from pathlib import Path

from workflow_precheck import current_branch, ticket_text
from workflow_state import project_root

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import validate_plan as vp  # noqa: E402

# Item status moves /build and /verify may make. /plan is handled in plan_item_error.
# Only the user sets todo, verified and verified human skipped, so no rule ever sets them.
MOVES = {
    "build": {(vp.TODO, vp.DOING), (vp.DOING, vp.DONE), (vp.TODO, vp.DONE)},
    "verify": {(vp.DONE, vp.CLAUDE_VERIFIED)},
}
READ_ONLY_MSG = ("{mode} mode: application files are read-only. "
                 "Use /vibe for ad-hoc changes, or /plan then /build.")


def resolve(path, cwd):
    p = os.path.expanduser(str(path))
    if not os.path.isabs(p):
        p = os.path.join(cwd or str(project_root()), p)
    return os.path.realpath(p)


def _scratch_roots():
    return [os.path.realpath(tempfile.gettempdir()),
            os.path.realpath(os.path.expanduser("~/.claude/projects"))]


def _inside(path, root):
    return path == root or path.startswith(root + os.sep)


def classify(abspath):
    """root | outside | scratch | protected | prd | plan | source (plan = a ticket)"""
    root = str(project_root())
    if not _inside(abspath, root):
        return "scratch" if any(_inside(abspath, s) for s in _scratch_roots()) else "outside"
    rel = os.path.relpath(abspath, root).replace(os.sep, "/")
    if rel == ".":
        return "root"
    if rel.split("/")[0] in (".claude", ".git") or rel == "CLAUDE.md":
        return "protected"
    if rel == "docs/PRD.md":
        return "prd"
    if rel.startswith("tickets/"):
        return "plan"
    return "source"


def contains_protected(abspath):
    """True if deleting/moving abspath would take protected files with it."""
    root = project_root()
    targets = [root / ".claude", root / ".git", root / "CLAUDE.md", root / "docs" / "PRD.md",
               root / "tickets"]
    return any(_inside(str(t), abspath) for t in targets)


def has_conflict_markers(path):
    try:
        text = Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return False
    return bool(re.search(r"^<{7}( |$)", text, re.M))


def active_build():
    """True when the current branch's plan has an item that is doing (only reachable from todo)."""
    text = ticket_text(current_branch())
    return text is not None and vp.DOING in vp.item_statuses(text)


def source_write(mode):
    if mode == "vibe":
        return None
    if mode == "build":
        return None if active_build() else (
            "/build: no item is doing. Set the item you work on from todo to doing first.")
    return READ_ONLY_MSG.format(mode=mode)


def file_decision(mode, args, tool, ti, cwd):
    raw = ti.get("file_path") or ti.get("notebook_path")
    if not raw:
        return "Workflow hook: no file path given."
    path = resolve(raw, cwd)
    kind = classify(path)
    if kind == "scratch":
        return None
    if kind in ("outside", "root"):
        return "Writes outside the project are not allowed."
    if kind == "protected":
        return "Workflow config, hooks and state (.claude/, .git/, CLAUDE.md) are protected. Edit them manually."
    if mode == "resolve":
        return None if has_conflict_markers(path) else (
            "/resolve-conflict may only edit files that still contain conflict markers.")
    if kind == "prd":
        return None if mode == "prd" else "docs/PRD.md changes only through /prd."
    if kind == "plan":
        return plan_decision(mode, args, tool, ti, path)
    return source_write(mode)


def simulate(tool, ti, old):
    """New file text after the edit, or None if it cannot be predicted."""
    if tool == "Write":
        return ti.get("content", "")
    edits = ti.get("edits") if tool == "MultiEdit" else [ti] if tool == "Edit" else None
    if edits is None:
        return None
    text = old
    for e in edits:
        a, b = e.get("old_string", ""), e.get("new_string", "")
        if a:
            text = text.replace(a, b) if e.get("replace_all") else text.replace(a, b, 1)
    return text


def without_status(item):
    return {key: value for key, value in item.items() if key != "status"}


def normalize(text):
    """The plan without its item statuses, the only part /build and /verify may change."""
    plan = vp.parse(text) or {}
    return {**plan, "items": [without_status(i) for i in vp.items(plan)]}


def plan_item_error(old, new):
    """/plan: a new or changed item is not started or blocked; an unchanged one keeps its status."""
    before = {i["text"]: i for i in vp.items(vp.parse(old) or {})}
    for item in vp.items(vp.parse(new)):
        status, prev = item["status"], before.get(item["text"])
        allowed = {vp.NOT_STARTED, vp.BLOCKED}
        if prev is not None and without_status(prev) == without_status(item):
            allowed.add(prev["status"])
        if status not in allowed:
            return f"/plan: '{item['text']}' can't be {status}; new or changed items are not started or blocked."
    return None


def plan_decision(mode, args, tool, ti, path):
    if mode not in ("plan", *MOVES):
        return "Tickets change only through /plan (item statuses via /build, /verify)."
    expected = os.path.realpath(project_root() / "tickets" / f"{current_branch()}.json")
    if path != expected:
        return "Plans live only in tickets/<branch>.json."
    try:
        old = Path(path).read_text(encoding="utf-8")
    except FileNotFoundError:
        old = ""
    new = simulate(tool, ti, old)
    if new is None:
        return "Plans must be changed with Write or Edit."
    errors = vp.validate(new)
    if errors:
        return f"Plan check failed: {errors[0]}"
    if mode == "plan":
        return plan_item_error(old, new)
    if not old:
        return "Only /plan can create a plan."
    if normalize(old) != normalize(new):
        return f"/{mode} may only change item statuses."
    for before, after in zip(vp.items(vp.parse(old) or {}), vp.items(vp.parse(new))):
        a, b = before["status"], after["status"]
        if a != b and (a, b) not in MOVES[mode]:
            return f"/{mode}: item status {a} -> {b} is not allowed."
    return None
