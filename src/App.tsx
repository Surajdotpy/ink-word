import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import { generateText, getSchema, type JSONContent } from '@tiptap/core'
import { Node as PMNode, DOMParser as PMParser } from '@tiptap/pm/model'
import { DismissRegular, MaximizeRegular, SaveRegular, SubtractRegular } from '@fluentui/react-icons'
import { DEFAULT_SETUP, emptyDoc, PX, styleSheet, type InkDoc, type PageSetup } from './model'
import { baseExtensions } from './editor/extensions'
import { metrics, pageAt, Pagination, relayout } from './editor/pagination'
import { changeCase, countText, resizeFont } from './editor/actions'
import { exportDocx } from './docx/export'
import { importDocx } from './docx/import'
import { addRecent, dropRecent, extOf, isDesktop, pickFile, readPath, recovery, startupFile, writeFile, type FileRef, type Opened } from './platform'
import { Ribbon, type View } from './ui/Ribbon'
import { Dialogs, Modal, type DialogName } from './ui/Dialogs'
import { FindPane, LearnPane, NavPane } from './ui/Panes'
import { Backstage } from './ui/Backstage'
import type { Lesson } from './learn/lessons'

const GAP = 24
const extensions = [...baseExtensions, Pagination]
const schema = getSchema(extensions)
const stem = (n: string) => n.replace(/\.[^.]+$/, '')

/** What is open. `id` changes with every new document so the editor and its undo history start afresh. */
interface Session { id: number; doc: InkDoc; file: FileRef | null; title: string; lost: string[]; lesson: string | null }
type Answer = 'yes' | 'no' | 'cancel'
interface Question { title: string; text: string; yes: string; no?: string; done: (a: Answer) => void }

async function parse({ ref, data }: Opened): Promise<{ doc: InkDoc; lost: string[] }> {
  const ext = extOf(ref.name)
  const wrap = (content: JSONContent) => ({ doc: { content, setup: { ...DEFAULT_SETUP } }, lost: [] })
  if (ext === 'txt') {
    const lines = new TextDecoder().decode(data).replace(/\r\n?/g, '\n').split('\n')
    return wrap({ type: 'doc', content: lines.map((t) => ({ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] })) })
  }
  if (ext === 'html' || ext === 'htm') return wrap(PMParser.fromSchema(schema).parse(new DOMParser().parseFromString(new TextDecoder().decode(data), 'text/html').body).toJSON())
  if (ext === 'doc') throw new Error('This is the old .doc format. Open it in another program and save it as .docx first.')
  const r = await importDocx(data)
  // The editor would quietly show an empty page for content it cannot hold, so check first.
  PMNode.fromJSON(schema, r.doc.content).check()
  return r
}

