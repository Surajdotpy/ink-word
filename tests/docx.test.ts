// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { getSchema, type JSONContent } from '@tiptap/core'
import { Node } from '@tiptap/pm/model'
import { baseExtensions } from '../src/editor/extensions'
import { exportDocx } from '../src/docx/export'
import { importDocx } from '../src/docx/import'
import { DEFAULT_SETUP, type PageSetup } from '../src/model'

const schema = getSchema(baseExtensions)
const norm = (c: JSONContent) => {
  const n = Node.fromJSON(schema, c)
  n.check()
  return n.toJSON()
}
const p = (text: string, attrs = {}, marks: any[] = []) => ({ type: 'paragraph', attrs, content: text ? [{ type: 'text', text, marks }] : [] })
const li = (...content: any[]) => ({ type: 'listItem', content })
const doc = (...content: any[]): JSONContent => ({ type: 'doc', content })
async function trip(content: JSONContent, setup: Partial<PageSetup> = {}) {
  const r = await importDocx(await exportDocx({ content, setup: { ...DEFAULT_SETUP, ...setup } }))
  expect(r.lost).toEqual([])
  return r.doc
}
const same = async (content: JSONContent) => expect(norm((await trip(content)).content)).toEqual(norm(content))
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

describe('.docx round trip keeps', () => {
  it('styles', () => same(doc(
    ...[1, 2, 3, 4].map((level) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text: 'H' + level }] })),
    ...['Title', 'Subtitle', 'Quote', 'IntenseQuote', 'NoSpacing', 'Caption'].map((styleName) => p(styleName, { styleName })), p('normal'), p(''))))
  it('character formatting', () => same(doc(
    p('b', {}, [{ type: 'bold' }]), p('i', {}, [{ type: 'italic' }]), p('u', {}, [{ type: 'underline' }]), p('s', {}, [{ type: 'strike' }]),
    p('sub', {}, [{ type: 'subscript' }]), p('sup', {}, [{ type: 'superscript' }]),
    p('hl', {}, [{ type: 'highlight', attrs: { color: '#ffff00' } }]), p('odd hl', {}, [{ type: 'highlight', attrs: { color: '#fde9d9' } }]),
    p('font', {}, [{ type: 'textStyle', attrs: { fontFamily: 'Arial', fontSize: '14.5pt', color: '#ff0000' } }]),
    p('<a> & "b"\tनमस्ते', {}, [{ type: 'bold' }]))))
  it('paragraph formatting', () => same(doc(
    p('a', { textAlign: 'justify', indentLeft: 36, firstLine: 18, spaceBefore: 6, spaceAfter: 0, lineSpacing: 2 }), p('b', { firstLine: -18, indentLeft: 18 }), p('c', { textAlign: 'right' }))))
  it('nested and continued lists', () => same(doc(
    { type: 'bulletList', content: [li(p('a'), { type: 'orderedList', attrs: { listStyle: 'lower-alpha' }, content: [li(p('a1')), li(p('a2'))] }), li(p('b'), p('second paragraph'))] },
    p('between'),
    { type: 'orderedList', attrs: { start: 3 }, content: [li(p('three')), li(p('four'), { type: 'bulletList', content: [li(p('deep'))] })] },
    { type: 'bulletList', attrs: { listStyle: 'check' }, content: [li(p('done'))] })))
  it('tables with merged and coloured cells', () => {
    const cell = (t: string, attrs = {}) => ({ type: 'tableCell', attrs: { colwidth: [120], ...attrs }, content: [p(t)] })
    return same(doc({
      type: 'table', content: [
        { type: 'tableRow', content: [cell('wide', { colspan: 2, colwidth: [120, 120], background: '#ffcc00' }), cell('tall', { rowspan: 2 })] },
        { type: 'tableRow', content: [cell('x', { noBorder: true }), cell('y')] },
      ],
    }, p('after')))
  })
  it('pictures, links, rules, page breaks and contents', () => same(doc(
    { type: 'toc', attrs: { entries: [{ level: 1, text: 'One', page: 1 }, { level: 2, text: 'Two', page: 3 }] } },
    { type: 'paragraph', content: [{ type: 'text', text: 'see ' }, { type: 'text', text: 'site', marks: [{ type: 'link', attrs: { href: 'https://example.com/?a=1&b=2' } }] }, { type: 'hardBreak' }, { type: 'image', attrs: { src: PNG, alt: 'dot', width: 50, height: 40 } }] },
    { type: 'horizontalRule' }, { type: 'pageBreak' }, p('next'), { type: 'pageBreak' },
    { type: 'bulletList', content: [li(p('a'))] })))
  it('page setup', async () => {
    const setup = { width: 841.9, height: 595.3, marginLeft: 36, header: 'My School', headerAlign: 'right' as const, footer: 'Page {page} of {pages}', watermark: 'DRAFT', pageColor: '#fff2cc', border: true }
    expect((await trip(doc(p('x')), setup)).setup).toEqual({ ...DEFAULT_SETUP, ...setup })
  })
})

describe('foreign files', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
  it('resolves styles and reports what cannot be kept', async () => {
    const z = new JSZip()
    z.file('word/styles.xml', `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial"/><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults>
      <w:style w:type="paragraph" w:default="1" w:styleId="N"><w:name w:val="Normal"/></w:style>
      <w:style w:type="paragraph" w:styleId="X"><w:name w:val="Custom"/><w:basedOn w:val="N"/><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:b/></w:rPr></w:style></w:styles>`)
    z.file('word/document.xml', `<w:document ${W}><w:body><w:p><w:pPr><w:pStyle w:val="X"/></w:pPr><w:r><w:t>Hi</w:t></w:r><w:ins><w:r><w:t>new</w:t></w:r></w:ins><w:del><w:r><w:delText>old</w:delText></w:r></w:del><w:r><w:footnoteReference w:id="1"/></w:r></w:p></w:body></w:document>`)
    const r = await importDocx(await z.generateAsync({ type: 'uint8array' }))
    const para = r.doc.content.content![0]
    expect(para.attrs!.textAlign).toBe('center')
    expect(para.content!.map((c) => c.text).join('')).toBe('Hinew')
    expect(para.content![0].marks).toEqual([{ type: 'bold' }, { type: 'textStyle', attrs: { fontFamily: 'Arial', fontSize: '12pt' } }])
    expect(r.lost.sort()).toEqual(['footnotes', 'tracked changes'])
  })
  it('rejects files that are not .docx', () => expect(importDocx(new Uint8Array([1, 2, 3]))).rejects.toThrow(/not a .docx/))
})
