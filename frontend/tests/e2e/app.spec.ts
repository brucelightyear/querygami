import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const cell = (page: Page, nodeId: string) => page.locator(`[data-node-id="${nodeId}"]`)

/** Attend la fin de l'analyse en cours (succès ou échec). */
async function settled(page: Page) {
  await expect(page.locator('[data-status="ready"], [data-status="error"]')).toHaveCount(1)
}

async function loadExample(page: Page, id: string) {
  await page.selectOption('[data-testid="example-select"]', id)
  await settled(page)
}

async function typeSql(page: Page, sql: string) {
  await page.locator('[data-testid="sql-editor"] .view-lines').click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Delete')
  // Monaco 0.58 utilise l'API EditContext : on saisit au clavier, comme un utilisateur.
  await page.keyboard.type(sql, { delay: 5 })
  await settled(page)
}

test.beforeEach(async ({ page }) => {
  // Les scénarios historiques sont écrits en français ; la langue anglaise a ses propres tests plus bas.
  // Au premier chargement seulement : un rechargement conserve les préférences de l'utilisateur.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('stm.e2e')) return
    sessionStorage.setItem('stm.e2e', '1')
    localStorage.clear()
    localStorage.setItem('stm.locale', 'fr')
  })
  await page.goto('/')
  await expect(page.locator('[data-testid="example-select"] option')).toHaveCount(16)
  await expect(page.locator('[data-testid="matrix-grid"]')).toBeVisible()
})

test('saisie d\'une requête et génération automatique du diagramme', async ({ page }) => {
  await typeSql(page, 'SELECT a.x, b.y FROM a JOIN b ON a.id = b.id WHERE b.y > 1')
  const join = cell(page, 'join_1')
  await expect(join).toContainText('INNER JOIN')
  await expect(join).toContainText('a.id = b.id')
  // Cellule réellement fusionnée sur les deux sources (ligne, hauteur, colonne, largeur)
  await expect(join).toHaveAttribute('data-geometry', '0,2,1,1')
  await expect(cell(page, 'filter_1')).toContainText('b.y > 1')
  await expect(page.locator('[data-category="transit"]')).toHaveCount(0)
})

test('scénario de référence : jointures successives fusionnées', async ({ page }) => {
  await loadExample(page, '04')
  for (const [id, span] of [['join_1', 2], ['join_2', 3], ['join_3', 4]] as const) {
    await expect(cell(page, id)).toHaveAttribute('data-geometry', new RegExp(`^0,${span},`))
  }
  await expect(page.locator('.stm-header')).toHaveText([
    'Sources', 'Jointure 1', 'Jointure 2', 'Jointure 3', 'Filtrage', 'Agrégation', 'Projection', 'Tri', 'Résultat',
  ])
})

test('sélection d\'une cellule : inspection et dépendances', async ({ page }) => {
  await loadExample(page, '04')
  await cell(page, 'join_2').click()
  await expect(cell(page, 'join_2')).toHaveAttribute('data-hl', 'selected')
  await expect(cell(page, 'join_1')).toHaveAttribute('data-hl', 'upstream')
  await expect(cell(page, 'filter_1')).toHaveAttribute('data-hl', 'downstream')
  const inspector = page.locator('[data-testid="inspector-cell"]')
  await expect(inspector).toContainText('Condition de jointure')
  await expect(inspector).toContainText('l.commande_id = o.id')
  await expect(inspector).toContainText('JOIN lignes l')
  // Le fragment SQL est mis en évidence dans l'éditeur
  await expect(page.locator('.stm-sql-highlight-inline').first()).toBeVisible()
  await page.keyboard.press('Escape')
})

test('sélection d\'une expression SQL : cellules associées', async ({ page }) => {
  await loadExample(page, '04')
  await page.locator('[data-testid="sql-editor"] .view-line', { hasText: 'WHERE' }).click()
  await expect(cell(page, 'filter_1')).toHaveAttribute('data-hl', 'editor')
})

test('provenance d\'un attribut du résultat', async ({ page }) => {
  await loadExample(page, '04')
  await page.locator('[data-attribute="total"]').click()
  const lineage = page.locator('[data-testid="inspector-lineage"]')
  await expect(lineage).toContainText('lignes.quantite')
  await expect(lineage).toContainText('lignes.prix')
  await expect(cell(page, 'aggregate_1')).toHaveAttribute('data-hl', 'value')
  await expect(cell(page, 'join_1')).toHaveAttribute('data-hl', 'filter')
})

test('changement de dialecte', async ({ page }) => {
  await page.selectOption('[data-testid="dialect-select"]', 'tsql')
  await settled(page)
  await typeSql(page, 'SELECT TOP 5 t.a FROM t ORDER BY t.a')
  await expect(cell(page, 'limit_1')).toContainText('TOP 5')
  await page.click('[data-testid="export-menu"]')
  const download = page.waitForEvent('download')
  await page.click('[data-testid="export-model"]')
  const model = JSON.parse(readFileSync(await (await download).path(), 'utf-8'))
  expect(model.dialect).toBe('tsql')
})

test("changement de thème, mémorisé et appliqué à l'éditeur", async ({ page }) => {
  const isDark = () => page.evaluate(() => document.documentElement.classList.contains('dark'))
  const before = await isDark()
  await page.click('[data-testid="theme-toggle"]')
  expect(await isDark()).toBe(!before)
  expect(await page.evaluate(() => localStorage.getItem('stm.theme'))).toBe(before ? 'light' : 'dark')
  // L'éditeur Monaco suit le thème
  await expect(page.locator('.monaco-editor').first()).toHaveClass(before ? /vs(?!-dark)/ : /vs-dark/)
})

