import { mkdir, readFile, rename, writeFile, open, unlink } from 'node:fs/promises'
import path from 'node:path'
import { emptySheet, type SheetState } from './model'

export function localLabEnabled() {
  return process.env.NODE_ENV === 'development' && process.env.OTTO_LOCAL_PLANILLA === '1'
    && !process.env.NETLIFY && !process.env.VERCEL
}
export function assertLocalLab(request?: Request) {
  if (!localLabEnabled()) throw new Error('La planilla de revisión está disponible solo en desarrollo local')
  if (request) {
    const url = new URL(request.url)
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('Solo se permite acceso desde esta computadora')
    const origin = request.headers.get('origin')
    if (origin && origin !== url.origin) throw new Error('Origen no autorizado')
    if (request.headers.get('sec-fetch-site') === 'cross-site') throw new Error('Origen no autorizado')
  }
}
const directory = () => path.join(process.cwd(), '.local-planilla')
export async function readLocalSheet(): Promise<SheetState> {
  assertLocalLab()
  try { return JSON.parse(await readFile(path.join(directory(), 'state.json'), 'utf8')) as SheetState }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptySheet(); throw error }
}
// Exclusive file lock protects across hot reloads/workers too. Crash leaves a lock:
// fail closed and ask for inspection rather than risking a concurrent overwrite.
export async function transactLocalSheet(transform: (state: SheetState) => SheetState | Promise<SheetState>) {
  assertLocalLab(); await mkdir(directory(), { recursive: true })
  const lockPath = path.join(directory(), 'write.lock')
  let lock
  try { lock = await open(lockPath, 'wx') }
  catch { throw new Error('Hay otra operación en curso. Esperá y volvé a intentar. Si persiste, revisá el bloqueo local.') }
  try {
    const previous = await readLocalSheet(), next = await transform(previous)
    if (next !== previous) {
      const target = path.join(directory(), 'state.json')
      // A recoverable previous snapshot is kept before replacing the complete state.
      await writeFile(path.join(directory(), 'previous.json'), JSON.stringify(previous))
      await writeFile(`${target}.tmp`, JSON.stringify(next))
      await rename(`${target}.tmp`, target)
    }
    return next
  } finally { await lock.close(); await unlink(lockPath) }
}
