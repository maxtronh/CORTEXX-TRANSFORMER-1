(() => {
  'use strict';
  const byId = id => document.getElementById('firms-' + id);
  const load = byId('load'), auto = byId('auto'), status = byId('status'), table = byId('table');
  const caption = byId('caption'), rows = byId('rows'), filter = byId('filter');
  if (![load, auto, status, table, caption, rows, filter].every(Boolean)) return;
  let code, date, pending, timer, snapshot, hostedClient, authSubscription;
  let hosted = 'cortexSupabase' in window || window.cortexWildfireHosted === true;
  let expiryTimer, activeUser, expiresAt, bounds, binding = 0;
  const safeErrors = new WeakSet();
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
      status.textContent = (snapshot.metadata?.synthetic ? 'Synthetic demo data. ' : '') +
        `${visible.length} matching detections (${all.length} total) · retrieved ${utc(snapshot.metadata?.retrieved_at_utc)}` +
        (snapshot.metadata?.cache_hit ? ' (cached).' : '.') +
        (!all.length ? ' A zero result does not confirm no fire.' : '');
    }
  }
  function schedule() {
    clearTimeout(timer);
    if (code && auto.checked && !document.hidden) timer = setTimeout(refresh, 600000);
  }
  function requestError(message, stop = false) {
    const error = Object.assign(new Error(message), {stop});
    safeErrors.add(error);
    return error;
  }
  function errorFor(statusCode, tag) {
    if (statusCode === 401 || statusCode === 403 || tag === 'sign_in_required') {
      return requestError('Sign in to CORTEX to load hosted NASA FIRMS observations.', true);
    }
    if (statusCode === 404) return requestError('This regional preset or its endpoint is unavailable.', true);
    if (tag === 'firms_not_configured' || (!hostedClient && statusCode === 503)) {
      return requestError('Configure the NASA FIRMS key on the server to load recent observations.', true);
    }
    if (tag === 'auth_unavailable') return requestError('Sign-in verification is temporarily unavailable.', true);
    if (tag === 'busy_retry_later') return requestError('NASA FIRMS requests are busy. Try again shortly.');
    return requestError('NASA FIRMS is unavailable. Try again later.');
  }
  async function loadRegion(region, signal) {
    if (!hosted) {
      const response = await fetch('/api/v1/fires/live/' + encodeURIComponent(region), {method:'POST', signal});
      if (!response.ok) throw errorFor(response.status);
      return response.json();
    }
    if (!bounds) throw requestError('Missing regional bounds.', true);
    if (!hostedClient || !activeUser || Date.now() >= expiresAt) throw errorFor(401);
    // The app's configured Supabase client supplies its own authentication.
    // Do not read, copy, store, log or override credential values here.
    const {data, error} = await hostedClient.functions.invoke(
      'p01-wildfire?region=' + encodeURIComponent(region), {method:'GET', signal}
    );
    if (error) {
      const context = error.context;
      let tag;
      if (typeof context?.json === 'function') {
        try { tag = (await context.json())?.error; } catch { /* No structured error body. */ }
      }
      if (typeof context?.status !== 'number') throw new TypeError('Hosted endpoint unavailable.');
      if (!signal.aborted && (context.status === 401 || context.status === 403 || tag === 'sign_in_required')) {
        activeUser = null;
        clearTimeout(expiryTimer);
      }
      throw errorFor(context.status, tag);
    }
    if (data?.metadata?.region !== region || data?.metadata?.source !== 'VIIRS_NOAA20_NRT') {
      throw requestError('Unexpected hosted FIRMS region or source.');
    }
    return data;
  }
  function clearObservations() {
    clearTimeout(timer);
    pending?.abort();
    pending = null;
    snapshot = null;
    auto.checked = false;
    auto.disabled = load.disabled = !code;
    render();
  }
  function useSupabase(client) {
    const generation = ++binding;
    hosted = true;
    clearTimeout(expiryTimer);
    hostedClient = activeUser = null;
    authSubscription?.unsubscribe();
    clearObservations();
    status.textContent = 'Sign in to CORTEX to load hosted observations.';
    if (typeof client?.functions?.invoke !== 'function' || typeof client?.auth?.onAuthStateChange !== 'function') {
      throw new TypeError('A configured Supabase client with Auth is required.');
    }
    hostedClient = client;
    function signedOut() {
      activeUser = null;
      clearObservations();
      status.textContent = errorFor(401).message;
    }
    authSubscription = client.auth.onAuthStateChange((event, session) => {
      if (generation !== binding || hostedClient !== client) return;
      clearTimeout(expiryTimer);
      const remaining = session?.expires_at * 1000 - Date.now();
      const user = session?.user;
      if (event === 'SIGNED_OUT' || !user?.id || user.is_anonymous !== false ||
          !Number.isFinite(remaining) || remaining <= 0) return signedOut();
      if (activeUser !== user.id) {
        clearObservations();
        activeUser = user.id;
        status.textContent = 'Signed in. Select a scene and load hosted observations.';
      }
      expiresAt = session.expires_at * 1000;
      expiryTimer = setTimeout(signedOut, Math.min(remaining, 2147483647));
    }).data.subscription;
  }
  async function refresh() {
    if (!code || pending || document.hidden) return;
    clearTimeout(timer);
    const request = new AbortController();
    pending = request;
    load.disabled = true;
    const timeout = setTimeout(() => {
      if (pending !== request) return;
      clearObservations();
      status.textContent = 'NASA FIRMS request timed out.';
    }, 45000);
    request.signal.addEventListener('abort', () => clearTimeout(timeout), {once:true});
    status.textContent = 'Checking NASA FIRMS…';
    try {
      const result = await loadRegion(code, request.signal);
      if (pending !== request) return;
      if (hosted && Date.now() >= expiresAt) throw errorFor(401);
      if (result?.type !== 'FeatureCollection' || !Array.isArray(result.features)) throw requestError('Unexpected FIRMS response.');
      const received = result.features.length;
      result.features = result.features.filter(f => {
        const c = f?.geometry?.coordinates;
        return f?.geometry?.type === 'Point' && Array.isArray(c) &&
          Number.isFinite(c[0]) && Math.abs(c[0]) <= 180 && Number.isFinite(c[1]) && Math.abs(c[1]) <= 90 &&
          (!bounds || (c[0] >= bounds[0] && c[0] <= bounds[2] && c[1] >= bounds[1] && c[1] <= bounds[3]));
      }).sort((a,b) => String(b.properties?.acquired_at_utc ?? '').localeCompare(String(a.properties?.acquired_at_utc ?? '')));
      if (received !== result.features.length) throw requestError('Invalid observation coordinates.');
      snapshot = result;
      render();
    } catch (error) {
      if (pending !== request) return;
      snapshot = null;
      if (safeErrors.has(error) && error.stop) auto.checked = false;
      render();
      status.textContent = request.signal.aborted ? 'NASA FIRMS request timed out.' :
        safeErrors.has(error) ? error.message : 'Could not load FIRMS observations.';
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
    const box = detail?.bounds;
    bounds = Array.isArray(box) && box.length === 4 && box.every(Number.isFinite)
      && box[0] < box[2] && box[1] < box[3] ? [...box] : null;
    code = next;
    date = detail?.date;
    auto.checked = false;
    auto.disabled = load.disabled = !code;
    render();
    status.textContent = code ? 'Ready to check ' + (hosted ? 'hosted ' : '') + 'NASA FIRMS observations for ' + code + '.' : 'Select a country scene.';
  });
  document.addEventListener('visibilitychange', schedule);
  window.addEventListener('pagehide', () => {
    clearObservations();
    status.textContent = 'Reload observations after returning.';
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted && hostedClient) useSupabase(hostedClient);
  });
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
  // The standalone FastAPI preview uses its existing same-origin mode.
  // The shared app can bind its configured SDK client, before or after mount.
  window.CortexWildfire = Object.freeze({useSupabase});
  if (window.cortexSupabase) useSupabase(window.cortexSupabase);
})();
