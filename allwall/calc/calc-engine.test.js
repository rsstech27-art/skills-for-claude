const assert = require('assert');
const {
  calcStraightWall,
  calcWallWithProtrusion,
  calcWallWithOpening,
  calcColumn
} = require('./calc-engine');

// Тарифы по умолчанию из брифа заказчика
const rates = { profile: 300, bend: 2500, install_wall: 2500, install_radius: 4500 };

// Панель All Wall: 2.8 x 1.22 м
const panel = { widthM: 1.22, heightM: 2.8, pricePerUnit: 3500 };

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log('✓', name);
    passed++;
  } catch (e) {
    console.error('✗', name, '\n  ', e.message);
    process.exitCode = 1;
  }
}

test('прямая стена 3x2.8 — простая, без ярусов', () => {
  const r = calcStraightWall(3, 2.8, panel, rates);
  assert.strictEqual(r.tiers, 1);
  assert.strictEqual(r.panelsCount, 3); // 3м / 1.22 = 2.46 -> ceil 3
  assert.strictEqual(r.warning, null);
  assert.ok(r.total > 0);
});

test('прямая стена выше панели — должна дать warning и 2 яруса', () => {
  const r = calcStraightWall(3, 5, panel, rates);
  assert.strictEqual(r.tiers, 2); // 5 / 2.8 = 1.78 -> ceil 2
  assert.ok(r.warning !== null, 'должно быть предупреждение о превышении высоты');
});

test('нулевая или отрицательная ширина — должна упасть с ошибкой', () => {
  assert.throws(() => calcStraightWall(0, 2.8, panel, rates));
  assert.throws(() => calcStraightWall(-1, 2.8, panel, rates));
});

test('стена с прямоугольным выступом — считает загибы и доп. панели', () => {
  const r = calcWallWithProtrusion(4, 2.8, panel, rates, {
    shape: 'rect', widthM: 0.6, depthM: 0.3, heightM: 2.8
  });
  assert.ok(r.protrusion.perimeterM > 0);
  assert.ok(r.services.bends > 0);
  assert.ok(r.total > r.base.total, 'итог с выступом должен быть больше базовой стены');
});

test('стена с круглым выступом — считает через длину окружности', () => {
  const r = calcWallWithProtrusion(4, 2.8, panel, rates, {
    shape: 'round', diameterM: 0.5, heightM: 2.8
  });
  const expectedPerimeter = Math.PI * 0.5;
  assert.ok(Math.abs(r.protrusion.perimeterM - expectedPerimeter) < 0.01);
});

test('стена с окном — считает откосы по 4 сторонам', () => {
  const r = calcWallWithOpening(3, 2.8, panel, rates,
    { widthM: 1.2, heightM: 1.4, returnDepthM: 0.2 }, 'window');
  const expectedSides = round2(2 * 1.4 + 2 * 1.2); // 5.2
  assert.strictEqual(r.revealSides, expectedSides);
  assert.ok(r.netArea < 3 * 2.8, 'площадь должна уменьшиться на площадь окна');
});

test('стена с дверью — считает откосы по 3 сторонам (без низа)', () => {
  const r = calcWallWithOpening(3, 2.8, panel, rates,
    { widthM: 0.9, heightM: 2.1, returnDepthM: 0.2 }, 'door');
  const expectedSides = round2(2 * 2.1 + 0.9); // 5.1, без нижней стороны
  assert.strictEqual(r.revealSides, expectedSides);
});

test('проём больше стены — должен упасть с ошибкой (защита от абсурдных данных)', () => {
  assert.throws(() => calcWallWithOpening(1, 1, panel, rates,
    { widthM: 2, heightM: 2, returnDepthM: 0.2 }, 'window'));
});

test('прямоугольная колонна — считает 4 угла загибов', () => {
  const r = calcColumn({ shape: 'rect', widthM: 0.4, depthM: 0.4, heightM: 2.8 }, panel, rates);
  const expectedBendLength = 4 * 2.8;
  assert.strictEqual(r.services.bends, round2(expectedBendLength * rates.bend));
});

test('круглая колонна — считает через монтаж радиуса, а не через загибы', () => {
  const r = calcColumn({ shape: 'round', diameterM: 0.5, heightM: 2.8 }, panel, rates);
  assert.strictEqual(r.services.bends, undefined, 'у круглой колонны не должно быть загибов');
  assert.ok(r.services.install > 0);
});

function round2(n) { return Math.round(n * 100) / 100; }

console.log(`\n${passed} тестов прошло успешно`);
