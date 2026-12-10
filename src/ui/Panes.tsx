import { useEffect, useState, type ReactNode } from 'react'
import { useEditorState, type Editor } from '@tiptap/react'
import { ArrowDownRegular, ArrowLeftRegular, ArrowUpRegular, CheckmarkCircleFilled, CircleRegular, DismissRegular } from '@fluentui/react-icons'
import type { PageSetup } from '../model'
import { headings } from '../editor/actions'
import { gotoMatch, replaceAll, replaceOne, searchState, setQuery } from '../editor/search'
import { finish, finished, LESSONS, type Lesson } from '../learn/lessons'

const Frame = ({ title, close, children }: { title: string; close: () => void; children: ReactNode }) => (
  <aside className="pane" aria-label={title}><header><h2>{title}</h2><button className="btn" aria-label="Close pane" onClick={close}><DismissRegular /></button></header><div className="pane-body">{children}</div></aside>
)

export function FindPane({ editor: e, close }: { editor: Editor; close: () => void }) {
  const { from, to } = e.state.selection
  const [q, setQ] = useState({ text: to - from < 60 ? e.state.doc.textBetween(from, to, ' ') : '', matchCase: false, wholeWord: false })
  const [by, setBy] = useState('')
  const [note, setNote] = useState('')
  const s = useEditorState({ editor: e, selector: ({ editor }) => ({ n: searchState(editor).matches.length, i: searchState(editor).index }) })
  useEffect(() => { setQuery(e, q); setNote(''); document.querySelector('.hit-now')?.scrollIntoView({ block: 'center' }) }, [e, q])
  useEffect(() => () => { if (!e.isDestroyed) setQuery(e, null) }, [e])
  return (
    <Frame title="Find and Replace" close={close}>
      <label className="field">Find<input autoFocus value={q.text} onChange={(x) => setQ({ ...q, text: x.target.value })} onKeyDown={(x) => { if (x.key === 'Enter') gotoMatch(e, x.shiftKey ? -1 : 1); if (x.key === 'Escape') close() }} /></label>
      <div className="line"><span className="grow">{q.text ? (s.n ? `${s.i + 1} of ${s.n}` : 'No results') : ''}</span>
        <button className="btn" aria-label="Previous" disabled={!s.n} onClick={() => gotoMatch(e, -1)}><ArrowUpRegular /></button><button className="btn" aria-label="Next" disabled={!s.n} onClick={() => gotoMatch(e, 1)}><ArrowDownRegular /></button></div>
      <label className="check"><input type="checkbox" checked={q.matchCase} onChange={(x) => setQ({ ...q, matchCase: x.target.checked })} /> Match case</label>
      <label className="check"><input type="checkbox" checked={q.wholeWord} onChange={(x) => setQ({ ...q, wholeWord: x.target.checked })} /> Whole words only</label>
      <label className="field">Replace with<input id="replace-with" value={by} onChange={(x) => setBy(x.target.value)} onKeyDown={(x) => x.key === 'Enter' && replaceOne(e, by)} /></label>
      <div className="line"><button disabled={!s.n} onClick={() => replaceOne(e, by)}>Replace</button><button disabled={!s.n} onClick={() => { const n = replaceAll(e, by); setNote(`Replaced ${n}.`) }}>Replace All</button></div>
      <p className="note" role="status">{note}</p>
    </Frame>
  )
}

export function NavPane({ editor: e, close }: { editor: Editor; close: () => void }) {
  const list = useEditorState({ editor: e, selector: ({ editor }) => headings(editor) })
  const go = (pos: number) => {
    e.chain().focus(pos + 1, { scrollIntoView: false }).run()
    ;(e.view.nodeDOM(pos) as HTMLElement)?.scrollIntoView({ block: 'start' })
  }
  return (
    <Frame title="Navigation" close={close}>
      {list.length ? list.map((h) => <button key={h.pos} className="nav-item" style={{ paddingLeft: 8 + (h.level - 1) * 14 }} onClick={() => go(h.pos)}><span>{h.text}</span><small>{h.page}</small></button>)
        : <p className="note">Headings in your document appear here. Give a title a Heading style on the Home tab.</p>}
    </Frame>
  )
}

interface LearnProps { editor: Editor; setup: PageSetup; lesson: string | null; start: (l: Lesson) => void; leave: () => void; close: () => void }
export function LearnPane({ editor: e, setup, lesson, start, leave, close }: LearnProps) {
  const doc = useEditorState({ editor: e, selector: ({ editor }) => (lesson ? editor.getJSON() : null) })
  const [hint, setHint] = useState<number | null>(null)
  const l = LESSONS.find((x) => x.id === lesson)
  const done = l && doc ? l.steps.map((s) => s.done({ doc, setup })) : []
  const all = !!l && done.length > 0 && done.every(Boolean)
  useEffect(() => { if (all) finish(l!.id) }, [all])
  useEffect(() => setHint(null), [lesson])
  if (!l) {
    const got = finished()
    return (
      <Frame title="Learn" close={close}>
        <p className="note">Pick a lesson. Each step is ticked when you get it right.</p>
        {LESSONS.map((x) => <button key={x.id} className="lesson" onClick={() => start(x)}><b>{x.title}</b>{got.includes(x.id) && <CheckmarkCircleFilled className="ok" aria-label="Finished" />}<span>{x.about}</span></button>)}
      </Frame>
    )
  }
  const now = done.indexOf(false)
  const next = LESSONS[LESSONS.indexOf(l) + 1]
  return (
    <Frame title="Learn" close={close}>
      <button className="back" onClick={leave}><ArrowLeftRegular /> All lessons</button>
      <h3>{l.title}</h3>
      <ol className="steps">{l.steps.map((s, i) => (
        <li key={i} className={done[i] ? 'done' : i === now ? 'now' : ''}>
          {done[i] ? <CheckmarkCircleFilled className="ok" aria-label="Done" /> : <CircleRegular aria-label="To do" />}
          <div>{s.do}{!done[i] && (hint === i ? <p className="note">{s.hint}</p> : <button className="hint" onClick={() => setHint(i)}>Show me how</button>)}</div>
        </li>))}</ol>
      <div role="status">{all && <div className="well-done"><b>Lesson complete.</b>{next ? <button className="primary" onClick={() => start(next)}>Next lesson</button> : <p>You have finished every lesson.</p>}</div>}</div>
    </Frame>
  )
}
