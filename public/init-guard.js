// Error & Background Service Suppressor
window.addEventListener('error', function (e) {
  var msg = e && e.message ? String(e.message) : '';
  if (msg.includes('ResizeObserver') || msg.includes('installations')) {
    e.stopImmediatePropagation();
    e.preventDefault();
  }
});

window.addEventListener('unhandledrejection', function (e) {
  var reason = e && e.reason ? (e.reason.message || String(e.reason)) : '';
  if (reason.includes('installations') || reason.includes('ResizeObserver')) {
    e.stopImmediatePropagation();
    e.preventDefault();
  }
});

// Service Worker Registration
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/service-worker.js')
      .then(function (reg) {
        console.log('[PWA] Service Worker registered with scope:', reg.scope);
        if (reg && typeof reg.update === 'function') {
          reg.update().catch(function () {});
        }
      })
      .catch(function (err) {
        console.warn('[PWA] Service Worker registration skipped/failed:', err);
      });
  });
}

// Legacy Google Translate Artifact Cleanup
try {
  document.cookie = "googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
  document.cookie = "googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=" + window.location.hostname + ";";
  document.cookie = "googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=." + window.location.hostname + ";";
  var removeFrames = function () {
    var frames = document.querySelectorAll('.goog-te-banner-frame, iframe.skiptranslate, #goog-gt-tt, .goog-te-balloon-frame');
    frames.forEach(function (f) {
      if (f && f.parentNode) f.parentNode.removeChild(f);
    });
    if (document.body) {
      document.body.style.top = '0px';
    }
  };
  window.addEventListener('load', removeFrames);
  setTimeout(removeFrames, 500);
} catch (e) {}
