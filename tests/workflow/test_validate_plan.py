import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from helpers import OLD_PLAN, REPO, item, plan_text

sys.path.insert(0, str(REPO / ".claude" / "scripts"))
import validate_plan as vp  # noqa: E402

SCRIPT = REPO / ".claude" / "scripts" / "validate_plan.py"


def changed(text, **fields):
    """plan_text with top-level fields replaced (None removes the field)."""
    plan = json.loads(text)
    for key, value in fields.items():
        if value is None:
            plan.pop(key, None)
        else:
            plan[key] = value
    return json.dumps(plan)


def run(*args, cwd=None):
    return subprocess.run([sys.executable, SCRIPT, *args], capture_output=True, text=True,
                          encoding="utf-8", cwd=cwd)


class ValidatePlanTest(unittest.TestCase):
    def test_valid_plan(self):
        self.assertEqual(vp.validate(plan_text()), [])

    def test_every_item_status_accepted(self):
        for status in vp.ITEM_STATUSES:
            self.assertEqual(vp.validate(plan_text(status)), [], status)

    def test_unknown_item_status(self):
        for status in ["Planned", "📝", "", None]:
            text = plan_text(extra=[item(status, "Users log out")])
            self.assertIn(f"unknown item status '{status}': 'Users log out'", vp.validate(text), status)

    def test_invalid_json(self):
        for text in ["", "not json", "[1, 2]", OLD_PLAN]:
            self.assertEqual(vp.validate(text), ["not a valid JSON object"], text)

    def test_missing_fields(self):
        errors = vp.validate(changed(plan_text(), goal=None, items=None))
        self.assertIn("missing 'goal'", errors)
        self.assertIn("'items' must be a list of objects", errors)
        self.assertIn("no items", vp.validate(changed(plan_text(), items=[])))

    def test_title(self):
        self.assertEqual(vp.validate(changed(plan_text(), title="Login page")), [])
        self.assertEqual(vp.validate(plan_text()), [])  # the title is optional
        for title in ["", "  ", 42, "Use `login`", "x" * 61]:
            errors = vp.validate(changed(plan_text(), title=title))
            self.assertTrue(any(e.startswith("'title' must be") for e in errors), title)

    def test_unknown_fields(self):
        self.assertIn("unknown field 'status'", vp.validate(changed(plan_text(), status="Planned")))
        old_item = {"type": "todo", **item("todo", "Users log out")}
        self.assertIn("unknown item field 'type': 'Users log out'", vp.validate(plan_text(extra=[old_item])))

    def test_each_item_needs_files_and_changes(self):
        for field in ["files", "changes"]:
            for value in [[], [""]]:
                text = plan_text(extra=[item("todo", "Users log out", **{field: value})])
                self.assertIn(f"item has no {field}: 'Users log out'", vp.validate(text), (field, value))

    def test_notes(self):
        notes = {"warnings": ["Slow on old phones."], "out_of_scope": ["SSO."]}
        self.assertEqual(vp.validate(plan_text(extra=[item("todo", "Users log out", **notes)])), [])
        bad = plan_text(extra=[item("todo", "Users log out", warnings="Slow.")])
        self.assertIn("'warnings' must be a list of sentences: 'Users log out'", vp.validate(bad))

    def test_item_with_questions_must_be_blocked(self):
        question = {"questions": ["SSO too?"]}
        self.assertEqual(vp.validate(plan_text(extra=[item("blocked", "Users log out", **question)])), [])
        for status in ["not started", "todo"]:
            text = plan_text(extra=[item(status, "Users log out", **question)])
            self.assertIn("item with questions must be blocked: 'Users log out'", vp.validate(text))

    def test_backticks_rejected(self):
        text = plan_text(extra=[item("todo", "Add `logout`")])
        self.assertTrue(any("backticks" in e for e in vp.validate(text)))

    def test_spacing_does_not_matter(self):
        self.assertEqual(vp.validate(json.dumps(json.loads(plan_text()))), [])

    def test_template_is_valid(self):
        template = (REPO / ".claude/skills/plan/plan-template.json").read_text(encoding="utf-8")
        self.assertEqual(vp.validate(template), [])

    def test_duplicate_items(self):
        text = plan_text(extra=[item("todo", "Session lasts 1 day")])
        self.assertIn("duplicate items (items must not overlap)", vp.validate(text))

    def test_item_statuses(self):
        self.assertEqual(vp.item_statuses(plan_text("todo", extra=[item("blocked", "X")])), ["todo", "todo", "blocked"])
        self.assertEqual(vp.item_statuses("not json"), [])

    def test_ticket_files_and_markdown_plans(self):
        with tempfile.TemporaryDirectory() as d:
            Path(d, "new.json").write_text(plan_text(), encoding="utf-8")
            Path(d, "old.md").write_text(OLD_PLAN, encoding="utf-8")
            Path(d, "notes.md").write_text("# Notes\nNo status here.\n", encoding="utf-8")
            with mock.patch.object(vp, "tickets_dir", return_value=Path(d)):
                self.assertEqual([p.name for p in vp.ticket_files()], ["new.json"])
                self.assertEqual([p.name for p in vp.markdown_plans()], ["old.md"])

    def test_cli_exit_codes(self):
        with tempfile.TemporaryDirectory() as d:
            good, bad = Path(d, "good.json"), Path(d, "bad.json")
            good.write_text(plan_text(), encoding="utf-8")
            bad.write_text(plan_text(status="Approved"), encoding="utf-8")
            ok, fail, missing = run(good), run(bad), run(Path(d, "nope.json"))
        self.assertEqual(ok.returncode, 0, ok.stdout)
        self.assertEqual(fail.returncode, 1)
        self.assertIn("unknown item status 'Approved'", fail.stdout)
        self.assertEqual(missing.returncode, 1)

    def test_markdown_plan_fails_the_run(self):
        with tempfile.TemporaryDirectory() as d:
            project = Path(d)
            copy_script(project)
            tickets = project / "tickets" / "feature"
            tickets.mkdir(parents=True)
            (tickets / "new.json").write_text(plan_text("verified"), encoding="utf-8")
            (tickets / "notes.md").write_text("# Notes\n", encoding="utf-8")
            script = project / ".claude" / "scripts" / "validate_plan.py"
            ok = subprocess.run([sys.executable, script], capture_output=True, text=True, encoding="utf-8")
            (tickets / "old.md").write_text(OLD_PLAN, encoding="utf-8")
            fail = subprocess.run([sys.executable, script, "--finished"], capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(ok.returncode, 0, ok.stdout)
        self.assertEqual(fail.returncode, 1)
        self.assertIn("Markdown plan: run python3 .claude/scripts/convert_plans.py", fail.stdout)

    def test_finished_flag(self):
        def check(*plans):
            with tempfile.TemporaryDirectory() as d:
                paths = []
                for i, text in enumerate(plans):
                    paths.append(Path(d, f"{i}.json"))
                    paths[-1].write_text(text, encoding="utf-8")
                return run("--finished", *paths)

        ok = check(plan_text("verified"), plan_text("verified human skipped"), plan_text("verified", extra=[item("verified human skipped", "SSO")]))
        self.assertEqual(ok.returncode, 0, ok.stdout)
        for status in ["not started", "todo", "doing", "done", "verified not human verified", "blocked"]:
            fail = check(plan_text("verified"), plan_text("verified", extra=[item(status, "SSO")]))
            self.assertEqual(fail.returncode, 1, status)
            self.assertIn(f"item not finished: 'SSO' is {status}", fail.stdout)


def copy_script(project):
    """Copy validate_plan.py into project/.claude/scripts, so tickets_dir() points at project/tickets."""
    scripts = project / ".claude" / "scripts"
    scripts.mkdir(parents=True)
    (scripts / "validate_plan.py").write_bytes(SCRIPT.read_bytes())


if __name__ == "__main__":
    unittest.main()
