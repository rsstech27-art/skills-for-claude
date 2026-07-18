/**
 * Express-сервер. Запускается на Replit после `npm install`.
 * Требует переменную окружения DATABASE_URL (Replit сам выдаёт её
 * при подключении Postgres через раздел "Database").
 *
 * НЕ запускался в текущей среде разработки (нет сети/express здесь) —
 * логика внутри handlers.js уже проверена тестами отдельно.
 */

const express = require('express'); // npm install express
const cors = require('cors');       // npm install cors
const { createPgStore } = require('./store/pg-store');
const { createHandlers, ApiError } = require('./api/handlers');
const { generateKP } = require('../kp/kp-generator');

const app = express();
app.use(cors());
app.use(express.json());

const store = createPgStore(process.env.DATABASE_URL);
const h = createHandlers(store);

// Оборачивает async-обработчик, ловит ApiError и превращает в HTTP-ответ
function wrap(fn) {
  return async (req, res) => {
    try {
      const result = await fn(req);
      res.json(result);
    } catch (e) {
      if (e instanceof ApiError) {
        res.status(e.status).json({ error: e.message });
      } else {
        console.error(e);
        res.status(500).json({ error: 'Внутренняя ошибка сервера' });
      }
    }
  };
}

app.get('/api/brands', wrap(() => h.listBrands()));
app.get('/api/panels', wrap((req) => h.listPanels({ brandId: req.query.brandId })));
app.post('/api/panels', wrap((req) => h.createPanel(req.body)));

app.get('/api/rates', wrap(() => h.listPriceRates()));
app.patch('/api/rates/:code', wrap((req) => h.updateRate(req.params.code, req.body)));

app.get('/api/projects', wrap(() => h.listProjects()));
app.post('/api/projects', wrap((req) => h.createProject(req.body)));
app.get('/api/projects/:id', wrap((req) => h.getProjectWithItemsAndTotal(req.params.id)));
app.patch('/api/projects/:id', wrap((req) => h.updateProjectStatus(req.params.id, req.body)));

app.post('/api/projects/:id/items', wrap((req) => h.addProjectItem(req.params.id, req.body)));
app.put('/api/items/:id', wrap((req) => h.updateProjectItem(req.params.id, req.body)));
app.delete('/api/items/:id', wrap((req) => h.deleteProjectItem(req.params.id)));

// КП в PDF: ?variant=client (по умолчанию) или ?variant=manager
app.get('/api/projects/:id/kp', async (req, res) => {
  try {
    const data = await h.getProjectWithItemsAndTotal(req.params.id);
    const variant = req.query.variant === 'manager' ? 'manager' : 'client';
    const pdfBytes = await generateKP(data, variant);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="KP-${req.params.id}-${variant}.pdf"`);
    res.send(Buffer.from(pdfBytes));
  } catch (e) {
    if (e instanceof ApiError) {
      res.status(e.status).json({ error: e.message });
    } else {
      console.error(e);
      res.status(500).json({ error: 'Не удалось сформировать КП' });
    }
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`All Wall API запущен на порту ${PORT}`));

module.exports = app;
