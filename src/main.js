import './styles/dashboard.css';
import gsap from 'gsap';
import { clearElement, el } from './engine/sanitize.js';
import { loadState, resetToBlank, saveState } from './state/storage.js';
import { confirmAction } from './ui/modal.js';
import { showToast } from './ui/toast.js';
import { initOverview, renderOverview } from './modules/overview.js';
import { initCalendarSchedule, renderCalendarSchedule } from './modules/calendarSchedule.js';
import { initTasks, renderTasks } from './modules/tasks.js';
import { initStudyMode, renderStudyMode, startStudyOnTask as focusStudyTask } from './modules/studyMode.js';
import { initFinances, renderFinances } from './modules/finances.js';
import { initResources, renderResources } from './modules/resources.js';
import { initGrades, renderGrades } from './modules/grades.js';
import { openSettingsModal } from './modules/settings.js';

let appState = loadState();
let activeTabId = 'inicio';

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function setMobileDrawer(open) {
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const toggleBtn = document.getElementById('mobile-menu-toggle');
  if (sidebar) sidebar.classList.toggle('open', open);
  if (backdrop) backdrop.classList.toggle('open', open);
  if (toggleBtn) toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function renderBrandAndShell(state) {
  const profile = state.profile || {};
  const prefix = profile.brandPrefix || 'UniFlow';
  const suffix = profile.brandSuffix || 'Dashboard';

  document.title = `${prefix} ${suffix} — Organizador Universitario`;

  const prefixEl = document.getElementById('brand-prefix');
  const suffixEl = document.getElementById('brand-suffix');
  if (prefixEl) prefixEl.textContent = prefix;
  if (suffixEl) suffixEl.textContent = suffix;

  const mobileBrand = document.getElementById('mobile-brand-text');
  if (mobileBrand) {
    clearElement(mobileBrand);
    mobileBrand.appendChild(document.createTextNode(`${prefix} `));
    mobileBrand.appendChild(el('span', { text: suffix }));
  }

  const footerMeta = document.getElementById('sidebar-footer-meta');
  if (footerMeta) {
    footerMeta.textContent = `${profile.career || 'Carrera Universitaria'} • ${profile.termLabel || 'Ciclo Actual'}`;
  }

  const banner = document.getElementById('onboarding-banner');
  if (banner) {
    banner.hidden = Boolean(state.onboardingDismissed);
  }
}

function renderAll() {
  renderBrandAndShell(appState);
  renderOverview(ctx);
  renderCalendarSchedule(ctx);
  renderTasks(ctx);
  renderStudyMode(ctx);
  renderFinances(ctx);
  renderResources(ctx);
  renderGrades(ctx);
}

function switchTab(tabId) {
  activeTabId = tabId;
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `tab-${tabId}`);
  });
  document.querySelectorAll('.nav-item').forEach((btn) => {
    const isMatch = btn.dataset.tab === tabId;
    btn.classList.toggle('active', isMatch);
    btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
  });

  setMobileDrawer(false);

  if (tabId === 'estudio') {
    setTimeout(() => renderStudyMode(ctx), 30);
  } else if (tabId === 'finanzas') {
    setTimeout(() => renderFinances(ctx), 30);
  }
}

const ctx = {
  getState: () => appState,
  setState: (nextState) => {
    saveState(nextState);
    appState = loadState();
    renderAll();
  },
  updateState: (mutator) => {
    mutator(appState);
    saveState(appState);
    appState = loadState();
    renderAll();
  },
  renderAll,
  switchTab,
  openSettings: () => openSettingsModal(ctx),
  startStudyOnTask: (taskId) => focusStudyTask(ctx, taskId)
};

