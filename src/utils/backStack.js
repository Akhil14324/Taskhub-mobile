import { Platform } from 'react-native';

/**
 * Browser/Android back button for pop-ups on the PWA.
 *
 * Screens already have proper browser history (React Navigation's linking pushes one entry per screen), so
 * Back between screens is left entirely to React Navigation. This file only handles pop-ups/sheets: while one
 * is open we keep one extra history entry ("sentinel") on the SAME address and with the SAME navigation id,
 * so Back pops the sentinel and closes the top pop-up instead of leaving the screen.
 *
 * Our popstate listener is registered before React Navigation's (this module loads first) and swallows every
 * pop that belongs to the sentinel, so React Navigation never resets the screen because of it.
 */
const enabled = Platform.OS === 'web' && typeof window !== 'undefined' && !!window.history;

const overlays = [];
let sentinel = false;
let ignorePops = 0;

const onSentinel = () => !!window.history.state?.taskhubBack;

function sync() {
  if (!enabled) return;
  if (overlays.length > 0 && !sentinel) {
    window.history.pushState({ ...(window.history.state || {}), taskhubBack: true }, '');
    sentinel = true;
  } else if (overlays.length === 0 && sentinel) {
    sentinel = false;
    // Closed from the UI rather than with Back: drop the now-useless entry, but only while we are still on it.
    // If a screen was opened in the meantime the entry is below it, so it must stay (Back cleans it up later).
    if (onSentinel()) {
      ignorePops += 1;
      window.history.back();
    }
  }
}

if (enabled) {
  window.addEventListener('popstate', (event) => {
    if (ignorePops > 0) {
      ignorePops -= 1;
      event.stopImmediatePropagation();
      return;
    }
    if (sentinel && !onSentinel()) {
      // Back popped our sentinel: close the top pop-up and keep the screen exactly where it is.
      event.stopImmediatePropagation();
      sentinel = false;
      overlays.pop()?.close();
      sync();
      return;
    }
    if (!sentinel && onSentinel()) {
      // A leftover sentinel from an earlier pop-up: step over it so Back keeps going where the user expects.
      event.stopImmediatePropagation();
      window.history.back();
    }
  });
}

/** Register an open pop-up. Returns the function that unregisters it. */
export function pushOverlay(close) {
  if (!enabled) return () => {};
  const entry = { close };
  overlays.push(entry);
  sync();
  return () => {
    const i = overlays.indexOf(entry);
    if (i >= 0) overlays.splice(i, 1);
    sync();
  };
}

/** Screens use React Navigation's own browser history now; kept so existing callers keep working. */
export function syncNavigationBack() {}
