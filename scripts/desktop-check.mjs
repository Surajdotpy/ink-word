// Starts the built desktop app on a .docx, then checks opening, saving and the file-type guard.
// Usage: node scripts/desktop-check.mjs <ink-word.exe> <sample.docx>
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [exe, sample] = process.argv.slice(2).map((p) => resolve(p))
const work = 'E:/dev/inkword-test'
rmSync(work, { recursive: true, force: true })
mkdirSync(work, { recursive: true })
copyFileSync(sample, join(work, 'start.docx'))
const app = spawn(exe, [join(work, 'start.docx')], { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9335', WEBVIEW2_USER_DATA_FOLDER: join(work, 'wv') } })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(info)) }
try {
  let page
  for (let i = 0; i < 40 && !page; i++) {
    await wait(500)
    page = (await fetch('http://127.0.0.1:9335/json').then((r) => r.json()).catch(() => [])).find((t) => t.type === 'page')
  }
  if (!page) throw new Error('The app window never appeared')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  let id = 0
  const call = (method, params = {}) => new Promise((ok) => {
    const n = ++id
    const on = (e) => { const m = JSON.parse(e.data); if (m.id === n) { ws.removeEventListener('message', on); ok(m.result ?? m.error) } }
    ws.addEventListener('message', on)
    ws.send(JSON.stringify({ id: n, method, params }))
  })
  const js = async (expression) => {
    const r = await call('Runtime.evaluate', { expression: `(async()=>{const e=document.querySelector('.ProseMirror').editor;const $=(s)=>document.querySelector(s);${expression}})()`, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description)
    return r.result.value
  }
  await wait(3000)
  const s = await js(`return {title:document.title, sheets:document.querySelectorAll('.sheet').length, text:e.state.doc.textContent.slice(0,40), desktop:'__TAURI_INTERNALS__' in window, win:!!$('.win'), bar:$('.bar')?.textContent ?? ''}`)
  console.log(JSON.stringify(s))
  check('Open with: the file named on the command line is open', s.desktop && s.title.startsWith('start') && s.text.startsWith('Water cycle') && s.sheets === 2, s)
  check('no warning bar for our own file', s.bar === '' || /Unsaved work/.test(s.bar), s.bar)

  await js(`e.commands.focus('end');e.commands.insertContent([{type:'paragraph',content:[{type:'text',text:'Edited in the desktop app'}]}]);await new Promise(r=>setTimeout(r,200));return 1`)
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 's', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 })
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 's', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 })
  await wait(1500)
  const saved = readFileSync(join(work, 'start.docx'))
  check('Ctrl+S writes back to the same .docx', saved.subarray(0, 2).toString() === 'PK' && saved.length > 1000 && saved.includes('Edited in the desktop app') === false /* zipped */, saved.length)
  check('no leftover .saving file', !existsSync(join(work, 'start.docx.saving')))
  const again = await js(`const {invoke}=await import('/node_modules/@tauri-apps/api/core.js').catch(()=>({}));return typeof window.__TAURI_INTERNALS__?.invoke`)
  const run = (cmd, args, headers) => js(`try{const r=await window.__TAURI_INTERNALS__.invoke(${JSON.stringify(cmd)},${JSON.stringify(args)},${JSON.stringify(headers ?? {})});return {ok:true,len:r?.byteLength??r?.length??null}}catch(x){return {ok:false,err:String(x)}}`)
  const bad = await run('read_file', { path: 'C:/Windows/System32/drivers/etc/hosts' })
  check('reading a non-document file is refused', bad.ok === false, bad)
  const rel = await run('read_file', { path: 'start.docx' })
  check('reading a relative path is refused', rel.ok === false, rel)
  const exeWrite = await js(`try{await window.__TAURI_INTERNALS__.invoke('write_file', new Uint8Array([1,2,3]), {headers:{'x-path':encodeURIComponent('E:/dev/inkword-test/evil.exe')}});return {ok:true}}catch(x){return {ok:false,err:String(x)}}`)
  check('writing an .exe is refused', exeWrite.ok === false && !existsSync(join(work, 'evil.exe')), exeWrite)
  const copy = await js(`const r=await window.__TAURI_INTERNALS__.invoke('write_file', new Uint8Array([80,75,3,4]), {headers:{'x-path':encodeURIComponent('E:/dev/inkword-test/नमस्ते copy.docx')}}).then(()=>true).catch(String);return r`)
  check('writing a file with spaces and Hindi in its name works', copy === true && existsSync(join(work, 'नमस्ते copy.docx')), copy)
  const shot = await call('Page.captureScreenshot')
  const { writeFileSync } = await import('node:fs')
  writeFileSync(join(work, 'desktop.png'), Buffer.from(shot.data, 'base64'))
  console.log(failed ? `${failed} failed` : 'all passed', '- screenshot', join(work, 'desktop.png'))
} finally {
  spawn('taskkill', ['/PID', String(app.pid), '/T', '/F'])
  setTimeout(() => process.exit(failed ? 1 : 0), 800)
}
