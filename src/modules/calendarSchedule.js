import { formatLocalShortDate, parseLocalDateKey, toLocalDateKey } from '../engine/dates.js';
import { clearElement, el } from '../engine/sanitize.js';
import { closeModal, confirmAction, openModal } from '../ui/modal.js';
import { showToast } from '../ui/toast.js';

const WEEK_DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const CAL_DAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const PRIORITY_COLORS = {
  alta: '#ef4444',
  media: '#f59e0b',
  baja: '#10b981'
};

let currentYear = new Date().getFullYear();
let currentMonth = new Date().getMonth();

function openScheduleSlotModal(ctx, existingCourseId = null, existingSlot = null) {
  const state = ctx.getState();
  const courses = state.courses || [];

  if (courses.length === 0) {
    showToast('Primero crea al menos un curso en "Mis Promedios" o Personalizar.', 'warning');
    return;
  }

  const courseSelect = el(
    'select',
    { id: 'slot-course', className: 'custom-select', 'data-testid': 'slot-course-select' },
    courses.map((c) =>
      el('option', {
        value: c.id,
        selected: existingCourseId ? c.id === existingCourseId : false,
        text: `${c.code} • ${c.name}`
      })
    )
  );

  const daySelect = el(
    'select',
    { id: 'slot-day', className: 'custom-select', 'data-testid': 'slot-day-select' },
    WEEK_DAYS.map((d) =>
      el('option', {
        value: d,
        selected: existingSlot ? existingSlot.day === d : d === 'Lunes',
        text: d
      })
    )
  );

  const startInput = el('input', {
    type: 'time',
    id: 'slot-start',
    'data-testid': 'slot-start-input',
    value: existingSlot?.startTime || '08:00',
    required: true
  });
  const endInput = el('input', {
    type: 'time',
    id: 'slot-end',
    'data-testid': 'slot-end-input',
    value: existingSlot?.endTime || '10:00',
    required: true
  });
  const typeInput = el('input', {
    type: 'text',
    id: 'slot-type',
    'data-testid': 'slot-type-input',
    value: existingSlot?.type || 'Teoría',
    placeholder: 'Ej: Teoría, Práctica, Laboratorio'
  });
  const roomInput = el('input', {
    type: 'text',
    id: 'slot-room',
    'data-testid': 'slot-room-input',
    value: existingSlot?.room || '',
    placeholder: 'Ej: Aula A-101 o Virtual'
  });

  const form = el('form', {
    className: 'stacked-form',
    'data-testid': 'schedule-slot-form',
    onSubmit: (e) => {
      e.preventDefault();
      const courseId = courseSelect.value;
      const day = daySelect.value;
      const startTime = startInput.value;
      const endTime = endInput.value;
      const type = typeInput.value.trim() || 'Teoría';
      const room = roomInput.value.trim() || 'Por definir';

      if (!startTime || !endTime || endTime <= startTime) {
        showToast('La hora de fin debe ser posterior a la hora de inicio.', 'warning');
        return;
      }

      ctx.updateState((draft) => {
        if (existingSlot && existingCourseId) {
          const oldCourse = (draft.courses || []).find((c) => c.id === existingCourseId);
          if (oldCourse) {
            oldCourse.schedule = (oldCourse.schedule || []).filter((s) => s.id !== existingSlot.id);
          }
        }
        const targetCourse = (draft.courses || []).find((c) => c.id === courseId);
        if (targetCourse) {
          targetCourse.schedule = targetCourse.schedule || [];
          targetCourse.schedule.push({
            id: existingSlot?.id || `sch-${Date.now()}`,
            day,
            startTime,
            endTime,
            type,
            room
          });
        }
      });

      closeModal();
      showToast(existingSlot ? 'Bloque horario actualizado.' : 'Bloque horario añadido.', 'success');
    }
  }, [
    el('div', {}, [el('label', { className: 'form-label', for: 'slot-course', text: 'Curso' }), courseSelect]),
    el('div', { className: 'form-grid-3' }, [
      el('div', {}, [el('label', { className: 'form-label', for: 'slot-day', text: 'Día' }), daySelect]),
      el('div', {}, [el('label', { className: 'form-label', for: 'slot-start', text: 'Inicio' }), startInput]),
      el('div', {}, [el('label', { className: 'form-label', for: 'slot-end', text: 'Fin' }), endInput])
    ]),
    el('div', { className: 'form-grid-2' }, [
      el('div', {}, [el('label', { className: 'form-label', for: 'slot-type', text: 'Tipo de sesión' }), typeInput]),
      el('div', {}, [el('label', { className: 'form-label', for: 'slot-room', text: 'Aula / Enlace' }), roomInput])
    ]),
    el('div', { className: 'modal-actions' }, [
      el('button', { type: 'button', className: 'btn-secondary', text: 'Cancelar', onClick: closeModal }),
      el('button', { type: 'submit', className: 'btn-primary', 'data-testid': 'slot-save-btn', text: 'Guardar Bloque' })
    ])
  ]);

  openModal({
    title: existingSlot ? 'Editar Bloque de Horario' : 'Añadir Bloque de Horario',
    content: form
  });
}

