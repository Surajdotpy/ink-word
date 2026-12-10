import { invoke } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'

/** Everything that differs between the desktop app and the single-file browser version. */
export const isDesktop = '__TAURI_INTERNALS__' in window
export interface FileRef { name: string; path?: string; handle?: any }
export interface Opened { ref: FileRef; data: ArrayBuffer }

const TYPES: Record<string, [string, string]> = {
  docx: ['Word document', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  html: ['Web page', 'text/html'],
  txt: ['Plain text', 'text/plain'],
}
const base = (path: string) => path.split(/[\\/]/).pop()!
export const extOf = (name: string) => /\.([^.]+)$/.exec(name)?.[1].toLowerCase() ?? ''

export const readPath = async (path: string): Promise<Opened> => ({ ref: { name: base(path), path }, data: await invoke<ArrayBuffer>('read_file', { path }) })
export const startupFile = () => (isDesktop ? invoke<string | null>('startup_file') : Promise.resolve(null))

export async function pickFile(): Promise<Opened | null> {
  if (isDesktop) {
    const path = await open({ multiple: false, filters: [{ name: 'Documents', extensions: ['docx', 'html', 'htm', 'txt'] }] })
    return path ? readPath(path) : null
  }
  const w = window as any
  if (w.showOpenFilePicker) {
    try {
      const [handle] = await w.showOpenFilePicker({ types: [{ description: 'Documents', accept: { [TYPES.docx[1]]: ['.docx'], 'text/html': ['.html', '.htm'], 'text/plain': ['.txt'] } }] })
      const f: File = await handle.getFile()
      return { ref: { name: f.name, handle }, data: await f.arrayBuffer() }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return null
    }
  }
  return new Promise((done) => {
    const i = document.createElement('input')
    i.type = 'file'
    i.accept = '.docx,.html,.htm,.txt'
    i.onchange = async () => { const f = i.files?.[0]; done(f ? { ref: { name: f.name }, data: await f.arrayBuffer() } : null) }
    i.oncancel = () => done(null)
    i.click()
  })
}

/** Writes back to `ref`, or asks where to save when there is none. Returns null when cancelled. */
export async function writeFile(data: Uint8Array, ref: FileRef | null, suggested: string, ext: string): Promise<FileRef | null> {
  const [label, mime] = TYPES[ext]
  if (isDesktop) {
    const path = ref?.path ?? (await save({ defaultPath: `${suggested}.${ext}`, filters: [{ name: label, extensions: [ext] }] }))
    if (!path) return null
    await invoke('write_file', data, { headers: { 'x-path': encodeURIComponent(path) } })
    return { name: base(path), path }
  }
  const blob = new Blob([data as BlobPart], { type: mime })
  const w = window as any
  let handle = ref?.handle
  if (!handle && w.showSaveFilePicker) {
    try {
      handle = await w.showSaveFilePicker({ suggestedName: `${suggested}.${ext}`, types: [{ description: label, accept: { [mime]: ['.' + ext] } }] })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return null
    }
  }
  if (handle) {
    const s = await handle.createWritable()
    await s.write(blob)
    await s.close()
    return { name: handle.name, handle }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${suggested}.${ext}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  return { name: a.download }
}

const RECENT = 'ink.recent'
export const recents = (): string[] => { try { return JSON.parse(localStorage.getItem(RECENT) ?? '[]') } catch { return [] } }
export const dropRecent = (path: string) => localStorage.setItem(RECENT, JSON.stringify(recents().filter((p) => p !== path)))
export const addRecent = (path: string) => localStorage.setItem(RECENT, JSON.stringify([path, ...recents().filter((p) => p !== path)].slice(0, 10)))

/** Crash recovery lives in IndexedDB because documents with pictures exceed localStorage. */
async function store<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('ink-word', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  })
  try {
    return await new Promise<T>((ok, no) => {
      const r = fn(db.transaction('kv', mode).objectStore('kv'))
      r.onsuccess = () => ok(r.result)
      r.onerror = () => no(r.error)
    })
  } finally { db.close() }
}
export const recovery = {
  get: () => store<any>('readonly', (s) => s.get('recovery')).catch(() => undefined),
  set: (v: unknown) => store('readwrite', (s) => s.put(v, 'recovery')).catch(() => undefined),
  clear: () => store('readwrite', (s) => s.delete('recovery')).catch(() => undefined),
}
