# CORTEX protected loopback workspace

Run from <local-workspace>/CortexLive20 with the existing Python environment:

    ..\wildfire16-review\.git\wf312\Scripts\python.exe -B shared/protected/serve.py

Open http://127.0.0.1:8045/ in Edge. The separate public fixture preview on 8044 is unchanged. Use a trusted loopback computer only. Cookies on 127.0.0.1 are not port isolated. Use HTTPS on a dedicated host before any shared use. This branch reads a client publishable key from .git/public-client.txt on this machine only. It is excluded from the patch. No service role or Google secret is required locally. Do not enable access logs on OAuth callbacks.

The existing Supabase project qznjugectoyvvyuumvpi must have Google enabled, Google's OAuth client must allow https://qznjugectoyvvyuumvpi.supabase.co/auth/v1/callback and Supabase must allow http://127.0.0.1:8045/auth/callback. The authorized user completes Google sign-in themselves. Browser session cookies are opaque and HttpOnly. Sessions are memory-only and expire within one hour. Sign out locally clears the application session. It does not revoke the Google account. No automatic refresh or automatic FIRMS invocation.

`review-only.sql` is the owner-reviewed RLS table definition (`cortex_source_status`, owner-only read, no client writes; currently 8 `observed` rows for P02–P06, P09, P15, P17 and 12 `unknown`). `metadata-proposal.sql` is a review-only incremental SQL proposal (unexecuted) for adding P08, P13, P16, and P20 verified archives. `sources.py` validates `archive.json` (12 source-backed archives) and `/api/terrain-grid` (checksum-pinned Western Ghats 65×65 Copernicus WorldDEM-90 elevation), while `viewer3d.js` strictly enforces True Elevation only on the validated Western Ghats tile vs flat WGS84 datum on all geographic locators. NEO (`07-neo`), biological (`10`, `12`, `14`, `19`), and hazardous-modeling (`11`, `18`) routes remain untouched synthetic previews with `unknown` live status.

Note on active server restarts: templates (`workspace.html`), `ui.js`, `viewer3d.js`, and `guard.js` are read from disk on demand, while new Python routes (`/api/archive*`, `/api/terrain-grid`, `health()` row projection) activate on a normal restart of `serve.py`. Because sessions are intentionally memory-only (never written to disk), restarting `serve.py` clears RAM sessions and requires re-clicking `Continue with Google`.

Base edcc649e277577ffbd0db50ef2c6385370e4e0d6 reconstructed from accepted Shell20 BAA30774B40441EBC109EB68C94D0624D54C5BE07195F7AC24AB3ABDC20B4FEE. No remote Git operation or deployment is part of this patch.

With 8045 and the existing 8044 preview running, execute from the root:

    node shared/protected/metadata-test.cjs
    $env:PYTHONPATH='projects/01-wildfire/src;shared/protected'; ..\wildfire16-review\.git\wf312\Scripts\python.exe -B -u shared/protected/sources_test.py
    $env:PYTHONPATH='projects/01-wildfire/src;shared/protected'; ..\wildfire16-review\.git\wf312\Scripts\python.exe -B -u shared/protected/auth_test.py
    $env:PYTHONPATH='projects/01-wildfire/src;../methane26-review/.git/browser;shared/protected'; ..\wildfire16-review\.git\wf312\Scripts\python.exe -B -u shared/protected/verify.py
