import json
import socket

import pytest

from urban_heat_intelligence import offline_map_export as exporter
from urban_heat_intelligence.api import run_urban_heat_pipeline
from urban_heat_intelligence.schemas import UrbanHeatAnalysisRequest


def test_deterministic_exclusive_offline(tmp_path, monkeypatch):
    def forbidden(*args, **kwargs):
        pytest.fail("network attempted")
    monkeypatch.setattr(socket.socket, "connect", forbidden)
    a, b = tmp_path / "first.json", tmp_path / "second.json"
    for path in (a, b):
        exporter.export(path, bundle=True)
    assert a.read_bytes() == b.read_bytes()
    with pytest.raises(FileExistsError):
        exporter.export(a)
    assert a.read_bytes() == b.read_bytes()
    assert set(json.loads(a.read_bytes())) == {"all", *exporter.DATES}


def test_aggregate_matches_legacy():
    original = run_urban_heat_pipeline(UrbanHeatAnalysisRequest())
    expected = {c.cell_id: (c.mean_lst_c, c.mean_uhi_delta_c, c.valid_scenes, c.is_persistent_hotspot)
                for c in original.cell_summaries}
    actual = {c["id"]: (c["mean_lst_c"], c["mean_uhi_delta_c"], c["valid_scenes"], c["hotspot"])
              for c in exporter.packet()["cells"]}
    assert actual == expected


@pytest.mark.parametrize("date,count", zip(exporter.DATES, (63, 62, 63)))
def test_date(date, count):
    data = exporter.packet(date)
    assert data["date"] == date and len(data["cells"]) == count
    assert all(c["valid_scenes"] == 1 and type(c["hotspot"]) is bool for c in data["cells"])
    assert min(c["mean_uhi_delta_c"] for c in data["cells"]) < 0


def test_invalid_date_no_partial_file(tmp_path):
    path = tmp_path / "bad.json"
    with pytest.raises(ValueError):
        exporter.export(path, "2024-05-05")
    assert not path.exists()
