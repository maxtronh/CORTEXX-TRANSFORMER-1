"""Named entry point for the offline, local-only security component demonstration."""

from __future__ import annotations

import json

from demo_pipeline import run_demo

__all__ = ["run_integration_demo"]


def run_integration_demo() -> dict[str, object]:
    """Run the same bounded offline pipeline exposed by demo_pipeline."""
    return run_demo()


def main() -> None:
    print(json.dumps(run_integration_demo(), indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
