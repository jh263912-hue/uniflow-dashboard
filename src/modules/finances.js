import Chart from 'chart.js/auto';
import { addLocalDays, formatLocalShortDate, getLocalWeekStart, toLocalDateKey } from '../engine/dates.js';
import { clearElement, el } from '../engine/sanitize.js';
import { closeModal, confirmAction, openModal } from '../ui/modal.js';
import { showToast } from '../ui/toast.js';

const PALETTE = [
  '#f59e0b',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#10b981',
  '#06b6d4',
  '#ef4444',
  '#d4af37',
  '#94a3b8'
];

const DEFAULT_CAT_ICONS = {
  Comida: '🍔',
  Transporte: '🚌',
  Materiales: '📚',
  Ocio: '🎮',
  Otros: '📦',
  Ingreso: '💰'
};

let financeChartInstance = null;
let currentChartType = 'daily';

function getCategoryColor(categories, categoryName) {
  const idx = Math.max(0, categories.indexOf(categoryName));
  return PALETTE[idx % PALETTE.length];
}

function getCategoryIcon(categoryName) {
  return DEFAULT_CAT_ICONS[categoryName] || '🏷️';
}

function csvCell(value) {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

function exportFinancesCsv(state) {
  const rows = [
    ['Fecha', 'Concepto', 'Categoria', 'Tipo', 'Monto'].map(csvCell).join(',')
  ];
  (state.finances?.transactions || []).forEach((tx) => {
    rows.push(
      [tx.date, tx.concept, tx.category, tx.type, Number(tx.amount || 0).toFixed(2)]
        .map(csvCell)
        .join(',')
    );
  });

  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'finanzas_dashboard.csv';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Archivo finanzas_dashboard.csv exportado.', 'success');
}

function openCategoriesModal(ctx) {
  const state = ctx.getState();
  const categories = state.finances?.categories || [];

  const wrapper = el('div', { className: 'stacked-form' });
  const listEl = el('div', { className: 'task-list' });

  categories.forEach((cat) => {
    listEl.appendChild(
      el('div', { className: 'tx-item', 'data-testid': `finance-category-row-${cat}` }, [
        el('div', { className: 'tx-left' }, [
          el('span', { text: getCategoryIcon(cat) }),
          el('span', { style: { fontWeight: '600' }, text: cat })
        ]),
        el('div', { className: 'tx-right' }, [
          el('button', {
            type: 'button',
            className: 'btn-icon',
            title: 'Renombrar categoría',
            'data-testid': `rename-cat-${cat}`,
            text: '✏️',
            onClick: () => openRenameCategoryModal(ctx, cat)
          }),
          el('button', {
            type: 'button',
            className: 'btn-icon btn-icon-danger',
            title: 'Eliminar categoría',
            'data-testid': `delete-cat-${cat}`,
            text: '🗑️',
            onClick: async () => {
              const currentCats = ctx.getState().finances?.categories || [];
              if (currentCats.length <= 1) {
                showToast('Debe existir al menos una categoría de gasto.', 'warning');
                return;
              }
              const remaining = currentCats.filter((c) => c !== cat);
              const fallbackCat = remaining.includes('Otros') ? 'Otros' : remaining[0];
              const ok = await confirmAction({
                title: 'Eliminar categoría',
                message: `¿Eliminar la categoría "${cat}"? Los movimientos existentes en "${cat}" se reasignarán a "${fallbackCat}".`,
                confirmText: 'Eliminar',
                danger: true
              });
              if (!ok) return;

              ctx.updateState((draft) => {
                draft.finances.categories = remaining;
                draft.finances.transactions = (draft.finances.transactions || []).map((tx) =>
                  tx.type === 'gasto' && tx.category === cat
                    ? { ...tx, category: fallbackCat }
                    : tx
                );
              });
              showToast(`Categoría "${cat}" eliminada.`, 'info');
              openCategoriesModal(ctx);
            }
          })
        ])
      ])
    );
  });

  const newCatInput = el('input', {
    type: 'text',
    id: 'new-finance-category',
    'data-testid': 'new-finance-category-input',
    placeholder: 'Ej: Suscripciones, Salud, Vivienda...',
    required: true
  });

  const addForm = el('form', {
    className: 'settings-section stacked-form',
    'data-testid': 'add-category-form',
    onSubmit: (e) => {
      e.preventDefault();
      const name = newCatInput.value.trim();
      if (!name) return;
      const currentCats = ctx.getState().finances?.categories || [];
      if (currentCats.some((c) => c.toLowerCase() === name.toLowerCase())) {
        showToast('Esa categoría ya existe.', 'warning');
        return;
      }
      ctx.updateState((draft) => {
        draft.finances.categories = [...(draft.finances.categories || []), name];
      });
      showToast(`Categoría "${name}" añadida.`, 'success');
      openCategoriesModal(ctx);
    }
  }, [
    el('h4', { className: 'settings-section-title', text: '+ Nueva Categoría de Gasto' }),
    el('div', { className: 'form-grid-2' }, [
      newCatInput,
      el('button', {
        type: 'submit',
        className: 'btn-primary',
        'data-testid': 'add-category-submit-btn',
        text: 'Agregar Categoría'
      })
    ])
  ]);

  wrapper.appendChild(listEl);
  wrapper.appendChild(addForm);
  wrapper.appendChild(
    el('div', { className: 'modal-actions' }, [
      el('button', { type: 'button', className: 'btn-secondary', text: 'Cerrar', onClick: closeModal })
    ])
  );

  openModal({
    title: 'Gestionar Categorías de Gastos',
    content: wrapper
  });
}

function openRenameCategoryModal(ctx, oldName) {
  const input = el('input', {
    type: 'text',
    value: oldName,
    'data-testid': 'rename-category-input',
    required: true
  });

  const form = el('form', {
    className: 'stacked-form',
    onSubmit: (e) => {
      e.preventDefault();
      const newName = input.value.trim();
      if (!newName) return;
      if (newName === oldName) {
        openCategoriesModal(ctx);
        return;
      }
      const currentCats = ctx.getState().finances?.categories || [];
      if (currentCats.some((c) => c.toLowerCase() === newName.toLowerCase())) {
        showToast('Ya existe otra categoría con ese nombre.', 'warning');
        return;
      }
      ctx.updateState((draft) => {
        draft.finances.categories = (draft.finances.categories || []).map((c) =>
          c === oldName ? newName : c
        );
        draft.finances.transactions = (draft.finances.transactions || []).map((tx) =>
          tx.type === 'gasto' && tx.category === oldName ? { ...tx, category: newName } : tx
        );
      });
      showToast(`Categoría renombrada a "${newName}".`, 'success');
      openCategoriesModal(ctx);
    }
  }, [
    el('div', {}, [el('label', { className: 'form-label', text: 'Nuevo nombre' }), input]),
    el('div', { className: 'modal-actions' }, [
      el('button', { type: 'button', className: 'btn-secondary', text: 'Volver', onClick: () => openCategoriesModal(ctx) }),
      el('button', { type: 'submit', className: 'btn-primary', 'data-testid': 'rename-category-save-btn', text: 'Guardar' })
    ])
  ]);

  openModal({ title: `Renombrar "${oldName}"`, content: form });
}

function openEditTransactionModal(ctx, tx) {
  const state = ctx.getState();
  const categories = state.finances?.categories || ['Otros'];

  const typeSelect = el('select', { className: 'custom-select' }, [
    el('option', { value: 'gasto', selected: tx.type === 'gasto', text: '🔴 Gasto' }),
    el('option', { value: 'ingreso', selected: tx.type === 'ingreso', text: '🟢 Ingreso' })
  ]);
  const conceptInput = el('input', { type: 'text', value: tx.concept, required: true });
  const amountInput = el('input', {
    type: 'number',
    step: '0.01',
    min: '0.01',
    value: String(tx.amount),
    required: true
  });
  const catSelect = el('select', { className: 'custom-select' });
  const syncCatOptions = () => {
    clearElement(catSelect);
    if (typeSelect.value === 'ingreso') {
      catSelect.disabled = true;
      catSelect.appendChild(el('option', { value: 'Ingreso', text: '💰 Ingreso' }));
    } else {
      catSelect.disabled = false;
      categories.forEach((cat) => {
        catSelect.appendChild(
          el('option', { value: cat, selected: tx.category === cat, text: `${getCategoryIcon(cat)} ${cat}` })
        );
      });
    }
  };
  syncCatOptions();
  typeSelect.addEventListener('change', syncCatOptions);

  const dateInput = el('input', {
    type: 'date',
    value: toLocalDateKey(tx.date) || toLocalDateKey(new Date()),
    required: true
  });

  const form = el('form', {
    className: 'stacked-form',
    onSubmit: (e) => {
      e.preventDefault();
      const concept = conceptInput.value.trim();
      const amount = Number(amountInput.value);
      if (!concept || !Number.isFinite(amount) || amount <= 0) {
        showToast('Ingresa un concepto y monto válido.', 'warning');
        return;
      }
      ctx.updateState((draft) => {
        const target = (draft.finances.transactions || []).find((item) => item.id === tx.id);
        if (target) {
          target.type = typeSelect.value;
          target.concept = concept;
          target.amount = amount;
          target.category = typeSelect.value === 'ingreso' ? 'Ingreso' : catSelect.value;
          target.date = `${dateInput.value}T12:00:00`;
        }
      });
      closeModal();
      showToast('Movimiento actualizado.', 'success');
    }
  }, [
    el('div', { className: 'form-grid-2' }, [
      el('div', {}, [el('label', { className: 'form-label', text: 'Tipo' }), typeSelect]),
      el('div', {}, [el('label', { className: 'form-label', text: 'Fecha' }), dateInput])
    ]),
    el('div', {}, [el('label', { className: 'form-label', text: 'Concepto' }), conceptInput]),
    el('div', { className: 'form-grid-2' }, [
      el('div', {}, [el('label', { className: 'form-label', text: `Monto (${state.profile?.currencySymbol || '$'})` }), amountInput]),
      el('div', {}, [el('label', { className: 'form-label', text: 'Categoría' }), catSelect])
    ]),
    el('div', { className: 'modal-actions' }, [
      el('button', { type: 'button', className: 'btn-secondary', text: 'Cancelar', onClick: closeModal }),
      el('button', { type: 'submit', className: 'btn-primary', text: 'Guardar Cambios' })
    ])
  ]);

  openModal({ title: 'Editar Movimiento', content: form });
}

function syncFinanceCategorySelects(state) {
  const categories = state.finances?.categories || [];
  const typeEl = document.getElementById('f-type');
  const catEl = document.getElementById('f-category');
  if (catEl) {
    const prev = catEl.value;
    clearElement(catEl);
    if (typeEl && typeEl.value === 'ingreso') {
      catEl.disabled = true;
      catEl.appendChild(el('option', { value: 'Ingreso', text: '💰 Ingreso' }));
    } else {
      catEl.disabled = false;
      categories.forEach((cat) => {
        catEl.appendChild(el('option', { value: cat, text: `${getCategoryIcon(cat)} ${cat}` }));
      });
      if (prev && categories.includes(prev)) {
        catEl.value = prev;
      }
    }
  }

  const filterEl = document.getElementById('finance-filter-category');
  if (filterEl) {
    const prevFilter = filterEl.value || 'all';
    clearElement(filterEl);
    filterEl.appendChild(el('option', { value: 'all', text: 'Todas las categorías' }));
    filterEl.appendChild(el('option', { value: 'Ingreso', text: 'Ingresos' }));
    categories.forEach((cat) => {
      filterEl.appendChild(el('option', { value: cat, text: cat }));
    });
    if (
      prevFilter === 'all' ||
      prevFilter === 'Ingreso' ||
      categories.includes(prevFilter)
    ) {
      filterEl.value = prevFilter;
    } else {
      filterEl.value = 'all';
    }
  }
}

export function initFinances(ctx) {
  const form = document.getElementById('finance-form');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const type = document.getElementById('f-type')?.value || 'gasto';
      const concept = document.getElementById('f-concept')?.value.trim() || '';
      const amount = Number(document.getElementById('f-amount')?.value);
      const category =
        type === 'ingreso'
          ? 'Ingreso'
          : document.getElementById('f-category')?.value || 'Otros';

      if (!concept || !Number.isFinite(amount) || amount <= 0) {
        showToast('Ingresa un concepto y monto válido mayor a 0.', 'warning');
        return;
      }

      const now = new Date();
      const localStamp = `${toLocalDateKey(now)}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`;

      ctx.updateState((draft) => {
        draft.finances.transactions = draft.finances.transactions || [];
        draft.finances.transactions.unshift({
          id: Date.now(),
          type,
          concept,
          amount,
          category,
          date: localStamp
        });
      });

      form.reset();
      syncFinanceCategorySelects(ctx.getState());
      showToast('Movimiento registrado.', 'success');
    });
  }

  const typeSelect = document.getElementById('f-type');
  if (typeSelect) {
    typeSelect.addEventListener('change', () => syncFinanceCategorySelects(ctx.getState()));
  }

  const dailyBtn = document.getElementById('finance-chart-daily');
  const weeklyBtn = document.getElementById('finance-chart-weekly');
  const setChartMode = (mode) => {
    currentChartType = mode;
    if (dailyBtn) dailyBtn.classList.toggle('active', mode === 'daily');
    if (weeklyBtn) weeklyBtn.classList.toggle('active', mode === 'weekly');
    renderFinances(ctx);
  };
  if (dailyBtn) dailyBtn.addEventListener('click', () => setChartMode('daily'));
  if (weeklyBtn) weeklyBtn.addEventListener('click', () => setChartMode('weekly'));

  const manageCatsBtn = document.getElementById('manage-categories-btn');
  if (manageCatsBtn) {
    manageCatsBtn.addEventListener('click', () => openCategoriesModal(ctx));
  }

  const exportBtn = document.getElementById('export-finances-csv-btn');
  if (exportBtn) {
    exportBtn.addEventListener('click', () => exportFinancesCsv(ctx.getState()));
  }

  const searchInput = document.getElementById('finance-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', () => renderFinances(ctx));
  }

  const filterCat = document.getElementById('finance-filter-category');
  if (filterCat) {
    filterCat.addEventListener('change', () => renderFinances(ctx));
  }
}