export function App() {
  const [session, setSession] = useState<Session>(() => ({ id: 1, doc: emptyDoc(), file: null, title: 'Document1', lost: [], lesson: null }))
  const [setup, putSetup] = useState<PageSetup>(session.doc.setup)
  const [dirty, setDirty] = useState(false)
  const [pages, setPages] = useState(1)
  const [back, setBack] = useState(false)
  const [dialog, setDialog] = useState<DialogName | null>(null)
  const [question, setQuestion] = useState<Question | null>(null)
  const [rescued, setRescued] = useState<{ doc: InkDoc; title: string; time: number } | null>(null)
  const [toast, setToast] = useState('')
  const [view, putView] = useState<View>(() => ({ zoom: 1, ruler: true, dark: localStorage.getItem('ink.dark') === '1', focus: false, pane: null }))
  const setView = useCallback((v: Partial<View>) => putView((o) => ({ ...o, ...v })), [])
  const setSetup = useCallback((p: Partial<PageSetup>) => { putSetup((o) => ({ ...o, ...p })); setDirty(true) }, [])

  const editor = useEditor({
    extensions,
    content: session.doc.content,
    autofocus: 'start',
    immediatelyRender: true,
    editorProps: { attributes: { spellcheck: 'true', 'aria-label': 'Document', role: 'textbox', 'aria-multiline': 'true' } },
    onUpdate: ({ transaction }) => { if (transaction.docChanged) setDirty(true) },
  }, [session.id])

  metrics.current = { pageHeight: setup.height * PX, contentHeight: (setup.height - setup.marginTop - setup.marginBottom) * PX, gap: GAP, zoom: view.zoom }
  metrics.onLayout = setPages
  useLayoutEffect(relayout, [setup, editor])
  useEffect(() => { document.documentElement.classList.toggle('dark', view.dark); localStorage.setItem('ink.dark', view.dark ? '1' : '0') }, [view.dark])
  useEffect(() => { document.title = `${stem(session.title)} - Ink Word` }, [session.title])
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t) } }, [toast])

  // Always the latest values, for handlers that are registered once.
  const now = { editor, session, setup, dirty, back, dialog, question, view }
  const live = useRef(now)
  live.current = now

  const ask = (q: Omit<Question, 'done'>) => new Promise<Answer>((ok) => setQuestion({ ...q, done: (a) => { setQuestion(null); ok(a) } }))
  const fail = (e: unknown) => ask({ title: 'Ink Word', text: typeof e === 'string' ? e : (e as Error).message || String(e), yes: 'OK' })
  const snapshot = (): InkDoc => ({ content: live.current.editor.getJSON(), setup: live.current.setup })

  const load = (doc: InkDoc, rest: Partial<Session> = {}) => {
    setSession((s) => ({ id: s.id + 1, doc, file: null, title: 'Document' + (s.id + 1), lost: [], lesson: null, ...rest }))
    putSetup(doc.setup)
    setDirty(false)
    setPages(1)
    setBack(false)
    void recovery.clear()
  }

  const save = async (as = false): Promise<boolean> => {
    const { session: s } = live.current
    let ref = !as && s.file && extOf(s.file.name) === 'docx' ? s.file : null
    if (ref && s.lost.length) {
      const a = await ask({
        title: 'Keep the original?', yes: 'Save a copy', no: 'Replace anyway',
        text: `This file has things Ink Word cannot keep: ${s.lost.join(', ')}. Saving over it would remove them. Save your version as a separate copy instead?`,
      })
      if (a === 'cancel') return false
      if (a === 'yes') ref = null
    }
    try {
      const doc = snapshot()
      const before = live.current.editor.state.doc
      const out = await writeFile(await exportDocx(doc), ref, stem(s.title) + (s.lost.length && !ref ? ' (copy)' : ''), 'docx')
      if (!out) return false
      if (out.path) addRecent(out.path)
      setSession((o) => ({ ...o, file: out, title: out.name, lost: [] }))
      // Typing that happened while the file was being written is still unsaved.
      if (live.current.editor.state.doc.eq(before) && live.current.setup === doc.setup) { setDirty(false); void recovery.clear() }
      setBack(false)
      setToast('Saved')
      return true
    } catch (e) {
      await fail(`The file could not be saved. ${typeof e === 'string' ? e : (e as Error).message}`)
      return false
    }
  }

  const saveCopy = async (ext: string) => {
    if (ext === 'docx') return void save(true)
    const e = live.current.editor
    const title = stem(live.current.session.title)
    const safe = title.replace(/[<>&]/g, '')
    const body = ext === 'txt'
      ? generateText(e.getJSON(), extensions, { blockSeparator: '\r\n' })
      : `<!doctype html><html><head><meta charset="utf-8"><title>${safe}</title><style>${styleSheet()}\nbody{max-width:17cm;margin:2cm auto}table{border-collapse:collapse;width:100%}td,th{border:1px solid #000;padding:2pt 5pt}[data-noborder]{border:0}.page-break span{display:none}img{max-width:100%}.toc-row{display:flex}.dots{flex:1;border-bottom:1px dotted}p:empty::before{content:"\\200b"}</style></head><body class="ProseMirror">${e.getHTML()}</body></html>`
    try {
      if (await writeFile(new TextEncoder().encode(body), null, title, ext)) { setBack(false); setToast('Copy saved') }
    } catch (x) { await fail(x) }
  }

  /** True when it is safe to leave the current document. */
  const settle = async () => {
    if (!live.current.dirty) return true
    const a = await ask({ title: 'Save your changes?', text: `"${stem(live.current.session.title)}" has changes that are not saved.`, yes: 'Save', no: "Don't save" })
    return a === 'yes' ? save() : a === 'no'
  }
  const show = async (f: Opened) => {
    const r = await parse(f)
    load(r.doc, { file: f.ref, title: f.ref.name, lost: r.lost })
    if (f.ref.path) addRecent(f.ref.path)
  }
  const open = async () => {
    if (!(await settle())) return
    try { const f = await pickFile(); if (f) await show(f) } catch (e) { await fail(e) }
  }
  const openPath = async (path: string) => {
    if (!(await settle())) return
    try { await show(await readPath(path)) } catch (e) { dropRecent(path); await fail(e) }
  }
  const create = async (d: InkDoc) => { if (await settle()) load(d) }
  const startLesson = async (l: Lesson) => {
    if (!live.current.session.lesson && !(await settle())) return
    load({ content: { type: 'doc', content: l.start.map((t) => ({ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] })) }, setup: { ...DEFAULT_SETUP } }, { title: l.title.replace(/^\d+\. /, ''), lesson: l.id })
    setView({ pane: 'learn' })
  }
  const print = () => { setBack(false); setTimeout(() => window.print(), 150) }

  const act = { save, open, create, print, settle, openPath }
  const acts = useRef(act)
  acts.current = act

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      const s = live.current
      const run = (fn: () => void) => { e.preventDefault(); e.stopPropagation(); if (!s.dialog && !s.question) fn() }
      // Reloading the window would throw the document away.
      if (e.key === 'F5') return run(() => {})
      if (e.key === 'F12') return run(() => void acts.current.save(true))
      if (e.key === 'F3' && e.shiftKey) return run(() => changeCase(s.editor, 'toggle'))
      if (e.key === 'Escape' && s.view.focus) return setView({ focus: false })
      if (!ctrl || e.altKey) return
      if (k === 's') return run(() => void acts.current.save(e.shiftKey))
      if (k === 'o') return run(() => void acts.current.open())
      if (k === 'n') return run(() => void acts.current.create(emptyDoc()))
      if (k === 'p') return run(() => acts.current.print())
      if (k === 'f') return run(() => setView({ pane: 'find' }))
      if (k === 'h') return run(() => { setView({ pane: 'find' }); setTimeout(() => document.getElementById('replace-with')?.focus(), 50) })
      if (k === 'k') return run(() => setDialog('link'))
      if (k === ']' || k === '>') return run(() => resizeFont(s.editor, 1))
      if (k === '[' || k === '<') return run(() => resizeFont(s.editor, -1))
      if ((k === 'r' || k === 'j' || k === 'e' || k === 'l') && !s.editor.isFocused) e.preventDefault()
    }
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      putView((v) => ({ ...v, zoom: Math.min(3, Math.max(0.3, Math.round((v.zoom - Math.sign(e.deltaY) * 0.1) * 10) / 10)) }))
    }
    const leave = (e: BeforeUnloadEvent) => { if (live.current.dirty && !isDesktop) e.preventDefault() }
    window.addEventListener('keydown', key, true)
    window.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('beforeunload', leave)
    const tick = setInterval(() => {
      const s = live.current
      if (s.dirty && !s.session.lesson) void recovery.set({ doc: snapshot(), title: s.session.title, time: Date.now() })
    }, 5000)
    void (async () => {
      const r = await recovery.get()
      const path = await startupFile().catch(() => null)
      if (path) await acts.current.openPath(path)
      if (r) setRescued(r)
    })()
    let off: (() => void) | undefined
    if (isDesktop) {
      void import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
        const w = getCurrentWindow()
        off = await w.onCloseRequested(async (e) => {
          e.preventDefault()
          if (live.current.question) return
          if (live.current.session.lesson || (await acts.current.settle())) { await recovery.clear(); await w.destroy() }
        })
      })
    }
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('wheel', wheel); window.removeEventListener('beforeunload', leave); clearInterval(tick); off?.() }
  }, [])

  const close = () => { setView({ pane: null }); editor.commands.focus() }
  return (
    <div className={`app${view.focus ? ' focus' : ''}`}>
      <TitleBar title={stem(session.title)} dirty={dirty} save={() => void save()} />
      <Ribbon key={session.id} editor={editor} setup={setup} setSetup={setSetup} view={view} setView={setView} dialog={setDialog} openFile={() => setBack(true)} />
      {rescued && <div className="bar" role="alert"><span>Unsaved work from {new Date(rescued.time).toLocaleString()} was found: <b>{stem(rescued.title)}</b>.</span>
        <button className="primary" onClick={async () => { if (await settle()) { const r = rescued; setRescued(null); load(r.doc, { title: r.title }); setTimeout(() => setDirty(true), 50) } }}>Recover</button>
        <button onClick={() => { setRescued(null); if (!dirty) void recovery.clear() }}>Discard</button></div>}
      {session.lost.length > 0 && <div className="bar"><span>Some things in this file are not shown: {session.lost.join(', ')}. Your original file is unchanged.</span></div>}
      <div className="work">
        <Canvas editor={editor} setup={setup} pages={pages} view={view} editHeader={() => setDialog('header')} />
        {view.pane === 'find' && <FindPane editor={editor} close={close} />}
        {view.pane === 'nav' && <NavPane editor={editor} close={close} />}
        {view.pane === 'learn' && <LearnPane editor={editor} setup={setup} lesson={session.lesson} start={startLesson} leave={() => setSession((s) => ({ ...s, lesson: null }))} close={close} />}
      </div>
      <Status editor={editor} pages={pages} view={view} setView={setView} count={() => setDialog('count')} />
      {back && <Backstage close={() => setBack(false)} create={create} open={open} openPath={openPath} save={() => void save()} saveAs={saveCopy} print={print} />}
      {dialog && <Dialogs name={dialog} editor={editor} setup={setup} setSetup={setSetup} pages={pages} close={() => { setDialog(null); editor.commands.focus() }} />}
      {question && <Modal title={question.title} close={() => question.done('cancel')} buttons={<><button autoFocus className="primary" onClick={() => question.done('yes')}>{question.yes}</button>
        {question.no && <><button onClick={() => question.done('no')}>{question.no}</button><button onClick={() => question.done('cancel')}>Cancel</button></>}</>}><p>{question.text}</p></Modal>}
      <div className={`toast${toast ? ' on' : ''}`} role="status">{toast}</div>
    </div>
  )
}

