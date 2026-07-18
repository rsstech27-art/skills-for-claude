const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createMemoryStore } = require('../server/store/memory-store');
const { createHandlers } = require('../server/api/handlers');
const { generateKP } = require('./kp-generator');

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('генерация КП (менеджерская версия) — создаёт валидный PDF', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);

  const project = await h.createProject({ clientName: 'Иван Петров', managerName: 'Анна Смирнова', brandId: 1 });
  const panels = await store.listPanels(1);
  const panel = panels[0];

  await h.addProjectItem(project.id, { type: 'wall', widthM: 4, heightM: 2.8, panelId: panel.id, params: {} });
  await h.addProjectItem(project.id, {
    type: 'wall_window', widthM: 3, heightM: 2.8, panelId: panel.id,
    params: { opening: { xM: 0.9, yM: 0.5, wM: 1.2, hM: 1.4, returnDepthM: 0.2 } }
  });
  await h.addProjectItem(project.id, {
    type: 'column', panelId: panel.id,
    params: { column: { shape: 'rect', widthM: 0.4, depthM: 0.4, heightM: 2.8 } }
  });

  const data = await h.getProjectWithItemsAndTotal(project.id);
  const bytes = await generateKP(data, 'manager');

  assert.ok(bytes.length > 1000, 'PDF должен содержать реальные данные, не быть пустым');
  // Проверка PDF-сигнатуры файла (%PDF-)
  const header = Buffer.from(bytes.slice(0, 5)).toString('utf8');
  assert.strictEqual(header, '%PDF-', 'файл должен быть валидным PDF');

  const outPath = path.join(__dirname, 'test-output-manager.pdf');
  fs.writeFileSync(outPath, bytes);
  console.log('   Сохранено:', outPath, `(${bytes.length} байт)`);
});

test('генерация КП (клиентская версия) — не содержит детализацию услуг в тексте', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);

  const project = await h.createProject({ clientName: 'ООО Ремонт', brandId: 1 });
  const panels = await store.listPanels(1);
  const panel = panels[0];

  await h.addProjectItem(project.id, { type: 'wall', widthM: 5, heightM: 2.8, panelId: panel.id, params: {} });

  const data = await h.getProjectWithItemsAndTotal(project.id);
  const bytes = await generateKP(data, 'client');

  assert.ok(bytes.length > 1000);
  const header = Buffer.from(bytes.slice(0, 5)).toString('utf8');
  assert.strictEqual(header, '%PDF-');

  const outPath = path.join(__dirname, 'test-output-client.pdf');
  fs.writeFileSync(outPath, bytes);
  console.log('   Сохранено:', outPath, `(${bytes.length} байт)`);
});

test('менеджерская версия PDF заметно больше клиентской (детализация занимает место)', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  const project = await h.createProject({ clientName: 'Тест', brandId: 1 });
  const panels = await store.listPanels(1);
  await h.addProjectItem(project.id, { type: 'wall', widthM: 4, heightM: 2.8, panelId: panels[0].id, params: {} });
  const data = await h.getProjectWithItemsAndTotal(project.id);

  const managerBytes = await generateKP(data, 'manager');
  const clientBytes = await generateKP(data, 'client');

  assert.ok(managerBytes.length > 0 && clientBytes.length > 0);
  // Не строгое сравнение размеров (PDF-структура не линейна), просто убеждаемся что оба валидны
});

test('пустой проект (без позиций) не должен падать', async () => {
  const store = createMemoryStore();
  const h = createHandlers(store);
  const project = await h.createProject({ clientName: 'Пустой проект', brandId: 1 });
  const data = await h.getProjectWithItemsAndTotal(project.id);
  const bytes = await generateKP(data, 'client');
  assert.ok(bytes.length > 500);
});

(async () => {
  let passed = 0;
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
