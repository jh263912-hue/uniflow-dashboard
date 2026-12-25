import { formatLocalShortDate, toLocalDateKey } from '../engine/dates.js';
import { clearElement, el } from '../engine/sanitize.js';
import { closeModal, confirmAction, openModal } from '../ui/modal.js';
import { showToast } from '../ui/toast.js';

const PRIORITY_META = {
  alta: { label: 'Alta', color: '#ef4444' },
  media: { label: 'Media', color: '#f59e0b' },
  baja: { label: 'Baja', color: '#10b981' }
};

function toDatetimeLocalValue(isoOrStr) {
  if (typeof isoOrStr === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(isoOrStr)) {
    return isoOrStr.slice(0, 16);
  }
  const key = toLocalDateKey(isoOrStr || new Date());
  return `${key}T18:00`;
}

function populateTaskCourseSelects(state) {
  const courses = state.courses || [];

  const formSelect = document.getElementById('t-course');
  if (formSelect) {
    const prev = formSelect.value;
    clearElement(formSelect);
    formSelect.appendChild(el('option', { value: 'general', text: 'General' }));
    courses.forEach((c) => {
      formSelect.appendChild(el('option', { value: c.id, text: `${c.code} • ${c.name}` }));
    });
    if (prev && (prev === 'general' || courses.some((c) => c.id === prev))) {
      formSelect.value = prev;
    } else {
      formSelect.value = 'general';
    }
  }

  const filterSelect = document.getElementById('t-filter-course');
  if (filterSelect) {
    const prevFilter = filterSelect.value || 'all';
    clearElement(filterSelect);
    filterSelect.appendChild(el('option', { value: 'all', text: 'Todos los cursos' }));
    filterSelect.appendChild(el('option', { value: 'general', text: 'General' }));
    courses.forEach((c) => {
      filterSelect.appendChild(el('option', { value: c.id, text: c.name }));
    });
    if (
      prevFilter === 'all' ||
      prevFilter === 'general' ||
      courses.some((c) => c.id === prevFilter)
    ) {
      filterSelect.value = prevFilter;
    } else {
      filterSelect.value = 'all';
    }
  }
}

function openEditTaskModal(ctx, task) {
  const state = ctx.getState();
  const courses = state.courses || [];

  const nameInput = el('input', {
    type: 'text',
    id: 'edit-task-text',
    'data-testid': 'edit-task-text-input',
    value: task.text,
    required: true
  });
  const prioritySelect = el(
    'select',
    { id: 'edit-task-priority', className: 'custom-select' },
    [
      el('option', { value: 'alta', selected: task.priority === 'alta', text: '🔴 Alta' }),
      el('option', { value: 'media', selected: task.priority === 'media', text: '🟡 Media' }),
      el('option', { value: 'baja', selected: task.priority === 'baja', text: '🟢 Baja' })
    ]
  );
  const courseSelect = el(
    'select',
    { id: 'edit-task-course', className: 'custom-select' },
    [
      el('option', { value: 'general', selected: task.courseId === 'general', text: 'General' }),
      ...courses.map((c) =>
        el('option', {
          value: c.id,
          selected: task.courseId === c.id,
          text: `${c.code} • ${c.name}`
        })
      )
    ]
  );
  const dateInput = el('input', {
    type: 'datetime-local',
    id: 'edit-task-date',
    value: toDatetimeLocalValue(task.dueDate),
    required: true
  });

  const form = el('form', {
    className: 'stacked-form',
    'data-testid': 'edit-task-form',
    onSubmit: (e) => {
      e.preventDefault();
      const text = nameInput.value.trim();
      if (!text) {
        showToast('El nombre de la tarea no puede estar vacío.', 'warning');
        return;
      }
      ctx.updateState((draft) => {
        const target = (draft.tasks || []).find((t) => t.id === task.id);
        if (target) {
          target.text = text;
          target.priority = prioritySelect.value;
          target.courseId = courseSelect.value;
          target.dueDate = dateInput.value || target.dueDate;
        }
      });
      closeModal();
      showToast('Tarea actualizada.', 'success');
    }
  }, [
    el('div', {}, [el('label', { className: 'form-label', for: 'edit-task-text', text: 'Descripción' }), nameInput]),
    el('div', { className: 'form-grid-3' }, [
      el('div', {}, [el('label', { className: 'form-label', for: 'edit-task-priority', text: 'Prioridad' }), prioritySelect]),
      el('div', {}, [el('label', { className: 'form-label', for: 'edit-task-course', text: 'Curso' }), courseSelect]),
      el('div', {}, [el('label', { className: 'form-label', for: 'edit-task-date', text: 'Fecha Límite' }), dateInput])
    ]),
    el('div', { className: 'modal-actions' }, [
      el('button', { type: 'button', className: 'btn-secondary', text: 'Cancelar', onClick: closeModal }),
      el('button', { type: 'submit', className: 'btn-primary', 'data-testid': 'edit-task-save-btn', text: 'Guardar Cambios' })
    ])
  ]);

  openModal({ title: 'Editar Tarea', content: form });
}