function TitleBar({ title, dirty, save }: { title: string; dirty: boolean; save: () => void }) {
  const win = async (f: 'minimize' | 'toggleMaximize' | 'close') => (await import('@tauri-apps/api/window')).getCurrentWindow()[f]()
  return (
    <div className="title" data-tauri-drag-region>
      <span className="logo" data-tauri-drag-region>Ink Word</span>
      <button title="Save (Ctrl+S)" aria-label="Save" onClick={save}><SaveRegular /></button>
      <span className="name" data-tauri-drag-region>{title}<small data-tauri-drag-region>{dirty ? 'Not saved' : ''}</small></span>
      {isDesktop && <div className="win"><button aria-label="Minimise" onClick={() => win('minimize')}><SubtractRegular /></button><button aria-label="Maximise" onClick={() => win('toggleMaximize')}><MaximizeRegular /></button><button className="x" aria-label="Close" onClick={() => win('close')}><DismissRegular /></button></div>}
    </div>
  )
}

function Canvas({ editor, setup: s, pages, view, editHeader }: { editor: Editor; setup: PageSetup; pages: number; view: View; editHeader: () => void }) {
  const W = s.width * PX
  const H = s.height * PX
  const total = pages * (H + GAP) - GAP
  const fill = (t: string, i: number) => t.replace(/\{pages\}/g, String(pages)).replace(/\{page\}/g, String(i + 1))
  const stack = useRef<HTMLDivElement>(null)
  const onDouble = (e: React.MouseEvent) => {
    const y = ((e.clientY - stack.current!.getBoundingClientRect().top) / view.zoom) % (H + GAP)
    if (y < s.marginTop * PX || (y > H - s.marginBottom * PX && y < H)) editHeader()
  }
  const onDown = (e: React.MouseEvent) => {
    // Clicking the empty part of a page puts the cursor at the end, as people expect.
    if (!(e.target as HTMLElement).closest('.ProseMirror')) { e.preventDefault(); if (e.detail === 1 && (e.target as HTMLElement).closest('.sheet')) editor.commands.focus() }
  }
  return (
    <div className="canvas">
      <style>{`@page{size:${s.width}pt ${s.height}pt;margin:0}`}</style>
      {view.ruler && <Ruler setup={s} zoom={view.zoom} />}
      <div className="sizer" style={{ width: W * view.zoom, height: total * view.zoom, ['--h' as any]: H + 'px', ['--n' as any]: pages }}>
        <div className="stack" ref={stack} style={{ width: W, height: total, transform: `scale(${view.zoom})` }} onDoubleClick={onDouble} onMouseDown={onDown}>
          {Array.from({ length: pages }, (_, i) => (
            <div key={i} className="sheet" style={{ top: `calc(${i} * (${H}px + var(--gap)))`, height: H, background: s.pageColor || '#fff' }}>
              {s.border && <div className="page-border" />}
              {s.watermark && <svg className="watermark" width={W} height={H}><text transform={`translate(${W / 2} ${H / 2}) rotate(-45)`} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(130, (W * 1.5) / Math.max(4, s.watermark.length))}>{s.watermark}</text></svg>}
              <div className="edge" style={{ top: Math.min(36, s.marginTop / 2) * PX, left: s.marginLeft * PX, right: s.marginRight * PX, textAlign: s.headerAlign }}>{fill(s.header, i)}</div>
              <div className="edge" style={{ bottom: Math.min(36, s.marginBottom / 2) * PX, left: s.marginLeft * PX, right: s.marginRight * PX, textAlign: s.footerAlign }}>{fill(s.footer, i)}</div>
            </div>))}
          <EditorContent editor={editor} className="host" style={{ left: s.marginLeft * PX, top: s.marginTop * PX, width: W - (s.marginLeft + s.marginRight) * PX, ['--max' as any]: metrics.current.contentHeight - 12 + 'px' }} />
        </div>
      </div>
    </div>
  )
}

