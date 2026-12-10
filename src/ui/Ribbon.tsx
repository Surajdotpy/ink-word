import { useEffect, useRef, useState } from 'react'
import { useEditorState, type Editor } from '@tiptap/react'
import {
  ArrowRedoRegular, ArrowUndoRegular, BookOpenRegular, BookTemplateRegular, BorderNoneRegular, BorderAllRegular, CalendarDateRegular, ClearFormattingRegular,
  ClipboardPasteRegular, ColorBackgroundRegular, CopyRegular, CutRegular, DarkThemeRegular, DeleteRegular, DocumentBorderRegular, DocumentHeaderFooterRegular,
  DocumentLandscapeRegular, DocumentPageBreakRegular, DocumentPageNumberRegular, DocumentRegular, DocumentTextRegular, FontDecreaseRegular, FontIncreaseRegular, FullScreenMaximizeRegular, HighlightRegular,
  ImageRegular, LineHorizontal1Regular, LinkRegular, NavigationRegular, OmegaRegular, PaintBrushRegular, ReadAloudRegular, RulerRegular, SearchRegular,
  ShapesRegular, SpeakerMuteRegular, TableCellsMergeRegular, TableCellsSplitRegular, TableDeleteColumnRegular, TableDeleteRowRegular, TableInsertColumnRegular,
  TableInsertRowRegular, TableRegular, TextAlignCenterRegular, TextAlignJustifyRegular, TextAlignLeftRegular, TextAlignRightRegular, TextBoldRegular,
  TextBulletListLtrRegular, TextBulletListTreeRegular, TextCaseTitleRegular, TextIndentDecreaseLtrRegular, TextIndentIncreaseLtrRegular, TextItalicRegular, TextLineSpacingRegular,
  TextNumberListLtrRegular, TextProofingToolsRegular, TextStrikethroughRegular, TextSubscriptRegular, TextSuperscriptRegular, TextUnderlineRegular,
  TextWordCountRegular, WrenchRegular, ZoomInRegular, DocumentMarginsRegular,
} from '@fluentui/react-icons'
import { MARGINS, PAPER, STYLES, styleOfNode, type PageSetup } from '../model'
import { applyStyle, changeIndent, fontSizeOf, insertPageBreak, setBlockAttrs } from '../editor/extensions'
import { insertImageFiles, insertShape, SHAPE_NAMES, shapeUrl } from '../editor/images'
import { changeCase, FONTS, FONT_SIZES, insertToc, paste, readAloud, resizeFont } from '../editor/actions'
import { BULLETS } from '../docx/shared'
import { Btn, Colors, Combo, Drop, Group, Item, Num, Row, Rows } from './controls'
import type { DialogName } from './Dialogs'

export type Pane = 'find' | 'nav' | 'learn' | null
export interface View { zoom: number; ruler: boolean; dark: boolean; focus: boolean; pane: Pane }
interface Props {
  editor: Editor
  setup: PageSetup
  setSetup: (p: Partial<PageSetup>) => void
  view: View
  setView: (v: Partial<View>) => void
  dialog: (d: DialogName) => void
  openFile: () => void
}
const TABS = ['Home', 'Insert', 'Design', 'Layout', 'References', 'Review', 'View', 'Learn'] as const
type Tab = (typeof TABS)[number] | 'Table'