export function initTasks(ctx) {
  const form = document.getElementById('task-form');
  const dateInput = document.getElementById('t-date');
  if (dateInput && !dateInput.value) {
    dateInput.value = `${toLocalDateKey(new Date())}T20:00`;
  }

  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameEl = document.getElementById('t-name');
      const prioEl = document.getElementById('t-priority');
      const courseEl = document.getElementById('t-course');
      const dueEl = document.getElementById('t-date');

      const text = nameEl ? nameEl.value.trim() : '';
      if (!text) {
        showToast('Escribe el nombre de la tarea.', 'warning');
        return;
      }

      const priority = prioEl ? prioEl.value : 'media';
      const courseId = courseEl ? courseEl.value : 'general';
      const dueDate = dueEl && dueEl.value ? dueEl.value : `${toLocalDateKey(new Date())}T20:00`;

      ctx.updateState((draft) => {
        draft.tasks = draft.tasks || [];
        draft.tasks.unshift({
          id: Date.now(),
          text,
          priority,
          courseId,
          dueDate,
          completed: false
        });
      });

      if (nameEl) nameEl.value = '';
      if (prioEl) prioEl.value = 'media';
      showToast('Tarea añadida.', 'success');
    });
  }

  const filterCourse = document.getElementById('t-filter-course');
  if (filterCourse) {
    filterCourse.addEventListener('change', () => renderTasks(ctx));
  }
  const filterStatus = document.getElementById('t-filter-status');
  if (filterStatus) {
    filterStatus.addEventListener('change', () => renderTasks(ctx));
  }
}

export function renderTasks(ctx) {
  const state = ctx.getState();
  populateTaskCourseSelects(state);

  const listEl = document.getElementById('full-task-list');
  if (!listEl) return;

  const courseFilter = document.getElementById('t-filter-course')?.value || 'all';
  const statusFilter = document.getElementById('t-filter-status')?.value || 'all';
  const courseMap = new Map((state.courses || []).map((c) => [c.id, c]));

  const tasks = (state.tasks || []).filter((t) => {
    const matchCourse = courseFilter === 'all' || t.courseId === courseFilter;
    const matchStatus =
      statusFilter === 'all' ||
      (statusFilter === 'pending' && !t.completed) ||
      (statusFilter === 'completed' && t.completed);
    return matchCourse && matchStatus;
  });

  clearElement(listEl);

  if (tasks.length === 0) {
    listEl.appendChild(
      el('div', {
        className: 'glass-panel',
        style: { textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' },
        text: 'No hay tareas que coincidan con el filtro actual.'
      })
    );
    return;
  }

  tasks.forEach((t) => {
    const prio = PRIORITY_META[t.priority] || PRIORITY_META.media;
    const courseObj = t.courseId === 'general' ? null : courseMap.get(t.courseId);
    const courseLabel = courseObj ? `${courseObj.icon || '📚'} ${courseObj.name}` : '📚 General';
    const dateLabel = formatLocalShortDate(t.dueDate) || 'Sin fecha';

    const item = el('div', {
      className: `task-item ${t.completed ? 'completed' : ''}`,
      'data-testid': `task-item-${t.id}`,
      style: { borderLeftColor: prio.color }
    }, [
      el('div', { className: 'task-item-top' }, [
        el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, [
          el('h4', { style: { fontSize: '0.98rem' }, text: t.text }),
          el('span', {
            className: 'priority-badge',
            style: { background: `${prio.color}26`, color: prio.color, border: `1px solid ${prio.color}66` },
            text: prio.label
          })
        ]),
        el('div', { className: 'task-item-actions' }, [
          el('button', {
            type: 'button',
            className: 'btn-study-task',
            title: 'Estudiar esta tarea en Task Mode',
            text: '⏱️ Estudiar',
            onClick: () => {
              if (typeof ctx.startStudyOnTask === 'function') {
                ctx.startStudyOnTask(t.id);
              }
            }
          }),
          el('button', {
            type: 'button',
            className: 'btn-icon',
            title: t.completed ? 'Marcar pendiente' : 'Marcar completada',
            'data-testid': `toggle-task-${t.id}`,
            text: t.completed ? '⭕' : '✔️',
            onClick: () => {
              ctx.updateState((draft) => {
                const target = (draft.tasks || []).find((item) => item.id === t.id);
                if (target) target.completed = !target.completed;
              });
            }
          }),
          el('button', {
            type: 'button',
            className: 'btn-icon',
            title: 'Editar tarea',
            'data-testid': `edit-task-${t.id}`,
            text: '✏️',
            onClick: () => openEditTaskModal(ctx, t)
          }),
          el('button', {
            type: 'button',
            className: 'btn-icon btn-icon-danger',
            title: 'Eliminar tarea',
            'data-testid': `delete-task-${t.id}`,
            text: '🗑️',
            onClick: async () => {
              const ok = await confirmAction({
                title: 'Eliminar tarea',
                message: `¿Seguro que deseas eliminar "${t.text}"?`,
                confirmText: 'Eliminar',
                danger: true
              });
              if (!ok) return;
              ctx.updateState((draft) => {
                draft.tasks = (draft.tasks || []).filter((item) => item.id !== t.id);
              });
              showToast('Tarea eliminada.', 'info');
            }
          })
        ])
      ]),
      el('div', { className: 'task-item-meta' }, [
        el('span', { text: courseLabel }),
        el('span', { text: `📅 Vence: ${dateLabel}` })
      ])
    ]);

    listEl.appendChild(item);
  });
}
