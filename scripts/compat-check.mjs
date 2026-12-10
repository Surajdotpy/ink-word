// Compatibility checks for weak school computers: bundled font, slow CPU, small screens.
// Usage: node scripts/compat-check.mjs [path to msedge.exe or chrome.exe] [output folder]
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const browser = process.argv[2] || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const out = resolve(process.argv[3] || join(tmpdir(), 'ink-compat'))
const SLOW = Number(process.env.SLOW ?? 6)
mkdirSync(out, { recursive: true })
const url = process.env.URL || pathToFileURL(resolve('release/InkWord.html')).href
const proc = spawn(browser, ['--headless=new', '--remote-debugging-port=9337', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'ink-')), '--window-size=1366,768', '--no-first-run', url])
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(info)) }
const say = (k, v) => console.log('     ', k.padEnd(40), v)
try {
  let page
  for (let i = 0; i < 60 && !page; i++) {
    await wait(500)
    page = (await fetch('http://127.0.0.1:9337/json').then((r) => r.json()).catch(() => [])).find((t) => t.type === 'page' && (t.url.startsWith('file:') || t.url.startsWith('http://localhost')))
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  let id = 0
  const errors = []
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) })
  const call = (method, params = {}) => new Promise((ok) => {
    const n = ++id
    const on = (e) => { const m = JSON.parse(e.data); if (m.id === n) { ws.removeEventListener('message', on); ok(m.result ?? m.error) } }
    ws.addEventListener('message', on)
    ws.send(JSON.stringify({ id: n, method, params }))
  })
  const js = async (expression) => {
    const r = await call('Runtime.evaluate', { expression: `(async()=>{const e=document.querySelector('.ProseMirror').editor;const $=(s)=>document.querySelector(s);
      const settle=async()=>{const t0=performance.now();let last='',same=0;while(same<4&&performance.now()-t0<180000){await new Promise(r=>setTimeout(r,150));const k=document.querySelectorAll('.sheet').length+'/'+document.querySelectorAll('.page-spacer').length+'/'+[...document.querySelectorAll('.page-spacer')].slice(-3).map(s=>s.style.height||s.firstChild?.style.height).join();same=k===last?same+1:0;last=k}return Math.round(performance.now()-t0-600)};
      ${expression}})()`, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description)
    return r.result.value
  }
  const shot = async (n) => writeFileSync(join(out, n + '.png'), Buffer.from((await call('Page.captureScreenshot')).data, 'base64'))
  await call('Runtime.enable')
  await call('Page.enable')
  await call('Page.reload')
  for (let i = 0; i < 120; i++) { await wait(500); const ok = await call('Runtime.evaluate', { expression: '!!document.querySelector(".ProseMirror")?.editor', returnByValue: true }); if (ok.result?.value) break }
  await wait(500)
  const ver = await js(`return navigator.userAgent.match(/(Edg|Chrome)\\/[\\d.]+/)?.[0]`)
  console.log('browser:', ver)

  // 1. The bundled font must measure the same as Calibri, so pages break in the same places.
  const font = await js(`
    const faces=[...document.fonts].filter(f=>/^"?Calibri/.test(f.family));
    await Promise.all(faces.map(f=>f.load().catch(()=>0)));
    const rule=[...document.styleSheets].flatMap(s=>[...s.cssRules]).find(r=>r.type===5&&/^"?Calibri"?$/.test(r.style.fontFamily)&&r.style.fontWeight==='400'&&r.style.fontStyle==='normal');
    const data=rule.style.getPropertyValue('src').match(/url\\("?(data:font\\/woff2[^")]+)/)?.[1];
    const only=new FontFace('OnlyBundled','url('+data+')');await only.load();document.fonts.add(only);
    const g=document.createElement('canvas').getContext('2d');
    const text='The quick brown fox jumps over the lazy dog 0123456789 Water cycle';
    const w=(f)=>{g.font='100px '+f;return g.measureText(text).width};
    return {faces:faces.length,bundled:Math.round(w('OnlyBundled')),calibri:Math.round(w('Calibri')),other:Math.round(w('serif')),hasData:!!data}`)
  say('font faces registered', font.faces)
  check('the bundled font file is embedded in the page', font.hasData)
  check('bundled font measures like Calibri (within 1%)', Math.abs(font.bundled - font.calibri) / font.calibri < 0.01 || font.calibri === font.other, font)
  say('text width at 100px: bundled / Calibri', `${font.bundled} / ${font.calibri}`)

  // 2. Small screens: nothing may be cut off or unreachable.
  for (const [w, h] of [[1366, 768], [1024, 768], [800, 600]]) {
    await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
    await wait(600)
    const m = await js(`const tabs=[...document.querySelectorAll('.tab')].map(t=>t.getBoundingClientRect());const panel=$('.panel');const canvas=$('.canvas').getBoundingClientRect();const st=$('.status').getBoundingClientRect();
      return {scrollW:document.documentElement.scrollWidth,innerW:innerWidth,tabsRight:Math.round(Math.max(...tabs.map(t=>t.right))),panelScrolls:panel.scrollWidth>panel.clientWidth,panelH:Math.round(panel.getBoundingClientRect().height),editH:Math.round(canvas.height),statusVisible:st.bottom<=innerHeight+1&&st.top>0,bodyScrollsY:document.documentElement.scrollHeight>innerHeight+1}`)
    check(`${w}x${h}: no sideways page scrolling`, m.scrollW <= m.innerW, m)
    check(`${w}x${h}: all tabs fit on screen`, m.tabsRight <= m.innerW, m)
    check(`${w}x${h}: status bar visible, page does not scroll`, m.statusVisible && !m.bodyScrollsY, m)
    check(`${w}x${h}: at least 200px left for writing`, m.editH >= 200, m)
    say(`${w}x${h}: ribbon scrolls sideways / writing area`, `${m.panelScrolls} / ${m.editH}px`)
    await shot(`screen-${w}x${h}`)
  }
  await call('Emulation.clearDeviceMetricsOverride')

  // 3. A slow processor.
  await call('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false })
  await call('Emulation.setCPUThrottlingRate', { rate: SLOW })
  say('processor slowed', `${SLOW}x`)
  const built = await js(`
    const words='school student reading writing practise computer lesson teacher classroom morning library science history garden water river mountain village market'.split(' ');
    let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
    const sentence=()=>{const n=8+Math.floor(rnd()*12);const w=Array.from({length:n},()=>words[Math.floor(rnd()*words.length)]);w[0]=w[0][0].toUpperCase()+w[0].slice(1);return w.join(' ')+'. '};
    const para=(s,a={})=>({type:'paragraph',attrs:a,content:[{type:'text',text:Array.from({length:s},sentence).join('')}]});
    const cell=(t)=>({type:'tableCell',content:[{type:'paragraph',content:[{type:'text',text:t}]}]});
    const doc=[];for(let i=1;i<=40;i++){doc.push({type:'heading',attrs:{level:1},content:[{type:'text',text:'Chapter '+i}]},para(6),para(8,{textAlign:'justify'}),para(5,{lineSpacing:1.5}),{type:'bulletList',content:Array.from({length:8},()=>({type:'listItem',content:[para(1)]}))});if(i%2===0)doc.push({type:'table',content:Array.from({length:9},(_,r)=>({type:'tableRow',content:[0,1,2].map(k=>cell('R'+r+'C'+k))}))},{type:'paragraph'})}
    e.commands.setContent({type:'doc',content:doc});const ms=await settle();return {ms,sheets:document.querySelectorAll('.sheet').length}`)
  say('45-page document laid out in', `${built.ms} ms (${built.sheets} pages)`)
  check('a long document appears within 15 s on a slow computer', built.ms < 15000, built)
  await js(`e.commands.setTextSelection(Math.floor(e.state.doc.content.size/2));e.commands.focus();await new Promise(r=>setTimeout(r,500));window.__lat=[];document.addEventListener('keydown',()=>{const t=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>window.__lat.push(performance.now()-t)))},true);return 1`)
  if (process.env.PROFILE) { await call('Profiler.enable'); await call('Profiler.setSamplingInterval', { interval: 500 }); await call('Profiler.start') }
  for (let i = 0; i < 30; i++) { await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', text: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 }); await wait(60) }
  await wait(1500)
  if (process.env.PROFILE) {
    const { profile } = await call('Profiler.stop')
    const self = new Map()
    const byId = new Map(profile.nodes.map((n) => [n.id, n]))
    profile.samples.forEach((s, i) => {
      const f = byId.get(s).callFrame
      const k = `${f.functionName || '(anonymous)'} ${f.url.split('/').slice(-2).join('/')}:${f.lineNumber}`
      self.set(k, (self.get(k) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000)
    })
    console.log('  where the time went while typing (ms of own time, all 30 keys):')
    for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log('   ', String(Math.round(v)).padStart(6), k)
  }
  const lat = await js(`const l=window.__lat.slice().sort((a,b)=>a-b);return {n:l.length,median:Math.round(l[Math.floor(l.length/2)]),p95:Math.round(l[Math.floor(l.length*0.95)]),max:Math.round(l[l.length-1])}`)
  say('typing on a slow computer', `median ${lat.median} ms, 95% under ${lat.p95} ms, worst ${lat.max} ms`)
  check('every key press was drawn', lat.n >= 28, lat)
  check('typing feels instant enough (median under 150 ms)', lat.median < 150, lat)
  await call('Emulation.setCPUThrottlingRate', { rate: 1 })
  check('no script errors', !errors.length, errors)
  void call('Browser.close')
  console.log(failed ? `${failed} failed` : 'all passed', '- screenshots in', out)
} finally { setTimeout(() => { proc.kill(); process.exit(failed ? 1 : 0) }, 800) }
