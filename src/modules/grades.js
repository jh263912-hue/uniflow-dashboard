import {
  calculateCourseResult,
  calculateOverallGpa,
  renameFormulaVariable,
  validateFormula
} from '../engine/formulaParser.js';
import { clearElement, el } from '../engine/sanitize.js';
import { closeModal, confirmAction, openModal } from '../ui/modal.js';
import { showToast } from '../ui/toast.js';

const FORMULA_HELPERS = [
  { label: 'AVG()', insert: 'AVG(' },
  { label: 'DROP_LOWEST()', insert: 'DROP_LOWEST(' },
  { label: 'SUM()', insert: 'SUM(' },
  { label: 'MIN()', insert: 'MIN(' },
  { label: 'MAX()', insert: 'MAX(' },
  { label: 'ROUND()', insert: 'ROUND(' }
];

function openCourseMetadataModal(ctx, existingCourse = null) {
  const codeInput = el('input', {
    type: 'text',
    id: 'course-code-input',
    'data-testid': 'course-code-input',
    value: existingCourse?.code || '',
    placeholder: 'Ej: MAT-201',
    required: true
  });
  const nameInput = el('input', {
    type: 'text',
    id: 'course-name-input',
    'data-testid': 'course-name-input',
    value: existingCourse?.name || '',
    placeholder: 'Ej: Estadística Aplicada',
    required: true
  });
  const creditsInput = el('input', {
    type: 'number',
    id: 'course-credits-input',
    'data-testid': 'course-credits-input',
    min: '0',
    max: '30',
    step: '0.5',
    value: existingCourse ? String(existingCourse.credits) : '4',
    required: true
  });
  const iconInput = el('input', {
    type: 'text',
    id: 'course-icon-input',
    'data-testid': 'course-icon-input',
    value: existingCourse?.icon || '📚',
    maxLength: 8
  });
  const colorInput = el('input', {
    type: 'color',
    id: 'course-color-input',
    value: existingCourse?.color || '#d4af37'
  });
  const profInput = el('input', {
    type: 'text',
    id: 'course-prof-input',
    'data-testid': 'course-prof-input',
    value: existingCourse?.professor || '',
    placeholder: 'Nombre del docente (opcional)'
  });
  const roomInput = el('input', {
    type: 'text',
    id: 'course-room-input',
    'data-testid': 'course-room-input',
    value: existingCourse?.room || '',
    placeholder: 'Ej: Aula B-101 / Virtual'
  });

  const form = el('form', {
    className: 'stacked-form',
    'data-testid': 'course-metadata-form',
    onSubmit: (e) => {
      e.preventDefault();
      const code = codeInput.value.trim();
      const name = nameInput.value.trim();
      const credits = Number(creditsInput.value);
      const icon = iconInput.value.trim() || '📚';
      const color = colorInput.value || '#d4af37';
      const professor = profInput.value.trim() || 'Docente por asignar';
      const room = roomInput.value.trim() || 'Por definir';

      if (!code || !name || !Number.isFinite(credits) || credits < 0) {
        showToast('Completa código, nombre y créditos válidos.', 'warning');
        return;
      }

      ctx.updateState((draft) => {
        draft.courses = draft.courses || [];
        if (existingCourse) {
          const target = draft.courses.find((c) => c.id === existingCourse.id);
          if (target) {
            target.code = code;
            target.name = name;
            target.credits = credits;
            target.icon = icon;
            target.color = color;
            target.professor = professor;
            target.room = room;
          }
          // Sync courseName on study sessions
          (draft.study?.sessions || []).forEach((s) => {
            if (s.courseId === existingCourse.id) s.courseName = name;
          });
        } else {
          const newId = `c-${Date.now()}`;
          draft.courses.push({
            id: newId,
            code,
            name,
            credits,
            color,
            icon,
            professor,
            room,
            formulaMode: 'weighted',
            customFormula: '(PC1 * 0.30) + (PAR * 0.35) + (FIN * 0.35)',
            evaluations: [
              { id: `${newId}-ev-1`, code: 'PC1', label: 'Práctica 1', weight: 30, score: null },
              { id: `${newId}-ev-2`, code: 'PAR', label: 'Examen Parcial', weight: 35, score: null },
              { id: `${newId}-ev-3`, code: 'FIN', label: 'Examen Final', weight: 35, score: null }
            ],
            schedule: []
          });
        }
      });

      closeModal();
      showToast(existingCourse ? 'Curso actualizado.' : `Curso "${name}" creado.`, 'success');
    }
  }, [
    el('div', { className: 'form-grid-3' }, [
      el('div', {}, [el('label', { className: 'form-label', for: 'course-code-input', text: 'Código' }), codeInput]),
      el('div', {}, [el('label', { className: 'form-label', for: 'course-credits-input', text: 'Créditos' }), creditsInput]),
      el('div', {}, [el('label', { className: 'form-label', for: 'course-icon-input', text: 'Ícono' }), iconInput])
    ]),
    el('div', {}, [el('label', { className: 'form-label', for: 'course-name-input', text: 'Nombre del Curso' }), nameInput]),
    el('div', { className: 'form-grid-3' }, [
      el('div', {}, [el('label', { className: 'form-label', for: 'course-prof-input', text: 'Docente' }), profInput]),
      el('div', {}, [el('label', { className: 'form-label', for: 'course-room-input', text: 'Aula' }), roomInput]),
      el('div', {}, [el('label', { className: 'form-label', for: 'course-color-input', text: 'Color' }), colorInput])
    ]),
    el('div', { className: 'modal-actions' }, [
      el('button', { type: 'button', className: 'btn-secondary', text: 'Cancelar', onClick: closeModal }),
      el('button', { type: 'submit', className: 'btn-primary', 'data-testid': 'course-save-btn', text: 'Guardar Curso' })
    ])
  ]);

  openModal({
    title: existingCourse ? `Editar Curso: ${existingCourse.name}` : 'Crear Nuevo Curso',
    content: form
  });
}

