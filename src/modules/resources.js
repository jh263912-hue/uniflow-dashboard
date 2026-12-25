import { clearElement, el, sanitizeUrl } from '../engine/sanitize.js';
import { closeModal, confirmAction, openModal } from '../ui/modal.js';
import { showToast } from '../ui/toast.js';

function openResourceModal(ctx, existing = null) {
  const titleInput = el('input', {
    type: 'text',
    id: 'res-title-input',
    'data-testid': 'resource-title-input',
    value: existing?.title || '',
    placeholder: 'Ej: Biblioteca Virtual o Notion de Apuntes',
    required: true
  });
  const urlInput = el('input', {
    type: 'url',
    id: 'res-url-input',
    'data-testid': 'resource-url-input',
    value: existing?.url || '',
    placeholder: 'https://...',
    required: true
  });
  const descInput = el('input', {
    type: 'text',
    id: 'res-desc-input',
    'data-testid': 'resource-desc-input',
    value: existing?.description || '',
    placeholder: 'Breve descripción del recurso...'
  });
  const accentInput = el('input', {
    type: 'color',
    id: 'res-accent-input',
    value: existing?.accent || '#d4af37'
  });

  const form = el('form', {
    className: 'stacked-form',
    'data-testid': 'resource-form',
    noValidate: true,
    onSubmit: (e) => {
      e.preventDefault();
      const title = titleInput.value.trim();
      const rawUrl = urlInput.value.trim();
      const description = descInput.value.trim();
      const accent = accentInput.value || '#d4af37';

      if (!title) {
        showToast('Ingresa un título para el recurso.', 'warning');
        return;
      }

      const safeUrl = sanitizeUrl(rawUrl);
      if (!safeUrl) {
        showToast('URL inválida. Solo se permiten enlaces seguros http:// o https://.', 'error');
        return;
      }

      ctx.updateState((draft) => {
        draft.resources = draft.resources || [];
        if (existing) {
          const target = draft.resources.find((r) => r.id === existing.id);
          if (target) {
            target.title = title;
            target.url = safeUrl;
            target.description = description;
            target.accent = accent;
          }
        } else {
          draft.resources.push({
            id: `res-${Date.now()}`,
            title,
            description,
            url: safeUrl,
            accent
          });
        }
      });

      closeModal();
      showToast(existing ? 'Recurso actualizado.' : 'Recurso añadido.', 'success');
    }
  }, [
    el('div', {}, [el('label', { className: 'form-label', for: 'res-title-input', text: 'Título' }), titleInput]),
    el('div', {}, [el('label', { className: 'form-label', for: 'res-url-input', text: 'Enlace (https://)' }), urlInput]),
    el('div', { className: 'form-grid-2' }, [
      el('div', {}, [el('label', { className: 'form-label', for: 'res-desc-input', text: 'Descripción' }), descInput]),
      el('div', {}, [el('label', { className: 'form-label', for: 'res-accent-input', text: 'Color' }), accentInput])
    ]),
    el('div', { className: 'modal-actions' }, [
      el('button', { type: 'button', className: 'btn-secondary', text: 'Cancelar', onClick: closeModal }),
      el('button', { type: 'submit', className: 'btn-primary', 'data-testid': 'resource-save-btn', text: 'Guardar Recurso' })
    ])
  ]);

  openModal({
    title: existing ? 'Editar Recurso' : 'Añadir Recurso Académico',
    content: form
  });
}

