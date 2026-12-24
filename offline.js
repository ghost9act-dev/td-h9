(() => {
  const state = document.getElementById('offlineState');
  if (!('serviceWorker' in navigator)) { state.textContent = 'Offline use is unavailable in this browser.'; return; }
  navigator.serviceWorker.register('./sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(() => { state.textContent = 'Ready to use offline.'; navigator.storage?.persist?.(); })
    .catch(error => { state.textContent = `Offline setup failed: ${error.message}`; });
})();
