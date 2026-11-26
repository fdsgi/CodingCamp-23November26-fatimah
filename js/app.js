/* =============================================
   Expense Tracker — app.js
   Vanilla JS, LocalStorage, Chart.js
   ============================================= */

'use strict';

// ── Constants ──────────────────────────────────
const STORAGE_KEY     = 'expenseTracker_transactions';
const LIMIT_KEY       = 'expenseTracker_spendingLimit';
const THEME_KEY       = 'expenseTracker_theme';

const CATEGORY_EMOJI = {
  Food:      '🍔',
  Transport: '🚌',
  Fun:       '🎉',
};

const CHART_COLORS = {
  Food:      '#f97316',
  Transport: '#3b82f6',
  Fun:       '#a855f7',
};

// ── State ──────────────────────────────────────
let transactions  = loadTransactions();
let spendingLimit = loadLimit();
let sortMode      = 'date-desc';
let chart         = null;

// ── DOM References ─────────────────────────────
const form            = document.getElementById('transactionForm');
const itemNameInput   = document.getElementById('itemName');
const amountInput     = document.getElementById('amount');
const categorySelect  = document.getElementById('category');
const totalBalanceEl  = document.getElementById('totalBalance');
const spendingWarning = document.getElementById('spendingWarning');
const listEl          = document.getElementById('transactionList');
const emptyStateEl    = document.getElementById('emptyState');
const sortSelect      = document.getElementById('sortSelect');
const limitInput      = document.getElementById('spendingLimit');
const setLimitBtn     = document.getElementById('setLimitBtn');
const themeToggle     = document.getElementById('themeToggle');
const themeIcon       = document.getElementById('themeIcon');
const noChartData     = document.getElementById('noChartData');
const chartCanvas     = document.getElementById('spendingChart');

// ── Initialise ─────────────────────────────────
(function init() {
  // Restore saved theme
  const savedTheme = localStorage.getItem(THEME_KEY) || 'light';
  applyTheme(savedTheme);

  // Restore saved limit
  if (spendingLimit !== null) {
    limitInput.value = spendingLimit;
  }

  render();
})();

// ── Event Listeners ────────────────────────────
form.addEventListener('submit', handleAddTransaction);
sortSelect.addEventListener('change', (e) => {
  sortMode = e.target.value;
  renderList();
});
setLimitBtn.addEventListener('click', handleSetLimit);
themeToggle.addEventListener('click', toggleTheme);

// Clear validation state on input
[itemNameInput, amountInput, categorySelect].forEach((el) => {
  el.addEventListener('input', () => clearError(el));
});

// ── Add Transaction ────────────────────────────
function handleAddTransaction(e) {
  e.preventDefault();

  const name     = itemNameInput.value.trim();
  const amount   = parseFloat(amountInput.value);
  const category = categorySelect.value;

  // Validate
  let valid = true;

  if (!name) {
    showError(itemNameInput, 'nameError', 'Item name is required.');
    valid = false;
  }

  if (!amountInput.value || isNaN(amount) || amount <= 0) {
    showError(amountInput, 'amountError', 'Enter a valid amount greater than 0.');
    valid = false;
  }

  if (!category) {
    showError(categorySelect, 'categoryError', 'Please select a category.');
    valid = false;
  }

  if (!valid) return;

  const transaction = {
    id:        crypto.randomUUID(),
    name,
    amount,
    category,
    date:      new Date().toISOString(),
  };

  transactions.push(transaction);
  saveTransactions();
  render();

  // Reset form
  form.reset();
  showToast(`"${name}" added!`);
}

// ── Delete Transaction ─────────────────────────
function handleDelete(id) {
  const item = transactions.find((t) => t.id === id);
  transactions = transactions.filter((t) => t.id !== id);
  saveTransactions();
  render();
  if (item) showToast(`"${item.name}" deleted.`);
}

// ── Spending Limit ─────────────────────────────
function handleSetLimit() {
  const val = parseFloat(limitInput.value);
  if (isNaN(val) || val < 0) {
    showToast('Enter a valid limit (0 or more).');
    return;
  }
  spendingLimit = val;
  localStorage.setItem(LIMIT_KEY, spendingLimit);
  renderBalance();
  renderList();   // re-highlight items
  showToast(`Limit set to ${formatRp(spendingLimit)}.`);
}

// ── Theme ──────────────────────────────────────
function toggleTheme() {
  const current = document.body.getAttribute('data-theme');
  const next    = current === 'light' ? 'dark' : 'light';
  applyTheme(next);
  localStorage.setItem(THEME_KEY, next);
  // Redraw chart so grid lines etc. match
  renderChart();
}

function applyTheme(theme) {
  document.body.setAttribute('data-theme', theme);
  themeIcon.textContent = theme === 'light' ? '🌙' : '☀️';
}

// ── Render (all) ───────────────────────────────
function render() {
  renderBalance();
  renderList();
  renderChart();
}

