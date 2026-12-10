import JSZip from 'jszip'
import type { JSONContent } from '@tiptap/core'
import { DEFAULT_SETUP, STYLES, styleById, type Align, type InkDoc, type PageSetup, type StyleDef } from '../model'
import { BULLETS, HIGHLIGHTS, NUMBERS } from './shared'

/** Reads .docx into our model. `lost` names the things in the file that we cannot represent. */
export interface Imported { doc: InkDoc; lost: string[] }

interface RP { font?: string; size?: number; color?: string; b?: boolean; i?: boolean; u?: boolean; strike?: boolean; vert?: string; hl?: string | null; caps?: boolean; hidden?: boolean }
interface PP {
  jc?: string; left?: number; first?: number; before?: number; after?: number; line?: number; exact?: boolean
  contextual?: boolean; numId?: string; ilvl?: number; pageBreak?: boolean; rule?: boolean
}
interface RawStyle { name: string; basedOn?: string; r: RP; p: PP }
interface Item { node: JSONContent; numId: string; ilvl: number; more: JSONContent[] }
type Block = JSONContent | { item: Item }

const kids = (el: Element | null | undefined, name?: string) => [...(el?.children ?? [])].filter((c) => !name || c.localName === name)
const kid = (el: Element | null | undefined, name: string) => kids(el, name)[0] as Element | undefined
const attr = (el: Element | null | undefined, name: string) => {
  if (!el) return null
  for (const a of el.attributes) if (a.localName === name) return a.value
  return null
}
const val = (el: Element | null | undefined, name: string) => attr(kid(el, name), 'val')
const all = (el: Element | null | undefined, name: string): Element[] => (el ? [...el.getElementsByTagNameNS('*', name)] : [])
const on = (el: Element | undefined) => (el ? !['0', 'false', 'off', 'none'].includes(attr(el, 'val') ?? '1') : undefined)
const num = (v: string | null) => (v === null || v === '' || Number.isNaN(Number(v)) ? undefined : Number(v))
const pt = (v: string | null) => { const n = num(v); return n === undefined ? undefined : n / 20 }
const compact = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
const near = (a: number, b: number, d = 0.3) => Math.abs(a - b) < d

const MIME: Record<string, string> = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', bmp: 'bmp', webp: 'webp', svg: 'svg+xml' }

class Reader {
  lost = new Set<string>()
  styles: Record<string, RawStyle> = {}
  base: { r: RP; p: PP } = { r: {}, p: {} }
  defaultStyle = ''
  theme: Record<string, string> = {}
  levels: Record<string, Record<number, { fmt: string; text: string; start: number; left?: number }>> = {}
  rels: Record<string, string> = {}
  counters: Record<string, number> = {}
  constructor(private zip: JSZip) {}

  async xml(path: string) {
    const f = this.zip.file(path)
    if (!f) return null
    const d = new DOMParser().parseFromString(await f.async('string'), 'application/xml')
    if (d.getElementsByTagName('parsererror').length) throw new Error('This file is damaged and cannot be opened.')
    return d.documentElement
  }

  rPr(el?: Element): RP {
    if (!el) return {}
    const f = kid(el, 'rFonts')
    const themed = attr(f, 'asciiTheme') ?? attr(f, 'hAnsiTheme')
    const color = val(el, 'color')
    const hl = val(el, 'highlight')
    const fill = attr(kid(el, 'shd'), 'fill')
    const size = num(val(el, 'sz'))
    const u = val(el, 'u')
    return compact<RP>({
      font: (themed ? this.theme[themed.slice(0, 5)] : undefined) ?? attr(f, 'ascii') ?? attr(f, 'hAnsi') ?? undefined,
      size: size === undefined ? undefined : size / 2,
      color: color ? (/^[0-9a-f]{6}$/i.test(color) ? '#' + color.toLowerCase() : '#000000') : undefined,
      b: on(kid(el, 'b')), i: on(kid(el, 'i')), strike: on(kid(el, 'strike')) ?? on(kid(el, 'dstrike')), caps: on(kid(el, 'caps')), hidden: on(kid(el, 'vanish')),
      u: u ? u !== 'none' : undefined,
      vert: val(el, 'vertAlign') ?? undefined,
      hl: hl ? HIGHLIGHTS[hl] ?? null : fill && /^[0-9a-f]{6}$/i.test(fill) ? '#' + fill.toLowerCase() : undefined,
    })
  }

