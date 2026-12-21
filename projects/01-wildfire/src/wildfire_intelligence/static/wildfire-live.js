(() => {
  'use strict';
  const byId = id => document.getElementById('firms-' + id);
  const load = byId('load'), auto = byId('auto'), status = byId('status'), table = byId('table');
  const caption = byId('caption'), rows = byId('rows'), filter = byId('filter');
  if (![load, auto, status, table, caption, rows, filter].every(Boolean)) return;
  let code, date, pending, timer, snapshot;
  const question = byId('question');
  const answer = byId('answer');
  const form = byId('question-form');
  function publish(countryCode, features) {
    document.dispatchEvent(new CustomEvent('wildfire:firms-observations', {detail:{countryCode, features}}));
  }
  function utc(value) {
    const stamp = typeof value === 'string' ? Date.parse(value) : NaN;
    return Number.isFinite(stamp) ? new Date(stamp).toISOString() : 'Unavailable';
  }
  function render() {
    if (answer) answer.textContent = snapshot ? 'Snapshot loaded. Ask one of the supported questions.' : 'Load recent observations first.';
    rows.replaceChildren();
    const all = snapshot?.features ?? [];
    const visible = filter.value === 'high' ? all.filter(f => f.properties?.confidence_level === 'high') : all;
    for (const f of visible.slice(0, 100)) {
      const [lon, lat] = f.geometry.coordinates;
      const p = f.properties || {};
      const tr = document.createElement('tr');
      for (const value of [utc(p.acquired_at_utc), lat.toFixed(3), lon.toFixed(3), p.confidence_level || 'Unavailable',
        Number.isFinite(p.frp_mw) ? p.frp_mw.toFixed(1) : 'Unavailable']) {
        const td = document.createElement('td');
        td.textContent = value;
        tr.append(td);
      }
      rows.append(tr);
    }
    caption.textContent = `VIIRS NOAA-20 · showing ${Math.min(visible.length, 100)} of ${visible.length} matching detections`;
    table.hidden = !visible.length;
    if (code) publish(code, visible.slice(0, 1000));
    if (snapshot) {
      status.textContent = `${visible.length} matching detections (${all.length} total) · retrieved ${utc(snapshot.metadata?.retrieved_at_utc)}` +
        (snapshot.metadata?.cache_hit ? ' (cached).' : '.') +
        (!all.length ? ' A zero result does not confirm no fire.' : '');
    }
  }
  function schedule() {
    clearTimeout(timer);
    if (code && auto.checked && !document.hidden) timer = setTimeout(refresh, 600000);
  }
  async function refresh() {
    if (!code || pending || document.hidden) return;
    clearTimeout(timer);
    const request = new AbortController();
    pending = request;
    load.disabled = true;
    const timeout = setTimeout(() => request.abort(), 45000);
    status.textContent = 'Checking NASA FIRMS…';
    try {
      const res = await fetch('/api/v1/fires/live/' + encodeURIComponent(code), {method:'POST', signal:request.signal});
      if (pending !== request) return;
      if (!res.ok) {
        if (res.status === 503 || res.status === 404) auto.checked = false;
        throw new Error(res.status === 503 ? 'Configure the NASA FIRMS key on the server to load recent observations.' :
          res.status === 404 ? 'This regional preset is no longer supported.' : 'NASA FIRMS is unavailable. Try again later.');
      }
      const result = await res.json();
      if (pending !== request) return;
      if (result.type !== 'FeatureCollection' || !Array.isArray(result.features)) throw new Error('Unexpected FIRMS response.');
      result.features = result.features.filter(f => {
        const c = f?.geometry?.coordinates;
        return f?.geometry?.type === 'Point' && Array.isArray(c) &&
          Number.isFinite(c[0]) && Math.abs(c[0]) <= 180 && Number.isFinite(c[1]) && Math.abs(c[1]) <= 90;
      }).sort((a,b) => String(b.properties?.acquired_at_utc ?? '').localeCompare(String(a.properties?.acquired_at_utc ?? '')));
      snapshot = result;
      render();
    } catch (error) {
      if (pending !== request) return;
      snapshot = null;
      render();
      status.textContent = request.signal.aborted ? 'NASA FIRMS request timed out.' :
        error instanceof TypeError ? 'Could not reach the FIRMS service.' : error.message;
    } finally {
      clearTimeout(timeout);
      if (pending === request) {
        pending = null;
        load.disabled = !code;
        schedule();
      }
    }
  }
  document.addEventListener('wildfire:scene', ({detail}) => {
    const next = /^[A-Z]{2}$/.test(detail?.countryCode ?? '') ? detail.countryCode : null;
    if (code === next && date === detail?.date) return;
    clearTimeout(timer);
    pending?.abort();
    pending = null;
    snapshot = null;
    if (code) publish(code, []);
    code = next;
    date = detail?.date;
    auto.checked = false;
    auto.disabled = load.disabled = !code;
    render();
    status.textContent = code ? 'Ready to check recent NASA FIRMS observations for ' + code + '.' : 'Select a country scene.';
  });
  document.addEventListener('visibilitychange', schedule);
  window.addEventListener('pagehide', () => { clearTimeout(timer); pending?.abort(); });
  form?.addEventListener('submit', event => {
    event.preventDefault();
    if (!answer || !question) return;
    const q = question.value.toLowerCase().trim().replace(/[?!.]+$/, '').replace(/\s+/g, ' ');
    const count = /^(count|how many detections|kitne detections|total detections)$/.test(q);
    const recent = /^(latest|latest detection|latest observation|sabse recent)$/.test(q);
    const high = /^(high confidence|high confidence detections)$/.test(q);
    const power = /^(strongest frp|highest frp)$/.test(q);
    if (![count, recent, high, power].some(Boolean)) {
      answer.textContent = 'Unsupported question. Try count, latest detection, high confidence, or strongest FRP.';
      return;
    }
    if (!snapshot) { answer.textContent = 'Load recent observations first.'; return; }
    const props = snapshot.features.map(f => f.properties ?? {});
    let value;
    if (count) value = 'Detections: ' + props.length + '. A zero result does not confirm no fire.';
    if (high) value = 'High-confidence detections: ' + props.filter(p => p.confidence_level === 'high').length + '.';
    if (recent) {
      const last = props.find(p => typeof p.acquired_at_utc === 'string' && Number.isFinite(Date.parse(p.acquired_at_utc)));
      value = last ? 'Latest acquisition: ' + utc(last.acquired_at_utc) + '.' : 'No acquisition time available.';
    }
    if (power) {
      const best = props.reduce((a, b) => Number.isFinite(b.frp_mw) && (!a || b.frp_mw > a.frp_mw) ? b : a, null);
      value = best ? 'Strongest reported FRP: ' + best.frp_mw + ' MW at ' + utc(best.acquired_at_utc) + '.' : 'No FRP measurement available.';
    }
    answer.textContent = value + ' ' + code + ' regional snapshot; NASA FIRMS retrieved ' + utc(snapshot.metadata?.retrieved_at_utc) + '.';
  });
  load.addEventListener('click', refresh);
  auto.addEventListener('change', schedule);
  filter.addEventListener('change', render);
})();