/** The formatting at the cursor, recomputed on every change; the ribbon redraws only when it differs. */
function read(e: Editor) {
  const { $from } = e.state.selection
  const block = $from.parent
  const a = block.attrs
  const st = styleOfNode({ type: block.type.name, attrs: a })
  const ts = e.getAttributes('textStyle')
  return {
    style: st.id,
    font: ((ts.fontFamily as string) || st.font).split(',')[0].replace(/["']/g, ''),
    size: fontSizeOf(e, st.size),
    bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), strike: e.isActive('strike'),
    sub: e.isActive('subscript'), sup: e.isActive('superscript'), bullets: e.isActive('bulletList'), numbers: e.isActive('orderedList'),
    align: (a.textAlign as string) ?? st.align ?? 'left', line: (a.lineSpacing as number) ?? st.line,
    before: (a.spaceBefore as number) ?? st.before, after: (a.spaceAfter as number) ?? st.after, indent: (a.indentLeft as number) ?? 0, first: (a.firstLine as number) ?? 0,
    table: e.isActive('table'), undo: e.can().undo(), redo: e.can().redo(), merge: e.can().mergeCells(), split: e.can().splitCell(), empty: e.state.selection.empty,
  }
}

function usePainter(e: Editor) {
  const [on, setOn] = useState(false)
  const sample = useRef<{ marks: any; block: any } | null>(null)
  useEffect(() => {
    if (!on) return
    const up = (ev: MouseEvent) => {
      if (!e.view.dom.contains(ev.target as Node)) return
      setTimeout(() => {
        const { from, to, empty } = e.state.selection
        if (!sample.current) return
        if (!empty) {
          const tr = e.state.tr.removeMark(from, to)
          for (const m of sample.current.marks) if (m.type.name !== 'link') tr.addMark(from, to, m)
          e.view.dispatch(tr)
        } else setBlockAttrs(e, sample.current.block)
        setOn(false)
      })
    }
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setOn(false) }
    window.addEventListener('mouseup', up)
    window.addEventListener('keydown', key)
    document.body.classList.add('painting')
    return () => { window.removeEventListener('mouseup', up); window.removeEventListener('keydown', key); document.body.classList.remove('painting') }
  }, [on])
  return {
    on,
    toggle: () => {
      const { $from, $to, empty } = e.state.selection
      sample.current = { marks: empty ? $from.marks() : $from.marksAcross($to) ?? $from.marks(), block: $from.parent.attrs }
      setOn(!on)
    },
  }
}

export function Ribbon(p: Props) {
  const { editor: e } = p
  const s = useEditorState({ editor: e, selector: ({ editor }) => read(editor) })
  const [tab, setTab] = useState<Tab>('Home')
  const [closed, setClosed] = useState(false)
  useEffect(() => {
    if (!s.table && tab === 'Table') setTab('Home')
  }, [s.table])
  const tabs: Tab[] = s.table ? [...TABS, 'Table'] : [...TABS]
  const Body = { Home, Insert, Design, Layout, References, Review, View: ViewTab, Learn, Table: TableTab }[tab]
  return (
    <div className="ribbon">
      <div className="tabs" role="tablist">
        <button className="tab file" onClick={p.openFile}>File</button>
        {tabs.map((t) => (
          <button key={t} role="tab" aria-selected={t === tab} className={`tab${t === tab ? ' on' : ''}${t === 'Table' ? ' context' : ''}`} onMouseDown={(ev) => ev.preventDefault()}
            onClick={() => { setTab(t); setClosed(false); if (t === 'Learn') p.setView({ pane: 'learn' }) }} onDoubleClick={() => setClosed(true)}>{t}</button>
        ))}
      </div>
      {!closed && <div className="panel" role="tabpanel" onWheel={(ev) => { if (!ev.ctrlKey) ev.currentTarget.scrollLeft += ev.deltaY }}><Body {...p} s={s} /></div>}
    </div>
  )
}

type TabProps = Props & { s: ReturnType<typeof read> }

