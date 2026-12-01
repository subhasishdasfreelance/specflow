import json
import subprocess
import unittest

from helpers import OLD_PLAN, HookTest, item, plan_text

PLAN = "tickets/feature/login.json"


class PrecheckTest(HookTest):
    def refused(self, name, args=""):
        """The block reason the expansion hook prints, or None if the command may run."""
        out = self.expand(name, args).stdout.strip()
        return json.loads(out)["reason"] if out else None

    def switch(self, branch):
        subprocess.run(["git", "checkout", "-q", "-b", branch], cwd=self.root, check=True)

    def test_plan_needs_a_proper_branch(self):
        self.assertIsNone(self.refused("plan"))
        for branch in ["main", "login", "feature/a/b"]:
            with self.subTest(branch):
                self.switch(branch)
                self.assertIn("doesn't match", self.refused("plan"))
        self.switch("bug/ABC-12")
        self.assertIsNone(self.refused("plan"))

    def test_branch_pattern_is_read_from_plan_skill(self):
        skill = self.root / ".claude/skills/plan/SKILL.md"
        skill.write_text(skill.read_text().replace("^(feature|bug)/[A-Za-z0-9-]+$", "^[A-Z]+-[0-9]+$"))
        self.assertIsNotNone(self.refused("plan"))
        self.switch("JIRA-123")
        self.assertIsNone(self.refused("plan"))

    def test_build_needs_a_todo_item(self):
        self.assertIn("no plan", self.refused("build"))
        for status in ["not started", "blocked", "done", "verified", "verified human skipped"]:
            self.put(PLAN, plan_text(status))
            self.assertIn("no item is todo", self.refused("build"), status)
        for status in ["todo", "doing"]:
            self.put(PLAN, plan_text("blocked", extra=[item(status, "Users log out")]))
            self.assertIsNone(self.refused("build"), status)

    def test_markdown_plan_must_be_converted(self):
        self.put("tickets/feature/login.md", OLD_PLAN)
        for command in ["plan", "build"]:
            self.assertIn("the plan is Markdown", self.refused(command))
        self.put("tickets/feature/login.md", "# Notes\nNo status here.\n")
        self.assertIsNone(self.refused("plan"))
        self.assertIn("no plan", self.refused("build"))

    def test_verify_plan_needs_a_done_item(self):
        self.put(PLAN, plan_text("doing"))
        self.assertIn("no item is done", self.refused("verify", "main"))
        self.assertIsNone(self.refused("verify", "main Users can log in"))  # pasted requirement
        self.assertIsNone(self.refused("verify", "https://github.com/acme/app/pull/7"))
        self.put(PLAN, plan_text("verified", extra=[item("done", "Users log out")]))
        self.assertIsNone(self.refused("verify", "main"))

    def test_refused_command_grants_no_mode(self):
        self.put(PLAN, plan_text())
        self.slash("build")
        self.assertDenied(self.write("src/login.py"))


if __name__ == "__main__":
    unittest.main()