// ── Balance ────────────────────────────────────
function renderBalance() {
  const total = transactions.reduce((sum, t) => sum + t.amount, 0);
  totalBalanceEl.textContent = formatRp(total);

  if (spendingLimit !== null && spendingLimit > 0 && total > spendingLimit) {
    spendingWarning.classList.remove('hidden');
  } else {
    spendingWarning.classList.add('hidden');
  }
}

// ── Transaction List ───────────────────────────
function renderList() {
  const sorted = getSorted([...transactions]);

  // Clear existing items (keep empty-state element)
  Array.from(listEl.children).forEach((child) => {
    if (child !== emptyStateEl) child.remove();
  });

  if (sorted.length === 0) {
    emptyStateEl.classList.remove('hidden');
    return;
  }

  emptyStateEl.classList.add('hidden');

  sorted.forEach((t) => {
    const isOver = spendingLimit !== null && spendingLimit > 0 && t.amount > spendingLimit;
    const li = document.createElement('li');
    li.className = `transaction-item${isOver ? ' over-limit' : ''}`;
    li.dataset.id = t.id;

    li.innerHTML = `
      <div class="category-badge ${t.category}" title="${t.category}">
        ${CATEGORY_EMOJI[t.category] || '💰'}
      </div>
      <div class="item-details">
        <div class="item-name">${escapeHtml(t.name)}</div>
        <div class="item-meta">${t.category} · ${formatDate(t.date)}</div>
      </div>
      <span class="item-amount">${formatRp(t.amount)}</span>
      <button class="btn btn-danger" data-id="${t.id}" title="Delete transaction">✕</button>
    `;

    li.querySelector('.btn-danger').addEventListener('click', () => handleDelete(t.id));
    listEl.appendChild(li);
  });
}

// ── Sorting ────────────────────────────────────
function getSorted(arr) {
  switch (sortMode) {
    case 'date-asc':
      return arr.sort((a, b) => new Date(a.date) - new Date(b.date));
    case 'date-desc':
      return arr.sort((a, b) => new Date(b.date) - new Date(a.date));
    case 'amount-desc':
      return arr.sort((a, b) => b.amount - a.amount);
    case 'amount-asc':
      return arr.sort((a, b) => a.amount - b.amount);
    case 'category':
      return arr.sort((a, b) => a.category.localeCompare(b.category));
    default:
      return arr;
  }
}

// ── Chart ──────────────────────────────────────
function renderChart() {
  const totals = { Food: 0, Transport: 0, Fun: 0 };
  transactions.forEach((t) => {
    if (totals[t.category] !== undefined) totals[t.category] += t.amount;
  });

  const categories = Object.keys(totals).filter((k) => totals[k] > 0);
  const hasData    = categories.length > 0;

  noChartData.style.display = hasData ? 'none' : 'block';
  chartCanvas.style.display = hasData ? 'block' : 'none';

  if (!hasData) {
    if (chart) { chart.destroy(); chart = null; }
    return;
  }

  const data   = categories.map((k) => totals[k]);
  const colors = categories.map((k) => CHART_COLORS[k]);
  const labels = categories.map((k) => `${CATEGORY_EMOJI[k]} ${k}`);

  const isDark    = document.body.getAttribute('data-theme') === 'dark';
  const textColor = isDark ? '#94a3b8' : '#718096';

  if (chart) {
    chart.data.labels              = labels;
    chart.data.datasets[0].data   = data;
    chart.data.datasets[0].backgroundColor = colors;
    chart.options.plugins.legend.labels.color = textColor;
    chart.update();
    return;
  }

  chart = new Chart(chartCanvas, {
    type: 'pie',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: colors,
        borderWidth: 2,
        borderColor: isDark ? '#1e293b' : '#ffffff',
        hoverOffset: 8,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            color: textColor,
            padding: 14,
            font: { size: 12, weight: '600' },
          },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${formatRp(ctx.parsed)}`,
          },
        },
      },
    },
  });
}

// ── Validation Helpers ─────────────────────────
function showError(input, errorId, message) {
  input.classList.add('invalid');
  document.getElementById(errorId).textContent = message;
}

function clearError(input) {
  input.classList.remove('invalid');
  const map = {
    itemName: 'nameError',
    amount:   'amountError',
    category: 'categoryError',
  };
  const errId = map[input.id];
  if (errId) document.getElementById(errId).textContent = '';
}

// ── Toast ──────────────────────────────────────
let toastTimer = null;

function showToast(message) {
  let toast = document.querySelector('.toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'toast';
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.classList.add('show');

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
}

// ── Persistence ────────────────────────────────
function loadTransactions() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function saveTransactions() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}

function loadLimit() {
  const val = localStorage.getItem(LIMIT_KEY);
  return val !== null ? parseFloat(val) : null;
}

// ── Utilities ──────────────────────────────────
function formatRp(amount) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
