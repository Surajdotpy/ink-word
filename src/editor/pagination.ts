import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import type { Node as PMNode } from '@tiptap/pm/model'

/**
 * Splits the continuous editor into pages. The document itself has no page structure: we measure the
 * natural flow with spacers hidden, work out where each page ends, and insert spacer decorations that
 * push the next line, block or table row to the top of the following page.
 */
interface PageMetrics { pageHeight: number; contentHeight: number; gap: number; zoom: number }
type Kind = 'block' | 'inline' | 'row'
interface Break { pos: number; kind: Kind; height: number; page: number }
interface S { breaks: Break[]; decos: DecorationSet }

const pageKey = new PluginKey<S>('pagination')

function spacer(b: Break, gap: number) {
  const el = document.createElement(b.kind === 'row' ? 'tr' : b.kind === 'inline' ? 'span' : 'div')
  let sized: HTMLElement = el
  if (b.kind === 'row') {
    const td = document.createElement('td')
    td.colSpan = 100
    el.append(td)
    sized = td
  }
  el.className = 'page-spacer ' + b.kind
  el.dataset.page = String(b.page)
  // --gap is the grey space between sheets; it is zero when printing.
  sized.style.height = `calc(${(b.height - gap).toFixed(2)}px + var(--gap))`
  return el
}

const toDecos = (doc: PMNode, breaks: Break[], gap: number) =>
  DecorationSet.create(doc, breaks.map((b) =>
    Decoration.widget(b.pos, () => spacer(b, gap), { side: -1, ignoreSelection: true, key: `${b.kind}:${b.page}:${b.height.toFixed(1)}` })))

interface Leaf { node: Node; rects: DOMRect[] }

function leavesOf(dom: HTMLElement): Leaf[] {
  const out: Leaf[] = []
  const walk = document.createTreeWalker(dom, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (n) => {
    if (!(n instanceof HTMLElement)) return NodeFilter.FILTER_ACCEPT
    if (n.classList.contains('page-spacer')) return NodeFilter.FILTER_REJECT
    return n.classList.contains('ink-image') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
  })
  while (walk.nextNode()) {
    const n = walk.currentNode
    if (n instanceof HTMLElement) out.push({ node: n, rects: [n.getBoundingClientRect()] })
    else {
      const r = document.createRange()
      r.selectNodeContents(n)
      out.push({ node: n, rects: [...r.getClientRects()].filter((x) => x.height > 0) })
    }
  }
  return out
}

function linesOf(leaves: Leaf[]) {
  const lines: { top: number; bottom: number }[] = []
  for (const r of leaves.flatMap((l) => l.rects)) {
    const last = lines[lines.length - 1]
    if (last && ((r.top + r.bottom) / 2 < last.bottom || r.top < (last.top + last.bottom) / 2)) {
      last.top = Math.min(last.top, r.top)
      last.bottom = Math.max(last.bottom, r.bottom)
    } else lines.push({ top: r.top, bottom: r.bottom })
  }
  return lines
}

/** Document position of the first character on the line that starts at screen height `top`. */
function posOfLine(view: EditorView, leaves: Leaf[], top: number): number | null {
  const below = (r?: DOMRect) => !!r && (r.top + r.bottom) / 2 > top
  for (const { node, rects } of leaves) {
    if (!rects.some(below)) continue
    if (node instanceof HTMLElement) return view.posAtDOM(node.parentNode!, [...node.parentNode!.childNodes].indexOf(node))
    const r = document.createRange()
    let lo = 0
    let hi = node.textContent!.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      r.setStart(node, mid)
      r.setEnd(node, mid + 1)
      const all = r.getClientRects()
      if (below(all[all.length - 1])) hi = mid
      else lo = mid + 1
    }
    return view.posAtDOM(node, lo)
  }
  return null
}

/** The outermost position that still comes right before `pos`, so list bullets move with their text. */
function placeBefore(doc: PMNode, pos: number): { pos: number; kind: Kind } {
  let $p = doc.resolve(pos)
  while ($p.depth > 0 && $p.index() === 0) {
    pos = $p.before()
    $p = doc.resolve(pos)
  }
  return { pos, kind: $p.parent.type.name === 'table' ? 'row' : 'block' }
}