function openEventFormModal(ctx, defaultDateKey = null, existingEvent = null) {
  const dateInput = el('input', {
    type: 'date',
    id: 'cal-ev-date',
    'data-testid': 'cal-event-date-input',
    value: existingEvent?.date || defaultDateKey || toLocalDateKey(new Date()),
    required: true
  });
  const titleInput = el('input', {
    type: 'text',
    id: 'cal-ev-title',
    'data-testid': 'cal-event-title-input',
    value: existingEvent?.title || '',
    placeholder: 'Ej: Reunión de equipo, Exposición...',
    required: true
  });
  const categorySelect = el(
    'select',
    { id: 'cal-ev-category', className: 'custom-select' },
    [
      el('option', { value: 'personal', selected: existingEvent?.category === 'personal', text: 'Personal' }),
      el('option', { value: 'academic', selected: existingEvent?.category === 'academic', text: 'Académico' })
    ]
  );
  const colorSelect = el(
    'select',
    { id: 'cal-ev-color', className: 'custom-select' },
    [
      { value: '#d4af37', label: 'Dorado (Importante)' },
      { value: '#ef4444', label: 'Rojo (Examen / Crítico)' },
      { value: '#10b981', label: 'Verde (Académico / Normal)' },
      { value: '#38bdf8', label: 'Azul (Reuniones)' }
    ].map((opt) =>
      el('option', {
        value: opt.value,
        selected: existingEvent ? existingEvent.color === opt.value : opt.value === '#d4af37',
        text: opt.label
      })
    )
  );

  const form = el('form', {
    className: 'stacked-form',
    'data-testid': 'calendar-event-form',
    onSubmit: (e) => {
      e.preventDefault();
      const title = titleInput.value.trim();
      const date = dateInput.value.trim();
      if (!title || !date) {
        showToast('Completa el título y la fecha del evento.', 'warning');
        return;
      }

      ctx.updateState((draft) => {
        draft.calendarEvents = draft.calendarEvents || [];
        if (existingEvent) {
          const target = draft.calendarEvents.find((ev) => ev.id === existingEvent.id);
          if (target) {
            target.title = title;
            target.date = date;
            target.category = categorySelect.value;
            target.color = colorSelect.value;
          }
        } else {
          draft.calendarEvents.push({
            id: `ce-${Date.now()}`,
            title,
            date,
            category: categorySelect.value,
            color: colorSelect.value
          });
        }
      });

      closeModal();
      showToast(existingEvent ? 'Evento actualizado.' : 'Evento guardado en el calendario.', 'success');
    }
  }, [
    el('div', {}, [el('label', { className: 'form-label', for: 'cal-ev-title', text: 'Título del Evento' }), titleInput]),
    el('div', { className: 'form-grid-3' }, [
      el('div', {}, [el('label', { className: 'form-label', for: 'cal-ev-date', text: 'Fecha' }), dateInput]),
      el('div', {}, [el('label', { className: 'form-label', for: 'cal-ev-category', text: 'Tipo' }), categorySelect]),
      el('div', {}, [el('label', { className: 'form-label', for: 'cal-ev-color', text: 'Color' }), colorSelect])
    ]),
    el('div', { className: 'modal-actions' }, [
      el('button', { type: 'button', className: 'btn-secondary', text: 'Cancelar', onClick: closeModal }),
      el('button', { type: 'submit', className: 'btn-primary', 'data-testid': 'cal-event-save-btn', text: 'Guardar Evento' })
    ])
  ]);

  openModal({
    title: existingEvent ? 'Editar Evento' : 'Añadir Evento al Calendario',
    content: form
  });
}

