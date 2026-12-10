import { Extension, Node, mergeAttributes, type Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Color, FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style'
import Highlight from '@tiptap/extension-highlight'
import TextAlign from '@tiptap/extension-text-align'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { Plugin } from '@tiptap/pm/state'
import { LINE } from '../model'
import { insertImageFiles } from './images'
import { Search } from './search'

/** A paragraph measurement in points, kept in a data attribute and shown through one CSS property. */
const points = (name: string, css: string) => ({
  default: null as number | null,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute('data-' + name.toLowerCase())
    return v === null || Number.isNaN(Number(v)) ? null : Number(v)
  },
  renderHTML: (a: Record<string, any>) =>
    a[name] === null || a[name] === undefined ? {} : { ['data-' + name.toLowerCase()]: String(a[name]), style: `${css}:${a[name]}pt` },
})

const plain = (name: string, data: string) => ({
  default: null as string | null,
  parseHTML: (el: HTMLElement) => el.getAttribute(data),
  renderHTML: (a: Record<string, any>) => (a[name] ? { [data]: a[name] } : {}),
})

const ParagraphFormat = Extension.create({
  name: 'paragraphFormat',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          indentLeft: points('indentLeft', 'margin-left'),
          firstLine: points('firstLine', 'text-indent'),
          spaceBefore: points('spaceBefore', 'padding-top'),
          spaceAfter: points('spaceAfter', 'padding-bottom'),
          lineSpacing: {
            default: null,
            parseHTML: (el) => Number(el.getAttribute('data-line')) || null,
            renderHTML: (a) => (a.lineSpacing ? { 'data-line': String(a.lineSpacing), style: `line-height:${(a.lineSpacing * LINE).toFixed(3)}` } : {}),
          },
        },
      },
      { types: ['paragraph'], attributes: { styleName: plain('styleName', 'data-style') } },
      { types: ['bulletList', 'orderedList'], attributes: { listStyle: plain('listStyle', 'data-list') } },
      {
        types: ['tableCell', 'tableHeader'],
        attributes: {
          background: {
            default: null,
            parseHTML: (el) => el.getAttribute('data-bg'),
            renderHTML: (a) => (a.background ? { 'data-bg': a.background, style: `background-color:${a.background}` } : {}),
          },
          noBorder: {
            default: false,
            parseHTML: (el) => el.hasAttribute('data-noborder'),
            renderHTML: (a) => (a.noBorder ? { 'data-noborder': '' } : {}),
          },
        },
      },
    ]
  },
})

const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  parseHTML: () => [{ tag: 'div[data-page-break]' }],
  renderHTML: () => ['div', { 'data-page-break': '', class: 'page-break' }, ['span', 'Page Break']],
})

const InkImage = Node.create({
  name: 'image',
  group: 'inline',
  inline: true,
  atom: true,
  draggable: true,
  addAttributes: () => ({ src: { default: '' }, alt: { default: '' }, width: { default: null }, height: { default: null } }),
  // Embedded pictures only: a document must never need the network.
  parseHTML: () => [{ tag: 'img[src^="data:image/"]' }],
  renderHTML: ({ HTMLAttributes }) => ['img', mergeAttributes(HTMLAttributes)],
  addNodeView() {
    return ({ node, editor, getPos }) => {
      let current = node
      const dom = document.createElement('span')
      dom.className = 'ink-image'
      const img = document.createElement('img')
      dom.append(img)
      const paint = () => {
        img.src = current.attrs.src
        img.alt = current.attrs.alt ?? ''
        img.style.width = current.attrs.width ? current.attrs.width + 'px' : ''
      }
      paint()
      for (const corner of ['nw', 'ne', 'sw', 'se']) {
        const grip = document.createElement('i')
        grip.className = 'grip ' + corner
        grip.onpointerdown = (e) => {
          e.preventDefault()
          e.stopPropagation()
          const x0 = e.clientX
          const w = img.offsetWidth
          const ratio = img.offsetHeight / w
          const scale = img.getBoundingClientRect().width / w || 1
          const dir = corner.includes('e') ? 1 : -1
          const max = editor.view.dom.clientWidth
          const move = (ev: PointerEvent) => {
            img.style.width = Math.max(24, Math.min(max, w + (dir * (ev.clientX - x0)) / scale)) + 'px'
          }
          const up = () => {
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
            const pos = getPos()
            const width = Math.round(img.offsetWidth)
            if (typeof pos === 'number')
              editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, width, height: Math.round(width * ratio) }))
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', up)
        }
        dom.append(grip)
      }
      return {
        dom,
        update: (n) => {
          if (n.type !== current.type) return false
          current = n
          paint()
          return true
        },
        stopEvent: (e) => !!(e.target as HTMLElement).classList?.contains('grip'),
        ignoreMutation: () => true,
      }
    }
  },
  addProseMirrorPlugins() {
    const editor = this.editor
    const pictures = (dt: DataTransfer | null) => [...(dt?.files ?? [])].filter((f) => f.type.startsWith('image/'))
    return [
      new Plugin({
        props: {
          handlePaste: (_v, e) => {
            const f = pictures(e.clipboardData)
            if (!f.length || e.clipboardData?.getData('text/plain')) return false
            void insertImageFiles(editor, f)
            return true
          },
          handleDrop: (view, e) => {
            const f = pictures(e.dataTransfer)
            if (!f.length) return false
            e.preventDefault()
            void insertImageFiles(editor, f, view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos)
            return true
          },
        },
      }),
    ]
  },
})

