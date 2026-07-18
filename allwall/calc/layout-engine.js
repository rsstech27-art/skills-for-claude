/**
 * Движок раскладки панелей на сетке. Используется в двух местах:
 *  - client/src/components/WallLayoutEditor.jsx — живое превью, менеджер кликает
 *    по ячейкам (панель есть/нет) и внутренним рёбрам (профиль/загиб/ничего)
 *  - server/api/handlers.js — авторитетный пересчёт: сервер НЕ доверяет цифрам
 *    из браузера, а пересчитывает стоимость из той же raw-раскладки (layout),
 *    которую прислал клиент, тем же кодом.
 *
 * CommonJS-модуль (module.exports), но без побочных эффектов и без require
 * других файлов — специально, чтобы Vite на клиенте смог импортировать его
 * напрямую через встроенную CJS/ESM-интеропацию esbuild, без дублирования кода.
 *
 * Модель:
 *  - Стена — сетка cols × rows ячеек, каждая ячейка = один физический размер
 *    панели (panelWidthM × panelHeightM).
 *  - Проём (окно/дверь) вырезает прямоугольный блок ячеек — они помечаются
 *    как "пустые" (cell = false) и не считаются как панели.
 *  - Только ВНУТРЕННИЕ рёбра между соседними ячейками имеют смысл считать:
 *    внешняя граница стены (с комнатой) никогда не профиль и не загиб.
 *    У каждого внутреннего ребра есть эффективный тип: 'profile' | 'bend' | 'none' —
 *    вычисленный автоматически (стык двух панелей = profile; граница с вырезом
 *    проёма = bend) либо переопределённый вручную через layout.edgeOverrides.
 */

function createWallLayout({ widthM, heightM, panelWidthM, panelHeightM, opening = null }) {
  if (widthM <= 0 || heightM <= 0) throw new Error('Размеры стены должны быть положительными');
  if (panelWidthM <= 0 || panelHeightM <= 0) throw new Error('Размеры панели должны быть положительными');

  const cols = Math.ceil(widthM / panelWidthM - 1e-9);
  const rows = Math.ceil(heightM / panelHeightM - 1e-9);
  const cellWidthM = round3(widthM / cols);
  const cellHeightM = round3(heightM / rows);

  // cells[row][col], row 0 = низ стены, col 0 = левый край
  const cells = Array.from({ length: rows }, () => Array.from({ length: cols }, () => true));

  if (opening) {
    const { xM, yM, wM, hM } = opening;
    if (xM < 0 || yM < 0 || xM + wM > widthM || yM + hM > heightM) {
      throw new Error('Проём выходит за границы стены');
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cellX0 = c * cellWidthM, cellX1 = cellX0 + cellWidthM;
        const cellY0 = r * cellHeightM, cellY1 = cellY0 + cellHeightM;
        const overlaps = cellX0 < xM + wM && cellX1 > xM && cellY0 < yM + hM && cellY1 > yM;
        if (overlaps) cells[r][c] = false;
      }
    }
  }

  return { cols, rows, cellWidthM, cellHeightM, cells, edgeOverrides: {} };
}

/** Переключает ячейку (панель есть/нет) — на случай ниш/вырезов, не описанных прямоугольным opening */
function toggleCell(layout, row, col) {
  assertInBounds(layout, row, col);
  const cells = layout.cells.map((r) => r.slice());
  cells[row][col] = !cells[row][col];
  return { ...layout, cells };
}

/** Ключ внутреннего вертикального ребра между ячейками (row, col) и (row, col+1). col: 0..cols-2 */
function vEdgeKey(row, col) { return `V:${row}:${col}`; }
/** Ключ внутреннего горизонтального ребра между ячейками (row, col) и (row+1, col). row: 0..rows-2 */
function hEdgeKey(row, col) { return `H:${row}:${col}`; }

const CYCLE = ['auto', 'profile', 'bend', 'none'];

/** Клик по ребру — цикл auto → profile → bend → none → auto */
function cycleEdge(layout, edgeKey) {
  const current = layout.edgeOverrides[edgeKey] || 'auto';
  const next = CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length];
  const edgeOverrides = { ...layout.edgeOverrides };
  if (next === 'auto') delete edgeOverrides[edgeKey];
  else edgeOverrides[edgeKey] = next;
  return { ...layout, edgeOverrides };
}

/** Автоматический (умолчательный) тип внутреннего ребра — до ручных переопределений */
function defaultEdgeType(layout, kind, row, col) {
  const { cells } = layout;

  if (kind === 'V') {
    const a = cells[row][col], b = cells[row][col + 1];
    if (a && b) return 'profile';   // стык двух панелей
    if (a !== b) return 'bend';     // граница с вырезом (откос проёма)
    return 'none';                  // обе ячейки пустые
  }

  if (kind === 'H') {
    const a = cells[row][col], b = cells[row + 1][col];
    if (a && b) return 'profile';
    if (a !== b) return 'bend';
    return 'none';
  }

  throw new Error('Неизвестный тип ребра: ' + kind);
}

