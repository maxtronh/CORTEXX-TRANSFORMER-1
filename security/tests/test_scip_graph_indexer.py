from pathlib import Path

from code_intelligence.scip_graph import PythonSourceIndexer


def test_indexer_collects_symbols_and_resolves_unambiguous_calls_without_execution(tmp_path):
    marker = tmp_path / "must_not_be_created"
    (tmp_path / "sample.py").write_text(
        "from helper import calculate\n"
        f"open({str(marker)!r}, 'w').write_text('executed')\n"
        "def main():\n"
        "    return calculate()\n",
        encoding="utf-8",
    )
    (tmp_path / "helper.py").write_text(
        "def calculate():\n"
        "    return 42\n",
        encoding="utf-8",
    )

    index = PythonSourceIndexer().index(tmp_path)

    assert index.files_scanned == 2
    assert index.files_indexed == 2
    assert not marker.exists()
    assert {symbol.name for symbol in index.symbols} >= {"sample", "helper", "main", "calculate"}
    call = next(
        reference
        for reference in index.references
        if reference.kind == "call" and reference.name == "calculate"
    )
    assert call.name == "calculate"
    assert call.target_symbol_id == "python:helper.py::calculate"
    import_ref = next(reference for reference in index.references if reference.kind == "import")
    assert import_ref.target_symbol_id == "python:helper.py::"


def test_indexer_reports_parse_errors_and_enforces_file_size_limit(tmp_path):
    (tmp_path / "bad.py").write_text("def unfinished(:\n", encoding="utf-8")
    (tmp_path / "large.py").write_text("x = 1\n" * 10, encoding="utf-8")

    index = PythonSourceIndexer(max_file_bytes=20).index(tmp_path)

    assert index.files_indexed == 0
    assert {(item.path, item.code) for item in index.diagnostics} == {
        ("bad.py", "syntax_error"),
        ("large.py", "file_size_limit"),
    }


def test_indexer_limits_file_count_and_serializes_relative_paths(tmp_path):
    (tmp_path / "a.py").write_text("def alpha():\n    return 1\n", encoding="utf-8")
    (tmp_path / "b.py").write_text("def beta():\n    return 2\n", encoding="utf-8")

    index = PythonSourceIndexer(max_files=1).index(tmp_path)
    document = index.to_dict()

    assert index.files_scanned == 1
    assert any(item.code == "file_limit_reached" for item in index.diagnostics)
    assert all(not Path(item["path"]).is_absolute() for item in document["symbols"])
    assert document["format"] == "cortexx-python-ast-graph-v1"