function Home({ editor: e, s, setView, view }: TabProps) {
  const painter = usePainter(e)
  const c = () => e.chain().focus()
  const [ink, setInk] = useState('#ff0000')
  const [hl, setHl] = useState('#ffff00')
  const color = (v: string | null) => (v ? (setInk(v), c().setColor(v).run()) : c().unsetColor().run())
  const mark = (v: string | null) => (v ? (setHl(v), c().setHighlight({ color: v }).run()) : c().unsetHighlight().run())
  return <>
    <Group title="Undo"><Rows><Btn icon={<ArrowUndoRegular />} label="Undo" keys="Ctrl+Z" disabled={!s.undo} onClick={() => c().undo().run()} /><Btn icon={<ArrowRedoRegular />} label="Redo" keys="Ctrl+Y" disabled={!s.redo} onClick={() => c().redo().run()} /></Rows></Group>
    <Group title="Clipboard">
      <Btn big icon={<ClipboardPasteRegular />} label="Paste" keys="Ctrl+V" onClick={() => paste(e)} />
      <Rows>
        <Btn text icon={<CutRegular />} label="Cut" keys="Ctrl+X" disabled={s.empty} onClick={() => { e.commands.focus(); document.execCommand('cut') }} />
        <Btn text icon={<CopyRegular />} label="Copy" keys="Ctrl+C" disabled={s.empty} onClick={() => { e.commands.focus(); document.execCommand('copy') }} />
        <Btn text icon={<PaintBrushRegular />} label="Format Painter" active={painter.on} onClick={painter.toggle} />
      </Rows>
    </Group>
    <Group title="Font"><Rows>
      <Row>
        <Combo label="Font" font width={140} value={s.font} options={FONTS} set={(v) => c().setFontFamily(v).run()} />
        <Combo label="Font size" width={56} value={String(s.size)} options={FONT_SIZES.map(String)} set={(v) => { const n = parseFloat(v); if (n >= 1 && n <= 400) c().setFontSize(n + 'pt').run() }} />
        <Btn icon={<FontIncreaseRegular />} label="Increase font size" keys="Ctrl+]" onClick={() => resizeFont(e, 1)} />
        <Btn icon={<FontDecreaseRegular />} label="Decrease font size" keys="Ctrl+[" onClick={() => resizeFont(e, -1)} />
        <Drop icon={<TextCaseTitleRegular />} label="Change case">{(close) => ([['sentence', 'Sentence case.'], ['lower', 'lowercase'], ['upper', 'UPPERCASE'], ['title', 'Capitalize Each Word'], ['toggle', 'tOGGLE cASE']] as const).map(([k, t]) =>
          <Item key={k} onClick={() => { changeCase(e, k); close() }}>{t}</Item>)}</Drop>
        <Btn icon={<ClearFormattingRegular />} label="Clear all formatting" keys="Ctrl+Space" onClick={() => { c().unsetAllMarks().run(); applyStyle(e, 'Normal') }} />
      </Row>
      <Row>
        <Btn icon={<TextBoldRegular />} label="Bold" keys="Ctrl+B" active={s.bold} onClick={() => c().toggleBold().run()} />
        <Btn icon={<TextItalicRegular />} label="Italic" keys="Ctrl+I" active={s.italic} onClick={() => c().toggleItalic().run()} />
        <Btn icon={<TextUnderlineRegular />} label="Underline" keys="Ctrl+U" active={s.underline} onClick={() => c().toggleUnderline().run()} />
        <Btn icon={<TextStrikethroughRegular />} label="Strikethrough" active={s.strike} onClick={() => c().toggleStrike().run()} />
        <Btn icon={<TextSubscriptRegular />} label="Subscript" keys="Ctrl+=" active={s.sub} onClick={() => c().toggleSubscript().run()} />
        <Btn icon={<TextSuperscriptRegular />} label="Superscript" keys="Ctrl+Shift+=" active={s.sup} onClick={() => c().toggleSuperscript().run()} />
        <Drop label="Highlight colour" face={<span className="ink"><HighlightRegular /><i style={{ background: hl }} /></span>} onFace={() => mark(hl)}>{(close) => <Colors none="No highlight" pick={(v) => { mark(v); close() }} />}</Drop>
        <Drop label="Font colour" face={<span className="ink"><b>A</b><i style={{ background: ink }} /></span>} onFace={() => color(ink)}>{(close) => <Colors none="Automatic" pick={(v) => { color(v); close() }} />}</Drop>
      </Row>
    </Rows></Group>
    <Group title="Paragraph"><Rows>
      <Row>
        <Drop icon={<TextBulletListLtrRegular />} label="Bullets" onFace={() => c().toggleBulletList().run()}>{(close) => <div className="glyphs">{Object.entries(BULLETS).map(([k, g]) =>
          <button key={k} title={k} onClick={() => { if (!s.bullets) c().toggleBulletList().run(); e.chain().focus().updateAttributes('bulletList', { listStyle: k }).run(); close() }}>{g}</button>)}</div>}</Drop>
        <Drop icon={<TextNumberListLtrRegular />} label="Numbering" onFace={() => c().toggleOrderedList().run()}>{(close) => ([['decimal', '1. 2. 3.'], ['lower-alpha', 'a. b. c.'], ['upper-alpha', 'A. B. C.'], ['lower-roman', 'i. ii. iii.'], ['upper-roman', 'I. II. III.']]).map(([k, t]) =>
          <Item key={k} onClick={() => { if (!s.numbers) c().toggleOrderedList().run(); e.chain().focus().updateAttributes('orderedList', { listStyle: k }).run(); close() }}>{t}</Item>)}</Drop>
        <Btn icon={<TextIndentDecreaseLtrRegular />} label="Decrease indent" keys="Ctrl+Shift+M" onClick={() => changeIndent(e, -1)} />
        <Btn icon={<TextIndentIncreaseLtrRegular />} label="Increase indent" keys="Ctrl+M" onClick={() => changeIndent(e, 1)} />
      </Row>
      <Row>
        <Btn icon={<TextAlignLeftRegular />} label="Align left" keys="Ctrl+L" active={s.align === 'left'} onClick={() => c().setTextAlign('left').run()} />
        <Btn icon={<TextAlignCenterRegular />} label="Centre" keys="Ctrl+E" active={s.align === 'center'} onClick={() => c().setTextAlign('center').run()} />
        <Btn icon={<TextAlignRightRegular />} label="Align right" keys="Ctrl+R" active={s.align === 'right'} onClick={() => c().setTextAlign('right').run()} />
        <Btn icon={<TextAlignJustifyRegular />} label="Justify" keys="Ctrl+J" active={s.align === 'justify'} onClick={() => c().setTextAlign('justify').run()} />
        <Drop icon={<TextLineSpacingRegular />} label="Line spacing">{(close) => <>
          {[1, 1.15, 1.5, 2, 2.5, 3].map((n) => <Item key={n} active={s.line === n} onClick={() => { setBlockAttrs(e, { lineSpacing: n }); close() }}>{n.toFixed(n === 1.15 ? 2 : 1)}</Item>)}
          <hr />
          <Item onClick={() => { setBlockAttrs(e, { spaceBefore: s.before ? 0 : 12 }); close() }}>{s.before ? 'Remove' : 'Add'} space before paragraph</Item>
          <Item onClick={() => { setBlockAttrs(e, { spaceAfter: s.after ? 0 : 8 }); close() }}>{s.after ? 'Remove' : 'Add'} space after paragraph</Item>
        </>}</Drop>
      </Row>
    </Rows></Group>
    <Group title="Styles" flex><div className="gallery">{STYLES.filter((x) => x.id !== 'Caption' && x.id !== 'Heading4').map((x) => (
      <button key={x.id} className={`style${x.id === s.style ? ' on' : ''}`} title={x.name} onMouseDown={(ev) => ev.preventDefault()} onClick={() => applyStyle(e, x.id)}>
        <span style={{ fontFamily: `"${x.font}", "Segoe UI"`, fontSize: Math.min(17, x.size + 1), color: x.color, fontStyle: x.italic ? 'italic' : undefined }}>AaBbCc</span><small>{x.name}</small>
      </button>))}</div>
      <Drop label="All styles">{(close) => STYLES.map((x) => <Item key={x.id} active={x.id === s.style} onClick={() => { applyStyle(e, x.id); close() }}>
        <span style={{ fontFamily: `"${x.font}", "Segoe UI"`, fontSize: Math.min(20, x.size + 2), color: x.color === '#000000' ? undefined : x.color, fontStyle: x.italic ? 'italic' : undefined }}>{x.name}</span></Item>)}</Drop></Group>
    <Group title="Editing"><Rows>
      <Btn text icon={<SearchRegular />} label="Find" keys="Ctrl+F" active={view.pane === 'find'} onClick={() => setView({ pane: 'find' })} />
      <Btn text icon={<WrenchRegular />} label="Replace" keys="Ctrl+H" onClick={() => setView({ pane: 'find' })} />
      <Btn text icon={<DocumentTextRegular />} label="Select All" keys="Ctrl+A" onClick={() => c().selectAll().run()} />
    </Rows></Group>
  </>
}

