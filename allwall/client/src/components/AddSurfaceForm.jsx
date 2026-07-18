import React from 'react';
import { useState, useEffect } from 'react';
import { buildRequestBody, itemToFormFields } from '../lib/buildSurfaceRequest';
import { WallLayoutEditor } from './WallLayoutEditor';

const SURFACE_TYPES = [
  { type: 'wall', label: 'Прямая стена' },
  { type: 'wall_protrusion', label: 'Выступ' },
  { type: 'wall_window', label: 'Окно' },
  { type: 'wall_door', label: 'Дверь' },
  { type: 'column', label: 'Колонна' }
];

// Визуальный редактор раскладки доступен только для этих типов —
// у выступа/колонны другая геометрия (обёртка вокруг объёма, не плоская сетка)
const LAYOUT_EDITOR_TYPES = ['wall', 'wall_window', 'wall_door'];

/**
 * Форма добавления/редактирования поверхности. Набор полей зависит от типа —
 * см. server/api/handlers.js addProjectItem/updateProjectItem.
 *
 * Режим редактирования: если передан editingItem, форма открывается сразу
 * с этим типом и предзаполненными полями (через itemToFormFields), а при
 * сабмите вызывается onUpdate вместо onAdd.
 */
export function AddSurfaceForm({ panels, brands, editingItem, onAdd, onUpdate, onCancelEdit }) {
  const [activeType, setActiveType] = useState(editingItem?.type || null);
  const [fields, setFields] = useState(editingItem ? itemToFormFields(editingItem) : {});
  const [showLayoutEditor, setShowLayoutEditor] = useState(false);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Если снаружи поменяли editingItem (выбрали другую позицию на редактирование) — пересобрать форму
  useEffect(() => {
    if (editingItem) {
      setActiveType(editingItem.type);
      setFields(itemToFormFields(editingItem));
      setShowLayoutEditor(false);
      setError(null);
    }
  }, [editingItem]);

  function openForm(type) {
    setActiveType(type);
    setFields({ panelId: panels[0]?.id || '' });
    setShowLayoutEditor(false);
    setError(null);
  }

  function closeForm() {
    setActiveType(null);
    setFields({});
    setShowLayoutEditor(false);
    setError(null);
    if (editingItem) onCancelEdit?.();
  }

  function setField(key, value) {
    // Правки размеров сбрасывают ранее нарисованную раскладку — она больше не соответствует новым размерам
    setFields((f) => {
      const next = { ...f, [key]: value };
      if (['widthM', 'heightM', 'openingWidthM', 'openingHeightM', 'openingXM', 'openingYM', 'panelId'].includes(key)) {
        delete next.layoutDiff;
      }
      return next;
    });
  }

  function handleLayoutChange(diff) {
    setFields((f) => ({ ...f, layoutDiff: diff }));
  }

  async function handleSubmit() {
    setError(null);
    try {
      const body = buildRequestBody(activeType, fields);
      setSubmitting(true);
      if (editingItem) {
        await onUpdate(editingItem.id, body);
      } else {
        await onAdd(body);
      }
      closeForm();
    } catch (e) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  }

  const selectedPanel = panels.find((p) => String(p.id) === String(fields.panelId));
  const selectedBrand = selectedPanel && brands.find((b) => b.id === selectedPanel.brandId);
  const panelDims = selectedBrand ? { widthM: Number(selectedBrand.panelWidthM), heightM: Number(selectedBrand.panelHeightM) } : null;
  const canShowLayoutEditor = LAYOUT_EDITOR_TYPES.includes(activeType) && isReadyForLayout(activeType, fields) && !!panelDims;
  const panelsByBrand = brands.map((b) => ({ brand: b, items: panels.filter((p) => p.brandId === b.id) }));

  return (
    <>
      {!editingItem && (
        <div className="add-surface-row">
          {SURFACE_TYPES.map(({ type, label }) => (
            <button
              key={type}
              className={`surface-btn${activeType === type ? ' active' : ''}`}
              onClick={() => (activeType === type ? closeForm() : openForm(type))}
            >
              + {label}
            </button>
          ))}
        </div>
      )}

      {activeType && (
        <div className="add-form">
          <div className="add-form-title">
            {editingItem ? 'Редактирование: ' : 'Новая позиция: '}
            {SURFACE_TYPES.find((s) => s.type === activeType).label}
          </div>

          <div className="add-form-grid">
            <Field label="Панель">
              <select
                className="field-input"
                value={fields.panelId}
                onChange={(e) => setField('panelId', e.target.value)}
              >
                {panelsByBrand.map(({ brand, items }) => (
                  items.length > 0 && (
                    <optgroup key={brand.id} label={`${brand.name} (${brand.panelWidthM}×${brand.panelHeightM} м)`}>
                      {items.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </optgroup>
                  )
                ))}
              </select>
            </Field>

            {renderTypeFields(activeType, fields, setField)}
          </div>

          {LAYOUT_EDITOR_TYPES.includes(activeType) && (
            <>
              <button
                type="button"
                className="layout-toggle-btn"
                onClick={() => setShowLayoutEditor((v) => !v)}
                disabled={!canShowLayoutEditor}
              >
                {showLayoutEditor ? 'Скрыть визуальный редактор' : 'Открыть визуальный редактор раскладки'}
              </button>
              {!canShowLayoutEditor && (
                <div className="field-label" style={{ marginBottom: 10 }}>
                  Заполните размеры выше, чтобы открыть редактор
                </div>
              )}

              {showLayoutEditor && canShowLayoutEditor && (
                <WallLayoutEditor
                  widthM={Number(fields.widthM)}
                  heightM={Number(fields.heightM)}
                  panelWidthM={panelDims.widthM}
                  panelHeightM={panelDims.heightM}
                  opening={buildOpeningForEditor(activeType, fields)}
                  onChange={handleLayoutChange}
                />
              )}
            </>
          )}

          {error && <div className="error-text">{error}</div>}

          <div className="add-form-buttons">
            <button className="btn primary" onClick={handleSubmit} disabled={submitting}>
              {submitting ? 'Считаю…' : editingItem ? 'Сохранить изменения' : 'Добавить и рассчитать'}
            </button>
            <button className="btn ghost" onClick={closeForm}>Отмена</button>
          </div>
        </div>
      )}
    </>
  );
}

function isReadyForLayout(type, f) {
  if (!f.widthM || !f.heightM || Number(f.widthM) <= 0 || Number(f.heightM) <= 0) return false;
  if ((type === 'wall_window' || type === 'wall_door')) {
    if (!f.openingWidthM || !f.openingHeightM || Number(f.openingWidthM) <= 0 || Number(f.openingHeightM) <= 0) return false;
  }
  return true;
}

function buildOpeningForEditor(type, f) {
  if (type === 'wall') return null;
  const wM = Number(f.openingWidthM), hM = Number(f.openingHeightM);
  const xM = f.openingXM !== undefined && f.openingXM !== '' ? Number(f.openingXM) : (Number(f.widthM) - wM) / 2;
  const yM = f.openingYM !== undefined && f.openingYM !== '' ? Number(f.openingYM) : 0;
  return { xM, yM, wM, hM };
}

function Field({ label, children }) {
  return (
    <div>
      <label className="field-label">{label}</label>
      {children}
    </div>
  );
}

function NumberField({ label, value, onChange, step = '0.01' }) {
  return (
    <Field label={label}>
      <input
        type="number"
        step={step}
        min="0"
        className="field-input"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

function renderTypeFields(type, fields, setField) {
  const num = (key) => (v) => setField(key, v);

  switch (type) {
    case 'wall':
      return (
        <>
          <NumberField label="Ширина, м" value={fields.widthM} onChange={num('widthM')} />
          <NumberField label="Высота, м" value={fields.heightM} onChange={num('heightM')} />
        </>
      );

    case 'wall_protrusion':
      return (
        <>
          <NumberField label="Ширина стены, м" value={fields.widthM} onChange={num('widthM')} />
          <NumberField label="Высота стены, м" value={fields.heightM} onChange={num('heightM')} />
          <Field label="Форма выступа">
            <select
              className="field-input"
              value={fields.protrusionShape || 'rect'}
              onChange={(e) => setField('protrusionShape', e.target.value)}
            >
              <option value="rect">Прямоугольный</option>
              <option value="round">Круглый</option>
            </select>
          </Field>
          {fields.protrusionShape === 'round' ? (
            <NumberField label="Диаметр, м" value={fields.diameterM} onChange={num('diameterM')} />
          ) : (
            <>
              <NumberField label="Ширина выступа, м" value={fields.protrWidthM} onChange={num('protrWidthM')} />
              <NumberField label="Глубина выступа, м" value={fields.depthM} onChange={num('depthM')} />
            </>
          )}
          <NumberField label="Высота выступа, м" value={fields.protrHeightM} onChange={num('protrHeightM')} />
        </>
      );

    case 'wall_window':
    case 'wall_door':
      return (
        <>
          <NumberField label="Ширина стены, м" value={fields.widthM} onChange={num('widthM')} />
          <NumberField label="Высота стены, м" value={fields.heightM} onChange={num('heightM')} />
          <NumberField label={`Ширина ${type === 'wall_door' ? 'двери' : 'окна'}, м`} value={fields.openingWidthM} onChange={num('openingWidthM')} />
          <NumberField label={`Высота ${type === 'wall_door' ? 'двери' : 'окна'}, м`} value={fields.openingHeightM} onChange={num('openingHeightM')} />
          <NumberField label="Отступ слева, м (по умолчанию — по центру)" value={fields.openingXM} onChange={num('openingXM')} />
          <NumberField label="Отступ снизу, м (по умолчанию — 0)" value={fields.openingYM} onChange={num('openingYM')} />
          <NumberField label="Глубина откоса, м (для формульного расчёта без редактора)" value={fields.returnDepthM} onChange={num('returnDepthM')} />
        </>
      );

    case 'column':
      return (
        <>
          <Field label="Форма колонны">
            <select
              className="field-input"
              value={fields.columnShape || 'rect'}
              onChange={(e) => setField('columnShape', e.target.value)}
            >
              <option value="rect">Прямоугольная</option>
              <option value="round">Круглая</option>
            </select>
          </Field>
          {fields.columnShape === 'round' ? (
            <NumberField label="Диаметр, м" value={fields.diameterM} onChange={num('diameterM')} />
          ) : (
            <>
              <NumberField label="Ширина, м" value={fields.colWidthM} onChange={num('colWidthM')} />
              <NumberField label="Глубина, м" value={fields.colDepthM} onChange={num('colDepthM')} />
            </>
          )}
          <NumberField label="Высота, м" value={fields.colHeightM} onChange={num('colHeightM')} />
        </>
      );

    default:
      return null;
  }
}
