import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDownRegular } from '@fluentui/react-icons'

/** Ribbon buttons must not take focus, or the text selection they act on would disappear. */
const keep = (e: React.MouseEvent) => e.preventDefault()

interface BtnProps { icon?: ReactNode; label: string; text?: boolean; big?: boolean; active?: boolean; disabled?: boolean; keys?: string; onClick: () => void }
export function Btn({ icon, label, text, big, active, disabled, keys, onClick }: BtnProps) {
  return (
    <button className={`btn${big ? ' big' : ''}${active ? ' on' : ''}`} title={keys ? `${label} (${keys})` : label} aria-label={label} aria-pressed={active}
      disabled={disabled} onMouseDown={keep} onClick={onClick}>
      {icon && <span className="ico">{icon}</span>}
      {(text || big) && <span className="lbl">{label}</span>}
    </button>
  )
}

interface DropProps { icon?: ReactNode; label: string; text?: boolean; big?: boolean; disabled?: boolean; face?: ReactNode; onFace?: () => void; children: (close: () => void) => ReactNode }
/** A button that opens a menu. With `onFace` the main part acts and only the arrow opens the menu. */
export function Drop({ icon, label, text, big, disabled, face, onFace, children }: DropProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const picture = face ?? (icon && <span className="ico">{icon}</span>)
  return (
    <div className="drop" ref={ref}>
      {onFace && <button className="btn face" title={label} aria-label={label} disabled={disabled} onMouseDown={keep} onClick={onFace}>{picture}</button>}
      <button className={`btn${big ? ' big' : ''}${open ? ' on' : ''}${onFace || !picture ? ' arrow' : ''}`} title={label} aria-label={onFace ? label + ' options' : label}
        aria-expanded={open} disabled={disabled} onMouseDown={keep} onClick={() => setOpen(!open)}>
        {!onFace && picture}
        {(text || big) && <span className="lbl">{label}</span>}
        <ChevronDownRegular className="chev" />
      </button>
      {open && <Popup anchor={ref.current!} close={() => setOpen(false)}>{children(() => setOpen(false))}</Popup>}
    </div>
  )
}

function Popup({ anchor, close, children }: { anchor: HTMLElement; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState({ left: 0, top: 0 })
  useLayoutEffect(() => {
    const a = anchor.getBoundingClientRect()
    const p = ref.current!.getBoundingClientRect()
    setAt({ left: Math.max(4, Math.min(a.left, innerWidth - p.width - 8)), top: Math.max(4, Math.min(a.bottom + 2, innerHeight - p.height - 8)) })
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) close() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key) }
  }, [])
  const hold = (e: React.MouseEvent) => { if (!(e.target as HTMLElement).closest('input,select,textarea,label')) e.preventDefault() }
  return createPortal(<div className="popup" ref={ref} style={at} onMouseDown={hold}>{children}</div>, document.body)
}

export const Item = ({ icon, children, active, onClick }: { icon?: ReactNode; children: ReactNode; active?: boolean; onClick: () => void }) => (
  <button className={`item${active ? ' on' : ''}`} onClick={onClick}>{icon && <span className="ico">{icon}</span>}<span>{children}</span></button>
)
export const Group = ({ title, flex, children }: { title: string; flex?: boolean; children: ReactNode }) => (
  <div className={flex ? 'group flex' : 'group'} role="group" aria-label={title}><div className="group-body">{children}</div><div className="group-title">{title}</div></div>
)
export const Rows = ({ children }: { children: ReactNode }) => <div className="rows">{children}</div>
export const Row = ({ children }: { children: ReactNode }) => <div className="row">{children}</div>

const THEME = ['#ffffff', '#000000', '#e8e8e8', '#0e2841', '#156082', '#e97132', '#196b24', '#0f9ed5', '#a02b93', '#4ea72e']
const STANDARD = ['#c00000', '#ff0000', '#ffc000', '#ffff00', '#92d050', '#00b050', '#00b0f0', '#0070c0', '#002060', '#7030a0']
const mix = (hex: string, to: number, k: number) =>
  '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + to * k).toString(16).padStart(2, '0')).join('')
const SHADES = ([[255, 0.8], [255, 0.6], [255, 0.4], [0, 0.25], [0, 0.5]] as const).flatMap(([to, k], i) =>
  THEME.map((c) => (c === '#ffffff' ? mix(c, 0, (i + 1) * 0.1) : c === '#000000' ? mix(c, 255, 0.55 - i * 0.1) : mix(c, to, k))))

export function Colors({ none, pick }: { none: string; pick: (c: string | null) => void }) {
  const sw = (c: string, i: number) => <button key={i} className="sw" style={{ background: c }} title={c} aria-label={'Colour ' + c} onClick={() => pick(c)} />
  return (
    <div className="colors">
      <button className="item" onClick={() => pick(null)}>{none}</button>
      <div className="sw-grid">{THEME.map(sw)}</div>
      <div className="sw-grid">{SHADES.map(sw)}</div>
      <small>Standard colours</small>
      <div className="sw-grid">{STANDARD.map(sw)}</div>
      <label className="item">More colours… <input type="color" onChange={(e) => pick(e.target.value)} /></label>
    </div>
  )
}

interface NumProps { label: string; value: number; step?: number; min?: number; max?: number; unit?: string; set: (n: number) => void }
/** A number box that applies on Enter, blur or the arrows, so half-typed values never take effect. */
export function Num({ label, value, step = 1, min = 0, max = 999, unit, set }: NumProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const apply = (n: number) => { setDraft(null); if (!Number.isNaN(n)) set(Math.min(max, Math.max(min, Math.round(n * 100) / 100))) }
  return (
    <label className="num"><span>{label}</span>
      <input value={draft ?? String(Math.round(value * 100) / 100)} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={() => draft !== null && apply(parseFloat(draft))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && draft !== null) apply(parseFloat(draft))
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); apply(value + (e.key === 'ArrowUp' ? step : -step)) }
        }} />
      <span className="spin">
        <button type="button" tabIndex={-1} aria-label={label + ' up'} onMouseDown={keep} onClick={() => apply(value + step)}>▴</button>
        <button type="button" tabIndex={-1} aria-label={label + ' down'} onMouseDown={keep} onClick={() => apply(value - step)}>▾</button>
      </span>
      {unit && <em>{unit}</em>}
    </label>
  )
}

/** Editable box with a list, for font name and size. */
export function Combo({ label, value, options, width, font, set }: { label: string; value: string; options: string[]; width: number; font?: boolean; set: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <div className="combo" style={{ width }}>
      <input aria-label={label} title={label} value={draft ?? value} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          const typed = draft?.trim()
          if (e.key === 'Enter' && typed) {
            e.preventDefault()
            set(options.find((o) => o.toLowerCase() === typed.toLowerCase()) ?? typed)
            setDraft(null)
          }
          if (e.key === 'Escape') setDraft(null)
        }} />
      <Drop label={label + ' list'}>{(close) => <div className="scroll">{options.map((o) =>
        <button key={o} className={`item${o === value ? ' on' : ''}`} style={font ? { fontFamily: `"${o}"` } : undefined} onClick={() => { set(o); close() }}>{o}</button>)}</div>}</Drop>
    </div>
  )
}
