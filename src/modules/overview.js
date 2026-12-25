import { daysUntilLocalDate, formatLocalShortDate, toLocalDateKey } from '../engine/dates.js';
import { calculateOverallGpa } from '../engine/formulaParser.js';
import { clearElement, el } from '../engine/sanitize.js';
import { closeModal, confirmAction, openModal } from '../ui/modal.js';
import { showToast } from '../ui/toast.js';

const PRIORITY_COLORS = {
  alta: '#ef4444',
  media: '#f59e0b',
  baja: '#10b981'
};

let clockIntervalId = null;

function updateClockElements() {
  const now = new Date();
  const clockEl = document.getElementById('clock');
  const dateEl = document.getElementById('date-long');
  if (clockEl) {
    clockEl.textContent = now.toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit'
    });
  }
  if (dateEl) {
    dateEl.textContent = now.toLocaleDateString('es-ES', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }
}

export function openMilestonesModal(ctx) {
  const renderModalBody = () => {
    const state = ctx.getState();
    const milestones = [...(state.milestones || [])].sort((a, b) => a.date.localeCompare(b.date));

    const wrapper = el('div', { className: 'stacked-form' });

    const listContainer = el('div', { className: 'task-list' });
    if (milestones.length === 0) {
      listContainer.appendChild(
        el('p', {
          className: 'muted-small',
          style: { textAlign: 'center', padding: '1rem' },
          text: 'No hay hitos registrados. Añade tu próximo examen o entrega importante.'
        })
      );
    } else {
      milestones.forEach((ms) => {
        const diff = daysUntilLocalDate(ms.date);
        const statusText =
          diff === null
            ? ms.date
            : diff === 0
              ? '¡Hoy!'
              : diff > 0
                ? `En ${diff} día${diff === 1 ? '' : 's'}`
                : `Hace ${Math.abs(diff)} día${Math.abs(diff) === 1 ? '' : 's'}`;

        listContainer.appendChild(
          el('div', { className: 'tx-item', 'data-testid': `milestone-item-${ms.id}` }, [
            el('div', { className: 'tx-details' }, [
              el('span', { className: 'tx-title', text: ms.title }),
              el('span', { className: 'tx-cat', text: `${formatLocalShortDate(ms.date)} (${ms.date}) • ${statusText}` })
            ]),
            el('div', { className: 'tx-right' }, [
              el('button', {
                type: 'button',
                className: 'btn-icon',
                title: 'Editar hito',
                text: '✏️',
                onClick: () => openEditMilestoneForm(ms)
              }),
              el('button', {
                type: 'button',
                className: 'btn-icon btn-icon-danger',
                title: 'Eliminar hito',
                text: '🗑️',
                onClick: async () => {
                  const ok = await confirmAction({
                    title: 'Eliminar hito',
                    message: `¿Deseas eliminar el hito "${ms.title}"?`,
                    confirmText: 'Eliminar',
                    danger: true
                  });
                  if (!ok) return;
                  ctx.updateState((draft) => {
                    draft.milestones = (draft.milestones || []).filter((item) => item.id !== ms.id);
                  });
                  showToast('Hito eliminado.', 'info');
                  openMilestonesModal(ctx);
                }
              })
            ])
          ])
        );
      });
    }

    const titleInput = el('input', {
      type: 'text',
      id: 'ms-new-title',
      'data-testid': 'milestone-title-input',
      placeholder: 'Ej: Exámenes Finales o Sustentación',
      required: true
    });
    const dateInput = el('input', {
      type: 'date',
      id: 'ms-new-date',
      'data-testid': 'milestone-date-input',
      value: toLocalDateKey(new Date()),
      required: true
    });

    const addForm = el('form', {
      className: 'settings-section stacked-form',
      'data-testid': 'milestone-add-form',
      onSubmit: (e) => {
        e.preventDefault();
        const title = titleInput.value.trim();
        const date = dateInput.value.trim();
        if (!title || !date) {
          showToast('Completa el título y la fecha del hito.', 'warning');
          return;
        }
        ctx.updateState((draft) => {
          draft.milestones = draft.milestones || [];
          draft.milestones.push({
            id: `ms-${Date.now()}`,
            title,
            date
          });
        });
        showToast('Hito añadido correctamente.', 'success');
        openMilestonesModal(ctx);
      }
    }, [
      el('h4', { className: 'settings-section-title', text: '+ Añadir Nuevo Hito' }),
      el('div', { className: 'form-grid-2' }, [
        el('div', {}, [el('label', { className: 'form-label', for: 'ms-new-title', text: 'Título' }), titleInput]),
        el('div', {}, [el('label', { className: 'form-label', for: 'ms-new-date', text: 'Fecha' }), dateInput])
      ]),
      el('button', {
        type: 'submit',
        className: 'btn-primary',
        'data-testid': 'milestone-save-btn',
        text: 'Guardar Hito'
      })
    ]);

    wrapper.appendChild(listContainer);
    wrapper.appendChild(addForm);
    wrapper.appendChild(
      el('div', { className: 'modal-actions' }, [
        el('button', { type: 'button', className: 'btn-secondary', text: 'Cerrar', onClick: closeModal })
      ])
    );

    openModal({
      title: 'Gestionar Hitos Académicos',
      content: wrapper,
      size: 'lg'
    });
  };

  const openEditMilestoneForm = (ms) => {
    const titleInput = el('input', { type: 'text', value: ms.title, required: true });
    const dateInput = el('input', { type: 'date', value: ms.date, required: true });

    const form = el('form', {
      className: 'stacked-form',
      onSubmit: (e) => {
        e.preventDefault();
        const title = titleInput.value.trim();
        const date = dateInput.value.trim();
        if (!title || !date) return;
        ctx.updateState((draft) => {
          const target = (draft.milestones || []).find((m) => m.id === ms.id);
          if (target) {
            target.title = title;
            target.date = date;
          }
        });
        showToast('Hito actualizado.', 'success');
        openMilestonesModal(ctx);
      }
    }, [
      el('div', {}, [el('label', { className: 'form-label', text: 'Título del Hito' }), titleInput]),
      el('div', {}, [el('label', { className: 'form-label', text: 'Fecha' }), dateInput]),
      el('div', { className: 'modal-actions' }, [
        el('button', { type: 'button', className: 'btn-secondary', text: 'Volver', onClick: () => openMilestonesModal(ctx) }),
        el('button', { type: 'submit', className: 'btn-primary', text: 'Guardar Cambios' })
      ])
    ]);

    openModal({ title: 'Editar Hito', content: form });
  };

  renderModalBody();
}

