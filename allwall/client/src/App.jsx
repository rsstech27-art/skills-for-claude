import React from 'react';
import { useEffect, useState, useCallback } from 'react';
import { api } from './api';
import { Sidebar } from './components/Sidebar';
import { AddSurfaceForm } from './components/AddSurfaceForm';
import { SurfaceCard } from './components/SurfaceCard';
import { EstimateSummary } from './components/EstimateSummary';
import { SettingsPanel } from './components/SettingsPanel';

export default function App() {
  const [brands, setBrands] = useState([]);
  const [panels, setPanels] = useState([]);
  const [allPanels, setAllPanels] = useState([]); // для настроек — каталог всех брендов сразу
  const [rates, setRates] = useState([]);
  const [projects, setProjects] = useState([]);
  const [activeProjectId, setActiveProjectId] = useState(null);
  const [projectData, setProjectData] = useState(null); // { project, items, totals }
  const [editingItem, setEditingItem] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  // Первичная загрузка справочников и списка проектов
  useEffect(() => {
    (async () => {
      try {
        const [brandsRes, projectsRes] = await Promise.all([api.listBrands(), api.listProjects()]);
        setBrands(brandsRes);
        setProjects(projectsRes);
        if (projectsRes.length > 0) setActiveProjectId(projectsRes[0].id);
      } catch (e) {
        setLoadError(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const refreshProjectList = useCallback(async () => {
    setProjects(await api.listProjects());
  }, []);

  const loadProject = useCallback(async (id) => {
    if (!id) { setProjectData(null); return; }
    const data = await api.getProject(id);
    setProjectData(data);
    // Панели всех брендов сразу — проект может содержать позиции из разных
    // коллекций, привязки "один проект = один бренд" больше нет
    setPanels(await api.listPanels());
  }, []);

  useEffect(() => {
    if (activeProjectId) loadProject(activeProjectId);
  }, [activeProjectId, loadProject]);

  async function loadSettingsData() {
    const [ratesRes, ...panelsPerBrand] = await Promise.all([
      api.listRates(),
      ...brands.map((b) => api.listPanels(b.id))
    ]);
    setRates(ratesRes);
    setAllPanels(panelsPerBrand.flat());
  }

  function openSettings() {
    setShowSettings(true);
    loadSettingsData();
  }

  async function handleCreateProject(data) {
    const project = await api.createProject(data);
    await refreshProjectList();
    setActiveProjectId(project.id);
  }

  async function handleToggleStatus() {
    if (!projectData) return;
    const next = projectData.project.status === 'sent' ? 'draft' : 'sent';
    await api.updateProjectStatus(projectData.project.id, next);
    await Promise.all([loadProject(activeProjectId), refreshProjectList()]);
  }

  async function handleAddItem(body) {
    await api.addProjectItem(activeProjectId, body);
    await Promise.all([loadProject(activeProjectId), refreshProjectList()]);
  }

  async function handleUpdateItem(itemId, body) {
    await api.updateProjectItem(itemId, body);
    setEditingItem(null);
    await Promise.all([loadProject(activeProjectId), refreshProjectList()]);
  }

  async function handleDeleteItem(itemId) {
    if (editingItem?.id === itemId) setEditingItem(null);
    await api.deleteProjectItem(itemId);
    await Promise.all([loadProject(activeProjectId), refreshProjectList()]);
  }

  if (loading) return <div className="main-empty">Загрузка…</div>;
  if (loadError) return <div className="main-empty">Не удалось загрузить данные: {loadError}</div>;

  return (
    <div className="app">
      <Sidebar
        projects={projects}
        brands={brands}
        activeProjectId={activeProjectId}
        onSelect={(id) => { setActiveProjectId(id); setShowSettings(false); setEditingItem(null); }}
        onCreate={handleCreateProject}
        onOpenSettings={openSettings}
      />

      {showSettings ? (
        <SettingsPanel
          rates={rates}
          panels={allPanels}
          brands={brands}
          onRatesChange={loadSettingsData}
          onPanelsChange={loadSettingsData}
          onClose={() => setShowSettings(false)}
        />
      ) : (
        <div className="main">
          {!projectData ? (
            <div className="main-empty">Создайте первый проект слева</div>
          ) : (
            <>
              <div className="main-header">
                <div>
                  <div className="client-name">{projectData.project.clientName}</div>
                  <div className="client-meta">
                    {projectData.project.managerName && `Менеджер: ${projectData.project.managerName} · `}
                    {new Date(projectData.project.createdAt).toLocaleDateString('ru-RU')}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <button
                    className={`status-toggle-btn ${projectData.project.status}`}
                    onClick={handleToggleStatus}
                  >
                    {projectData.project.status === 'sent' ? '✓ Отправлено' : 'Отметить отправленным'}
                  </button>
                </div>
              </div>

              {panels.length > 0 && (
                <AddSurfaceForm
                  panels={panels}
                  brands={brands}
                  editingItem={editingItem}
                  onAdd={handleAddItem}
                  onUpdate={handleUpdateItem}
                  onCancelEdit={() => setEditingItem(null)}
                />
              )}

              {projectData.items.length === 0 ? (
                <div className="main-empty">Пока нет ни одной поверхности — добавьте первую выше</div>
              ) : (
                projectData.items.map((item) => (
                  <SurfaceCard
                    key={item.id}
                    item={item}
                    panels={panels}
                    brands={brands}
                    onDelete={handleDeleteItem}
                    onEdit={setEditingItem}
                  />
                ))
              )}
            </>
          )}
        </div>
      )}

      {projectData && !showSettings && (
        <EstimateSummary
          project={projectData.project}
          totals={projectData.totals}
          hasItems={projectData.items.length > 0}
        />
      )}
    </div>
  );
}