function downloadCornellTemplate(state) {
  const courseSelect = document.getElementById('cornell-course');
  const topicInput = document.getElementById('cornell-topic');

  const courseName = courseSelect ? courseSelect.value : 'General';
  const topic = (topicInput ? topicInput.value.trim() : '') || 'Apuntes de clase';
  const dateStr = new Date().toLocaleDateString('es-ES', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  const cleanFilePart = (str) =>
    str
      .replace(/[^A-Za-z0-9_\-\u00C0-\u024F]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'apunte';

  const filename = `${cleanFilePart(courseName)}_${cleanFilePart(topic)}.md`;
  const template = `# ${topic}

**Curso:** ${courseName}
**Institución:** ${state.profile?.institution || 'Mi Universidad'}
**Fecha:** ${dateStr}
**Método:** Cornell

---

## Notas de Clase

| Preguntas / Claves | Apuntes |
|-------------------|---------|
| ¿...?             |         |
| ¿...?             |         |
| ¿...?             |         |

---

## Resumen

`;

  const blob = new Blob([template], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Plantilla "${filename}" descargada.`, 'success');
}

export function initResources(ctx) {
  const addBtn = document.getElementById('add-resource-btn');
  if (addBtn) {
    addBtn.addEventListener('click', () => openResourceModal(ctx));
  }

  const cornellBtn = document.getElementById('generate-cornell-btn');
  if (cornellBtn) {
    cornellBtn.addEventListener('click', () => downloadCornellTemplate(ctx.getState()));
  }
}

export function renderResources(ctx) {
  const state = ctx.getState();

  // Populate Cornell course selector dynamically
  const cornellSelect = document.getElementById('cornell-course');
  if (cornellSelect) {
    const prev = cornellSelect.value;
    clearElement(cornellSelect);
    (state.courses || []).forEach((c) => {
      cornellSelect.appendChild(el('option', { value: c.name, text: `${c.code} • ${c.name}` }));
    });
    cornellSelect.appendChild(el('option', { value: 'General', text: 'General' }));
    if (prev && Array.from(cornellSelect.options).some((opt) => opt.value === prev)) {
      cornellSelect.value = prev;
    }
  }

  const grid = document.getElementById('resources-grid');
  if (!grid) return;
  clearElement(grid);

  const resources = state.resources || [];
  if (resources.length === 0) {
    grid.appendChild(
      el('div', {
        className: 'glass-panel',
        style: { gridColumn: '1 / -1', textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' },
        text: 'No tienes enlaces guardados aún. Pulsa "+ Añadir Recurso" para agregar portales, bibliotecas o herramientas.'
      })
    );
    return;
  }

  resources.forEach((res) => {
    const safeUrl = sanitizeUrl(res.url);
    if (!safeUrl) return;

    const card = el('div', {
      className: 'shortcut',
      'data-testid': `resource-card-${res.id}`,
      style: { borderTop: `3px solid ${res.accent || 'var(--gold-primary)'}` }
    }, [
      el('a', {
        href: safeUrl,
        target: '_blank',
        rel: 'noopener noreferrer',
        className: 'shortcut-link'
      }, [
        el('span', { className: 'shortcut-title', text: res.title }),
        el('span', { className: 'shortcut-desc', text: res.description || 'Abrir enlace externo' }),
        el('span', { className: 'shortcut-url', text: safeUrl })
      ]),
      el('div', { className: 'shortcut-actions' }, [
        el('button', {
          type: 'button',
          className: 'btn-icon',
          title: 'Editar recurso',
          'data-testid': `edit-resource-${res.id}`,
          text: '✏️',
          onClick: () => openResourceModal(ctx, res)
        }),
        el('button', {
          type: 'button',
          className: 'btn-icon btn-icon-danger',
          title: 'Eliminar recurso',
          'data-testid': `delete-resource-${res.id}`,
          text: '🗑️',
          onClick: async () => {
            const ok = await confirmAction({
              title: 'Eliminar recurso',
              message: `¿Eliminar el acceso directo "${res.title}"?`,
              confirmText: 'Eliminar',
              danger: true
            });
            if (!ok) return;
            ctx.updateState((draft) => {
              draft.resources = (draft.resources || []).filter((item) => item.id !== res.id);
            });
            showToast('Recurso eliminado.', 'info');
          }
        })
      ])
    ]);

    grid.appendChild(card);
  });
}