function Insert({ editor: e, dialog, setup, setSetup }: TabProps) {
  const file = useRef<HTMLInputElement>(null)
  const [size, setSize] = useState([0, 0])
  const [fill, setFill] = useState('#156082')
  const number = (where: 'header' | 'footer', align: 'left' | 'center' | 'right', text: string) =>
    setSetup(where === 'header' ? { header: text, headerAlign: align } : { footer: text, footerAlign: align })
  const today = new Date()
  const dates = [today.toLocaleDateString('en-GB'), today.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), today.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), today.toISOString().slice(0, 10), today.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })]
  return <>
    <Group title="Pages"><Btn big icon={<DocumentPageBreakRegular />} label="Page Break" keys="Ctrl+Enter" onClick={() => insertPageBreak(e)} /></Group>
    <Group title="Tables">
      <Drop big icon={<TableRegular />} label="Table">{(close) => <div className="table-pick" onMouseLeave={() => setSize([0, 0])}>
        <p>{size[0] ? `${size[1]} × ${size[0]} table` : 'Insert table'}</p>
        <div>{Array.from({ length: 80 }, (_, i) => {
          const r = Math.floor(i / 10) + 1
          const col = (i % 10) + 1
          return <button key={i} aria-label={`${col} columns, ${r} rows`} className={r <= size[0] && col <= size[1] ? 'on' : ''} onMouseEnter={() => setSize([r, col])}
            onClick={() => { e.chain().focus().insertTable({ rows: r, cols: col, withHeaderRow: false }).run(); close(); setSize([0, 0]) }} />
        })}</div>
      </div>}</Drop>
    </Group>
    <Group title="Illustrations">
      <Btn big icon={<ImageRegular />} label="Picture" onClick={() => file.current!.click()} />
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(ev) => { void insertImageFiles(e, [...ev.target.files!]); ev.target.value = '' }} />
      <Drop big icon={<ShapesRegular />} label="Shapes">{(close) => <div className="shapes">
        <div>{SHAPE_NAMES.map((n) => <button key={n} title={n} onClick={() => { void insertShape(e, n, fill); close() }}><img src={shapeUrl(n, fill, 28)} alt={n} /></button>)}</div>
        <label className="item">Fill colour <input type="color" value={fill} onChange={(ev) => setFill(ev.target.value)} /></label>
      </div>}</Drop>
    </Group>
    <Group title="Links"><Btn big icon={<LinkRegular />} label="Link" keys="Ctrl+K" onClick={() => dialog('link')} /></Group>
    <Group title="Header & Footer">
      <Btn big icon={<DocumentHeaderFooterRegular />} label="Header & Footer" onClick={() => dialog('header')} />
      <Drop big icon={<DocumentPageNumberRegular />} label="Page Number">{(close) => <>
        {([['footer', 'center', 'Bottom, centre'], ['footer', 'right', 'Bottom, right'], ['header', 'right', 'Top, right']] as const).map(([w, a, t]) => <Item key={t} onClick={() => { number(w, a, '{page}'); close() }}>{t}</Item>)}
        <Item onClick={() => { number('footer', 'center', 'Page {page} of {pages}'); close() }}>Page X of Y</Item>
        <hr />
        <Item onClick={() => {
          const strip = (t: string) => (/\{pages?\}/.test(t) ? t.replace(/Page \{page\} of \{pages\}|\{pages?\}/g, '').trim() : t)
          setSetup({ header: strip(setup.header), footer: strip(setup.footer) }); close()
        }}>Remove page numbers</Item>
      </>}</Drop>
    </Group>
    <Group title="Text & Symbols">
      <Drop big icon={<CalendarDateRegular />} label="Date">{(close) => dates.map((d) => <Item key={d} onClick={() => { e.chain().focus().insertContent(d).run(); close() }}>{d}</Item>)}</Drop>
      <Btn big icon={<LineHorizontal1Regular />} label="Line" onClick={() => e.chain().focus().setHorizontalRule().run()} />
      <Btn big icon={<OmegaRegular />} label="Symbol" onClick={() => dialog('symbol')} />
    </Group>
  </>
}

