import type { JSONContent } from '@tiptap/core'
import { DEFAULT_SETUP, emptyDoc, type InkDoc, type PageSetup } from './model'

type A = Record<string, any>
const p = (t = '', attrs: A = {}, marks: any[] = []): JSONContent => ({ type: 'paragraph', attrs, content: t ? [{ type: 'text', text: t, marks }] : [] })
const h = (level: number, t: string): JSONContent => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text: t }] })
const ul = (...t: string[]): JSONContent => ({ type: 'bulletList', content: t.map((x) => ({ type: 'listItem', content: [p(x)] })) })
const bold = [{ type: 'bold' }]
const table = (rows: string[][]): JSONContent => ({
  type: 'table', content: rows.map((r, i) => ({
    type: 'tableRow', content: r.map((c) => ({ type: 'tableCell', attrs: i ? {} : { background: '#dae9f8' }, content: [p(c, { textAlign: 'center' }, i ? [] : bold)] })),
  })),
})
const make = (content: JSONContent[], setup: Partial<PageSetup> = {}) => (): InkDoc => ({ content: { type: 'doc', content }, setup: { ...DEFAULT_SETUP, ...setup } })
const big = (size: number, color = '#0f4761') => [{ type: 'textStyle', attrs: { fontSize: size + 'pt', color } }]
const mid = { textAlign: 'center' }
const right = { textAlign: 'right' }
const landscape = { width: DEFAULT_SETUP.height, height: DEFAULT_SETUP.width }

export const TEMPLATES: { name: string; make: () => InkDoc }[] = [
  { name: 'Blank document', make: emptyDoc },
  {
    name: 'Leave application', make: make([
      p('To'), p('The Principal'), p('[School name]'), p('[Date]', right), p('Subject: Application for leave', {}, bold), p('Respected Sir/Madam,'),
      p('I am [your name], a student of class [class]. I could not attend school from [date] to [date] because [reason]. I request you to kindly grant me leave for these days.', { firstLine: 36, textAlign: 'justify' }),
      p('Thanking you,'), p('Yours obediently,', right), p('[Your name]', right), p('Class [class], Roll no. [number]', right)]),
  },
  {
    name: 'Resume', make: make([
      p('[Your Name]', { styleName: 'Title' }), p('[Phone]  |  [Email]  |  [City]', { styleName: 'Subtitle' }), { type: 'horizontalRule' },
      h(2, 'Objective'), p('[One or two sentences about the work you want to do.]'),
      h(2, 'Education'), table([['Exam', 'School / College', 'Year', 'Result'], ['', '', '', ''], ['', '', '', '']]),
      h(2, 'Skills'), ul('[Skill]', '[Skill]', '[Skill]'), h(2, 'Experience'), p('[Work, projects or volunteering]'), h(2, 'Languages'), p('[Languages you speak]')]),
  },
  {
    name: 'School project', make: make([
      p(), p(), p(), p('[Project Title]', { styleName: 'Title', ...mid }), p('[Subject]', { styleName: 'Subtitle', ...mid }), p(), p(),
      p('Submitted by: [Your name]', mid), p('Class: [Class]    Roll no.: [Number]', mid), p('[School name]', mid), { type: 'pageBreak' },
      h(1, 'Introduction'), p('[What is this project about?]'), h(1, 'Materials'), ul('[Item]', '[Item]'), h(1, 'Method'), p('[What did you do?]'),
      h(1, 'Result'), p('[What did you find?]'), h(1, 'Conclusion'), p('[What did you learn?]')], { border: true, footer: 'Page {page} of {pages}' }),
  },
  {
    name: 'Certificate', make: make([
      p('[School Name]', { ...mid, spaceBefore: 36 }, big(22, '#404040')), p('Certificate of Achievement', mid, big(40)), p('This certificate is presented to', mid, big(16, '#404040')),
      p('[Student Name]', mid, big(32, '#c00000')), p('for [achievement]', mid, big(16, '#404040')), p('Date: ______________          Principal: ______________', { ...mid, spaceBefore: 48 })],
      { ...landscape, border: true }),
  },
  {
    name: 'Timetable', make: make([
      p('Class Timetable', { styleName: 'Title', ...mid }),
      table([['Day', '1', '2', '3', '4', '5', '6'], ...['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d) => [d, '', '', '', '', '', ''])]), p()], landscape),
  },
]
