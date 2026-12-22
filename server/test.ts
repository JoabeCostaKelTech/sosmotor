// Fluxo completo pela API real, com banco em memória. Rode: npm test
import assert from 'node:assert/strict'
import express from 'express'
import type { AddressInfo } from 'node:net'
import { custoMensal, nps, orcar, taxa } from '../shared/regras.ts'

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
assert.equal(custoMensal(10, 20000), 10000)
assert.equal(custoMensal(9, 20000), 6990 + 27000)
// Orçamento do PRD: 8 km × R$ 1 + R$ 192 e 10 km × R$ 5 + R$ 250
const precoM = { km: 100, saida: 19200, noturno: 0, folga: 0, veiculos: { passeio: 0, moto: 0, utilitario: 0 }, consertos: { partida: [15000, 30000] as [number, number] } }
const precoG = { ...precoM, km: 500, saida: 25000, noturno: 6000, folga: 4000, consertos: {} }
const terca = Date.UTC(2026, 11, 22, 15) / 1000
const dados = { km: 8, veiculo: 'passeio' as const, categoria: 'partida', quando: terca }
assert.deepEqual([orcar('visita', precoM, dados).total, orcar('visita', precoM, dados).estimativa], [20000, [15000, 30000]])
assert.equal(orcar('guincho', precoG, { ...dados, km: 10 }).total, 30000)
assert.equal(orcar('guincho', precoG, { ...dados, km: 10, quando: Date.UTC(2026, 11, 26, 4) / 1000 }).total, 40000) // sábado, 1h em Brasília
assert.equal(nps([...Array(14).fill(10), ...Array(4).fill(8), 0, 0]), 60)
assert.equal(nps([10, 10]), null)

const entrar = async (papel: string) => (await ok('', '/entrar/demo', { papel })).token
const [m, o, g, adm] = await Promise.all(['motorista', 'oficina', 'guincho', 'admin'].map(entrar))
const o2 = (await ok('', '/entrar', { email: 'oficina2@demo.test', senha: 'demo1234' })).token
await nega(401, '', '/entrar', { email: 'oficina2@demo.test', senha: 'errada' })
await nega(401, '', '/chamados')
await nega(403, m, '/admin')

// Sem "Meus preços", não recebe chamado; valores inválidos não entram
assert.equal((await ok(o, '/chamados')).semPrecos, true)
await nega(400, o, '/precos', { ...precoM, raio_km: 10, saida: -5 })
await nega(400, o, '/precos', { ...precoM, raio_km: 10, consertos: { partida: [30000, 15000] } })
await nega(403, m, '/precos')
for (const [t, p] of [[o, precoM], [o2, precoM], [g, precoG]] as const) await ok(t, '/precos', { ...p, raio_km: 10 })
const foto = 'data:image/jpeg;base64,AAAA'

const pedido = { endereco: 'Rua A, 1', problema: 'Não liga', carro: 'Gol 2015', liga: false }
await nega(400, m, '/chamados', { ...pedido, vitima: true })
const { id } = await ok(m, '/chamados', pedido)
await nega(409, m, '/chamados', pedido)
const c = `/chamados/${id}`

// Visita: endereço e código não vazam para o prestador
const aberto = (await ok(o, '/chamados')).abertos[0]
assert.ok(!('endereco' in aberto) && !JSON.stringify(aberto).includes('codigo'))
assert.equal((await ok(g, '/chamados')).abertos.length, 0)
await ok(o, `${c}/proposta`, { centavos: 1, minutos: 20, inclui: 'Visita' }) // valor digitado é ignorado
await ok(o2, `${c}/proposta`, { centavos: 20000, minutos: 40, inclui: 'Visita' })
let v = (await ok(m, '/chamados')).meus[0]
const visita = v.propostas[0].centavos
assert.equal(visita, 19200 + v.propostas[0].detalhe.km * 100)
assert.deepEqual(v.propostas.map((p: any) => p.minutos), [20, 40])
await nega(409, m, `${c}/pagar`, { proposta: v.propostas[0].id, centavos: 1 })
const pagar = { proposta: v.propostas[0].id, centavos: visita }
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
const reboque = v.propostas[0].centavos
// Preço novo não muda chamado aberto
db.prepare("UPDATE precos SET desde = desde - 60").run()
db.prepare("INSERT INTO precos (prestador_id, desde, dados) VALUES (?, unixepoch() + 60, ?)").run(v.propostas[0].prestador_id, JSON.stringify({ ...precoG, saida: 90000 }))
await ok(g, `${c}/proposta`, { minutos: 15, inclui: 'Plataforma' })
assert.equal((await ok(m, '/chamados')).meus[0].propostas[0].centavos, reboque)
await ok(m, `${c}/pagar`, { proposta: v.propostas[0].id, centavos: reboque })
await nega(400, g, `${c}/codigo`, { codigo: (await ok(m, '/chamados')).meus[0].codigo }) // sem foto
for (let i = 0; i < 2; i++) await ok(g, `${c}/codigo`, { codigo: (await ok(m, '/chamados')).meus[0].codigo, foto })

// Prestador novo está no Básico: 15% da visita e 5% do guincho; repasse só depois da avaliação
v = (await ok(m, '/chamados')).meus[0]
assert.equal(v.situacao, 'encerrado')
assert.equal(v.pagamentos.reduce((s: number, p: any) => s + p.taxa, 0), Math.round(visita * 0.15) + Math.round(reboque * 0.05))
assert.ok(!('foto_retirada' in v))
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
await ok(m, `/chamados/${c2}/pagar`, { proposta: v.propostas[0].id, centavos: v.propostas[0].centavos })
await ok(m, `/chamados/${c2}/cancelar`, {})
assert.equal((await ok(m, '/chamados')).meus[0].pagamentos[0].situacao, 'reembolsado')
const c3 = (await ok(m, '/chamados', { ...pedido, direto: true, destino: 'Rua B, 2', destino_km: 5 })).id
db.prepare("UPDATE usuarios SET seguro_validade = '2020-01-01' WHERE papel = 'guincho'").run()
await nega(403, g, `/chamados/${c3}/proposta`, { centavos: 30000, minutos: 15, inclui: 'Plataforma' })

// Código de login trava após 5 erros
const { codigoDemo } = await ok('', '/codigo', { celular: '11912345678' })
for (let i = 0; i < 5; i++) await nega(401, '', '/entrar/motorista', { celular: '11912345678', codigo: 'x' })
await nega(401, '', '/entrar/motorista', { celular: '11912345678', codigo: codigoDemo })

// Dados da demo: recomeçar duas vezes dá o mesmo resultado, e cada papel só vê o que é seu
assert.deepEqual([(await ok(o, '/eu')).plano, (await ok(o, '/eu')).mes], ['basico', { atendidos: 1, faltam: 9 }]) // cancelado não conta
await ok('', '/demo/zerar', {})
assert.deepEqual([(await ok(o, '/eu')).plano, (await ok(o, '/eu')).mes], ['pro', { atendidos: 8, faltam: 2 }])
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
