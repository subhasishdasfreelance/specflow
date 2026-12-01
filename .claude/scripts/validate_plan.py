#!/usr/bin/env python3
"""Validate tickets in tickets/ (one plan per branch). Read-only.

Usage: python3 .claude/scripts/validate_plan.py [--finished] [ticket.json ...]
No ticket names = validate every tickets/**/*.json, and fail for any Markdown plan left in tickets/.
--finished: also fail unless every item is verified or verified human skipped (the GitHub check uses this).

A plan is a JSON object with an optional short "title", a "goal" and "items". Each item has a "status", a "text", its "files"
and "changes", and optional "questions", "warnings" and "out_of_scope" notes.
"""
import json
import sys
from pathlib import Path

NOT_STARTED, TODO, DOING, DONE = "not started", "todo", "doing", "done"
CLAUDE_VERIFIED, VERIFIED = "verified not human verified", "verified"
SKIPPED, BLOCKED = "verified human skipped", "blocked"
ITEM_STATUSES = [NOT_STARTED, TODO, DOING, DONE, CLAUDE_VERIFIED, VERIFIED, SKIPPED, BLOCKED]
FINISHED = {VERIFIED, SKIPPED}  # the only statuses the GitHub check lets pass
NOTES = ["questions", "warnings", "out_of_scope"]
PLAN_FIELDS = ["title", "goal", "items"]
MAX_TITLE = 60
ITEM_FIELDS = ["status", "text", "files", "changes", *NOTES]


def parse(text):
    """The plan as a dict, or None if the text is not a JSON object."""
    try:
        plan = json.loads(text)
    except ValueError:
        return None
    return plan if isinstance(plan, dict) else None


def items(plan):
    """The plan's items that are objects (anything else is reported by validate)."""
    found = plan.get("items")
    return [i for i in found if isinstance(i, dict)] if isinstance(found, list) else []


def item_statuses(text):
    """The status of each item, or [] if the text is not a plan."""
    plan = parse(text)
    return [i.get("status") for i in items(plan)] if plan else []


def is_text_list(value):
    return isinstance(value, list) and all(isinstance(v, str) and v.strip() for v in value)


def item_errors(item):
    text = item.get("text")
    if not isinstance(text, str) or not text.strip():
        return ["item has no text"]
    errors = [f"unknown item field '{key}': '{text}'" for key in item if key not in ITEM_FIELDS]
    if item.get("status") not in ITEM_STATUSES:
        errors.append(f"unknown item status '{item.get('status')}': '{text}'")
    for field in ["files", "changes"]:
        if not is_text_list(item.get(field)) or not item[field]:
            errors.append(f"item has no {field}: '{text}'")
    for field in NOTES:
        if field in item and not is_text_list(item[field]):
            errors.append(f"'{field}' must be a list of sentences: '{text}'")
    if item.get("questions") and item.get("status") != BLOCKED:
        errors.append(f"item with questions must be blocked: '{text}'")
    if "`" in text:
        errors.append(f"item uses backticks (plain words only): '{text}'")
    return errors


def validate(text):
    """Return a list of error strings (empty = valid)."""
    plan = parse(text)
    if plan is None:
        return ["not a valid JSON object"]
    errors = [f"unknown field '{key}'" for key in plan if key not in PLAN_FIELDS]
    goal = plan.get("goal")
    if not isinstance(goal, str) or not goal.strip():
        errors.append("missing 'goal'")
    if "title" in plan:
        title = plan["title"]
        if not isinstance(title, str) or not title.strip() or len(title) > MAX_TITLE or "`" in title:
            errors.append(f"'title' must be one very short sentence (at most {MAX_TITLE} characters, no backticks)")
    if not isinstance(plan.get("items"), list) or len(items(plan)) != len(plan["items"]):
        errors.append("'items' must be a list of objects")
    found = items(plan)
    if not found:
        errors.append("no items")
    for item in found:
        errors.extend(item_errors(item))
    texts = [str(i.get("text", "")).lower() for i in found]
    if len(set(texts)) < len(texts):
        errors.append("duplicate items (items must not overlap)")
    return errors


def unfinished(text):
    """An error for each item that is not verified or verified human skipped."""
    plan = parse(text) or {}
    return [f"item not finished: '{i.get('text')}' is {i.get('status')}"
            for i in items(plan) if i.get("status") not in FINISHED]


def tickets_dir():
    return Path(__file__).resolve().parents[2] / "tickets"


def ticket_files():
    return sorted(p for p in tickets_dir().rglob("*.json") if not p.name.startswith("_"))


def markdown_plans():
    """Markdown tickets that are plans (a line starting with "Status:"), not yet converted to JSON."""
    return sorted(p for p in tickets_dir().rglob("*.md")
                  if any(line.startswith("Status:") for line in p.read_text(encoding="utf-8").splitlines()))


def main(argv):
    finished = "--finished" in argv
    names = [Path(a) for a in argv if a != "--finished"]
    files = names or ticket_files()
    old = [] if names else markdown_plans()
    if not files and not old:
        print("No tickets found in tickets/ (nothing to validate).")
        return 0
    for path in old:
        print(f"FAIL {path}")
        print("  - Markdown plan: run python3 .claude/scripts/convert_plans.py")
    failed = bool(old)
    for path in files:
        if not path.is_file():
            print(f"FAIL {path}: file not found")
            failed = True
            continue
        text = path.read_text(encoding="utf-8")
        errors = validate(text) + (unfinished(text) if finished else [])
        print(f"{'FAIL' if errors else 'OK  '} {path}")
        for e in errors:
            print(f"  - {e}")
        failed = failed or bool(errors)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
