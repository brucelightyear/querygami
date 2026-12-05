// Regenerates the README images from the running application.
// Usage: node scripts/readme-assets.mjs [url]   (default http://localhost:8080)
import { chromium } from '@playwright/test'
import { copyFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const url = process.argv[2] ?? 'http://localhost:8080'
const out = fileURLToPath(new URL('../../docs/assets/', import.meta.url))
mkdirSync(out, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 660 }, deviceScaleFactor: 1.5, acceptDownloads: true })
await page.addInitScript(() => localStorage.setItem('stm.theme', 'light'))
await page.goto(url)

const ready = () => page.waitForSelector('[data-status="ready"]')
const example = async (id) => {
  await page.selectOption('[data-testid="example-select"]', id)
  await ready()
  await page.waitForTimeout(400)
}

await ready()
await example('04')
await page.screenshot({ path: `${out}screenshot-reference.png` })

await page.locator('[data-attribute="total"]').click()
await page.waitForTimeout(300)
await page.screenshot({ path: `${out}screenshot-lineage.png` })
await page.keyboard.press('Escape')

// Self-contained SVG export of the reference query
await page.click('[data-testid="mode-compact"]')
await page.click('[data-testid="export-menu"]')
const download = page.waitForEvent('download')
await page.click('[data-testid="export-svg"]')
copyFileSync(await (await download).path(), `${out}matrix-reference.svg`)

await page.click('[data-testid="theme-toggle"]')
await page.click('[data-testid="toggle-editor"]')
await page.getByRole('button', { name: 'Inspection' }).click()
await page.setViewportSize({ width: 1440, height: 520 })
await page.click('[data-testid="mode-detailed"]')
await example('07')
await page.screenshot({ path: `${out}screenshot-cte-dark.png` })

await browser.close()
console.log(`README assets written to ${out}`)
