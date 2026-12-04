/**
 * Responsibilities: Verify document previews, file-tree return, and global sidebar navigation in a real browser.
 * Contracts: The compiled CLI and production Web profile read a temporary workspace through authenticated resource RPCs.
 * Constraints: Uses a local mock model, no external service or Office backend; cleanup owns only its fixtures and children.
 */
import { spawn } from 'node:child_process'
import { access, mkdir, mkdtemp, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Locator, type Page } from 'playwright'
import { expect, test } from 'vitest'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const CLI = join(ROOT, 'apps/cli/lib/main.js')
const MOCK_ENTRY = join(ROOT, 'packages/test-support/llm-mock-server/lib/index.js')
const API_KEY = 'test-key'
const SUCCESS_TEXT = 'Preview workspace is ready.'
const SOURCE_CODE = 'export const previewNumber: number = 157;\nexport function previewLabel(): string { return "local preview"; }\n'
const SOURCE_HTML = '<!doctype html>\n<html><body><h1>Source only</h1><script>globalThis.__documentPreviewScriptRuns += 1; document.body.setAttribute("data-preview-script-executed", "yes");</script></body></html>\n'
const SOURCE_MARKDOWN = '# Preview notes\n\n**Local fixture** remains read-only.\n\n![Workspace pixel](localimage/picture.png)\n'
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOQi1r1HwAD3gIiVZwWQAAAAABJRU5ErkJggg==', 'base64')

interface BuiltMockServer {
  readonly baseURL: string
  readonly requests: readonly { readonly behavior: string; readonly outcome?: string }[]
  close(): Promise<void>
}

interface BuiltMockModule {
  startMockLlmServer(options: {
    readonly apiKey: string
    readonly sequence: readonly ['success']
    readonly successText: string
  }): Promise<BuiltMockServer>
}

// Native require bypasses Vitest's source transform; Node 24 supports this synchronous compiled ESM entry.
const requireArtifact = createRequire(import.meta.url)

