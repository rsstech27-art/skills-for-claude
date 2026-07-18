import React, { useMemo, useState, useCallback } from 'react';
import {
  createWallLayout,
  toggleCell,
  cycleEdge,
  effectiveEdgeType,
  vEdgeKey,
  hEdgeKey
} from '../../../calc/layout-engine.js';

const PX_PER_M = 70; // масштаб отрисовки
const EDGE_HIT = 10;  // ширина кликабельной зоны вокруг ребра, px

/**
 * Визуальный редактор раскладки панелей. Менеджер:
 *  - кликает по ячейке — убирает/возвращает панель (для нестандартных вырезов)
 *  - кликает по внутреннему ребру — цикл auto → профиль → загиб → ничего
 *
 * Раскладка живёт в состоянии этого компонента (не глобально), но при каждом
 * изменении родитель получает актуальный diff через onChange — именно этот
 * diff (не всю сетку) уходит на сервер при сохранении позиции, сервер
 * пересчитывает авторитетно сам (см. server/api/handlers.js).
 */
export function WallLayoutEditor({ widthM, heightM, panelWidthM, panelHeightM, opening, onChange }) {
  const initialLayout = useMemo(() => {
    try {
      return createWallLayout({ widthM, heightM, panelWidthM, panelHeightM, opening });
    } catch {
      return null;
    }
  }, [widthM, heightM, panelWidthM, panelHeightM, opening]);

  const [layout, setLayout] = useState(initialLayout);

  // Пересоздаём раскладку, если поменялись исходные размеры (сброс правок менеджера)
  React.useEffect(() => { setLayout(initialLayout); }, [initialLayout]);

  const emitChange = useCallback((next) => {
    setLayout(next);
    if (!next) return;
    const removedCells = [];
    for (let r = 0; r < next.rows; r++) {
      for (let c = 0; c < next.cols; c++) {
        if (!next.cells[r][c]) removedCells.push([r, c]);
      }
    }
    onChange?.({ removedCells, edgeOverrides: next.edgeOverrides });
  }, [onChange]);

  if (!layout) {
    return <div className="layout-editor-error">Некорректные размеры для раскладки</div>;
  }

  const { cols, rows, cellWidthM, cellHeightM } = layout;
  const w = cols * cellWidthM * PX_PER_M;
  const h = rows * cellHeightM * PX_PER_M;

  function cellRect(row, col) {
    // row 0 — низ стены, но SVG считает y сверху вниз — переворачиваем
    const x = col * cellWidthM * PX_PER_M;
    const y = (rows - 1 - row) * cellHeightM * PX_PER_M;
    return { x, y, width: cellWidthM * PX_PER_M, height: cellHeightM * PX_PER_M };
  }

  return (
    <div className="layout-editor">
      <svg width={w} height={h} className="layout-svg" role="img" aria-label="Редактор раскладки панелей">
        {/* Ячейки */}
        {layout.cells.map((rowArr, r) =>
          rowArr.map((filled, c) => {
            const { x, y, width, height } = cellRect(r, c);
            return (
              <rect
                key={`cell-${r}-${c}`}
                x={x} y={y} width={width} height={height}
                className={filled ? 'layout-cell filled' : 'layout-cell empty'}
                onClick={() => emitChange(toggleCell(layout, r, c))}
              >
                <title>{filled ? 'Панель — клик, чтобы убрать' : 'Вырез — клик, чтобы вернуть панель'}</title>
              </rect>
            );
          })
        )}

        {/* Внутренние вертикальные рёбра (стыки по горизонтали) */}
        {Array.from({ length: rows }).map((_, r) =>
          Array.from({ length: cols - 1 }).map((_, c) => {
            const type = effectiveEdgeType(layout, 'V', r, c);
            const { x, y, height } = cellRect(r, c + 1);
            return (
              <g key={`v-${r}-${c}`}>
                <line
                  x1={x} y1={y} x2={x} y2={y + height}
                  className={`layout-edge ${type}`}
                />
                <rect
                  x={x - EDGE_HIT / 2} y={y} width={EDGE_HIT} height={height}
                  className="layout-edge-hitbox"
                  onClick={() => emitChange(cycleEdge(layout, vEdgeKey(r, c)))}
                >
                  <title>{edgeTooltip(type)}</title>
                </rect>
              </g>
            );
          })
        )}

        {/* Внутренние горизонтальные рёбра (стыки ярусов) */}
        {Array.from({ length: rows - 1 }).map((_, r) =>
          Array.from({ length: cols }).map((_, c) => {
            const type = effectiveEdgeType(layout, 'H', r, c);
            // Граница между ярусом r (ниже) и r+1 (выше) — это верхний край ячейки r
            // (в экранных координатах SVG: чем выше физически, тем меньше y)
            const { x, y, width } = cellRect(r, c);
            return (
              <g key={`h-${r}-${c}`}>
                <line
                  x1={x} y1={y} x2={x + width} y2={y}
                  className={`layout-edge ${type}`}
                />
                <rect
                  x={x} y={y - EDGE_HIT / 2} width={width} height={EDGE_HIT}
                  className="layout-edge-hitbox"
                  onClick={() => emitChange(cycleEdge(layout, hEdgeKey(r, c)))}
                >
                  <title>{edgeTooltip(type)}</title>
                </rect>
              </g>
            );
          })
        )}
      </svg>

      <div className="layout-legend">
        <span className="legend-item"><span className="legend-swatch profile" /> профиль</span>
        <span className="legend-item"><span className="legend-swatch bend" /> загиб</span>
        <span className="legend-item"><span className="legend-swatch none" /> нет</span>
        <span className="legend-hint">Клик по панели — убрать/вернуть. Клик по стыку — сменить тип.</span>
      </div>
    </div>
  );
}

function edgeTooltip(type) {
  const labels = { profile: 'Профиль', bend: 'Загиб', none: 'Нет' };
  return `${labels[type] || type} — клик, чтобы сменить`;
}
