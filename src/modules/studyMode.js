import Chart from 'chart.js/auto';
import { addLocalDays, formatLocalShortDate, getLocalWeekStart, toLocalDateKey } from '../engine/dates.js';
import { clearElement, el } from '../engine/sanitize.js';
import { closeModal, confirmAction, openModal } from '../ui/modal.js';
import { showToast } from '../ui/toast.js';

let currentStudyMode = 'pomodoro'; // 'pomodoro' | 'deepwork' | 'stopwatch'
let currentStudyPhase = 'work'; // 'work' | 'break' | 'longbreak'
let timerRunning = false;
let timerIntervalId = null;
let timerRemainingSeconds = 25 * 60;
let timerTotalSeconds = 25 * 60;
let pomodoroCyclesCompleted = 0;
let sessionElapsedWorkSeconds = 0;
let timerHasProgress = false;

let studyWeeklyChartInstance = null;
let studyCourseChartInstance = null;

// Web Audio state
let audioCtx = null;
let ambientGain = null;
let ambientSourceNode = null;

function initAudioOnGesture() {
  try {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
        ambientGain = audioCtx.createGain();
        ambientGain.gain.setValueAtTime(0.5, audioCtx.currentTime);
        ambientGain.connect(audioCtx.destination);
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  } catch {
    // Ignore audio context issues on restricted environments
  }
}

function playStudyChime() {
  initAudioOnGesture();
  if (!audioCtx) return;
  try {
    const now = audioCtx.currentTime;
    [740, 1108].forEach((freq) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 2.3);
    });
  } catch {
    // Ignore Web Audio errors
  }
}

function setAmbientVolume(vol) {
  const v = Number(vol);
  if (ambientGain && audioCtx && Number.isFinite(v)) {
    ambientGain.gain.setValueAtTime(v, audioCtx.currentTime);
  }
}

function setAmbientSound(type) {
  initAudioOnGesture();
  if (!audioCtx) return;

  if (ambientSourceNode) {
    try {
      ambientSourceNode.stop();
      ambientSourceNode.disconnect();
    } catch {
      // Ignore
    }
    ambientSourceNode = null;
  }

  if (type === 'none') return;

  try {
    const bufferSize = audioCtx.sampleRate * 2;
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);

    if (type === 'rain') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
        b6 = white * 0.115926;
      }
      const noise = audioCtx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1000, audioCtx.currentTime);
      noise.connect(filter);
      filter.connect(ambientGain);
      noise.start();
      ambientSourceNode = noise;
    } else if (type === 'brown') {
      let lastOut = 0.0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 0.8;
      }
      const noise = audioCtx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      noise.connect(ambientGain);
      noise.start();
      ambientSourceNode = noise;
    } else if (type === 'binaural') {
      const osc1 = audioCtx.createOscillator();
      const osc2 = audioCtx.createOscillator();
      osc1.frequency.setValueAtTime(200, audioCtx.currentTime);
      osc2.frequency.setValueAtTime(240, audioCtx.currentTime);
      const subGain = audioCtx.createGain();
      subGain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      osc1.connect(subGain);
      osc2.connect(subGain);
      subGain.connect(ambientGain);
      osc1.start();
      osc2.start();
      ambientSourceNode = {
        stop: () => {
          osc1.stop();
          osc2.stop();
        },
        disconnect: () => {
          subGain.disconnect();
        }
      };
    }
  } catch {
    // Ignore audio synthesis errors
  }
}

function getCourseLookup(state) {
  const byId = new Map();
  (state.courses || []).forEach((c) => byId.set(c.id, c));
  return byId;
}

function getSessionDisplayCourse(courseMap, session) {
  const courseId = session?.courseId;
  if (courseId && courseId !== 'general' && courseMap.has(courseId)) {
    const courseObj = courseMap.get(courseId);
    return {
      key: courseId,
      name: courseObj.name,
      color: courseObj.color || '#d4af37'
    };
  }
  return {
    key: 'general',
    name: 'General',
    color: '#d4af37'
  };
}

function syncModeButtonLabels(settings) {
  const pomoBtn = document.getElementById('btn-mode-pomodoro');
  const deepBtn = document.getElementById('btn-mode-deepwork');
  if (pomoBtn) {
    pomoBtn.textContent = `🍅 Pomodoro (${settings.pomodoroWork}/${settings.pomodoroBreak})`;
  }
  if (deepBtn) {
    deepBtn.textContent = `⚡ Deep Work (${settings.deepWork}/${settings.deepBreak})`;
  }
}

function updateTimerButtonsUI(label) {
  const icon = timerRunning ? '⏸' : '▶';
  const btnIcon = document.getElementById('btn-timer-icon');
  const btnText = document.getElementById('btn-timer-text');
  if (btnIcon) btnIcon.textContent = icon;
  if (btnText) btnText.textContent = label;

  const zenIcon = document.getElementById('zen-btn-icon');
  const zenText = document.getElementById('zen-btn-text');
  if (zenIcon) zenIcon.textContent = icon;
  if (zenText) zenText.textContent = label;
}

function stopTimerInterval() {
  timerRunning = false;
  clearInterval(timerIntervalId);
  timerIntervalId = null;
  updateTimerButtonsUI('Iniciar Sesión');
}

