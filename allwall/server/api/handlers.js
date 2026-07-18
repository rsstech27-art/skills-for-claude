/**
 * Обработчики бизнес-логики API. Не зависят от Express — принимают store
 * и обычные объекты, возвращают Promise с результатом или бросают ApiError.
 * Все методы async — совместимо и с memory-store (синхронные значения,
 * await просто резолвит их сразу), и с pg-store (реальные Promise к БД).
 */

const {
  calcStraightWall,
  calcWallWithProtrusion,
  calcWallWithOpening,
  calcColumn
} = require('../../calc/calc-engine');

const {
  createWallLayout,
  applyLayoutDiff,
  computeLayoutStats
} = require('../../calc/layout-engine');

const VALID_STATUSES = ['draft', 'sent'];

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function createHandlers(store) {
  async function listBrands() {
    return store.listBrands();
  }

  async function listPanels({ brandId }) {
    return store.listPanels(brandId ? Number(brandId) : undefined);
  }

  async function createPanel({ brandId, article, name, thicknessMm, pricePerUnit }) {
    if (!brandId || !article || !name || !pricePerUnit) {
      throw new ApiError(400, 'brandId, article, name и pricePerUnit обязательны');
    }
    const brand = await store.getBrand(Number(brandId));
    if (!brand) throw new ApiError(400, 'Неизвестный brandId');
    if (Number(pricePerUnit) <= 0) throw new ApiError(400, 'pricePerUnit должен быть положительным');
    return store.createPanel({
      brandId: brand.id, article, name,
      thicknessMm: thicknessMm ? Number(thicknessMm) : null,
      pricePerUnit: Number(pricePerUnit)
    });
  }

  async function listPriceRates() {
    return store.listPriceRates();
  }

  async function updateRate(code, { price }) {
    if (price === undefined || Number(price) < 0) throw new ApiError(400, 'Некорректная цена');
    const updated = await store.updateRate(code, Number(price));
    if (!updated) throw new ApiError(404, 'Тариф не найден: ' + code);
    return updated;
  }

  async function createProject({ clientName, managerName, brandId }) {
    if (!clientName) throw new ApiError(400, 'clientName обязателен');
    let brand = null;
    if (brandId !== undefined && brandId !== null && brandId !== '') {
      brand = await store.getBrand(Number(brandId));
      if (!brand) throw new ApiError(400, 'Неизвестный brandId');
    }
    return store.createProject({ clientName, managerName, brandId: brand ? brand.id : null });
  }

  /** Список проектов — с суммой и статусом каждого, для главного экрана (ТЗ п.6.1) */
  async function listProjects() {
    const projects = await store.listProjects();
    const withTotals = await Promise.all(
      projects.map(async (project) => {
        const items = await store.listProjectItems(project.id);
        const totals = sumItemTotals(items);
        return { ...project, totals };
      })
    );
    return withTotals;
  }

  async function updateProjectStatus(projectId, { status }) {
    if (!VALID_STATUSES.includes(status)) {
      throw new ApiError(400, `status должен быть одним из: ${VALID_STATUSES.join(', ')}`);
    }
    const project = await store.getProject(Number(projectId));
    if (!project) throw new ApiError(404, 'Проект не найден');
    return store.updateProjectStatus(project.id, status);
  }

  async function getProjectWithItemsAndTotal(projectId) {
    const project = await store.getProject(Number(projectId));
    if (!project) throw new ApiError(404, 'Проект не найден');
    const items = await store.listProjectItems(project.id);
    return { project, items, totals: sumItemTotals(items) };
  }

  /**
   * Общая логика: считает calcResult по данным позиции (тип/размеры/панель/params).
   * Используется и при добавлении, и при редактировании позиции — единый источник истины.
   */
  async function computeCalcResultForBody(body, panel) {
    const rates = await store.getRatesMap();
    const brandDims = await panelBrandDims(store, panel);
    const panelForCalc = {
      widthM: brandDims.widthM,
      heightM: brandDims.heightM,
      pricePerUnit: Number(panel.pricePerUnit)
    };

    const { widthM, heightM, params = {} } = body;

    switch (body.type) {
      case 'wall':
      case 'wall_window':
      case 'wall_door': {
        const opening = body.type === 'wall' ? null : params.opening;

        if (params.layoutDiff) {
          // ВИЗУАЛЬНЫЙ РЕЖИМ: менеджер редактировал раскладку в редакторе.
          // Сервер строит каноническую сетку САМ из width/height/opening и применяет
          // только точечные правки — не доверяет готовой сетке от клиента целиком.
          //
          // ИЗВЕСТНОЕ УПРОЩЕНИЕ: в этом режиме returnDepthM (глубина откоса) не
          // используется — загиб считается только по периметру выреза на лицевой
          // сетке. Для расчёта с учётом глубины откоса — формульный режим ниже.
          let layout = createWallLayout({
            widthM: Number(widthM),
            heightM: Number(heightM),
            panelWidthM: panelForCalc.widthM,
            panelHeightM: panelForCalc.heightM,
            opening: opening
              ? { xM: Number(opening.xM), yM: Number(opening.yM), wM: Number(opening.wM), hM: Number(opening.hM) }
              : null
          });
          try {
            layout = applyLayoutDiff(layout, params.layoutDiff);
          } catch (e) {
            throw new ApiError(400, 'Некорректная раскладка: ' + e.message);
          }
          const calcResult = computeLayoutStats(layout, panelForCalc, rates);
          calcResult.layout = layout;
          return calcResult;
        }
        if (body.type === 'wall') {
          return calcStraightWall(Number(widthM), Number(heightM), panelForCalc, rates);
        }
        if (!opening) throw new ApiError(400, 'Для окна/двери требуется opening');
        if (!opening.returnDepthM) throw new ApiError(400, 'Для формульного режима (без layoutDiff) нужен returnDepthM — глубина откоса');
        return calcWallWithOpening(
          Number(widthM), Number(heightM), panelForCalc, rates,
          { widthM: Number(opening.wM), heightM: Number(opening.hM), returnDepthM: Number(opening.returnDepthM) },
          body.type === 'wall_door' ? 'door' : 'window'
        );
      }
      case 'wall_protrusion':
        return calcWallWithProtrusion(Number(widthM), Number(heightM), panelForCalc, rates, params.protrusion);
      case 'column':
        return calcColumn(params.column, panelForCalc, rates);
      default:
        throw new ApiError(400, 'Неизвестный тип поверхности: ' + body.type);
    }
  }

  /** Добавляет поверхность в проект: считает через calc-engine/layout-engine и сохраняет результат. */
  async function addProjectItem(projectId, body) {
    const project = await store.getProject(Number(projectId));
    if (!project) throw new ApiError(404, 'Проект не найден');

    const panel = await store.getPanel(Number(body.panelId));
    if (!panel) throw new ApiError(400, 'Неизвестный panelId');

    const calcResult = await computeCalcResultForBody(body, panel);
    const { widthM, heightM, params = {} } = body;

    return store.addProjectItem({
      projectId: project.id,
      type: body.type,
      widthM: widthM ? Number(widthM) : null,
      heightM: heightM ? Number(heightM) : null,
      panelId: panel.id,
      params,
      calcResult
    });
  }

  /** Редактирует существующую позицию: пересчитывает calcResult заново (та же логика, что и при добавлении). */
  async function updateProjectItem(itemId, body) {
    const item = await store.getProjectItem(Number(itemId));
    if (!item) throw new ApiError(404, 'Позиция не найдена');

    const panel = await store.getPanel(Number(body.panelId));
    if (!panel) throw new ApiError(400, 'Неизвестный panelId');

    const calcResult = await computeCalcResultForBody(body, panel);
    const { widthM, heightM, params = {} } = body;

    return store.updateProjectItem(item.id, {
      type: body.type,
      widthM: widthM ? Number(widthM) : null,
      heightM: heightM ? Number(heightM) : null,
      panelId: panel.id,
      params,
      calcResult
    });
  }

  async function deleteProjectItem(itemId) {
    const ok = await store.deleteProjectItem(Number(itemId));
    if (!ok) throw new ApiError(404, 'Позиция не найдена');
    return { deleted: true };
  }

  return {
    listBrands,
    listPanels,
    createPanel,
    listPriceRates,
    updateRate,
    createProject,
    listProjects,
    updateProjectStatus,
    getProjectWithItemsAndTotal,
    addProjectItem,
    updateProjectItem,
    deleteProjectItem
  };
}

function sumItemTotals(items) {
  const totals = items.reduce((acc, item) => {
    const r = item.calcResult;
    if (!r) return acc;
    acc.materials += sumValues(r.materials);
    acc.services += sumValues(r.services);
    acc.total += r.total;
    return acc;
  }, { materials: 0, services: 0, total: 0 });
  return roundTotals(totals);
}

async function panelBrandDims(store, panel) {
  const brand = await store.getBrand(panel.brandId);
  return { widthM: Number(brand.panelWidthM), heightM: Number(brand.panelHeightM) };
}

function sumValues(obj) {
  if (!obj) return 0;
  return Object.values(obj).reduce((s, v) => s + (v || 0), 0);
}

function roundTotals(t) {
  return {
    materials: Math.round(t.materials * 100) / 100,
    services: Math.round(t.services * 100) / 100,
    total: Math.round(t.total * 100) / 100
  };
}

module.exports = { createHandlers, ApiError };