function compute(view: EditorView, m: PageMetrics): { breaks: Break[]; pages: number } {
  const root = view.dom as HTMLElement
  const base = root.getBoundingClientRect()
  const scale = m.zoom
  const y = (v: number) => (v - base.top) / scale
  const doc = view.state.doc
  const breaks: Break[] = []
  const sheet = m.pageHeight + m.gap
  let page = 0
  let shift = 0
  const fits = (bottom: number) => bottom + shift <= page * sheet + m.contentHeight + 0.5
  const atTop = (top: number) => top + shift <= page * sheet + 1
  const push = (at: { pos: number; kind: Kind }, naturalTop: number) => {
    page++
    const height = page * sheet - (naturalTop + shift)
    shift += height
    breaks.push({ ...at, height, page })
  }
  /** Content taller than a page cannot be split; keep counting sheets beneath it. */
  const overflow = (bottom: number) => {
    while (bottom + shift > (page + 1) * sheet) page++
  }
  const whole = (pos: number, dom: HTMLElement, extra = 0) => {
    const r = dom.getBoundingClientRect()
    if (!fits(y(r.bottom) + extra) && !atTop(y(r.top))) push(placeBefore(doc, pos), y(r.top))
    overflow(y(r.bottom))
  }

  doc.descendants((node, pos) => {
    if (node.type.name === 'table') {
      node.forEach((_row, off) => {
        const dom = view.nodeDOM(pos + 1 + off)
        if (dom instanceof HTMLElement) whole(pos + 1 + off, dom)
      })
      return false
    }
    if (!node.isTextblock && !node.isAtom) return true
    const dom = view.nodeDOM(pos)
    if (!(dom instanceof HTMLElement)) return false
    if (node.type.name === 'pageBreak') {
      push({ pos: pos + node.nodeSize, kind: 'block' }, y(dom.getBoundingClientRect().bottom))
      return false
    }
    // A heading needs room for the first lines that follow it as well.
    if (!node.isTextblock || node.type.name === 'heading') {
      whole(pos, dom, node.isTextblock ? 36 : 0)
      return false
    }
    const box = dom.getBoundingClientRect()
    const after = parseFloat(getComputedStyle(dom).paddingBottom) || 0
    if (fits(y(box.bottom) - after)) return false

    const leaves = leavesOf(dom)
    const lines = linesOf(leaves)
    if (lines.length < 2) {
      whole(pos, dom, -after)
      return false
    }
    let first = 0 // first line on the current page
    let i = 0
    while (i < lines.length) {
      if (fits(y(lines[i].bottom))) { i++; continue }
      let at = i
      if (at === lines.length - 1 && at - first >= 3) at-- // do not strand the last line
      if (at === 1 && first === 0) at = 0 // do not strand the first line
      if (at === 0) {
        if (!atTop(y(box.top))) { push(placeBefore(doc, pos), y(box.top)); i = 0; continue }
        at = i
      }
      if (at === first) { overflow(y(lines[i].bottom)); i++; continue }
      const edge = (lines[at - 1].bottom + lines[at].top) / 2
      const p = posOfLine(view, leaves, edge)
      if (p === null) break
      push({ pos: p, kind: 'inline' }, y(edge))
      first = at
      i = at
    }
    return false
  })
  return { breaks, pages: page + 1 }
}

const same = (a: Break[], b: Break[]) =>
  a.length === b.length && a.every((x, i) => x.pos === b[i].pos && x.kind === b[i].kind && x.page === b[i].page && Math.abs(x.height - b[i].height) < 0.6)

/** Removes sub-pixel drift so that every page starts exactly where its sheet does. */
function settle(view: EditorView, m: PageMetrics) {
  const root = view.dom as HTMLElement
  const base = root.getBoundingClientRect()
  const scale = m.zoom
  const els = [...root.querySelectorAll<HTMLElement>('.page-spacer')]
  const errors = els.map((el) => (el.getBoundingClientRect().bottom - base.top) / scale - Number(el.dataset.page) * (m.pageHeight + m.gap))
  els.forEach((el, i) => {
    const d = errors[i] - (i ? errors[i - 1] : 0)
    if (Math.abs(d) < 0.05 || Math.abs(d) > 40) return
    const t = (el.classList.contains('row') ? el.firstElementChild : el) as HTMLElement
    t.style.height = `calc(${(parseFloat(t.style.height.replace('calc(', '')) - d).toFixed(2)}px + var(--gap))`
  })
}