function openEvaluationsAndFormulaModal(ctx, courseId) {
  const state = ctx.getState();
  const sourceCourse = (state.courses || []).find((c) => c.id === courseId);
  if (!sourceCourse) return;

  // Work on a local editable draft until user clicks Guardar
  let draftMode = sourceCourse.formulaMode === 'custom' ? 'custom' : 'weighted';
  let draftFormula = sourceCourse.customFormula || '';
  let draftEvals = (sourceCourse.evaluations || []).map((ev) => ({ ...ev }));

  const wrapper = el('div', { className: 'stacked-form', 'data-testid': 'formula-editor-modal' });

  // Formula mode selector
  const modeWeightedBtn = el('button', {
    type: 'button',
    className: `study-mode-btn ${draftMode === 'weighted' ? 'active' : ''}`,
    'data-testid': 'formula-mode-weighted',
    text: '⚖️ Por Pesos (%)'
  });
  const modeCustomBtn = el('button', {
    type: 'button',
    className: `study-mode-btn ${draftMode === 'custom' ? 'active' : ''}`,
    'data-testid': 'formula-mode-custom',
    text: '📐 Fórmula Personalizada'
  });

  const formulaInput = el('textarea', {
    rows: 2,
    id: 'custom-formula-input',
    'data-testid': 'custom-formula-input',
    value: draftFormula,
    placeholder: 'Ej: (DROP_LOWEST(PC1, PC2, PC3) * 0.40) + (PAR * 0.30) + (FIN * 0.30)'
  });

  const validationBox = el('div', {
    className: 'formula-status',
    'data-testid': 'formula-validation-status'
  });

  const evalListContainer = el('div', { className: 'eval-editor-list' });
  const chipsContainer = el('div', { className: 'formula-chips-row' });
  const customBox = el('div', { className: 'formula-editor-box' });

  const refreshValidation = () => {
    draftFormula = formulaInput.value;
    const codes = draftEvals.map((ev) => ev.code).filter(Boolean);
    const check = validateFormula(draftFormula, codes);
    if (check.valid) {
      validationBox.className = 'formula-status valid';
      validationBox.textContent = `✅ Fórmula válida. Variables usadas: ${check.referencedCodes.join(', ') || 'ninguna'}`;
    } else {
      validationBox.className = 'formula-status error';
      validationBox.textContent = `⚠️ ${check.error || 'Fórmula inválida'}`;
    }
    return check;
  };

  const insertToken = (snippet) => {
    const start = formulaInput.selectionStart ?? formulaInput.value.length;
    const end = formulaInput.selectionEnd ?? formulaInput.value.length;
    const current = formulaInput.value;
    formulaInput.value = current.slice(0, start) + snippet + current.slice(end);
    formulaInput.focus();
    formulaInput.setSelectionRange(start + snippet.length, start + snippet.length);
    refreshValidation();
  };

  const renderVariableChips = () => {
    clearElement(chipsContainer);
    draftEvals.forEach((ev) => {
      if (!ev.code) return;
      chipsContainer.appendChild(
        el('button', {
          type: 'button',
          className: 'formula-chip',
          title: `Insertar variable ${ev.code}`,
          text: ev.code,
          onClick: () => insertToken(ev.code)
        })
      );
    });
    FORMULA_HELPERS.forEach((fn) => {
      chipsContainer.appendChild(
        el('button', {
          type: 'button',
          className: 'formula-chip',
          title: `Insertar ${fn.label}`,
          text: fn.label,
          onClick: () => insertToken(fn.insert)
        })
      );
    });
  };

  const renderEvalRows = () => {
    clearElement(evalListContainer);

    if (draftEvals.length === 0) {
      evalListContainer.appendChild(
        el('p', { className: 'muted-small', text: 'No hay evaluaciones. Añade al menos una.' })
      );
    }

    draftEvals.forEach((ev, idx) => {
      const codeInput = el('input', {
        type: 'text',
        value: ev.code,
        placeholder: 'Código',
        'data-testid': `eval-code-input-${idx}`,
        title: 'Código de variable para fórmula (ej: PC1, PAR)'
      });
      codeInput.addEventListener('change', () => {
        const sanitized = codeInput.value.trim().replace(/[^A-Za-z0-9_]/g, '').toUpperCase();
        const oldCode = ev.code;
        if (!sanitized) {
          codeInput.value = oldCode;
          showToast('El código solo puede tener letras, números y "_".', 'warning');
          return;
        }
        if (sanitized !== oldCode && draftEvals.some((other, oIdx) => oIdx !== idx && other.code.toUpperCase() === sanitized)) {
          codeInput.value = oldCode;
          showToast(`El código "${sanitized}" ya existe en este curso.`, 'warning');
          return;
        }
        ev.code = sanitized;
        codeInput.value = sanitized;
        if (oldCode && oldCode !== sanitized) {
          formulaInput.value = renameFormulaVariable(formulaInput.value, oldCode, sanitized);
          draftFormula = formulaInput.value;
        }
        renderVariableChips();
        refreshValidation();
      });

      const labelInput = el('input', {
        type: 'text',
        value: ev.label,
        placeholder: 'Nombre (ej: Práctica 1)',
        'data-testid': `eval-label-input-${idx}`
      });
      labelInput.addEventListener('input', () => {
        ev.label = labelInput.value;
      });

      const weightInput = el('input', {
        type: 'number',
        min: '0',
        max: '100',
        step: '0.5',
        value: String(ev.weight ?? 0),
        title: 'Peso (%)',
        'data-testid': `eval-weight-input-${idx}`
      });
      weightInput.addEventListener('input', () => {
        ev.weight = Math.max(0, Number(weightInput.value) || 0);
      });

      const deleteBtn = el('button', {
        type: 'button',
        className: 'btn-icon btn-icon-danger',
        title: 'Eliminar evaluación',
        'data-testid': `delete-eval-btn-${idx}`,
        text: '🗑️',
        onClick: () => {
          const check = validateFormula(formulaInput.value);
          const isReferenced =
            draftMode === 'custom' &&
            check.referencedCodes.includes(String(ev.code || '').toUpperCase());
          if (isReferenced) {
            showToast(
              `Atención: "${ev.code}" está referenciado en la fórmula personalizada; recuerda actualizarla.`,
              'warning',
              4500
            );
          }
          draftEvals = draftEvals.filter((_, i) => i !== idx);
          renderEvalRows();
          renderVariableChips();
          refreshValidation();
        }
      });

      evalListContainer.appendChild(
        el('div', { className: 'eval-editor-row' }, [codeInput, labelInput, weightInput, deleteBtn])
      );
    });
  };

  const syncModeUI = () => {
    modeWeightedBtn.classList.toggle('active', draftMode === 'weighted');
    modeCustomBtn.classList.toggle('active', draftMode === 'custom');
    customBox.hidden = draftMode !== 'custom';
    if (draftMode === 'custom') {
      refreshValidation();
    }
  };

  modeWeightedBtn.addEventListener('click', () => {
    draftMode = 'weighted';
    syncModeUI();
  });
  modeCustomBtn.addEventListener('click', () => {
    draftMode = 'custom';
    syncModeUI();
  });

  formulaInput.addEventListener('input', refreshValidation);

  customBox.appendChild(el('label', { className: 'form-label', for: 'custom-formula-input', text: 'Fórmula personalizada (funciones seguras: AVG, SUM, MIN, MAX, DROP_LOWEST, ROUND)' }));
  customBox.appendChild(formulaInput);
  customBox.appendChild(chipsContainer);
  customBox.appendChild(validationBox);

  const addEvalBtn = el('button', {
    type: 'button',
    className: 'btn-secondary btn-sm',
    'data-testid': 'add-evaluation-btn',
    text: '+ Añadir Evaluación',
    onClick: () => {
      let nextNum = draftEvals.length + 1;
      while (draftEvals.some((ev) => ev.code.toUpperCase() === `EV${nextNum}`)) {
        nextNum++;
      }
      draftEvals.push({
        id: `${courseId}-ev-${Date.now()}-${nextNum}`,
        code: `EV${nextNum}`,
        label: `Evaluación ${nextNum}`,
        weight: 0,
        score: null
      });
      renderEvalRows();
      renderVariableChips();
      refreshValidation();
    }
  });

  const saveBtn = el('button', {
    type: 'button',
    className: 'btn-primary',
    'data-testid': 'save-formula-evals-btn',
    text: 'Guardar Evaluaciones y Fórmula',
    onClick: () => {
      const cleanedEvals = draftEvals
        .map((ev, i) => ({
          ...ev,
          code: String(ev.code || `EV${i + 1}`).trim().replace(/[^A-Za-z0-9_]/g, '').toUpperCase() || `EV${i + 1}`,
          label: String(ev.label || `Evaluación ${i + 1}`).trim() || `Evaluación ${i + 1}`,
          weight: Math.max(0, Number(ev.weight) || 0)
        }));

      if (draftMode === 'custom') {
        const check = validateFormula(formulaInput.value, cleanedEvals.map((e) => e.code));
        if (!check.valid) {
          showToast(`No se puede guardar fórmula inválida: ${check.error}`, 'error');
          return;
        }
      }

      ctx.updateState((draft) => {
        const target = (draft.courses || []).find((c) => c.id === courseId);
        if (target) {
          target.formulaMode = draftMode;
          target.customFormula = formulaInput.value.trim();
          target.evaluations = cleanedEvals;
        }
      });

      closeModal();
      showToast('Evaluaciones y fórmula guardadas.', 'success');
    }
  });

  wrapper.appendChild(
    el('div', { className: 'study-mode-tabs' }, [modeWeightedBtn, modeCustomBtn])
  );
  wrapper.appendChild(
    el('div', { className: 'settings-section' }, [
      el('div', { className: 'section-header-row', style: { marginBottom: '8px' } }, [
        el('h4', { className: 'settings-section-title', style: { margin: 0 }, text: 'Componentes de Evaluación (Código • Nombre • Peso %)' }),
        addEvalBtn
      ]),
      evalListContainer
    ])
  );
  wrapper.appendChild(customBox);
  wrapper.appendChild(
    el('div', { className: 'modal-actions' }, [
      el('button', { type: 'button', className: 'btn-secondary', text: 'Cancelar', onClick: closeModal }),
      saveBtn
    ])
  );

  renderEvalRows();
  renderVariableChips();
  syncModeUI();

  openModal({
    title: `Evaluaciones y Fórmula • ${sourceCourse.name}`,
    content: wrapper,
    size: 'lg'
  });
}