function Ruler({ setup: s, zoom }: { setup: PageSetup; zoom: number }) {
  const cm = (28.3465 * PX) * zoom
  const left = s.marginLeft * PX * zoom
  const width = s.width * PX * zoom
  const marks = []
  for (let i = -Math.floor(left / cm); left + i * cm < width; i++) marks.push(i)
  return (
    <div className="ruler" aria-hidden style={{ width }}>
      <div style={{ left, right: s.marginRight * PX * zoom }} />
      {marks.map((i) => <span key={i} style={{ left: left + i * cm }}>{i ? Math.abs(i) : ''}</span>)}
    </div>
  )
}

function Status({ editor, pages, view, setView, count }: { editor: Editor; pages: number; view: View; setView: (v: Partial<View>) => void; count: () => void }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { from, to, empty, head } = e.state.selection
      return { page: pageAt(e.state, head), sel: empty ? 0 : countText(e.state.doc.textBetween(from, to, '\n', ' ')).words }
    },
  })
  // Counting every word of a long document on each key press is slow on old computers, so it trails the typing.
  const [words, setWords] = useState(0)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const run = () => { timer = undefined; const d = editor.state.doc; setWords(countText(d.textBetween(0, d.content.size, '\n', ' ')).words) }
    const later = () => { if (timer === undefined) timer = setTimeout(run, 400) }
    run()
    editor.on('update', later)
    return () => { editor.off('update', later); clearTimeout(timer) }
  }, [editor])
  const zoom = (z: number) => setView({ zoom: Math.min(3, Math.max(0.3, Math.round(z * 10) / 10)) })
  return (
    <div className="status">
      <span>Page {Math.min(s.page, pages)} of {pages}</span>
      <button onClick={count}>{s.sel ? `${s.sel} of ${words}` : words} words</button>
      <span className="grow" />
      {view.focus && <button onClick={() => setView({ focus: false })}>Exit focus (Esc)</button>}
      <button aria-label="Zoom out" onClick={() => zoom(view.zoom - 0.1)}>−</button>
      <input aria-label="Zoom" type="range" min={0.3} max={3} step={0.1} value={view.zoom} onChange={(e) => zoom(Number(e.target.value))} />
      <button aria-label="Zoom in" onClick={() => zoom(view.zoom + 0.1)}>+</button>
      <button className="pct" title="Reset to 100%" onClick={() => zoom(1)}>{Math.round(view.zoom * 100)}%</button>
    </div>
  )
}
