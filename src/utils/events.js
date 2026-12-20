// Tiny app-wide event bus for UI hosts (toasts, dialogs) that live outside screens.
const listeners = new Map();

export function on(event, handler) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(handler);
  return () => listeners.get(event)?.delete(handler);
}

export function emit(event, payload) {
  listeners.get(event)?.forEach((handler) => {
    try {
      handler(payload);
    } catch (err) {
      console.warn(`[events] ${event} handler failed:`, err.message);
    }
  });
}

/**
 * Show a toast at the bottom of the screen.
 * { message, title?, icon?, tone?: 'default'|'success'|'error', actionLabel?, onAction?, onPress?, duration? }
 */
export function showToast(options) {
  emit('toast:show', typeof options === 'string' ? { message: options } : options);
}

/** Show a themed dialog. Same shape as Alert.alert: { title, message, buttons }. */
export function showDialog(options) {
  emit('dialog:show', options);
}

/** Promise-based confirm: resolves true when the confirm button is pressed. */
export function confirmDialog({ title, message, confirmLabel = 'OK', cancelLabel = 'Cancel', destructive = false }) {
  return new Promise((resolve) => {
    showDialog({
      title,
      message,
      buttons: [
        { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
      ],
      onDismiss: () => resolve(false),
    });
  });
}

/**
 * The department gate: a task with unfinished predecessors was being finished (the server answered 409 gate_open).
 * Resolves to the reason typed, or null when the person chose Not yet. `blocking` is [{ code?, name|title }].
 */
export function askGate(blocking = []) {
  return new Promise((resolve) => emit('gate:ask', { blocking, resolve }));
}

/** Open quick add from anywhere: { text?, defaults? } (a chat message, shared text, a voice note...). */
export function openQuickAdd(payload = {}) {
  emit('quickadd:open', payload);
}

/** Open the templates sheet from anywhere: { business_id? }. */
export function openTemplates(payload = {}) {
  emit('templates:open', payload);
}

/** Open the keyboard shortcuts window (and its editor). */
export function openShortcuts() {
  emit('shortcuts:open');
}

/** Open the command palette (Ctrl or Cmd + K). */
export function openPalette() {
  emit('palette:open');
}

/** Open focus mode from anywhere: { todo? } (a to-do to work on). */
export function openFocus(payload = {}) {
  emit('focus:open', payload);
}

/** Open "pick for me": { candidates } (the open to-dos it may choose from). */
export function openRoulette(payload = {}) {
  emit('roulette:open', payload);
}
