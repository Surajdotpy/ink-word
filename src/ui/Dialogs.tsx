import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Editor } from '@tiptap/core'
import { DismissRegular } from '@fluentui/react-icons'
import type { Align, PageSetup } from '../model'
import { countText } from '../editor/actions'
import { Num } from './controls'

export type DialogName = 'link' | 'header' | 'symbol' | 'watermark' | 'page' | 'count' | 'keys'

export function Modal({ title, close, children, buttons }: { title: string; close: () => void; children: ReactNode; buttons?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return (
    <dialog ref={ref} className="modal" onCancel={(e) => { e.preventDefault(); close() }}>
      <header><h2>{title}</h2><button className="btn" aria-label="Close" onClick={close}><DismissRegular /></button></header>
      <div className="modal-body">{children}</div>
      {buttons && <footer>{buttons}</footer>}
    </dialog>
  )
}

interface Props { name: DialogName; editor: Editor; setup: PageSetup; setSetup: (p: Partial<PageSetup>) => void; pages: number; close: () => void }

export function Dialogs(p: Props) {
  const D = { link: LinkBox, header: HeaderBox, symbol: SymbolBox, watermark: WatermarkBox, page: PageBox, count: CountBox, keys: KeysBox }[p.name]
  return <D {...p} />
}

const OkCancel = ({ ok, close, label = 'OK' }: { ok: () => void; close: () => void; label?: string }) => <><button className="primary" onClick={ok}>{label}</button><button onClick={close}>Cancel</button></>

function LinkBox({ editor: e, close }: Props) {
  const { from, to, empty } = e.state.selection
  const current = (e.getAttributes('link').href as string) ?? ''
  const [text, setText] = useState(empty ? '' : e.state.doc.textBetween(from, to, ' '))
  const [href, setHref] = useState(current)
  const [bad, setBad] = useState(false)
  const ok = () => {
    let url = href.trim()
    if (/^[^\s@:/]+@[^\s@]+$/.test(url)) url = 'mailto:' + url
    else if (url && !/^(https?|mailto):/i.test(url)) url = 'https://' + url
    if (!/^(https?:\/\/[^\s]+|mailto:[^\s]+)$/i.test(url)) return setBad(true)
    const c = e.chain().focus()
    if (empty && !current) c.insertContent([{ type: 'text', text: text || url, marks: [{ type: 'link', attrs: { href: url } }] }, { type: 'text', text: ' ' }]).run()
    else c.extendMarkRange('link').setLink({ href: url }).run()
    close()
  }
  return (
    <Modal title="Insert Link" close={close} buttons={<>{current && <button onClick={() => { e.chain().focus().extendMarkRange('link').unsetLink().run(); close() }}>Remove link</button>}<OkCancel ok={ok} close={close} /></>}>
      {empty && !current && <label className="field">Text to display<input value={text} onChange={(x) => setText(x.target.value)} /></label>}
      <label className="field">Address<input autoFocus value={href} placeholder="www.example.com or name@example.com" onChange={(x) => { setHref(x.target.value); setBad(false) }} onKeyDown={(x) => x.key === 'Enter' && ok()} /></label>
      {bad && <p className="error">Enter a web address or an email address.</p>}
    </Modal>
  )
}

function HeaderBox({ setup, setSetup, close }: Props) {
  const [s, set] = useState(setup)
  const edge = (k: 'header' | 'footer', title: string) => {
    const a = (k + 'Align') as 'headerAlign' | 'footerAlign'
    return (
      <fieldset><legend>{title}</legend>
        <input aria-label={title + ' text'} autoFocus={k === 'header'} value={s[k]} onChange={(e) => set({ ...s, [k]: e.target.value })} />
        <div className="line">
          <select aria-label={title + ' position'} value={s[a]} onChange={(e) => set({ ...s, [a]: e.target.value as Align })}><option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option></select>
          <button onClick={() => set({ ...s, [k]: s[k] + '{page}' })}>+ Page number</button>
          <button onClick={() => set({ ...s, [k]: s[k] + '{pages}' })}>+ Total pages</button>
        </div>
      </fieldset>
    )
  }
  const ok = () => { setSetup({ header: s.header, headerAlign: s.headerAlign, footer: s.footer, footerAlign: s.footerAlign }); close() }
  return <Modal title="Header & Footer" close={close} buttons={<OkCancel ok={ok} close={close} />}>{edge('header', 'Header')}{edge('footer', 'Footer')}<p className="note">{'{page}'} and {'{pages}'} become the page number and the total on every page.</p></Modal>
}

function WatermarkBox({ setup, setSetup, close }: Props) {
  const [t, set] = useState(setup.watermark)
  const ok = () => { setSetup({ watermark: t.trim() }); close() }
  return <Modal title="Custom Watermark" close={close} buttons={<OkCancel ok={ok} close={close} />}><label className="field">Text<input autoFocus maxLength={40} value={t} onChange={(e) => set(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok()} /></label></Modal>
}

function PageBox({ setup, setSetup, close }: Props) {
  const CM = 28.3465
  const [s, set] = useState(setup)
  const box = (k: 'marginTop' | 'marginBottom' | 'marginLeft' | 'marginRight', label: string) => {
    const side = k === 'marginTop' || k === 'marginBottom' ? s.height : s.width
    return <Num label={label} unit="cm" value={s[k] / CM} step={0.25} max={Math.floor((side * 0.4) / CM)} set={(n) => set((o) => ({ ...o, [k]: n * CM }))} />
  }
  const ok = () => { setSetup({ marginTop: s.marginTop, marginBottom: s.marginBottom, marginLeft: s.marginLeft, marginRight: s.marginRight }); close() }
  return <Modal title="Custom Margins" close={close} buttons={<OkCancel ok={ok} close={close} />}><div className="two">{box('marginTop', 'Top')}{box('marginBottom', 'Bottom')}{box('marginLeft', 'Left')}{box('marginRight', 'Right')}</div></Modal>
}

const SYMBOLS: Record<string, string> = {
  Common: '© ® ™ ° § ¶ † ‡ • … – — ‘ ’ “ ” « » ¿ ¡ № ✓ ✗ ★ ☆ ♥ ☎ ✉ ☺',
  Currency: '₹ $ € £ ¥ ¢ ৳ ₨ ₩ ₽ ₿',
  Mathematics: '± × ÷ = ≠ ≈ ≡ < > ≤ ≥ ∞ √ ∛ ∑ ∏ ∫ ∂ ∆ ∇ ∈ ∉ ⊂ ⊆ ∪ ∩ ∅ ∠ ⊥ ∥ ∴ ∵ ½ ⅓ ¼ ¾ ¹ ² ³ ⁴ ⁿ ₁ ₂ ₃',
  Greek: 'α β γ δ ε ζ η θ ι κ λ μ ν ξ ο π ρ σ τ υ φ χ ψ ω Γ Δ Θ Λ Ξ Π Σ Φ Ψ Ω',
  Arrows: '← ↑ → ↓ ↔ ↕ ⇐ ⇒ ⇔ ➔ ➢ ⇌ ↩ ↪',
  Letters: 'á à â ä ã å æ ç é è ê ë í ì î ï ñ ó ò ô ö õ ø œ ß ú ù û ü ý ÿ',
}
const SymbolBox = ({ editor: e, close }: Props) => (
  <Modal title="Symbol" close={close} buttons={<button onClick={close}>Close</button>}>
    {Object.entries(SYMBOLS).map(([k, v]) => <section key={k}><h3>{k}</h3><div className="symbols">{v.split(' ').map((c) => <button key={c} onClick={() => e.commands.insertContent({ type: 'text', text: c })}>{c}</button>)}</div></section>)}
  </Modal>
)

function CountBox({ editor: e, pages, close }: Props) {
  const { from, to, empty } = e.state.selection
  const d = e.state.doc
  const c = countText(empty ? d.textBetween(0, d.content.size, '\n', ' ') : d.textBetween(from, to, '\n', ' '))
  let paragraphs = 0
  d.nodesBetween(empty ? 0 : from, empty ? d.content.size : to, (n) => { if (n.isTextblock && n.textContent.trim()) paragraphs++ })
  const rows: [string, number][] = [...(empty ? [['Pages', pages] as [string, number]] : []), ['Words', c.words], ['Characters (no spaces)', c.noSpaces], ['Characters (with spaces)', c.chars], ['Paragraphs', paragraphs]]
  return <Modal title={empty ? 'Word Count' : 'Word Count (selection)'} close={close} buttons={<button className="primary" onClick={close}>Close</button>}><table className="facts"><tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v.toLocaleString()}</td></tr>)}</tbody></table></Modal>
}

