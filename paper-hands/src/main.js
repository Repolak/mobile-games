// @ts-check
import { start } from './ui/app.js';

// Offline play when installed from its own site. Blocked inside the claude.ai viewer; that's fine.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* not allowed here */ });
}

try {
  start();
} catch (e) {
  const el = document.getElementById('boot');
  if (el) {
    el.hidden = false;
    el.textContent = `Something broke while starting: ${e instanceof Error ? e.message : String(e)}`;
  }
  throw e;
}