/** Heights of text blocks as last laid out. */
const heights = new WeakMap<Element, number>()
const heightOf = (dom: HTMLElement) => dom.getBoundingClientRect().height / metrics.current.zoom

function remember(view: EditorView) {
  view.state.doc.descendants((n, pos) => {
    if (!n.isTextblock) return true
    const dom = view.nodeDOM(pos)
    if (dom instanceof HTMLElement) heights.set(dom, heightOf(dom))
    return false
  })
}

/**
 * True when the edit only touched text inside one block and left that block the same height.
 * Such a keystroke cannot move a page break, so the whole document need not be measured again.
 */
function flowUnchanged(view: EditorView, prev: EditorState) {
  const a = prev.doc
  const b = view.state.doc
  const start = a.content.findDiffStart(b.content)
  if (start === null) return true
  const end = a.content.findDiffEnd(b.content)
  if (!end) return false
  const overlap = start - Math.min(end.a, end.b)
  const $s = b.resolve(start)
  const $e = b.resolve(end.b + Math.max(0, overlap))
  if (!$s.parent.isTextblock || $s.start() !== $e.start() || a.childCount !== b.childCount) return false
  const dom = view.nodeDOM($s.before())
  const was = dom instanceof HTMLElement ? heights.get(dom) : undefined
  return was !== undefined && Math.abs(heightOf(dom as HTMLElement) - was) < 0.5
}

/** Shared with the page view. Extension options are copied on configure, so these live outside them. */
export const metrics: { current: PageMetrics; onLayout: (pages: number) => void } = {
  current: { pageHeight: 1122, contentHeight: 930, gap: 24, zoom: 1 },
  onLayout: () => {},
}

export const Pagination = Extension.create({
  name: 'pagination',
  addProseMirrorPlugins() {
    return [
      new Plugin<S>({
        key: pageKey,
        state: {
          init: () => ({ breaks: [], decos: DecorationSet.empty }),
          apply(tr, s) {
            const next = tr.getMeta(pageKey) as Break[] | undefined
            if (next) return { breaks: next, decos: toDecos(tr.doc, next, metrics.current.gap) }
            if (!tr.docChanged) return s
            return { breaks: s.breaks.map((b) => ({ ...b, pos: tr.mapping.map(b.pos, -1) })), decos: s.decos.map(tr.mapping, tr.doc) }
          },
        },
        props: { decorations: (state) => pageKey.getState(state)!.decos },
        view(view) {
          let timer: ReturnType<typeof setTimeout> | undefined
          let cost = 0
          const schedule = () => {
            if (timer === undefined) timer = setTimeout(layout, cost > 25 ? 200 : 0)
          }
          const layout = () => {
            timer = undefined
            if (view.isDestroyed) return
            // Changing the DOM mid-composition would break Hindi and other IME typing.
            if (view.composing) { timer = setTimeout(layout, 300); return }
            const host = view.dom.parentElement
            if (!host || !(view.dom as HTMLElement).offsetWidth) return
            const t0 = performance.now()
            let res: ReturnType<typeof compute>
            host.classList.add('measuring')
            try { res = compute(view, metrics.current) } finally { host.classList.remove('measuring') }
            if (!same(res.breaks, pageKey.getState(view.state)!.breaks))
              view.dispatch(view.state.tr.setMeta(pageKey, res.breaks).setMeta('addToHistory', false))
            settle(view, metrics.current)
            remember(view)
            cost = performance.now() - t0
            metrics.onLayout(res.pages)
          }
          const onLoad = (e: Event) => { if (e.target instanceof HTMLImageElement) schedule() }
          view.dom.addEventListener('load', onLoad, true)
          window.addEventListener('ink-relayout', schedule)
          void document.fonts?.ready.then(schedule)
          schedule()
          return {
            update: (_v, prev) => { if (prev.doc !== view.state.doc && !flowUnchanged(view, prev)) schedule() },
            destroy: () => {
              clearTimeout(timer)
              view.dom.removeEventListener('load', onLoad, true)
              window.removeEventListener('ink-relayout', schedule)
            },
          }
        },
      }),
    ]
  },
})

export const relayout = () => { window.dispatchEvent(new Event('ink-relayout')) }

export function pageAt(state: EditorState, pos: number) {
  let page = 0
  for (const b of pageKey.getState(state)?.breaks ?? []) if (b.pos <= pos) page = b.page
  return page + 1
}
