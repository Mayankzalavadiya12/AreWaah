// Local Chrome-only smoke test. Start Vite first with npm run dev.
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'

const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const base = process.env.APP_URL || 'http://127.0.0.1:5173'
const profile = await mkdtemp(join(tmpdir(), 'arewaah-chrome-'))
const browser = spawn(chrome, ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
let socket
try {
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome startup timed out')), 20000)
    browser.on('error', reject)
    browser.on('exit', code => reject(new Error('Chrome exited: ' + code)))
    browser.stderr.on('data', chunk => {
      const match = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/)
      if (match) { clearTimeout(timer); resolve(match[1]) }
    })
  })
  socket = new WebSocket(endpoint)
  await once(socket, 'open')
  let nextId = 0
  const pending = new Map()
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    if (message.method === 'Page.javascriptDialogOpening' && process.env.TEST_EMULATOR_WORKFLOW === '1') {
      if (message.params.type === 'confirm' && message.params.message === 'Revoke this trial link? Customers will no longer be able to open it.') {
        void send('Page.handleJavaScriptDialog', { accept: true }, message.sessionId).catch(() => {})
      }
      return
    }
    if (!message.id) return
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    clearTimeout(entry.timer)
    if (message.error) entry.reject(new Error(message.error.message))
    else entry.resolve(message.result)
  })
  function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++nextId
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)) }, 20000)
      pending.set(id, { resolve, reject, timer })
      socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
    })
  }
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const page = (method, params) => send(method, params, sessionId)
  const evaluate = async expression => {
    const result = await page('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
    return result.result.value
  }
  await page('Page.enable')
  await mkdir('docs/screenshots', { recursive: true })
  for (const [name, width, height, mobile] of [
    ['desktop', 1440, 900, false], ['tablet', 768, 1024, true],
    ['small-mobile', 360, 800, true], ['mobile', 390, 844, true]
  ]) {
    await page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
    await page('Page.navigate', { url: base + '/' })
    for (let i = 0; i < 100; i++) {
      if (await evaluate("document.readyState === 'complete' && !!document.querySelector('.hero-art img')")) break
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    await evaluate("Promise.all([...document.images].map(i => i.decode().catch(() => {}))).then(() => document.fonts.ready)")
    const info = await evaluate("({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, title: document.title, hero: !!document.querySelector('.hero h1') })")
    if (!info.hero || info.scrollWidth > info.width + 1) throw new Error(name + ' layout failed: ' + JSON.stringify(info))
    if (['desktop', 'mobile'].includes(name) && process.env.TEST_EMULATOR_WORKFLOW !== '1' && process.env.SKIP_SCREENSHOTS !== '1') {
      const shot = await page('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
      await writeFile('docs/screenshots/home-' + name + '.png', Buffer.from(shot.data, 'base64'))
    }
    console.log(name, info)
  }
  for (const route of ['/try-now', '/business', '/login', '/privacy', '/help', '/terms', '/mirror', '/try/invalid', '/showroom', '/showroom/invalid', '/dev/prompt']) {
    await page('Page.navigate', { url: base + route })
    let found = false
    for (let i = 0; i < 100; i++) {
      found = await evaluate("document.readyState === 'complete' && !!document.querySelector('main h1') && location.pathname === " + JSON.stringify(route))
      if (found) break
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    if (!found) throw new Error('Route did not render: ' + route)
    console.log('route OK', route)
  }
  if (process.env.TEST_EMULATOR_WORKFLOW === '1') {
    if (base !== 'http://127.0.0.1:5174') throw new Error('Workflow test requires the local emulator URL on port 5174.')
    async function waitFor(expression) {
      for (let i = 0; i < 200; i++) {
        try { if (await evaluate(expression)) return } catch { /* Navigation may be in progress. */ }
        await new Promise(resolve => setTimeout(resolve, 100))
      }
      throw new Error('Timed out: ' + expression + ' / ' + await evaluate('document.body.innerText.slice(0, 1000)'))
    }
    async function clickText(text) {
      await evaluate("[...document.querySelectorAll('button'), ...document.querySelectorAll('a')].find(e => e.textContent.trim() === " + JSON.stringify(text) + ").click()")
    }
    async function fill(selector, value) {
      await evaluate("(() => { const e = document.querySelector(" + JSON.stringify(selector) + "); e.focus(); e.select(); })()")
      await page('Input.insertText', { text: value })
    }
    await page('Page.navigate', { url: base + '/login' })
    await waitFor("!!document.querySelector('.emulator-banner') && !!document.querySelector('input[type=password]')")
    await clickText('New merchant? Create an account')
    await fill('input[type=email]', 'signup-' + Date.now() + '@arewaah.test')
    await fill('input[type=password]', 'LocalTest123!')
    await clickText('Create account')
    await waitFor("document.body.innerText.includes('Check your email to verify your account')")
    await clickText('Open dashboard')
    await waitFor("location.pathname === '/dashboard' && document.body.innerText.includes('Resend verification email')")
    await clickText('Resend verification email')
    await waitFor("document.body.innerText.includes('Verification email sent')")
    await clickText('Sign out')
    await waitFor("location.pathname === '/login'")
    await page('Page.navigate', { url: base + '/login' })
    await waitFor("!!document.querySelector('.emulator-banner') && !!document.querySelector('input[type=password]')")
    await fill('input[type=email]', 'merchant@arewaah.test')
    await fill('input[type=password]', 'LocalTest123!')
    await clickText('Sign in')
    await waitFor("location.pathname === '/dashboard' && !!document.querySelector('a[href*=catalog]')")
    await clickText('Store profile')
    await waitFor("location.pathname === '/dashboard/profile' && !!document.querySelector('input[type=tel]')")
    await fill('input[maxlength]', 'Local test shop')
    await fill('input[type=tel]', '+919876543210')
    await evaluate("document.querySelector('input[type=checkbox]').click()")
    await clickText('Save changes')
    await waitFor("document.body.innerText.includes('Save changes') && !document.querySelector('button:disabled')")
    await page('Page.navigate', { url: base + '/dashboard' })
    await waitFor(`!!document.querySelector('a[href="/dashboard/catalog/new"]')`)
    await clickText('Add garment')
    await waitFor("!!document.querySelector('input[type=file]')")
    await fill('input[maxlength="100"]', 'Chrome test saree')
    await evaluate("document.querySelectorAll('input[maxlength]')[1].focus()")
    await page('Input.insertText', { text: 'Local test shop' })
    const data = await evaluate("(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#fff8ef'; x.fillRect(0,0,400,600); x.fillStyle = '#ff684f'; x.beginPath(); x.moveTo(130,80); x.lineTo(270,80); x.lineTo(340,530); x.lineTo(60,530); x.closePath(); x.fill(); return c.toDataURL('image/png').split(',')[1]; })()")
    const fixture = join(profile, 'synthetic-garment.png')
    await writeFile(fixture, Buffer.from(data, 'base64'))
    const { root } = await page('DOM.getDocument')
    const { nodeId } = await page('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' })
    await page('DOM.setFileInputFiles', { nodeId, files: [fixture] })
    await waitFor("!!document.querySelector('.upload-zone.has-image img')")
    await evaluate("(() => { const s = [...document.querySelectorAll('select')].find(e => [...e.options].some(o => o.value === 'tops')); s.value = 'tops'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await fill('textarea', 'Private emulator note')
    await clickText('Preview listing')
    await waitFor("!!document.querySelector('.listing-preview')")
    await clickText('Publish trial')
    await waitFor("location.pathname === '/dashboard' && document.body.innerText.includes('Chrome test saree')")
    await clickText('Share trial')
    await waitFor("!!document.querySelector('.share-box svg')")
    const link = await evaluate("document.querySelector('.share-box a').getAttribute('href')")
    await page('Page.navigate', { url: base + link })
    await waitFor("document.querySelector('main h1')?.textContent === 'Chrome test saree' && !!document.querySelector('.upload-zone img')")
    await waitFor("!!document.querySelector('a[href^=\"https://wa.me/\"]')")
    if (await evaluate("document.body.innerText.includes('Private emulator note')")) throw new Error('Private notes leaked')
    const id = link.split('/').pop()
    await page('Page.navigate', { url: base + '/dashboard/catalog/' + id + '/edit' })
    await waitFor("!!document.querySelector('input[maxlength]') && document.querySelector('input[maxlength]').value === 'Chrome test saree'")
    await fill('input[maxlength]', 'Edited Chrome test saree')
    await clickText('Save changes')
    await waitFor("location.pathname === '/dashboard' && [...document.querySelectorAll('.catalog-card')].some(e => e.textContent.includes('Edited Chrome test saree'))")
    await evaluate("[...document.querySelectorAll('.catalog-card')].find(e => e.textContent.includes('Edited Chrome test saree')).querySelector('.danger').click()")
    await waitFor("[...document.querySelectorAll('.catalog-card')].some(e => e.textContent.includes('Edited Chrome test saree') && e.textContent.includes('Revoked'))")
    await page('Page.navigate', { url: base + link })
    await waitFor("document.querySelector('main h1')?.textContent === 'Trial link unavailable'")
    console.log('Local emulator workflow passed: sign-in, store profile, listing preview, publish, QR, public inquiry, edit and revoke.')
  }
} finally {
  socket?.close()
  browser.kill()
  await Promise.race([once(browser, 'exit').catch(() => {}), new Promise(resolve => setTimeout(resolve, 2000))])
  await rm(profile, { recursive: true, force: true }).catch(() => {})
}