function openDayDetailsModal(ctx, dateKey) {
  const state = ctx.getState();
  const parsed = parseLocalDateKey(dateKey) || new Date();
  const formattedTitle = parsed
    .toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    .toUpperCase();

  const dayMilestones = (state.milestones || []).filter((m) => m.date === dateKey);
  const dayTasks = (state.tasks || []).filter((t) => toLocalDateKey(t.dueDate) === dateKey);
  const dayEvents = (state.calendarEvents || []).filter((ev) => ev.date === dateKey);
  const courseMap = new Map((state.courses || []).map((c) => [c.id, c.name]));

  const container = el('div', { className: 'stacked-form' });

  if (dayMilestones.length > 0) {
    container.appendChild(el('h4', { className: 'settings-section-title', text: 'Hitos Académicos' }));
    dayMilestones.forEach((ms) => {
      container.appendChild(
        el('div', { className: 'tx-item', style: { borderLeft: '3px solid var(--danger)' } }, [
          el('div', { className: 'tx-details' }, [
            el('span', { className: 'tx-title', text: `🏁 ${ms.title}` }),
            el('span', { className: 'tx-cat', text: 'Hito configurado' })
          ])
        ])
      );
    });
  }

  if (dayTasks.length > 0) {
    container.appendChild(el('h4', { className: 'settings-section-title', text: 'Tareas Programadas' }));
    dayTasks.forEach((t) => {
      const cName = t.courseId === 'general' ? 'General' : courseMap.get(t.courseId) || 'General';
      container.appendChild(
        el('div', {
          className: 'tx-item',
          style: { borderLeft: `3px solid ${PRIORITY_COLORS[t.priority] || 'var(--gold-primary)'}` }
        }, [
          el('div', { className: 'tx-details' }, [
            el('span', { className: 'tx-title', text: `📝 ${t.text}` }),
            el('span', { className: 'tx-cat', text: `${cName} • Prioridad ${t.priority}` })
          ])
        ])
      );
    });
  }

  if (dayEvents.length > 0) {
    container.appendChild(el('h4', { className: 'settings-section-title', text: 'Eventos del Calendario' }));
    dayEvents.forEach((ev) => {
      container.appendChild(
        el('div', {
          className: 'tx-item',
          style: { borderLeft: `3px solid ${ev.color || 'var(--gold-primary)'}` }
        }, [
          el('div', { className: 'tx-details' }, [
            el('span', { className: 'tx-title', text: ev.title }),
            el('span', { className: 'tx-cat', text: ev.category === 'academic' ? 'Académico' : 'Personal' })
          ]),
          el('div', { className: 'tx-right' }, [
            el('button', {
              type: 'button',
              className: 'btn-icon',
              title: 'Editar evento',
              text: '✏️',
              onClick: () => openEventFormModal(ctx, dateKey, ev)
            }),
            el('button', {
              type: 'button',
              className: 'btn-icon btn-icon-danger',
              title: 'Eliminar evento',
              text: '🗑️',
              onClick: async () => {
                const ok = await confirmAction({
                  title: 'Eliminar evento',
                  message: `¿Eliminar el evento "${ev.title}"?`,
                  confirmText: 'Eliminar',
                  danger: true
                });
                if (!ok) return;
                ctx.updateState((draft) => {
                  draft.calendarEvents = (draft.calendarEvents || []).filter((item) => item.id !== ev.id);
                });
                showToast('Evento eliminado.', 'info');
                openDayDetailsModal(ctx, dateKey);
              }
            })
          ])
        ])
      );
    });
  }

  if (dayMilestones.length === 0 && dayTasks.length === 0 && dayEvents.length === 0) {
    container.appendChild(
      el('p', {
        className: 'muted-small',
        style: { textAlign: 'center', padding: '1.5rem 0' },
        text: 'No hay actividades registradas para este día.'
      })
    );
  }

  container.appendChild(
    el('div', { className: 'modal-actions' }, [
      el('button', {
        type: 'button',
        className: 'btn-primary',
        'data-testid': 'day-add-event-btn',
        text: '+ Añadir Evento Aquí',
        onClick: () => openEventFormModal(ctx, dateKey)
      }),
      el('button', { type: 'button', className: 'btn-secondary', text: 'Cerrar', onClick: closeModal })
    ])
  );

  openModal({
    title: formattedTitle,
    content: container
  });
}

