import React from 'react';
import { useState } from 'react';

export function Sidebar({ projects, brands, activeProjectId, onSelect, onCreate, onOpenSettings }) {
  const [creating, setCreating] = useState(false);
  const [clientName, setClientName] = useState('');
  const [managerName, setManagerName] = useState('');
  const [brandId, setBrandId] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleCreate() {
    if (!clientName.trim()) {
      setError('Укажите имя клиента');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onCreate({ clientName: clientName.trim(), managerName: managerName.trim(), brandId: brandId ? Number(brandId) : undefined });
      setCreating(false);
      setClientName('');
      setManagerName('');
    } catch (e) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="sidebar">
      <div className="brand">
        <span className="brand-mark">ALL WALL</span>
        <span className="brand-tag mono">КОНФИГУРАТОР</span>
      </div>

      <div className="sidebar-label">Проекты</div>

      {projects.map((p) => (
        <button
          key={p.id}
          className={`project-item${p.id === activeProjectId ? ' active' : ''}`}
          onClick={() => onSelect(p.id)}
        >
          <div className="project-item-top">
            <div className="project-name">{p.clientName}</div>
            <span className={`status-badge ${p.status}`}>{p.status === 'sent' ? 'Отправлено' : 'Черновик'}</span>
          </div>
          <div className="project-meta mono">
            {formatDate(p.createdAt)} · {formatMoney(p.totals?.total || 0)} ₽
          </div>
        </button>
      ))}

      {!creating && (
        <button className="new-project-btn" onClick={() => setCreating(true)}>+ Новый проект</button>
      )}

      {creating && (
        <div className="new-project-form">
          <input
            placeholder="Имя клиента"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            autoFocus
          />
          <input
            placeholder="Менеджер (необязательно)"
            value={managerName}
            onChange={(e) => setManagerName(e.target.value)}
          />
          <select value={brandId} onChange={(e) => setBrandId(e.target.value)}>
            <option value="">Без предпочтения (смешанный проект)</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          {error && <div className="error-text">{error}</div>}
          <div className="form-row-buttons">
            <button className="btn-small confirm" onClick={handleCreate} disabled={submitting}>
              {submitting ? '…' : 'Создать'}
            </button>
            <button className="btn-small cancel" onClick={() => { setCreating(false); setError(null); }}>
              Отмена
            </button>
          </div>
        </div>
      )}

      <button className="settings-nav-btn" onClick={onOpenSettings}>⚙ Настройки: тарифы и каталог</button>
    </div>
  );
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('ru-RU');
}

function formatMoney(n) {
  return Math.round(n).toLocaleString('ru-RU');
}
