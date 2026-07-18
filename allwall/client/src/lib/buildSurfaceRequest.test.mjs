import assert from 'assert';
import { buildRequestBody, itemToFormFields } from './buildSurfaceRequest.js';

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('wall — собирает корректное тело запроса', () => {
  const body = buildRequestBody('wall', { panelId: '1', widthM: '4', heightM: '2.8' });
  assert.deepStrictEqual(body, { type: 'wall', widthM: 4, heightM: 2.8, panelId: 1, params: {} });
});

test('wall — без ширины бросает ошибку', () => {
  assert.throws(() => buildRequestBody('wall', { panelId: '1', heightM: '2.8' }));
});

test('wall — с layoutDiff передаёт его в params (визуальный режим)', () => {
  const diff = { removedCells: [], edgeOverrides: { 'V:0:0': 'bend' } };
  const body = buildRequestBody('wall', { panelId: '1', widthM: '4', heightM: '2.8', layoutDiff: diff });
  assert.deepStrictEqual(body.params.layoutDiff, diff);
});

test('wall — без layoutDiff params остаётся пустым объектом', () => {
  const body = buildRequestBody('wall', { panelId: '1', widthM: '4', heightM: '2.8' });
  assert.deepStrictEqual(body.params, {});
});

test('wall — без panelId бросает ошибку', () => {
  assert.throws(() => buildRequestBody('wall', { widthM: '4', heightM: '2.8' }));
});

test('wall_protrusion (rect) — собирает вложенный protrusion', () => {
  const body = buildRequestBody('wall_protrusion', {
    panelId: '1', widthM: '4', heightM: '2.8',
    protrusionShape: 'rect', protrWidthM: '0.6', depthM: '0.3', protrHeightM: '2.8'
  });
  assert.deepStrictEqual(body.params.protrusion, { shape: 'rect', widthM: 0.6, depthM: 0.3, heightM: 2.8 });
});

test('wall_protrusion (round) — собирает через диаметр', () => {
  const body = buildRequestBody('wall_protrusion', {
    panelId: '1', widthM: '4', heightM: '2.8',
    protrusionShape: 'round', diameterM: '0.5', protrHeightM: '2.8'
  });
  assert.deepStrictEqual(body.params.protrusion, { shape: 'round', diameterM: 0.5, heightM: 2.8 });
});

test('wall_window — собирает вложенный opening с позицией (xM/yM явно заданы)', () => {
  const body = buildRequestBody('wall_window', {
    panelId: '1', widthM: '3', heightM: '2.8',
    openingWidthM: '1.2', openingHeightM: '1.4', openingXM: '0.9', openingYM: '0.5'
  });
  assert.strictEqual(body.type, 'wall_window');
  assert.deepStrictEqual(body.params.opening, { xM: 0.9, yM: 0.5, wM: 1.2, hM: 1.4 });
});

test('wall_window — без явной позиции проёма центрирует по ширине и ставит yM=0', () => {
  const body = buildRequestBody('wall_window', {
    panelId: '1', widthM: '4', heightM: '2.8',
    openingWidthM: '1.2', openingHeightM: '1.4'
  });
  assert.strictEqual(body.params.opening.xM, (4 - 1.2) / 2);
  assert.strictEqual(body.params.opening.yM, 0);
});

test('wall_window — returnDepthM опционален, добавляется в opening если задан', () => {
  const body = buildRequestBody('wall_window', {
    panelId: '1', widthM: '3', heightM: '2.8',
    openingWidthM: '1.2', openingHeightM: '1.4', returnDepthM: '0.2'
  });
  assert.strictEqual(body.params.opening.returnDepthM, 0.2);
});

test('wall_window — с layoutDiff передаёт его в params (визуальный режим)', () => {
  const diff = { removedCells: [[0, 1]], edgeOverrides: {} };
  const body = buildRequestBody('wall_window', {
    panelId: '1', widthM: '3', heightM: '2.8',
    openingWidthM: '1.2', openingHeightM: '1.4', layoutDiff: diff
  });
  assert.deepStrictEqual(body.params.layoutDiff, diff);
});

test('wall_door — использует тот же билдер, что и окно, но тип wall_door', () => {
  const body = buildRequestBody('wall_door', {
    panelId: '1', widthM: '3', heightM: '2.8',
    openingWidthM: '0.9', openingHeightM: '2.1', openingXM: '1', openingYM: '0'
  });
  assert.strictEqual(body.type, 'wall_door');
});