function Design({ setup, setSetup, dialog }: TabProps) {
  return <Group title="Page Background">
    <Drop big icon={<BookTemplateRegular />} label="Watermark">{(close) => <>
      {['DRAFT', 'CONFIDENTIAL', 'SAMPLE', 'DO NOT COPY'].map((t) => <Item key={t} active={setup.watermark === t} onClick={() => { setSetup({ watermark: t }); close() }}>{t}</Item>)}
      <hr /><Item onClick={() => { dialog('watermark'); close() }}>Custom watermark…</Item><Item onClick={() => { setSetup({ watermark: '' }); close() }}>Remove watermark</Item>
    </>}</Drop>
    <Drop big icon={<ColorBackgroundRegular />} label="Page Colour">{(close) => <Colors none="No colour" pick={(c) => { setSetup({ pageColor: c ?? '' }); close() }} />}</Drop>
    <Btn big icon={<DocumentBorderRegular />} label="Page Border" active={setup.border} onClick={() => setSetup({ border: !setup.border })} />
  </Group>
}

function Layout({ editor: e, s, setup, setSetup, dialog }: TabProps) {
  const wide = setup.width > setup.height
  const turn = (landscape: boolean) => { if (landscape !== wide) setSetup({ width: setup.height, height: setup.width }) }
  return <>
    <Group title="Page Setup">
      <Drop big icon={<DocumentMarginsRegular />} label="Margins">{(close) => <>
        {Object.entries(MARGINS).map(([k, [t, r, b, l]]) => <Item key={k} active={setup.marginTop === t && setup.marginLeft === l && setup.marginRight === r && setup.marginBottom === b}
          onClick={() => { setSetup({ marginTop: t, marginRight: r, marginBottom: b, marginLeft: l }); close() }}>{k}<small> top {(t * 0.03528).toFixed(2)} cm, sides {(l * 0.03528).toFixed(2)} cm</small></Item>)}
        <hr /><Item onClick={() => { dialog('page'); close() }}>Custom margins…</Item>
      </>}</Drop>
      <Drop big icon={<DocumentLandscapeRegular />} label="Orientation">{(close) => <>
        <Item active={!wide} onClick={() => { turn(false); close() }}>Portrait</Item><Item active={wide} onClick={() => { turn(true); close() }}>Landscape</Item>
      </>}</Drop>
      <Drop big icon={<DocumentRegular />} label="Size">{(close) => Object.entries(PAPER).map(([k, [w, h]]) =>
        <Item key={k} active={Math.abs(Math.min(setup.width, setup.height) - w) < 1 && Math.abs(Math.max(setup.width, setup.height) - h) < 1} onClick={() => { setSetup(wide ? { width: h, height: w } : { width: w, height: h }); close() }}>
          {k}<small> {(w * 0.03528).toFixed(1)} × {(h * 0.03528).toFixed(1)} cm</small></Item>)}</Drop>
      <Btn big icon={<DocumentPageBreakRegular />} label="Page Break" keys="Ctrl+Enter" onClick={() => insertPageBreak(e)} />
    </Group>
    <Group title="Indent"><Rows>
      <Num label="Left" unit="pt" value={s.indent} step={6} max={400} set={(n) => setBlockAttrs(e, { indentLeft: n || null })} />
      <Num label="First line" unit="pt" value={s.first} step={6} min={-200} max={200} set={(n) => setBlockAttrs(e, { firstLine: n || null })} />
    </Rows></Group>
    <Group title="Spacing"><Rows>
      <Num label="Before" unit="pt" value={s.before} step={6} max={200} set={(n) => setBlockAttrs(e, { spaceBefore: n })} />
      <Num label="After" unit="pt" value={s.after} step={6} max={200} set={(n) => setBlockAttrs(e, { spaceAfter: n })} />
      <Num label="Lines" value={s.line} step={0.25} min={0.5} max={6} set={(n) => setBlockAttrs(e, { lineSpacing: n })} />
    </Rows></Group>
  </>
}

