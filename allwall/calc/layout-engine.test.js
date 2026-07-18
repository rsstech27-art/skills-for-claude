const assert = require('assert');
const {
  createWallLayout, toggleCell, cycleEdge, effectiveEdgeType, computeLayoutStats, applyLayoutDiff, vEdgeKey, hEdgeKey
} = require('./layout-engine');

const panel = { pricePerUnit: 3500 };
const rates = { profile: 300, bend: 2500, install_wall: 2500 };

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log('✓', name);
    passed++;
  } catch (e) {
    console.error('✗', name, '\n  ', e.stack);
    process.exitCode = 1;
  }
}

test('простая стена 3x2.8, панель 1.22x2.8 — сетка 3x1, все ячейки заполнены', () => {
  const layout = createWallLayout({ widthM: 3, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  assert.strictEqual(layout.cols, 3); // ceil(3/1.22) = 3
  assert.strictEqual(layout.rows, 1);
  assert.ok(layout.cells.every((row) => row.every((c) => c === true)));
});

test('высокая стена — несколько ярусов (rows > 1)', () => {
  const layout = createWallLayout({ widthM: 3, heightM: 5, panelWidthM: 1.22, panelHeightM: 2.8 });
  assert.strictEqual(layout.rows, 2); // ceil(5/2.8) = 2
});

test('вырез под окно правильно помечает пересекающиеся ячейки как пустые', () => {
  const layout = createWallLayout({
    widthM: 4, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8,
    opening: { xM: 1.2, yM: 0.5, wM: 1.2, hM: 1.4 }
  });
  // Ширина 4м / 1.22 = 4 ячейки (ceil(3.28)=4), окно попадёт в средние ячейки
  const hasEmptyCell = layout.cells.some((row) => row.some((c) => c === false));
  assert.ok(hasEmptyCell, 'хотя бы одна ячейка должна быть вырезана под окно');
});

test('проём за границами стены — ошибка', () => {
  assert.throws(() => createWallLayout({
    widthM: 2, heightM: 2, panelWidthM: 1.22, panelHeightM: 2.8,
    opening: { xM: 1.5, yM: 0, wM: 1, hM: 1 } // 1.5+1=2.5 > 2 ширины стены
  }));
});

test('toggleCell переключает ячейку и не мутирует исходный layout', () => {
  const layout = createWallLayout({ widthM: 3, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  const toggled = toggleCell(layout, 0, 1);
  assert.strictEqual(layout.cells[0][1], true, 'исходный layout не должен измениться');
  assert.strictEqual(toggled.cells[0][1], false);
});

test('toggleCell за границами сетки — ошибка', () => {
  const layout = createWallLayout({ widthM: 3, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  assert.throws(() => toggleCell(layout, 5, 5));
});

test('дефолтный тип ребра между двумя панелями — profile', () => {
  const layout = createWallLayout({ widthM: 3, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  assert.strictEqual(effectiveEdgeType(layout, 'V', 0, 0), 'profile');
});

test('дефолтный тип ребра на границе с вырезом — bend', () => {
  let layout = createWallLayout({ widthM: 3.66, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  // 3 ячейки, вырезаем среднюю (col=1) вручную через toggleCell
  layout = toggleCell(layout, 0, 1);
  assert.strictEqual(effectiveEdgeType(layout, 'V', 0, 0), 'bend'); // между заполненной(0) и пустой(1)
  assert.strictEqual(effectiveEdgeType(layout, 'V', 0, 1), 'bend'); // между пустой(1) и заполненной(2)
});

test('cycleEdge проходит через auto → profile → bend → none → auto', () => {
  let layout = createWallLayout({ widthM: 3, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  const key = vEdgeKey(0, 0);
  assert.strictEqual(effectiveEdgeType(layout, 'V', 0, 0), 'profile'); // авто-дефолт

  layout = cycleEdge(layout, key);
  assert.strictEqual(layout.edgeOverrides[key], 'profile');
  layout = cycleEdge(layout, key);
  assert.strictEqual(layout.edgeOverrides[key], 'bend');
  layout = cycleEdge(layout, key);
  assert.strictEqual(layout.edgeOverrides[key], 'none');
  layout = cycleEdge(layout, key);
  assert.strictEqual(layout.edgeOverrides[key], undefined, 'после none должно вернуться к auto (без override)');
});

test('РУЧНОЙ ПРОСЧЁТ: стена 2.44x2.8 (ровно 2 панели 1.22), без выреза', () => {
  const layout = createWallLayout({ widthM: 2.44, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  // 2 столбца, 1 строка => 2 панели, 1 внутреннее вертикальное ребро (profile), 0 горизонтальных (rows=1)
  const stats = computeLayoutStats(layout, panel, rates);
  assert.strictEqual(stats.panelsCount, 2);
  assert.strictEqual(stats.profilesCount, 1);
  assert.strictEqual(stats.bendLengthM, 0);
  assert.strictEqual(stats.materials.panels, 2 * 3500); // 7000
  assert.strictEqual(stats.services.profiles, 1 * 300); // 300
  assert.strictEqual(stats.services.bends, 0);
  const expectedArea = 2 * (2.44 / 2) * 2.8; // cellWidthM * cellHeightM * 2 панели
  assert.ok(Math.abs(stats.area - expectedArea) < 0.01);
  assert.strictEqual(stats.total, stats.materials.panels + stats.services.profiles + stats.services.install);
});

test('РУЧНОЙ ПРОСЧЁТ: та же стена, но менеджер убрал одну панель (toggleCell)', () => {
  let layout = createWallLayout({ widthM: 2.44, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  layout = toggleCell(layout, 0, 1); // убрали правую панель
  const stats = computeLayoutStats(layout, panel, rates);
  assert.strictEqual(stats.panelsCount, 1, 'должна остаться одна панель после удаления');
  assert.strictEqual(stats.services.profiles, 0, 'без соседней панели профиль не нужен');
});

test('менеджер помечает ребро как bend вручную — статистика это учитывает', () => {
  let layout = createWallLayout({ widthM: 2.44, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  const key = vEdgeKey(0, 0);
  layout = cycleEdge(layout, key); // auto -> profile (то же что дефолт, для проверки идемпотентности)
  layout = cycleEdge(layout, key); // profile -> bend
  const stats = computeLayoutStats(layout, panel, rates);
  assert.strictEqual(stats.profilesCount, 0, 'ребро больше не profile');
  assert.ok(stats.bendLengthM > 0, 'ребро теперь считается как загиб');
});

test('окно посередине стены увеличивает bendLengthM (откосы)', () => {
  const layoutNoWindow = createWallLayout({ widthM: 3.66, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  const layoutWithWindow = createWallLayout({
    widthM: 3.66, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8,
    opening: { xM: 1.22, yM: 0.5, wM: 1.22, hM: 1.4 }
  });
  const statsNoWindow = computeLayoutStats(layoutNoWindow, panel, rates);
  const statsWithWindow = computeLayoutStats(layoutWithWindow, panel, rates);
  assert.strictEqual(statsNoWindow.bendLengthM, 0);
  assert.ok(statsWithWindow.bendLengthM > 0, 'вокруг окна должны появиться загибы (откосы)');
  assert.ok(statsWithWindow.panelsCount < statsNoWindow.panelsCount, 'окно уменьшает число панелей');
});

test('applyLayoutDiff — применяет removedCells и edgeOverrides с клиентского diff', () => {
  const layout = createWallLayout({ widthM: 3.66, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  const withDiff = applyLayoutDiff(layout, {
    removedCells: [[0, 1]],
    edgeOverrides: { [vEdgeKey(0, 0)]: 'bend' }
  });
  assert.strictEqual(withDiff.cells[0][1], false);
  assert.strictEqual(withDiff.edgeOverrides[vEdgeKey(0, 0)], 'bend');
});

test('applyLayoutDiff — идемпотентен для уже убранной ячейки (не переключает обратно)', () => {
  const layout = createWallLayout({ widthM: 3.66, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  const withDiff = applyLayoutDiff(layout, { removedCells: [[0, 1], [0, 1]] });
  assert.strictEqual(withDiff.cells[0][1], false, 'двойное удаление той же ячейки не должно вернуть её обратно');
});

test('applyLayoutDiff — SECURITY: ячейка вне границ отклоняется с ошибкой', () => {
  const layout = createWallLayout({ widthM: 3.66, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  assert.throws(() => applyLayoutDiff(layout, { removedCells: [[99, 99]] }));
});

test('applyLayoutDiff — SECURITY: недопустимое значение ребра отклоняется', () => {
  const layout = createWallLayout({ widthM: 3.66, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  assert.throws(() => applyLayoutDiff(layout, { edgeOverrides: { [vEdgeKey(0, 0)]: 'free_panels_pls' } }));
});

test('applyLayoutDiff — SECURITY: произвольная строка вместо корректного ключа ребра отклоняется', () => {
  const layout = createWallLayout({ widthM: 3.66, heightM: 2.8, panelWidthM: 1.22, panelHeightM: 2.8 });
  // Реальный путь атаки — тело запроса приходит через JSON.parse (как в express.json()),
  // а не через JS-литерал (там '__proto__' — особый синтаксис с иным поведением)
  const maliciousDiff = JSON.parse('{"edgeOverrides": {"__proto__": "bend"}}');
  assert.throws(() => applyLayoutDiff(layout, maliciousDiff));
  assert.throws(() => applyLayoutDiff(layout, { edgeOverrides: { 'V:0:999': 'bend' } })); // индекс вне границ
});

console.log(`\n${passed} тестов прошло успешно`);