export function initOverview(ctx) {
  updateClockElements();
  if (!clockIntervalId) {
    clockIntervalId = setInterval(updateClockElements, 1000);
  }

  const manageMilestonesBtn = document.getElementById('manage-milestones-btn');
  if (manageMilestonesBtn) {
    manageMilestonesBtn.addEventListener('click', () => openMilestonesModal(ctx));
  }

  const gotoTasksBtn = document.getElementById('overview-goto-tasks-btn');
  if (gotoTasksBtn) {
    gotoTasksBtn.addEventListener('click', () => ctx.switchTab('tareas'));
  }

  const studyCard = document.getElementById('card-study-shortcut');
  if (studyCard) {
    studyCard.addEventListener('click', () => ctx.switchTab('estudio'));
    studyCard.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        ctx.switchTab('estudio');
      }
    });
  }

  const coursesCard = document.getElementById('card-courses-shortcut');
  if (coursesCard) {
    coursesCard.addEventListener('click', () => ctx.switchTab('promedios'));
    coursesCard.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        ctx.switchTab('promedios');
      }
    });
  }
}

export function renderOverview(ctx) {
  const state = ctx.getState();
  const profile = state.profile || {};

  // Greeting & Institution meta
  const greetingEl = document.getElementById('overview-greeting');
  if (greetingEl) {
    greetingEl.textContent = `Hola de nuevo, ${profile.studentName || 'Estudiante'}.`;
  }
  const instPill = document.getElementById('overview-institution-pill');
  if (instPill) {
    instPill.textContent = `${profile.institution || 'Mi Universidad'} • ${profile.termLabel || 'Ciclo Actual'}`;
  }

  // Upcoming milestone countdown (local timezone)
  const upcomingMilestones = (state.milestones || [])
    .map((m) => ({ ...m, diffDays: daysUntilLocalDate(m.date) }))
    .filter((m) => m.diffDays !== null && m.diffDays >= 0)
    .sort((a, b) => a.diffDays - b.diffDays);

  const milestoneNameEl = document.getElementById('milestone-name');
  const milestoneDateEl = document.getElementById('milestone-date-label');
  const countdownEl = document.getElementById('countdown');

  if (upcomingMilestones.length > 0) {
    const next = upcomingMilestones[0];
    if (milestoneNameEl) milestoneNameEl.textContent = next.title;
    if (milestoneDateEl) milestoneDateEl.textContent = `Fecha programada: ${formatLocalShortDate(next.date)} (${next.date})`;
    if (countdownEl) {
      countdownEl.textContent =
        next.diffDays === 0 ? '¡Hoy!' : `${next.diffDays} día${next.diffDays === 1 ? '' : 's'}`;
    }
  } else {
    if (milestoneNameEl) milestoneNameEl.textContent = 'Sin hitos próximos';
    if (milestoneDateEl) {
      milestoneDateEl.textContent = 'Añade exámenes o entregas clave con "Gestionar Hitos".';
    }
    if (countdownEl) countdownEl.textContent = '-- días';
  }

  // Quick stats
  const tasks = state.tasks || [];
  const pendingTasks = tasks.filter((t) => !t.completed);
  const urgentTasks = pendingTasks.filter((t) => t.priority === 'alta');

  const statPendientes = document.getElementById('stat-pendientes');
  if (statPendientes) statPendientes.textContent = String(pendingTasks.length);
  const statUrgentes = document.getElementById('stat-urgentes');
  if (statUrgentes) statUrgentes.textContent = String(urgentTasks.length);

  const coursesCountEl = document.getElementById('stat-courses-count');
  if (coursesCountEl) coursesCountEl.textContent = String((state.courses || []).length);

  const gpaResult = calculateOverallGpa(state.courses || [], profile);
  const quickGpaEl = document.getElementById('quick-gpa');
  if (quickGpaEl) {
    quickGpaEl.textContent = gpaResult.hasGrades && gpaResult.gpa !== null
      ? gpaResult.gpa.toFixed(2)
      : '--';
  }

  // Study today stats (local date)
  const todayKey = toLocalDateKey(new Date());
  const sessions = state.study?.sessions || [];
  const todayMinutes = sessions
    .filter((s) => toLocalDateKey(s.date) === todayKey)
    .reduce((sum, s) => sum + (Number(s.durationMinutes) || 0), 0);
  const todayHours = todayMinutes / 60;
  const dailyGoal = Number(state.study?.settings?.dailyGoalHours) || 4;
  const percent = Math.min(100, Math.round((todayHours / dailyGoal) * 100));

  const studyTodayEl = document.getElementById('stat-study-today-inicio');
  if (studyTodayEl) studyTodayEl.textContent = `${todayHours.toFixed(1)}h`;
  const studyGoalEl = document.getElementById('stat-study-goal-inicio');
  if (studyGoalEl) studyGoalEl.textContent = `${dailyGoal.toFixed(1)}h`;
  const studyPctEl = document.getElementById('stat-study-percent-inicio');
  if (studyPctEl) studyPctEl.textContent = `${percent}%`;

  // Upcoming tasks preview
  const previewEl = document.getElementById('inicio-tareas-preview');
  if (previewEl) {
    clearElement(previewEl);
    const courseMap = new Map((state.courses || []).map((c) => [c.id, c.name]));
    const sortedPending = [...pendingTasks]
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
      .slice(0, 4);

    if (sortedPending.length === 0) {
      previewEl.appendChild(
        el('p', {
          style: { color: 'var(--success)', fontWeight: '600', padding: '0.5rem 0' },
          text: '¡Todo al día! No tienes tareas pendientes.'
        })
      );
    } else {
      sortedPending.forEach((t) => {
        const courseLabel = t.courseId === 'general' ? 'General' : courseMap.get(t.courseId) || 'General';
        const dueDateText = formatLocalShortDate(t.dueDate) || 'Sin fecha';
        previewEl.appendChild(
          el('div', {
            className: 'task-item',
            style: { borderLeftColor: PRIORITY_COLORS[t.priority] || 'var(--gold-primary)' }
          }, [
            el('div', { className: 'task-item-top' }, [
              el('div', { style: { fontWeight: '600' }, text: t.text }),
              el('button', {
                type: 'button',
                className: 'btn-icon',
                title: 'Marcar como completada',
                text: '✔️',
                onClick: () => {
                  ctx.updateState((draft) => {
                    const target = (draft.tasks || []).find((item) => item.id === t.id);
                    if (target) target.completed = true;
                  });
                  showToast('Tarea completada.', 'success');
                }
              })
            ]),
            el('div', { className: 'task-item-meta' }, [
              el('span', { text: `📚 ${courseLabel}` }),
              el('span', { text: `📅 ${dueDateText}` })
            ])
          ])
        );
      });
    }
  }
}
