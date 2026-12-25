import { clearElement, el } from '../engine/sanitize.js';

let activeOnClose = null;
let keydownBound = false;

function ensureGlobalListeners() {
  if (keydownBound) return;
  keydownBound = true;

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const modal = document.getElementById('app-modal');
      if (modal && !modal.hidden) {
        closeModal();
      }
    }
  });
}

/**
 * Opens the shared accessible modal dialog.
 * @param {{ title: string, content: Node|Array<Node>, size?: 'md'|'lg', onClose?: () => void }} options
 */
export function openModal({ title, content, size = 'md', onClose = null }) {
  ensureGlobalListeners();
  const overlay = document.getElementById('app-modal');
  const dialog = document.getElementById('app-modal-dialog');
  const titleEl = document.getElementById('app-modal-title');
  const bodyEl = document.getElementById('app-modal-body');
  const closeBtn = document.getElementById('app-modal-close');

  if (!overlay || !dialog || !titleEl || !bodyEl) return;

  activeOnClose = typeof onClose === 'function' ? onClose : null;
  titleEl.textContent = String(title || '');
  dialog.className = size === 'lg' ? 'modal-content modal-lg' : 'modal-content';

  clearElement(bodyEl);
  if (Array.isArray(content)) {
    content.forEach((node) => {
      if (node) bodyEl.appendChild(node);
    });
  } else if (content instanceof Node) {
    bodyEl.appendChild(content);
  } else if (content !== null && content !== undefined) {
    bodyEl.appendChild(document.createTextNode(String(content)));
  }

  overlay.onclick = (e) => {
    if (e.target === overlay) {
      closeModal();
    }
  };

  if (closeBtn) {
    closeBtn.onclick = () => closeModal();
  }

  overlay.hidden = false;
  const focusable = bodyEl.querySelector('input, select, textarea, button');
  if (focusable) {
    setTimeout(() => focusable.focus(), 10);
  }
}

/**
 * Closes the active modal dialog.
 */
export function closeModal() {
  const overlay = document.getElementById('app-modal');
  const bodyEl = document.getElementById('app-modal-body');
  if (!overlay) return;

  overlay.hidden = true;
  if (bodyEl) clearElement(bodyEl);

  const cb = activeOnClose;
  activeOnClose = null;
  if (cb) cb();
}

/**
 * Opens an accessible in-app confirmation modal replacing `window.confirm()`.
 * @param {{ title?: string, message: string, confirmText?: string, cancelText?: string, danger?: boolean }} options
 * @returns {Promise<boolean>}
 */
export function confirmAction({
  title = 'Confirmar acción',
  message,
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  danger = false
}) {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (value) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(value);
    };

    const content = el('div', { className: 'confirm-dialog' }, [
      el('p', {
        style: { color: 'var(--text-muted)', lineHeight: '1.55', marginBottom: '1.25rem' },
        text: String(message || '')
      }),
      el('div', { className: 'modal-actions' }, [
        el('button', {
          type: 'button',
          className: 'btn-secondary',
          'data-testid': 'modal-cancel-btn',
          text: cancelText,
          onClick: () => settle(false)
        }),
        el('button', {
          type: 'button',
          className: danger ? 'btn-danger' : 'btn-primary',
          'data-testid': 'modal-confirm-btn',
          text: confirmText,
          onClick: () => settle(true)
        })
      ])
    ]);

    openModal({
      title,
      content,
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      }
    });
  });
}
