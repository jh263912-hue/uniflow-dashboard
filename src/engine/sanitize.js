/**
 * XSS prevention, URL scheme allowlisting, and safe DOM construction helpers.
 */

const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;

/**
 * Escapes HTML special characters for safe text rendering.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

/**
 * Validates and normalizes an external URL, allowing only `http:` and `https:`.
 * Rejects `javascript:`, `data:`, `vbscript:`, protocol-relative, and malformed URLs.
 * Returns normalized URL string on success, or empty string `""` if rejected.
 * @param {unknown} url
 * @returns {string}
 */
export function sanitizeUrl(url) {
  if (typeof url !== 'string') return '';
  const cleaned = url.replace(CONTROL_CHARS_RE, '').trim();
  if (!cleaned) return '';

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    if (!parsed.hostname) {
      return '';
    }
    return parsed.href;
  } catch {
    return '';
  }
}

/**
 * Removes all child nodes from a DOM element safely.
 * @param {Element|null|undefined} node
 */
export function clearElement(node) {
  if (!node) return;
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function appendChildSafe(parent, child) {
  if (child === null || child === undefined || child === false) return;
  if (Array.isArray(child)) {
    for (const nested of child) {
      appendChildSafe(parent, nested);
    }
    return;
  }
  if (typeof Node !== 'undefined' && child instanceof Node) {
    parent.appendChild(child);
    return;
  }
  parent.appendChild(document.createTextNode(String(child)));
}

const BOOLEAN_PROPS = new Set([
  'disabled',
  'checked',
  'selected',
  'readOnly',
  'required',
  'multiple',
  'hidden'
]);

/**
 * Creates a DOM element safely without using `innerHTML` or inline JS attributes.
 * Automatically sanitizes `<a href>` and enforces `rel="noopener noreferrer"` when `target="_blank"`.
 * @param {string} tag
 * @param {Record<string, any>} [attrs={}]
 * @param {any} [children=[]]
 * @returns {HTMLElement}
 */
export function el(tag, attrs = {}, children = []) {
  const element = document.createElement(tag);
  const normalizedTag = tag.toLowerCase();

  if (attrs && typeof attrs === 'object') {
    for (const [key, val] of Object.entries(attrs)) {
      if (val === null || val === undefined || val === false) continue;

      if (key === 'innerHTML' || key === 'outerHTML') {
        continue;
      }
      if (key === 'className' || key === 'class') {
        element.className = String(val);
        continue;
      }
      if (key === 'text' || key === 'textContent') {
        element.textContent = String(val);
        continue;
      }
      if (key === 'style') {
        if (typeof val === 'string') {
          element.setAttribute('style', val);
        } else if (typeof val === 'object') {
          Object.assign(element.style, val);
        }
        continue;
      }
      if (key === 'dataset' && typeof val === 'object') {
        for (const [dKey, dVal] of Object.entries(val)) {
          if (dVal !== undefined && dVal !== null) {
            element.dataset[dKey] = String(dVal);
          }
        }
        continue;
      }
      if (key === 'on' && typeof val === 'object') {
        for (const [evt, handler] of Object.entries(val)) {
          if (typeof handler === 'function') {
            element.addEventListener(evt, handler);
          }
        }
        continue;
      }
      if (key.startsWith('on') && typeof val === 'function') {
        element.addEventListener(key.slice(2).toLowerCase(), val);
        continue;
      }
      if (key.startsWith('on') && typeof val === 'string') {
        // Never attach inline JS handler strings
        continue;
      }
      if (BOOLEAN_PROPS.has(key)) {
        element[key] = Boolean(val);
        continue;
      }
      if (key === 'value') {
        element.value = String(val);
        continue;
      }
      if (normalizedTag === 'a' && key === 'href') {
        const safeHref = sanitizeUrl(String(val));
        if (safeHref) {
          element.setAttribute('href', safeHref);
        }
        continue;
      }
      if (val === true) {
        element.setAttribute(key, '');
      } else {
        element.setAttribute(key, String(val));
      }
    }

    if (normalizedTag === 'a' && attrs.target === '_blank') {
      const existingRel = String(element.getAttribute('rel') || '')
        .split(/\s+/)
        .filter(Boolean);
      const relSet = new Set(existingRel.map((t) => t.toLowerCase()));
      relSet.add('noopener');
      relSet.add('noreferrer');
      element.setAttribute('rel', Array.from(relSet).join(' '));
    }
  }

  appendChildSafe(element, children);
  return element;
}
