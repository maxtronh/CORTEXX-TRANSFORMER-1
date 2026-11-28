# Cline instructions — integrate and publish diagrams/workflows

The archive contains: one master platform architecture, one master programme workflow, an index, and 20 project-specific architecture/workflow documents.

1. Inspect the current local repository and `git status`; do not overwrite uncommitted work.
2. Merge the archive contents into the repository root, preserving existing files. The only new project-level target path is `projects/<project-slug>/docs/DIAGRAMS_AND_WORKFLOWS.md`.
3. If a target file already exists, compare and merge content rather than blindly replacing it.
4. Validate every Mermaid block with available Mermaid tooling or the GitHub Markdown renderer. Fix syntax errors.
5. Check all relative links from `PROJECT_DIAGRAMS_INDEX.md`.
6. Run `git diff --check` and inspect the staged diff. This package contains documentation only; do not add raw datasets or credentials.
7. Create branch `docs/project-diagrams-workflows` from the correct current development base. Do not reset or force-push any branch.
8. Commit with message `docs: add project-specific architecture and workflow diagrams`.
9. Push the feature branch to `https://github.com/maxtronh/CORTEXX-TRANSFORMER-1` only after confirming Git authentication and permission.
10. Open a pull request to the agreed integration branch; do not merge without owner approval.
11. Report exact branch, commit SHA, PR URL, files created and validation results. If push is blocked, preserve local commit and report the exact error. Never claim remote publication unless verified.
