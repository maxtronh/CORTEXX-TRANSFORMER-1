import pytest

from verification.mutation_chaos import (
    ChaosFaultInjector,
    MutationHarness,
    MutationStatus,
)


def test_mutations_change_code_tokens_without_touching_strings_or_comments():
    source = (
        'def check(value):\n'
        '    note = "value == True"\n'
        '    return value == 1  # keep == as documentation\n'
    )

    mutations = MutationHarness().generate_mutations(source)

    assert [(item.original, item.replacement) for item in mutations] == [("==", "!=")]
    assert mutations[0].apply(source) == source.replace("value == 1", "value != 1")


def test_mutation_runner_requires_a_passing_baseline_and_counts_killed_mutants():
    source = "def same(left, right):\n    return left == right\n"

    report = MutationHarness().run(source, lambda candidate: "==" in candidate)

    assert report.baseline_passed is True
    assert report.killed_count == 1
    assert report.survived_count == 0
    assert report.error_count == 0
    assert report.mutation_score == 1.0
    assert report.results[0].status is MutationStatus.KILLED


def test_mutant_test_errors_are_reported_separately():
    calls = 0

    def test_runner(_candidate):
        nonlocal calls
        calls += 1
        if calls == 1:
            return True
        raise RuntimeError("test failed")

    report = MutationHarness().run("value == other\n", test_runner)

    assert report.error_count == 1
    assert report.killed_count == 0
    assert report.results[0].error_type == "RuntimeError"


def test_mutation_source_and_count_limits_are_enforced():
    with pytest.raises(ValueError, match="max_source_bytes"):
        MutationHarness(max_source_bytes=2).generate_mutations("a == b")

    with pytest.raises(ValueError, match="max_mutations"):
        MutationHarness(max_mutations=1).generate_mutations("a == b and c != d")


def test_chaos_faults_are_named_in_memory_and_one_shot():
    injector = ChaosFaultInjector({"dependency.timeout"})

    assert injector.trigger("unconfigured.failure") is False
    assert injector.trigger("dependency.timeout") is True
    assert injector.trigger("dependency.timeout") is False
    assert injector.report() == {
        "configured": ("dependency.timeout",),
        "triggered": ("dependency.timeout",),
        "pending": (),
    }


def test_chaos_rejects_duplicate_or_invalid_fault_points():
    with pytest.raises(ValueError, match="unique"):
        ChaosFaultInjector(["dependency.failure", "dependency.failure"])
    with pytest.raises(ValueError, match="non-empty"):
        ChaosFaultInjector([""])
