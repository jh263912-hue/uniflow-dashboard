import { toLocalDateKey } from '../engine/dates.js';
import { el } from '../engine/sanitize.js';
import { exportStateJson, importStateJson, resetToBlank, resetToDemo } from '../state/storage.js';
import { closeModal, confirmAction, openModal } from '../ui/modal.js';
import { showToast } from '../ui/toast.js';
import { openMilestonesModal } from './overview.js';

export function openSettingsModal(ctx) {
  const state = ctx.getState();
  const profile = state.profile || {};

  const brandPrefixInput = el('input', {
    type: 'text',
    id: 'set-brand-prefix',
    'data-testid': 'settings-brand-prefix',
    value: profile.brandPrefix || 'UniFlow'
  });
  const brandSuffixInput = el('input', {
    type: 'text',
    id: 'set-brand-suffix',
    'data-testid': 'settings-brand-suffix',
    value: profile.brandSuffix || 'Dashboard'
  });
  const studentNameInput = el('input', {
    type: 'text',
    id: 'set-student-name',
    'data-testid': 'settings-student-name',
    value: profile.studentName || 'Estudiante',
    required: true
  });
  const institutionInput = el('input', {
    type: 'text',
    id: 'set-institution',
    'data-testid': 'settings-institution',
    value: profile.institution || 'Mi Universidad'
  });
  const careerInput = el('input', {
    type: 'text',
    id: 'set-career',
    'data-testid': 'settings-career',
    value: profile.career || 'Carrera Universitaria'
  });
  const termInput = el('input', {
    type: 'text',
    id: 'set-term-label',
    'data-testid': 'settings-term-label',
    value: profile.termLabel || 'Ciclo Actual'
  });

  const currencyInput = el('input', {
    type: 'text',
    id: 'set-currency',
    'data-testid': 'settings-currency',
    value: profile.currencySymbol || '$',
    maxLength: 8
  });
  const scaleMaxInput = el('input', {
    type: 'number',
    id: 'set-scale-max',
    'data-testid': 'settings-scale-max',
    min: '1',
    max: '1000',
    step: '1',
    value: String(profile.gradeScaleMax ?? 20),
    required: true
  });
  const passingInput = el('input', {
    type: 'number',
    id: 'set-passing-grade',
    'data-testid': 'settings-passing-grade',
    min: '0',
    max: '1000',
    step: '0.1',
    value: String(profile.passingGrade ?? 11),
    required: true
  });
  const gpaGoalInput = el('input', {
    type: 'number',
    id: 'set-gpa-goal',
    'data-testid': 'settings-gpa-goal',
    min: '0',
    max: '1000',
    step: '0.1',
    value: String(profile.gpaGoal ?? 14),
    required: true
  });

  const profileForm = el('form', {
    className: 'stacked-form',
    'data-testid': 'settings-form',
    onSubmit: (e) => {
      e.preventDefault();
      const scaleMax = Math.max(1, Number(scaleMaxInput.value) || 20);
      const passingGrade = Math.min(scaleMax, Math.max(0, Number(passingInput.value) || 0));
      const gpaGoal = Math.min(scaleMax, Math.max(0, Number(gpaGoalInput.value) || 0));

      const currentCourses = ctx.getState().courses || [];
      const hasScoresAboveScale = currentCourses.some((c) =>
        (c.evaluations || []).some(
          (ev) => ev.score !== null && ev.score !== undefined && Number(ev.score) > scaleMax
        )
      );

      ctx.updateState((draft) => {
        draft.profile = {
          brandPrefix: brandPrefixInput.value.trim() || 'UniFlow',
          brandSuffix: brandSuffixInput.value.trim() || 'Dashboard',
          studentName: studentNameInput.value.trim() || 'Estudiante',
          institution: institutionInput.value.trim() || 'Mi Universidad',
          career: careerInput.value.trim() || 'Carrera Universitaria',
          termLabel: termInput.value.trim() || 'Ciclo Actual',
          currencySymbol: currencyInput.value.trim() || '$',
          gradeScaleMax: scaleMax,
          passingGrade,
          gpaGoal
        };
      });

      closeModal();
      showToast('Preferencias guardadas correctamente.', 'success');
      if (hasScoresAboveScale) {
        showToast(
          `Nota: existen calificaciones previas mayores a la nueva escala (${scaleMax}); se ajustarán automáticamente al límite en el cálculo.`,
          'warning',
          5000
        );
      }
    }
  }, [
    el('div', { className: 'settings-section' }, [
      el('h4', { className: 'settings-section-title', text: '👤 Perfil, Marca y Universidad' }),
      el('div', { className: 'form-grid-2' }, [
        el('div', {}, [el('label', { className: 'form-label', for: 'set-student-name', text: 'Tu Nombre / Saludo' }), studentNameInput]),
        el('div', {}, [el('label', { className: 'form-label', for: 'set-institution', text: 'Universidad / Centro' }), institutionInput]),
        el('div', {}, [el('label', { className: 'form-label', for: 'set-career', text: 'Carrera / Programa' }), careerInput]),
        el('div', {}, [el('label', { className: 'form-label', for: 'set-term-label', text: 'Ciclo / Semestre' }), termInput]),
        el('div', {}, [el('label', { className: 'form-label', for: 'set-brand-prefix', text: 'Marca (Prefijo)' }), brandPrefixInput]),
        el('div', {}, [el('label', { className: 'form-label', for: 'set-brand-suffix', text: 'Marca (Sufijo)' }), brandSuffixInput])
      ])
    ]),
    el('div', { className: 'settings-section' }, [
      el('h4', { className: 'settings-section-title', text: '📐 Escala de Calificaciones y Moneda' }),
      el('div', { className: 'form-grid-2' }, [
        el('div', {}, [el('label', { className: 'form-label', for: 'set-currency', text: 'Símbolo de Moneda ($, S/, €...)' }), currencyInput]),
        el('div', {}, [el('label', { className: 'form-label', for: 'set-scale-max', text: 'Nota Máxima (10, 20, 100...)' }), scaleMaxInput]),
        el('div', {}, [el('label', { className: 'form-label', for: 'set-passing-grade', text: 'Nota Mínima Aprobatoria' }), passingInput]),
        el('div', {}, [el('label', { className: 'form-label', for: 'set-gpa-goal', text: 'Meta de Promedio (PPG)' }), gpaGoalInput])
      ])
    ]),
    el('div', { className: 'modal-actions', style: { marginTop: '0.25rem' } }, [
      el('button', {
        type: 'button',
        className: 'btn-secondary',
        text: '🏁 Gestionar Hitos',
        onClick: () => openMilestonesModal(ctx)
      }),
      el('button', {
        type: 'submit',
        className: 'btn-primary',
        'data-testid': 'settings-save-btn',
        text: '💾 Guardar Perfil y Escala'
      })
    ])
  ]);

  // Import/Export & Reset Backup Section
  const importInput = el('input', {
    type: 'file',
    accept: '.json,application/json',
    'data-testid': 'import-json-input',
    style: { display: 'none' }
  });

  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = importStateJson(text);
      if (!result.ok) {
        showToast(result.error || 'Archivo JSON inválido.', 'error');
        return;
      }
      ctx.setState(result.state);
      closeModal();
      showToast('Respaldo JSON importado correctamente.', 'success');
    } catch {
      showToast('No se pudo leer el archivo seleccionado.', 'error');
    } finally {
      importInput.value = '';
    }
  });

  const backupSection = el('div', { className: 'settings-section', style: { marginTop: '1rem' } }, [
    el('h4', { className: 'settings-section-title', text: '💾 Respaldo Local (JSON) y Plantillas' }),
    el('p', {
      className: 'muted-small',
      style: { marginBottom: '10px' },
      text: 'Todos tus datos viven exclusivamente en este navegador. Exporta una copia en JSON para respaldar o migrar tu configuración.'
    }),
    importInput,
    el('div', { className: 'section-header-actions' }, [
      el('button', {
        type: 'button',
        className: 'btn-secondary btn-sm',
        'data-testid': 'export-json-btn',
        text: '📤 Exportar Respaldo (.json)',
        onClick: () => {
          const json = exportStateJson(ctx.getState());
          const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `uniflow_backup_${toLocalDateKey(new Date())}.json`;
          a.click();
          URL.revokeObjectURL(url);
          showToast('Respaldo JSON descargado.', 'success');
        }
      }),
      el('button', {
        type: 'button',
        className: 'btn-secondary btn-sm',
        'data-testid': 'import-json-btn',
        text: '📥 Importar Respaldo (.json)',
        onClick: () => importInput.click()
      }),
      el('button', {
        type: 'button',
        className: 'btn-secondary btn-sm',
        'data-testid': 'reset-demo-btn',
        text: '🔄 Cargar Datos Demo',
        onClick: async () => {
          const ok = await confirmAction({
            title: 'Restaurar datos de demostración',
            message: 'Esto reemplazará tus datos actuales por el conjunto de demostración neutral. ¿Continuar?',
            confirmText: 'Restaurar Demo'
          });
          if (!ok) return;
          const next = resetToDemo();
          ctx.setState(next);
          closeModal();
          showToast('Datos de demostración restaurados.', 'info');
        }
      }),
      el('button', {
        type: 'button',
        className: 'btn-danger btn-sm',
        'data-testid': 'reset-blank-btn',
        text: '🧹 Empezar en Blanco',
        onClick: async () => {
          const ok = await confirmAction({
            title: 'Empezar desde cero',
            message: 'Se borrarán los cursos, tareas, eventos y movimientos actuales para que configures todo desde cero. ¿Continuar?',
            confirmText: 'Vaciar Dashboard',
            danger: true
          });
          if (!ok) return;
          const blank = resetToBlank();
          blank.onboardingDismissed = true;
          ctx.setState(blank);
          closeModal();
          showToast('Dashboard reiniciado en blanco.', 'info');
        }
      })
    ])
  ]);

  const container = el('div', {}, [
    profileForm,
    backupSection,
    el('div', { className: 'modal-actions' }, [
      el('button', { type: 'button', className: 'btn-secondary', text: 'Cerrar', onClick: closeModal })
    ])
  ]);

  openModal({
    title: 'Personalizar Dashboard & Respaldo',
    content: container,
    size: 'lg'
  });
}
