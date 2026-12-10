/** Our list style name to the character or .docx number format. */
export const BULLETS: Record<string, string> = { disc: '•', circle: '○', square: '▪', arrow: '➢', check: '✓', dash: '–' }
export const NUMBERS: Record<string, string> = {
  decimal: 'decimal', 'lower-alpha': 'lowerLetter', 'upper-alpha': 'upperLetter', 'lower-roman': 'lowerRoman', 'upper-roman': 'upperRoman',
}

export const HIGHLIGHTS: Record<string, string> = {
  yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff',
  red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080',
  darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000',
}

const NAMED: Record<string, string> = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', gray: '#808080', orange: '#ffa500', purple: '#800080' }

export function toHex(c?: string | null): string | null {
  if (!c) return null
  const v = c.trim().toLowerCase()
  if (/^#[0-9a-f]{6}$/.test(v)) return v
  if (/^#[0-9a-f]{3}$/.test(v)) return '#' + [...v.slice(1)].map((x) => x + x).join('')
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(v)
  if (m) return '#' + m.slice(1, 4).map((x) => Math.min(255, Number(x)).toString(16).padStart(2, '0')).join('')
  return NAMED[v] ?? null
}

export function toPt(v?: string | null): number | null {
  const n = parseFloat(v ?? '')
  if (!n) return null
  return /px$/.test(v!) ? n * 0.75 : /pt$/.test(v!) ? n : null
}
