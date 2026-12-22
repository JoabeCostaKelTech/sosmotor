// Monta .vercel/output (Build Output API): páginas estáticas de dist e a API em uma função.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { build } from 'vite'

const saida = '.vercel/output', funcao = `${saida}/functions/api.func`
rmSync(saida, { recursive: true, force: true })
mkdirSync(funcao, { recursive: true })
cpSync('dist', `${saida}/static`, { recursive: true })
await build({
  configFile: false, publicDir: false, logLevel: 'warn', ssr: { noExternal: true },
  build: { ssr: 'server/vercel.ts', outDir: funcao, emptyOutDir: false, target: 'node22', rollupOptions: { output: { entryFileNames: 'index.mjs' } } },
})
const gravar = (arquivo: string, dados: unknown) => writeFileSync(arquivo, JSON.stringify(dados, null, 2))
gravar(`${funcao}/.vc-config.json`, { runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, environment: { DEMO: '1', DB_PATH: ':memory:' } })
gravar(`${saida}/config.json`, { version: 3, routes: [{ src: '/api(?:/.*)?', dest: '/api' }, { handle: 'filesystem' }, { src: '/.*', dest: '/index.html' }] })