function redact(value: string): string {
  return value.replace(/(?:https?|wss?):\/\/[^\s"'<>]+/gu, '[runtime-url]').replaceAll(API_KEY, '[test-key]')
}

function plainText(revision: string): string {
  return Array.from({ length: 360 }, (_, index) => `${revision} line ${String(index + 1).padStart(3, '0')} | Workspace-owned text for a scrollable preview.`).join('\n') + '\n'
}

async function seedWorkspace(workspace: string): Promise<void> {
  await mkdir(join(workspace, 'dir/nested'), { recursive: true })
  await mkdir(join(workspace, 'localimage'))
  await Promise.all([
    writeFile(join(workspace, 'plain-long.txt'), plainText('initial')),
    writeFile(join(workspace, 'notes.md'), SOURCE_MARKDOWN),
    writeFile(join(workspace, 'highlight-code.ts'), SOURCE_CODE),
    writeFile(join(workspace, 'page.html'), SOURCE_HTML),
    writeFile(join(workspace, 'localimage/picture.png'), PIXEL),
    writeFile(join(workspace, 'missing-after-open.txt'), 'File exists before removal.\n'),
    writeFile(join(workspace, 'unsupported.bin'), Buffer.from([0, 255, 0, 128])),
    writeFile(join(workspace, 'dir/nested/nested.txt'), 'Nested workspace fixture.\n'),
    ...Array.from({ length: 36 }, (_, index) => {
      const name = `workspace-${String(index + 1).padStart(2, '0')}.txt`
      return writeFile(join(workspace, name), `Workspace fixture ${name}.\n`)
    }),
  ])
}

function launchHost(home: string, overlay: string, model: BuiltMockServer) {
  const env: NodeJS.ProcessEnv = { ...process.env, GAME_AGENT_HOME: home, GAME_AGENT_TELEMETRY_DISABLED: '1',
    MODEL_NAME: 'document-preview-test', MODEL_BASE_URL: model.baseURL, MODEL_API_KEY: API_KEY }
  delete env.NODE_OPTIONS
  delete env.NODE_PATH
  const child = spawn(process.execPath, [CLI, '--profile', 'web', '--patch', overlay,
    '--no-open', '--port', '0', '--host', '127.0.0.1'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  let stdout = ''
  const closed = new Promise<void>(resolve => { child.once('close', () => { resolve() }) })
  const ready = new Promise<string>((resolve, reject) => {
    let settled = false
    const finish = (url?: string, failure?: string): void => {
      if (settled) return
      settled = true
      clearTimeout(deadline)
      if (url !== undefined) resolve(url)
      else reject(new Error(redact(`${failure}\n${output}`)))
    }
    const deadline = setTimeout(() => { finish(undefined, 'Compiled web profile did not publish an access URL within 90 seconds.') }, 90_000)
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      output = (output + chunk).slice(-32_768)
      stdout = (stdout + chunk).slice(-32_768)
      const url = /http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s\u001b"'<>]+/u.exec(stdout)?.[0]
      if (url !== undefined) finish(url)
    })
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { output = (output + chunk).slice(-32_768) })
    child.on('error', error => { finish(undefined, `Compiled web profile failed to start: ${error.message}`) })
    child.once('exit', (code, signal) => { finish(undefined, `Compiled web profile exited before readiness: ${code ?? signal}`) })
  })
  return { child, closed, ready, diagnostics: () => redact(output) }
}

type Host = ReturnType<typeof launchHost>

async function stopHost(host: Host): Promise<void> {
  if (host.child.exitCode === null && host.child.signalCode === null) host.child.kill('SIGTERM')
  let deadline: ReturnType<typeof setTimeout> | undefined
  const escalation = setTimeout(() => {
    if (host.child.exitCode === null && host.child.signalCode === null) host.child.kill('SIGKILL')
  }, 5_000)
  try {
    await Promise.race([
      host.closed,
      new Promise<never>((_resolve, reject) => {
        deadline = setTimeout(() => { reject(new Error('The test-owned CLI process did not close within 10 seconds.')) }, 10_000)
      }),
    ])
  } finally {
    clearTimeout(escalation)
    clearTimeout(deadline)
  }
}

interface BrowserWorkspace {
  readonly page: Page
  readonly workspace: string
  readonly model: BuiltMockServer
}

async function withBrowserWorkspace(viewport: { width: number; height: number }, run: (rig: BrowserWorkspace) => Promise<void>): Promise<void> {
  for (const artifact of [CLI, MOCK_ENTRY, join(ROOT, 'apps/web/dist/index.html'),
    join(ROOT, 'packages/client/ui-sidebar-documentpreview/lib/client.js')]) {
    await access(artifact).catch(() => { throw new Error(`Run pnpm build before this compiled browser suite; missing ${artifact.slice(ROOT.length)}.`) })
  }
  expect((await stat(tmpdir())).isDirectory()).toBe(true)
  const home = await mkdtemp(join(tmpdir(), `game-agent-document-preview-${viewport.width}-`))
  const workspace = join(home, 'Documents/game-agent/default-workspace')
  let model: BuiltMockServer | undefined
  let host: Host | undefined
  let browser: Browser | undefined
  const pageErrors: string[] = []
  const externalRequests: string[] = []
  const failures: string[] = []
  try {
    await seedWorkspace(workspace)
    const overlay = join(home, 'preview.game-agent.patch.yml')
    await writeFile(overlay, `- id: workspace-controller\n  config:\n    documentsDirectory: ${JSON.stringify(join(home, 'Documents'))}\n`)
    const mock = requireArtifact(MOCK_ENTRY) as BuiltMockModule
    model = await mock.startMockLlmServer({ apiKey: API_KEY, sequence: ['success'], successText: SUCCESS_TEXT })
    host = launchHost(home, overlay, model)
    const accessUrl = await host.ready
    const channel = process.env.PLAYWRIGHT_CHROMIUM_CHANNEL
    browser = await chromium.launch({ headless: true, ...(channel ? { channel } : {}) })
    const context = await browser.newContext({ viewport, locale: 'en-US', isMobile: viewport.width === 375, hasTouch: viewport.width === 375 })
    const origin = new URL(accessUrl).origin
    await context.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (!['http:', 'https:'].includes(url.protocol) || url.origin === origin) await route.continue()
      else {
        externalRequests.push(redact(url.href))
        await route.abort('blockedbyclient')
      }
    })
    await context.addInitScript(() => { Reflect.set(globalThis, '__documentPreviewScriptRuns', 0) })
    const page = await context.newPage()
    page.setDefaultTimeout(15_000)
    page.setDefaultNavigationTimeout(60_000)
    page.on('pageerror', error => { pageErrors.push(redact(error.stack ?? error.message)) })
    const response = await page.goto(accessUrl, { waitUntil: 'domcontentloaded' })
    expect(response?.ok()).toBe(true)
    const acknowledge = page.getByRole('dialog').getByRole('button', { name: /^(Continue|继续)$/u })
    await acknowledge.waitFor({ state: 'visible', timeout: 60_000 })
    await acknowledge.click()
    await acknowledge.waitFor({ state: 'hidden' })
    await composer(page).waitFor({ state: 'visible', timeout: 60_000 })
    await run({ page, workspace, model })
    await expect.poll(() => model?.requests.map(record => [record.behavior, record.outcome]), { timeout: 30_000 })
      .toEqual([['success', 'completed']])
    expect(pageErrors).toEqual([])
    expect(externalRequests).toEqual([])
    expect(host.child.exitCode).toBeNull()
    expect(host.child.signalCode).toBeNull()
  } catch (error) {
    failures.push(redact(error instanceof Error ? error.stack ?? error.message : String(error)))
    failures.push(...pageErrors)
    if (host !== undefined) failures.push(host.diagnostics())
  } finally {
    const cleanup = await Promise.allSettled([browser?.close(), host === undefined ? undefined : stopHost(host), model?.close()])
    for (const result of cleanup) if (result.status === 'rejected') failures.push(redact(String(result.reason)))
    await rm(home, { recursive: true, force: true }).catch(error => { failures.push(redact(String(error))) })
  }
  if (failures.length > 0) throw new Error(failures.filter(Boolean).join('\n'))
}

