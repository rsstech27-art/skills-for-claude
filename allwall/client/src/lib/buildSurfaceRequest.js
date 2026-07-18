/**
 * Чистая логика: собирает тело запроса POST /api/projects/:id/items
 * из плоских полей формы AddSurfaceForm. Вынесено отдельно от компонента,
 * чтобы тестировать без React/JSX-сборщика.
 */

export function buildRequestBody(type, f) {
  const panelId = Number(f.panelId);
  if (!panelId) throw new Error('Выберите панель');

  switch (type) {
    case 'wall': {
      requirePositive(f, ['widthM', 'heightM']);
      const params = {};
      if (f.layoutDiff) params.layoutDiff = f.layoutDiff;
      return { type, widthM: Number(f.widthM), heightM: Number(f.heightM), panelId, params };
    }

    case 'wall_protrusion': {
      requirePositive(f, ['widthM', 'heightM', 'protrHeightM']);
      const shape = f.protrusionShape || 'rect';
      let protrusion;
      if (shape === 'round') {
        requirePositive(f, ['diameterM']);
        protrusion = { shape: 'round', diameterM: Number(f.diameterM), heightM: Number(f.protrHeightM) };
      } else {
        requirePositive(f, ['protrWidthM', 'depthM']);
        protrusion = { shape: 'rect', widthM: Number(f.protrWidthM), depthM: Number(f.depthM), heightM: Number(f.protrHeightM) };
      }
      return { type, widthM: Number(f.widthM), heightM: Number(f.heightM), panelId, params: { protrusion } };
    }

    case 'wall_window':
    case 'wall_door': {
      requirePositive(f, ['widthM', 'heightM', 'openingWidthM', 'openingHeightM']);
      const xM = f.openingXM !== undefined && f.openingXM !== '' ? Number(f.openingXM) : (Number(f.widthM) - Number(f.openingWidthM)) / 2;
      const yM = f.openingYM !== undefined && f.openingYM !== '' ? Number(f.openingYM) : 0;
      const opening = {
        xM, yM,
        wM: Number(f.openingWidthM), hM: Number(f.openingHeightM)
      };
      if (f.returnDepthM) opening.returnDepthM = Number(f.returnDepthM);
      const params = { opening };
      if (f.layoutDiff) params.layoutDiff = f.layoutDiff;
      return { type, widthM: Number(f.widthM), heightM: Number(f.heightM), panelId, params };
    }

    case 'column': {
      requirePositive(f, ['colHeightM']);
      const shape = f.columnShape || 'rect';
      let column;
      if (shape === 'round') {
        requirePositive(f, ['diameterM']);
        column = { shape: 'round', diameterM: Number(f.diameterM), heightM: Number(f.colHeightM) };
      } else {
        requirePositive(f, ['colWidthM', 'colDepthM']);
        column = { shape: 'rect', widthM: Number(f.colWidthM), depthM: Number(f.colDepthM), heightM: Number(f.colHeightM) };
      }
      return { type, panelId, params: { column } };
    }

    default:
      throw new Error('Неизвестный тип поверхности');
  }
}

/**
 * Обратное преобразование: из сохранённой позиции (как её вернул API) —
 * в плоские поля формы, которые редактирует AddSurfaceForm. Используется
 * при открытии позиции на редактирование — форма должна показать те же
 * значения, что были введены при создании.
 */
export function itemToFormFields(item) {
  const base = { panelId: String(item.panelId), widthM: item.widthM ?? '', heightM: item.heightM ?? '' };
  const params = item.params || {};

  switch (item.type) {
    case 'wall':
      return { ...base, layoutDiff: params.layoutDiff };

    case 'wall_protrusion': {
      const p = params.protrusion || {};
      return {
        ...base,
        protrusionShape: p.shape || 'rect',
        diameterM: p.diameterM ?? '',
        protrWidthM: p.widthM ?? '',
        depthM: p.depthM ?? '',
        protrHeightM: p.heightM ?? ''
      };
    }

    case 'wall_window':
    case 'wall_door': {
      const o = params.opening || {};
      return {
        ...base,
        openingWidthM: o.wM ?? '',
        openingHeightM: o.hM ?? '',
        openingXM: o.xM ?? '',
        openingYM: o.yM ?? '',
        returnDepthM: o.returnDepthM ?? '',
        layoutDiff: params.layoutDiff
      };
    }

    case 'column': {
      const c = params.column || {};
      return {
        panelId: base.panelId,
        columnShape: c.shape || 'rect',
        diameterM: c.diameterM ?? '',
        colWidthM: c.widthM ?? '',
        colDepthM: c.depthM ?? '',
        colHeightM: c.heightM ?? ''
      };
    }

    default:
      return base;
  }
}

export function requirePositive(fields, keys) {
  for (const k of keys) {
    const v = Number(fields[k]);
    if (!v || v <= 0) throw new Error('Заполните все размеры (положительные числа)');
  }
}
