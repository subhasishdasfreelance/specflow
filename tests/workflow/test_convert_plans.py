import io
import json
import shutil
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

from helpers import OLD_PLAN, REPO, item

sys.path.insert(0, str(REPO / ".claude" / "scripts"))
import convert_plans  # noqa: E402
import validate_plan as vp  # noqa: E402

PLAN = """feature/x
Status: Verified

Goal:
Users log in
to see their data.

Todo:
✅ Users log in with email and password (src/login.py, src/a.py)

  1. Add an email/password check in src/login.py.
  2. Show an error (in red) on a wrong password.


⚠️ Sessions are not shared (yet)

  1. Mention it in the README.


❓ SSO too?

  1. Or email only.
"""

OUT_OF_SCOPE_FIRST = """feature/y
Status: Building

Goal:
Users log out.

Todo:
❌ No remote logout

  1. Only this browser.


🔲 Users log out from the menu (src/menu.py)

  1. Add a logout link in src/menu.py.
"""

SKIPPED_PLAN = """feature/z
Status: Verified (Skipped)

Goal:
Users get dark mode.

Todo:
✅ Dark theme exists (src/theme.css)

  1. Add dark colors in src/theme.css.


🔲 Users switch the theme (src/menu.py)

  1. Add a switch in src/menu.py.
"""


class ConvertPlansTest(unittest.TestCase):
    def setUp(self):
        self.tickets = Path(tempfile.mkdtemp()) / "tickets"
        self.addCleanup(shutil.rmtree, self.tickets.parent)
        (self.tickets / "feature").mkdir(parents=True)
        patcher = mock.patch.object(vp, "tickets_dir", return_value=self.tickets)
        patcher.start()
        self.addCleanup(patcher.stop)

    def put(self, name, text):
        (self.tickets / name).write_text(text, encoding="utf-8")

    def convert(self):
        out = io.StringIO()
        with redirect_stdout(out):
            convert_plans.main()
        return out.getvalue()

    def converted(self, name):
        """The JSON plan that replaced tickets/<name>.md, after checking it is valid."""
        self.assertFalse((self.tickets / f"{name}.md").exists())
        text = (self.tickets / f"{name}.json").read_text(encoding="utf-8")
        self.assertEqual(vp.validate(text), [])
        return json.loads(text)

    def test_plan_converted_with_notes_on_item_above(self):
        self.put("feature/x.md", PLAN)
        self.assertEqual(self.convert(), "tickets/feature/x.md -> tickets/feature/x.json\n")
        self.assertEqual(self.converted("feature/x"), {
            "goal": "Users log in to see their data.",
            "items": [
                item("blocked", "Users log in with email and password", ["src/login.py", "src/a.py"],
                     ["Add an email/password check in src/login.py.",
                      "Show an error (in red) on a wrong password."],
                     questions=["SSO too? Or email only."],
                     warnings=["Sessions are not shared (yet) Mention it in the README."]),
            ]})

    def test_done_item_in_verified_plan_is_verified(self):
        self.put("feature/x.md", PLAN.replace("\n\n\n❓ SSO too?\n\n  1. Or email only.\n", "\n"))
        self.convert()
        self.assertEqual(self.converted("feature/x")["items"][0]["status"], "verified")

    def test_note_before_any_item_attaches_to_item_below(self):
        self.put("feature/y.md", OUT_OF_SCOPE_FIRST)
        self.convert()
        self.assertEqual(self.converted("feature/y")["items"], [
            item("not started", "Users log out from the menu", ["src/menu.py"],
                 ["Add a logout link in src/menu.py."], out_of_scope=["No remote logout Only this browser."])])

    def test_old_todo_mark(self):
        self.put("feature/login.md", OLD_PLAN)
        self.convert()
        plan = self.converted("feature/login")
        self.assertEqual(plan["items"], [item("not started", "Users log in with email and password",
                                              ["src/login.py"], ["Add an email/password check in src/login.py."])])

    def test_skipped_plan_items_all_skipped(self):
        self.put("feature/z.md", SKIPPED_PLAN)
        self.convert()
        plan = self.converted("feature/z")
        self.assertEqual([i["status"] for i in plan["items"]], ["verified human skipped", "verified human skipped"])

    def test_ticket_without_status_left_alone(self):
        text = "# feature/old\n\n- Status: Verified\n\n- [x] **Done** (a.py)\n"
        self.put("feature/old.md", text)
        self.assertEqual(self.convert(), "")
        self.assertEqual((self.tickets / "feature/old.md").read_text(encoding="utf-8"), text)
        self.assertFalse((self.tickets / "feature/old.json").exists())


if __name__ == "__main__":
    unittest.main()
