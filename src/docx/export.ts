import JSZip from 'jszip'
import type { JSONContent } from '@tiptap/core'
import { STYLES, type InkDoc, type PageSetup } from '../model'
import { BULLETS, HIGHLIGHTS, NUMBERS, toHex, toPt } from './shared'

const esc = (s: string) =>
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const tw = (pt: number) => Math.round(pt * 20)
const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"'
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const JC: Record<string, string> = { left: 'left', center: 'center', right: 'right', justify: 'both' }

interface ParaContext { num?: { id: number; level: number }; listDepth?: number; inCell?: boolean; pageBreakBefore?: boolean }

class Writer {
  rels: string[] = []
  media: { name: string; data: string }[] = []
  abstract: string[] = []
  nums: string[] = []
  private ids = 10
  constructor(private setup: PageSetup) {}

  rel(type: string, target: string, external = false) {
    const id = 'rId' + this.ids++
    this.rels.push(`<Relationship Id="${id}" Type="${REL}/${type}" Target="${esc(target)}"${external ? ' TargetMode="External"' : ''}/>`)
    return id
  }

  blocks(nodes: JSONContent[] = [], ctx: ParaContext = {}): string {
    let out = ''
    nodes.forEach((n, i) => {
      const next = nodes[i + 1]
      const prev = nodes[i - 1]
      switch (n.type) {
        case 'paragraph':
        case 'heading':
          out += this.paragraph(n, { ...ctx, pageBreakBefore: prev?.type === 'pageBreak' })
          break
        case 'pageBreak':
          // On a following paragraph the break is a property, which avoids a stray empty line.
          if (next?.type !== 'paragraph' && next?.type !== 'heading') out += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
          break
        case 'horizontalRule':
          out += '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"/></w:pBdr></w:pPr></w:p>'
          break
        case 'bulletList':
        case 'orderedList':
          out += this.list(n, 0, null)
          break
        case 'table':
          out += this.table(n)
          // Two tables in a row would be merged by readers, and a cell must end with a paragraph.
          if (next?.type === 'table' || (!next && ctx.inCell)) out += '<w:p/>'
          break
        case 'toc':
          out += this.toc(n)
          break
      }
    })
    return out
  }

  paragraph(n: JSONContent, ctx: ParaContext) {
    const a = n.attrs ?? {}
    const style = n.type === 'heading' ? 'Heading' + a.level : a.styleName ?? (ctx.listDepth !== undefined ? 'ListParagraph' : null)
    let p = ''
    if (style) p += `<w:pStyle w:val="${esc(style)}"/>`
    if (ctx.pageBreakBefore) p += '<w:pageBreakBefore/>'
    if (ctx.num) p += `<w:numPr><w:ilvl w:val="${ctx.num.level}"/><w:numId w:val="${ctx.num.id}"/></w:numPr>`
    const tight = ctx.inCell && !style
    const after = a.spaceAfter ?? (tight ? 0 : null)
    const line = a.lineSpacing ?? (tight ? 1 : null)
    if (a.spaceBefore !== null && a.spaceBefore !== undefined || after !== null || line !== null) {
      p += '<w:spacing' +
        (a.spaceBefore !== null && a.spaceBefore !== undefined ? ` w:before="${tw(a.spaceBefore)}"` : '') +
        (after !== null ? ` w:after="${tw(after)}"` : '') +
        (line !== null ? ` w:line="${Math.round(line * 240)}" w:lineRule="auto"` : '') + '/>'
    }
    const listIndent = ctx.listDepth !== undefined && !ctx.num ? (ctx.listDepth + 1) * 36 : null
    const left = a.indentLeft ?? listIndent
    if (!ctx.num && (left || a.firstLine)) {
      p += `<w:ind${left ? ` w:left="${tw(left)}"` : ''}${a.firstLine ? (a.firstLine > 0 ? ` w:firstLine="${tw(a.firstLine)}"` : ` w:hanging="${tw(-a.firstLine)}"`) : ''}/>`
    }
    if (a.textAlign) p += `<w:jc w:val="${JC[a.textAlign] ?? 'left'}"/>`
    return `<w:p>${p ? `<w:pPr>${p}</w:pPr>` : ''}${this.inline(n.content)}</w:p>`
  }

