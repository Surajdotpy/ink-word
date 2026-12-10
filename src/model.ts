import type { JSONContent } from '@tiptap/core'

export type Align = 'left' | 'center' | 'right'

/** Page measurements are in points (1/72 inch). Header and footer may contain {page} and {pages}. */
export interface PageSetup {
  width: number
  height: number
  marginTop: number
  marginRight: number
  marginBottom: number
  marginLeft: number
  header: string
  headerAlign: Align
  footer: string
  footerAlign: Align
  watermark: string
  pageColor: string
  border: boolean
}

export interface InkDoc {
  content: JSONContent
  setup: PageSetup
}

export const PX = 96 / 72
export const PAPER: Record<string, [number, number]> = {
  A4: [595.3, 841.9],
  Letter: [612, 792],
  Legal: [612, 1008],
  A3: [841.9, 1190.55],
  A5: [419.55, 595.3],
}
/** top, right, bottom, left */
export const MARGINS: Record<string, [number, number, number, number]> = {
  Normal: [72, 72, 72, 72],
  Narrow: [36, 36, 36, 36],
  Moderate: [72, 54, 72, 54],
  Wide: [72, 144, 72, 144],
}
export const DEFAULT_SETUP: PageSetup = {
  width: PAPER.A4[0], height: PAPER.A4[1],
  marginTop: 72, marginRight: 72, marginBottom: 72, marginLeft: 72,
  header: '', headerAlign: 'left', footer: '', footerAlign: 'center',
  watermark: '', pageColor: '', border: false,
}
export const emptyDoc = (): InkDoc => ({
  content: { type: 'doc', content: [{ type: 'paragraph' }] },
  setup: { ...DEFAULT_SETUP },
})

/** One table drives the on-screen CSS, the style gallery and styles.xml. */
export interface StyleDef {
  id: string
  name: string
  font: string
  size: number
  color: string
  italic?: boolean
  before: number
  after: number
  line: number
  align?: 'center'
  indent?: number
  heading?: number
}
const H = 'Calibri Light'
export const STYLES: StyleDef[] = [
  { id: 'Normal', name: 'Normal', font: 'Calibri', size: 11, color: '#000000', before: 0, after: 8, line: 1.15 },
  { id: 'NoSpacing', name: 'No Spacing', font: 'Calibri', size: 11, color: '#000000', before: 0, after: 0, line: 1 },
  { id: 'Heading1', name: 'Heading 1', font: H, size: 20, color: '#0f4761', before: 18, after: 4, line: 1.15, heading: 1 },
  { id: 'Heading2', name: 'Heading 2', font: H, size: 16, color: '#0f4761', before: 8, after: 4, line: 1.15, heading: 2 },
  { id: 'Heading3', name: 'Heading 3', font: H, size: 14, color: '#0f4761', before: 8, after: 4, line: 1.15, heading: 3 },
  { id: 'Heading4', name: 'Heading 4', font: 'Calibri', size: 11, color: '#0f4761', italic: true, before: 4, after: 2, line: 1.15, heading: 4 },
  { id: 'Title', name: 'Title', font: H, size: 28, color: '#000000', before: 0, after: 4, line: 1 },
  { id: 'Subtitle', name: 'Subtitle', font: 'Calibri', size: 14, color: '#595959', before: 0, after: 8, line: 1.15 },
  { id: 'Quote', name: 'Quote', font: 'Calibri', size: 11, color: '#404040', italic: true, before: 8, after: 8, line: 1.15, align: 'center' },
  { id: 'IntenseQuote', name: 'Intense Quote', font: 'Calibri', size: 11, color: '#0f4761', italic: true, before: 18, after: 18, line: 1.15, align: 'center', indent: 43 },
  { id: 'Caption', name: 'Caption', font: 'Calibri', size: 9, color: '#0e2841', italic: true, before: 0, after: 10, line: 1 },
]
export const styleById = (id?: string | null) => STYLES.find((s) => s.id === id) ?? STYLES[0]
export const styleOfNode = (n: { type?: string; attrs?: Record<string, any> | null }) =>
  n.type === 'heading' ? styleById('Heading' + (n.attrs?.level ?? 1)) : styleById(n.attrs?.styleName)

/** Text fonts have a natural line of about 1.2 em; a line-spacing multiple applies to that. */
export const LINE = 1.2

export function styleSheet(): string {
  return STYLES.map((s) => {
    const sel = s.heading ? `.ProseMirror h${s.heading}` : s.id === 'Normal' ? '.ProseMirror p' : `.ProseMirror p[data-style="${s.id}"]`
    return `${sel}{font-family:"${s.font}",Calibri,Carlito,"Segoe UI",sans-serif;font-size:${s.size}pt;color:${s.color};font-weight:400;` +
      `font-style:${s.italic ? 'italic' : 'normal'};padding:${s.before}pt 0 ${s.after}pt;line-height:${(s.line * LINE).toFixed(3)};` +
      `text-align:${s.align ?? 'left'};margin:0 ${s.indent ?? 0}pt}`
  }).join('\n') + `\n.ProseMirror td p:not([data-style]),.ProseMirror th p:not([data-style]){padding-bottom:0;line-height:${LINE}}`
}
