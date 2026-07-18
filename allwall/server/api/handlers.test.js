const assert = require('assert');
const { createMemoryStore } = require('../store/memory-store');
const { createHandlers, ApiError } = require('./handlers');

let passed = 0;
const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

async function assertThrowsAsync(fn, ErrorClass) {
  try {
    await fn();
  } catch (e) {
    if (ErrorClass && !(e instanceof ErrorClass)) {
      throw new Error(`Ожидался ${ErrorClass.name}, получен ${e.constructor.name}`);
    }
    return;
  }
  throw new Error('Ожидалась ошибка, но функция выполнилась без исключения');
}

test('список брендов содержит All Wall и Legend с правильными размерами', async () => {
  const store = createMemoryStore();
  const { listBrands } = createHandlers(store);
  const brands = await listBrands();
  assert.strictEqual(brands.length, 2);
  const allWall = brands.find(b => b.name === 'All Wall');
  assert.strictEqual(Number(allWall.panelWidthM), 1.22);
});

test('создание проекта: brandId опционален, но если указан — должен существовать', async () => {
  const store = createMemoryStore();
  const { createProject } = createHandlers(store);
  await assertThrowsAsync(() => createProject({ brandId: 1 }), ApiError); // без clientName
  await assertThrowsAsync(() => createProject({ clientName: 'Иван', brandId: 999 }), ApiError); // brandId не существует

  const withBrand = await createProject({ clientName: 'Иван Петров', brandId: 1 });
  assert.strictEqual(withBrand.brandId, 1);
  assert.strictEqual(withBrand.status, 'draft');

  const withoutBrand = await createProject({ clientName: 'Без бренда' });
  assert.strictEqual(withoutBrand.brandId, null, 'brandId опционален — проект может не иметь бренда по умолчанию');
});

test('СМЕШАННЫЙ ПРОЕКТ: позиции из разных коллекций (All Wall + Legend) в одном проекте', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);

  // Добавим панель бренда Legend (id=2) в тестовый каталог
  const legendPanel = await store.createPanel({
    brandId: 2, article: 'LG-WOOD-6', name: 'Legend деревянная панель 6мм', thicknessMm: 6, pricePerUnit: 4800
  });

  const project = await h.createProject({ clientName: 'Смешанный проект' }); // без единого бренда
  const allWallPanels = await store.listPanels(1);
  const allWallPanel = allWallPanels[0];

  const itemAllWall = await h.addProjectItem(project.id, {
    type: 'wall', widthM: 2.44, heightM: 2.8, panelId: allWallPanel.id, params: {}
  });
  // All Wall панель 1.22 × 2.8 → 2.44м стена = ровно 2 панели
  assert.strictEqual(itemAllWall.calcResult.panelsCount, 2);

  const itemLegend = await h.addProjectItem(project.id, {
    type: 'wall', widthM: 2.2, heightM: 2.9, panelId: legendPanel.id, params: {}
  });
  // Legend панель 1.10 × 2.9 → 2.2м стена = ровно 2 панели, НЕ 3 (значит бренд применился верно, не All Wall-размеры)
  assert.strictEqual(itemLegend.calcResult.panelsCount, 2);

  const result = await h.getProjectWithItemsAndTotal(project.id);
  assert.strictEqual(result.items.length, 2, 'обе позиции из разных коллекций сохранились в одном проекте');
  assert.ok(result.totals.total > 0);
});

test('ПОЛНЫЙ СЦЕНАРИЙ: менеджер считает смету по нескольким поверхностям', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);

  const project = await h.createProject({ clientName: 'ООО Ремонт', managerName: 'Анна', brandId: 1 });
  const panels = await store.listPanels(1);
  const panel = panels[0]; // бамбуковая панель

  await h.addProjectItem(project.id, {
    type: 'wall', widthM: 4, heightM: 2.8, panelId: panel.id, params: {}
  });

  await h.addProjectItem(project.id, {
    type: 'wall_window', widthM: 3, heightM: 2.8, panelId: panel.id,
    params: { opening: { xM: 0.9, yM: 0.5, wM: 1.2, hM: 1.4, returnDepthM: 0.2 } }
  });

  await h.addProjectItem(project.id, {
    type: 'column', panelId: panel.id,
    params: { column: { shape: 'rect', widthM: 0.4, depthM: 0.4, heightM: 2.8 } }
  });

  const result = await h.getProjectWithItemsAndTotal(project.id);

  assert.strictEqual(result.items.length, 3);
  assert.ok(result.totals.materials > 0, 'сумма материалов должна быть посчитана');
  assert.ok(result.totals.services > 0, 'сумма услуг должна быть посчитана');
  assert.ok(result.totals.total > result.totals.materials, 'итог включает и материалы и услуги');

  const expectedTotal = Math.round((result.totals.materials + result.totals.services) * 100) / 100;
  assert.strictEqual(result.totals.total, expectedTotal);

  console.log('   Смета:', JSON.stringify(result.totals));
});