function composer(page: Page): Locator {
  return page.locator('[contenteditable="true"]:visible').first()
}

function rightPanel(page: Page): Locator {
  return page.locator('[data-rightbar-col] [data-sidebar-right-panel][data-sidebar-right-open]:visible')
}

function activePane(page: Page): Locator {
  return rightPanel(page).locator('[data-dockkit-pane][data-dockkit-pane-active="true"]:visible')
}

function fileList(page: Page): Locator {
  return activePane(page).locator('[data-files-page]:visible')
}

function previewFor(page: Page, name: string): Locator {
  return activePane(page).locator(`[data-textpreview-url$="/${name}"]:visible`)
}

async function expectText(locator: Locator, expected: string): Promise<void> {
  await locator.waitFor({ state: 'visible', timeout: 30_000 })
  await expect.poll(async () => (await locator.textContent())?.trim(), { timeout: 30_000 }).toBe(expected.trim())
}

async function createSessionAndOpenFiles(page: Page): Promise<void> {
  await composer(page).fill('Open the preview workspace without changing its files.')
  await composer(page).press('Enter')
  await page.getByText(SUCCESS_TEXT, { exact: true }).waitFor({ state: 'visible', timeout: 60_000 })
  await page.locator('[data-sidebar-right-expand]:visible').click()
  await rightPanel(page).locator('[data-sidebar-right-guide-entry="files"]:visible').click()
  await fileList(page).locator('[data-files-state="tree"]').waitFor({ state: 'visible', timeout: 30_000 })
  await expect.poll(() => fileList(page).locator('[data-files-entry="file"]').count(), { timeout: 30_000 }).toBeGreaterThanOrEqual(36)
}

async function expandDirectory(tree: Locator, name: string): Promise<void> {
  const button = tree.locator('[data-files-entry="directory"]').getByRole('button', { name, exact: true })
  if (await button.getAttribute('aria-expanded') !== 'true') await button.click()
  await expect.poll(() => button.getAttribute('aria-expanded')).toBe('true')
}

