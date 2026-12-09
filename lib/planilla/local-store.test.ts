import { afterEach, expect, it, vi } from 'vitest'
import { assertLocalLab, localLabEnabled } from './local-store'
afterEach(() => vi.unstubAllEnvs())
function enable() { vi.stubEnv('NODE_ENV', 'development'); vi.stubEnv('OTTO_LOCAL_PLANILLA', '1'); vi.stubEnv('NETLIFY', ''); vi.stubEnv('VERCEL', '') }
it('solo habilita el entorno local con opt-in explícito', () => {
  enable(); expect(localLabEnabled()).toBe(true)
  vi.stubEnv('OTTO_LOCAL_PLANILLA', ''); expect(localLabEnabled()).toBe(false)
})
it('nunca habilita esta API en producción o hosting aunque tenga la bandera', () => {
  enable(); vi.stubEnv('NODE_ENV', 'production'); expect(() => assertLocalLab()).toThrow('solo en desarrollo')
  enable(); vi.stubEnv('NETLIFY', 'true'); expect(localLabEnabled()).toBe(false)
  enable(); vi.stubEnv('VERCEL', '1'); expect(localLabEnabled()).toBe(false)
})
it('rechaza hosts remotos y origen cruzado', () => {
  enable()
  expect(() => assertLocalLab(new Request('http://remote.example/api/planilla-local'))).toThrow('esta computadora')
  expect(() => assertLocalLab(new Request('http://127.0.0.1:3120/api/planilla-local', { headers: { origin: 'https://remote.example' } }))).toThrow('Origen')
  expect(() => assertLocalLab(new Request('http://127.0.0.1:3120/api/planilla-local', { headers: { 'sec-fetch-site': 'cross-site' } }))).toThrow('Origen')
  expect(() => assertLocalLab(new Request('http://127.0.0.1:3120/api/planilla-local'))).not.toThrow()
})