  inline(nodes: JSONContent[] = []) {
    let out = ''
    for (const n of nodes) {
      const href = n.marks?.find((m) => m.type === 'link')?.attrs?.href as string | undefined
      const run = this.run(n, !!href)
      out += href ? `<w:hyperlink r:id="${this.rel('hyperlink', href, true)}">${run}</w:hyperlink>` : run
    }
    return out
  }

  run(n: JSONContent, link: boolean) {
    const marks = Object.fromEntries((n.marks ?? []).map((m) => [m.type, m.attrs ?? {}]))
    const ts = marks.textStyle ?? {}
    const color = toHex(ts.color)
    const size = toPt(ts.fontSize)
    const hl = marks.highlight ? toHex(marks.highlight.color) ?? '#ffff00' : null
    const named = hl && Object.keys(HIGHLIGHTS).find((k) => HIGHLIGHTS[k] === hl)
    let r = ''
    if (link) r += '<w:rStyle w:val="Hyperlink"/>'
    if (ts.fontFamily) {
      const f = esc(String(ts.fontFamily).split(',')[0].replace(/["']/g, '').trim())
      r += `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:eastAsia="${f}" w:cs="${f}"/>`
    }
    if (marks.bold) r += '<w:b/><w:bCs/>'
    if (marks.italic) r += '<w:i/><w:iCs/>'
    if (marks.strike) r += '<w:strike/>'
    if (color) r += `<w:color w:val="${color.slice(1)}"/>`
    if (size) r += `<w:sz w:val="${Math.round(size * 2)}"/><w:szCs w:val="${Math.round(size * 2)}"/>`
    if (named) r += `<w:highlight w:val="${named}"/>`
    if (marks.underline) r += '<w:u w:val="single"/>'
    if (hl && !named) r += `<w:shd w:val="clear" w:color="auto" w:fill="${hl.slice(1)}"/>`
    if (marks.subscript) r += '<w:vertAlign w:val="subscript"/>'
    if (marks.superscript) r += '<w:vertAlign w:val="superscript"/>'
    const pr = r ? `<w:rPr>${r}</w:rPr>` : ''
    if (n.type === 'hardBreak') return `<w:r>${pr}<w:br/></w:r>`
    if (n.type === 'image') return this.image(n)
    if (n.type !== 'text' || !n.text) return ''
    const body = n.text.split('\t').map((t) => (t ? `<w:t xml:space="preserve">${esc(t)}</w:t>` : '')).join('<w:tab/>')
    return `<w:r>${pr}${body}</w:r>`
  }

  image(n: JSONContent) {
    const m = /^data:image\/([\w+.-]+);base64,(.*)$/s.exec(n.attrs?.src ?? '')
    if (!m) return ''
    const ext = m[1] === 'jpeg' ? 'jpg' : m[1].replace('svg+xml', 'svg')
    const i = this.media.length + 1
    const name = `image${i}.${ext}`
    this.media.push({ name, data: m[2] })
    const id = this.rel('image', 'media/' + name)
    const cx = Math.round((n.attrs!.width || 200) * 9525)
    const cy = Math.round((n.attrs!.height || n.attrs!.width || 200) * 9525)
    const alt = esc(n.attrs!.alt ?? '')
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${i}" name="Picture ${i}" descr="${alt}"/>` +
      `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${i}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>` +
      `<pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
      `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
  }

  private format(n: JSONContent, depth: number): string {
    if (n.type === 'orderedList') return NUMBERS[n.attrs?.listStyle] ? n.attrs!.listStyle : 'decimal'
    return BULLETS[n.attrs?.listStyle] ? n.attrs!.listStyle : ['disc', 'circle', 'square'][depth % 3]
  }

  /** One numbering definition per list; a nested list that differs from its siblings gets its own. */
  list(n: JSONContent, depth: number, parent: { id: number; formats: string[] } | null): string {
    const fmt = this.format(n, depth)
    const start = n.attrs?.start ?? 1
    let num = parent
    if (!num || num.formats[depth] !== fmt || start !== 1) {
      const formats: string[] = []
      const visit = (l: JSONContent, d: number) => {
        formats[d] ??= this.format(l, d)
        l.content?.forEach((li) => li.content?.forEach((c) => { if (c.type?.endsWith('List')) visit(c, d + 1) }))
      }
      visit(n, depth)
      const id = this.nums.length + 1
      const lvls = Array.from({ length: 9 }, (_, i) => {
        const f = formats[i] ?? fmt
        const bullet = BULLETS[f]
        return `<w:lvl w:ilvl="${i}"><w:start w:val="${i === depth ? start : 1}"/><w:numFmt w:val="${bullet ? 'bullet' : NUMBERS[f]}"/><w:lvlText w:val="${bullet ?? `%${i + 1}.`}"/><w:lvlJc w:val="left"/>` +
          `<w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr>${bullet ? '<w:rPr><w:rFonts w:ascii="Segoe UI Symbol" w:hAnsi="Segoe UI Symbol" w:cs="Segoe UI Symbol" w:hint="default"/></w:rPr>' : ''}</w:lvl>`
      }).join('')
      this.abstract.push(`<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/>${lvls}</w:abstractNum>`)
      this.nums.push(`<w:num w:numId="${id}"><w:abstractNumId w:val="${id}"/></w:num>`)
      num = { id, formats }
    }
    const level = Math.min(depth, 8)
    let out = ''
    for (const li of n.content ?? []) {
      li.content?.forEach((c, i) => {
        if (c.type === 'bulletList' || c.type === 'orderedList') out += this.list(c, depth + 1, num)
        else if (c.type === 'paragraph' || c.type === 'heading') out += this.paragraph(c, { listDepth: level, num: i === 0 ? { id: num!.id, level } : undefined })
        else out += this.blocks([c])
      })
    }
    return out
  }

  table(n: JSONContent) {
    const rows = n.content ?? []
    const grid: { cell: JSONContent; head: boolean }[][] = rows.map(() => [])
    const widths: number[] = []
    rows.forEach((row, r) => {
      let c = 0
      for (const cell of row.content ?? []) {
        while (grid[r][c]) c++
        const cs = cell.attrs?.colspan ?? 1
        const rs = cell.attrs?.rowspan ?? 1
        for (let k = 0; k < cs; k++) {
          const w = cell.attrs?.colwidth?.[k]
          if (w) widths[c + k] ??= w * 0.75
          for (let j = 0; j < rs && r + j < rows.length; j++) grid[r + j][c + k] = { cell, head: j === 0 }
        }
        c += cs
      }
    })
    const cols = Math.max(1, ...grid.map((g) => g.length))
    const total = this.setup.width - this.setup.marginLeft - this.setup.marginRight
    const set = Array.from({ length: cols }, (_, i) => widths[i] ?? 0)
    const free = set.filter((w) => !w).length
    const share = free ? Math.max(24, (total - set.reduce((a, b) => a + b, 0)) / free) : 0
    const w = set.map((x) => tw(x || share))
    const body = grid.map((g) => {
      let tr = ''
      for (let c = 0; c < g.length; ) {
        const at = g[c]
        if (!at) { c++; continue }
        const a = at.cell.attrs ?? {}
        const cs = a.colspan ?? 1
        const width = w.slice(c, c + cs).reduce((x, y) => x + y, 0)
        tr += `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${cs > 1 ? `<w:gridSpan w:val="${cs}"/>` : ''}` +
          ((a.rowspan ?? 1) > 1 ? (at.head ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>') : '') +
          (a.noBorder ? '<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders>' : '') +
          (toHex(a.background) ? `<w:shd w:val="clear" w:color="auto" w:fill="${toHex(a.background)!.slice(1)}"/>` : '') +
          `</w:tcPr>${(at.head && this.blocks(at.cell.content, { inCell: true })) || '<w:p/>'}</w:tc>`
        c += cs
      }
      return `<w:tr>${tr}</w:tr>`
    }).join('')
    const line = (s: string) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`
    return `<w:tbl><w:tblPr><w:tblW w:w="${w.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(line).join('')}</w:tblBorders>` +
      `<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w.map((x) => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid>${body}</w:tbl>`
  }

  toc(n: JSONContent) {
    const right = tw(this.setup.width - this.setup.marginLeft - this.setup.marginRight)
    const entries = (n.attrs?.entries ?? []) as { level: number; text: string; page: number }[]
    const begin = '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>'
    const rows = entries.map((e, i) =>
      `<w:p><w:pPr><w:pStyle w:val="TOC${e.level}"/><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${right}"/></w:tabs></w:pPr>${i ? '' : begin}` +
      `<w:r><w:t xml:space="preserve">${esc(e.text)}</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>${e.page}</w:t></w:r></w:p>`).join('')
    return '<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique/></w:docPartObj></w:sdtPr><w:sdtContent>' +
      `<w:p><w:pPr><w:pStyle w:val="TOCHeading"/></w:pPr><w:r><w:t>Contents</w:t></w:r></w:p>${rows}` +
      `<w:p>${entries.length ? '' : begin}<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:sdtContent></w:sdt>`
  }
}

const field = (name: string) =>
  `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${name} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`

function edgeText(text: string, align: string) {
  const body = text.split(/(\{pages?\})/).map((t) =>
    t === '{page}' ? field('PAGE') : t === '{pages}' ? field('NUMPAGES') : t ? `<w:r><w:t xml:space="preserve">${esc(t)}</w:t></w:r>` : '').join('')
  return `<w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="${align}"/></w:pPr>${body}</w:p>`
}

const watermark = (text: string) =>
  '<w:p><w:r><w:pict><v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" path="m@7,l@8,m@5,21600l@6,21600e"><v:formulas><v:f eqn="sum #0 0 10800"/><v:f eqn="prod #0 2 1"/><v:f eqn="sum 21600 0 @1"/><v:f eqn="sum 0 0 @2"/><v:f eqn="sum 21600 0 @3"/><v:f eqn="if @0 @3 0"/><v:f eqn="if @0 21600 @1"/><v:f eqn="if @0 0 @2"/><v:f eqn="if @0 @4 21600"/></v:formulas><v:path textpathok="t" o:connecttype="rect"/><v:textpath on="t" fitshape="t"/></v:shapetype>' +
  `<v:shape id="PowerPlusWaterMarkObject1" o:spid="_x0000_s2049" type="#_x0000_t136" style="position:absolute;margin-left:0;margin-top:0;width:${Math.min(460, 60 + text.length * 42)}pt;height:110pt;rotation:315;z-index:-251658752;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" fillcolor="silver" stroked="f"><v:fill opacity=".5"/><v:textpath style="font-family:&quot;Calibri&quot;;font-size:1pt" string="${esc(text)}"/></v:shape></w:pict></w:r></w:p>`

function stylesXml() {
  const N = STYLES[0]
  const fonts = (f: string) => `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:eastAsia="${f}" w:cs="${f}"/>`
  const list = STYLES.map((s) =>
    `<w:style w:type="paragraph"${s === N ? ' w:default="1"' : ''} w:styleId="${s.id}"><w:name w:val="${s.heading ? 'heading ' + s.heading : s.id === 'Caption' ? 'caption' : s.name}"/>` +
    `${s === N ? '' : '<w:basedOn w:val="Normal"/>'}${s.heading ? '<w:next w:val="Normal"/>' : ''}<w:qFormat/><w:pPr>${s.heading ? '<w:keepNext/><w:keepLines/>' : ''}` +
    `<w:spacing w:before="${tw(s.before)}" w:after="${tw(s.after)}" w:line="${Math.round(s.line * 240)}" w:lineRule="auto"/>` +
    `${s.indent ? `<w:ind w:left="${tw(s.indent)}" w:right="${tw(s.indent)}"/>` : ''}${s.align ? `<w:jc w:val="${s.align}"/>` : ''}${s.heading ? `<w:outlineLvl w:val="${s.heading - 1}"/>` : ''}</w:pPr>` +
    `<w:rPr>${fonts(s.font)}${s.italic ? '<w:i/><w:iCs/>' : ''}<w:color w:val="${s.color.slice(1)}"/><w:sz w:val="${s.size * 2}"/><w:szCs w:val="${s.size * 2}"/></w:rPr></w:style>`).join('')
  const toc = [1, 2, 3].map((l) =>
    `<w:style w:type="paragraph" w:styleId="TOC${l}"><w:name w:val="toc ${l}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:spacing w:after="100"/>${l > 1 ? `<w:ind w:left="${(l - 1) * 280}"/>` : ''}</w:pPr></w:style>`).join('')
  return `${XML}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${fonts(N.font)}<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults>${list}` +
    '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:ind w:left="720"/><w:contextualSpacing/></w:pPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="TOCHeading"><w:name w:val="TOC Heading"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="240" w:after="80"/></w:pPr><w:rPr><w:color w:val="0F4761"/><w:sz w:val="32"/></w:rPr></w:style>' + toc +
    '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style></w:styles>'
}

export async function exportDocx({ content, setup: s }: InkDoc): Promise<Uint8Array> {
  const w = new Writer(s)
  const body = w.blocks(content.content)
  const zip = new JSZip()
  const parts: [string, string][] = [
    ['/word/document.xml', 'document.main'], ['/word/styles.xml', 'styles'], ['/word/settings.xml', 'settings'], ['/word/numbering.xml', 'numbering'],
  ]
  w.rels.push(`<Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/>`, `<Relationship Id="rId2" Type="${REL}/settings" Target="settings.xml"/>`, `<Relationship Id="rId3" Type="${REL}/numbering" Target="numbering.xml"/>`)
  let refs = ''
  if (s.header || s.watermark) {
    zip.file('word/header1.xml', `${XML}<w:hdr ${NS}>${s.watermark ? watermark(s.watermark) : ''}${edgeText(s.header, s.headerAlign)}</w:hdr>`)
    parts.push(['/word/header1.xml', 'header'])
    refs += `<w:headerReference w:type="default" r:id="${w.rel('header', 'header1.xml')}"/>`
  }
  if (s.footer) {
    zip.file('word/footer1.xml', `${XML}<w:ftr ${NS}>${edgeText(s.footer, s.footerAlign)}</w:ftr>`)
    parts.push(['/word/footer1.xml', 'footer'])
    refs += `<w:footerReference w:type="default" r:id="${w.rel('footer', 'footer1.xml')}"/>`
  }
  const edge = (n: string) => `<w:${n} w:val="single" w:sz="12" w:space="24" w:color="auto"/>`
  const sect = `<w:sectPr>${refs}<w:pgSz w:w="${tw(s.width)}" w:h="${tw(s.height)}"${s.width > s.height ? ' w:orient="landscape"' : ''}/>` +
    `<w:pgMar w:top="${tw(s.marginTop)}" w:right="${tw(s.marginRight)}" w:bottom="${tw(s.marginBottom)}" w:left="${tw(s.marginLeft)}" w:header="${tw(Math.min(36, s.marginTop / 2))}" w:footer="${tw(Math.min(36, s.marginBottom / 2))}" w:gutter="0"/>` +
    `${s.border ? `<w:pgBorders w:offsetFrom="page">${['top', 'left', 'bottom', 'right'].map(edge).join('')}</w:pgBorders>` : ''}</w:sectPr>`
  const bg = toHex(s.pageColor)
  zip.file('word/document.xml', `${XML}<w:document ${NS}>${bg ? `<w:background w:color="${bg.slice(1)}"/>` : ''}<w:body>${body}${sect}</w:body></w:document>`)
  zip.file('word/styles.xml', stylesXml())
  zip.file('word/settings.xml', `${XML}<w:settings ${NS}>${bg ? '<w:displayBackgroundShape/>' : ''}<w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`)
  zip.file('word/numbering.xml', `${XML}<w:numbering ${NS}>${w.abstract.join('')}${w.nums.join('')}</w:numbering>`)
  zip.file('word/_rels/document.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${w.rels.join('')}</Relationships>`)
  for (const m of w.media) zip.file('word/media/' + m.name, m.data, { base64: true })
  zip.file('_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`)
  zip.file('[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
    [['png', 'png'], ['jpg', 'jpeg'], ['gif', 'gif'], ['bmp', 'bmp'], ['webp', 'webp'], ['svg', 'svg+xml']].map(([e, t]) => `<Default Extension="${e}" ContentType="image/${t}"/>`).join('') +
    parts.map(([p, t]) => `<Override PartName="${p}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml"/>`).join('') + '</Types>')
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