async function openFile(page: Page, name: string): Promise<Locator> {
  await fileList(page).locator('[data-files-entry="file"]').getByRole('button', { name, exact: true }).click()
  const preview = previewFor(page, name)
  await preview.waitFor({ state: 'visible', timeout: 30_000 })
  await expect.poll(() => preview.locator('[data-textpreview-path]').textContent()).toMatch(new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}$`, 'u'))
  return preview
}

// Return through the visible Files tab without bypassing the resource RPCs or navigation UI.
async function returnFileList(page: Page): Promise<Locator> {
  await rightPanel(page).locator('[data-dockkit-tab]:visible').filter({ hasText: /^(Files|文件)$/u }).click()
  await fileList(page).waitFor({ state: 'visible' })
  return fileList(page)
}

async function expectLoadedPixel(image: Locator): Promise<void> {
  await image.waitFor({ state: 'visible', timeout: 30_000 })
  await expect.poll(() => image.evaluate(element => {
    const pixel = element as HTMLImageElement
    return { complete: pixel.complete, width: pixel.naturalWidth, height: pixel.naturalHeight, blob: pixel.src.startsWith('blob:') }
  }), { timeout: 30_000 }).toEqual({ complete: true, width: 1, height: 1, blob: true })
}

async function verifySupportedPreviews(page: Page): Promise<void> {
  const text = await openFile(page, 'plain-long.txt')
  await expectText(text.locator('[data-textpreview-line="1"]'), plainText('initial').split('\n')[0]!)
  await returnFileList(page)

  const markdown = await openFile(page, 'notes.md')
  await expectText(markdown.locator('[data-document-markdown]').getByRole('heading', { name: 'Preview notes', exact: true }), 'Preview notes')
  await expectText(markdown.locator('[data-document-markdown] strong'), 'Local fixture')
  await expectLoadedPixel(markdown.locator('[data-document-markdown]').getByRole('img', { name: 'Workspace pixel', exact: true }))
  await returnFileList(page)

  const code = await openFile(page, 'highlight-code.ts')
  await expectText(code.locator('[data-code-preview] pre code'), SOURCE_CODE)
  await expect.poll(() => code.locator('[data-code-preview] pre.shiki code .line span[style]').count(), { timeout: 30_000 }).toBeGreaterThan(1)
  expect(await code.locator('[data-code-preview] [data-line-numbers]').getAttribute('data-line-numbers')).toBe('true')
  await returnFileList(page)

  await expandDirectory(fileList(page), 'localimage')
  const image = await openFile(page, 'picture.png')
  await expectLoadedPixel(image.locator('[data-image-preview] img'))
  await returnFileList(page)
}

async function verifySidebarNavigation(rig: BrowserWorkspace): Promise<void> {
  const { page, model } = rig
  const draft = 'Keep this draft exactly: text, Markdown, code, and image.'
  await composer(page).fill(draft)
  const sidebar = page.getByRole('navigation', { name: /^(Global panels|全局面板)$/u })
  const openSidebar = page.locator('[data-sidebar-opener]')
  for (const labels of [/^(NPC management|NPC管理)$/u, /^(Game integration|游戏接入)$/u,
    /^(Behavior tree|行为树)$/u, /^(Deployment|部署)$/u]) {
    await openSidebar.click()
    await sidebar.getByRole('button', { name: labels }).click()
    const title = page.getByRole('heading', { level: 1, name: labels })
    await title.waitFor({ state: 'visible' })
    expect(await title.evaluate(element => {
      const panel = element.parentElement!
      return { children: [...panel.children].map(child => child.tagName), buttons: panel.querySelectorAll('button').length }
    })).toEqual({ children: ['H1', 'BUTTON'], buttons: 1 })
    await title.locator('..').getByRole('button', { name: /^(Back|返回)$/u }).click()
    await composer(page).waitFor({ state: 'visible' })
    await expect.poll(() => composer(page).textContent(), { timeout: 30_000 }).toBe(draft)
    expect(model.requests).toHaveLength(0)
  }
}

test('desktop: preview workspace documents, refresh real Host files, and preserve the navigator', { timeout: 240_000, retry: 0 }, async () => {
  await withBrowserWorkspace({ width: 1280, height: 900 }, async ({ page, workspace }) => {
    await createSessionAndOpenFiles(page)
    await rightPanel(page).locator('[data-sidebar-right-mode="fullscreen"]').click()
    await expect.poll(() => rightPanel(page).getAttribute('data-sidebar-right-panel')).toBe('fullscreen')
    await expandDirectory(fileList(page), 'dir')
    await expandDirectory(fileList(page), 'nested')
    await verifySupportedPreviews(page)
    expect(await fileList(page).getByRole('button', { name: 'dir', exact: true }).getAttribute('aria-expanded')).toBe('true')
    expect(await fileList(page).getByRole('button', { name: 'nested', exact: true }).getAttribute('aria-expanded')).toBe('true')

    const text = await openFile(page, 'plain-long.txt')
    const body = text.locator('[data-textpreview-body]')
    await body.hover()
    await page.mouse.wheel(0, 420)
    await expect.poll(() => body.evaluate(element => element.scrollTop)).toBeGreaterThan(100)
    const scrollTop = await body.evaluate(element => element.scrollTop)
    await writeFile(join(workspace, 'plain-long.txt'), plainText('automatic-update'))
    await expectText(text.locator('[data-textpreview-line="1"]'), plainText('automatic-update').split('\n')[0]!)
    await expect.poll(() => body.evaluate(element => element.scrollTop)).toBeCloseTo(scrollTop, 0)

    const previous = await text.locator('[data-textpreview-plain]').elementHandle()
    expect(previous).not.toBeNull()
    await writeFile(join(workspace, 'plain-long.txt'), plainText('manual-reload'))
    await text.locator('[data-textpreview-tool="reload"]').click()
    await expect.poll(() => previous!.evaluate(element => element.isConnected)).toBe(false)
    await previous!.dispose()
    await expectText(text.locator('[data-textpreview-line="1"]'), plainText('manual-reload').split('\n')[0]!)
    await expect.poll(() => body.evaluate(element => element.scrollTop)).toBeCloseTo(scrollTop, 0)
    await returnFileList(page)

    const html = await openFile(page, 'page.html')
    await expectText(html.locator('[data-code-preview] pre code'), SOURCE_HTML)
    expect(await html.locator('script, iframe').count()).toBe(0)
    expect(await page.evaluate(() => Reflect.get(globalThis, '__documentPreviewScriptRuns'))).toBe(0)
    expect(await page.locator('[data-preview-script-executed]').count()).toBe(0)
    await returnFileList(page)

    const unsupported = await openFile(page, 'unsupported.bin')
    await expect.poll(() => unsupported.getAttribute('data-textpreview-state')).toBe('unsupported')
    await unsupported.locator('[data-textpreview-unsupported]').getByText(/^(Preview is not available for this file type yet\.|该格式文件暂时无法预览)$/u).waitFor({ state: 'visible' })
    expect(await unsupported.locator('[data-textpreview-plain], [data-code-preview], [data-document-markdown], [data-image-preview]').count()).toBe(0)
    await returnFileList(page)

    const missing = await openFile(page, 'missing-after-open.txt')
    await expectText(missing.locator('[data-textpreview-line="1"]'), 'File exists before removal.')
    await unlink(join(workspace, 'missing-after-open.txt'))
    await missing.locator('[data-textpreview-meta-failed="workspace-file/not-found"]').waitFor({ state: 'visible', timeout: 30_000 })
    await expectText(missing.locator('[data-textpreview-line="1"]'), 'File exists before removal.')
    await missing.locator('[data-textpreview-tool="reload"]').click()
    await missing.locator('[data-textpreview-failed="workspace-file/not-found"]').getByText(/^(File not found\. It may have been moved or deleted\.|文件不存在，可能已被移动或删除)$/u).waitFor({ state: 'visible' })
    expect(await missing.locator('[data-textpreview-retry]').count()).toBe(0)
    await returnFileList(page)
    await expect.poll(() => fileList(page).getByRole('button', { name: 'missing-after-open.txt', exact: true }).count(), { timeout: 30_000 }).toBe(0)

    const first = await openFile(page, 'workspace-28.txt')
    await expectText(first.locator('[data-textpreview-line="1"]'), 'Workspace fixture workspace-28.txt.')
    const toggle = first.locator('[data-files-navigator-toggle]')
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
    const tree = first.locator('[data-files-navigator]:visible')
    await expandDirectory(tree, 'dir')
    await expandDirectory(tree, 'nested')
    const resize = tree.locator('[data-files-navigator-resize]')
    await resize.press('Home')
    await resize.press('ArrowLeft')
    await expect.poll(() => resize.getAttribute('aria-valuenow')).toBe('200')
    const next = tree.getByRole('button', { name: 'workspace-29.txt', exact: true })
    await next.scrollIntoViewIfNeeded()
    const treeBody = tree.locator('[data-files-body]')
    await expect.poll(() => treeBody.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
    const preserved = { pane: await tree.getAttribute('data-files-navigator'), width: await tree.evaluate(element => element.getBoundingClientRect().width),
      scrollTop: await treeBody.evaluate(element => element.scrollTop) }
    await next.click()
    const second = previewFor(page, 'workspace-29.txt')
    await expectText(second.locator('[data-textpreview-line="1"]'), 'Workspace fixture workspace-29.txt.')
    const restored = second.locator('[data-files-navigator]:visible')
    expect(await restored.getAttribute('data-files-navigator')).toBe(preserved.pane)
    await expect.poll(() => restored.evaluate(element => element.getBoundingClientRect().width)).toBeCloseTo(preserved.width, 0)
    await expect.poll(() => restored.locator('[data-files-body]').evaluate(element => element.scrollTop)).toBeCloseTo(preserved.scrollTop, 0)
    expect(await restored.getByRole('button', { name: 'dir', exact: true }).getAttribute('aria-expanded')).toBe('true')
    expect(await restored.getByRole('button', { name: 'nested', exact: true }).getAttribute('aria-expanded')).toBe('true')
    expect(await rightPanel(page).locator('[data-dockkit-tab]').filter({ hasText: /^workspace-28\.txt$/u }).count()).toBe(0)
    await returnFileList(page)

    expect(await readFile(join(workspace, 'notes.md'), 'utf8')).toBe(SOURCE_MARKDOWN)
    expect(await readFile(join(workspace, 'highlight-code.ts'), 'utf8')).toBe(SOURCE_CODE)
    expect(await readFile(join(workspace, 'page.html'), 'utf8')).toBe(SOURCE_HTML)
    expect(await readFile(join(workspace, 'localimage/picture.png'))).toEqual(PIXEL)
  })
})

test('mobile: keep the draft through sidebar navigation and reopen real document previews after browser reload', { timeout: 240_000, retry: 0 }, async () => {
  await withBrowserWorkspace({ width: 375, height: 812 }, async rig => {
    const { page } = rig
    await verifySidebarNavigation(rig)
    await createSessionAndOpenFiles(page)
    expect(await rightPanel(page).getAttribute('data-sidebar-right-panel')).toBe('fullscreen')
    await verifySupportedPreviews(page)
    const markdown = await openFile(page, 'notes.md')
    await expectText(markdown.locator('[data-document-markdown]').getByRole('heading', { name: 'Preview notes', exact: true }), 'Preview notes')
    const address = await markdown.getAttribute('data-textpreview-url')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expectText(previewFor(page, 'notes.md').locator('[data-document-markdown]').getByRole('heading', { name: 'Preview notes', exact: true }), 'Preview notes')
    expect(await previewFor(page, 'notes.md').getAttribute('data-textpreview-url')).toBe(address)
    await expectLoadedPixel(previewFor(page, 'notes.md').locator('[data-document-markdown]').getByRole('img', { name: 'Workspace pixel', exact: true }))
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await returnFileList(page)
    await fileList(page).getByRole('button', { name: 'plain-long.txt', exact: true }).waitFor({ state: 'visible' })
    await rightPanel(page).locator('[data-sidebar-right-toggle]').click()
    await page.getByText(SUCCESS_TEXT, { exact: true }).waitFor({ state: 'visible' })
  })
})
