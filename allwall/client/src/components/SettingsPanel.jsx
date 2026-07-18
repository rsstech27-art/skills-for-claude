import React from 'react';
import { useState } from 'react';
import { api } from '../api';

/**
 * Настройки: тарифы услуг (редактируемые "менеджером/админом" — ТЗ п.4)
 * и каталог панелей (добавление новых артикулов). Открывается поверх
 * основного экрана, не отдельным роутом — проще для внутреннего инструмента.
 */
export function SettingsPanel({ rates, panels, brands, onRatesChange, onPanelsChange, onClose }) {
  return (
    <div className="settings-panel">
      <div className="settings-header">
        <h2>Настройки</h2>
        <button className="btn ghost" onClick={onClose}>Закрыть</button>
      </div>

      <RatesSection rates={rates} onChange={onRatesChange} />
      <CatalogSection panels={panels} brands={brands} onChange={onPanelsChange} />
    </div>
  );
}

function RatesSection({ rates, onChange }) {
  const [editingCode, setEditingCode] = useState(null);
  const [draftValue, setDraftValue] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  function startEdit(rate) {
    setEditingCode(rate.code);
    setDraftValue(String(rate.price));
    setError(null);
  }

  async function save(code) {
    const price = Number(draftValue);
    if (!(price >= 0)) { setError('Цена должна быть неотрицательным числом'); return; }
    setSaving(true);
    setError(null);
    try {
      await api.updateRate(code, price);
      await onChange();
      setEditingCode(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="settings-section">
      <h3>Тарифы услуг</h3>
      <table className="rates-table">
        <thead>
          <tr><th>Услуга</th><th>Единица</th><th>Цена</th><th /></tr>
        </thead>
        <tbody>
          {rates.map((r) => (
            <tr key={r.code}>
              <td>{r.label}</td>
              <td className="mono">{r.unit}</td>
              <td className="mono">
                {editingCode === r.code ? (
                  <input
                    type="number" min="0" step="1" className="field-input rate-input"
                    value={draftValue} onChange={(e) => setDraftValue(e.target.value)} autoFocus
                  />
                ) : (
                  `${r.price} ₽`
                )}
              </td>
              <td>
                {editingCode === r.code ? (
                  <>
                    <button className="btn-small confirm" onClick={() => save(r.code)} disabled={saving}>Сохранить</button>
                    <button className="btn-small cancel" onClick={() => setEditingCode(null)}>Отмена</button>
                  </>
                ) : (
                  <button className="btn-small cancel" onClick={() => startEdit(r)}>Изменить</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <div className="error-text">{error}</div>}
    </section>
  );
}

function CatalogSection({ panels, brands, onChange }) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ brandId: brands[0]?.id || '', article: '', name: '', thicknessMm: '', pricePerUnit: '' });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  function setField(key, value) { setForm((f) => ({ ...f, [key]: value })); }

  async function handleAdd() {
    if (!form.article.trim() || !form.name.trim() || !form.pricePerUnit) {
      setError('Заполните артикул, название и цену');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.createPanel({
        brandId: Number(form.brandId),
        article: form.article.trim(),
        name: form.name.trim(),
        thicknessMm: form.thicknessMm ? Number(form.thicknessMm) : undefined,
        pricePerUnit: Number(form.pricePerUnit)
      });
      await onChange();
      setForm({ brandId: brands[0]?.id || '', article: '', name: '', thicknessMm: '', pricePerUnit: '' });
      setAdding(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="settings-section">
      <h3>Каталог панелей</h3>
      <table className="rates-table">
        <thead>
          <tr><th>Артикул</th><th>Название</th><th>Толщина</th><th>Цена</th></tr>
        </thead>
        <tbody>
          {panels.map((p) => (
            <tr key={p.id}>
              <td className="mono">{p.article}</td>
              <td>{p.name}</td>
              <td className="mono">{p.thicknessMm ? `${p.thicknessMm} мм` : '—'}</td>
              <td className="mono">{p.pricePerUnit} ₽</td>
            </tr>
          ))}
        </tbody>
      </table>

      {!adding && (
        <button className="new-project-btn" onClick={() => setAdding(true)}>+ Добавить панель</button>
      )}

      {adding && (
        <div className="add-form" style={{ marginTop: 12 }}>
          <div className="add-form-grid">
            <div>
              <label className="field-label">Бренд</label>
              <select className="field-input" value={form.brandId} onChange={(e) => setField('brandId', e.target.value)}>
                {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label">Артикул</label>
              <input className="field-input" value={form.article} onChange={(e) => setField('article', e.target.value)} />
            </div>
            <div>
              <label className="field-label">Название</label>
              <input className="field-input" value={form.name} onChange={(e) => setField('name', e.target.value)} />
            </div>
            <div>
              <label className="field-label">Толщина, мм</label>
              <input type="number" min="0" className="field-input" value={form.thicknessMm} onChange={(e) => setField('thicknessMm', e.target.value)} />
            </div>
            <div>
              <label className="field-label">Цена за панель, ₽</label>
              <input type="number" min="0" className="field-input" value={form.pricePerUnit} onChange={(e) => setField('pricePerUnit', e.target.value)} />
            </div>
          </div>
          {error && <div className="error-text">{error}</div>}
          <div className="add-form-buttons">
            <button className="btn primary" onClick={handleAdd} disabled={saving}>{saving ? 'Сохраняю…' : 'Добавить'}</button>
            <button className="btn ghost" onClick={() => { setAdding(false); setError(null); }}>Отмена</button>
          </div>
        </div>
      )}
    </section>
  );
}
