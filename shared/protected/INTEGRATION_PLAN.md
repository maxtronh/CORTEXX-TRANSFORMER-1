# CORTEX NASA 20X — P0-3 GitHub Main & 24-PR Integration Plan

- **Prepared:** 2026-12-26
- **Scope:** Read-only reconciliation of GitHub `maxtronh/CORTEXX-TRANSFORMER-1`, local `E:\CORTEXX-TRANSFORMERS`, `<local-workspace>/CortexLive20` (`review/protected-sources`), and `fix/p0-packaging-auth-parity` (without mutating GitHub `main`, closing/merging PRs, touching `E:\CORTEXX-TRANSFORMERS`, or deploying).

---

## 1. Branch & Deployment Baseline Comparison

| Target | Branch / Alias | Commit SHA / ID | Status & Key Divergence |
| --- | --- | --- | --- |
| GitHub `maxtronh/CORTEXX-TRANSFORMER-1` | `main` | `66e3a25c14e1a03a18eaab4dee092cee31089ac8` (2026-12-24) | Merged PRs `#1–#5`, `#12–#16`, `#23`. **Lacks** `main.py`, `vercel.json`, `.vercelignore`, `requirements.txt`, `shared/shell04/*`, `shared/protected/*`, `.github/workflows/cortex-protected-ci.yml`. |
| `E:\CORTEXX-TRANSFORMERS` | `feature/project-03-flood-phase3-completion` | `2f896e6ad9f2710855878067b213ad28963cb03d` | Legacy P03 flood branch; pre-dates unified Shell04–Shell20 integration. Keep untouched. |
| `<local-workspace>/CortexLive20` | `review/protected-sources` | `fedaaacfb62c8c808092d1a979db15c3d8bd7e38` | Unified 20-module Shell04–Shell20 baseline + Supabase RLS metadata + live/archive adapters + 11 untracked audit/evidence files. Origin points to local `<local-workspace>/CortexShell20`. |
| `<local-workspace>/CortexP0Sprint` | `fix/p0-packaging-auth-parity` | Branched from `fedaaac` | Adds P0-1 (`bundle_manifest.py`, `bundle-manifest.json`, fail-closed `shell_bridge.py`, `#firms` retry fix, `.vercelignore`/`vercel.json` hardening), P0-2 (`request_origin` wildcard removal, `supabase_url`/`owner_email`/`CORTEX_ALLOWED_HOSTS` fail-closed guards, stripped-`HOME` `safe_home()` fix), updated tests/CI, and this P0-3 plan. |
| Vercel `cortex-nasa-20x` | Production (`cortex-nasa-20x-five.vercel.app`) | `dpl_A5JhwJPedwDXdd2WAHnfSuoM4zg2` | Manual CAS upload (`meta: {}`, no Git commit linkage), **0 Vercel env vars**, truncated `ui.js` (`15,146 B`, `5627dae3...`), and omitted `projects/*` / `supabase/functions/*` runtime assets. **Do NOT promote until P0-1/P0-2 PR lands and env vars are configured.** |

---

## 2. Disposition of All 24 Open PRs (`maxtronh/CORTEXX-TRANSFORMER-1`)

**Why blind-merging 24 PRs is unsafe:** Merged PRs `#16` (`0b1f1a3`) and `#23` (`a1f6248`) represent early module snapshots prior to Shell04–Shell20 unification and fail-closed sanitization. All 18 open Dec 21 module PRs (`#17–#22`, `#24–#35`) already have their target files present and evolved inside `review/protected-sources` / `fix/p0-packaging-auth-parity` (`0` absent module files). Merging old PR heads directly would trigger conflicts or revert Shell20 contract fixes, error-handling improvements, and honest unknown/synthetic labels.