const References = ({ editor: e }: TabProps) => <>
  <Group title="Table of Contents">
    <Btn big icon={<TextBulletListTreeRegular />} label="Table of Contents" onClick={() => insertToc(e, false)} />
    <Btn big icon={<ArrowRedoRegular />} label="Update Table" onClick={() => insertToc(e, true)} />
  </Group>
  <Group title="Captions"><Btn big icon={<ImageRegular />} label="Insert Caption" onClick={() => {
    let n = 1
    e.state.doc.descendants((x) => { if (x.attrs.styleName === 'Caption' && /^Figure \d/.test(x.textContent)) n++ })
    const at = e.state.selection.$from.after(1)
    e.chain().insertContentAt(at, { type: 'paragraph', attrs: { styleName: 'Caption' }, content: [{ type: 'text', text: `Figure ${n}: ` }] }).focus(at + `Figure ${n}: `.length + 1).run()
  }} /></Group>
</>

function Review({ editor: e, dialog }: TabProps) {
  const [spell, setSpell] = useState(e.view.dom.getAttribute('spellcheck') !== 'false')
  const [reading, setReading] = useState(false)
  return <>
    <Group title="Proofing">
      <Btn big icon={<TextProofingToolsRegular />} label="Check Spelling" active={spell} onClick={() => { e.view.dom.setAttribute('spellcheck', String(!spell)); setSpell(!spell); e.commands.focus() }} />
      <Btn big icon={<TextWordCountRegular />} label="Word Count" onClick={() => dialog('count')} />
    </Group>
    <Group title="Speech"><Btn big icon={reading ? <SpeakerMuteRegular /> : <ReadAloudRegular />} label={reading ? 'Stop Reading' : 'Read Aloud'} onClick={() => setReading(readAloud(e, () => setReading(false)))} /></Group>
  </>
}

