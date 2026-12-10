import type { Editor } from '@tiptap/core'

const load = (src: string) =>
  new Promise<HTMLImageElement>((ok, fail) => {
    const i = new Image()
    i.onload = () => ok(i)
    i.onerror = () => fail(new Error('This picture could not be read.'))
    i.src = src
  })

/** Keeps PNG, JPEG and GIF as they are; other formats and very large photos are re-encoded. */
async function readImage(file: Blob): Promise<{ src: string; width: number; height: number }> {
  const raw = await new Promise<string>((ok, fail) => {
    const r = new FileReader()
    r.onload = () => ok(r.result as string)
    r.onerror = () => fail(r.error)
    r.readAsDataURL(file)
  })
  const img = await load(raw)
  const w = img.naturalWidth || 300
  const h = img.naturalHeight || 300
  const MAX = 2000
  if (/^data:image\/(png|jpeg|gif);/.test(raw) && w <= MAX && h <= MAX) return { src: raw, width: w, height: h }
  const k = Math.min(1, MAX / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.round(w * k)
  c.height = Math.round(h * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  const src = raw.startsWith('data:image/jpeg') ? c.toDataURL('image/jpeg', 0.88) : c.toDataURL('image/png')
  return { src, width: c.width, height: c.height }
}

export async function insertImageFiles(editor: Editor, files: Blob[], at?: number) {
  for (const f of files) {
    try {
      const i = await readImage(f)
      const k = Math.min(1, editor.view.dom.clientWidth / i.width)
      const node = { type: 'image', attrs: { src: i.src, alt: (f as File).name ?? '', width: Math.round(i.width * k), height: Math.round(i.height * k) } }
      if (at !== undefined) editor.chain().focus().insertContentAt(at, node).run()
      else editor.chain().focus().insertContent(node).run()
    } catch (e) {
      alert((e as Error).message)
    }
  }
}

const star = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 19 : 47
  const a = (Math.PI * i) / 5 - Math.PI / 2
  return `${(50 + r * Math.cos(a)).toFixed(1)},${(52 + r * Math.sin(a)).toFixed(1)}`
}).join(' ')

const SHAPES: Record<string, string> = {
  Rectangle: '<rect x="3" y="18" width="94" height="64"/>',
  'Rounded rectangle': '<rect x="3" y="18" width="94" height="64" rx="12"/>',
  Oval: '<ellipse cx="50" cy="50" rx="47" ry="34"/>',
  Circle: '<circle cx="50" cy="50" r="46"/>',
  Triangle: '<polygon points="50,5 96,94 4,94"/>',
  Diamond: '<polygon points="50,4 96,50 50,96 4,50"/>',
  Hexagon: '<polygon points="26,10 74,10 97,50 74,90 26,90 3,50"/>',
  Star: `<polygon points="${star}"/>`,
  'Right arrow': '<polygon points="3,35 60,35 60,14 97,50 60,86 60,65 3,65"/>',
  'Left arrow': '<polygon points="97,35 40,35 40,14 3,50 40,86 40,65 97,65"/>',
  Line: '<line x1="3" y1="50" x2="97" y2="50"/>',
  'Speech bubble': '<path d="M14 10H86Q96 10 96 20V58Q96 68 86 68H44L22 92V68H14Q4 68 4 58V20Q4 10 14 10Z"/>',
}
export const SHAPE_NAMES = Object.keys(SHAPES)
export const shapeUrl = (name: string, fill: string, size: number) =>
  'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100" fill="${fill}" stroke="#1f3864" stroke-width="2.5" stroke-linejoin="round">${SHAPES[name]}</svg>`)

export async function insertShape(editor: Editor, name: string, fill: string) {
  const img = await load(shapeUrl(name, fill, 480))
  const c = document.createElement('canvas')
  c.width = c.height = 480
  c.getContext('2d')!.drawImage(img, 0, 0, 480, 480)
  editor.chain().focus().insertContent({ type: 'image', attrs: { src: c.toDataURL('image/png'), alt: name, width: 160, height: 160 } }).run()
}
