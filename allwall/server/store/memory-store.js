/**
 * In-memory реализация хранилища данных — тот же интерфейс, что будет
 * у продакшен-версии на Postgres (db/pg-store.js).
 *
 * Используется здесь для тестирования бизнес-логики API без реального
 * сервера БД. В Replit заменяется на db/pg-store.js без изменения роутов.
 */

function createMemoryStore() {
  let ids = { brand: 0, panel: 0, project: 0, item: 0 };

  const brands = [];
  const panels = [];
  const priceRates = new Map();
  const projects = [];
  const items = [];

  // Стартовые данные — как в schema.sql
  const allWall = { id: ++ids.brand, name: 'All Wall', panelHeightM: 2.8, panelWidthM: 1.22 };
  const legend = { id: ++ids.brand, name: 'Legend', panelHeightM: 2.9, panelWidthM: 1.10 };
  brands.push(allWall, legend);

  panels.push(
    { id: ++ids.panel, brandId: allWall.id, article: 'AW-BAMBOO-5', name: 'Бамбуковая декоративная панель 5мм', thicknessMm: 5, pricePerUnit: 3500 },
    { id: ++ids.panel, brandId: allWall.id, article: 'AW-FABRIC-8', name: 'Тканевая панель 8мм', thicknessMm: 8, pricePerUnit: 4200 }
  );

  priceRates.set('bend', { code: 'bend', label: 'Загиб', unit: 'пог.м', price: 2500 });
  priceRates.set('profile', { code: 'profile', label: 'Установка профиля', unit: 'шт', price: 300 });
  priceRates.set('install_wall', { code: 'install_wall', label: 'Монтаж (плоскость)', unit: 'м²', price: 2500 });
  priceRates.set('install_radius', { code: 'install_radius', label: 'Монтаж радиуса', unit: 'пог.м', price: 4500 });

  return {
    listBrands: () => brands.slice(),
    getBrand: (id) => brands.find(b => b.id === id) || null,

    listPanels: (brandId) => panels.filter(p => !brandId || p.brandId === brandId),
    getPanel: (id) => panels.find(p => p.id === id) || null,
    createPanel: ({ brandId, article, name, thicknessMm, pricePerUnit }) => {
      const panel = { id: ++ids.panel, brandId, article, name, thicknessMm: thicknessMm ?? null, pricePerUnit };
      panels.push(panel);
      return panel;
    },

    listPriceRates: () => Array.from(priceRates.values()),
    getRatesMap: () => {
      const m = {};
      for (const [code, r] of priceRates) m[code] = r.price;
      return m;
    },
    updateRate: (code, price) => {
      const r = priceRates.get(code);
      if (!r) return null;
      r.price = price;
      return r;
    },

    createProject: ({ clientName, managerName, brandId }) => {
      const project = {
        id: ++ids.project,
        clientName,
        managerName: managerName || null,
        brandId,
        status: 'draft',
        createdAt: new Date().toISOString()
      };
      projects.push(project);
      return project;
    },
    getProject: (id) => projects.find(p => p.id === id) || null,
    listProjects: () => projects.slice(),
    updateProjectStatus: (id, status) => {
      const p = projects.find(p => p.id === id);
      if (!p) return null;
      p.status = status;
      return p;
    },

    addProjectItem: ({ projectId, type, widthM, heightM, panelId, params, calcResult }) => {
      const item = {
        id: ++ids.item,
        projectId, type, widthM, heightM, panelId,
        params: params || {},
        calcResult: calcResult || null,
        createdAt: new Date().toISOString()
      };
      items.push(item);
      return item;
    },
    listProjectItems: (projectId) => items.filter(i => i.projectId === projectId),
    getProjectItem: (id) => items.find(i => i.id === id) || null,
    updateProjectItem: (id, { type, widthM, heightM, panelId, params, calcResult }) => {
      const item = items.find(i => i.id === id);
      if (!item) return null;
      item.type = type;
      item.widthM = widthM;
      item.heightM = heightM;
      item.panelId = panelId;
      item.params = params || {};
      item.calcResult = calcResult || null;
      return item;
    },
    deleteProjectItem: (id) => {
      const idx = items.findIndex(i => i.id === id);
      if (idx === -1) return false;
      items.splice(idx, 1);
      return true;
    }
  };
}

module.exports = { createMemoryStore };