test('добавление позиции с несуществующим panelId — ошибка 400', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  const project = await h.createProject({ clientName: 'Тест', brandId: 1 });
  await assertThrowsAsync(() => h.addProjectItem(project.id, {
    type: 'wall', widthM: 3, heightM: 2.8, panelId: 999
  }), ApiError);
});

test('добавление позиции в несуществующий проект — ошибка 404', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  await assertThrowsAsync(() => h.addProjectItem(999, { type: 'wall', widthM: 1, heightM: 1, panelId: 1 }), ApiError);
});

test('удаление позиции из проекта', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  const project = await h.createProject({ clientName: 'Тест', brandId: 1 });
  const panels = await store.listPanels(1);
  const item = await h.addProjectItem(project.id, { type: 'wall', widthM: 3, heightM: 2.8, panelId: panels[0].id });

  await h.deleteProjectItem(item.id);
  const result = await h.getProjectWithItemsAndTotal(project.id);
  assert.strictEqual(result.items.length, 0);
  await assertThrowsAsync(() => h.deleteProjectItem(item.id), ApiError);
});

test('ВИЗУАЛЬНЫЙ РЕЖИМ: менеджер редактирует раскладку (убирает панель), сервер пересчитывает', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  const project = await h.createProject({ clientName: 'Тест визуала', brandId: 1 });
  const panels = await store.listPanels(1);
  const panel = panels[0];

  // Стена 2.44 x 2.8 = ровно 2 панели по 1.22
  const itemDefault = await h.addProjectItem(project.id, {
    type: 'wall', widthM: 2.44, heightM: 2.8, panelId: panel.id, params: {}
  });
  assert.strictEqual(itemDefault.calcResult.panelsCount, 2, 'формульный режим: обе панели на месте');

  // Тот же размер, но через визуальный layoutDiff — убираем правую панель
  const itemLayout = await h.addProjectItem(project.id, {
    type: 'wall', widthM: 2.44, heightM: 2.8, panelId: panel.id,
    params: { layoutDiff: { removedCells: [[0, 1]] } }
  });
  assert.strictEqual(itemLayout.calcResult.type, 'wall_layout');
  assert.strictEqual(itemLayout.calcResult.panelsCount, 1, 'после удаления одной ячейки должна остаться одна панель');
  assert.ok(itemLayout.calcResult.total < itemDefault.calcResult.total, 'сумма с удалённой панелью должна быть меньше формульной на всю стену');
});

test('ВИЗУАЛЬНЫЙ РЕЖИМ: SECURITY — клиент не может подменить сетку через layoutDiff с чужими границами', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  const project = await h.createProject({ clientName: 'Тест атаки', brandId: 1 });
  const panels = await store.listPanels(1);
  const panel = panels[0];

  await assertThrowsAsync(() => h.addProjectItem(project.id, {
    type: 'wall', widthM: 2.44, heightM: 2.8, panelId: panel.id,
    params: { layoutDiff: { removedCells: [[999, 999]] } } // ячейка далеко за пределами реальной сетки 2x1
  }), ApiError);
});

test('listProjects возвращает сумму и статус для каждого проекта (ТЗ п.6.1)', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  const project = await h.createProject({ clientName: 'Список тест', brandId: 1 });
  const panels = await store.listPanels(1);
  await h.addProjectItem(project.id, { type: 'wall', widthM: 4, heightM: 2.8, panelId: panels[0].id, params: {} });

  const list = await h.listProjects();
  const found = list.find((p) => p.id === project.id);
  assert.ok(found, 'проект должен быть в списке');
  assert.strictEqual(found.status, 'draft');
  assert.ok(found.totals.total > 0, 'сумма проекта должна быть посчитана в списке');
});

test('listProjects для проекта без позиций возвращает нулевую сумму (не падает)', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  await h.createProject({ clientName: 'Пустой', brandId: 1 });
  const list = await h.listProjects();
  const found = list.find((p) => p.clientName === 'Пустой');
  assert.deepStrictEqual(found.totals, { materials: 0, services: 0, total: 0 });
});