  pPr(el?: Element): PP {
    if (!el) return {}
    const sp = kid(el, 'spacing')
    const ind = kid(el, 'ind')
    const np = kid(el, 'numPr')
    const hanging = pt(attr(ind, 'hanging'))
    const line = num(attr(sp, 'line'))
    const exact = ['exact', 'atLeast'].includes(attr(sp, 'lineRule') ?? '')
    return compact<PP>({
      jc: val(el, 'jc') ?? undefined,
      left: pt(attr(ind, 'left') ?? attr(ind, 'start')),
      first: hanging ? -hanging : pt(attr(ind, 'firstLine')),
      before: pt(attr(sp, 'before')), after: pt(attr(sp, 'after')),
      line: line === undefined ? undefined : exact ? line / 20 : line / 240,
      exact: line === undefined ? undefined : exact,
      contextual: on(kid(el, 'contextualSpacing')),
      numId: np ? val(np, 'numId') ?? undefined : undefined,
      ilvl: np ? num(val(np, 'ilvl')) : undefined,
      pageBreak: on(kid(el, 'pageBreakBefore')),
      rule: kid(kid(el, 'pBdr'), 'bottom') ? true : undefined,
    })
  }

  async load() {
    const theme = await this.xml('word/theme/theme1.xml')
    for (const k of ['major', 'minor']) {
      const face = attr(kid(all(theme, k + 'Font')[0], 'latin'), 'typeface')
      if (face) this.theme[k] = face
    }
    const styles = await this.xml('word/styles.xml')
    const dd = kid(styles, 'docDefaults')
    this.base = { r: this.rPr(kid(kid(dd, 'rPrDefault'), 'rPr')), p: this.pPr(kid(kid(dd, 'pPrDefault'), 'pPr')) }
    for (const s of kids(styles, 'style')) {
      const id = attr(s, 'styleId') ?? ''
      this.styles[id] = { name: val(s, 'name') ?? id, basedOn: val(s, 'basedOn') ?? undefined, r: this.rPr(kid(s, 'rPr')), p: this.pPr(kid(s, 'pPr')) }
      if (attr(s, 'type') === 'paragraph' && attr(s, 'default') === '1') this.defaultStyle = id
    }
    const numbering = await this.xml('word/numbering.xml')
    const abs: Record<string, Element> = {}
    for (const a of kids(numbering, 'abstractNum')) abs[attr(a, 'abstractNumId') ?? ''] = a
    for (const n of kids(numbering, 'num')) {
      const id = attr(n, 'numId') ?? ''
      this.levels[id] = {}
      const read = (l: Element) => {
        this.levels[id][num(attr(l, 'ilvl')) ?? 0] = { fmt: val(l, 'numFmt') ?? 'decimal', text: val(l, 'lvlText') ?? '', start: num(val(l, 'start')) ?? 1, left: this.pPr(kid(l, 'pPr')).left }
      }
      kids(abs[val(n, 'abstractNumId') ?? ''], 'lvl').forEach(read)
      for (const o of kids(n, 'lvlOverride')) {
        const i = num(attr(o, 'ilvl')) ?? 0
        const start = num(val(o, 'startOverride'))
        if (kid(o, 'lvl')) read(kid(o, 'lvl')!)
        if (start !== undefined && this.levels[id][i]) this.levels[id][i].start = start
      }
    }
    for (const r of kids(await this.xml('word/_rels/document.xml.rels'))) this.rels[attr(r, 'Id') ?? ''] = attr(r, 'Target') ?? ''
  }

