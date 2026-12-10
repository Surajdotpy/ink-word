import { Extension, type Editor } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Node } from '@tiptap/pm/model'

export interface Query { text: string; matchCase: boolean; wholeWord: boolean }
interface Match { from: number; to: number }
interface S { q: Query; matches: Match[]; index: number }
const key = new PluginKey<S>('search')
const none: Query = { text: '', matchCase: false, wholeWord: false }

function findMatches(doc: Node, q: Query): Match[] {
  const out: Match[] = []
  if (!q.text) return out
  const esc = q.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(q.wholeWord ? `(?<![\\p{L}\\p{N}_])${esc}(?![\\p{L}\\p{N}_])` : esc, q.matchCase ? 'gu' : 'giu')
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return true
    const text = n.textBetween(0, n.content.size, undefined, '￼')
    for (const m of text.matchAll(re)) out.push({ from: pos + 1 + m.index, to: pos + 1 + m.index + m[0].length })
    return false
  })
  return out
}

export const Search = Extension.create({
  name: 'search',
  addProseMirrorPlugins: () => [
    new Plugin<S>({
      key,
      state: {
        init: () => ({ q: none, matches: [], index: 0 }),
        apply(tr, s) {
          const m = tr.getMeta(key) as Partial<S> | undefined
          if (!m && !tr.docChanged) return s
          const q = m?.q ?? s.q
          const matches = tr.docChanged || m?.q ? findMatches(tr.doc, q) : s.matches
          return { q, matches, index: Math.min(m?.index ?? s.index, Math.max(0, matches.length - 1)) }
        },
      },
      props: {
        decorations(state) {
          const s = key.getState(state)!
          if (!s.matches.length) return null
          return DecorationSet.create(state.doc, s.matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === s.index ? 'hit hit-now' : 'hit' })))
        },
      },
    }),
  ],
})

export const searchState = (e: Editor) => key.getState(e.state)!

export function setQuery(e: Editor, q: Query | null) {
  const at = findMatches(e.state.doc, q ?? none).findIndex((m) => m.from >= e.state.selection.from)
  e.view.dispatch(e.state.tr.setMeta(key, { q: q ?? none, index: Math.max(0, at) }))
}

export function gotoMatch(e: Editor, dir: 0 | 1 | -1) {
  const s = searchState(e)
  if (!s.matches.length) return
  const index = (s.index + dir + s.matches.length) % s.matches.length
  const m = s.matches[index]
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, m.from, m.to)).setMeta(key, { index }))
  document.querySelector('.hit-now')?.scrollIntoView({ block: 'center' })
}

function swap(tr: Transaction, e: Editor, m: Match, text: string) {
  if (text) tr.replaceWith(m.from, m.to, e.schema.text(text, e.state.doc.resolve(m.from + 1).marks()))
  else tr.delete(m.from, m.to)
}
export function replaceOne(e: Editor, text: string) {
  const s = searchState(e)
  const m = s.matches[s.index]
  if (!m) return
  const tr = e.state.tr
  swap(tr, e, m, text)
  e.view.dispatch(tr)
  // The replacement may itself contain the search text: continue after it.
  const next = searchState(e).matches.findIndex((x) => x.from >= m.from + text.length)
  e.view.dispatch(e.state.tr.setMeta(key, { index: Math.max(0, next) }))
  gotoMatch(e, 0)
}
export function replaceAll(e: Editor, text: string) {
  const { matches } = searchState(e)
  const tr = e.state.tr
  for (const m of [...matches].reverse()) swap(tr, e, m, text)
  e.view.dispatch(tr)
  return matches.length
}