function renderSchedule(ctx) {
  const state = ctx.getState();
  const courses = state.courses || [];

  const termLabelEl = document.getElementById('schedule-term-label');
  if (termLabelEl) termLabelEl.textContent = state.profile?.termLabel || 'Ciclo Actual';
  const badgeEl = document.getElementById('schedule-courses-badge');
  if (badgeEl) badgeEl.textContent = `${courses.length} Curso${courses.length === 1 ? '' : 's'}`;

  const tbody = document.getElementById('schedule-table-body');
  if (tbody) {
    clearElement(tbody);

    // Collect all slots across all courses and group by unique startTime-endTime sorted chronologically
    const allSlots = [];
    courses.forEach((course) => {
      (course.schedule || []).forEach((slot) => {
        allSlots.push({ course, slot });
      });
    });

    const uniqueRanges = Array.from(
      new Set(allSlots.map(({ slot }) => `${slot.startTime}|${slot.endTime}`))
    )
      .map((key) => {
        const [startTime, endTime] = key.split('|');
        return { startTime, endTime, key };
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime));

    if (uniqueRanges.length === 0) {
      tbody.appendChild(
        el('tr', {}, [
          el('td', {
            colSpan: 8,
            style: { padding: '2rem', color: 'var(--text-muted)', textAlign: 'center' },
            text: 'No hay bloques horarios registrados aún. Usa "+ Añadir Bloque de Horario" para organizar tu semana.'
          })
        ])
      );
    } else {
      uniqueRanges.forEach((range) => {
        const rowCells = [el('td', { text: `${range.startTime} - ${range.endTime}` })];

        WEEK_DAYS.forEach((dayName) => {
          const matching = allSlots.filter(
            ({ slot }) =>
              slot.day === dayName &&
              slot.startTime === range.startTime &&
              slot.endTime === range.endTime
          );

          if (matching.length === 0) {
            rowCells.push(el('td', {}, [el('span', { style: { color: 'var(--text-subtle)' }, text: '—' })]));
          } else {
            rowCells.push(
              el(
                'td',
                {},
                matching.map(({ course, slot }) =>
                  el('div', {
                    className: 'schedule-slot-card',
                    style: { borderLeft: `3px solid ${course.color || 'var(--gold-primary)'}` },
                    'data-testid': `schedule-slot-${slot.id}`
                  }, [
                    el('div', {
                      className: 'schedule-slot-title',
                      text: `${course.icon || '📚'} ${course.name}`
                    }),
                    el('div', {
                      className: 'schedule-slot-meta',
                      text: `${slot.type || 'Teoría'} • ${slot.room || course.room || 'Por definir'}`
                    }),
                    el('div', { className: 'schedule-slot-actions' }, [
                      el('button', {
                        type: 'button',
                        title: 'Editar bloque',
                        text: '✏️',
                        onClick: () => openScheduleSlotModal(ctx, course.id, slot)
                      }),
                      el('button', {
                        type: 'button',
                        title: 'Eliminar bloque',
                        text: '🗑️',
                        onClick: async () => {
                          const ok = await confirmAction({
                            title: 'Eliminar bloque horario',
                            message: `¿Eliminar ${course.name} (${slot.day} ${slot.startTime}-${slot.endTime})?`,
                            confirmText: 'Eliminar',
                            danger: true
                          });
                          if (!ok) return;
                          ctx.updateState((draft) => {
                            const target = (draft.courses || []).find((c) => c.id === course.id);
                            if (target) {
                              target.schedule = (target.schedule || []).filter((s) => s.id !== slot.id);
                            }
                          });
                          showToast('Bloque horario eliminado.', 'info');
                        }
                      })
                    ])
                  ])
                )
              )
            );
          }
        });

        tbody.appendChild(el('tr', {}, rowCells));
      });
    }
  }

  // Course detail cards
  const detailsContainer = document.getElementById('schedule-courses-detail');
  if (detailsContainer) {
    clearElement(detailsContainer);
    if (courses.length === 0) {
      detailsContainer.appendChild(
        el('p', { className: 'muted-small', text: 'Agrega cursos desde "Mis Promedios" para ver su ficha de docente y aula.' })
      );
    } else {
      courses.forEach((course) => {
        const sortedSlots = [...(course.schedule || [])].sort(
          (a, b) => WEEK_DAYS.indexOf(a.day) - WEEK_DAYS.indexOf(b.day) || a.startTime.localeCompare(b.startTime)
        );
        const scheduleSummary = sortedSlots.length
          ? sortedSlots.map((s) => `${s.day.slice(0, 3)} ${s.startTime}-${s.endTime}`).join(' | ')
          : 'Sin horario asignado';

        detailsContainer.appendChild(
          el('div', {
            className: 'schedule-course-detail-card',
            style: { borderLeft: `3px solid ${course.color || 'var(--gold-primary)'}` }
          }, [
            el('strong', {
              style: { color: course.color || 'var(--gold-champagne)' },
              text: `${course.code} • ${course.name}`
            }),
            el('div', {
              style: { color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '4px' },
              text: scheduleSummary
            }),
            el('div', {
              style: { color: 'var(--text-subtle)', fontSize: '0.73rem', marginTop: '2px' },
              text: `Aula: ${course.room || 'Por definir'} • ${course.professor || 'Docente por asignar'}`
            })
          ])
        );
      });
    }
  }
}

