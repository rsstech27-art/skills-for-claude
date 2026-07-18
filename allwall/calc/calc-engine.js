/**
 * Расчётный движок All Wall.
 *
 * Формулы реконструированы из брифа заказчика (созвон-транскрибация).
 * Помечены места, которые ТРЕБУЮТ подтверждения у заказчика — см. README.md.
 *
 * Все функции чистые: (входные размеры, панель, тарифы) -> результат расчёта.
 * Это специально сделано без побочных эффектов и без БД, чтобы можно было
 * тестировать логику отдельно от сервера.
 */

/** Округление вверх до целого (панели/профили нельзя купить дробно) */
function ceil(n) {
  return Math.ceil(n - 1e-9); // защита от погрешностей плавающей точки
}

/**
 * Считает облицовку прямой стены панелями.
 * @param {number} widthM - ширина стены, м
 * @param {number} heightM - высота стены, м
 * @param {object} panel - { widthM, heightM, pricePerUnit } размеры и цена ОДНОЙ панели бренда
 * @param {object} rates - { profile, install_wall } цены за шт / м²
 */
function calcStraightWall(widthM, heightM, panel, rates) {
  if (widthM <= 0 || heightM <= 0) throw new Error('Размеры стены должны быть positive');

  const area = widthM * heightM;

  // Сколько панелей по горизонтали нужно, чтобы закрыть ширину
  const panelsAcross = ceil(widthM / panel.widthM);
  // Сколько ярусов панелей по высоте (если высота стены больше высоты панели)
  const tiers = ceil(heightM / panel.heightM);
  const panelsCount = panelsAcross * tiers;

  // Профили ставятся в каждый стык между соседними панелями по горизонтали + 1 на край.
  // ОТКРЫТЫЙ ВОПРОС: подтвердить у заказчика точную логику подсчёта для крайних случаев.
  const profilesCount = panelsAcross + 1;

  const panelsCost = panelsCount * panel.pricePerUnit;
  const profilesCost = profilesCount * rates.profile;
  const installCost = area * rates.install_wall;

  return {
    type: 'wall',
    area: round2(area),
    panelsCount,
    tiers,
    warning: tiers > 1 ? 'Высота превышает высоту панели — стена разбита на несколько ярусов' : null,
    profilesCount,
    materials: { panels: round2(panelsCost) },
    services: { profiles: round2(profilesCost), install: round2(installCost) },
    total: round2(panelsCost + profilesCost + installCost)
  };
}

/**
 * Стена с прямоугольным или круглым выступом.
 * @param {object} protrusion - { shape: 'rect'|'round', widthM, heightM, depthM? } для rect;
 *                               { shape:'round', diameterM, heightM } для round
 */
function calcWallWithProtrusion(widthM, heightM, panel, rates, protrusion) {
  const base = calcStraightWall(widthM, heightM, panel, rates);

  let perimeterM;
  let extraArea;
  if (protrusion.shape === 'rect') {
    // Периметр выступающих граней (без задней стороны, она у стены)
    perimeterM = 2 * protrusion.depthM + protrusion.widthM;
    extraArea = (protrusion.widthM + 2 * protrusion.depthM) * protrusion.heightM;
  } else if (protrusion.shape === 'round') {
    perimeterM = Math.PI * protrusion.diameterM;
    extraArea = perimeterM * protrusion.heightM;
  } else {
    throw new Error('Неизвестная форма выступа: ' + protrusion.shape);
  }

  const bendCost = perimeterM * rates.bend;
  const extraPanels = ceil(extraArea / (panel.widthM * panel.heightM));
  const extraPanelsCost = extraPanels * panel.pricePerUnit;
  const extraInstallCost = extraArea * rates.install_wall;

  return {
    type: 'wall_protrusion',
    base,
    protrusion: {
      perimeterM: round2(perimeterM),
      extraArea: round2(extraArea),
      extraPanels
    },
    materials: { panels: round2(base.materials.panels + extraPanelsCost) },
    services: {
      profiles: base.services.profiles,
      install: round2(base.services.install + extraInstallCost),
      bends: round2(bendCost)
    },
    total: round2(base.total + extraPanelsCost + extraInstallCost + bendCost)
  };
}