const ViewTab = ({ view: v, setView }: TabProps) => <>
  <Group title="Show">
    <Btn big icon={<RulerRegular />} label="Ruler" active={v.ruler} onClick={() => setView({ ruler: !v.ruler })} />
    <Btn big icon={<NavigationRegular />} label="Navigation" active={v.pane === 'nav'} onClick={() => setView({ pane: v.pane === 'nav' ? null : 'nav' })} />
  </Group>
  <Group title="Zoom">
    <Btn big icon={<ZoomInRegular />} label="100%" onClick={() => setView({ zoom: 1 })} />
    <Rows>{[0.5, 0.75, 1.5].map((z) => <Btn key={z} text label={z * 100 + '%'} active={v.zoom === z} onClick={() => setView({ zoom: z })} />)}</Rows>
  </Group>
  <Group title="Views">
    <Btn big icon={<FullScreenMaximizeRegular />} label="Focus" onClick={() => setView({ focus: true, pane: null })} />
    <Btn big icon={<DarkThemeRegular />} label="Dark Mode" active={v.dark} onClick={() => setView({ dark: !v.dark })} />
  </Group>
</>

const Learn = ({ setView, dialog }: TabProps) => <Group title="Practice">
  <Btn big icon={<BookOpenRegular />} label="Lessons" onClick={() => setView({ pane: 'learn' })} />
  <Btn big icon={<DocumentTextRegular />} label="Shortcuts" onClick={() => dialog('keys')} />
</Group>

function TableTab({ editor: e, s }: TabProps) {
  const c = () => e.chain().focus()
  const borders = (noBorder: boolean) => {
    const { $from } = e.state.selection
    const tr = e.state.tr
    for (let d = $from.depth; d > 0; d--) {
      if ($from.node(d).type.name !== 'table') continue
      $from.node(d).descendants((n, pos) => { if (n.type.name === 'tableCell' || n.type.name === 'tableHeader') tr.setNodeMarkup($from.start(d) + pos, undefined, { ...n.attrs, noBorder }) })
      break
    }
    e.view.dispatch(tr)
  }
  return <>
    <Group title="Rows & Columns"><Rows>
      <Btn text icon={<TableInsertRowRegular />} label="Insert Above" onClick={() => c().addRowBefore().run()} />
      <Btn text icon={<TableInsertRowRegular />} label="Insert Below" onClick={() => c().addRowAfter().run()} />
      <Btn text icon={<TableDeleteRowRegular />} label="Delete Row" onClick={() => c().deleteRow().run()} />
    </Rows><Rows>
      <Btn text icon={<TableInsertColumnRegular />} label="Insert Left" onClick={() => c().addColumnBefore().run()} />
      <Btn text icon={<TableInsertColumnRegular />} label="Insert Right" onClick={() => c().addColumnAfter().run()} />
      <Btn text icon={<TableDeleteColumnRegular />} label="Delete Column" onClick={() => c().deleteColumn().run()} />
    </Rows></Group>
    <Group title="Merge">
      <Btn big icon={<TableCellsMergeRegular />} label="Merge Cells" disabled={!s.merge} onClick={() => c().mergeCells().run()} />
      <Btn big icon={<TableCellsSplitRegular />} label="Split Cell" disabled={!s.split} onClick={() => c().splitCell().run()} />
    </Group>
    <Group title="Design">
      <Drop big icon={<ColorBackgroundRegular />} label="Shading">{(close) => <Colors none="No colour" pick={(v) => { c().setCellAttribute('background', v).run(); close() }} />}</Drop>
      <Rows><Btn text icon={<BorderAllRegular />} label="All Borders" onClick={() => borders(false)} /><Btn text icon={<BorderNoneRegular />} label="No Borders" onClick={() => borders(true)} /></Rows>
    </Group>
    <Group title="Table"><Btn big icon={<DeleteRegular />} label="Delete Table" onClick={() => c().deleteTable().run()} /></Group>
  </>
}

