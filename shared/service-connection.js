// Probe the API and database while the storefront or kitchen portal is in use.
export function keepServiceConnected(apiBase) {
  const interval = 5 * 60 * 1000;
  const url = apiBase.replace(/\/+$/, '') + '/health/ready';
  let lastSuccess = 0;
  let pending = false;
  async function check() {
    if (pending || document.visibilityState !== 'visible' || !navigator.onLine ||
        Date.now() - lastSuccess < interval) return;
    pending = true;
    try {
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(75000) });
      if (response.ok && (await response.json()).ready) lastSuccess = Date.now();
    } catch {
      // Recheck after connectivity returns or on the next tick.
    } finally {
      pending = false;
    }
  }
  function reconnect() { lastSuccess = 0; check(); }
  check();
  const timer = window.setInterval(check, 60000);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('online', reconnect);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('online', reconnect);
  };
}
