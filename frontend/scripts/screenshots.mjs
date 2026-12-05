// Captures d'écran de validation visuelle : node scripts/screenshots.mjs [url] [outDir] [ids...]
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const url = process.argv[2] ?? 'http://localhost:5173'
const out = process.argv[3] ?? 'screenshots'
const only = process.argv.slice(4)
const themes = (process.env.THEMES ?? 'light').split(',')
const mode = process.env.MODE ?? 'compact'
mkdirSync(out, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
await page.goto(url)
await page.waitForSelector('[data-testid="example-select"] option:nth-child(3)', { state: 'attached' })
const ids = only.length ? only : await page.$$eval('[data-testid="example-select"] option', (o) => o.map((x) => x.value).filter(Boolean))
await page.click(`[data-testid="mode-${mode}"]`)
for (const theme of themes) {
  const current = await page.evaluate(() => document.documentElement.classList.contains('dark') ? 'dark' : 'light')
  if (current !== theme) await page.click('[data-testid="theme-toggle"]')
  for (const id of ids) {
    await page.selectOption('[data-testid="example-select"]', id)
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${out}/ex${id}-${theme}-${mode}.png` })
  }
}
console.log(errors.length ? 'Erreurs:\n' + errors.join('\n') : 'Aucune erreur de page')
await browser.close()
