import { describe, expect, it, vi } from 'vitest';
import { clearElement, el, escapeHtml, sanitizeUrl } from '../src/engine/sanitize.js';

describe('sanitize — escapeHtml', () => {
  it('escapes HTML tags, quotes, ampersands, and XSS payloads', () => {
    const payload = `<script>alert("xss" & '1')</script><img src=x onerror=alert(1)>`;
    const escaped = escapeHtml(payload);
    expect(escaped).toBe(
      '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;1&#39;)&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;'
    );
    expect(escaped).not.toContain('<');
    expect(escaped).not.toContain('>');
  });

  it('handles null, undefined, and numbers cleanly', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(42)).toBe('42');
  });
});

describe('sanitize — sanitizeUrl', () => {
  it('allows valid http and https URLs and normalizes whitespace', () => {
    expect(sanitizeUrl('  https://example.com/path?q=1  ')).toBe('https://example.com/path?q=1');
    expect(sanitizeUrl('http://localhost:4173/test')).toBe('http://localhost:4173/test');
  });

  it.each([
    ['javascript scheme', 'javascript:alert(1)'],
    ['uppercase javascript scheme', 'JaVaScRiPt:alert(document.cookie)'],
    ['control-char obfuscated javascript', 'java\tscript:alert(1)'],
    ['data uri', 'data:text/html,<script>alert(1)</script>'],
    ['vbscript uri', 'vbscript:msgbox(1)'],
    ['file uri', 'file:///etc/passwd'],
    ['protocol-relative', '//evil.example/payload.js'],
    ['relative path', '/local/path'],
    ['malformed url', 'not a valid url'],
    ['empty string', '   '],
    ['non-string', 12345]
  ])('rejects unsafe or malformed URL (%s)', (_label, badUrl) => {
    expect(sanitizeUrl(badUrl)).toBe('');
  });
});

describe('sanitize — el() & clearElement()', () => {
  it('blocks innerHTML, outerHTML, and string on* attributes while safely setting text', () => {
    const node = el(
      'div',
      {
        className: 'card',
        innerHTML: '<img src=x onerror=alert(1)>',
        outerHTML: '<b>hacked</b>',
        onclick: 'alert(1)',
        onmouseover: 'alert(2)',
        textContent: '<script>alert(3)</script>'
      },
      [' & child']
    );

    expect(node.className).toBe('card');
    expect(node.getAttribute('onclick')).toBeNull();
    expect(node.getAttribute('onmouseover')).toBeNull();
    expect(node.querySelector('script')).toBeNull();
    expect(node.querySelector('img')).toBeNull();
    expect(node.textContent).toBe('<script>alert(3)</script> & child');
  });

  it('enforces rel="noopener noreferrer" on target="_blank" links and strips unsafe hrefs', () => {
    const safeLink = el(
      'a',
      {
        href: 'https://scholar.google.com/',
        target: '_blank',
        rel: 'external'
      },
      ['Scholar']
    );

    expect(safeLink.getAttribute('href')).toBe('https://scholar.google.com/');
    expect(safeLink.getAttribute('target')).toBe('_blank');
    const relTokens = safeLink.getAttribute('rel').split(/\s+/);
    expect(relTokens).toContain('noopener');
    expect(relTokens).toContain('noreferrer');
    expect(relTokens).toContain('external');

    const unsafeLink = el('a', {
      href: 'javascript:alert(1)',
      target: '_blank'
    });
    expect(unsafeLink.getAttribute('href')).toBeNull();
    expect(unsafeLink.getAttribute('rel')).toContain('noopener');
    expect(unsafeLink.getAttribute('rel')).toContain('noreferrer');
  });

  it('binds function event listeners via on* and on:{}, sets dataset/style/boolean props, and clears children', () => {
    const onClickFn = vi.fn();
    const onInputFn = vi.fn();

    const btn = el(
      'button',
      {
        type: 'button',
        disabled: false,
        dataset: { courseId: 'c-1' },
        style: { color: 'gold' },
        onClick: onClickFn,
        on: { input: onInputFn }
      },
      [el('span', { text: 'Guardar' })]
    );

    expect(btn.dataset.courseId).toBe('c-1');
    expect(btn.style.color).toBe('gold');
    expect(btn.disabled).toBe(false);

    btn.click();
    btn.dispatchEvent(new Event('input'));
    expect(onClickFn).toHaveBeenCalledTimes(1);
    expect(onInputFn).toHaveBeenCalledTimes(1);

    clearElement(btn);
    expect(btn.childNodes.length).toBe(0);
  });
});