export function renderFinances(ctx) {
  const state = ctx.getState();
  const currency = state.profile?.currencySymbol || '$';
  const categories = state.finances?.categories || [];
  const transactions = state.finances?.transactions || [];

  syncFinanceCategorySelects(state);

  const amountLabel = document.getElementById('f-amount-label');
  if (amountLabel) amountLabel.textContent = `Monto (${currency})`;

  const dailyBtn = document.getElementById('finance-chart-daily');
  const weeklyBtn = document.getElementById('finance-chart-weekly');
  if (dailyBtn) dailyBtn.classList.toggle('active', currentChartType === 'daily');
  if (weeklyBtn) weeklyBtn.classList.toggle('active', currentChartType === 'weekly');

  const now = new Date();
  const currentWeekStartKey = toLocalDateKey(getLocalWeekStart(now));
  const thirtyDaysAgoKey = toLocalDateKey(addLocalDays(now, -29));

  let totalIncome = 0;
  let totalExpenses = 0;
  let weeklyExpenses = 0;
  let recentExpenseTotal = 0;
  const recentExpenseDays = new Set();

  transactions.forEach((tx) => {
    const amount = Number(tx.amount) || 0;
    const txKey = toLocalDateKey(tx.date);
    if (tx.type === 'ingreso') {
      totalIncome += amount;
    } else {
      totalExpenses += amount;
      if (txKey && txKey >= currentWeekStartKey) {
        weeklyExpenses += amount;
      }
      if (txKey && txKey >= thirtyDaysAgoKey) {
        recentExpenseTotal += amount;
        recentExpenseDays.add(txKey);
      }
    }
  });

  const setText = (id, text) => {
    const node = document.getElementById(id);
    if (node) node.textContent = text;
  };

  setText('total-balance', `${currency} ${(totalIncome - totalExpenses).toFixed(2)}`);
  setText('total-expenses', `${currency} ${totalExpenses.toFixed(2)}`);
  setText('total-income', `${currency} ${totalIncome.toFixed(2)}`);
  setText('weekly-expense-current', `${currency} ${weeklyExpenses.toFixed(2)}`);

  const dailyAvg = recentExpenseTotal / Math.max(1, recentExpenseDays.size);
  setText('daily-average', `${currency} ${dailyAvg.toFixed(2)}`);

  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const currentMonthExpenses = transactions
    .filter((tx) => tx.type === 'gasto' && toLocalDateKey(tx.date).startsWith(currentMonthPrefix))
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const monthlyProj = (currentMonthExpenses / Math.max(1, now.getDate())) * daysInMonth;
  setText('monthly-projection', `${currency} ${monthlyProj.toFixed(2)}`);

  // Transactions list
  const listEl = document.getElementById('tx-list-container');
  if (listEl) {
    clearElement(listEl);
    const searchQuery = (document.getElementById('finance-search-input')?.value || '').trim().toLowerCase();
    const catFilter = document.getElementById('finance-filter-category')?.value || 'all';

    const filtered = transactions.filter((tx) => {
      const matchQuery =
        !searchQuery ||
        tx.concept.toLowerCase().includes(searchQuery) ||
        tx.category.toLowerCase().includes(searchQuery);
      const matchCat = catFilter === 'all' || tx.category === catFilter;
      return matchQuery && matchCat;
    });

    if (filtered.length === 0) {
      listEl.appendChild(
        el('p', {
          className: 'muted-small',
          style: { textAlign: 'center', padding: '1.5rem 0' },
          text: 'No hay movimientos registrados para este filtro.'
        })
      );
    } else {
      filtered.slice(0, 30).forEach((tx) => {
        const isIncome = tx.type === 'ingreso';
        listEl.appendChild(
          el('div', { className: 'tx-item', 'data-testid': `finance-tx-${tx.id}` }, [
            el('div', { className: 'tx-left' }, [
              el('div', {
                className: 'tx-icon',
                style: {
                  background: isIncome ? 'rgba(16,185,129,0.12)' : 'rgba(212,175,55,0.12)',
                  color: isIncome ? 'var(--success)' : 'var(--accent)'
                },
                text: getCategoryIcon(tx.category)
              }),
              el('div', { className: 'tx-details' }, [
                el('span', { className: 'tx-title', text: tx.concept }),
                el('span', {
                  className: 'tx-cat',
                  text: `${tx.category} • ${formatLocalShortDate(tx.date) || tx.date}`
                })
              ])
            ]),
            el('div', { className: 'tx-right' }, [
              el('span', {
                className: `tx-amount ${tx.type}`,
                text: `${isIncome ? '+' : '-'}${currency} ${Number(tx.amount || 0).toFixed(2)}`
              }),
              el('button', {
                type: 'button',
                className: 'btn-icon',
                title: 'Editar movimiento',
                text: '✏️',
                onClick: () => openEditTransactionModal(ctx, tx)
              }),
              el('button', {
                type: 'button',
                className: 'btn-icon btn-icon-danger',
                title: 'Eliminar movimiento',
                'data-testid': `delete-tx-${tx.id}`,
                text: '🗑️',
                onClick: async () => {
                  const ok = await confirmAction({
                    title: 'Eliminar movimiento',
                    message: `¿Eliminar "${tx.concept}"?`,
                    confirmText: 'Eliminar',
                    danger: true
                  });
                  if (!ok) return;
                  ctx.updateState((draft) => {
                    draft.finances.transactions = (draft.finances.transactions || []).filter(
                      (item) => item.id !== tx.id
                    );
                  });
                  showToast('Movimiento eliminado.', 'info');
                }
              })
            ])
          ])
        );
      });
    }
  }

  // Chart.js render
  const canvas = document.getElementById('financeChart');
  if (canvas) {
    let labels = [];
    let datasets = [];

    if (currentChartType === 'daily') {
      const dayKeys = Array.from({ length: 7 }, (_, i) =>
        toLocalDateKey(addLocalDays(now, -(6 - i)))
      );
      datasets = categories.map((cat) => {
        const color = getCategoryColor(categories, cat);
        return {
          label: cat,
          data: dayKeys.map((key) =>
            transactions
              .filter((tx) => tx.type === 'gasto' && tx.category === cat && toLocalDateKey(tx.date) === key)
              .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0)
          ),
          borderColor: color,
          backgroundColor: `${color}22`,
          fill: true,
          tension: 0.35
        };
      });
      labels = dayKeys.map((k) => formatLocalShortDate(k));
    } else {
      const weekStarts = [3, 2, 1, 0].map((offset) => getLocalWeekStart(addLocalDays(now, -offset * 7)));
      labels = ['Hace 3 sem', 'Hace 2 sem', 'Semana ant.', 'Esta semana'];
      datasets = categories.map((cat) => {
        const color = getCategoryColor(categories, cat);
        return {
          label: cat,
          data: weekStarts.map((ws) => {
            const startKey = toLocalDateKey(ws);
            const endKey = toLocalDateKey(addLocalDays(ws, 6));
            return transactions
              .filter((tx) => {
                const k = toLocalDateKey(tx.date);
                return tx.type === 'gasto' && tx.category === cat && k >= startKey && k <= endKey;
              })
              .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
          }),
          backgroundColor: color,
          borderRadius: 6
        };
      });
    }

    try {
      const chartCtx = canvas.getContext('2d');
      if (chartCtx) {
        if (financeChartInstance) {
          financeChartInstance.destroy();
        }
        financeChartInstance = new Chart(chartCtx, {
          type: currentChartType === 'daily' ? 'line' : 'bar',
          data: { labels, datasets },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              y: {
                beginAtZero: true,
                grid: { color: 'rgba(255,255,255,0.05)' },
                ticks: {
                  color: '#94a3b8',
                  callback: (val) => `${currency} ${val}`
                }
              },
              x: {
                grid: { display: false },
                ticks: { color: '#94a3b8' },
                stacked: currentChartType === 'weekly'
              }
            }
          }
        });
      }
    } catch {
      // Canvas context unavailable (e.g. headless DOM test without canvas support)
    }
  }

  // Legends
  const legendsEl = document.getElementById('chart-legends');
  if (legendsEl) {
    clearElement(legendsEl);
    categories.forEach((cat) => {
      const color = getCategoryColor(categories, cat);
      legendsEl.appendChild(
        el('div', { className: 'legend-item' }, [
          el('span', { className: 'legend-dot', style: { background: color } }),
          document.createTextNode(cat)
        ])
      );
    });
  }
}