function renderCalendarGrid(ctx) {
  const state = ctx.getState();
  const grid = document.getElementById('calendar-grid');
  const monthYearEl = document.getElementById('calendar-month-year');
  if (!grid || !monthYearEl) return;

  const displayDate = new Date(currentYear, currentMonth, 1);
  monthYearEl.textContent = displayDate
    .toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })
    .toUpperCase();

  clearElement(grid);

  CAL_DAYS_SHORT.forEach((label) => {
    grid.appendChild(el('div', { className: 'cal-header', text: label }));
  });

  const startOffset = new Date(currentYear, currentMonth, 1).getDay();
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const todayKey = toLocalDateKey(new Date());

  for (let i = 0; i < startOffset; i++) {
    grid.appendChild(el('div', { 'aria-hidden': 'true' }));
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const isToday = dateKey === todayKey;

    const dayMilestones = (state.milestones || []).filter((m) => m.date === dateKey);
    const dayEvents = (state.calendarEvents || []).filter((ev) => ev.date === dateKey);
    const dayTasks = (state.tasks || []).filter((t) => toLocalDateKey(t.dueDate) === dateKey);
    const hasCritical = dayEvents.some((ev) => ev.color === '#ef4444' || ev.color === 'var(--danger)') || dayMilestones.length > 0;

    const children = [el('span', { className: 'day-num', text: String(day) })];

    dayMilestones.forEach((ms) => {
      children.push(
        el('div', {
          className: 'cal-event-item',
          style: { borderLeftColor: 'var(--danger)', background: 'rgba(239, 68, 68, 0.14)' },
          text: `🏁 ${ms.title}`
        })
      );
    });

    dayEvents.slice(0, 2).forEach((ev) => {
      children.push(
        el('div', {
          className: 'cal-event-item',
          style: { borderLeftColor: ev.color || 'var(--gold-primary)' },
          text: ev.title
        })
      );
    });

    if (dayEvents.length > 2) {
      children.push(
        el('div', {
          style: { fontSize: '0.62rem', color: 'var(--accent)', textAlign: 'center' },
          text: `+${dayEvents.length - 2} más`
        })
      );
    }

    dayTasks.slice(0, 1).forEach((t) => {
      children.push(
        el('div', {
          className: 'cal-event-item',
          style: {
            background: `${PRIORITY_COLORS[t.priority] || '#d4af37'}26`,
            color: PRIORITY_COLORS[t.priority] || 'var(--text-main)',
            borderLeftColor: PRIORITY_COLORS[t.priority] || 'var(--gold-primary)'
          },
          text: `📝 ${t.text}`
        })
      );
    });

    const cell = el('button', {
      type: 'button',
      className: `cal-day ${isToday ? 'today' : ''} ${hasCritical ? 'exam-day' : ''}`,
      'data-date': dateKey,
      'data-testid': `cal-day-${dateKey}`,
      'aria-label': `Ver actividades del ${formatLocalShortDate(dateKey)}`,
      onClick: () => openDayDetailsModal(ctx, dateKey)
    }, children);

    grid.appendChild(cell);
  }
}

export function initCalendarSchedule(ctx) {
  const addSlotBtn = document.getElementById('add-schedule-slot-btn');
  if (addSlotBtn) {
    addSlotBtn.addEventListener('click', () => openScheduleSlotModal(ctx));
  }

  const addEventBtn = document.getElementById('add-calendar-event-btn');
  if (addEventBtn) {
    addEventBtn.addEventListener('click', () => openEventFormModal(ctx));
  }

  const prevBtn = document.getElementById('cal-prev-btn');
  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      currentMonth--;
      if (currentMonth < 0) {
        currentMonth = 11;
        currentYear--;
      }
      renderCalendarGrid(ctx);
    });
  }

  const nextBtn = document.getElementById('cal-next-btn');
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      currentMonth++;
      if (currentMonth > 11) {
        currentMonth = 0;
        currentYear++;
      }
      renderCalendarGrid(ctx);
    });
  }

  const todayBtn = document.getElementById('cal-today-btn');
  if (todayBtn) {
    todayBtn.addEventListener('click', () => {
      const now = new Date();
      currentYear = now.getFullYear();
      currentMonth = now.getMonth();
      renderCalendarGrid(ctx);
    });
  }
}

export function renderCalendarSchedule(ctx) {
  renderSchedule(ctx);
  renderCalendarGrid(ctx);
}
