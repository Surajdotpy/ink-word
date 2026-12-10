// Builds a long mixed document in the single-file build and measures layout, typing, save, reopen and print.
// Usage: node scripts/long-check.mjs [sections] [output folder]
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const SECTIONS = Number(process.argv[2] ?? 60)
const out = resolve(process.argv[3] ?? join(tmpdir(), 'ink-long'))
mkdirSync(out, { recursive: true })
const url = pathToFileURL(resolve('release/InkWord.html')).href
const edge = spawn(process.env.BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--remote-debugging-port=9336', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'ink-')), '--window-size=1366,768', url])
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(info)) }
const say = (k, v) => console.log('     ', k.padEnd(34), v)
try {
  let page
  for (let i = 0; i < 40 && !page; i++) {
    await wait(500)
    page = (await fetch('http://127.0.0.1:9336/json').then((r) => r.json()).catch(() => [])).find((t) => t.type === 'page' && t.url.startsWith('file:'))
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
    const r = await call('Runtime.evaluate', { expression: `(async()=>{const e=document.querySelector('.ProseMirror').editor;const $=(s)=>document.querySelector(s);const btn=(l)=>{const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')===l||x.textContent.trim()===l);if(!b)throw new Error('no button '+l);b.click();return new Promise(r=>setTimeout(r,120))};
      /* waits until the page count and every spacer stop changing */
      const settle=async()=>{const t0=performance.now();let last='',same=0;while(same<4&&performance.now()-t0<120000){await new Promise(r=>setTimeout(r,150));const k=document.querySelectorAll('.sheet').length+'/'+document.querySelectorAll('.page-spacer').length+'/'+[...document.querySelectorAll('.page-spacer')].slice(-3).map(s=>s.style.height||s.firstChild?.style.height).join();same=k===last?same+1:0;last=k}return Math.round(performance.now()-t0-600)};
      ${expression}})()`, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description)
    return r.result.value
  }
  await call('Runtime.enable')
  await call('Page.reload')
  for (let i = 0; i < 120; i++) { await wait(500); const ok = await call('Runtime.evaluate', { expression: '!!document.querySelector(".ProseMirror")?.editor', returnByValue: true }); if (ok.result?.value) break }
  await wait(500)

  const built = await js(`
    const words='school student reading writing practise computer lesson teacher classroom morning library science history garden water river mountain village market festival music drawing'.split(' ');
    let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
    const sentence=()=>{const n=8+Math.floor(rnd()*12);const w=Array.from({length:n},()=>words[Math.floor(rnd()*words.length)]);w[0]=w[0][0].toUpperCase()+w[0].slice(1);return w.join(' ')+'. '};
    const para=(s,a={})=>({type:'paragraph',attrs:a,content:[{type:'text',text:Array.from({length:s},sentence).join('')}]});
    const c=document.createElement('canvas');c.width=300;c.height=160;const g=c.getContext('2d');g.fillStyle='#2456a6';g.fillRect(0,0,300,160);g.fillStyle='#fff';g.font='40px sans-serif';g.fillText('Figure',70,95);const img=c.toDataURL('image/png');
    const cell=(t)=>({type:'tableCell',content:[{type:'paragraph',content:[{type:'text',text:t}]}]});
    const doc=[];
    for(let i=1;i<=${SECTIONS};i++){
      doc.push({type:'heading',attrs:{level:1},content:[{type:'text',text:'Chapter '+i}]});
      doc.push(para(6),para(8,{textAlign:'justify'}),{type:'heading',attrs:{level:2},content:[{type:'text',text:'Topic '+i+'.1'}]},para(5,{lineSpacing:1.5}));
      doc.push({type:'bulletList',content:Array.from({length:8},()=>({type:'listItem',content:[para(1)]}))});
      if(i%2===0)doc.push({type:'table',content:Array.from({length:9},(_,r)=>({type:'tableRow',content:[0,1,2].map(k=>cell('R'+r+'C'+k+' '+words[(r*3+k)%words.length]))}))},{type:'paragraph'});
      if(i%5===0)doc.push({type:'paragraph',attrs:{textAlign:'center'},content:[{type:'image',attrs:{src:img,alt:'figure',width:300,height:160}}]});
      if(i%10===0)doc.push({type:'pageBreak'},{type:'paragraph'});
    }
    window.__t0=performance.now();e.commands.setContent({type:'doc',content:doc});
    const ms=await settle();
    const root=$('.ProseMirror').getBoundingClientRect();const H=841.9*96/72+24;
    const sp=[...document.querySelectorAll('.page-spacer')];
    return {layoutMs:ms,sheets:document.querySelectorAll('.sheet').length,spacers:sp.length,
      maxDrift:Math.max(0,...sp.map(s=>Math.abs(s.getBoundingClientRect().bottom-root.top-s.dataset.page*H))).toFixed(2),
      words:e.state.doc.textContent.split(/\\s+/).length,nodes:e.state.doc.nodeSize,
      statusPages:$('.status span').textContent,heap:Math.round(performance.memory.usedJSHeapSize/1048576)}`)
  console.log(JSON.stringify(built))
  check('long document lays out into many pages', built.sheets >= 100, built.sheets)
  check('every page break lands exactly on its sheet (drift under 1px)', Number(built.maxDrift) < 1, built.maxDrift)
  check('status bar page count matches the sheets', built.statusPages.endsWith('of ' + built.sheets), built.statusPages)
  say('layout time for the whole document', built.layoutMs + ' ms')
  say('words', built.words.toLocaleString())
  say('JS memory', built.heap + ' MB')

  // Typing in the middle of the document: how long until the page layout has caught up?
  const typing = await js(`
    e.commands.setTextSelection(Math.floor(e.state.doc.content.size/2));e.commands.focus();
    await new Promise(r=>setTimeout(r,300));
    const times=[];
    for(let i=0;i<12;i++){const t=performance.now();e.commands.insertContent('x');times.push(performance.now()-t)}
    const sync=times.reduce((a,b)=>a+b)/times.length;
    const t1=performance.now();e.commands.insertContent(' more words typed here ');const settled=await settle();
    const pages=document.querySelectorAll('.sheet').length;
    return {perKeyMs:+sync.toFixed(1),worstKeyMs:+Math.max(...times).toFixed(1),settleMs:settled,pages}`)
  say('typing cost per key (sync)', typing.perKeyMs + ' ms (worst ' + typing.worstKeyMs + ' ms)')
  say('layout catches up after typing', typing.settleMs + ' ms')
  check('typing stays responsive (under 50 ms per key)', typing.worstKeyMs < 50, typing)

  // A long run of real key events, with timing taken inside the page between keydown and the next frame.
  await js(`window.__lat=[];document.addEventListener('keydown',()=>{const t=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>window.__lat.push(performance.now()-t)))},true);return 1`)
  for (let i = 0; i < 30; i++) { await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', text: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 }); await wait(30) }
  await wait(400)
  const lat = await js(`const l=window.__lat.slice().sort((a,b)=>a-b);return {n:l.length,median:+l[Math.floor(l.length/2)].toFixed(1),p95:+l[Math.floor(l.length*0.95)].toFixed(1),max:+l[l.length-1].toFixed(1)}`)
  say('key to screen (30 real keys)', `median ${lat.median} ms, 95% under ${lat.p95} ms, worst ${lat.max} ms`)
  check('key presses reach the screen within 100 ms (median)', lat.median < 100, lat)

  // Long typing runs add lines and push text onto new pages. The page breaks must then equal a fresh full layout.
  const stale = await js(`
    let at=null;e.state.doc.descendants((n,pos)=>{if(at===null&&n.type.name==='paragraph'&&pos>e.state.doc.content.size/3&&n.textContent.length>200)at=pos+n.nodeSize-1});
    e.commands.setTextSelection(at);e.commands.focus();
    const pagesBefore=document.querySelectorAll('.sheet').length;
    for(let i=0;i<1500;i++){e.commands.insertContent(i%7===6?' ':'w');if(i%100===99)await new Promise(r=>setTimeout(r,5))}
    await settle();
    const snap=()=>[...document.querySelectorAll('.page-spacer')].map(s=>s.className+s.dataset.page+':'+(s.firstChild?.style?.height||s.style.height)).join('|');
    const incremental=snap(),pages=document.querySelectorAll('.sheet').length;
    window.dispatchEvent(new Event('ink-relayout'));await settle();
    return {same:incremental===snap(),pagesBefore,pages}`)
  check('page breaks after 1,500 typed characters equal a full re-layout', stale.same, stale)
  say('pages before and after the typing', `${stale.pagesBefore} -> ${stale.pages}`)

  // Zoom and scroll.
  const zoom = await js(`const t=performance.now();document.querySelector('button[aria-label="Zoom out"]').click();document.querySelector('button[aria-label="Zoom out"]').click();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const z=performance.now()-t;$('.canvas').scrollTop=$('.canvas').scrollHeight;await new Promise(r=>setTimeout(r,300));const last=$('.canvas').scrollTop;document.querySelector('button[aria-label="Zoom in"]').click();document.querySelector('button[aria-label="Zoom in"]').click();return {zoomMs:Math.round(z),scrolled:last>1000}`)
  say('zoom out twice', zoom.zoomMs + ' ms')

  // Save as .docx and open it again.
  const saved = await js(`window.showSaveFilePicker=undefined;let blob;const o=URL.createObjectURL;URL.createObjectURL=(b)=>{blob=b;return o.call(URL,b)};
    const t=performance.now();await btn('Save');while(!blob&&performance.now()-t<60000)await new Promise(r=>setTimeout(r,100));const ms=Math.round(performance.now()-t);
    const a=new Uint8Array(await blob.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode.apply(null,a.subarray(i,i+8192));window.__docx=btoa(s);
    return {ms,kb:Math.round(a.length/1024),pages:document.querySelectorAll('.sheet').length,text:e.state.doc.textContent.length}`)
  say('save to .docx', saved.ms + ' ms, ' + saved.kb.toLocaleString() + ' KB')
  const reopened = await js(`const b=Uint8Array.from(atob(window.__docx),c=>c.charCodeAt(0));window.showOpenFilePicker=async()=>[{name:'long.docx',getFile:async()=>new File([b],'long.docx')}];
    await js_discard();`.replace('await js_discard();', `await new Promise(r=>setTimeout(r,200));const q=[...document.querySelectorAll('dialog button')];if(q.length){q.find(x=>/Don't save/.test(x.textContent))?.click();await new Promise(r=>setTimeout(r,200))}
    const t=performance.now();await btn('File');await btn('Open');const d=[...document.querySelectorAll('dialog button')].find(x=>/Don't save/.test(x.textContent));d?.click();
    while(!/long/.test(document.title)&&performance.now()-t<60000)await new Promise(r=>setTimeout(r,100));const open=Math.round(performance.now()-t);const ms=await settle();
    return {open,ms,pages:document.querySelectorAll('.sheet').length,text:e.state.doc.textContent.length,warn:$('.bar')?.textContent??''}`))
  say('open the .docx again', `${reopened.open} ms, then layout ${reopened.ms} ms`)
  check('reopened file has the same text', reopened.text === saved.text, [reopened.text, saved.text])
  check('reopened file has the same page count', Math.abs(reopened.pages - saved.pages) <= 1, [reopened.pages, saved.pages])
  check('no warning about lost features', !reopened.warn, reopened.warn)

  // Print.
  const t0 = Date.now()
  const pdf = Buffer.from((await call('Page.printToPDF', { preferCSSPageSize: true, printBackground: true, transferMode: 'ReturnAsBase64' })).data, 'base64')
  writeFileSync(join(out, 'long.pdf'), pdf)
  const printed = (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length
  const screen = await js(`return document.querySelectorAll('.sheet').length`)
  say('print to PDF', `${((Date.now() - t0) / 1000).toFixed(1)} s, ${(pdf.length / 1048576).toFixed(1)} MB`)
  check('printed pages equal pages on screen', printed === screen, { printed, screen })
  check('no script errors', !errors.length, errors)
  const shotY = await js(`$('.canvas').scrollTop=0;await new Promise(r=>setTimeout(r,300));return 1`)
  writeFileSync(join(out, 'long-top.png'), Buffer.from((await call('Page.captureScreenshot')).data, 'base64'))
  void call('Browser.close')
  console.log(failed ? `${failed} failed` : 'all passed', '- files in', out)
} finally { setTimeout(() => { edge.kill(); process.exit(failed ? 1 : 0) }, 800) }
