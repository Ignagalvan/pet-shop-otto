import http from 'node:http'
import fs from 'node:fs/promises'
const socketPath = '\\\\.\\pipe\\dockerDesktopLinuxEngine'
function request(method, route, data) { return new Promise((resolve, reject) => {
  const body = data ? JSON.stringify(data) : undefined
  const r = http.request({ socketPath, path: `/v1.51${route}`, method, headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {} }, res => { let output = ''; res.on('data', c => { output += c }); res.on('end', () => { if (res.statusCode >= 300) reject(new Error(`${method} ${route}: ${output}`)); else resolve(output ? JSON.parse(output) : null) }) })
  r.on('error', reject); r.end(body)
}) }
async function api(method, route, data) {
  for (let attempt=0;;attempt++) {
    try { return await request(method,route,data) }
    catch(error) { if (!route.endsWith('/start') || !String(error).includes('ports are not available') || attempt>=10) throw error; await new Promise(resolve=>setTimeout(resolve,2000)) }
  }
}
const all = await api('GET', '/containers/json?all=true')
for (const row of all.filter(c => c.Names.some(n => n.endsWith('_otto-review-local')))) {
  const config = await api('GET', `/containers/${row.Id}/json`)
  const name = config.Name.slice(1)
  if (!name.startsWith('supabase_') || !name.endsWith('_otto-review-local')) throw new Error('Contenedor fuera de alcance')
  const bindings = config.HostConfig.PortBindings ?? {}
  if (!Object.values(bindings).some(list => list?.some(b => b.HostIp !== '127.0.0.1') || new Set(list?.map(b => b.HostPort)).size !== list?.length)) {
    if (!config.State.Running) await api('POST', `/containers/${row.Id}/start`)
    continue
  }
  await fs.writeFile(`.local-planilla/${name}-before-loopback.json`, JSON.stringify(config))
  for (const [port, list] of Object.entries(bindings)) bindings[port] = [...new Map((list ?? []).map(binding => [binding.HostPort, { HostIp: '127.0.0.1', HostPort: binding.HostPort }])).values()]
  const networks = Object.fromEntries(Object.entries(config.NetworkSettings.Networks).map(([name, n]) => [name, { Aliases: n.Aliases }]))
  if (config.State.Running) await api('POST', `/containers/${row.Id}/stop?t=30`)
  // No volume removal: the same named volumes and mounts are attached again.
  await api('DELETE', `/containers/${row.Id}`)
  const created = await api('POST', `/containers/create?name=${encodeURIComponent(name)}`, { ...config.Config, HostConfig: config.HostConfig, NetworkingConfig: { EndpointsConfig: networks } })
  await api('POST', `/containers/${created.Id}/start`)
  console.log(`${name}: puertos publicados solo en 127.0.0.1; datos conservados`)
}
