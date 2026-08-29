// Keyless real-Web regression for an exact-message tracked fork and its
// durable parent marker. The transcript fixture issues no model calls.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import {
  acknowledgeReloadConnectionLoss, launchWebScaffold, seedSession,
  watchConsole, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { newEnglishPage, saveFailureShot } from './support.ts'

const SEED = fileURLToPath(new URL('../../../snapshots/web/seeded-history/session.jsonl', import.meta.url))
const MODE = webSnapshotMode()
const SEED_ID = 'fork-provenance-web-e2e'

describe('web e2e: exact-message fork provenance', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>

  beforeAll(async () => {
    scaffold = await launchWebScaffold({})
    await seedSession(scaffold, await readFile(SEED, 'utf8'), SEED_ID)
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    try {
      await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    } catch (error) {
      throw new Error(`${String(error)}\npage errors: ${tripwire.pageErrors.join('\n')}\nwarnings: ${tripwire.warnings.join('\n')}\nbody: ${(await page.locator('body').innerText()).slice(0, 2_000)}`)
    }
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  async function openSeededParent(): Promise<void> {
    const group = page.locator('[role="treeitem"]').first()
    await group.waitFor({ timeout: 15_000 })
    if (await group.getAttribute('aria-expanded') !== 'true') await group.click()
    const rows = page.locator('[role="treeitem"]')
    const count = await rows.count()
    for (let index = 1; index < count; index += 1) {
      await rows.nth(index).click()
      const action = page.getByRole('button', { name: 'Fork here (tracked)' }).last()
      if (await action.count() === 0) continue
      await action.hover()
      if (await page.getByText('Forked here · 1', { exact: true }).count() === 1) return
    }
    throw new Error('tracked fork parent row was not found')
  }

  it.skipIf(MODE === 'record')('creates a child and restores the exact parent marker after reload', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-fork-provenance'))
    expect(await page.getByRole('button', { name: 'Fork here (tracked)' }).count()).toBe(0)
    const group = page.locator('[role="treeitem"]').first()
    await group.waitFor({ timeout: 15_000 })
    if (await group.getAttribute('aria-expanded') !== 'true') await group.click()
    await page.locator('[role="treeitem"]').nth(1).click()
    await page.getByText('DONE', { exact: true }).waitFor({ timeout: 30_000 })

    const action = page.getByRole('button', { name: 'Fork here (tracked)' }).last()
    await action.hover()
    await action.click()
    await expect.poll(() => page.locator('[role="treeitem"]').count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(3)
    const childLabel = await page.locator('[role="treeitem"][aria-selected="true"]').innerText()
    await openSeededParent()
    await page.getByRole('button', { name: 'Forked here · 1' }).click()
    await expect.poll(
      () => page.locator('[role="treeitem"][aria-selected="true"]').innerText(),
      { timeout: 15_000 },
    ).toBe(childLabel)
    await openSeededParent()

    const warningStart = tripwire.warnings.length
    await page.reload({ waitUntil: 'load' })
    acknowledgeReloadConnectionLoss(tripwire, warningStart)
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    await openSeededParent()
    await page.getByText('Forked here · 1', { exact: true }).waitFor({ timeout: 15_000 })
  }, 90_000)

  it.skipIf(MODE === 'record')('kept the console clean', () => {
    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
  })
})
