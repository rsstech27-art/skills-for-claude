import React from 'react';
import { api } from '../api';

export function EstimateSummary({ project, totals, hasItems }) {
  return (
    <div className="estimate">
      <div className="estimate-title">Итоговая смета</div>

      {!hasItems ? (
        <div className="empty-estimate">Добавьте хотя бы одну поверхность, чтобы увидеть смету</div>
      ) : (
        <>
          <div className="estimate-line"><span>Материалы</span><span className="mono">{formatMoney(totals.materials)} ₽</span></div>
          <div className="estimate-line"><span>Услуги</span><span className="mono">{formatMoney(totals.services)} ₽</span></div>
          <div className="estimate-line total"><span>Всего</span><span className="mono">{formatMoney(totals.total)} ₽</span></div>
        </>
      )}

      <div className="kp-buttons">
        <a
          className="kp-btn primary"
          href={hasItems ? api.kpUrl(project.id, 'client') : undefined}
          target="_blank" rel="noreferrer"
          aria-disabled={!hasItems}
        >
          <span>Скачать КП (клиент)</span><span>↓</span>
        </a>
        <a
          className="kp-btn secondary"
          href={hasItems ? api.kpUrl(project.id, 'manager') : undefined}
          target="_blank" rel="noreferrer"
          aria-disabled={!hasItems}
        >
          <span>Скачать КП (менеджер)</span><span>↓</span>
        </a>
      </div>
    </div>
  );
}

function formatMoney(n) {
  return Math.round(n).toLocaleString('ru-RU');
}