function initGoldCanvas() {
  const canvas = document.getElementById('gold-canvas');
  if (!canvas) return;
  let canvasCtx = null;
  try {
    canvasCtx = canvas.getContext('2d');
  } catch {
    return;
  }
  if (!canvasCtx) return;

  let width = (canvas.width = window.innerWidth);
  let height = (canvas.height = window.innerHeight);
  const mouse = { x: width / 2, y: height / 2, targetX: width / 2, targetY: height / 2 };

  window.addEventListener('resize', () => {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  });

  window.addEventListener('mousemove', (e) => {
    mouse.targetX = e.clientX;
    mouse.targetY = e.clientY;
  });

  const ribbons = [
    { yOffset: 0.35, amp: 75, freq: 0.0018, speed: 0.012, color: 'rgba(255, 242, 204, 0.25)', width: 2.2, phase: 0 },
    { yOffset: 0.42, amp: 95, freq: 0.0014, speed: 0.009, color: 'rgba(236, 208, 120, 0.32)', width: 3.0, phase: 2 },
    { yOffset: 0.48, amp: 110, freq: 0.0012, speed: 0.007, color: 'rgba(212, 175, 55, 0.38)', width: 3.5, phase: 4 },
    { yOffset: 0.56, amp: 85, freq: 0.0016, speed: 0.011, color: 'rgba(184, 134, 11, 0.26)', width: 2.5, phase: 1 },
    { yOffset: 0.64, amp: 60, freq: 0.0022, speed: 0.015, color: 'rgba(255, 235, 150, 0.18)', width: 1.8, phase: 5 }
  ];

  const particles = Array.from({ length: 30 }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    radius: Math.random() * 1.8 + 0.5,
    speedX: (Math.random() - 0.5) * 0.28,
    speedY: (Math.random() - 0.5) * 0.28 - 0.15,
    opacity: Math.random() * 0.5 + 0.2,
    phase: Math.random() * Math.PI * 2
  }));

  let time = 0;

  function drawFrame(animate) {
    canvasCtx.clearRect(0, 0, width, height);

    mouse.x += (mouse.targetX - mouse.x) * 0.05;
    mouse.y += (mouse.targetY - mouse.y) * 0.05;
    const mouseNormY = (mouse.y / Math.max(1, height) - 0.5) * 40;

    if (animate) time += 0.016;

    ribbons.forEach((ribbon, idx) => {
      canvasCtx.save();
      canvasCtx.beginPath();
      canvasCtx.lineWidth = ribbon.width;

      const grad = canvasCtx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, 'rgba(212, 175, 55, 0.05)');
      grad.addColorStop(0.3, ribbon.color);
      grad.addColorStop(0.7, 'rgba(255, 245, 210, 0.4)');
      grad.addColorStop(1, 'rgba(140, 109, 31, 0.08)');

      canvasCtx.strokeStyle = grad;
      canvasCtx.shadowColor = 'rgba(212, 175, 55, 0.28)';
      canvasCtx.shadowBlur = 14;

      const startY = height * ribbon.yOffset + mouseNormY * (idx * 0.2 + 0.5);
      canvasCtx.moveTo(0, startY);

      for (let x = 0; x <= width; x += 18) {
        const wave1 = Math.sin(x * ribbon.freq + time * ribbon.speed + ribbon.phase) * ribbon.amp;
        const wave2 = Math.cos(x * ribbon.freq * 0.6 - time * ribbon.speed * 0.8) * (ribbon.amp * 0.35);
        const mouseEffect = Math.sin((x / Math.max(1, width)) * Math.PI) * mouseNormY;
        canvasCtx.lineTo(x, startY + wave1 + wave2 + mouseEffect);
      }

      canvasCtx.stroke();
      canvasCtx.restore();
    });

    particles.forEach((p) => {
      if (animate) {
        p.x += p.speedX;
        p.y += p.speedY;
        if (p.x < 0) p.x = width;
        if (p.x > width) p.x = 0;
        if (p.y < 0) p.y = height;
        if (p.y > height) p.y = 0;
      }
      const shimmer = p.opacity + Math.sin(time * 2 + p.phase) * 0.18;
      canvasCtx.beginPath();
      canvasCtx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      canvasCtx.fillStyle = `rgba(255, 235, 160, ${Math.max(0.1, shimmer)})`;
      canvasCtx.fill();
    });

    if (animate && !prefersReducedMotion()) {
      requestAnimationFrame(() => drawFrame(true));
    }
  }

  drawFrame(!prefersReducedMotion());
}

