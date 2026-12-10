// Prints a long document through headless Edge and reports the page count on screen and on paper.
// Usage: node scripts/print-check.mjs <url> <out.pdf>
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [url, out] = process.argv.slice(2)
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--remote-debugging-port=9333', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'ink-')), '--window-size=1366,768', url])
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
try {
  let page
  for (let i = 0; i < 40 && !page; i++) {
    await wait(500)
    page = (await fetch('http://127.0.0.1:9333/json').then((r) => r.json()).catch(() => [])).find((t) => t.type === 'page' && t.url.startsWith(url.slice(0, 12)))
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  let id = 0
  const call = (method, params = {}) => new Promise((ok) => {
    const n = ++id
    const on = (e) => { const m = JSON.parse(e.data); if (m.id === n) { ws.removeEventListener('message', on); ok(m.result ?? m.error) } }
    ws.addEventListener('message', on)
    ws.send(JSON.stringify({ id: n, method, params }))
  })
  await wait(2500)
  const r = await call('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => {
    const e = document.querySelector('.ProseMirror').editor
    const L = 'The quick brown fox jumps over the lazy dog while the students practise typing on the school computer. '
    const P = (n, a = {}) => ({ type: 'paragraph', attrs: a, content: [{ type: 'text', text: L.repeat(n) }] })
    const row = (i) => ({ type: 'tableRow', content: [0, 1, 2].map((c) => ({ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'R' + i + 'C' + c }] }] })) })
    e.commands.setContent({ type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Chapter One' }] }, P(6), P(20, { lineSpacing: 2, textAlign: 'justify' }), P(9),
      { type: 'orderedList', content: Array.from({ length: 22 }, (_, i) => ({ type: 'listItem', content: [P(1 + i % 3)] })) }, { type: 'table', content: Array.from({ length: 60 }, (_, i) => row(i)) }, { type: 'pageBreak' }, P(40), P(60)] })
    await new Promise((r) => setTimeout(r, 1000))
    return { screen: document.querySelectorAll('.sheet').length, error: [...document.querySelectorAll('.page-spacer')].map((s) => +(s.getBoundingClientRect().bottom - document.querySelector('.ProseMirror').getBoundingClientRect().top - s.dataset.page * (841.9 * 96 / 72 + 24)).toFixed(2)) }
  })()` })
  const pdf = Buffer.from((await call('Page.printToPDF', { preferCSSPageSize: true, printBackground: true })).data, 'base64')
  writeFileSync(out, pdf)
  void call('Browser.close')
  console.log(JSON.stringify(r.exceptionDetails ?? r.result?.value), 'printed pages:', (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length)
} finally { setTimeout(() => { edge.kill(); process.exit() }, 800) }
