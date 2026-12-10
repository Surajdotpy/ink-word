// Drives the single-file build in headless Edge with real key presses and checks the main features.
// Usage: npm run build:portable && node scripts/e2e.mjs [output folder] [that saved.docx after Word re-saved it]
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const out = resolve(process.argv[2] ?? join(tmpdir(), 'ink-e2e'))
mkdirSync(out, { recursive: true })
const url = pathToFileURL(resolve('dist-portable/index.html')).href
const edge = spawn(process.env.BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--remote-debugging-port=9334', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'ink-')), '--window-size=1366,768', url])
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(info)) }
try {
  let page
  for (let i = 0; i < 40 && !page; i++) {
    await wait(500)
    page = (await fetch('http://127.0.0.1:9334/json').then((r) => r.json()).catch(() => [])).find((t) => t.type === 'page' && t.url.startsWith('file:'))
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  let id = 0
  const errors = []
  const requests = []
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data)
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
    if (m.method === 'Network.requestWillBeSent' && /^(https?|wss?):/.test(m.params.request.url)) requests.push(m.params.request.url)
  })
  const call = (method, params = {}) => new Promise((ok) => {
    const n = ++id
    const on = (e) => { const m = JSON.parse(e.data); if (m.id === n) { ws.removeEventListener('message', on); ok(m.result ?? m.error) } }
    ws.addEventListener('message', on)
    ws.send(JSON.stringify({ id: n, method, params }))
  })
  const js = async (expression) => {
    const r = await call('Runtime.evaluate', { expression: `(async()=>{const e=document.querySelector('.ProseMirror').editor;const $=(s)=>document.querySelector(s);const btn=(l)=>{const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')===l||x.textContent.trim()===l);if(!b)throw new Error('no button '+l);b.click();return new Promise(r=>setTimeout(r,120))};${expression}})()`, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description)
    await wait(80)
    return r.result.value
  }
  const type = async (text) => { await call('Input.insertText', { text }); await wait(40) }
  const KEY = { Enter: 13, Tab: 9, a: 65, b: 66, h: 72, z: 90, Backspace: 8, End: 35 }
  const key = async (k, ctrl = false) => {
    const p = { key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, windowsVirtualKeyCode: KEY[k], modifiers: ctrl ? 2 : 0 }
    await call('Input.dispatchKeyEvent', { type: 'keyDown', ...p, ...(k === 'Enter' ? { text: '\r' } : {}) })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', ...p })
    await wait(60)
  }
  const shot = async (n) => writeFileSync(join(out, n + '.png'), Buffer.from((await call('Page.captureScreenshot')).data, 'base64'))
  await call('Runtime.enable')
  await call('Network.enable')
  await call('Page.reload')
  for (let i = 0; i < 120; i++) { await wait(500); const ok = await call('Runtime.evaluate', { expression: '!!document.querySelector(".ProseMirror")?.editor', returnByValue: true }); if (ok.result?.value) break }
  await wait(500)

  await js(`e.commands.focus()`)
  await wait(200)
  await type('Water cycle'); await js(`btn('Home');await btn('All styles');[...document.querySelectorAll('.popup .item')].find(x=>x.textContent==='Heading 1').click()`)
  await key('Enter'); await type('Rain falls and rain flows.'); await key('Enter')
  check('Enter after a heading returns to normal text', await js(`return e.state.doc.child(0).type.name==='heading'&&e.state.doc.child(1).type.name==='paragraph'`))

  await js(`await btn('Bullets')`); await type('Sea'); await key('Enter'); await key('Tab'); await type('Salt'); await key('Enter'); await key('Enter'); await key('Enter')
  check('bullets with a nested level, then out again', await js(`const l=e.state.doc.child(2);return l.type.name==='bulletList'&&l.child(0).child(1)?.type.name==='bulletList'&&e.state.selection.$from.depth===1`), await js(`return e.getJSON()`))

  await js(`await btn('Insert');await btn('Table');document.querySelector('[aria-label="3 columns, 3 rows"]').click()`)
  await type('Subject'); await key('Tab'); await type('Marks'); await key('Tab'); await type('Grade')
  check('table with Tab between cells', await js(`let t;e.state.doc.descendants(n=>{if(n.type.name==='table')t=n});return t.childCount===3&&t.child(0).textContent==='SubjectMarksGrade'&&!!$('.tab.context')`))
  await js(`await btn('Table');await btn('Insert Below');await btn('Shading');document.querySelectorAll('.popup .sw')[14].click()`)
  check('table row added and cell shaded', await js(`let t;e.state.doc.descendants(n=>{if(n.type.name==='table')t=n});return t.childCount===4&&!!t.child(0).child(2).attrs.background`))
  await shot('table')
  await js(`e.commands.focus('end')`); await wait(150)

  await js(`await btn('Insert');await btn('Shapes');document.querySelector('.shapes button[title=Star]').click();await new Promise(r=>setTimeout(r,400))`)
  check('shape inserted', await js(`return !!$('.ink-image img')?.naturalWidth`))
  await js(`e.commands.focus('end');e.commands.insertContent([{type:'pageBreak'},{type:'heading',attrs:{level:2},content:[{type:'text',text:'Evaporation'}]},{type:'paragraph',content:[{type:'text',text:'नमस्ते, the sun heats water.'}]}]);await new Promise(r=>setTimeout(r,400))`)
  check('page break makes page 2', await js(`return document.querySelectorAll('.sheet').length`) === 2)

  await js(`e.commands.setTextSelection(e.state.doc.child(0).nodeSize+1);await btn('References');await btn('Table of Contents');await new Promise(r=>setTimeout(r,1000))`)
  check('contents list both headings with page numbers', await js(`let t;e.state.doc.descendants(n=>{if(n.type.name==='toc')t=n.attrs.entries});return JSON.stringify(t)`) === JSON.stringify([{ level: 1, text: 'Water cycle', page: 1 }, { level: 2, text: 'Evaporation', page: 2 }]))

  await key('h', true); await wait(300)
  await js(`const i=$('.pane input');i.focus();i.select()`); await type('rain'); await js(`$('#replace-with').focus()`); await type('snow')
  check('find counts matches', /of 2/.test(await js(`return $('.pane .grow').textContent`)))
  await js(`await btn('Replace All');await btn('Close pane')`)
  check('replace all', await js(`return /snow falls and snow flows/.test(e.state.doc.textContent)`))
  await js(`e.commands.focus()`); await wait(100); await key('z', true)
  check('undo restores it', await js(`return /Rain falls and rain flows/.test(e.state.doc.textContent)`))

  await js(`await btn('Design');await btn('Page Border');await btn('Watermark');[...document.querySelectorAll('.popup .item')][0].click();await btn('Insert');await btn('Page Number');[...document.querySelectorAll('.popup .item')].find(x=>x.textContent==='Page X of Y').click()`)
  check('footer, border and watermark on both pages', await js(`return [...document.querySelectorAll('.sheet')].every((s,i)=>s.textContent.includes('Page '+(i+1)+' of 2')&&s.textContent.includes('DRAFT')&&s.querySelector('.page-border'))`))
  await js(`$('.canvas').scrollTop=0`); await shot('page')
  writeFileSync(join(out, 'print.pdf'), Buffer.from((await call('Page.printToPDF', { preferCSSPageSize: true, printBackground: true })).data, 'base64'))

  await js(`await btn('Layout');await btn('Orientation');[...document.querySelectorAll('.popup .item')].find(x=>x.textContent==='Landscape').click()`)
  check('landscape', await js(`return $('.sheet').offsetWidth>$('.sheet').offsetHeight`))
  await js(`await btn('Orientation');[...document.querySelectorAll('.popup .item')].find(x=>x.textContent==='Portrait').click()`)

  const b64 = await js(`window.showSaveFilePicker=undefined;let blob;const o=URL.createObjectURL;URL.createObjectURL=(b)=>{blob=b;return o.call(URL,b)};await btn('Save');await new Promise(r=>setTimeout(r,900));const a=new Uint8Array(await blob.arrayBuffer());let s='';for(const c of a)s+=String.fromCharCode(c);return btoa(s)`)
  writeFileSync(join(out, 'saved.docx'), Buffer.from(b64, 'base64'))
  check('saving clears the not-saved mark', await js(`return $('.title small').textContent`) === '')

  const opened = async (data) => {
    await js(`const b=Uint8Array.from(atob('${data}'),c=>c.charCodeAt(0));window.showOpenFilePicker=async()=>[{name:'x.docx',getFile:async()=>new File([b],'x.docx')}];await btn('File');await btn('Open');await new Promise(r=>setTimeout(r,1200))`)
    return js(`return {title:$('.title .name').firstChild.textContent,sheets:document.querySelectorAll('.sheet').length,lost:$('.bar')?.textContent??'',types:e.getJSON().content.map(n=>n.type).join(),text:e.state.doc.textContent,footer:$('.sheet').textContent,json:e.getJSON().content}`)
  }
  const same = (o) => o.title === 'x' && o.sheets === 2 && !o.lost && /Water cycleRain falls.*SeaSaltSubjectMarksGradeEvaporationनमस्ते/.test(o.text) && o.footer.includes('Page 1 of 2')
  const again = await opened(b64)
  check('opening the saved file shows the same document', same(again), again)
  if (process.argv[3]) {
    const foreign = await opened(readFileSync(process.argv[3]).toString('base64'))
    check('opening the copy re-saved by Word shows the same document', same(foreign), foreign)
    writeFileSync(join(out, 'foreign.json'), JSON.stringify(foreign.json, (k, v) => (v === null || k === 'src' ? undefined : v)))
    await shot('foreign')
  }

  await js(`await btn('Learn')`); await wait(200); await shot('learn')
  await js(`await btn('File')`); await wait(200); await shot('file')
  await js(`await btn('Back to document');await btn('View');await btn('Dark Mode');await btn('Home')`); await wait(200); await shot('dark')
  check('no script errors', !errors.length, errors)
  check('no network requests', !requests.length, requests)
  void call('Browser.close')
  console.log(failed ? `${failed} failed` : 'all passed', '- files in', out)
} finally { setTimeout(() => { edge.kill(); process.exit(failed ? 1 : 0) }, 800) }
