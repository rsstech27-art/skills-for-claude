/**
 * Строит HTML-разметку коммерческого предложения из данных проекта.
 * Кириллица здесь не проблема (в отличие от pdf-lib+WinAnsi) —
 * рендерится реальным браузерным движком через Playwright/Chromium.
 */

const ITEM_LABELS = {
  wall: 'Прямая стена',
  wall_protrusion: 'Стена с выступом',
  wall_window: 'Стена с окном',
  wall_door: 'Стена с дверным проёмом',
  column: 'Колонна'
};

function buildKPHtml({ project, items, totals, companyName = 'ALL WALL' }, variant = 'manager') {
  const isManager = variant === 'manager';

  const rows = items
    .filter(item => item.calcResult)
    .map(item => renderItemRow(item, isManager))
    .join('\n');

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body {
    font-family: 'DejaVu Sans', Arial, sans-serif;
    color: #1a1a1a;
    margin: 0;
    position: relative;
  }
  .page {
    padding: 40px 45px;
    min-height: 100vh;
    position: relative;
  }
  .watermark {
    position: fixed;
    top: 40%;
    left: 15%;
    font-size: 90px;
    font-weight: 700;
    color: rgba(0,0,0,0.06);
    transform: rotate(-30deg);
    white-space: nowrap;
    z-index: 0;
  }
  .content { position: relative; z-index: 1; }
  .header { border-bottom: 2px solid #222; padding-bottom: 14px; margin-bottom: 20px; }
  .company { font-size: 24px; font-weight: 700; letter-spacing: 1px; }
  .doc-title { font-size: 14px; font-weight: 600; margin-top: 6px; color: #444; }
  .meta { font-size: 11px; color: #555; margin-top: 10px; line-height: 1.6; }
  .section-title { font-size: 13px; font-weight: 700; margin: 22px 0 10px; text-transform: uppercase; letter-spacing: 0.5px; }
  .item {
    border: 1px solid #ddd;
    border-radius: 4px;
    padding: 12px 14px;
    margin-bottom: 10px;
  }
  .item-title { font-size: 12px; font-weight: 700; margin-bottom: 6px; }
  .item-row { display: flex; justify-content: space-between; font-size: 10.5px; color: #444; padding: 2px 0; }
  .item-total { font-size: 11.5px; font-weight: 700; margin-top: 6px; padding-top: 6px; border-top: 1px solid #eee; display:flex; justify-content: space-between; }
  .totals { margin-top: 24px; border-top: 2px solid #222; padding-top: 14px; }
  .totals-row { display: flex; justify-content: space-between; font-size: 12px; padding: 4px 0; }
  .grand-total { font-size: 18px; font-weight: 700; margin-top: 8px; padding-top: 10px; border-top: 1px solid #ccc; display: flex; justify-content: space-between; }
  .footer { margin-top: 40px; font-size: 8.5px; color: #999; text-align: center; }
</style>
</head>
<body>
  <div class="watermark">${escapeHtml(companyName)}</div>
  <div class="page">
    <div class="content">
      <div class="header">
        <div class="company">${escapeHtml(companyName)}</div>
        <div class="doc-title">${isManager ? 'Коммерческое предложение (внутренняя версия)' : 'Коммерческое предложение'}</div>
        <div class="meta">
          Клиент: ${escapeHtml(project.clientName)}<br>
          ${project.managerName ? `Менеджер: ${escapeHtml(project.managerName)}<br>` : ''}
          Дата: ${formatDate(project.createdAt)}
        </div>
      </div>

      <div class="section-title">Состав проекта</div>
      ${rows}

      <div class="totals">
        ${isManager ? `
        <div class="totals-row"><span>Материалы</span><span>${formatMoney(totals.materials)} ₽</span></div>
        <div class="totals-row"><span>Услуги</span><span>${formatMoney(totals.services)} ₽</span></div>
        ` : ''}
        <div class="grand-total"><span>ВСЕГО</span><span>${formatMoney(totals.total)} ₽</span></div>
      </div>

      <div class="footer">${escapeHtml(companyName)} — коммерческое предложение действительно 14 дней с даты формирования</div>
    </div>
  </div>
</body>
</html>`;
}

function renderItemRow(item, isManager) {
  const r = item.calcResult;
  const label = ITEM_LABELS[item.type] || item.type;
  const sizeStr = item.widthM && item.heightM ? ` (${item.widthM} × ${item.heightM} м)` : '';

  const detailRows = [];
  if (isManager) {
    const panelsCount = r.panelsCount || r.mainPanels;
    if (panelsCount) detailRows.push(row('Панелей', `${panelsCount} шт`));
    if (r.profilesCount) detailRows.push(row('Профилей', `${r.profilesCount} шт`));
    if (r.revealSides) detailRows.push(row('Откосы', `${r.revealSides} пог.м`));
    if (r.protrusion) detailRows.push(row('Загибы выступа', `${r.protrusion.perimeterM} пог.м`));
    detailRows.push(row('Материалы', `${formatMoney(sumOf(r.materials))} ₽`));
    detailRows.push(row('Услуги', `${formatMoney(sumOf(r.services))} ₽`));
  }

  return `
  <div class="item">
    <div class="item-title">${escapeHtml(label)}${escapeHtml(sizeStr)}</div>
    ${detailRows.join('\n')}
    <div class="item-total"><span>Итого по позиции</span><span>${formatMoney(r.total)} ₽</span></div>
  </div>`;
}

function row(label, value) {
  return `<div class="item-row"><span>${escapeHtml(label)}</span><span>${escapeHtml(value)}</span></div>`;
}

function sumOf(obj) {
  if (!obj) return 0;
  return Object.values(obj).reduce((s, v) => s + (v || 0), 0);
}

function formatMoney(n) {
  return Math.round(n).toLocaleString('ru-RU');
}

function formatDate(iso) {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleDateString('ru-RU');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

module.exports = { buildKPHtml };