/**
 * Стена с проёмом (окно или дверь) — площадь минус проём, плюс откосы.
 * @param {object} opening - { widthM, heightM, returnDepthM } reveal/откос глубина, м
 * @param {string} openingType - 'window' | 'door'
 */
function calcWallWithOpening(widthM, heightM, panel, rates, opening, openingType) {
  if (opening.widthM >= widthM || opening.heightM >= heightM) {
    throw new Error('Проём не может быть больше самой стены');
  }

  const grossArea = widthM * heightM;
  const openingArea = opening.widthM * opening.heightM;
  const netArea = grossArea - openingArea;

  // Периметр откосов. Для окна — 4 стороны (окно со всех сторон окружено стеной).
  // Для двери — 3 стороны (низ — пол, откоса нет).
  // ОТКРЫТЫЙ ВОПРОС: подтвердить у заказчика — не всегда дверь стоит впритык к полу.
  const revealSides = round2(openingType === 'door'
    ? (2 * opening.heightM + opening.widthM)
    : (2 * opening.heightM + 2 * opening.widthM));

  const revealArea = revealSides * opening.returnDepthM;
  const revealPanels = ceil(revealArea / (panel.widthM * panel.heightM));
  const revealPanelsCost = revealPanels * panel.pricePerUnit;

  const bendCost = revealSides * rates.bend;

  const mainPanels = ceil(netArea / (panel.widthM * panel.heightM));
  const mainPanelsCost = mainPanels * panel.pricePerUnit;
  const profilesCount = ceil(widthM / panel.widthM) + 1;
  const profilesCost = profilesCount * rates.profile;
  const installCost = netArea * rates.install_wall;

  return {
    type: openingType === 'door' ? 'wall_door' : 'wall_window',
    netArea: round2(netArea),
    mainPanels,
    revealSides: round2(revealSides),
    revealPanels,
    materials: { panels: round2(mainPanelsCost + revealPanelsCost) },
    services: {
      profiles: round2(profilesCost),
      install: round2(installCost),
      bends: round2(bendCost)
    },
    total: round2(mainPanelsCost + revealPanelsCost + profilesCost + installCost + bendCost)
  };
}

/**
 * Колонна — прямоугольная/квадратная или круглая.
 * @param {object} column - { shape:'rect', widthM, depthM, heightM } | { shape:'round', diameterM, heightM }
 */
function calcColumn(column, panel, rates) {
  if (column.shape === 'rect') {
    const perimeterM = 2 * (column.widthM + column.depthM);
    const area = perimeterM * column.heightM;
    const panelsCount = ceil(area / (panel.widthM * panel.heightM));
    const panelsCost = panelsCount * panel.pricePerUnit;
    // 4 внешних угла колонны — каждый угол это загиб на всю высоту
    const bendsLengthM = 4 * column.heightM;
    const bendCost = bendsLengthM * rates.bend;
    const installCost = area * rates.install_wall;

    return {
      type: 'column',
      shape: 'rect',
      area: round2(area),
      panelsCount,
      materials: { panels: round2(panelsCost) },
      services: { install: round2(installCost), bends: round2(bendCost) },
      total: round2(panelsCost + installCost + bendCost)
    };
  }

  if (column.shape === 'round') {
    const perimeterM = Math.PI * column.diameterM;
    const area = perimeterM * column.heightM;
    const panelsCount = ceil(area / (panel.widthM * panel.heightM));
    const panelsCost = panelsCount * panel.pricePerUnit;
    // ОТКРЫТЫЙ ВОПРОС: подтвердить у заказчика модель монтажа радиуса —
    // сейчас взят весь периметр колонны как "погонные метры радиуса".
    const installCost = perimeterM * column.heightM * 0 + perimeterM * rates.install_radius;

    return {
      type: 'column',
      shape: 'round',
      area: round2(area),
      panelsCount,
      materials: { panels: round2(panelsCost) },
      services: { install: round2(installCost) },
      total: round2(panelsCost + installCost)
    };
  }

  throw new Error('Неизвестная форма колонны: ' + column.shape);
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

module.exports = {
  calcStraightWall,
  calcWallWithProtrusion,
  calcWallWithOpening,
  calcColumn
};