test('updateProjectStatus переключает draft -> sent и обратно', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  const project = await h.createProject({ clientName: 'Статус тест', brandId: 1 });

  const sent = await h.updateProjectStatus(project.id, { status: 'sent' });
  assert.strictEqual(sent.status, 'sent');

  const backToDraft = await h.updateProjectStatus(project.id, { status: 'draft' });
  assert.strictEqual(backToDraft.status, 'draft');
});

test('updateProjectStatus отклоняет недопустимое значение статуса', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  const project = await h.createProject({ clientName: 'Тест', brandId: 1 });
  await assertThrowsAsync(() => h.updateProjectStatus(project.id, { status: 'archived' }), ApiError);
});

test('updateProjectItem пересчитывает позицию с новыми размерами (та же логика, что и add)', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  const project = await h.createProject({ clientName: 'Редактирование', brandId: 1 });
  const panels = await store.listPanels(1);
  const panel = panels[0];

  const item = await h.addProjectItem(project.id, { type: 'wall', widthM: 3, heightM: 2.8, panelId: panel.id, params: {} });
  const originalTotal = item.calcResult.total;

  const updated = await h.updateProjectItem(item.id, { type: 'wall', widthM: 6, heightM: 2.8, panelId: panel.id, params: {} });
  assert.strictEqual(updated.id, item.id, 'id позиции не должен меняться при редактировании');
  assert.strictEqual(updated.widthM, 6);
  assert.ok(updated.calcResult.total > originalTotal, 'увеличение ширины должно увеличить сумму');

  const result = await h.getProjectWithItemsAndTotal(project.id);
  assert.strictEqual(result.items.length, 1, 'редактирование не должно создавать вторую позицию');
});

test('updateProjectItem для несуществующей позиции — ошибка 404', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  await assertThrowsAsync(() => h.updateProjectItem(999, { type: 'wall', widthM: 1, heightM: 1, panelId: 1 }), ApiError);
});

test('listPriceRates и updateRate — тарифы можно прочитать и изменить (ТЗ п.4)', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  const rates = await h.listPriceRates();
  const bend = rates.find((r) => r.code === 'bend');
  assert.strictEqual(bend.price, 2500);

  const updated = await h.updateRate('bend', { price: 3000 });
  assert.strictEqual(updated.price, 3000);

  // Новый расчёт должен использовать обновлённый тариф
  const project = await h.createProject({ clientName: 'Тариф тест', brandId: 1 });
  const panels = await store.listPanels(1);
  const item = await h.addProjectItem(project.id, {
    type: 'wall_protrusion', widthM: 4, heightM: 2.8, panelId: panels[0].id,
    params: { protrusion: { shape: 'round', diameterM: 0.5, heightM: 2.8 } }
  });
  assert.ok(item.calcResult.services.bends > 0);
});

test('updateRate для неизвестного кода тарифа — ошибка 404', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  await assertThrowsAsync(() => h.updateRate('unknown_code', { price: 100 }), ApiError);
});

test('updateRate с отрицательной ценой — ошибка 400', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  await assertThrowsAsync(() => h.updateRate('bend', { price: -100 }), ApiError);
});

test('createPanel добавляет новую панель в каталог бренда (ТЗ: пополнение каталога)', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  const panel = await h.createPanel({
    brandId: 1, article: 'AW-STONE-3', name: 'Каменная панель 3мм', thicknessMm: 3, pricePerUnit: 5200
  });
  assert.strictEqual(panel.article, 'AW-STONE-3');

  const panels = await h.listPanels({ brandId: 1 });
  assert.ok(panels.some((p) => p.id === panel.id), 'новая панель должна появиться в каталоге');
});

test('createPanel с несуществующим brandId — ошибка 400', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  await assertThrowsAsync(() => h.createPanel({
    brandId: 999, article: 'X', name: 'Y', pricePerUnit: 100
  }), ApiError);
});

test('createPanel без обязательных полей — ошибка 400', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  await assertThrowsAsync(() => h.createPanel({ brandId: 1, article: 'X' }), ApiError);
});

(async () => {
  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log('✓', name);
      passed++;
    } catch (e) {
      console.error('✗', name, '\n  ', e.stack);
      process.exitCode = 1;
    }
  }
  console.log(`\n${passed}/${tests.length} тестов прошло успешно`);
})();
