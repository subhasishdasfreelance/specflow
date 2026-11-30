#!/usr/bin/env python3
"""Turn Markdown plans (tickets/**/*.md with a "Status:" line) into JSON plans.

Usage: python3 .claude/scripts/convert_plans.py
Each plan becomes tickets/<same name>.json and its .md file is deleted.
A .md ticket without a "Status:" line is left alone.

Work lines (🔲 📝 ✅ ⛔) become items; ❓ ⚠️ ❌ lines become questions, warnings and
out_of_scope notes on the work item above them (or below, if there is none above).
"""
import json
import re
import sys

import validate_plan as vp

WORK_MARKS = ["🔲", "📝", "✅", "⛔"]
NOTE_MARKS = {"❓": "questions", "⚠️": "warnings", "⚠": "warnings", "❌": "out_of_scope"}
CHANGE_RE = re.compile(r"^\s+\d+\.\s+(.*)$")
FILES_RE = re.compile(r"^(.*?)\s*\(([^()]*)\)$")


def entry_for(line):
    """The entry a line starts ({mark, text, changes}), or None if it does not start with a mark."""
    for mark in [*WORK_MARKS, *NOTE_MARKS]:
        if line.startswith(mark):
            return {"mark": mark, "text": line[len(mark):].strip(), "changes": []}
    return None


def work_status(mark, plan_status):
    if plan_status == "Verified (Skipped)":
        return vp.SKIPPED
    if mark == "⛔":
        return vp.BLOCKED
    if mark == "✅":
        if plan_status == "Verified":
            return vp.VERIFIED
        if plan_status == "Verified (not human-verified)":
            return vp.CLAUDE_VERIFIED
        return vp.DONE
    return vp.NOT_STARTED


def work_item(entry, plan_status):
    text, files = entry["text"], []
    match = FILES_RE.match(text)
    if match:
        text, files = match.group(1), match.group(2).split(", ")
    return {"status": work_status(entry["mark"], plan_status), "text": text,
            "files": files, "changes": entry["changes"]}


def add_note(item, field, note):
    item.setdefault(field, []).append(note)
    if field == "questions" and item["status"] != vp.SKIPPED:
        item["status"] = vp.BLOCKED


def in_field_order(item):
    return {key: item[key] for key in vp.ITEM_FIELDS if key in item}


def to_items(entries, plan_status):
    """Work entries as items, with each note entry attached to the work item above (or below)."""
    items, waiting = [], []
    for entry in entries:
        if entry["mark"] in NOTE_MARKS:
            note = (NOTE_MARKS[entry["mark"]], " ".join([entry["text"], *entry["changes"]]))
            if items:
                add_note(items[-1], *note)
            else:
                waiting.append(note)
            continue
        item = work_item(entry, plan_status)
        for note in waiting:
            add_note(item, *note)
        waiting = []
        items.append(item)
    return [in_field_order(item) for item in items]


def convert(text):
    """The Markdown plan as a JSON plan dict."""
    status, goal, entries = "", [], []
    section = None
    for line in text.splitlines():
        if line.startswith("Status:"):
            status = line[len("Status:"):].strip()
        elif line.startswith("Goal:"):
            section = "goal"
        elif line.startswith("Todo:"):
            section = "todo"
        elif section == "goal" and line.strip():
            goal.append(line.strip())
        elif section == "todo":
            entry = entry_for(line)
            change = CHANGE_RE.match(line)
            if entry:
                entries.append(entry)
            elif change and entries:
                entries[-1]["changes"].append(change.group(1).strip())
    return {"goal": " ".join(goal), "items": to_items(entries, status)}


def main():
    root = vp.tickets_dir().parent
    for md in vp.markdown_plans():
        target = md.with_suffix(".json")
        plan = convert(md.read_text(encoding="utf-8"))
        target.write_text(json.dumps(plan, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        md.unlink()
        print(f"{md.relative_to(root).as_posix()} -> {target.relative_to(root).as_posix()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
