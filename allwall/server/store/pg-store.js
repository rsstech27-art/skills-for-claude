/**
 * Postgres-реализация хранилища данных — тот же интерфейс, что и memory-store.js.
 * Используется в server.js на Replit после настройки переменной DATABASE_URL.
 *
 * ВАЖНО: этот файл не запускался и не тестировался в текущей среде (нет сети/БД).
 * Перед использованием на Replit прогони server/api/handlers.test.js с этим стором
 * вместо memory-store — интерфейс идентичен, тесты должны пройти без изменений.
 */

const { Pool } = require('pg'); // npm install pg

function createPgStore(connectionString) {
  const pool = new Pool({ connectionString });

  return {
    async listBrands() {
      const { rows } = await pool.query('SELECT * FROM brands ORDER BY id');
      return rows.map(mapBrand);
    },
    async getBrand(id) {
      const { rows } = await pool.query('SELECT * FROM brands WHERE id = $1', [id]);
      return rows[0] ? mapBrand(rows[0]) : null;
    },

    async listPanels(brandId) {
      const { rows } = brandId
        ? await pool.query('SELECT * FROM panels WHERE brand_id = $1 ORDER BY id', [brandId])
        : await pool.query('SELECT * FROM panels ORDER BY id');
      return rows.map(mapPanel);
    },
    async getPanel(id) {
      const { rows } = await pool.query('SELECT * FROM panels WHERE id = $1', [id]);
      return rows[0] ? mapPanel(rows[0]) : null;
    },
    async createPanel({ brandId, article, name, thicknessMm, pricePerUnit }) {
      const { rows } = await pool.query(
        `INSERT INTO panels (brand_id, article, name, thickness_mm, price_per_unit)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [brandId, article, name, thicknessMm ?? null, pricePerUnit]
      );
      return mapPanel(rows[0]);
    },

    async listPriceRates() {
      const { rows } = await pool.query('SELECT * FROM price_rates ORDER BY id');
      return rows;
    },
    async getRatesMap() {
      const { rows } = await pool.query('SELECT code, price FROM price_rates');
      const m = {};
      for (const r of rows) m[r.code] = Number(r.price);
      return m;
    },
    async updateRate(code, price) {
      const { rows } = await pool.query(
        'UPDATE price_rates SET price = $2 WHERE code = $1 RETURNING *', [code, price]
      );
      return rows[0] || null;
    },

    async createProject({ clientName, managerName, brandId }) {
      const { rows } = await pool.query(
        `INSERT INTO projects (client_name, manager_name, brand_id, status)
         VALUES ($1, $2, $3, 'draft') RETURNING *`,
        [clientName, managerName || null, brandId]
      );
      return mapProject(rows[0]);
    },
    async getProject(id) {
      const { rows } = await pool.query('SELECT * FROM projects WHERE id = $1', [id]);
      return rows[0] ? mapProject(rows[0]) : null;
    },
    async listProjects() {
      const { rows } = await pool.query('SELECT * FROM projects ORDER BY created_at DESC');
      return rows.map(mapProject);
    },
    async updateProjectStatus(id, status) {
      const { rows } = await pool.query(
        'UPDATE projects SET status = $2 WHERE id = $1 RETURNING *', [id, status]
      );
      return rows[0] ? mapProject(rows[0]) : null;
    },

    async addProjectItem({ projectId, type, widthM, heightM, panelId, params, calcResult }) {
      const { rows } = await pool.query(
        `INSERT INTO project_items (project_id, type, width_m, height_m, panel_id, params, calc_result)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [projectId, type, widthM, heightM, panelId, JSON.stringify(params || {}), JSON.stringify(calcResult || null)]
      );
      return mapItem(rows[0]);
    },
    async listProjectItems(projectId) {
      const { rows } = await pool.query(
        'SELECT * FROM project_items WHERE project_id = $1 ORDER BY id', [projectId]
      );
      return rows.map(mapItem);
    },
    async updateProjectItem(id, { type, widthM, heightM, panelId, params, calcResult }) {
      const { rows } = await pool.query(
        `UPDATE project_items SET type = $2, width_m = $3, height_m = $4, panel_id = $5, params = $6, calc_result = $7
         WHERE id = $1 RETURNING *`,
        [id, type, widthM, heightM, panelId, JSON.stringify(params || {}), JSON.stringify(calcResult || null)]
      );
      return rows[0] ? mapItem(rows[0]) : null;
    },
    async deleteProjectItem(id) {
      const { rowCount } = await pool.query('DELETE FROM project_items WHERE id = $1', [id]);
      return rowCount > 0;
    }
  };
}

function mapBrand(r) {
  return { id: r.id, name: r.name, panelHeightM: Number(r.panel_height_m), panelWidthM: Number(r.panel_width_m) };
}
function mapPanel(r) {
  return { id: r.id, brandId: r.brand_id, article: r.article, name: r.name, thicknessMm: Number(r.thickness_mm), pricePerUnit: Number(r.price_per_unit) };
}
function mapProject(r) {
  return { id: r.id, clientName: r.client_name, managerName: r.manager_name, brandId: r.brand_id, status: r.status, createdAt: r.created_at };
}
function mapItem(r) {
  return { id: r.id, projectId: r.project_id, type: r.type, widthM: r.width_m ? Number(r.width_m) : null, heightM: r.height_m ? Number(r.height_m) : null, panelId: r.panel_id, params: r.params, calcResult: r.calc_result, createdAt: r.created_at };
}

module.exports = { createPgStore };