  chain(id: string | null | undefined): { r: RP; p: PP; names: string[] } {
    const out: RawStyle[] = []
    for (let s = id ? this.styles[id] : undefined; s && !out.includes(s); s = s.basedOn ? this.styles[s.basedOn] : undefined) out.unshift(s)
    return { r: Object.assign({}, ...out.map((s) => s.r)), p: Object.assign({}, ...out.map((s) => s.p)), names: out.map((s) => s.name).reverse() }
  }

  /** Our own style that a .docx style, or the nearest one it is based on, corresponds to. */
  known(names: string[]): StyleDef {
    for (const n of names) {
      const level = /^heading (\d)$/i.exec(n)?.[1]
      if (level) return styleById('Heading' + Math.min(4, Number(level)))
      const s = STYLES.find((x) => x.name.toLowerCase() === n.toLowerCase())
      if (s) return s
    }
    return STYLES[0]
  }

  marks(r: RP, def: StyleDef, link: string | null) {
    const m: NonNullable<JSONContent['marks']> = []
    if (r.b) m.push({ type: 'bold' })
    if (r.i && !def.italic) m.push({ type: 'italic' })
    if (r.u && !link) m.push({ type: 'underline' })
    if (r.strike) m.push({ type: 'strike' })
    if (r.vert === 'subscript' || r.vert === 'superscript') m.push({ type: r.vert })
    if (r.hl) m.push({ type: 'highlight', attrs: { color: r.hl } })
    const ts: Record<string, string> = {}
    const font = r.font ?? 'Times New Roman'
    const size = r.size ?? 10
    if (font.toLowerCase() !== def.font.toLowerCase()) ts.fontFamily = font
    if (!near(size, def.size)) ts.fontSize = size + 'pt'
    if ((r.color ?? '#000000') !== def.color && !link) ts.color = r.color ?? '#000000'
    if (Object.keys(ts).length) m.push({ type: 'textStyle', attrs: ts })
    if (link) m.push({ type: 'link', attrs: { href: link } })
    return m
  }