test('modes compact, détaillé et métier', async ({ page }) => {
  await loadExample(page, '04')
  await page.click('[data-testid="mode-detailed"]')
  await expect(cell(page, 'aggregate_1')).toContainText('SUM(l.quantite * l.prix) → total')
  await page.click('[data-testid="mode-business"]')
  await expect(cell(page, 'filter_1')).toContainText('Garder les lignes où o.statut')
  await page.click('[data-testid="mode-compact"]')
  await expect(cell(page, 'aggregate_1')).toContainText('total')
})

test('traitement des erreurs', async ({ page }) => {
  await loadExample(page, '14')
  await expect(page.locator('[data-testid="matrix-empty"]')).toContainText('ne peut pas être représentée')
  await expect(page.locator('[data-testid="diagnostics"]').first()).toContainText('Erreur de syntaxe')
  await expect(page.locator('.squiggly-error')).not.toHaveCount(0)

  await loadExample(page, '15')
  await expect(page.locator('[data-category="unsupported"]')).toContainText('CTE récursive')
  await expect(page.locator('[data-category="result"]')).toBeVisible()
})

test('exportation SVG, PNG, JSON et SQL', async ({ page }) => {
  await loadExample(page, '13')
  const save = async (kind: string) => {
    await page.click('[data-testid="export-menu"]')
    const download = page.waitForEvent('download')
    await page.click(`[data-testid="export-${kind}"]`)
    const d = await download
    return { name: d.suggestedFilename(), path: await d.path() }
  }
  const svg = await save('svg')
  expect(svg.name).toMatch(/\.svg$/)
  const svgText = readFileSync(svg.path, 'utf-8')
  expect(svgText.startsWith('<svg')).toBe(true)
  expect(svgText).toContain('INNER JOIN')
  expect(svgText).not.toContain('foreignObject')
  expect(svgText).toContain('stroke-dasharray="5 3"') // connecteur de la CTE réutilisée

  const png = await save('png')
  expect(readFileSync(png.path).subarray(1, 4).toString()).toBe('PNG')

  const layout = JSON.parse(readFileSync((await save('layout')).path, 'utf-8'))
  expect(layout.connectors).toHaveLength(1)
  expect(layout.cells.every((c: { details?: string[] }) => Array.isArray(c.details))).toBe(true)

  const sql = readFileSync((await save('sql')).path, 'utf-8')
  expect(sql).toContain('WITH commandes_payees AS (')
})

test('masquer l\'éditeur agrandit la matrice', async ({ page }) => {
  await loadExample(page, '04')
  const before = (await page.locator('[data-testid="matrix-viewport"]').boundingBox())!.width
  await page.click('[data-testid="toggle-editor"]')
  const after = (await page.locator('[data-testid="matrix-viewport"]').boundingBox())!.width
  expect(after).toBeGreaterThan(before + 300)
  expect(after / 1600).toBeGreaterThan(0.6)
})

test.describe('interface anglaise', () => {
  test("changer de langue traduit toute l'interface et la mémorise", async ({ page }) => {
    await loadExample(page, '04')
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
    await page.selectOption('[data-testid="locale-select"]', 'en')
    await settled(page)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('.stm-header')).toHaveText([
      'Sources', 'Join 1', 'Join 2', 'Join 3', 'Filter', 'Aggregation', 'Projection', 'Sort', 'Result',
    ])
    await expect(page.locator('[data-testid="visualize"]')).toHaveText('Visualize')
    await expect(page.locator('[data-testid="example-select"] option[value="04"]')).toHaveText('04. Successive joins (4 tables)')
    await expect(page.locator('[data-category="result"]')).toContainText('RESULT')
    await expect(page.locator('[data-testid="inspector-summary"]')).toContainText('4 sources, 3 joins, 1 filter')

    // Libellés produits par le backend : mode métier
    await page.click('[data-testid="mode-business"]')
    await expect(cell(page, 'filter_1')).toContainText('Keep rows where o.statut')
    await page.click('[data-testid="mode-compact"]')

    // Inspection d'une cellule
    await cell(page, 'join_2').click()
    await expect(page.locator('[data-testid="inspector-cell"]')).toContainText('Join condition')
    await page.keyboard.press('Escape')

    // Diagnostics
    await loadExample(page, '14')
    await expect(page.locator('[data-testid="matrix-empty"]')).toContainText('cannot be represented')
    await expect(page.locator('[data-testid="diagnostics"]').first()).toContainText('Syntax error')

    // Préférence mémorisée
    expect(await page.evaluate(() => localStorage.getItem('stm.locale'))).toBe('en')
    await page.reload()
    await expect(page.locator('[data-testid="locale-select"]')).toHaveValue('en')
    await expect(page.locator('[data-testid="visualize"]')).toHaveText('Visualize')
  })

  test.describe('sans préférence enregistrée', () => {
    test.use({ locale: 'en-US' })
    test("un navigateur anglophone obtient l'anglais", async ({ page }) => {
      await page.addInitScript(() => localStorage.removeItem('stm.locale'))
      await page.goto('/')
      await settled(page)
      await expect(page.locator('[data-testid="locale-select"]')).toHaveValue('en')
      await expect(page.locator('.stm-header').first()).toHaveText('Sources')
      await expect(page.locator('.stm-header').nth(1)).toHaveText('Join 1')
    })
  })

  test.describe('sans préférence enregistrée, navigateur francophone', () => {
    test.use({ locale: 'fr-CA' })
    test('un navigateur francophone obtient le français', async ({ page }) => {
      await page.addInitScript(() => localStorage.removeItem('stm.locale'))
      await page.goto('/')
      await settled(page)
      await expect(page.locator('[data-testid="locale-select"]')).toHaveValue('fr')
      await expect(page.locator('.stm-header').nth(1)).toHaveText('Jointure 1')
    })
  })
})
