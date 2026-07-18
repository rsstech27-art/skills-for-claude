-- All Wall — расчётный конфигуратор
-- Схема базы данных PostgreSQL

CREATE TABLE brands (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,                -- "All Wall" / "Legend"
  panel_height_m NUMERIC(6,3) NOT NULL,
  panel_width_m NUMERIC(6,3) NOT NULL
);

CREATE TABLE panels (
  id SERIAL PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id),
  article TEXT NOT NULL,
  name TEXT NOT NULL,
  thickness_mm NUMERIC(6,2),
  price_per_unit NUMERIC(10,2) NOT NULL
);

-- Тарифы услуг — редактируемые, чтобы менеджер/админ мог менять цены без правки кода
CREATE TABLE price_rates (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,         -- 'bend', 'profile', 'install_wall', 'install_radius'
  label TEXT NOT NULL,
  unit TEXT NOT NULL,                -- 'пог.м' / 'шт' / 'м²'
  price NUMERIC(10,2) NOT NULL
);

INSERT INTO price_rates (code, label, unit, price) VALUES
  ('bend', 'Загиб', 'пог.м', 2500),
  ('profile', 'Установка профиля', 'шт', 300),
  ('install_wall', 'Монтаж (плоскость)', 'м²', 2500),
  ('install_radius', 'Монтаж радиуса', 'пог.м', 4500);

CREATE TABLE projects (
  id SERIAL PRIMARY KEY,
  client_name TEXT NOT NULL,
  manager_name TEXT,
  brand_id INTEGER REFERENCES brands(id), -- необязателен: проект может содержать позиции из разных коллекций,
                                           -- фактический бренд каждой позиции определяется через panel_id → panels.brand_id
  status TEXT NOT NULL DEFAULT 'draft',   -- draft / sent
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE project_items (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL,                -- wall / wall_protrusion / wall_window / wall_door / column
  width_m NUMERIC(6,3),
  height_m NUMERIC(6,3),
  panel_id INTEGER REFERENCES panels(id),
  params JSONB DEFAULT '{}',         -- доп. параметры конкретного типа (см. calc-engine.js)
  calc_result JSONB,                 -- закэшированный результат расчёта
  created_at TIMESTAMP NOT NULL DEFAULT now()
);
