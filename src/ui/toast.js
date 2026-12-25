import { el } from '../engine/sanitize.js';

const TYPE_ICONS = {
  success: '✅',
  error: '❌',
  warning: '⚠️',
  info: 'ℹ️'
};

/**
 * Displays a non-blocking toast notification.
 * @param {string} message
 * @param {'info'|'success'|'warning'|'error'} [type='info']
 * @param {number} [durationMs=3500]
 */
export function showToast(message, type = 'info', durationMs = 3500) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const safeType = TYPE_ICONS[type] ? type : 'info';
  const toastEl = el('div', {
    className: `toast-item toast-${safeType}`,
    role: 'status',
    'data-testid': 'toast-item'
  }, [
    el('span', { text: `${TYPE_ICONS[safeType]} ${String(message || '')}` }),
    el('button', {
      type: 'button',
      className: 'modal-close',
      'aria-label': 'Cerrar notificación',
      text: '✖',
      onClick: () => toastEl.remove()
    })
  ]);

  container.appendChild(toastEl);

  if (durationMs > 0) {
    setTimeout(() => {
      if (toastEl.parentNode) {
        toastEl.remove();
      }
    }, durationMs);
  }
}