test('column (rect) — без widthM/heightM стены, только форма колонны', () => {
  const body = buildRequestBody('column', {
    panelId: '1', columnShape: 'rect', colWidthM: '0.4', colDepthM: '0.4', colHeightM: '2.8'
  });
  assert.deepStrictEqual(body, {
    type: 'column', panelId: 1,
    params: { column: { shape: 'rect', widthM: 0.4, depthM: 0.4, heightM: 2.8 } }
  });
});

test('column (round) — собирает через диаметр', () => {
  const body = buildRequestBody('column', {
    panelId: '1', columnShape: 'round', diameterM: '0.5', colHeightM: '2.8'
  });
  assert.deepStrictEqual(body.params.column, { shape: 'round', diameterM: 0.5, heightM: 2.8 });
});

test('отрицательные и нулевые размеры отклоняются', () => {
  assert.throws(() => buildRequestBody('wall', { panelId: '1', widthM: '0', heightM: '2.8' }));
  assert.throws(() => buildRequestBody('wall', { panelId: '1', widthM: '-3', heightM: '2.8' }));
});

test('неизвестный тип поверхности бросает ошибку', () => {
  assert.throws(() => buildRequestBody('roof', { panelId: '1' }));
});

// --- itemToFormFields (обратное преобразование для режима редактирования) ---

test('itemToFormFields: ROUND-TRIP для wall — форма→запрос→позиция→форма даёт те же размеры', () => {
  const original = { panelId: '1', widthM: '4', heightM: '2.8' };
  const requestBody = buildRequestBody('wall', original);
  // Эмулируем, что вернёт API после сохранения (id/panelId как числа, остальное то же)
  const savedItem = { id: 42, type: 'wall', panelId: 1, widthM: 4, heightM: 2.8, params: requestBody.params };
  const restoredFields = itemToFormFields(savedItem);
  const rebuiltBody = buildRequestBody('wall', restoredFields);
  assert.deepStrictEqual(rebuiltBody, requestBody);
});

test('itemToFormFields: ROUND-TRIP для wall_window с явной позицией проёма', () => {
  const original = {
    panelId: '1', widthM: '3', heightM: '2.8',
    openingWidthM: '1.2', openingHeightM: '1.4', openingXM: '0.9', openingYM: '0.5', returnDepthM: '0.2'
  };
  const requestBody = buildRequestBody('wall_window', original);
  const savedItem = { id: 1, type: 'wall_window', panelId: 1, widthM: 3, heightM: 2.8, params: requestBody.params };
  const restoredFields = itemToFormFields(savedItem);
  const rebuiltBody = buildRequestBody('wall_window', restoredFields);
  assert.deepStrictEqual(rebuiltBody, requestBody);
});

test('itemToFormFields: ROUND-TRIP для column (round)', () => {
  const original = { panelId: '2', columnShape: 'round', diameterM: '0.5', colHeightM: '2.8' };
  const requestBody = buildRequestBody('column', original);
  const savedItem = { id: 5, type: 'column', panelId: 2, widthM: null, heightM: null, params: requestBody.params };
  const restoredFields = itemToFormFields(savedItem);
  const rebuiltBody = buildRequestBody('column', restoredFields);
  assert.deepStrictEqual(rebuiltBody, requestBody);
});

test('itemToFormFields: ROUND-TRIP для wall_protrusion (rect)', () => {
  const original = {
    panelId: '1', widthM: '4', heightM: '2.8',
    protrusionShape: 'rect', protrWidthM: '0.6', depthM: '0.3', protrHeightM: '2.8'
  };
  const requestBody = buildRequestBody('wall_protrusion', original);
  const savedItem = { id: 9, type: 'wall_protrusion', panelId: 1, widthM: 4, heightM: 2.8, params: requestBody.params };
  const restoredFields = itemToFormFields(savedItem);
  const rebuiltBody = buildRequestBody('wall_protrusion', restoredFields);
  assert.deepStrictEqual(rebuiltBody, requestBody);
});

let passed = 0;
for (const { name, fn } of tests) {
  try {
    fn();
    console.log('✓', name);
    passed++;
  } catch (e) {
    console.error('✗', name, '\n  ', e.stack);
    process.exitCode = 1;
  }
}
console.log(`\n${passed}/${tests.length} тестов прошло успешно`);
