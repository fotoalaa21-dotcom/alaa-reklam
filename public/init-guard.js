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

// React-safe DOM mutation guard for native browser translation (e.g., Chrome/Safari Translate to German/French)
if (typeof Node === 'function' && Node.prototype) {
  var origRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function (child) {
    if (child && child.parentNode !== this) {
      return child;
    }
    return origRemoveChild.apply(this, arguments);
  };
  var origInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function (newNode, referenceNode) {
    if (referenceNode && referenceNode.parentNode !== this) {
      return newNode;
    }
    return origInsertBefore.apply(this, arguments);
  };
}

// Service Worker Registration & Stale Cache Recovery
if ('serviceWorker' in navigator) {
  // Immediately purge legacy v1/v2/v3 caches that may hold stale HTML or CSS MIME types
  if ('caches' in window) {
    caches.keys().then(function (keys) {
      keys.forEach(function (key) {
        if (key.indexOf('-v4') === -1) {
          caches.delete(key).catch(function () {});
        }
      });
    }).catch(function () {});
  }

  var isPreviewHost =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname.indexOf('ais-dev-') === 0 ||
    window.location.hostname.indexOf('ais-pre-') === 0;

  if (isPreviewHost) {
    // Unregister any active service worker on dev/preview hosts so Vite modules load directly
    navigator.serviceWorker.getRegistrations().then(function (regs) {
      regs.forEach(function (reg) {
        reg.unregister().catch(function () {});
      });
    }).catch(function () {});
  } else {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/service-worker.js')
        .then(function (reg) {
          if (reg && typeof reg.update === 'function') {
            reg.update().catch(function () {});
          }
        })
        .catch(function (err) {
          console.warn('[PWA] Service Worker registration skipped/failed:', err);
        });
    });
  }
}

// Legacy Google Translate Artifact Cleanup
try {
  var cookieFlags = "; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; SameSite=Lax" + (window.location.protocol === 'https:' ? "; Secure" : "");
  document.cookie = "googtrans=" + cookieFlags;
  document.cookie = "googtrans=" + cookieFlags + "; domain=" + window.location.hostname;
  document.cookie = "googtrans=" + cookieFlags + "; domain=." + window.location.hostname;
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
