import type { Editor } from '@tiptap/core'
import { styleOfNode } from '../model'
import { insertImageFiles } from './images'
import { fontSizeOf, type TocEntry } from './extensions'
import { pageAt } from './pagination'

/** Fonts that come with Windows; only those present on this computer are offered. */
const KNOWN = ['Arial', 'Arial Black', 'Bahnschrift', 'Book Antiqua', 'Bookman Old Style', 'Calibri', 'Calibri Light', 'Cambria', 'Candara', 'Century Gothic', 'Comic Sans MS', 'Consolas', 'Constantia', 'Corbel',
  'Courier New', 'Franklin Gothic Medium', 'Garamond', 'Georgia', 'Impact', 'Kokila', 'Kruti Dev 010', 'Lucida Console', 'Mangal', 'Nirmala UI', 'Palatino Linotype', 'Segoe Print', 'Segoe Script', 'Segoe UI', 'Sylfaen', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana']
function installed() {
  const g = document.createElement('canvas').getContext('2d')
  if (!g) return KNOWN
  const width = (f: string) => { g.font = `72px ${f}`; return g.measureText('mmmwwwlliQ@#1नम').width }
  const mono = width('monospace')
  const serif = width('serif')
  const found = KNOWN.filter((f) => width(`"${f}", monospace`) !== mono || width(`"${f}", serif`) !== serif)
  return found.length ? found : KNOWN
}
// Calibri and Calibri Light are always offered: src/fonts.css supplies a look-alike when the PC has no copy.
export const FONTS = [...new Set(['Calibri', 'Calibri Light', ...installed()])].sort((a, b) => a.localeCompare(b))
export const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72]

export function resizeFont(e: Editor, dir: 1 | -1) {
  const { parent } = e.state.selection.$from
  const now = fontSizeOf(e, styleOfNode({ type: parent.type.name, attrs: parent.attrs }).size)
  const next = dir > 0 ? FONT_SIZES.find((s) => s > now) ?? now + 10 : [...FONT_SIZES].reverse().find((s) => s < now) ?? Math.max(1, now - 1)
  e.chain().focus().setFontSize(next + 'pt').run()
}

export type Case = 'sentence' | 'lower' | 'upper' | 'title' | 'toggle'
/** Works on the selection, or on the word at the cursor. */
export function changeCase(e: Editor, kind: Case) {
  let { from, to } = e.state.selection
  if (from === to) {
    const $p = e.state.selection.$from
    const t = $p.parent.textBetween(0, $p.parent.content.size, undefined, '￼')
    const word = /[\p{L}\p{M}\p{N}'_]/u
    let a = $p.parentOffset
    let b = a
    while (a > 0 && word.test(t[a - 1])) a--
    while (b < t.length && word.test(t[b])) b++
    from = $p.start() + a
    to = $p.start() + b
  }
  const tr = e.state.tr
  let fresh = true // at the start of a sentence
  let prev = ' '
  e.state.doc.nodesBetween(from, to, (n, pos) => {
    if (n.isTextblock) { fresh = true; prev = ' ' }
    if (!n.isText) return
    const a = Math.max(from, pos)
    const b = Math.min(to, pos + n.nodeSize)
    let out = ''
    for (const ch of n.text!.slice(a - pos, b - pos)) {
      const up = ch.toUpperCase()
      const low = ch.toLowerCase()
      let next = ch
      if (kind === 'upper') next = up
      else if (kind === 'lower') next = low
      else if (kind === 'toggle') next = ch === up ? low : up
      else if (kind === 'title') next = /[\s\-("“]/.test(prev) ? up : low
      else {
        next = fresh ? up : low
        if (/\p{L}/u.test(ch)) fresh = false
        else if (/[.!?]/.test(ch)) fresh = true
      }
      // Letters such as ß change length; leaving them keeps positions valid.
      out += next.length === ch.length ? next : ch
      prev = ch
    }
    tr.replaceWith(a, b, e.schema.text(out, n.marks))
  })
  const { anchor, head } = e.state.selection
  tr.setSelection((e.state.selection.constructor as any).create(tr.doc, anchor, head))
  e.view.dispatch(tr)
  e.commands.focus()
}

export async function paste(e: Editor) {
  e.commands.focus()
  try {
    for (const item of await navigator.clipboard.read()) {
      if (item.types.includes('text/html')) return void e.view.pasteHTML(await (await item.getType('text/html')).text())
      if (item.types.includes('text/plain')) return void e.view.pasteText(await (await item.getType('text/plain')).text())
      const img = item.types.find((t) => t.startsWith('image/'))
      if (img) return void insertImageFiles(e, [await item.getType(img)])
    }
  } catch {
    alert('Please press Ctrl+V to paste.')
  }
}

export function headings(e: Editor) {
  const out: (TocEntry & { pos: number })[] = []
  e.state.doc.descendants((n, pos) => {
    if (n.type.name === 'heading' && n.textContent.trim()) out.push({ level: n.attrs.level, text: n.textContent.trim(), page: pageAt(e.state, pos), pos })
    return !n.isTextblock
  })
  return out
}

/** Inserts or refreshes the contents. The table itself can push headings down, so numbers settle after layout. */
export function insertToc(e: Editor, updateOnly: boolean) {
  const entries = () => headings(e).filter((h) => h.level <= 3).map(({ level, text, page }) => ({ level, text, page }))
  const refresh = () => {
    if (e.isDestroyed) return false
    const tr = e.state.tr
    let found = false
    e.state.doc.descendants((n, pos) => {
      if (n.type.name !== 'toc') return !n.isTextblock
      found = true
      const next = entries()
      if (JSON.stringify(next) !== JSON.stringify(n.attrs.entries)) tr.setNodeMarkup(pos, undefined, { entries: next })
      return false
    })
    if (tr.docChanged) e.view.dispatch(tr)
    return found
  }
  if (!entries().length) return alert('First give your titles a Heading style on the Home tab. The table of contents is built from them.')
  if (!refresh()) {
    if (updateOnly) return alert('This document has no table of contents yet.')
    e.chain().focus().insertContent({ type: 'toc', attrs: { entries: entries() } }).run()
  }
  setTimeout(refresh, 300)
  setTimeout(refresh, 700)
}

/** Starts or stops reading; returns whether it is now reading. Uses the voices installed in Windows. */
export function readAloud(e: Editor, ended: () => void): boolean {
  const s = window.speechSynthesis
  if (!s) { alert('Reading aloud is not available on this computer.'); return false }
  if (s.speaking) { s.cancel(); return false }
  const { from, to, empty } = e.state.selection
  const text = e.state.doc.textBetween(empty ? 0 : from, empty ? e.state.doc.content.size : to, '\n', ' ').trim()
  if (!text) return false
  // Short pieces: long single utterances stop part-way in Chromium.
  const parts = text.match(/[^.!?\n।]+[.!?\n।]*/g) ?? [text]
  parts.forEach((t, i) => {
    const u = new SpeechSynthesisUtterance(t)
    if (/[ऀ-ॿ]/.test(t)) u.lang = 'hi-IN'
    if (i === parts.length - 1) u.onend = ended
    u.onerror = ended
    s.speak(u)
  })
  return true
}

export function countText(text: string) {
  return { words: text.split(/\s+/).filter(Boolean).length, chars: text.replace(/\n/g, '').length, noSpaces: text.replace(/\s/g, '').length }
}
