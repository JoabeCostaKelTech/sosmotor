// Fluxo completo pela API real, com banco em memória. Rode: npm test
import assert from 'node:assert/strict'
import express from 'express'
import type { AddressInfo } from 'node:net'
import { custoMensal, nps, taxa } from '../shared/regras.ts'

process.env.DB_PATH = ':memory:'
const { api } = await import('./api.ts')
const { db } = await import('./db.ts')
const srv = express().use('/api', api).listen(0)
await new Promise(r => srv.once('listening', r))
const base = `http://localhost:${(srv.address() as AddressInfo).port}/api`

const pedir = async (token: string, rota: string, body?: unknown) => {
  const r = await fetch(base + rota, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  return { s: r.status, b: (await r.json()) as any }
}
const ok = async (...a: Parameters<typeof pedir>) => { const r = await pedir(...a); assert.equal(r.s, 200, `${a[1]}: ${JSON.stringify(r.b)}`); return r.b }
const nega = async (s: number, ...a: Parameters<typeof pedir>) => assert.equal((await pedir(...a)).s, s, a[1])

// Contas do PRD
assert.equal(taxa('visita', 20000, 'pro'), 1000)
assert.equal(taxa('visita', 20000, 'basico'), 3000)
assert.equal(taxa('guincho', 30000, 'basico'), 1500)
assert.equal(custoMensal('pro', 10, 20000), 19900)
assert.equal(custoMensal('basico', 10, 20000), 30000)
assert.equal(nps([...Array(14).fill(10), ...Array(4).fill(8), 0, 0]), 60)
assert.equal(nps([10, 10]), null)

const entrar = async (papel: string) => (await ok('', '/entrar/demo', { papel })).token
const [m, o, g, adm] = await Promise.all(['motorista', 'oficina', 'guincho', 'admin'].map(entrar))
const o2 = (await ok('', '/entrar', { email: 'oficina2@demo.test', senha: 'demo1234' })).token
await nega(401, '', '/entrar', { email: 'oficina2@demo.test', senha: 'errada' })
await nega(401, '', '/chamados')
await nega(403, m, '/admin')

const pedido = { endereco: 'Rua A, 1', problema: 'Não liga', carro: 'Gol 2015', liga: false }
await nega(400, m, '/chamados', { ...pedido, vitima: true })
const { id } = await ok(m, '/chamados', pedido)
await nega(409, m, '/chamados', pedido)
const c = `/chamados/${id}`

// Visita: endereço e código não vazam para o prestador
const aberto = (await ok(o, '/chamados')).abertos[0]
assert.ok(!('endereco' in aberto) && !JSON.stringify(aberto).includes('codigo'))
assert.equal((await ok(g, '/chamados')).abertos.length, 0)
await ok(o, `${c}/proposta`, { centavos: 20000, minutos: 20, inclui: 'Visita' })
await ok(o2, `${c}/proposta`, { centavos: 20000, minutos: 40, inclui: 'Visita' })
let v = (await ok(m, '/chamados')).meus[0]
assert.deepEqual(v.propostas.map((p: any) => p.minutos), [20, 40])
await nega(409, m, `${c}/pagar`, { proposta: v.propostas[0].id, centavos: 1 })
const pagar = { proposta: v.propostas[0].id, centavos: 20000 }
const duplo = await Promise.all([pedir(m, `${c}/pagar`, pagar), pedir(m, `${c}/pagar`, pagar)])
assert.deepEqual(duplo.map(r => r.s).sort(), [200, 409])

v = (await ok(m, '/chamados')).meus[0]
await nega(400, o, `${c}/codigo`, { codigo: '0000' })
await nega(404, o2, `${c}/codigo`, { codigo: v.codigo })
await ok(o, `${c}/codigo`, { codigo: v.codigo })
await ok(o, `${c}/resultado`, { resolvido: false, laudo: 'Correia quebrada' })

// Guincho vinculado vê na hora, retirada e entrega com código
assert.equal((await ok(g, '/chamados')).abertos.length, 1)
await ok(g, `${c}/proposta`, { centavos: 30000, minutos: 15, inclui: 'Plataforma' })
v = (await ok(m, '/chamados')).meus[0]
await ok(m, `${c}/pagar`, { proposta: v.propostas[0].id, centavos: 30000 })
for (let i = 0; i < 2; i++) await ok(g, `${c}/codigo`, { codigo: (await ok(m, '/chamados')).meus[0].codigo })

// Divisão: R$ 500 no app, R$ 25 da plataforma; repasse só depois da avaliação
v = (await ok(m, '/chamados')).meus[0]
assert.equal(v.situacao, 'encerrado')
assert.equal(v.pagamentos.reduce((s: number, p: any) => s + p.taxa, 0), 2500)
assert.ok(v.pagamentos.every((p: any) => p.situacao === 'retido'))
await ok(m, `${c}/contestar`, { motivo: 'Risco na porta' })
await ok(m, `${c}/avaliar`, { notas: [{ prestador: v.oficina_id, nota: 10 }, { prestador: v.guincho_id, nota: 3, motivo: 'dano ao carro' }] })
assert.ok((await ok(m, '/chamados')).meus[0].pagamentos.every((p: any) => p.situacao === 'retido'))
assert.equal((await ok(adm, '/admin')).disputas.length, 1)
await ok(adm, `/admin/disputas/${id}`, { reembolsar: false })
assert.ok((await ok(m, '/chamados')).meus[0].pagamentos.every((p: any) => p.situacao === 'repassado'))

// Cancelar antes da chegada devolve tudo; documento vencido bloqueia o guincho
const c2 = (await ok(m, '/chamados', pedido)).id
await ok(o, `/chamados/${c2}/proposta`, { centavos: 20000, minutos: 20, inclui: 'Visita' })
v = (await ok(m, '/chamados')).meus[0]
await ok(m, `/chamados/${c2}/pagar`, { proposta: v.propostas[0].id, centavos: 20000 })
await ok(m, `/chamados/${c2}/cancelar`, {})
assert.equal((await ok(m, '/chamados')).meus[0].pagamentos[0].situacao, 'reembolsado')
const c3 = (await ok(m, '/chamados', { ...pedido, direto: true, destino: 'Rua B, 2' })).id
db.prepare("UPDATE usuarios SET seguro_validade = '2020-01-01' WHERE papel = 'guincho'").run()
await nega(403, g, `/chamados/${c3}/proposta`, { centavos: 30000, minutos: 15, inclui: 'Plataforma' })

// Código de login trava após 5 erros
const { codigoDemo } = await ok('', '/codigo', { celular: '11912345678' })
for (let i = 0; i < 5; i++) await nega(401, '', '/entrar/motorista', { celular: '11912345678', codigo: 'x' })
await nega(401, '', '/entrar/motorista', { celular: '11912345678', codigo: codigoDemo })

// Dados da demo: recomeçar duas vezes dá o mesmo resultado, e cada papel só vê o que é seu
await ok('', '/demo/zerar', {})
const antes = (await ok(adm, '/admin')).numeros
await ok('', '/demo/zerar', {})
assert.deepEqual((await ok(adm, '/admin')).numeros, antes)
for (const t of [o, g]) {
  assert.ok((await ok(t, '/eu')).reputacao.nps > 0)
  assert.ok((await ok(t, '/avaliacoes')).length >= 10)
}
assert.ok((await ok(m, '/chamados')).meus.every((x: any) => x.avaliado))
assert.ok((await ok(m, '/prestadores')).every((p: any) => !p.celular && !p.email && !p.endereco))
await nega(403, m, '/avaliacoes')
await nega(403, o, '/prestadores')

console.log('Tudo certo: cobrança, fluxo completo, acesso e disputa.')
srv.close()