function initDelegated3DTilt() {
  let activeCard = null;

  document.addEventListener('mousemove', (e) => {
    if (prefersReducedMotion()) return;
    const card = e.target?.closest?.('.glass-panel, .shortcut, .stat-card');
    if (activeCard && activeCard !== card) {
      activeCard.style.transform = '';
      activeCard = null;
    }
    if (!card) return;
    activeCard = card;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const rotateX = ((y - rect.height / 2) / (rect.height / 2)) * -4.5;
    const rotateY = ((x - rect.width / 2) / (rect.width / 2)) * 4.5;
    card.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateY(-3px)`;
  });

  document.addEventListener('mouseout', (e) => {
    if (!activeCard) return;
    const related = e.relatedTarget;
    if (!related || !activeCard.contains(related)) {
      activeCard.style.transform = '';
      activeCard = null;
    }
  });
}

function runScopedEntranceAnimations() {
  if (prefersReducedMotion()) return;
  try {
    gsap.from('.app-sidebar', { x: -40, opacity: 0, duration: 0.7, ease: 'power3.out', clearProps: 'transform,opacity' });
    gsap.from('#tab-inicio .greeting, #tab-inicio #clock', {
      y: 20,
      opacity: 0,
      duration: 0.65,
      ease: 'power3.out',
      clearProps: 'transform,opacity'
    });
    gsap.from('#tab-inicio .glass-panel', {
      y: 24,
      opacity: 0,
      duration: 0.6,
      stagger: 0.07,
      ease: 'power2.out',
      clearProps: 'transform,opacity'
    });
  } catch {
    // Ignore GSAP errors in non-visual test environments
  }
}

function bindShellEvents() {
  // Navigation tabs
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      if (targetTab) switchTab(targetTab);
    });
  });

  // Mobile menu toggle & backdrop
  const mobileToggle = document.getElementById('mobile-menu-toggle');
  if (mobileToggle) {
    mobileToggle.addEventListener('click', () => {
      const sidebar = document.getElementById('app-sidebar');
      setMobileDrawer(!sidebar?.classList.contains('open'));
    });
  }
  const backdrop = document.getElementById('sidebar-backdrop');
  if (backdrop) {
    backdrop.addEventListener('click', () => setMobileDrawer(false));
  }

  // Settings triggers
  const settingsBtn = document.getElementById('open-settings-btn');
  if (settingsBtn) settingsBtn.addEventListener('click', () => openSettingsModal(ctx));
  const mobileSettingsBtn = document.getElementById('mobile-settings-btn');
  if (mobileSettingsBtn) mobileSettingsBtn.addEventListener('click', () => openSettingsModal(ctx));

  // Onboarding actions
  const onboardCustom = document.getElementById('onboarding-customize-btn');
  if (onboardCustom) {
    onboardCustom.addEventListener('click', () => {
      ctx.updateState((draft) => {
        draft.onboardingDismissed = true;
      });
      openSettingsModal(ctx);
    });
  }

  const onboardBlank = document.getElementById('onboarding-blank-btn');
  if (onboardBlank) {
    onboardBlank.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Empezar en blanco',
        message: '¿Deseas limpiar los datos de demostración para empezar con tu propio horario, cursos y finanzas desde cero?',
        confirmText: 'Sí, empezar en blanco',
        danger: true
      });
      if (!ok) return;
      const blank = resetToBlank();
      blank.onboardingDismissed = true;
      ctx.setState(blank);
      showToast('Listo. Dashboard limpio para tu configuración personal.', 'success');
    });
  }

  const onboardDismiss = document.getElementById('onboarding-dismiss-btn');
  if (onboardDismiss) {
    onboardDismiss.addEventListener('click', () => {
      ctx.updateState((draft) => {
        draft.onboardingDismissed = true;
      });
    });
  }
}

function bootstrap() {
  bindShellEvents();
  initOverview(ctx);
  initCalendarSchedule(ctx);
  initTasks(ctx);
  initStudyMode(ctx);
  initFinances(ctx);
  initResources(ctx);
  initGrades(ctx);

  renderAll();
  switchTab(activeTabId);

  initGoldCanvas();
  initDelegated3DTilt();
  runScopedEntranceAnimations();
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
