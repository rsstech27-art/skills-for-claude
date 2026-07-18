/**
 * Генерирует PDF коммерческого предложения из HTML-шаблона через headless Chromium.
 * Требует playwright (npm install playwright && npx playwright install chromium).
 *
 * Отдельный процесс браузера — не самый лёгкий вариант, но даёт: корректную
 * кириллицу без танцев с шрифтами, нормальную вёрстку через CSS, лёгкую
 * поддержку в будущем (логотип, таблицы, что угодно — просто HTML).
 */

const { chromium } = require('playwright');
const { buildKPHtml } = require('./kp-template');

async function generateKP(data, variant = 'manager') {
  const html = buildKPHtml(data, variant);

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle' });
    const pdfBytes = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '0', bottom: '0', left: '0', right: '0' }
    });
    return pdfBytes;
  } finally {
    await browser.close();
  }
}

module.exports = { generateKP };
