import { useEffect, useState } from 'react'
import { ArrowLeftRegular, DocumentTextRegular, FolderOpenRegular, HomeRegular, PrintRegular, SaveEditRegular, SaveRegular } from '@fluentui/react-icons'
import type { InkDoc } from '../model'
import { recents } from '../platform'
import { TEMPLATES } from '../templates'

interface Props {
  close: () => void
  create: (d: InkDoc) => void
  open: () => void
  openPath: (p: string) => void
  save: () => void
  saveAs: (ext: string) => void
  print: () => void
}
export function Backstage(p: Props) {
  const [page, setPage] = useState<'home' | 'save'>('home')
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) p.close() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const files = recents()
  return (
    <div className="backstage">
      <nav>
        <button aria-label="Back to document" onClick={p.close}><ArrowLeftRegular /></button>
        <button className={page === 'home' ? 'on' : ''} onClick={() => setPage('home')}><HomeRegular /> New</button>
        <button onClick={p.open}><FolderOpenRegular /> Open</button>
        <button onClick={p.save}><SaveRegular /> Save</button>
        <button className={page === 'save' ? 'on' : ''} onClick={() => setPage('save')}><SaveEditRegular /> Save As</button>
        <button onClick={p.print}><PrintRegular /> Print</button>
      </nav>
      <main>
        {page === 'home' ? <>
          <h1>New</h1>
          <div className="templates">{TEMPLATES.map((t, i) => <button key={t.name} onClick={() => p.create(t.make())}><span className={'thumb t' + i}><i /><i /><i /><i /><i /></span>{t.name}</button>)}</div>
          {files.length > 0 && <><h2>Recent</h2><div className="recent">{files.map((f) => <button key={f} onClick={() => p.openPath(f)}><DocumentTextRegular /><span><b>{f.split(/[\\/]/).pop()}</b><small>{f}</small></span></button>)}</div></>}
        </> : <>
          <h1>Save As</h1>
          <div className="formats">
            <button onClick={() => p.saveAs('docx')}><b>Word document (.docx)</b><span>Keeps all formatting. Opens in Word and LibreOffice.</span></button>
            <button onClick={p.print}><b>PDF</b><span>In the print window, choose "Save as PDF" as the printer.</span></button>
            <button onClick={() => p.saveAs('html')}><b>Web page (.html)</b><span>Saves a copy that opens in any browser.</span></button>
            <button onClick={() => p.saveAs('txt')}><b>Plain text (.txt)</b><span>Saves a copy with words only, no formatting.</span></button>
          </div>
        </>}
      </main>
    </div>
  )
}
