I've uploaded `cleed-setup.zip` to the root of this repo. The repo has a placeholder `CLAUDE.md` and my `.claude/settings.json`. The zip contains the full `CLAUDE.md`, which replaces the placeholder. Don't touch `.claude/settings.json`.

This is a setup-only task. Don't write any app code, don't install anything, and don't plan the build.

1. Unzip `cleed-setup.zip` into the repo root so its contents land at these paths (strip the top-level `cleed-setup/` folder):
   - `CLAUDE.md` (overwrite the existing one), `README.md`, `.gitignore`
   - `docs/blueprint.md`, `docs/build-spec.md`, `docs/progress.md`, `docs/ai-agent-prompts.md`, `docs/setup-prompt.md`
   - `design/brand/logo-wordmark.png`, `design/brand/logo-mark.png`
   - `design/stitch/design.md`, `design/stitch/NOTES.md`, `design/stitch/INDEX.md`, `design/stitch/screens/*.html` (143 files)
   If a README.md or .gitignore already exists, merge sensibly and say what you did. Never touch anything in `.claude/`.
2. Delete `cleed-setup.zip`.
3. Make sure an AGPL-3.0 `LICENSE` file exists at the root; if not, add the standard AGPL-3.0 text.
4. Verify: the 143 HTML screens are present, both logos are present, and `docs/build-spec.md` contains the Sitemap, Data model and Legal sections.
5. Commit with `chore: add CLAUDE.md, docs, brand and Stitch designs` and open a pull request.

In the PR description, list the final file tree (2 levels), the screen count, and anything you merged or couldn't do.
