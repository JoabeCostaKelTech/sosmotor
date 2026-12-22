import express from 'express'
import path from 'node:path'
import { api } from './api.ts'
import { PROD } from './db.ts'

const app = express()
app.use('/api', api)
if (PROD) {
  app.use(express.static('dist'))
  app.use((_req, res) => res.sendFile(path.resolve('dist/index.html')))
} else {
  const { createServer } = await import('vite')
  app.use((await createServer({ server: { middlewareMode: true, hmr: { port: 24679 } } })).middlewares)
}
const porta = Number(process.env.PORT ?? 3000)
app.listen(porta, () => console.log(`Socorro Já em http://localhost:${porta}`))