function resetIdleTimerToSettings(state, force = false) {
  if (!force && (timerRunning || timerHasProgress || sessionElapsedWorkSeconds > 0 || currentStudyPhase !== 'work')) {
    return;
  }
  const s = state.study?.settings || {};
  if (currentStudyMode === 'pomodoro') {
    const mins =
      currentStudyPhase === 'work'
        ? s.pomodoroWork || 25
        : currentStudyPhase === 'longbreak'
          ? s.pomodoroLongBreak || 15
          : s.pomodoroBreak || 5;
    timerTotalSeconds = mins * 60;
    timerRemainingSeconds = timerTotalSeconds;
  } else if (currentStudyMode === 'deepwork') {
    const mins = currentStudyPhase === 'work' ? s.deepWork || 50 : s.deepBreak || 10;
    timerTotalSeconds = mins * 60;
    timerRemainingSeconds = timerTotalSeconds;
  } else {
    timerTotalSeconds = 0;
    timerRemainingSeconds = 0;
  }
}

function updateTimerDisplay(ctx) {
  const state = ctx.getState();
  const courseMap = getCourseLookup(state);

  let displayStr;
  if (currentStudyMode === 'stopwatch') {
    const hrs = Math.floor(timerRemainingSeconds / 3600);
    const mins = Math.floor((timerRemainingSeconds % 3600) / 60);
    const secs = timerRemainingSeconds % 60;
    displayStr =
      hrs > 0
        ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
        : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  } else {
    const mins = Math.floor(timerRemainingSeconds / 60);
    const secs = timerRemainingSeconds % 60;
    displayStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  const mainDigits = document.getElementById('timer-time-display');
  if (mainDigits) mainDigits.textContent = displayStr;
  const zenDigits = document.getElementById('zen-digits');
  if (zenDigits) zenDigits.textContent = displayStr;

  const phaseName =
    currentStudyPhase === 'work'
      ? 'ENFOQUE'
      : currentStudyPhase === 'longbreak'
        ? 'DESCANSO LARGO'
        : 'DESCANSO';

  const phaseBadge = document.getElementById('timer-phase-badge');
  if (phaseBadge) {
    phaseBadge.textContent = phaseName;
    phaseBadge.classList.toggle('break', currentStudyPhase !== 'work');
  }
  const zenPhase = document.getElementById('zen-phase');
  if (zenPhase) {
    zenPhase.textContent = phaseName + (currentStudyMode === 'deepwork' ? ' PROFUNDO' : '');
  }

  const courseSelect = document.getElementById('study-course-select');
  const selectedCourseId = courseSelect ? courseSelect.value : 'general';
  const activeCourseName =
    selectedCourseId === 'general'
      ? 'General'
      : courseMap.get(selectedCourseId)?.name || 'General';

  const activeLabel = document.getElementById('timer-active-label');
  if (activeLabel) activeLabel.textContent = activeCourseName;
  const zenBadge = document.getElementById('zen-course-badge');
  if (zenBadge) zenBadge.textContent = activeCourseName;

  const customTopic = document.getElementById('study-custom-topic')?.value.trim() || '';
  const taskSelect = document.getElementById('study-task-select');
  const taskLabel =
    taskSelect && taskSelect.selectedIndex > 0 ? taskSelect.options[taskSelect.selectedIndex].text : '';
  const zenTitle = document.getElementById('zen-task-title');
  if (zenTitle) zenTitle.textContent = customTopic || taskLabel || 'Estudio Activo';

  const circ = 2 * Math.PI * 105;
  let progress = 0;
  if (currentStudyMode === 'stopwatch') {
    progress = (timerRemainingSeconds % 3600) / 3600;
  } else if (timerTotalSeconds > 0) {
    progress = (timerTotalSeconds - timerRemainingSeconds) / timerTotalSeconds;
  }
  const clamped = Math.min(1, Math.max(0, progress));
  const progressBar = document.getElementById('timer-circle-progress');
  if (progressBar) {
    progressBar.style.strokeDasharray = `${circ}`;
    progressBar.style.strokeDashoffset = `${circ * (1 - clamped)}`;
    progressBar.style.stroke = currentStudyPhase !== 'work' ? 'var(--success)' : 'url(#timerGoldGrad)';
  }

  const zenCirc = 2 * Math.PI * 140;
  const zenBar = document.getElementById('zen-circle-progress');
  if (zenBar) {
    zenBar.style.strokeDasharray = `${zenCirc}`;
    zenBar.style.strokeDashoffset = `${zenCirc * (1 - clamped)}`;
    zenBar.style.stroke = currentStudyPhase !== 'work' ? 'var(--success)' : 'var(--gold-primary)';
  }
}

async function finishAndSaveSession(ctx, isBreakTransition = false) {
  const state = ctx.getState();
  const courseMap = getCourseLookup(state);
  const courseId = document.getElementById('study-course-select')?.value || 'general';
  const courseName =
    courseId === 'general' ? 'General' : courseMap.get(courseId)?.name || 'General';

  const customTopic = document.getElementById('study-custom-topic')?.value.trim() || '';
  const selectedTaskId = document.getElementById('study-task-select')?.value || '';
  const matchedTask = selectedTaskId
    ? (state.tasks || []).find((t) => String(t.id) === String(selectedTaskId))
    : null;

  let taskText = customTopic;
  if (matchedTask) {
    taskText = customTopic ? `${matchedTask.text} • ${customTopic}` : matchedTask.text;
  }
  if (!taskText) taskText = `Sesión de ${courseName}`;

  let durationMins = Math.round(sessionElapsedWorkSeconds / 60);
  if (durationMins < 1) {
    if (!isBreakTransition) {
      showToast('La sesión fue menor a 1 minuto y no se guardó.', 'info');
      stopTimerInterval();
      timerHasProgress = false;
      sessionElapsedWorkSeconds = 0;
      resetIdleTimerToSettings(state, true);
      updateTimerDisplay(ctx);
      return;
    }
    durationMins = 1;
  }

  const now = new Date();
  const localStamp = `${toLocalDateKey(now)}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`;

  ctx.updateState((draft) => {
    draft.study.sessions = draft.study.sessions || [];
    draft.study.sessions.unshift({
      id: Date.now(),
      courseId,
      courseName,
      taskText,
      taskId: matchedTask ? matchedTask.id : null,
      durationMinutes: durationMins,
      date: localStamp,
      mode: currentStudyMode,
      notes: ''
    });
  });

  showToast(`Sesión guardada: ${durationMins} min en ${courseName}.`, 'success');

  if (!isBreakTransition) {
    stopTimerInterval();
    timerHasProgress = false;
    sessionElapsedWorkSeconds = 0;
    resetIdleTimerToSettings(ctx.getState(), true);
    updateTimerDisplay(ctx);

    if (matchedTask && !matchedTask.completed) {
      const markDone = await confirmAction({
        title: '¿Completar tarea vinculada?',
        message: `Has estudiado ${durationMins} min en "${matchedTask.text}". ¿Marcarla como completada?`,
        confirmText: 'Sí, completar',
        cancelText: 'Mantener pendiente'
      });
      if (markDone) {
        ctx.updateState((draft) => {
          const t = (draft.tasks || []).find((item) => item.id === matchedTask.id);
          if (t) t.completed = true;
        });
      }
    }
  }
}

async function onPhaseComplete(ctx) {
  playStudyChime();
  stopTimerInterval();

  const settings = ctx.getState().study?.settings || {};

  if (currentStudyPhase === 'work') {
    const durationMin = Math.round(sessionElapsedWorkSeconds / 60);
    if (durationMin >= 1) {
      await finishAndSaveSession(ctx, true);
    }
    pomodoroCyclesCompleted++;
    const isLong = pomodoroCyclesCompleted % 4 === 0;
    currentStudyPhase = isLong ? 'longbreak' : 'break';
    const breakMins =
      currentStudyMode === 'deepwork'
        ? settings.deepBreak || 10
        : isLong
          ? settings.pomodoroLongBreak || 15
          : settings.pomodoroBreak || 5;

    timerTotalSeconds = breakMins * 60;
    timerRemainingSeconds = timerTotalSeconds;
    sessionElapsedWorkSeconds = 0;
    timerHasProgress = true;
    showToast(`¡Bloque completado! Descanso de ${breakMins} min.`, 'success', 5000);
  } else {
    currentStudyPhase = 'work';
    const workMins =
      currentStudyMode === 'deepwork' ? settings.deepWork || 50 : settings.pomodoroWork || 25;
    timerTotalSeconds = workMins * 60;
    timerRemainingSeconds = timerTotalSeconds;
    sessionElapsedWorkSeconds = 0;
    timerHasProgress = false;
    showToast('¡Descanso terminado! Listo para el siguiente bloque.', 'info', 4500);
  }

  updateTimerDisplay(ctx);
}

function startStudyTimer(ctx) {
  timerRunning = true;
  timerHasProgress = true;
  initAudioOnGesture();
  updateTimerButtonsUI('Pausar');

  clearInterval(timerIntervalId);
  timerIntervalId = setInterval(() => {
    if (currentStudyMode === 'stopwatch') {
      timerRemainingSeconds++;
      sessionElapsedWorkSeconds++;
    } else if (timerRemainingSeconds > 0) {
      timerRemainingSeconds--;
      if (currentStudyPhase === 'work') {
        sessionElapsedWorkSeconds++;
      }
    } else {
      onPhaseComplete(ctx);
      return;
    }
    updateTimerDisplay(ctx);
  }, 1000);
}

function pauseStudyTimer() {
  timerRunning = false;
  clearInterval(timerIntervalId);
  timerIntervalId = null;
  updateTimerButtonsUI('Continuar');
}

function openStudySettingsModal(ctx) {
  const settings = ctx.getState().study?.settings || {};

  const goalInput = el('input', {
    type: 'number',
    step: '0.5',
    min: '0.5',
    max: '24',
    value: String(settings.dailyGoalHours ?? 4),
    'data-testid': 'study-settings-goal-input',
    required: true
  });
  const pomoWorkInput = el('input', {
    type: 'number',
    min: '1',
    max: '180',
    value: String(settings.pomodoroWork ?? 25),
    'data-testid': 'study-settings-pomo-work',
    required: true
  });
  const pomoBreakInput = el('input', {
    type: 'number',
    min: '1',
    max: '60',
    value: String(settings.pomodoroBreak ?? 5),
    'data-testid': 'study-settings-pomo-break',
    required: true
  });
  const pomoLongInput = el('input', {
    type: 'number',
    min: '1',
    max: '90',
    value: String(settings.pomodoroLongBreak ?? 15),
    'data-testid': 'study-settings-pomo-long',
    required: true
  });
  const deepWorkInput = el('input', {
    type: 'number',
    min: '5',
    max: '240',
    value: String(settings.deepWork ?? 50),
    'data-testid': 'study-settings-deep-work',
    required: true
  });
  const deepBreakInput = el('input', {
    type: 'number',
    min: '1',
    max: '60',
    value: String(settings.deepBreak ?? 10),
    'data-testid': 'study-settings-deep-break',
    required: true
  });

  const form = el('form', {
    className: 'stacked-form',
    'data-testid': 'study-settings-form',
    onSubmit: (e) => {
      e.preventDefault();
      ctx.updateState((draft) => {
        draft.study.settings = {
          dailyGoalHours: Math.max(0.5, Number(goalInput.value) || 4),
          pomodoroWork: Math.max(1, Number(pomoWorkInput.value) || 25),
          pomodoroBreak: Math.max(1, Number(pomoBreakInput.value) || 5),
          pomodoroLongBreak: Math.max(1, Number(pomoLongInput.value) || 15),
          deepWork: Math.max(5, Number(deepWorkInput.value) || 50),
          deepBreak: Math.max(1, Number(deepBreakInput.value) || 10)
        };
      });
      resetIdleTimerToSettings(ctx.getState());
      updateTimerDisplay(ctx);
      closeModal();
      showToast('Configuración de temporizador guardada.', 'success');
    }
  }, [
    el('div', {}, [el('label', { className: 'form-label', text: 'Meta diaria de estudio (horas)' }), goalInput]),
    el('div', { className: 'form-grid-3' }, [
      el('div', {}, [el('label', { className: 'form-label', text: 'Pomodoro Enfoque (min)' }), pomoWorkInput]),
      el('div', {}, [el('label', { className: 'form-label', text: 'Descanso Corto (min)' }), pomoBreakInput]),
      el('div', {}, [el('label', { className: 'form-label', text: 'Descanso Largo (min)' }), pomoLongInput])
    ]),
    el('div', { className: 'form-grid-2' }, [
      el('div', {}, [el('label', { className: 'form-label', text: 'Deep Work Enfoque (min)' }), deepWorkInput]),
      el('div', {}, [el('label', { className: 'form-label', text: 'Deep Work Descanso (min)' }), deepBreakInput])
    ]),
    el('div', { className: 'modal-actions' }, [
      el('button', { type: 'button', className: 'btn-secondary', text: 'Cancelar', onClick: closeModal }),
      el('button', { type: 'submit', className: 'btn-primary', 'data-testid': 'study-settings-save-btn', text: 'Guardar Tiempos' })
    ])
  ]);

  openModal({ title: 'Configurar Temporizador de Estudio', content: form });
}

function openSessionModal(ctx, existing = null) {
  const state = ctx.getState();
  const courses = state.courses || [];

  const courseSelect = el(
    'select',
    { className: 'custom-select', 'data-testid': 'manual-study-course' },
    [
      ...courses.map((c) =>
        el('option', {
          value: c.id,
          selected: existing ? existing.courseId === c.id : false,
          text: `${c.code} • ${c.name}`
        })
      ),
      el('option', {
        value: 'general',
        selected: existing ? existing.courseId === 'general' : courses.length === 0,
        text: 'General'
      })
    ]
  );

  const dateInput = el('input', {
    type: 'date',
    'data-testid': 'manual-study-date',
    value: existing ? toLocalDateKey(existing.date) : toLocalDateKey(new Date()),
    required: true
  });
  const minsInput = el('input', {
    type: 'number',
    min: '1',
    max: '1440',
    'data-testid': 'manual-study-minutes',
    value: existing ? String(existing.durationMinutes) : '45',
    required: true
  });
  const topicInput = el('input', {
    type: 'text',
    'data-testid': 'manual-study-topic',
    value: existing?.taskText || '',
    placeholder: 'Ej: Lectura Capítulo 4, Ejercicios...',
    required: true
  });
  const notesInput = el('input', {
    type: 'text',
    'data-testid': 'manual-study-notes',
    value: existing?.notes || '',
    placeholder: 'Notas o reflexión opcional...'
  });

  const form = el('form', {
    className: 'stacked-form',
    'data-testid': 'manual-study-form',
    onSubmit: (e) => {
      e.preventDefault();
      const courseId = courseSelect.value;
      const courseObj = courses.find((c) => c.id === courseId);
      const courseName = courseId === 'general' ? 'General' : courseObj?.name || 'General';
      const dateStr = dateInput.value || toLocalDateKey(new Date());
      const durationMinutes = Number(minsInput.value);
      const taskText = topicInput.value.trim();
      const notes = notesInput.value.trim();

      if (!taskText || !Number.isFinite(durationMinutes) || durationMinutes <= 0) {
        showToast('Ingresa un tema y duración válida en minutos.', 'warning');
        return;
      }

      ctx.updateState((draft) => {
        draft.study.sessions = draft.study.sessions || [];
        if (existing) {
          const target = draft.study.sessions.find((s) => s.id === existing.id);
          if (target) {
            target.courseId = courseId;
            target.courseName = courseName;
            target.taskText = taskText;
            target.durationMinutes = durationMinutes;
            target.date = `${dateStr}T12:00:00`;
            target.notes = notes;
          }
        } else {
          draft.study.sessions.unshift({
            id: Date.now(),
            courseId,
            courseName,
            taskText,
            taskId: null,
            durationMinutes,
            date: `${dateStr}T12:00:00`,
            mode: 'manual',
            notes
          });
        }
      });

      closeModal();
      showToast(existing ? 'Sesión actualizada.' : 'Sesión registrada.', 'success');
    }
  }, [
    el('div', {}, [el('label', { className: 'form-label', text: 'Asignatura / Curso' }), courseSelect]),
    el('div', { className: 'form-grid-2' }, [
      el('div', {}, [el('label', { className: 'form-label', text: 'Fecha' }), dateInput]),
      el('div', {}, [el('label', { className: 'form-label', text: 'Duración (Minutos)' }), minsInput])
    ]),
    el('div', {}, [el('label', { className: 'form-label', text: 'Tema / Tarea realizada' }), topicInput]),
    el('div', {}, [el('label', { className: 'form-label', text: 'Notas (Opcional)' }), notesInput]),
    el('div', { className: 'modal-actions' }, [
      el('button', { type: 'button', className: 'btn-secondary', text: 'Cancelar', onClick: closeModal }),
      el('button', { type: 'submit', className: 'btn-primary', 'data-testid': 'manual-study-save-btn', text: 'Guardar Sesión' })
    ])
  ]);

  openModal({
    title: existing ? 'Editar Sesión de Estudio' : 'Registrar Sesión Manual',
    content: form
  });
}

function exportStudyCsv(state) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const courseMap = getCourseLookup(state);
  const rows = [
    ['ID', 'Fecha', 'Curso', 'Tema', 'Minutos', 'Modo', 'Notas'].map(esc).join(',')
  ];
  (state.study?.sessions || []).forEach((s) => {
    const courseName = getSessionDisplayCourse(courseMap, s).name;
    rows.push(
      [s.id, s.date, courseName, s.taskText, s.durationMinutes, s.mode || '', s.notes || '']
        .map(esc)
        .join(',')
    );
  });

  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `estudio_dashboard_${toLocalDateKey(new Date())}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Historial de estudio exportado en CSV.', 'success');
}

function toggleZenMode(show, ctx) {
  const overlay = document.getElementById('zen-study-overlay');
  if (!overlay) return;
  if (show) {
    overlay.classList.add('active');
    overlay.setAttribute('aria-hidden', 'false');
    updateTimerDisplay(ctx);
  } else {
    overlay.classList.remove('active');
    overlay.setAttribute('aria-hidden', 'true');
  }
}

export function startStudyOnTask(ctx, taskId) {
  const state = ctx.getState();
  const task = (state.tasks || []).find((t) => String(t.id) === String(taskId));
  if (!task) return;

  ctx.switchTab('estudio');
  const courseSelect = document.getElementById('study-course-select');
  if (courseSelect) courseSelect.value = task.courseId || 'general';

  const taskSelect = document.getElementById('study-task-select');
  if (taskSelect) taskSelect.value = String(task.id);

  const customTopic = document.getElementById('study-custom-topic');
  if (customTopic) customTopic.value = task.text;

  updateTimerDisplay(ctx);
}

export function initStudyMode(ctx) {
  resetIdleTimerToSettings(ctx.getState());

  // Mode selector buttons
  ['pomodoro', 'deepwork', 'stopwatch'].forEach((mode) => {
    const btn = document.getElementById(`btn-mode-${mode}`);
    if (!btn) return;
    btn.addEventListener('click', async () => {
      if (timerRunning) {
        const ok = await confirmAction({
          title: 'Cambiar modo de estudio',
          message: 'Hay una sesión en curso. ¿Deseas cambiar de modo y reiniciar el cronómetro?',
          confirmText: 'Reiniciar y cambiar'
        });
        if (!ok) return;
        stopTimerInterval();
      }
      currentStudyMode = mode;
      currentStudyPhase = 'work';
      sessionElapsedWorkSeconds = 0;
      timerHasProgress = false;

      document.querySelectorAll('.study-mode-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');

      const skipBtn = document.getElementById('btn-timer-skip');
      if (skipBtn) skipBtn.style.display = mode === 'stopwatch' ? 'none' : 'inline-flex';

      resetIdleTimerToSettings(ctx.getState(), true);
      updateTimerDisplay(ctx);
    });
  });

  const startBtn = document.getElementById('btn-timer-start');
  const zenPlayBtn = document.getElementById('zen-btn-play');
  const handleToggle = () => {
    if (timerRunning) pauseStudyTimer();
    else startStudyTimer(ctx);
  };
  if (startBtn) startBtn.addEventListener('click', handleToggle);
  if (zenPlayBtn) zenPlayBtn.addEventListener('click', handleToggle);

  const finishBtn = document.getElementById('btn-timer-finish');
  if (finishBtn) finishBtn.addEventListener('click', () => finishAndSaveSession(ctx, false));

  const zenFinishBtn = document.getElementById('zen-btn-finish');
  if (zenFinishBtn) {
    zenFinishBtn.addEventListener('click', async () => {
      await finishAndSaveSession(ctx, false);
      toggleZenMode(false, ctx);
    });
  }

  const resetBtn = document.getElementById('btn-timer-reset');
  if (resetBtn) {
    resetBtn.addEventListener('click', async () => {
      if (timerRunning) {
        const ok = await confirmAction({
          title: 'Reiniciar temporizador',
          message: '¿Deseas reiniciar el tiempo de la sesión actual?',
          confirmText: 'Reiniciar'
        });
        if (!ok) return;
      }
      stopTimerInterval();
      timerHasProgress = false;
      sessionElapsedWorkSeconds = 0;
      resetIdleTimerToSettings(ctx.getState(), true);
      updateTimerDisplay(ctx);
    });
  }

  const skipBtn = document.getElementById('btn-timer-skip');
  if (skipBtn) {
    skipBtn.addEventListener('click', async () => {
      const settings = ctx.getState().study?.settings || {};
      if (currentStudyPhase === 'work') {
        if (sessionElapsedWorkSeconds >= 60) {
          await finishAndSaveSession(ctx, true);
        }
        currentStudyPhase = 'break';
        timerHasProgress = true;
      } else {
        currentStudyPhase = 'work';
        timerHasProgress = false;
      }
      sessionElapsedWorkSeconds = 0;
      stopTimerInterval();
      resetIdleTimerToSettings({ study: { settings } }, true);
      updateTimerDisplay(ctx);
    });
  }

  const goalSelect = document.getElementById('study-goal-select');
  if (goalSelect) {
    goalSelect.addEventListener('change', (e) => {
      const hrs = Number(e.target.value) || 4;
      ctx.updateState((draft) => {
        draft.study.settings.dailyGoalHours = hrs;
      });
    });
  }

  const settingsBtn = document.getElementById('open-study-settings-btn');
  if (settingsBtn) settingsBtn.addEventListener('click', () => openStudySettingsModal(ctx));

  const manualBtn = document.getElementById('open-manual-study-btn');
  if (manualBtn) manualBtn.addEventListener('click', () => openSessionModal(ctx));

  const zenOpenBtn = document.getElementById('open-zen-btn');
  if (zenOpenBtn) zenOpenBtn.addEventListener('click', () => toggleZenMode(true, ctx));

  const zenExitBtn = document.getElementById('zen-exit-btn');
  if (zenExitBtn) zenExitBtn.addEventListener('click', () => toggleZenMode(false, ctx));

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      toggleZenMode(false, ctx);
    }
  });

  const courseSelect = document.getElementById('study-course-select');
  if (courseSelect) courseSelect.addEventListener('change', () => updateTimerDisplay(ctx));

  const taskSelect = document.getElementById('study-task-select');
  if (taskSelect) {
    taskSelect.addEventListener('change', (e) => {
      const taskId = e.target.value;
      if (!taskId) {
        updateTimerDisplay(ctx);
        return;
      }
      const t = (ctx.getState().tasks || []).find((item) => String(item.id) === String(taskId));
      if (t) {
        if (courseSelect) courseSelect.value = t.courseId || 'general';
        const customTopic = document.getElementById('study-custom-topic');
        if (customTopic && !customTopic.value) customTopic.value = t.text;
      }
      updateTimerDisplay(ctx);
    });
  }

  const audioSelect = document.getElementById('audio-sound-select');
  if (audioSelect) audioSelect.addEventListener('change', (e) => setAmbientSound(e.target.value));

  const audioVol = document.getElementById('audio-volume');
  if (audioVol) audioVol.addEventListener('input', (e) => setAmbientVolume(e.target.value));

  const filterCourse = document.getElementById('filter-session-course');
  if (filterCourse) filterCourse.addEventListener('change', () => renderStudyMode(ctx));

  const exportCsvBtn = document.getElementById('export-study-csv-btn');
  if (exportCsvBtn) exportCsvBtn.addEventListener('click', () => exportStudyCsv(ctx.getState()));
}

export function renderStudyMode(ctx) {
  const state = ctx.getState();
  const courses = state.courses || [];
  const sessions = state.study?.sessions || [];
  const settings = state.study?.settings || {};
  const courseMap = getCourseLookup(state);

  syncModeButtonLabels(settings);
  resetIdleTimerToSettings(state);

  // Populate course selectors
  const courseSelect = document.getElementById('study-course-select');
  if (courseSelect) {
    const prev = courseSelect.value;
    clearElement(courseSelect);
    courses.forEach((c) => {
      courseSelect.appendChild(el('option', { value: c.id, text: `${c.code} • ${c.name}` }));
    });
    courseSelect.appendChild(el('option', { value: 'general', text: 'General' }));
    if (prev && (prev === 'general' || courseMap.has(prev))) {
      courseSelect.value = prev;
    }
  }

  const filterSelect = document.getElementById('filter-session-course');
  if (filterSelect) {
    const prevFilter = filterSelect.value || 'all';
    clearElement(filterSelect);
    filterSelect.appendChild(el('option', { value: 'all', text: 'Todos los cursos' }));
    courses.forEach((c) => {
      filterSelect.appendChild(el('option', { value: c.id, text: c.name }));
    });
    filterSelect.appendChild(el('option', { value: 'general', text: 'General' }));
    if (prevFilter === 'all' || prevFilter === 'general' || courseMap.has(prevFilter)) {
      filterSelect.value = prevFilter;
    } else {
      filterSelect.value = 'all';
    }
  }

  // Populate pending tasks selector
  const taskSelect = document.getElementById('study-task-select');
  if (taskSelect) {
    const prevTask = taskSelect.value;
    const pending = (state.tasks || []).filter((t) => !t.completed);
    clearElement(taskSelect);
    taskSelect.appendChild(el('option', { value: '', text: '(Seleccionar tarea pendiente)' }));
    pending.forEach((t) => {
      const cName = t.courseId === 'general' ? 'General' : courseMap.get(t.courseId)?.name || 'General';
      taskSelect.appendChild(el('option', { value: String(t.id), text: `${cName}: ${t.text}` }));
    });
    if (prevTask && pending.some((t) => String(t.id) === String(prevTask))) {
      taskSelect.value = prevTask;
    }
  }

  updateTimerDisplay(ctx);

  // Local-date KPIs
  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const sevenDaysAgoKey = toLocalDateKey(addLocalDays(now, -6));

  const todaySessions = sessions.filter((s) => toLocalDateKey(s.date) === todayKey);
  const todayMins = todaySessions.reduce((sum, s) => sum + (Number(s.durationMinutes) || 0), 0);
  const todayHours = todayMins / 60;
  const dailyGoal = Number(settings.dailyGoalHours) || 4;
  const pct = Math.min(100, Math.round((todayHours / dailyGoal) * 100));

  const kpiToday = document.getElementById('study-kpi-today');
  if (kpiToday) kpiToday.textContent = `${Math.floor(todayMins / 60)}h ${todayMins % 60}m`;
  const kpiBar = document.getElementById('study-kpi-today-bar');
  if (kpiBar) kpiBar.style.width = `${pct}%`;
  const kpiPct = document.getElementById('study-kpi-percent');
  if (kpiPct) kpiPct.textContent = `${pct}%`;
  const kpiGoalLabel = document.getElementById('study-kpi-goal-label');
  if (kpiGoalLabel) kpiGoalLabel.textContent = `${dailyGoal.toFixed(1)}h`;

  const goalSelect = document.getElementById('study-goal-select');
  if (goalSelect) {
    const goalStr = String(dailyGoal);
    if (!Array.from(goalSelect.options).some((opt) => opt.value === goalStr)) {
      goalSelect.appendChild(el('option', { value: goalStr, text: `${dailyGoal}h` }));
    }
    goalSelect.value = goalStr;
  }

  const weekMins = sessions
    .filter((s) => {
      const k = toLocalDateKey(s.date);
      return k >= sevenDaysAgoKey && k <= todayKey;
    })
    .reduce((sum, s) => sum + (Number(s.durationMinutes) || 0), 0);
  const weekHours = weekMins / 60;

  const kpiWeek = document.getElementById('study-kpi-week');
  if (kpiWeek) kpiWeek.textContent = `${weekHours.toFixed(1)}h`;
  const weekBadge = document.getElementById('study-week-total-badge');
  if (weekBadge) weekBadge.textContent = `${weekHours.toFixed(1)} hrs totales`;

  // Streak calculation using local dates
  const sessionDateSet = new Set(sessions.map((s) => toLocalDateKey(s.date)).filter(Boolean));
  let streak = 0;
  let cursor = sessionDateSet.has(todayKey) ? now : addLocalDays(now, -1);
  while (sessionDateSet.has(toLocalDateKey(cursor))) {
    streak++;
    cursor = addLocalDays(cursor, -1);
  }
  const kpiStreak = document.getElementById('study-kpi-streak');
  if (kpiStreak) kpiStreak.textContent = `${streak} día${streak === 1 ? '' : 's'}`;

  const totalSessions = sessions.length;
  const totalAllMins = sessions.reduce((sum, s) => sum + (Number(s.durationMinutes) || 0), 0);
  const avgMins = totalSessions > 0 ? Math.round(totalAllMins / totalSessions) : 0;
  const kpiSessions = document.getElementById('study-kpi-sessions');
  if (kpiSessions) kpiSessions.textContent = String(totalSessions);
  const kpiAvg = document.getElementById('study-kpi-avg');
  if (kpiAvg) kpiAvg.textContent = `Promedio: ${avgMins} min/sesión`;

  // Focus Garden
  const gardenEl = document.getElementById('study-garden-container');
  const gardenCount = document.getElementById('garden-trees-count');
  if (gardenCount) {
    gardenCount.textContent = `${todaySessions.length} árbol${todaySessions.length === 1 ? '' : 'es'} hoy`;
  }
  if (gardenEl) {
    clearElement(gardenEl);
    if (todaySessions.length === 0) {
      gardenEl.appendChild(
        el('div', {
          className: 'garden-empty-msg',
          text: '🌱 Tu jardín está listo. ¡Completa una sesión hoy para plantar tu primer árbol!'
        })
      );
    } else {
      todaySessions.forEach((s) => {
        const mins = Number(s.durationMinutes) || 25;
        const icon = mins >= 90 ? '👑' : mins >= 50 ? '🌳' : mins >= 25 ? '🌲' : '🌱';
        const displayCourse = getSessionDisplayCourse(courseMap, s);
        const color = displayCourse.color;
        const displayName = displayCourse.name;
        gardenEl.appendChild(
          el('div', {
            className: 'garden-tree-item',
            title: `${displayName}: ${s.taskText} (${mins} min)`
          }, [
            el('span', { className: 'garden-tree-icon', text: icon }),
            el('span', {
              className: 'garden-tree-label',
              style: { color },
              text: displayName.split(' ')[0]
            }),
            el('span', { style: { fontSize: '0.62rem', color: 'var(--text-muted)' }, text: `${mins}m` })
          ])
        );
      });
    }
  }

  // Course time breakdown
  const breakdownEl = document.getElementById('study-courses-breakdown-list');
  if (breakdownEl) {
    clearElement(breakdownEl);
    const totals = new Map();
    sessions.forEach((s) => {
      const info = getSessionDisplayCourse(courseMap, s);
      const prev = totals.get(info.key) || { label: info.name, color: info.color, mins: 0 };
      prev.mins += Number(s.durationMinutes) || 0;
      totals.set(info.key, prev);
    });

    const entries = Array.from(totals.values()).sort((a, b) => b.mins - a.mins);
    if (entries.length === 0) {
      breakdownEl.appendChild(
        el('p', {
          className: 'muted-small',
          style: { textAlign: 'center', padding: '1rem' },
          text: 'No hay tiempo registrado en cursos todavía.'
        })
      );
    } else {
      const maxMins = Math.max(1, entries[0].mins);
      entries.forEach((entry) => {
        const hrs = (entry.mins / 60).toFixed(1);
        const barPct = Math.min(100, Math.round((entry.mins / maxMins) * 100));
        breakdownEl.appendChild(
          el('div', { className: 'study-course-row' }, [
            el('div', { className: 'study-course-header' }, [
              el('span', { style: { fontWeight: '600' }, text: entry.label }),
              el('span', { style: { color: 'var(--gold-champagne)', fontWeight: '700' }, text: `${hrs} hrs (${entry.mins}m)` })
            ]),
            el('div', { className: 'study-course-bar-wrap' }, [
              el('div', {
                className: 'study-course-bar-fill',
                style: { width: `${barPct}%`, background: entry.color }
              })
            ])
          ])
        );
      });
    }
  }

  // Study session history
  const historyEl = document.getElementById('study-sessions-list');
  if (historyEl) {
    clearElement(historyEl);
    const activeFilter = document.getElementById('filter-session-course')?.value || 'all';
    const filtered = sessions.filter(
      (s) => activeFilter === 'all' || getSessionDisplayCourse(courseMap, s).key === activeFilter
    );

    if (filtered.length === 0) {
      historyEl.appendChild(
        el('p', {
          className: 'muted-small',
          style: { textAlign: 'center', padding: '1.5rem 0' },
          text: 'No hay sesiones registradas para este filtro.'
        })
      );
    } else {
      filtered.slice(0, 25).forEach((s) => {
        const displayCourse = getSessionDisplayCourse(courseMap, s);
        const cColor = displayCourse.color;
        const cName = displayCourse.name;
        const mins = Number(s.durationMinutes) || 0;
        const hrs = Math.floor(mins / 60);
        const remMins = mins % 60;
        const durStr = hrs > 0 ? `${hrs}h ${remMins}m` : `${remMins} min`;

        historyEl.appendChild(
          el('div', {
            className: 'study-session-item',
            'data-testid': `study-session-${s.id}`,
            style: { borderLeftColor: cColor }
          }, [
            el('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } }, [
              el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, [
                el('span', {
                  style: {
                    fontSize: '0.75rem',
                    fontWeight: '700',
                    color: cColor,
                    background: 'rgba(255,255,255,0.03)',
                    padding: '2px 8px',
                    borderRadius: '12px',
                    border: `1px solid ${cColor}44`
                  },
                  text: cName
                }),
                el('span', { style: { fontSize: '0.92rem', fontWeight: '600' }, text: s.taskText })
              ]),
              el('div', {
                className: 'muted-small',
                text: `📅 ${formatLocalShortDate(s.date) || s.date} • Modo: ${s.mode || 'pomodoro'}${s.notes ? ` • ${s.notes}` : ''}`
              })
            ]),
            el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, [
              el('span', {
                style: {
                  fontSize: '1.05rem',
                  fontWeight: '800',
                  color: 'var(--gold-champagne)',
                  fontFamily: 'var(--serif-font)'
                },
                text: durStr
              }),
              el('button', {
                type: 'button',
                className: 'btn-icon',
                title: 'Editar sesión',
                'data-testid': `edit-study-session-${s.id}`,
                text: '✏️',
                onClick: () => openSessionModal(ctx, s)
              }),
              el('button', {
                type: 'button',
                className: 'btn-icon btn-icon-danger',
                title: 'Eliminar sesión',
                'data-testid': `delete-study-session-${s.id}`,
                text: '🗑️',
                onClick: async () => {
                  const ok = await confirmAction({
                    title: 'Eliminar sesión de estudio',
                    message: `¿Eliminar la sesión "${s.taskText}" (${durStr})?`,
                    confirmText: 'Eliminar',
                    danger: true
                  });
                  if (!ok) return;
                  ctx.updateState((draft) => {
                    draft.study.sessions = (draft.study.sessions || []).filter((item) => item.id !== s.id);
                  });
                  showToast('Sesión eliminada.', 'info');
                }
              })
            ])
          ])
        );
      });
    }
  }

  // Charts
  renderStudyCharts(sessions, courseMap);
}

function renderStudyCharts(sessions, courseMap) {
  const weeklyCanvas = document.getElementById('studyWeeklyChart');
  const courseCanvas = document.getElementById('studyCourseChart');

  try {
    if (weeklyCanvas) {
      const daysLabels = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
      const monday = getLocalWeekStart(new Date());
      const todayIndex = (new Date().getDay() + 6) % 7;

      const hoursPerDay = daysLabels.map((_, idx) => {
        const key = toLocalDateKey(addLocalDays(monday, idx));
        const dayMins = sessions
          .filter((s) => toLocalDateKey(s.date) === key)
          .reduce((sum, s) => sum + (Number(s.durationMinutes) || 0), 0);
        return Number((dayMins / 60).toFixed(2));
      });

      const ctxW = weeklyCanvas.getContext('2d');
      if (ctxW) {
        if (studyWeeklyChartInstance) studyWeeklyChartInstance.destroy();
        studyWeeklyChartInstance = new Chart(ctxW, {
          type: 'bar',
          data: {
            labels: daysLabels,
            datasets: [
              {
                label: 'Horas de Estudio',
                data: hoursPerDay,
                backgroundColor: hoursPerDay.map((_, idx) => (idx === todayIndex ? '#fae8b2' : '#d4af37')),
                borderRadius: 6,
                borderWidth: 1,
                borderColor: 'rgba(255, 245, 210, 0.4)'
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              y: {
                beginAtZero: true,
                grid: { color: 'rgba(255,255,255,0.05)' },
                ticks: { color: '#94a3b8', callback: (v) => `${v}h` }
              },
              x: { grid: { display: false }, ticks: { color: '#94a3b8' } }
            }
          }
        });
      }
    }

    if (courseCanvas) {
      const totals = new Map();
      sessions.forEach((s) => {
        const info = getSessionDisplayCourse(courseMap, s);
        const prev = totals.get(info.key) || { label: info.name, color: info.color, mins: 0 };
        prev.mins += Number(s.durationMinutes) || 0;
        totals.set(info.key, prev);
      });

      const entries = Array.from(totals.values()).filter((e) => e.mins > 0);
      const ctxC = courseCanvas.getContext('2d');
      if (ctxC) {
        if (studyCourseChartInstance) studyCourseChartInstance.destroy();
        studyCourseChartInstance = new Chart(ctxC, {
          type: 'doughnut',
          data: {
            labels: entries.length ? entries.map((e) => e.label) : ['Sin sesiones'],
            datasets: [
              {
                data: entries.length ? entries.map((e) => Number((e.mins / 60).toFixed(2))) : [1],
                backgroundColor: entries.length ? entries.map((e) => e.color) : ['rgba(255,255,255,0.08)'],
                borderColor: '#06070a',
                borderWidth: 2
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: {
                position: 'right',
                labels: { boxWidth: 12, color: '#94a3b8', font: { size: 11 } }
              }
            },
            cutout: '65%'
          }
        });
      }
    }
  } catch {
    // Ignore canvas unavailability
  }
}
