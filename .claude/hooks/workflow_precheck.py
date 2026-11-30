"""Check a workflow command before Claude runs it. Plain Python, no AI, no tokens.

precheck(command, args) returns a one-line reason to refuse, or None.
"""
import re
import subprocess
import sys
from pathlib import Path

from workflow_state import project_root

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import validate_plan as vp  # noqa: E402

DEFAULT_BRANCHES = ("main", "master")


def current_branch():
    result = subprocess.run(["git", "branch", "--show-current"], capture_output=True, text=True,
                            cwd=project_root())
    return result.stdout.strip()


def branch_pattern():
    """The `branch-pattern:` line of the /plan skill."""
    skill = project_root() / ".claude" / "skills" / "plan" / "SKILL.md"
    match = re.search(r"^branch-pattern:\s*(\S+)\s*$", skill.read_text(encoding="utf-8"), re.M)
    return match.group(1)


def ticket_text(branch):
    """The branch's ticket, or None if it is missing or not valid JSON."""
    path = vp.tickets_dir() / f"{branch}.json"
    text = path.read_text(encoding="utf-8") if path.is_file() else ""
    return text if vp.parse(text) is not None else None


def markdown_plan(branch):
    """True when the branch's plan is still Markdown (not yet converted to JSON)."""
    md = vp.tickets_dir() / f"{branch}.md"
    return md in vp.markdown_plans() and not md.with_suffix(".json").exists()


def precheck(command, args):
    branch = current_branch()
    if command == "plan":
        pattern = branch_pattern()
        if branch in DEFAULT_BRANCHES or not re.fullmatch(pattern, branch):
            return (f"/plan: branch '{branch}' doesn't match {pattern}. "
                    "Switch to a branch like feature/<ticket-id> (format: branch-pattern in plan/SKILL.md).")
    if command in ("plan", "build") and markdown_plan(branch):
        return f"/{command}: the plan is Markdown. Run python3 .claude/scripts/convert_plans.py first."
    if command == "plan":
        return None
    text = ticket_text(branch)
    statuses = vp.item_statuses(text) if text is not None else []
    if command == "build":
        if text is None:
            return f"/build: no plan for '{branch}'. Run /plan first."
        if vp.TODO not in statuses and vp.DOING not in statuses:
            return "/build: no item is todo. Set the items you approve from not started to todo."
    if command == "verify":
        words = args.split()
        plan_mode = len(words) == 1 and "://" not in words[0] and text is not None
        if plan_mode and vp.DONE not in statuses:
            return "/verify: no item is done. Run /build first."
    return None
