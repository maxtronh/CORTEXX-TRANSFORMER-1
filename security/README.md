# CORTEXX Security Components

Python 3.12+ defensive components for policy checks, development execution,
per-run secret access, observation-only audit events, SLSA provenance, local
mutation/fault testing, and static Python symbol indexing.

## Setup and checks

```powershell
cd .\security
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e ".[dev]"
python -m pytest
python -m ruff check .
```

Run the integrated offline demonstration with `python integration.py` (or the
backwards-compatible `python demo_pipeline.py`). It emits JSON results for the
gate, development runtime, secret broker, audit collector, provenance check,
local mutation candidates, one simulated in-memory fault point, and a temporary
Python AST symbol graph. The supply-chain implementation lives in the importable
`supply_chain/` package.

`verification/mutation_chaos.py` produces token-aware source mutants for a
caller-supplied test callback and one-shot named fault signals. It does not run
mutated source or perform system-level chaos actions. The
`code_intelligence/scip_graph/` package indexes bounded local Python ASTs without
executing them. Its JSON output is a CORTEXX symbol graph, not a SCIP protobuf
index; call resolution is heuristic.

Run the Cline Gate Runner handoff scenarios with `python cline_gate_runner.py`.
This entry point reuses the repository's fail-closed GateRunner and an explicit
local-only policy stub; it evaluates demo requests but does not execute commands
or contact OPA. Use the normal `GateRunner` with its OPA client for policy-backed
decisions.

This is a Python project; it does not define `npm run build` or `npm test`.

## Security boundaries

- Gate decisions fail closed if policy evaluation is unavailable. Use the
  explicit local policy implementation only for tests or demos.
- `FakeMicroVMAdapter` launches a local host process. It is not a VM, container,
  or security boundary, and does not enforce CPU or memory limits.
- `FirecrackerAdapter` refuses to start until a production backend supplies
  configured Firecracker+jailer lifecycle and guest-agent transport. Merely
  detecting KVM is not proof of isolation.
- The audit collector is observation-only. It does not claim to implement a
  privileged kernel eBPF probe or enforce policy.
- Mutation tests rely on the caller's test callback; run that callback only in
  an appropriate test environment. Fault injection is in-memory and one-shot.
- The code indexer skips configured dependency/cache directories, limits file
  count and size, and never executes indexed Python files.
- Provenance digests use the runtime's original stdout bytes; decoded text is
  for display only.
- Provenance signing requires cosign and a configured key. Missing signing
  tools/keys are errors; hashes are not presented as signatures. No SLSA level
  is claimed by this project.
- Python cannot reliably erase immutable secret copies from process memory.

No live external service calls are part of the test suite or demo.
