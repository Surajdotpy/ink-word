import type { JSONContent } from '@tiptap/core'
import type { PageSetup } from '../model'

export interface Check { doc: JSONContent; setup: PageSetup }
export interface Lesson { id: string; title: string; about: string; start: string[]; steps: { do: string; hint: string; done: (c: Check) => boolean }[] }

const nodes = (n: JSONContent): JSONContent[] => [n, ...(n.content ?? []).flatMap(nodes)]
const find = (c: Check, type: string) => nodes(c.doc).filter((n) => n.type === type)
const text = (n: JSONContent) => nodes(n).map((x) => x.text ?? '').join('')
/** All text in the document that carries a mark. */
const marked = (c: Check, mark: string, ok: (a: any) => boolean = () => true) =>
  nodes(c.doc).filter((n) => n.marks?.some((m) => m.type === mark && ok(m.attrs ?? {}))).map((n) => n.text ?? '').join(' ').toLowerCase()
const para = (c: Check, includes: string) => nodes(c.doc).find((n) => (n.type === 'paragraph' || n.type === 'heading') && text(n).toLowerCase().includes(includes))

export const LESSONS: Lesson[] = [
  {
    id: 'typing', title: '1. Type and format text', about: 'Make words bold, italic and underlined, and change their size and colour.',
    start: ['My School', 'Our school opens at eight in the morning.', 'We must keep the classroom clean.'],
    steps: [
      { do: 'At the end, add a new line and type a sentence of your own.', hint: 'Click after the last word, press Enter, then type.', done: (c) => (c.doc.content ?? []).filter((n) => text(n).trim().length > 4).length >= 4 },
      { do: 'Make "My School" bold.', hint: 'Select the words with the mouse, then press Ctrl+B or click B on the Home tab.', done: (c) => marked(c, 'bold').includes('my school') },
      { do: 'Make "eight" italic.', hint: 'Double-click the word to select it, then press Ctrl+I.', done: (c) => marked(c, 'italic').includes('eight') },
      { do: 'Underline "clean".', hint: 'Select it and press Ctrl+U.', done: (c) => marked(c, 'underline').includes('clean') },
      { do: 'Make "My School" size 20 or bigger.', hint: 'Select it, then choose a size next to the font name.', done: (c) => marked(c, 'textStyle', (a) => parseFloat(a.fontSize) >= 20).includes('my school') },
      { do: 'Give any word a colour.', hint: 'Select a word and open the list beside the A with a coloured line.', done: (c) => !!marked(c, 'textStyle', (a) => !!a.color).trim() },
    ],
  },
  {
    id: 'paragraphs', title: '2. Align and space paragraphs', about: 'Control where lines sit on the page.',
    start: ['Sports Day', 'All races will be held on the school ground. Students should come in uniform and bring a water bottle. Parents are welcome to watch the races and cheer for every team.', 'Principal'],
    steps: [
      { do: 'Centre the line "Sports Day".', hint: 'Click in the line and press Ctrl+E.', done: (c) => para(c, 'sports day')?.attrs?.textAlign === 'center' },
      { do: 'Justify the long paragraph.', hint: 'Click in it and press Ctrl+J. Both edges become straight.', done: (c) => para(c, 'water bottle')?.attrs?.textAlign === 'justify' },
      { do: 'Set its line spacing to 1.5.', hint: 'Press Ctrl+5, or use Line Spacing on the Home tab.', done: (c) => para(c, 'water bottle')?.attrs?.lineSpacing === 1.5 },
      { do: 'Move "Principal" to the right side.', hint: 'Click in the line and press Ctrl+R.', done: (c) => para(c, 'principal')?.attrs?.textAlign === 'right' },
    ],
  },
  {
    id: 'lists', title: '3. Bullets and numbering', about: 'Turn plain lines into lists.',
    start: ['Things in my bag', 'Books', 'Pencil box', 'Lunch', 'How to plant a seed', 'Dig a small hole', 'Put the seed in', 'Water it every day'],
    steps: [
      { do: 'Make Books, Pencil box and Lunch a bulleted list.', hint: 'Select the three lines and click Bullets on the Home tab.', done: (c) => find(c, 'bulletList').some((l) => /books/i.test(text(l)) && /lunch/i.test(text(l))) },
      { do: 'Make the three planting steps a numbered list.', hint: 'Select the lines and click Numbering.', done: (c) => find(c, 'orderedList').some((l) => /dig/i.test(text(l)) && /water/i.test(text(l))) },
      { do: 'Put one item a level deeper.', hint: 'Click in the second item of a list and press Tab.', done: (c) => find(c, 'listItem').some((l) => nodes(l).slice(1).some((n) => n.type === 'listItem')) },
    ],
  },
  {
    id: 'styles', title: '4. Headings and contents', about: 'Styles keep long work tidy and build the table of contents for you.',
    start: ['Water', 'Uses of water', 'We drink it, cook with it and farm with it.', 'Saving water', 'Close the tap after use.'],
    steps: [
      { do: 'Give "Water" the Heading 1 style.', hint: 'Click in the line, then click Heading 1 in Styles.', done: (c) => find(c, 'heading').some((h) => h.attrs?.level === 1 && /^water$/i.test(text(h).trim())) },
      { do: 'Give "Uses of water" and "Saving water" the Heading 2 style.', hint: 'Click in each line, then click Heading 2.', done: (c) => find(c, 'heading').filter((h) => h.attrs?.level === 2).length >= 2 },
      { do: 'Insert a table of contents.', hint: 'Click where it should go, then References > Table of Contents.', done: (c) => find(c, 'toc').some((t) => t.attrs?.entries?.length >= 3) },
    ],
  },
  {
    id: 'tables', title: '5. Make a marksheet', about: 'Use a table to arrange information.',
    start: ['My Marks', ''],
    steps: [
      { do: 'Insert a table with at least 2 columns and 4 rows.', hint: 'Insert > Table, then move over the squares and click.', done: (c) => find(c, 'table').some((t) => (t.content?.length ?? 0) >= 4 && (t.content?.[0].content?.length ?? 0) >= 2) },
      { do: 'Type Subject and Marks in the first row.', hint: 'Press Tab to jump to the next box.', done: (c) => find(c, 'table').some((t) => /subject/i.test(text(t.content![0])) && /marks/i.test(text(t.content![0]))) },
      { do: 'Fill in at least three subjects.', hint: 'One subject in each row.', done: (c) => find(c, 'table').some((t) => t.content!.slice(1).filter((r) => text(r).trim().length > 1).length >= 3) },
      { do: 'Shade the first row.', hint: 'Drag across the first row, then Table > Shading.', done: (c) => find(c, 'table').some((t) => t.content![0].content!.every((x) => x.attrs?.background)) },
    ],
  },
  {
    id: 'page', title: '6. Set up the page', about: 'Headers, page numbers, margins and borders for a finished project.',
    start: ['My Project', 'This is my science project.'],
    steps: [
      { do: 'Add your school name as the header.', hint: 'Insert > Header & Footer.', done: (c) => c.setup.header.replace(/\{pages?\}/g, '').trim().length > 2 },
      { do: 'Add page numbers.', hint: 'Insert > Page Number.', done: (c) => (c.setup.header + c.setup.footer).includes('{page}') },
      { do: 'Turn on a page border.', hint: 'Design > Page Border.', done: (c) => c.setup.border },
      { do: 'Set the margins to Narrow.', hint: 'Layout > Margins.', done: (c) => c.setup.marginLeft === 36 && c.setup.marginTop === 36 },
      { do: 'Add a page break.', hint: 'Click at the end of the text and press Ctrl+Enter.', done: (c) => find(c, 'pageBreak').length > 0 },
    ],
  },
  {
    id: 'letter', title: '7. Write a leave application', about: 'Put everything together in a real letter.',
    start: ['To', 'The Principal', '', 'Subject: ', '', 'Respected Sir/Madam,', ''],
    steps: [
      { do: 'Write the subject after "Subject:".', hint: 'For example: Leave for two days.', done: (c) => text(para(c, 'subject:') ?? {}).replace(/subject:/i, '').trim().length > 5 },
      { do: 'Make the subject line bold.', hint: 'Click at the start of the line, hold Shift and press End, then press Ctrl+B.', done: (c) => marked(c, 'bold').includes('subject') },
      { do: 'Write at least 25 words explaining your leave, in one paragraph.', hint: 'Say why, and from which day to which day.', done: (c) => find(c, 'paragraph').some((n) => text(n).split(/\s+/).filter(Boolean).length >= 25) },
      { do: 'Finish with "Yours sincerely" or "Yours obediently", aligned right.', hint: 'Type it on a new line and press Ctrl+R.', done: (c) => para(c, 'yours ')?.attrs?.textAlign === 'right' },
    ],
  },
]

const KEY = 'ink.lessons'
export const finished = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') } catch { return [] } }
export const finish = (id: string) => localStorage.setItem(KEY, JSON.stringify([...new Set([...finished(), id])]))