  async image(drawing: Element): Promise<JSONContent | null> {
    const blip = all(drawing, 'blip')[0]
    const vml = all(drawing, 'imagedata')[0]
    const target = this.rels[attr(blip, 'embed') ?? attr(vml, 'id') ?? '']
    if (!target) return null
    const path = target.startsWith('/') ? target.slice(1) : 'word/' + target.replace(/^\.\//, '')
    const mime = MIME[path.split('.').pop()!.toLowerCase()]
    const f = this.zip.file(path)
    if (!f || !mime) return null
    if (kid(drawing, 'anchor')) this.lost.add('picture position and text wrapping')
    const ext = all(drawing, 'extent')[0]
    const px = (n: string) => Math.round((num(attr(ext, n)) ?? 1905000) / 9525)
    const src = `data:image/${mime};base64,${await f.async('base64')}`
    return { type: 'image', attrs: { src, alt: attr(all(drawing, 'docPr')[0], 'descr') ?? '', width: px('cx'), height: px('cy') } }
  }

  /** Inline content, with 'PAGE' marking places where a page break splits the paragraph. */
  async inline(el: Element, pr: RP, def: StyleDef, link: string | null = null, fld = { depth: 0, code: false }): Promise<(JSONContent | 'PAGE')[]> {
    const out: (JSONContent | 'PAGE')[] = []
    for (const c of kids(el)) {
      switch (c.localName) {
        case 'hyperlink': {
          const href = this.rels[attr(c, 'id') ?? '']
          out.push(...(await this.inline(c, pr, def, href && /^(https?|mailto):/i.test(href) ? href : link, fld)))
          break
        }
        case 'ins': case 'del': case 'moveFrom': case 'moveTo':
          this.lost.add('tracked changes')
          if (c.localName === 'ins' || c.localName === 'moveTo') out.push(...(await this.inline(c, pr, def, link, fld)))
          break
        case 'smartTag': case 'sdtContent': case 'fldSimple':
          out.push(...(await this.inline(c, pr, def, link, fld)))
          break
        case 'sdt':
          out.push(...(await this.inline(kid(c, 'sdtContent') ?? c, pr, def, link, fld)))
          break
        case 'oMath': case 'oMathPara':
          this.lost.add('equations')
          break
        case 'commentRangeStart':
          this.lost.add('comments')
          break
        case 'r': {
          const own = kid(c, 'rPr')
          const r: RP = { ...pr, ...this.chain(val(own, 'rStyle')).r, ...this.rPr(own) }
          const marks = this.marks(r, def, link)
          const text = (t: string) => { if (t && !fld.code && !r.hidden) out.push({ type: 'text', text: r.caps ? t.toUpperCase() : t, marks }) }
          const draw = async (d: Element) => {
            const img = await this.image(d)
            if (img) out.push(img)
            else this.lost.add('shapes, charts or text boxes')
          }
          for (const x of kids(c)) {
            switch (x.localName) {
              case 't': text(x.textContent ?? ''); break
              case 'tab': text('\t'); break
              case 'noBreakHyphen': text('‑'); break
              case 'sym': this.lost.add('special font symbols'); break
              case 'cr': out.push({ type: 'hardBreak' }); break
              case 'br':
                if (attr(x, 'type') === 'page') out.push('PAGE')
                else if (attr(x, 'type') === 'column') this.lost.add('columns')
                else out.push({ type: 'hardBreak' })
                break
              case 'fldChar': {
                const t = attr(x, 'fldCharType')
                fld.code = t === 'begin'
                break
              }
              case 'footnoteReference': case 'endnoteReference': this.lost.add('footnotes'); break
              case 'drawing': case 'pict': case 'object': await draw(x); break
              case 'AlternateContent': await draw(kid(kid(x, 'Choice'), 'drawing') ?? x); break
            }
          }
        }
      }
    }
    return out
  }

  async paragraph(el: Element, inCell: boolean): Promise<Block[]> {
    const own = kid(el, 'pPr')
    const styleId = val(own, 'pStyle') ?? this.defaultStyle
    const st = this.chain(styleId)
    const p: PP = { ...this.base.p, ...st.p, ...this.pPr(own) }
    const r: RP = { ...this.base.r, ...st.r }
    const def = this.known(st.names)
    const isList = st.names[0]?.toLowerCase() === 'list paragraph'
    const listed = !!p.numId && p.numId !== '0' && !!this.levels[p.numId]
    if (listed && def.heading) this.lost.add('heading numbers')
    const asItem = listed && !def.heading

    const tight = inCell && def.id === 'Normal'
    const jc = { both: 'justify', distribute: 'justify', center: 'center', right: 'right', end: 'right', left: 'left', start: 'left' }[p.jc ?? 'left'] ?? 'left'
    const line = p.line === undefined ? 1 : p.exact ? p.line / ((r.size ?? 10) * 1.2) : p.line
    const after = p.contextual && (asItem || isList) ? null : p.after ?? 0
    const attrs: Record<string, any> = {
      textAlign: jc === (def.align ?? 'left') ? null : jc,
      spaceBefore: near(p.before ?? 0, def.before) ? null : p.before ?? 0,
      spaceAfter: after === null || near(after, tight || asItem ? 0 : def.after) ? null : after,
      lineSpacing: near(line, tight ? 1 : def.line, 0.02) ? null : Math.round(line * 100) / 100,
      indentLeft: asItem || near(p.left ?? 0, def.indent ?? 0) ? null : p.left ?? 0,
      firstLine: asItem || !p.first ? null : p.first,
    }
    const make = (content: JSONContent[]): JSONContent =>
      def.heading
        ? { type: 'heading', attrs: { ...attrs, level: def.heading }, content }
        : { type: 'paragraph', attrs: { ...attrs, styleName: def.id === 'Normal' ? null : def.id }, content }

    const parts: JSONContent[][] = [[]]
    for (const c of await this.inline(el, r, def)) {
      if (c === 'PAGE') parts.push([])
      else parts[parts.length - 1].push(c)
    }
    const out: Block[] = []
    if (p.pageBreak && !inCell) out.push({ type: 'pageBreak' })
    if (p.rule && parts.length === 1 && !parts[0].length) return [...out, { type: 'horizontalRule' }]
    if (parts.length > 1 && parts.every((x) => !x.length)) {
      out.push(...parts.slice(1).map(() => ({ type: 'pageBreak' })))
    } else {
      parts.forEach((content, i) => {
        if (i) out.push({ type: 'pageBreak' })
        if (i && i === parts.length - 1 && !content.length) return
        if (i === 0 && parts.length > 1 && !content.length) return
        const node = make(content)
        if (asItem && i === 0) out.push({ item: { node, numId: p.numId!, ilvl: p.ilvl ?? 0, more: [] } })
        else out.push(isList && !listed ? { ...node, cont: true } as JSONContent : node)
      })
    }
    const sect = kid(own, 'sectPr')
    if (sect) {
      this.lost.add('section settings')
      if (val(sect, 'type') !== 'continuous') out.push({ type: 'pageBreak' })
    }
    return out
  }

  async blocks(el: Element, inCell = false): Promise<JSONContent[]> {
    return this.group(await this.flat(el, inCell))
  }

  async flat(el: Element, inCell: boolean): Promise<Block[]> {
    const flat: Block[] = []
    for (const c of kids(el)) {
      if (c.localName === 'p') flat.push(...(await this.paragraph(c, inCell)))
      else if (c.localName === 'tbl') flat.push(await this.table(c))
      else if (c.localName === 'sdt') {
        const body = kid(c, 'sdtContent')
        if (val(kid(kid(c, 'sdtPr'), 'docPartObj'), 'docPartGallery') === 'Table of Contents') flat.push(this.toc(body!))
        else if (body) flat.push(...(await this.flat(body, inCell)))
      } else if (c.localName === 'ins' || c.localName === 'customXml') flat.push(...(await this.flat(c, inCell)))
      else if (c.localName === 'altChunk') this.lost.add('embedded documents')
    }
    return flat
  }

  toc(body: Element): JSONContent {
    const entries = all(body, 'p').flatMap((p) => {
      const level = /^toc (\d)$/i.exec(this.styles[val(kid(p, 'pPr'), 'pStyle') ?? '']?.name ?? '')?.[1]
      if (!level) return []
      const t = all(p, 'r').flatMap((r) => kids(r)).map((x) => (x.localName === 't' ? x.textContent : x.localName === 'tab' ? '\t' : '')).join('')
      const i = t.lastIndexOf('\t')
      return [{ level: Number(level), text: (i < 0 ? t : t.slice(0, i)).replace(/\t/g, ' '), page: Number(t.slice(i + 1)) || 1 }]
    })
    return { type: 'toc', attrs: { entries } }
  }

  group(flat: Block[]): JSONContent[] {
    const out: JSONContent[] = []
    let run: Item[] = []
    const flush = () => {
      if (run.length) out.push(...this.list(run, Math.min(...run.map((i) => i.ilvl)), 0))
      run = []
    }
    for (const b of flat) {
      if ('item' in b) { run.push((b as { item: Item }).item); continue }
      const { cont, ...node } = b as JSONContent & { cont?: boolean }
      if (cont && run.length && (node.attrs?.indentLeft ?? 0) > 0) {
        // An unnumbered indented paragraph right after an item belongs to that item.
        run[run.length - 1].more.push({ ...node, attrs: { ...node.attrs, indentLeft: null } })
        continue
      }
      flush()
      out.push(node)
    }
    flush()
    return out
  }

  list(items: Item[], level: number, depth: number): JSONContent[] {
    const out: JSONContent[] = []
    let cur: JSONContent | null = null
    let curNum = ''
    for (let i = 0; i < items.length; ) {
      const it = items[i]
      if (it.ilvl > level && cur) {
        let j = i
        while (j < items.length && items[j].ilvl > level) j++
        const sub = items.slice(i, j)
        cur.content![cur.content!.length - 1].content!.push(...this.list(sub, Math.min(...sub.map((x) => x.ilvl)), depth + 1))
        i = j
        continue
      }
      if (!cur || curNum !== it.numId) {
        const l = this.levels[it.numId][it.ilvl] ?? { fmt: 'decimal', text: '', start: 1 }
        curNum = it.numId
        if (l.fmt === 'bullet') {
          const name = this.bullet(l.text)
          cur = { type: 'bulletList', attrs: { listStyle: name === ['disc', 'circle', 'square'][depth % 3] ? null : name }, content: [] }
        } else {
          const name = Object.keys(NUMBERS).find((k) => NUMBERS[k] === l.fmt) ?? 'decimal'
          const start = depth === 0 && this.counters[it.numId] ? this.counters[it.numId] + 1 : l.start
          cur = { type: 'orderedList', attrs: { listStyle: name === 'decimal' ? null : name, start }, content: [] }
          if (depth === 0) this.counters[it.numId] = start - 1
        }
        out.push(cur)
      }
      if (depth === 0 && cur.type === 'orderedList') this.counters[it.numId]++
      cur.content!.push({ type: 'listItem', content: [it.node, ...it.more] })
      i++
    }
    return out
  }

  bullet(t: string) {
    const symbol: Record<string, string> = { '': 'disc', '·': 'disc', o: 'circle', '': 'square', '': 'arrow', '': 'check', '-': 'dash', '■': 'square' }
    return symbol[t] ?? Object.keys(BULLETS).find((k) => BULLETS[k] === t) ?? 'disc'
  }

  async table(el: Element): Promise<JSONContent> {
    const grid = kids(kid(el, 'tblGrid'), 'gridCol').map((g) => Math.round((pt(attr(g, 'w')) ?? 72) / 0.75))
    const pr = kid(el, 'tblPr')
    const lines = (b?: Element) => { const k = kids(b); return k.length ? k.some((x) => !['nil', 'none'].includes(attr(x, 'val') ?? '')) : undefined }
    const styled = (this.styles[val(pr, 'tblStyle') ?? '']?.name ?? '').toLowerCase()
    const bordered = lines(kid(pr, 'tblBorders')) ?? !['', 'normal table', 'table normal'].includes(styled)
    const rows: JSONContent[] = []
    const open: Record<number, JSONContent> = {}
    for (const tr of kids(el, 'tr')) {
      let col = num(val(kid(tr, 'trPr'), 'gridBefore')) ?? 0
      const cells: JSONContent[] = []
      for (const tc of kids(tr).flatMap((c) => (c.localName === 'sdt' ? kids(kid(c, 'sdtContent'), 'tc') : c.localName === 'tc' ? [c] : []))) {
        const tp = kid(tc, 'tcPr')
        const span = num(val(tp, 'gridSpan')) ?? 1
        const merge = kid(tp, 'vMerge')
        if (merge && attr(merge, 'val') !== 'restart' && open[col]) {
          open[col].attrs!.rowspan++
          col += span
          continue
        }
        const fill = attr(kid(tp, 'shd'), 'fill')
        const widths = grid.slice(col, col + span)
        const content = await this.blocks(tc, true)
        // The empty paragraph that .docx requires after a nested table is not content.
        const cell: JSONContent = {
          type: 'tableCell',
          attrs: {
            colspan: span, rowspan: 1, colwidth: widths.length === span ? widths : null,
            background: fill && /^[0-9a-f]{6}$/i.test(fill) ? '#' + fill.toLowerCase() : null,
            noBorder: !(lines(kid(tp, 'tcBorders')) ?? bordered),
          },
          content: content.length ? content : [{ type: 'paragraph' }],
        }
        if (merge) open[col] = cell
        else delete open[col]
        cells.push(cell)
        col += span
      }
      rows.push({ type: 'tableRow', content: cells })
    }
    return { type: 'table', content: rows }
  }

  async edge(sect: Element | undefined, kind: 'header' | 'footer') {
    const refs = kids(sect, kind + 'Reference')
    const ref = refs.find((r) => attr(r, 'type') === 'default') ?? refs[0]
    // Word writes even-page and first-page headers even when they are switched off.
    const evenOn = on(kid(await this.xml('word/settings.xml'), 'evenAndOddHeaders'))
    if (refs.length > 1 && (on(kid(sect, 'titlePg')) || evenOn)) this.lost.add('different first-page or even-page headers')
    const target = this.rels[attr(ref, 'id') ?? '']
    const root = target ? await this.xml('word/' + target.replace(/^\/?(word\/)?/, '')) : null
    if (!root) return { text: '', align: 'left' as Align, watermark: '' }
    const token = (code: string) => (/\bNUMPAGES\b/.test(code) ? '{pages}' : /\bPAGE\b/.test(code) ? '{page}' : null)
    let align: Align | null = null
    const texts: string[] = []
    for (const p of all(root, 'p')) {
      let text = ''
      let code = ''
      let state: 'out' | 'code' | 'skip' | 'result' = 'out'
      for (const x of p.getElementsByTagNameNS('*', '*')) {
        const inSimple = token(attr(x.closest('*|fldSimple') ?? undefined, 'instr') ?? '')
        if (x.localName === 'fldSimple') text += token(attr(x, 'instr') ?? '') ?? ''
        else if (x.localName === 'fldChar') {
          const t = attr(x, 'fldCharType')
          if (t === 'begin') { state = 'code'; code = '' }
          if (t === 'separate') { const k = token(code); text += k ?? ''; state = k ? 'skip' : 'result' }
          if (t === 'end') { if (state === 'code') text += token(code) ?? ''; state = 'out' }
        } else if (x.localName === 'instrText') code += x.textContent
        else if (x.localName === 't' && state !== 'skip' && state !== 'code' && !inSimple) text += x.textContent
        else if (x.localName === 'tab' && x.parentElement?.localName === 'r') text += '  '
      }
      if (!text.trim()) continue
      texts.push(text)
      const jc = val(kid(p, 'pPr'), 'jc')
      align ??= jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : 'left'
    }
    if (all(root, 'blip').length || all(root, 'tbl').length) this.lost.add(`pictures or tables in the ${kind}`)
    return { text: texts.join(' '), align: align ?? ('left' as Align), watermark: attr(all(root, 'textpath').find((t) => attr(t, 'string')), 'string') ?? '' }
  }
}

export async function importDocx(data: ArrayBuffer | Uint8Array): Promise<Imported> {
  let zip: JSZip
  try { zip = await JSZip.loadAsync(data) } catch { throw new Error('This is not a .docx file, or it is damaged or password-protected.') }
  const rd = new Reader(zip)
  const root = await rd.xml('word/document.xml')
  const body = kid(root, 'body')
  if (!body) throw new Error('This file does not contain a Word document.')
  await rd.load()
  const content = await rd.blocks(body)
  const sect = kid(body, 'sectPr')
  if ((num(attr(kid(sect, 'cols'), 'num')) ?? 1) > 1) rd.lost.add('columns')
  const size = kid(sect, 'pgSz')
  const mar = kid(sect, 'pgMar')
  const h = await rd.edge(sect, 'header')
  const f = await rd.edge(sect, 'footer')
  const bg = attr(kid(root, 'background'), 'color')
  const D = DEFAULT_SETUP
  const setup: PageSetup = {
    width: pt(attr(size, 'w')) ?? D.width, height: pt(attr(size, 'h')) ?? D.height,
    marginTop: Math.abs(pt(attr(mar, 'top')) ?? 72), marginRight: pt(attr(mar, 'right')) ?? 72,
    marginBottom: Math.abs(pt(attr(mar, 'bottom')) ?? 72), marginLeft: pt(attr(mar, 'left')) ?? 72,
    header: h.text, headerAlign: h.align, footer: f.text, footerAlign: f.align,
    watermark: h.watermark, pageColor: bg && /^[0-9a-f]{6}$/i.test(bg) ? '#' + bg.toLowerCase() : '', border: !!kid(sect, 'pgBorders'),
  }
  return { doc: { content: { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }, setup }, lost: [...rd.lost] }
}
