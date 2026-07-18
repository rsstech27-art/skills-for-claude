import React from 'react';
const TYPE_LABELS = {
  wall: 'Прямая стена',
  wall_protrusion: 'Стена с выступом',
  wall_window: 'Стена с окном',
  wall_door: 'Стена с дверным проёмом',
  column: 'Колонна'
};

export function SurfaceCard({ item, panels, brands, onDelete, onEdit }) {
  const r = item.calcResult;
  if (!r) return null;

  const panel = panels?.find((p) => p.id === item.panelId);
  const brand = panel && brands?.find((b) => b.id === panel.brandId);

  return (
    <div className="surface-card">
      <div className="surface-card-top">
        <span className="surface-type">{TYPE_LABELS[item.type] || item.type}</span>
        <div className="card-top-right">
          <div className="card-actions">
            <button className="edit-item-btn" onClick={() => onEdit(item)} aria-label="Редактировать позицию">
              Изменить
            </button>
            <button className="delete-item-btn" onClick={() => onDelete(item.id)} aria-label="Удалить позицию">
              Удалить ✕
            </button>
          </div>
          <span className="surface-total mono">{formatMoney(r.total)} ₽</span>
        </div>
      </div>

      {panel && (
        <div className="panel-tag mono">{brand?.name} · {panel.name}</div>
      )}

      {r.warning && <div className="warning-badge">⚠ {r.warning}</div>}

      {(item.widthM || item.heightM) && (
        <div className="dims">
          {item.widthM && (
            <div className="dim">
              <span className="dim-label">Ширина</span>
              <div className="dim-line">
                <span className="dim-arrow">◄</span>
                <span className="dim-value mono">{item.widthM}</span>
                <span className="dim-arrow">►</span>
              </div>
              <span className="dim-unit mono">м</span>
            </div>
          )}
          {item.heightM && (
            <div className="dim">
              <span className="dim-label">Высота</span>
              <div className="dim-line">
                <span className="dim-arrow">◄</span>
                <span className="dim-value mono">{item.heightM}</span>
                <span className="dim-arrow">►</span>
              </div>
              <span className="dim-unit mono">м</span>
            </div>
          )}
        </div>
      )}

      <div className="breakdown">
        {(r.panelsCount || r.mainPanels) && (
          <div className="breakdown-row"><span>Панелей</span><span className="mono">{r.panelsCount || r.mainPanels} шт</span></div>
        )}
        {r.profilesCount && (
          <div className="breakdown-row"><span>Профилей</span><span className="mono">{r.profilesCount} шт</span></div>
        )}
        {r.revealSides && (
          <div className="breakdown-row"><span>Откосы</span><span className="mono">{r.revealSides} пог.м</span></div>
        )}
        {r.protrusion && (
          <div className="breakdown-row"><span>Загибы</span><span className="mono">{r.protrusion.perimeterM} пог.м</span></div>
        )}
        {r.bendLengthM > 0 && (
          <div className="breakdown-row"><span>Загибы (раскладка)</span><span className="mono">{r.bendLengthM} пог.м</span></div>
        )}
        <div className="breakdown-row"><span>Материалы</span><span className="mono">{formatMoney(sumOf(r.materials))} ₽</span></div>
        <div className="breakdown-row"><span>Услуги</span><span className="mono">{formatMoney(sumOf(r.services))} ₽</span></div>
      </div>
    </div>
  );
}

function sumOf(obj) {
  if (!obj) return 0;
  return Object.values(obj).reduce((s, v) => s + (v || 0), 0);
}

function formatMoney(n) {
  return Math.round(n).toLocaleString('ru-RU');
}
