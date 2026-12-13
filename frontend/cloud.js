'use strict';
(() => {
  const endpoint = (globalThis.SliceConfig?.apiBase || '') + '/health';
  const button = document.getElementById('cloud-test');
  const status = document.getElementById('cloud-status');
  const details = document.getElementById('cloud-response');
  if (!button || !status || !details) return;
  button.addEventListener('click', async () => {
    if (!SliceConfig.apiBase) { status.textContent = "Local demo: no AWS API configured."; details.textContent = ""; return; }
    button.disabled = true; status.textContent = 'Checking live AWS API…'; details.textContent = '';
    const start = performance.now(); const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(endpoint, {cache:'no-store', signal:controller.signal});
      const body = await response.text(); const ms = Math.round(performance.now() - start);
      let data; try { data = JSON.parse(body); } catch { data = null; }
      const online = response.ok && data && data.status === 'Online';
      status.textContent = `${online ? 'Backend online' : 'Unexpected response'} · HTTP ${response.status} · ${ms} ms`;
      details.textContent = data ? JSON.stringify(data, null, 2) : body;
    } catch (error) {
      status.textContent = 'Live API unavailable or browser access blocked (network, CORS, or lab expiry).';
      details.textContent = String(error);
    } finally { clearTimeout(timeout); button.disabled = false; }
  });
})();