export function initGrades(ctx) {
  const addCourseBtn = document.getElementById('add-course-btn');
  if (addCourseBtn) {
    addCourseBtn.addEventListener('click', () => openCourseMetadataModal(ctx));
  }

  const scaleBtn = document.getElementById('grades-scale-settings-btn');
  if (scaleBtn) {
    scaleBtn.addEventListener('click', () => {
      if (typeof ctx.openSettings === 'function') {
        ctx.openSettings();
      }
    });
  }
}

export function renderGrades(ctx) {
  const state = ctx.getState();
  const profile = state.profile || {};
  const courses = state.courses || [];

  const scaleMax = Number(profile.gradeScaleMax) || 20;
  const passingGrade = Number(profile.passingGrade) || 11;
  const gpaGoal = Number(profile.gpaGoal) || 14;

  const subtitleEl = document.getElementById('gpa-scale-subtitle');
  if (subtitleEl) {
    subtitleEl.textContent = `Escala 0 – ${scaleMax} • Aprobación: ${passingGrade.toFixed(1)}`;
  }

  const goalTargetEl = document.getElementById('gpa-goal-target');
  if (goalTargetEl) goalTargetEl.textContent = gpaGoal.toFixed(2);
  const goalHeadingEl = document.getElementById('gpa-goal-heading');
  if (goalHeadingEl) goalHeadingEl.textContent = `Objetivo: Promedio mayor o igual a ${gpaGoal.toFixed(2)}`;

  const gpaResult = calculateOverallGpa(courses, profile);
  const totalCreditsBadge = document.getElementById('total-credits-badge');
  if (totalCreditsBadge) {
    totalCreditsBadge.textContent = `Total ${gpaResult.totalCourseCredits} Créditos`;
  }

  const overallEl = document.getElementById('overall-gpa');
  if (overallEl) {
    overallEl.textContent =
      gpaResult.hasGrades && gpaResult.gpa !== null ? gpaResult.gpa.toFixed(2) : '--';
  }

  const overallFill = document.getElementById('overall-gpa-fill');
  if (overallFill) {
    const pct =
      gpaResult.hasGrades && gpaResult.gpa !== null
        ? Math.min(100, Math.max(0, (gpaResult.gpa / scaleMax) * 100))
        : 0;
    overallFill.style.width = `${pct}%`;
  }

  // Goal status message
  const goalStatusEl = document.getElementById('gpa-goal-status');
  const goalTextEl = document.getElementById('gpa-goal-text');
  if (goalStatusEl && goalTextEl) {
    if (courses.length === 0) {
      goalStatusEl.style.borderLeftColor = 'var(--text-muted)';
      goalTextEl.textContent = 'Agrega tus cursos para iniciar el cálculo de tu promedio ponderado.';
    } else if (!gpaResult.hasGrades || gpaResult.gpa === null) {
      goalStatusEl.style.borderLeftColor = 'var(--accent)';
      goalTextEl.textContent = 'Cursos listos. Ingresa tus primeras calificaciones para calcular tu PPG.';
    } else if (gpaResult.gpa >= gpaGoal) {
      goalStatusEl.style.borderLeftColor = 'var(--success)';
      goalTextEl.textContent = `✅ ¡Meta alcanzada! Tu promedio (${gpaResult.gpa.toFixed(2)}) cumple el objetivo de ${gpaGoal.toFixed(2)}.`;
    } else {
      goalStatusEl.style.borderLeftColor = 'var(--warning)';
      const diff = Math.max(0, gpaGoal - gpaResult.gpa);
      goalTextEl.textContent = `⚠️ Te faltan ${diff.toFixed(2)} puntos para alcanzar tu meta de ${gpaGoal.toFixed(2)}.`;
    }
  }

  // Live breakdown panel
  const breakdownEl = document.getElementById('gpa-live-breakdown');
  if (breakdownEl) {
    clearElement(breakdownEl);
    const gradedItems = gpaResult.breakdown.filter((b) => b.hasGrades && b.average !== null);
    if (gradedItems.length === 0) {
      breakdownEl.appendChild(
        el('span', {
          style: { color: 'var(--text-muted)' },
          text: '💡 Ingresa notas en al menos una evaluación de un curso para ver el desglose detallado.'
        })
      );
    } else {
      const linesWrap = el('div', {
        style: { display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }
      });
      gradedItems.forEach((item) => {
        linesWrap.appendChild(
          el('div', {
            style: {
              display: 'flex',
              justifyContent: 'space-between',
              padding: '3px 0',
              borderBottom: '1px solid rgba(255,255,255,0.04)'
            }
          }, [
            el('span', { text: `• ${item.name} (${item.credits} cr): ${item.average.toFixed(2)}` }),
            el('span', { text: `Puntos: ${(item.average * item.credits).toFixed(2)}` })
          ])
        );
      });
      breakdownEl.appendChild(linesWrap);
      breakdownEl.appendChild(
        el('div', {
          style: {
            borderTop: '1px solid var(--glass-border)',
            paddingTop: '6px',
            fontWeight: 'bold',
            color: 'var(--accent)',
            display: 'flex',
            justifyContent: 'space-between'
          }
        }, [
          el('span', { text: `Suma de Puntos: ${gpaResult.totalPoints.toFixed(2)} ÷ ${gpaResult.totalActiveCredits} Créditos` }),
          el('span', { text: `PPG = ${(gpaResult.gpa ?? 0).toFixed(2)}` })
        ])
      );
    }
  }

  // Course cards grid
  const container = document.getElementById('grades-container');
  if (!container) return;
  clearElement(container);

  if (courses.length === 0) {
    container.appendChild(
      el('div', {
        className: 'glass-panel',
        style: {
          gridColumn: '1 / -1',
          textAlign: 'center',
          padding: '2.75rem 1.5rem',
          border: '1px dashed var(--glass-border)'
        }
      }, [
        el('div', { style: { fontSize: '2.5rem', marginBottom: '0.5rem' }, text: '📚' }),
        el('h3', { style: { marginBottom: '0.5rem' }, text: 'Sin cursos registrados' }),
        el('p', {
          className: 'muted-small',
          style: { marginBottom: '1rem' },
          text: 'Crea tu primer curso para personalizar evaluaciones, pesos o fórmulas matemáticas.'
        }),
        el('button', {
          type: 'button',
          className: 'btn-primary',
          text: '+ Crear Primer Curso',
          onClick: () => openCourseMetadataModal(ctx)
        })
      ])
    );
    return;
  }

  courses.forEach((course) => {
    const res = calculateCourseResult(course, profile);
    const borderColor =
      res.status === 'pass'
        ? 'var(--success)'
        : res.status === 'risk'
          ? 'var(--warning)'
          : res.status === 'fail'
            ? 'var(--danger)'
            : course.color || 'var(--gold-primary)';

    const statusText =
      res.status === 'pass'
        ? '✅ APROBADO'
        : res.status === 'risk'
          ? '⚠️ EN RIESGO'
          : res.status === 'fail'
            ? '❌ DESAPROBADO'
            : '— SIN NOTAS';

    const displayAvg = res.hasGrades && res.average !== null ? res.average.toFixed(2) : '--';
    const meterPct =
      res.hasGrades && res.average !== null
        ? Math.min(100, Math.max(0, (res.average / scaleMax) * 100))
        : 0;

    const evalInputs = (course.evaluations || []).map((ev) => {
      const input = el('input', {
        type: 'number',
        className: 'score-input',
        min: '0',
        max: String(scaleMax),
        step: '0.1',
        placeholder: '--',
        value: ev.score === null || ev.score === undefined ? '' : String(ev.score),
        'data-testid': `score-input-${course.id}-${ev.code}`,
        'aria-label': `Nota ${ev.label} de ${course.name}`
      });

      input.addEventListener('change', () => {
        const raw = input.value.trim();
        let nextScore = null;
        if (raw !== '') {
          const parsed = Number(raw);
          if (!Number.isFinite(parsed)) {
            showToast('Ingresa un número válido o deja vacío si aún no tienes nota.', 'warning');
            input.value = ev.score === null || ev.score === undefined ? '' : String(ev.score);
            return;
          }
          nextScore = parsed;
        }
        ctx.updateState((draft) => {
          const c = (draft.courses || []).find((item) => item.id === course.id);
          const targetEv = c?.evaluations?.find((item) => item.id === ev.id);
          if (targetEv) {
            targetEv.score = nextScore;
          }
        });
      });

      return el('div', { className: 'eval-input-cell' }, [
        el('span', { className: 'eval-input-label', title: ev.label, text: `${ev.code}${course.formulaMode === 'weighted' ? ` (${ev.weight}%)` : ''}` }),
        input
      ]);
    });

    const formulaSummary =
      course.formulaMode === 'custom'
        ? `📐 Fórmula: ${course.customFormula || 'Sin definir'}`
        : `⚖️ Modo Pesos: ${(course.evaluations || []).map((e) => `${e.code} ${e.weight}%`).join(' • ') || 'Sin evaluaciones'}`;

    const cardChildren = [
      el('div', { className: 'course-card-header' }, [
        el('div', { className: 'course-card-title-wrap' }, [
          el('span', { style: { fontSize: '1.5rem' }, text: course.icon || '📚' }),
          el('div', {}, [
            el('h3', { style: { fontSize: '1.05rem' }, text: course.name }),
            el('div', { className: 'course-meta-pills' }, [
              el('span', { className: 'course-meta-pill', text: course.code }),
              el('span', { className: 'course-meta-pill', text: `${course.credits} cr` }),
              el('span', { className: 'course-meta-pill', text: course.formulaMode === 'custom' ? 'Fórmula' : 'Pesos' })
            ])
          ])
        ]),
        el('div', { style: { textAlign: 'right' } }, [
          el('div', {
            'data-testid': `course-avg-${course.id}`,
            style: {
              fontSize: '1.8rem',
              fontWeight: '900',
              fontFamily: 'var(--serif-font)',
              color: res.hasGrades ? borderColor : 'var(--text-muted)',
              lineHeight: '1'
            },
            text: displayAvg
          }),
          el('div', { style: { fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '3px' }, text: statusText })
        ])
      ]),
      el('div', { className: 'course-evals-row' }, evalInputs),
      el('div', { className: 'course-formula-preview', text: formulaSummary })
    ];

    if (res.warning) {
      cardChildren.push(
        el('div', {
          className: 'course-warning-box',
          'data-testid': `course-warning-${course.id}`,
          text: `⚠️ ${res.warning}`
        })
      );
    }

    cardChildren.push(
      el('div', { className: 'gpa-meter' }, [
        el('div', { className: 'gpa-fill', style: { width: `${meterPct}%`, background: borderColor } })
      ])
    );

    cardChildren.push(
      el('div', { className: 'course-card-footer' }, [
        el('button', {
          type: 'button',
          className: 'btn-secondary btn-sm',
          'data-testid': `edit-course-formula-${course.id}`,
          text: '⚙️ Evaluaciones y Fórmula',
          onClick: () => openEvaluationsAndFormulaModal(ctx, course.id)
        }),
        el('div', { style: { display: 'flex', gap: '6px' } }, [
          el('button', {
            type: 'button',
            className: 'btn-icon',
            title: 'Editar datos del curso',
            'data-testid': `edit-course-${course.id}`,
            text: '✏️',
            onClick: () => openCourseMetadataModal(ctx, course)
          }),
          el('button', {
            type: 'button',
            className: 'btn-icon btn-icon-danger',
            title: 'Eliminar curso',
            'data-testid': `delete-course-${course.id}`,
            text: '🗑️',
            onClick: async () => {
              const ok = await confirmAction({
                title: 'Eliminar curso',
                message: `¿Seguro que deseas eliminar "${course.name}"? Sus tareas y sesiones previas pasarán a "General".`,
                confirmText: 'Eliminar',
                danger: true
              });
              if (!ok) return;
              ctx.updateState((draft) => {
                draft.courses = (draft.courses || []).filter((c) => c.id !== course.id);
                (draft.tasks || []).forEach((t) => {
                  if (t.courseId === course.id) t.courseId = 'general';
                });
                (draft.study?.sessions || []).forEach((s) => {
                  if (s.courseId === course.id) {
                    s.courseId = 'general';
                    s.courseName = 'General';
                  }
                });
              });
              showToast(`Curso "${course.name}" eliminado.`, 'info');
            }
          })
        ])
      ])
    );

    container.appendChild(
      el('div', {
        className: 'glass-panel course-card',
        'data-testid': `course-card-${course.id}`,
        style: { borderTopColor: borderColor }
      }, cardChildren)
    );
  });
}
