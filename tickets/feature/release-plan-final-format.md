feature/release-plan-final-format
Status: Planned (unverified)

Goal:
Whoever makes a release can read in the README exactly how the release script works and which version each command gives, so they never have to read the script.

Todo:
⛔ The release script, package.json and publish.yml are not on this branch yet; they exist only on feature/npx-script, which is not merged

  1. Merge feature/npx-script (or main, once it holds that work) into this branch before /build, so README.md has its Releasing section and scripts/release.js exists.


📝 The README Releasing section explains when the release script runs, what each command does and which version it gives (README.md)

  1. README.md Releasing section: replace the current one-paragraph text with the parts below.
  2. Before you start: be on main with nothing uncommitted, untracked files included; the message is required and goes in quotes.
  3. Commands: bun run release:patch, release:minor, release:major, release:alpha or release:beta, each followed by "message"; with npm: npm run release:patch -- "message".
  4. What happens: the script bumps the version in package.json, commits with your message, creates the annotated tag v<version> with the same message, and pushes both to origin main.
  5. Then publish.yml puts it on npm: versions with -alpha. go under the npm tag alpha, -beta. under beta, all others under latest, so npx specflow keeps getting the latest stable version.
  6. A short table of example steps, from scripts/release.js nextVersion: 1.1.4 with beta gives 1.2.0-beta.0; 1.2.0-beta.0 with beta gives 1.2.0-beta.1; 1.2.0-beta.1 with minor gives 1.2.0; 1.2.0 with patch gives 1.2.1; 1.2.0-alpha.2 with beta gives 1.2.0-beta.0; alpha on a beta version is refused.
  7. Keep the line: try a prerelease with npx specflow@alpha or npx specflow@beta.
  8. One line: versions are semver, so a beta is written 1.2.3-beta.1, not 1.2.3.beta.1.


❓ A version like 1.2.3-beta.1 can't be made with the release script, since its alpha and beta versions always end in .0 (1.2.0-beta.n)

  1. Option A: the README only documents the manual way: set the version in package.json, commit, git tag -a v1.2.3-beta.1 -m "message", git push --follow-tags origin main.
  2. Option B: add a script command for an exact version, for example release:version 1.2.3-beta.1 "message" (scripts/release.js, package.json, tests/workflow/test_release.py), and document it.


❓ Should the README also describe the one-time manual first release (0.1.0) and the npm trusted publisher setup?

  1. Today those steps are only in tickets/feature/npx-script.md.


⚠️ If the tag and the package.json version differ, publish.yml stops and nothing goes to npm

  1. This matters only for a release made by hand.
