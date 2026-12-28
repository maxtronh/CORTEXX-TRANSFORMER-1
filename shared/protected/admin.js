'use strict';
(() => {
  const byId = id => document.getElementById(id);
  const el = (tag, value, cls) => {
    const node = document.createElement(tag);
    if (value !== undefined) node.textContent = value;
    if (cls) node.className = cls;
    return node;
  };
  // No raw backend objects, secrets, emails, paths, or URL query strings on the dashboard.
  const safeText = (value, max = 220) => {
    if (typeof value !== 'string' || !value.trim()) return 'Not reported';
    if (/(?:[A-Z]:[\\/]|file:\/\/|\/(?:home|users|var\/run|etc)\/|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:bearer|password|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|authorization|credential)\b\s*[:=]|\beyJ[A-Za-z0-9_-]{16,})/i.test(value)) return 'Detail withheld';
    return value.replace(/https?:\/\/[^\s<>"']+/gi, raw => {
      try { return new URL(raw).hostname || 'URL withheld'; } catch (_) { return 'URL withheld'; }
    }).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);
  };
  const count = value => Number.isSafeInteger(value) && value >= 0 ? value.toLocaleString('en-US') : '—';
  const date = value => {
    if (typeof value !== 'string') return 'Not reported';
    if (/^\d{4}(?:-\d{2})?(?:-\d{2})?$/.test(value)) return value + ' (source precision)';
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(value)) return value + ' UTC';
    if (!/^\d{4}-\d{2}-\d{2}T/.test(value)) return 'Not reported';
    const d = new Date(value); return Number.isFinite(d.getTime()) ? d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : 'Not reported';
  };
  const status = (value) => {
    const raw = typeof value === 'object' && value ? value.status || value.state : value;
    const key = typeof raw === 'string' ? raw.toLowerCase().trim().replace(/[\s-]+/g, '_') : '';
    const labels = {
      archive: ['Archived', 'neutral'], archived: ['Archived', 'neutral'],
      quality_hold: ['Quality hold', 'warn'], held: ['Quality hold', 'warn'],
      unknown: ['Unknown', 'neutral'], unverified: ['Unverified', 'neutral'],
      not_checked: ['Not checked', 'neutral'], not_configured: ['Not configured', 'warn'],
      not_verified: ['Not verified', 'neutral'], unavailable: ['Unavailable', 'warn'],
      configured: ['Configured', 'neutral'], verified: ['Verified', 'good'], verified_read: ['Read verified', 'good'], session_expired: ['Session expired', 'warn'],
      ok: ['OK', 'good'], pass: ['Pass', 'good'], ready: ['Ready', 'good'],
      failed: ['Failed', 'bad'], fail: ['Failed', 'bad'], error: ['Error', 'bad'],
      available: ['Available', 'good'], disabled: ['Disabled', 'warn'],
      partial: ['Partial', 'warn'], pending: ['Pending', 'neutral'], live_verified: ['Live verified', 'good'], response_received: ['Response received', 'good'], archive_fallback: ['Archive fallback', 'warn']
    };
    const pair = labels[key] || ['Not reported', 'neutral'];
    return { label: pair[0], cls: pair[1], key };
  };
  const badge = value => { const s = status(value); return el('span', s.label, 'badge ' + s.cls); };
  let modules = [], selected = null;
  function moduleFields(m) {
    return {
      id: safeText(m.project_id == null ? null : String(m.project_id), 24),
      name: safeText(m.name, 100), slug: safeText(m.slug, 100), source: safeText(m.source, 150),
      archive: status(m.archive_state), provider: status(m.provider_state), records: count(m.record_count),
      observed: date(m.observed_at), retrieved: date(m.retrieved_at), notes: safeText(m.notes, 400)+(m.provider_checked_at?' · Provider check: '+date(m.provider_checked_at)+' · source observed: '+date(m.provider_observed_at):'')
    };
  }
  function renderDetail(m) {
    const pane = byId('detail'); pane.replaceChildren();
    if (!m) { pane.append(el('h3', 'Source lineage'), el('p', 'Select a module to inspect the timestamps, evidence and provider state.')); return; }
    const f = moduleFields(m); pane.append(el('h3', f.name + ' · source lineage'));
    const dl = el('dl');
    for (const [key, value] of Object.entries({ 'Project': f.id, 'Slug': f.slug, 'Archive': f.archive.label, 'Provider state': f.provider.label, 'Source': f.source, 'Observed at': f.observed, 'Retrieved at': f.retrieved, 'Record count': f.records })) {
      dl.append(el('dt', key), el('dd', value));
    }
    pane.append(dl, el('p', 'Evidence notes: ' + f.notes));
  }
  function matchesState(m, filter) {
    const key = status(m.archive_state).key;
    if (!filter) return true;
    if (filter === 'archive') return ['archive', 'archived'].includes(key);
    if (filter === 'quality') return ['quality_hold', 'held'].includes(key);
    if (filter === 'unknown') return ['', 'unknown', 'unverified', 'not_verified', 'not_checked', 'not_configured'].includes(key);
    return !['archive', 'archived', 'quality_hold', 'held', '', 'unknown', 'unverified', 'not_verified', 'not_checked', 'not_configured'].includes(key);
  }
  function renderModules() {
    const needle = byId('search').value.trim().toLowerCase();
    const filter = byId('filter').value;
    const filtered = modules.filter(m => {
      const f = moduleFields(m);
      return matchesState(m, filter) && [f.id, f.name, f.slug, f.source, f.archive.label, f.provider.label].join(' ').toLowerCase().includes(needle);
    });
    const rows = byId('module-list'); rows.replaceChildren();
    for (const m of filtered) {
      const f = moduleFields(m), row = el('tr'), title = el('td', f.name);
      if (selected === m) row.className = 'selected-row';
      title.append(el('small', f.id)); row.append(title);
      const a = el('td'); a.append(badge(m.archive_state)); row.append(a);
      const p = el('td'); p.append(badge(m.provider_state)); row.append(p, el('td', f.records), el('td', f.observed));
      const src = el('td', f.source), b = el('button', 'Inspect'); b.type = 'button'; b.setAttribute('aria-label', 'Inspect ' + f.name);
      b.setAttribute('aria-pressed', String(selected === m));
      b.addEventListener('click', () => { selected = m; renderModules(); }); src.append(b); row.append(src); rows.append(row);
    }
    if (!filtered.length) { const tr = el('tr'), td = el('td', 'No matching modules in the current snapshot.'); td.colSpan = 6; tr.append(td); rows.append(tr); }
    byId('result-count').textContent = filtered.length + ' of ' + modules.length + ' loaded records';
    if (selected && !filtered.includes(selected)) selected = null;
    renderDetail(selected);
  }
  const checksInfo = {
    auth_config: ['Authentication', 'Configuration status is separate from a successful hosted sign-in.'],
    bundle: ['Bundle integrity', 'Checks packaged assets; does not verify scientific model accuracy.'],
    db: ['Database', 'A status must be independently verified; unknown is not connected.'],
    provider: ['Data providers', 'Provider state here is a snapshot only; no live probes are triggered.']
  };
  function renderChecks(checks, runtime) {
    const list = byId('check-list'); list.replaceChildren();
    for (const [key, info] of Object.entries(checksInfo)) {
      const card = el('article', undefined, 'check'); card.append(el('h3', info[0]), badge(checks && checks[key]), el('p', info[1])); list.append(card);
    }
    const target = byId('runtime'); target.replaceChildren();
    if (runtime && Number.isSafeInteger(runtime.archive_extracts) && runtime.archive_extracts >= 0) target.append(el('span', 'Archive extracts: ' + count(runtime.archive_extracts)));
    for (const [key, label] of Object.entries({ archive_validation: 'Archive validation', live_provider_monitoring: 'Live monitoring', request_metrics: 'Request metrics', scientific_model_validation: 'Scientific validation' })) {
      if (runtime && Object.prototype.hasOwnProperty.call(runtime, key)) target.append(el('span', label + ': ' + status(runtime[key]).label));
    }
    if (!target.children.length) target.append(el('span', 'No additional runtime metrics reported.'));
  }
  function requestState(label, detail, cls) {
    byId('request-state').className = 'badge ' + cls; byId('request-state').textContent = label; byId('request-detail').textContent = detail;
  }
  function reset() {
    for (const key of ['total', 'archive', 'unknown', 'quality_hold']) byId(key).textContent = '—';
    byId('mode').textContent = 'Unknown'; byId('generated').textContent = 'Not received';
    modules = []; selected = null; renderModules(); renderChecks(null, null);
  }
  let busy = false, hasSnapshot = false;
  async function refresh() {
    if (busy) return;
    busy = true; byId('refresh').disabled = true;
    requestState('Loading', 'Requesting owner-only overview.', 'neutral');
    if (!hasSnapshot) reset();
    const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch('/api/admin/overview', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' } });
      if (!response.ok) {
        const retryAfter = response.headers.get('Retry-After');
        const messages = {
          401: 'Sign-in required. Return to the workspace and authenticate.',
          403: 'Owner access required.',
          429: retryAfter ? 'Request rate limited. Retry after ' + retryAfter + 's.' : 'Request rate limited. Try again later.',
          503: 'Overview unavailable or server configuration incomplete.'
        };
        requestState('HTTP ' + response.status, messages[response.status] || 'Backend did not return a successful snapshot.', 'bad'); return;
      }
      if (!/application\/json/i.test(response.headers.get('content-type') || '')) { requestState('Unexpected response', 'Expected authenticated JSON. Sign-in or configuration may be incomplete.', 'bad'); return; }
      const data = await response.json();
      if (!data || !Array.isArray(data.modules)) { requestState('Invalid snapshot', 'Backend did not provide the expected module inventory.', 'bad'); return; }
      const mode = safeText(data.mode, 48);
      byId('mode').textContent = mode;
      byId('generated').textContent = date(data.generated_at);
      for (const key of ['total', 'archive', 'unknown', 'quality_hold']) byId(key).textContent = count(data.counts && data.counts[key]);
      modules = data.modules.filter(m => m && typeof m === 'object' && !Array.isArray(m));
      hasSnapshot = true;
      renderChecks(data.checks, data.runtime); renderModules();
      requestState('HTTP ' + response.status, 'Owner-only snapshot received. Provider checks are current-process results; DB read is separate.', 'good');
    } catch (err) {
      if (!hasSnapshot) reset();
      requestState('Unavailable', err && err.name === 'AbortError' ? 'Overview request timed out.' : 'Unable to read the backend snapshot.', 'bad');
    } finally { clearTimeout(timeout); busy = false; byId('refresh').disabled = false; }
  }
  byId('search').addEventListener('input', renderModules);
  byId('filter').addEventListener('change', renderModules);
  byId('refresh').addEventListener('click', refresh);
  refresh();
})();
