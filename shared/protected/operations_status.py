"""Privacy-safe owner operations summary; no remote calls or secret inspection."""
from datetime import datetime, timezone
import re
from threading import Lock

try:
    from . import durable_state
    from .sources_catalog import MODULE_CATALOG, ARCHIVE_SPECS
except ImportError:
    import durable_state
    from sources_catalog import MODULE_CATALOG, ARCHIVE_SPECS

_DB_STATES = frozenset(("verified_read", "not_checked", "unavailable", "session_expired"))
_OBSERVATION_PATTERNS = (
    (r"\d{4}", "%Y"),
    (r"\d{4}-\d{2}", "%Y-%m"),
    (r"\d{4}-\d{2}-\d{2}", "%Y-%m-%d"),
    (r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}", "%Y-%m-%d %H:%M"),
)
_RETRIEVAL_RE = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::\d{2})?)")
_HOLD = "NOAA provider quality advisory for January-July 2024: observations withheld pending verified replacement."
_ARCHIVE = "Validated local archive extract; contextual evidence only. Current provider, freshness and scientific model validation not established."
_UNKNOWN = "No validated local archive extract available; current source and scientific model validation not established."

def _observed(value):
    """Accept only calendar dates at their original precision, never arbitrary text."""
    if not isinstance(value, str):
        return None
    for pattern, fmt in _OBSERVATION_PATTERNS:
        if re.fullmatch(pattern, value):
            try:
                datetime.strptime(value, fmt)
            except ValueError:
                return None
            return value
    return None

def _retrieved(value):
    if not isinstance(value, str) or not _RETRIEVAL_RE.fullmatch(value):
        return None
    try:
        normalized = re.sub(r"([+-]\d{2})$", r"\1:00", value.replace("Z", "+00:00"))
        return datetime.fromisoformat(normalized).astimezone(timezone.utc).isoformat()
    except (ValueError, OverflowError):
        return None

def _summarize(entry, *, slug, pid):
    """Use only small metadata fields from a caller-validated archive."""
    spec = ARCHIVE_SPECS.get(slug)
    if not spec or not isinstance(entry, dict):
        return None
    if entry.get("slug") != slug or type(entry.get("project_id")) is not int or entry["project_id"] != pid:
        return None
    if entry.get("provider") != spec["provider"]:
        return None
    rows = entry.get("rows")
    if not isinstance(rows, list) or not 1 <= len(rows) <= 100:
        return None
    dates = [_observed(row[0]) if isinstance(row, (list, tuple)) and row else None for row in rows]
    retrieved = _retrieved(entry.get("retrieved_at"))
    if any(date is None for date in dates) or retrieved is None:
        return None
    # Preserve date precision from the source. Monthly/annual records are not
    # represented as fabricated daily timestamps.
    latest = max(dates)
    affected = slug == "04-coastal" and any("2024-01" <= date[:7] <= "2024-07" for date in dates)
    return {
        "archive_state": "quality_hold" if affected else "archive",
        "source": spec["provider"],
        "observed_at": latest,
        "retrieved_at": retrieved,
        "record_count": len(rows),
        "notes": _HOLD if affected else _ARCHIVE,
    }

# At most one small non-sensitive outcome per module, current process only.
# No durable uptime or cross-instance accuracy is implied.
_PROVIDER_LOCK=Lock()
_PROVIDER_RESULTS={}
_PROVIDER_MODES={'live':'response_received','archive_fallback':'archive_fallback','quality_hold':'quality_hold'}

_VALID_PROVIDER_SLUGS = frozenset({'01-wildfire', *ARCHIVE_SPECS})


def record_provider_outcome(slug, card):
    if slug not in _VALID_PROVIDER_SLUGS or not isinstance(card,dict):return
    state=_PROVIDER_MODES.get(card.get('mode'),'unavailable')
    observed=card.get('observed_at')
    if isinstance(observed,str):
        observed=_observed(observed) or _retrieved(observed)
    else:observed=None
    retrieved=_retrieved(card.get('retrieved_at'))
    if durable_state.active():
        durable_state.record_provider_check(slug,state,observed,retrieved)
        return
    data={'state':state,'checked_at':datetime.now(timezone.utc).isoformat(),
          'observed_at':observed,'retrieved_at':retrieved}
    with _PROVIDER_LOCK:_PROVIDER_RESULTS[slug]=data

def provider_snapshot():
    if durable_state.active():
        return durable_state.list_provider_checks()
    with _PROVIDER_LOCK:return {key:dict(item) for key,item in _PROVIDER_RESULTS.items()}

def build_overview(archive_data, *, auth_config: bool, bundle_ok: bool, hosted: bool,
                   db_state: str = "not_checked", provider_state: str = "not_checked", provider_results=None):
    """Build owner-only read-only status from an already validated archive.

    Never echoes untrusted labels, URL, raw rows, errors, environment, or secrets.
    Caller owns authentication, bundle verification, and any explicit DB probe.
    A configured auth service is not proof of login; archive is not proof of live.
    """
    items = archive_data.get("items") if isinstance(archive_data, dict) else None
    items = items if isinstance(items, dict) else {}
    modules = []
    reported=provider_results if isinstance(provider_results,dict) else {}
    checked=0
    counts = {"total": 0, "archive": 0, "unknown": 0, "quality_hold": 0}
    for pid, (slug, name, _mode, _note) in enumerate(MODULE_CATALOG, 1):
        detail = _summarize(items.get(slug), slug=slug, pid=pid) or {
            "archive_state": "unknown",
            "source": None,
            "observed_at": None,
            "retrieved_at": None,
            "record_count": 0,
            "notes": _UNKNOWN,
        }
        counts[detail["archive_state"]] += 1
        counts["total"] += 1
        provider=reported.get(slug,{})
        provider=provider if isinstance(provider,dict) else {}
        state=provider.get("state")
        when=_retrieved(provider.get("checked_at"))
        live_state=state if when and state in ("response_received","archive_fallback","quality_hold","unavailable") else "not_checked"
        if live_state!="not_checked":checked+=1
        modules.append({"project_id": pid, "slug": slug, "name": name,
                        **detail, "provider_state": live_state,
                        "provider_checked_at":when if live_state!="not_checked" else None,
                        "provider_observed_at":(_observed(provider.get("observed_at")) or _retrieved(provider.get("observed_at"))) if live_state!="not_checked" else None})
    db_check = db_state if isinstance(db_state, str) and db_state in _DB_STATES else "not_checked"
    durable_mode = (
        "postgres_rpc" if durable_state.state_configured()
        else ("unconfigured" if durable_state.active() else "local_single_worker")
    )
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "mode": "hosted" if hosted is True else "local",
        "modules": modules,
        "counts": counts,
        "checks": {
            "auth_config": "configured" if auth_config is True else "not_configured",
            "bundle": "verified" if bundle_ok is True else "failed",
            "db": db_check,
            "provider": "partial" if checked else "not_checked",
        },
        "runtime": {
            "archive_extracts": counts["archive"] + counts["quality_hold"],
            "archive_validation": "available" if counts["archive"] + counts["quality_hold"] else "unavailable",
            "live_provider_monitoring": "partial" if checked else "not_checked",
            "provider_checked_in_current_process": checked,
            "provider_telemetry_scope": "shared_postgres_rpc" if durable_mode == "postgres_rpc" else "current_process_only",
            "durable_security_state": durable_mode,
            "bearer_tokens_persisted": False,
            "request_metrics": "not_configured",
            "scientific_model_validation": "not_checked",
        },
    }
