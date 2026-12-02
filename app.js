/* ===== Учёт доходов и расходов — логика приложения ===== */

'use strict';

/* ---------- Константы ---------- */

const STORAGE_KEY = 'rabota1_operations_v1';

const CATEGORIES = {
  income:  ['Зарплата', 'Фриланс', 'Проценты', 'Подарки', 'Прочий доход'],
  expense: ['Продукты', 'Транспорт', 'Жильё', 'Развлечения', 'Здоровье', 'Одежда', 'Связь и интернет', 'Прочий расход']
};

const COLORS = [
  '#2f6df6', '#12a150', '#e8622c', '#9b51e0', '#f2c94c',
  '#00a8c8', '#eb5757', '#7a5af8', '#27ae60', '#ef8f3c'
];

const MONTH_NAMES = [
  'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
  'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'
];

/* ---------- Состояние ---------- */

let operations = load();          // {id, date, type, category, amount, comment}
let editingId = null;             // id редактируемой операции или null
let pendingDeleteId = null;       // операция, ожидающая подтверждения удаления

const filters = { type: 'all', category: 'all', month: 'all' };

/* ---------- Утилиты ---------- */

const $ = (sel) => document.querySelector(sel);

function uid() {
  return 'op_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

function money(n) {
  return new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  }).format(n) + ' ₽';
}

function fmtDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7); // 'YYYY-MM'
}

function monthTitle(ym) {
  const [y, m] = ym.split('-');
  return `${MONTH_NAMES[Number(m) - 1]} ${y}`;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/* ---------- Хранение (localStorage) ---------- */

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(o =>
      o && o.id && o.date && o.type && o.category &&
      typeof o.amount === 'number' && isFinite(o.amount)
    );
  } catch (e) {
    console.warn('Не удалось прочитать данные:', e);
    return [];
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(operations));
  } catch (e) {
    console.warn('Не удалось сохранить данные:', e);
  }
}

/* ---------- Валидация ---------- */

/**
 * Сумма должна быть числом больше нуля.
 * Пустое поле, буквы, ноль и отрицательное значение — не сохраняются.
 */