| PR Range | Branch(es) & Head SHAs | Files / Content Summary | Overlap with `fix/p0-packaging-auth-parity` | Recommended Disposition |
| --- | --- | --- | --- | --- |
| **#17** | `feature/p02-agriculture-supabase` (`45e584a`, 8 files, 2026-12-21) | `projects/02-agriculture/*` + Supabase edge fn | 1 exact SHA match, 7 files evolved in Shell04–Shell20 (unified offline shell + `sources_live.py` NASA POWER/GIBS). | **Do not merge as-is.** Keep Shell20 evolved version; verify any diff notes, then close superseded PR after P0 PR merges to `main`. |
| **#18–#22, #24–#35** (17 PRs) | `feature/p03-flood-code-only` (`e6ce368`), `p04` (`87c267a`), `p05` (`247bc6d`), `p06` (`76df739`), `p07` (`db9f019`), `p09` (`6a0fe4e`), `p10` (`0e2879a`), `p11` (`880f355`), `p12` (`ac12597`), `p13` (`90a83ff`), `p14` (`fd6e562`), `p15` (`418f2c6`), `p16` (`1bb4145`), `p17` (`07c0400`), `p18` (`4e564f0`), `p19` (`79b030e`), `p20` (`49d1b25`) — 5–7 files each | Per-module offline UI viewers (`index.html`/`heat-map.html`, `*.mjs`) & Supabase edge helpers (`supabase/functions/p*/*.mjs`) | All corresponding module & edge function files already exist in `fix/p0-packaging-auth-parity` (`0` missing in worktree) with Shell04–Shell20 contract & labeling refinements. Note `07-neo` (`#22`), biological (`10, 12, 14, 19`), and hazard-excluded (`09, 11, 18`) scope boundaries must remain respected. | **Do not blind-merge.** Extract diff audit against Shell20; integrate unified Shell20 versions via curated platform PR; close superseded PRs #18–#22, #24–#35 cleanly once in `main`. |
| **#11** | `feat/project-06-air-quality-live-dashboard` (`09027e9`, 12 files, 2026-12-17) | Standalone P06 Render deployment (`render.yaml`, P06 CI workflow, `live_nasa_smoke.py`) | Superseded by PR `#21` (`projects/06-air-quality/demo/*`) + unified Vercel host + `shared/protected/sources_live.py` live NASA POWER/OpenAQ adapters. | **Close as superseded** (`render.yaml` conflicts with unified Vercel serverless architecture). |
| **#10** | `ci/restore-repository-validation` (`36097b4`, 5 files, 2026-12-14) | `.github/workflows/ci.yml`, `docs/CI_IMPLEMENTATION_REPORT.md`, `projects/07-neo/pyproject.toml`, `features.py`, `scripts/validate_repository_metadata.py` | Independent of `shared/protected/*`; touches `projects/07-neo` and repo root CI/scripts (absent in protected sparse checkout). | **Defer / selective review in P1.** Inspect `.github/workflows/ci.yml` and `validate_repository_metadata.py` on full checkout; merge only non-conflicting checks alongside `cortex-protected-ci.yml`. |
| **#6** | `data/open-dataset-catalog-20x` (`90f41cd`, 44 files, 2026-12-14) | `data_registry/`, `docs/`, `projects/01..20` metadata, `scripts/generate_open_dataset_sources.py` | Pre-dates Dec 24/25 provenance/RLS rules (`8` observed / `12` unknown separation) and Shell20 archive specs. | **Hold — rewrite before merge.** Reconcile against verified `shared/protected/sources_catalog.py` & `archive.json` so stale/unverified "live/verified" claims are stripped. |
| **#7, #8, #9** | `data/dataset-verification-20x` (`a83f738`, 67 files), `docs/full-repository-audit-20x` (`c582260`, 2 files), `docs/phase-2-readiness-review` (`937f40f`, 2 files) — 2026-12-14 | Legacy Dec 14 verification reports, repository audit docs, Phase 2 readiness review | Superseded by Dec 25/26 P0 audit, RLS evidence, and unified architecture docs. Merging as-is would re-introduce contradictory readiness claims. | **Archive or close stale docs** (preserve historical tags if desired; do not merge stale readiness docs into `main`). |

---

## 3. Recommended Reconciled Integration Sequence (`main` Cleanup Without Regressions)

1. **Phase A (Current P0 PR — After Owner Review & Approval):**
   - Cherry-pick/rebase clean commits from `fix/p0-packaging-auth-parity` onto a clean branch from `66e3a25` (GitHub `main`), carrying forward all Shell04–Shell20 unified files (`projects/*`, `supabase/functions/*`, `shared/shell04/*`, `shared/protected/*`, `main.py`, `vercel.json`, `.vercelignore`, `requirements.txt`, `.github/workflows/cortex-protected-ci.yml`).
   - Run full GitHub Actions `cortex-protected-ci.yml` on PR (`bundle_manifest.py --verify`, `sources_test.py`, `auth_test.py`, root ASGI fail-closed check, plus full Node 154 test suite when `HEAT_BUNDLE` fixture is available).
   - Once merged to `main`, close superseded module PRs `#11`, `#17–#22`, `#24–#35`, and stale Dec 14 doc PRs `#7–#9`.
2. **Phase B (Hosted Vercel + Supabase Owner Activation — Owner Action Required):**
   - Configure Vercel project `cortex-nasa-20x` environment variables (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `CORTEX_SESSION_SECRET` ≥ 32 chars, `CORTEX_OWNER_EMAIL`, optional `CORTEX_ALLOWED_HOSTS` / FIRMS key).
   - Add exact production/preview `https://<host>/auth/callback` URL(s) in Supabase Auth URL Configuration (`qznjugectoyvvyuumvpi`) — no wildcards.
   - Connect Vercel to GitHub `main` (eliminate manual CAS uploads) and verify `/api/healthz` shows `ok: true`, `bundle_verified: true`, `auth_ready: true`, exact `ui_js_sha256`, and live Google OAuth login -> `/workspace` -> `/api/status` HTTP 200 -> `/platform/projects/01..20`.
3. **Phase C (P1 & P2 Hardening After Hosted Parity Is Green):**
   - Reconcile PR `#6` & `#10` metadata/CI scripts with Shell20 provenance policy (`observed` vs `unknown`).
   - Address P1 gaps: durable replay store (`_REVOKED_JTIS` / `_USED_FLOWS` / rate limits across serverless instances), shared Upstash/KV or DB-backed cache, remaining `UNKNOWN` modules (preserving `07-neo`, biological, and hazard exclusions), real-data scientific holdout/uncertainty validation badges, and accessibility/CWV checks.