function effectiveEdgeType(layout, kind, row, col) {
  const key = kind === 'V' ? vEdgeKey(row, col) : hEdgeKey(row, col);
  const override = layout.edgeOverrides[key];
  if (override) return override;
  return defaultEdgeType(layout, kind, row, col);
}

/**
 * Считает итоговую статистику и стоимость по фактической раскладке.
 * @param {object} layout - результат createWallLayout (+ toggleCell/cycleEdge)
 * @param {object} panel - { pricePerUnit }
 * @param {object} rates - { profile, bend, install_wall }
 */
function computeLayoutStats(layout, panel, rates) {
  const { cols, rows, cells, cellWidthM, cellHeightM } = layout;

  let panelsCount = 0;
  let area = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (cells[r][c]) { panelsCount++; area += cellWidthM * cellHeightM; }
    }
  }

  let profilesCount = 0;
  let bendLengthM = 0;

  // Внутренние вертикальные рёбра — длина вдоль стены = высота ячейки
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const type = effectiveEdgeType(layout, 'V', r, c);
      if (type === 'profile') profilesCount++;
      if (type === 'bend') bendLengthM += cellHeightM;
    }
  }

  // Внутренние горизонтальные рёбра (стыки ярусов) — длина = ширина ячейки
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const type = effectiveEdgeType(layout, 'H', r, c);
      if (type === 'profile') profilesCount++;
      if (type === 'bend') bendLengthM += cellWidthM;
    }
  }

  const materialsPanels = round2(panelsCount * panel.pricePerUnit);
  const servicesProfiles = round2(profilesCount * rates.profile);
  const servicesBends = round2(bendLengthM * rates.bend);
  const servicesInstall = round2(area * rates.install_wall);

  return {
    type: 'wall_layout',
    cols, rows,
    panelsCount,
    area: round2(area),
    profilesCount,
    bendLengthM: round2(bendLengthM),
    materials: { panels: materialsPanels },
    services: { profiles: servicesProfiles, bends: servicesBends, install: servicesInstall },
    total: round2(materialsPanels + servicesProfiles + servicesBends + servicesInstall)
  };
}

/**
 * Применяет "diff" от клиента (какие ячейки убраны, какие рёбра переопределены)
 * к canonical layout, построенному сервером самостоятельно из width/height/opening.
 * Сервер НИКОГДА не принимает от клиента готовую сетку/cellWidthM целиком —
 * только точечные правки, с валидацией границ и допустимых значений.
 * Так клиент не может, например, подменить cellWidthM и занизить площадь.
 */
function applyLayoutDiff(layout, diff = {}) {
  let result = layout;
  const { removedCells = [], edgeOverrides = {} } = diff;

  for (const cellRef of removedCells) {
    if (!Array.isArray(cellRef) || cellRef.length !== 2) {
      throw new Error('removedCells: каждый элемент должен быть [row, col]');
    }
    const [row, col] = cellRef;
    assertInBounds(result, row, col);
    if (result.cells[row][col] === true) {
      result = toggleCell(result, row, col);
    }
    // если уже false — идемпотентно, ничего не делаем
  }

  const validOverrides = {};
  for (const [key, value] of Object.entries(edgeOverrides)) {
    if (!['profile', 'bend', 'none'].includes(value)) {
      throw new Error(`Недопустимое значение edgeOverrides["${key}"]: ${value}`);
    }
    const match = /^([VH]):(\d+):(\d+)$/.exec(key);
    if (!match) throw new Error(`Некорректный ключ ребра: ${key}`);
    const [, kind, rowStr, colStr] = match;
    const row = Number(rowStr), col = Number(colStr);
    if (kind === 'V' && (row < 0 || row >= result.rows || col < 0 || col > result.cols - 2)) {
      throw new Error(`Ребро вне границ: ${key}`);
    }
    if (kind === 'H' && (row < 0 || row > result.rows - 2 || col < 0 || col >= result.cols)) {
      throw new Error(`Ребро вне границ: ${key}`);
    }
    validOverrides[key] = value;
  }

  return { ...result, edgeOverrides: { ...result.edgeOverrides, ...validOverrides } };
}

function assertInBounds(layout, row, col) {
  if (row < 0 || row >= layout.rows || col < 0 || col >= layout.cols) {
    throw new Error(`Ячейка (${row}, ${col}) вне сетки ${layout.rows}×${layout.cols}`);
  }
}

function round2(n) { return Math.round(n * 100) / 100; }
function round3(n) { return Math.round(n * 1000) / 1000; }

module.exports = {
  createWallLayout,
  toggleCell,
  cycleEdge,
  effectiveEdgeType,
  computeLayoutStats,
  applyLayoutDiff,
  vEdgeKey,
  hEdgeKey
};
