(() => {
  const state = document.getElementById('saveState');
  if (!('serviceWorker' in navigator)) { state.textContent = 'This browser cannot save the app to this device.'; return; }
  navigator.serviceWorker.register('./sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(() => { state.textContent = 'Saved to this device.'; navigator.storage?.persist?.(); })
    .catch(error => { state.textContent = `Could not save to this device: ${error.message}`; });
})();