function parseAmount(raw) {
  const s = String(raw ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (s === '') {
    return { ok: false, msg: 'Введите сумму' };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) {
    return { ok: false, msg: 'Сумма должна быть числом, например 1500' };
  }
  const value = parseFloat(s);
  if (!isFinite(value)) {
    return { ok: false, msg: 'Некорректная сумма' };
  }
  if (value <= 0) {
    return { ok: false, msg: 'Сумма должна быть больше нуля' };
  }
  return { ok: true, value: round2(value) };
}

function setHint(inputEl, hintEl, message) {
  if (message) {
    inputEl.classList.add('invalid');
    hintEl.textContent = message;
    hintEl.classList.add('error');
  } else {
    inputEl.classList.remove('invalid');
    hintEl.textContent = '';
    hintEl.classList.remove('error');
  }
}

function clearFormHints() {
  setHint($('#fDate'), $('#hintDate'), '');
  setHint($('#fCategory'), $('#hintCategory'), '');
  setHint($('#fAmount'), $('#hintAmount'), '');
}

/* ---------- Категории ---------- */

function currentFormType() {
  return document.querySelector('input[name="opType"]:checked').value;
}

function fillFormCategories(selected) {
  const select = $('#fCategory');
  const type = currentFormType();
  select.innerHTML = '';
  for (const cat of CATEGORIES[type]) {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    select.appendChild(opt);
  }
  if (selected && CATEGORIES[type].includes(selected)) {
    select.value = selected;
  }
}

function allCategories() {
  return [...CATEGORIES.income, ...CATEGORIES.expense];
}

function fillFilterCategories() {
  const select = $('#fCat');
  const current = filters.category;
  select.innerHTML = '<option value="all">Все категории</option>';

  const addGroup = (title, list) => {
    const g = document.createElement('optgroup');
    g.label = title;
    list.forEach(cat => {
      const o = document.createElement('option');
      o.value = cat;
      o.textContent = cat;
      g.appendChild(o);
    });
    select.appendChild(g);
  };

  addGroup('Доходы', CATEGORIES.income);
  addGroup('Расходы', CATEGORIES.expense);

  select.value = allCategories().includes(current) ? current : 'all';
  filters.category = select.value;
}

function fillFilterMonths() {
  const select = $('#fMonth');
  const current = filters.month;
  const months = getMonths();
  select.innerHTML = '<option value="all">Все месяцы</option>';
  months.forEach(m => {
    const o = document.createElement('option');
    o.value = m;
    o.textContent = monthTitle(m);
    select.appendChild(o);
  });
  select.value = months.includes(current) ? current : 'all';
  filters.month = select.value;
}

function getMonths() {
  const set = new Set(operations.map(o => o.date.slice(0, 7)));
  set.add(currentMonth());
  return Array.from(set).sort().reverse();
}

/* ---------- Расчёты ---------- */

function totals(list) {
  let income = 0, expense = 0;
  for (const o of list) {
    if (o.type === 'income') income += o.amount;
    else expense += o.amount;
  }
  income = round2(income);
  expense = round2(expense);
  return { income, expense, diff: round2(income - expense) };
}

function byCategory(list) {
  const map = new Map();
  for (const o of list) {
    const key = o.type + '|' + o.category;
    map.set(key, (map.get(key) || 0) + o.amount);
  }
  return Array.from(map, ([key, sum]) => {
    const [type, category] = key.split('|');
    return { type, category, sum: round2(sum) };
  });
}

function filteredOperations() {
  return operations.filter(o => {
    if (filters.type !== 'all' && o.type !== filters.type) return false;
    if (filters.category !== 'all' && o.category !== filters.category) return false;
    if (filters.month !== 'all' && o.date.slice(0, 7) !== filters.month) return false;
    return true;
  });
}

/* ---------- Отрисовка: баланс ---------- */

function renderBalance() {
  const t = totals(operations);
  const el = $('#balanceValue');
  el.textContent = money(t.diff);
  el.classList.toggle('pos', t.diff > 0);
  el.classList.toggle('neg', t.diff < 0);

  $('#totalIncome').textContent = money(t.income);
  $('#totalExpense').textContent = money(t.expense);
  $('#totalCount').textContent = String(operations.length);
}

/* ---------- Отрисовка: сводка за месяц ---------- */

function renderSummary() {
  const month = $('#sumMonth').value || currentMonth();
  const list = operations.filter(o => o.date.slice(0, 7) === month);
  const t = totals(list);

  $('#sumIncome').textContent = money(t.income);
  $('#sumExpense').textContent = money(t.expense);

  const diffEl = $('#sumDiff');
  diffEl.textContent = money(t.diff);
  diffEl.classList.toggle('pos', t.diff >= 0);
  diffEl.classList.toggle('neg', t.diff < 0);

  renderChart(list);
  renderCategorySummary(list);
}

function renderChart(list) {
  const svg = $('#donut');
  const g = $('#donutSegments');
  const area = svg.closest('.chart-area');
  const legend = $('#legend');

  const groups = byCategory(list).sort((a, b) => b.sum - a.sum);
  const total = round2(groups.reduce((s, x) => s + x.sum, 0));

  legend.innerHTML = '';
  g.innerHTML = '';

  if (total <= 0 || groups.length === 0) {
    area.classList.add('empty');   // состояние «Нет данных»
    $('#donutTotal').textContent = '';
    return;
  }
  area.classList.remove('empty');

  const R = 74;                       // радиус окружности
  const C = 2 * Math.PI * R;          // длина окружности
  let offset = 0;                     // смещение сегмента

  groups.forEach((grp, i) => {
    const share = grp.sum / total;
    const len = share * C;

    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', 110);
    circle.setAttribute('cy', 110);
    circle.setAttribute('r', R);
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', COLORS[i % COLORS.length]);
    circle.setAttribute('stroke-width', 36);
    circle.setAttribute('stroke-dasharray', `${len} ${C - len}`);
    circle.setAttribute('stroke-dashoffset', `${-offset}`);
    circle.setAttribute('stroke-linecap', 'butt');
    g.appendChild(circle);

    const li = document.createElement('li');
    li.innerHTML =
      `<span class="dot" style="background:${COLORS[i % COLORS.length]}"></span>` +
      `<span class="lg-name">${escapeHtml(grp.category)} · ${grp.type === 'income' ? 'доход' : 'расход'}</span>` +
      `<span class="lg-pct">${(share * 100).toFixed(1)}%</span>` +
      `<span class="lg-val">${money(grp.sum)}</span>`;
    legend.appendChild(li);

    offset += len;
  });

  $('#donutTotal').textContent = money(total);
}

function renderCategorySummary(list) {
  const wrap = $('#catSummary');
  wrap.innerHTML = '';

  if (!list.length) {
    wrap.innerHTML = '<p class="cat-empty">За выбранный месяц операций нет.</p>';
    return;
  }

  const groups = byCategory(list);
  const incomeGroups = groups.filter(g => g.type === 'income').sort((a, b) => b.sum - a.sum);
  const expenseGroups = groups.filter(g => g.type === 'expense').sort((a, b) => b.sum - a.sum);

  const addRow = (grp) => {
    const row = document.createElement('div');
    row.className = 'cat-row ' + grp.type;
    row.innerHTML = `<span>${escapeHtml(grp.category)}</span>` +
                     `<span class="cat-sum">${money(grp.sum)}</span>`;
    wrap.appendChild(row);
  };

  if (incomeGroups.length) {
    const h = document.createElement('div');
    h.className = 'grp-title income';
    h.textContent = 'Доходы';
    wrap.appendChild(h);
    incomeGroups.forEach(addRow);
  }

  if (expenseGroups.length) {
    const h = document.createElement('div');
    h.className = 'grp-title expense';
    h.textContent = 'Расходы';
    wrap.appendChild(h);
    expenseGroups.forEach(addRow);
  }
}

/* ---------- Отрисовка: список операций ---------- */

function renderList() {
  const wrap = $('#opList');
  const list = filteredOperations().slice().sort((a, b) => {
    if (a.date === b.date) return b.id.localeCompare(a.id);
    return a.date < b.date ? 1 : -1;
  });

  $('#listCounter').textContent = `${list.length} ${pluralOps(list.length)}`;
  wrap.innerHTML = '';

  if (!list.length) {
    const msg = operations.length
      ? 'Нет операций, подходящих под выбранные фильтры.'
      : 'Операций пока нет. Добавьте первую операцию в форме выше.';
    wrap.innerHTML = `<div class="empty-state">${msg}</div>`;
    return;
  }

  for (const o of list) {
    const row = document.createElement('div');
    row.className = 'op-row' + (o.id === editingId ? ' editing' : '');
    row.dataset.id = o.id;

    const sign = o.type === 'income' ? '+' : '−';
    const typeLabel = o.type === 'income' ? 'Доход' : 'Расход';

    row.innerHTML =
      `<span class="op-date">${fmtDate(o.date)}</span>` +
      `<span><span class="badge ${o.type}">${typeLabel}</span></span>` +
      `<span class="op-cat">${escapeHtml(o.category)}</span>` +
      `<span class="op-comment" title="${escapeHtml(o.comment || '')}">${escapeHtml(o.comment || '—')}</span>` +
      `<span class="op-sum ${o.type}">${sign}${money(o.amount)}</span>` +
      `<span class="op-actions">` +
        `<button type="button" class="btn btn-ghost btn-sm" data-action="edit">Изм.</button>` +
        `<button type="button" class="btn btn-ghost btn-sm" data-action="delete">Удал.</button>` +
      `</span>`;

    wrap.appendChild(row);
  }
}

function pluralOps(n) {
  const d10 = n % 10, d100 = n % 100;
  if (d10 === 1 && d100 !== 11) return 'операция';
  if (d10 >= 2 && d10 <= 4 && (d100 < 10 || d100 >= 20)) return 'операции';
  return 'операций';
}

function escapeHtml(str) {
  const map = {
    '&': '&' + 'amp;',
    '<': '&' + 'lt;',
    '>': '&' + 'gt;',
    '"': '&' + 'quot;'
  };
  return String(str).replace(/[&<>"]/g, ch => map[ch]);
}

/* ---------- Полный рендер ---------- */

function renderAll() {
  renderBalance();
  fillFilterMonths();
  renderList();
  renderSummary();
}

/* ---------- Форма: добавление / редактирование ---------- */

function resetForm() {
  editingId = null;
  $('#opForm').reset();
  $('input[name="opType"][value="expense"]').checked = true;
  fillFormCategories();
  $('#fDate').value = new Date().toISOString().slice(0, 10);
  clearFormHints();
  $('#formTitle').textContent = 'Добавление операции';
  $('#btnSubmit').textContent = 'Добавить';
  $('#btnCancelEdit').hidden = true;
}

function startEdit(id) {
  const op = operations.find(o => o.id === id);
  if (!op) return;

  editingId = id;
  clearFormHints();

  const radio = document.querySelector(`input[name="opType"][value="${op.type}"]`);
  radio.checked = true;
  fillFormCategories(op.category);

  $('#fDate').value = op.date;
  $('#fAmount').value = String(op.amount).replace('.', ',');
  $('#fComment').value = op.comment || '';

  $('#formTitle').textContent = 'Редактирование операции';
  $('#btnSubmit').textContent = 'Сохранить';
  $('#btnCancelEdit').hidden = false;

  renderList();
  $('#opForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
  $('#fDate').focus();
}

function handleSubmit(e) {
  e.preventDefault();
  clearFormHints();

  // --- дата ---
  const date = $('#fDate').value;
  if (!date) {
    setHint($('#fDate'), $('#hintDate'), 'Укажите дату операции');
    return;
  }

  // --- сумма: только число больше нуля ---
  const amountResult = parseAmount($('#fAmount').value);
  if (!amountResult.ok) {
    setHint($('#fAmount'), $('#hintAmount'), amountResult.msg);
    $('#fAmount').focus();
    return; // ничего не сохраняем
  }

  const type = currentFormType();
  const category = $('#fCategory').value;
  const comment = $('#fComment').value.trim();

  if (editingId) {
    const op = operations.find(o => o.id === editingId);
    if (op) {
      op.date = date;
      op.type = type;
      op.category = category;
      op.amount = amountResult.value;
      op.comment = comment;
    }
  } else {
    operations.push({ id: uid(), date, type, category, amount: amountResult.value, comment });
  }

  save();
  resetForm();
  renderAll();
}

/* ---------- Удаление с подтверждением ---------- */

function askDelete(id) {
  const op = operations.find(o => o.id === id);
  if (!op) return;
  pendingDeleteId = id;
  $('#modalText').textContent =
    `${fmtDate(op.date)}, ${op.category}, ${money(op.amount)} (${op.type === 'income' ? 'доход' : 'расход'}). Действие нельзя отменить.`;
  $('#modal').hidden = false;
  $('#modalOk').focus();
}

function closeDeleteModal() {
  pendingDeleteId = null;
  $('#modal').hidden = true;
}

function confirmDelete() {
  if (!pendingDeleteId) return closeDeleteModal();
  operations = operations.filter(o => o.id !== pendingDeleteId);
  if (editingId === pendingDeleteId) resetForm();
  save();
  closeDeleteModal();
  renderAll();
}

/* ---------- Пример данных и очистка ---------- */

function demoDate(day) {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const lastDay = new Date(y, now.getMonth() + 1, 0).getDate();
  const d = String(Math.min(day, lastDay)).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadDemo() {
  if (operations.length &&
      !confirm('Добавить пример? Имеющиеся операции останутся на месте.')) {
    return;
  }
  const demo = [
    { date: demoDate(2),  type: 'income',  category: 'Зарплата', amount: 45000, comment: 'Оклад за месяц' },
    { date: demoDate(6),  type: 'income',  category: 'Фриланс',  amount: 8000,  comment: 'Сайт для клиента' },
    { date: demoDate(3),  type: 'expense', category: 'Продукты',  amount: 3500, comment: 'Закупка в супермаркете' },
    { date: demoDate(7),  type: 'expense', category: 'Транспорт', amount: 1200, comment: 'Проездной на месяц' },
    { date: demoDate(12), type: 'expense', category: 'Транспорт', amount: 750,  comment: 'Такси до вокзала' },
    { date: demoDate(15), type: 'expense', category: 'Развлечения', amount: 2400, comment: 'Кино и ужин' }
  ];
  demo.forEach(d => operations.push(Object.assign({ id: uid(), comment: '' }, d)));
  save();
  resetForm();
  renderAll();
}

function clearAll() {
  if (!operations.length) return;
  if (!confirm('Удалить ВСЕ операции? Действие нельзя отменить.')) return;
  operations = [];
  save();
  resetForm();
  renderAll();
}

/* ---------- Инициализация ---------- */

function init() {
  // форма
  $('#opForm').addEventListener('submit', handleSubmit);
  $('#btnCancelEdit').addEventListener('click', resetForm);
  document.querySelectorAll('input[name="opType"]').forEach(r => {
    r.addEventListener('change', () => fillFormCategories());
  });

  // подсказки пропадают, как только пользователь начал исправлять поле
  $('#fAmount').addEventListener('input', () => setHint($('#fAmount'), $('#hintAmount'), ''));
  $('#fDate').addEventListener('change', () => setHint($('#fDate'), $('#hintDate'), ''));

  // фильтры — работают одновременно
  $('#fType').addEventListener('change', e => { filters.type = e.target.value; renderList(); });
  $('#fCat').addEventListener('change', e => { filters.category = e.target.value; renderList(); });
  $('#fMonth').addEventListener('change', e => { filters.month = e.target.value; renderList(); });
  $('#btnResetFilters').addEventListener('click', () => {
    filters.type = 'all';
    filters.category = 'all';
    filters.month = 'all';
    $('#fType').value = 'all';
    fillFilterCategories();
    fillFilterMonths();
    renderList();
  });

  // действия в списке
  $('#opList').addEventListener('click', e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const row = btn.closest('.op-row');
    if (!row) return;
    if (btn.dataset.action === 'edit') startEdit(row.dataset.id);
    if (btn.dataset.action === 'delete') askDelete(row.dataset.id);
  });

  // модальное окно удаления
  $('#modalOk').addEventListener('click', confirmDelete);
  $('#modalCancel').addEventListener('click', closeDeleteModal);
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeDeleteModal(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('#modal').hidden) closeDeleteModal();
  });

  // сводка: выбор месяца
  $('#sumMonth').addEventListener('change', renderSummary);

  // служебные кнопки
  $('#btnDemo').addEventListener('click', loadDemo);
  $('#btnClear').addEventListener('click', clearAll);

  // стартовое состояние
  fillFormCategories();
  $('#fDate').value = new Date().toISOString().slice(0, 10);
  $('#sumMonth').value = currentMonth();
  fillFilterCategories();
  fillFilterMonths();
  renderAll();
}

document.addEventListener('DOMContentLoaded', init);