const KEYS = [
  ['Ctrl+N / O / S', 'New / Open / Save'], ['F12', 'Save as'], ['Ctrl+P', 'Print or save as PDF'], ['Ctrl+Z / Y', 'Undo / Redo'], ['Ctrl+X / C / V', 'Cut / Copy / Paste'],
  ['Ctrl+A', 'Select all'], ['Ctrl+F / H', 'Find / Replace'], ['Ctrl+B / I / U', 'Bold / Italic / Underline'], ['Ctrl+[ / ]', 'Smaller / Bigger text'], ['Shift+F3', 'Change case'],
  ['Ctrl+L / E / R / J', 'Left / Centre / Right / Justify'], ['Ctrl+1 / 5 / 2', 'Line spacing 1 / 1.5 / 2'], ['Ctrl+Alt+1 to 4', 'Heading 1 to 4'], ['Ctrl+M', 'Increase indent'],
  ['Ctrl+= / Ctrl+Shift+=', 'Subscript / Superscript'], ['Ctrl+Enter', 'Page break'], ['Shift+Enter', 'New line, same paragraph'], ['Ctrl+K', 'Link'],
]
const KeysBox = ({ close }: Props) => <Modal title="Keyboard Shortcuts" close={close} buttons={<button className="primary" onClick={close}>Close</button>}><table className="facts"><tbody>{KEYS.map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}</tbody></table></Modal>