export interface TocEntry { level: number; text: string; page: number }
const Toc = Node.create({
  name: 'toc',
  group: 'block',
  atom: true,
  addAttributes: () => ({
    entries: {
      default: [],
      parseHTML: (el: HTMLElement) => { try { return JSON.parse(el.getAttribute('data-toc') || '[]') } catch { return [] } },
      renderHTML: (a: Record<string, any>) => ({ 'data-toc': JSON.stringify(a.entries) }),
    },
  }),
  parseHTML: () => [{ tag: 'div[data-toc]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div', mergeAttributes(HTMLAttributes, { class: 'toc' }),
    ['div', { class: 'toc-title' }, 'Contents'],
    ...(node.attrs.entries as TocEntry[]).map((e) => [
      'div', { class: 'toc-row', style: `padding-left:${(e.level - 1) * 14}pt` },
      ['span', e.text || ' '], ['i', { class: 'dots' }], ['span', String(e.page)],
    ]),
  ] as any,
})

export function setBlockAttrs(e: Editor, attrs: Record<string, any>) {
  const { tr, selection, doc } = e.state
  selection.ranges.forEach((r) =>
    doc.nodesBetween(r.$from.pos, r.$to.pos, (n, pos) => {
      if (!n.isTextblock) return
      const known = Object.fromEntries(Object.entries(attrs).filter(([k]) => k in n.attrs))
      tr.setNodeMarkup(pos, undefined, { ...n.attrs, ...known })
    }))
  e.view.dispatch(tr)
  return true
}

export function changeIndent(e: Editor, dir: 1 | -1) {
  if (e.isActive('listItem')) {
    const c = e.chain().focus()
    return (dir > 0 ? c.sinkListItem('listItem') : c.liftListItem('listItem')).run()
  }
  const { tr, selection, doc } = e.state
  doc.nodesBetween(selection.from, selection.to, (n, pos) => {
    if (!n.isTextblock) return
    tr.setNodeMarkup(pos, undefined, { ...n.attrs, indentLeft: Math.max(0, (n.attrs.indentLeft ?? 0) + dir * 36) || null })
  })
  e.view.dispatch(tr)
  return true
}

const CLEAR = { textAlign: null, indentLeft: null, firstLine: null, spaceBefore: null, spaceAfter: null, lineSpacing: null }
export function applyStyle(e: Editor, id: string) {
  const level = /^Heading(\d)$/.exec(id)?.[1]
  const c = e.chain().focus()
  return (level
    ? c.setNode('heading', { ...CLEAR, level: Number(level) })
    : c.setNode('paragraph', { ...CLEAR, styleName: id === 'Normal' ? null : id })).run()
}

export const insertPageBreak = (e: Editor) =>
  e.chain().focus().insertContent([{ type: 'pageBreak' }, { type: 'paragraph' }]).run()

export const fontSizeOf = (e: Editor, fallback: number) => parseFloat(e.getAttributes('textStyle').fontSize) || fallback

const Keys = Extension.create({
  name: 'inkKeys',
  // Above the list and table keymaps is not wanted: they return false when they do not apply.
  priority: 50,
  addKeyboardShortcuts() {
    const e = this.editor
    const line = (n: number) => () => setBlockAttrs(e, { lineSpacing: n })
    return {
      Tab: () => (e.isActive('listItem') ? true : e.commands.insertContent('\t')),
      'Shift-Tab': () => true,
      'Mod-l': () => e.commands.setTextAlign('left'),
      'Mod-e': () => e.commands.setTextAlign('center'),
      'Mod-r': () => e.commands.setTextAlign('right'),
      'Mod-j': () => e.commands.setTextAlign('justify'),
      'Mod-1': line(1),
      'Mod-2': line(2),
      'Mod-5': line(1.5),
      'Mod-=': () => e.commands.toggleSubscript(),
      'Mod-Shift-=': () => e.commands.toggleSuperscript(),
      'Mod-Shift-+': () => e.commands.toggleSuperscript(),
      'Mod-Space': () => e.commands.unsetAllMarks(),
      'Mod-m': () => changeIndent(e, 1),
      'Mod-Shift-m': () => changeIndent(e, -1),
    }
  },
})

const PageBreakKey = Extension.create({
  name: 'pageBreakKey',
  priority: 1000, // ahead of the hard-break shortcut on the same keys
  addKeyboardShortcuts() {
    return { 'Mod-Enter': () => insertPageBreak(this.editor) }
  },
})

export const baseExtensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3, 4] },
    blockquote: false,
    codeBlock: false,
    code: false,
    link: { openOnClick: false, autolink: true },
    trailingNode: { node: 'paragraph', notAfter: ['heading', 'bulletList', 'orderedList'] },
    undoRedo: { depth: 300 },
    dropcursor: { color: '#2b5fb8', width: 2 },
  }),
  TextStyle, Color, FontFamily, FontSize,
  Highlight.configure({ multicolor: true }),
  TextAlign.configure({ types: ['paragraph', 'heading'], defaultAlignment: null as any }),
  Subscript.extend({ excludes: 'superscript', addKeyboardShortcuts: () => ({}) }),
  Superscript.extend({ excludes: 'subscript', addKeyboardShortcuts: () => ({}) }),
  Table.configure({ resizable: true, cellMinWidth: 24 }), TableRow, TableHeader, TableCell,
  ParagraphFormat, PageBreak, InkImage, Toc, Search, Keys, PageBreakKey,
]
