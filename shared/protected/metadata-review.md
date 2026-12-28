# Source status approval notes

Proposal only. Do not execute until owner approval. The only SQL to review is review-only.sql. No auth changes, existing relation edits, writes to observations, scheduled ingestion or seed data. The prior draft must not also be run.

Before approval verify the intended project, snapshot grants and policies, confirm the target table is absent, and confirm exactly one verified nonanonymous Google identity for the owner. A collision or missing identity rolls back the transaction. The policy pins the resolved UUID at migration time. Re-created accounts need new review. RLS limits authenticated reads, privileged database administrators remain outside that boundary. No application writer is granted. Owner IDs are excluded from the column grant.

After separate approval verify the deployed policy with owner and nonowner JWTs, no unauthenticated reads, denied writes and an explicit source projection via PostgREST. A readable empty table confirms access only. No row means unknown. Fixture data never counts as observed. Observation date and retrieval date are independent. Null fresh_until means unknown freshness. Compare a supplied deadline against UTC at read time. No automatic production backfill.

If a problem arises before commit roll back. After commit freeze use and revoke the new column grant after approval. Preserve and export any rows before any separate cleanup decision. Do not drop or overwrite existing data.

Local validation used isolated PGlite 0.3.14 from the public npm registry with SHA512 integrity checked, extracted under .git/pgtest/package. Run node shared/protected/metadata-test.cjs in CortexLive20. Auth objects and claims are test doubles. This verifies SQL policies in PostgreSQL, not hosted Supabase privileges or PostgREST.

The active server reads templates and guard.js on demand. Until a future normal restart, protected module URLs navigate to the corresponding /workspace?project=01-wildfire or /workspace?project=02-agriculture view. The new Python handler serves the same content on canonical paths after restart. The 8044 preview stays synthetic. No FIRMS request is automatic. Open the source page in a new tab to keep the prior result visible.
