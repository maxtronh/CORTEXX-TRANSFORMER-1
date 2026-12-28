# Integration review

Base 66e3a25c14e1a03a18eaab4dee092cee31089ac8. Selected additions from 9e8a158d1da91a297c745ae838ad6d10ac383149 plus Water demo index, viewer and Edge entry. Preserve main-only files and main NEO implementation. See INTEGRATION_PLAN.md for PR dispositions. No PR merged. Hold #6 metadata, #7–9 documentation, #10 CI and #11 catalog for separate review. Use integrated versions for #17–22 and #24–35. No equivalence claim for every PR hunk.

Local offline evidence with isolated test environment and existing dependencies
- python -B shared/protected/bundle_manifest.py --verify (97 files)
- python -B shared/protected/sources_test.py (8 checkpoints, including water cloud missing versus zero and 2020/2021 WorldCover years)
- python -B shared/protected/auth_test.py (6 checkpoints, simulated owner and provider)
- node shared/protected/metadata-test.cjs (5 isolated PGlite checkpoints)
- python -B shared/shell04/check.py (26 Edge checkpoints, all 20 synthetic routes)
- python -B shared/protected/verify_offline.py (8 Edge checkpoints, protected workspace, mobile, terrain, 20 projects and revocation). Use a clean process with test-only settings. Providers mocked or archived. Original verify.py requires running services.
- HEAT_BUNDLE=shared/shell04/heat.json node --test $(git ls-files 'projects/*/*.test.mjs' 'projects/01-wildfire/tests/*.mjs' 'projects/01-wildfire/tests/*.cjs') (154 tests)

Use repo root and shared/protected plus projects/01-wildfire/src on PYTHONPATH. Browser tests start ephemeral localhost servers. Authenticated entry /workspace under main:app with owner configuration.

Read-only hosted status counts 12 observed and 8 unknown, RLS enabled. Local tests deliberately retain 8 observed and 12 unknown to exercise older metadata. Archive coverage P02–06,08,09,13,15–17,20. P01 FIRMS opt-in untested. P07,10–12,14,18,19 remain unknown in the protected UI test. No live provider freshness, actual owner callback or deployed access verification. No production promotion until preview configuration, callback, owner-specific database access, provider provenance and deployment tests pass.
