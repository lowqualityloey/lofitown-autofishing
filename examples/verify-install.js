(() => {
  const version = (window.__fish && window.__fish.version) || 'not installed';
  const mounted = !!(window.__panel && window.__panel.mounted);
  const tickErrors = window.__panel && window.__panel.guard ? window.__panel.guard().tickErrors : null;
  const ok = version !== 'not installed' && mounted && tickErrors === 0;
  console.log((ok ? 'PASS' : 'FAIL') + ' · AutoFish ' + version + ' · panel ' + (mounted ? 'mounted' : 'not mounted') + ' · guard ' + (tickErrors == null ? 'unavailable' : tickErrors + ' tick errors'));
})();
// PASS · AutoFish 3.9.135 · panel mounted · guard 0 tick errors
