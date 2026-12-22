import express, { type NextFunction, type Request, type Response } from 'express'
import { randomBytes, randomInt } from 'node:crypto'
import { CONSERTOS, META_PRO, VEICULOS, nps, orcar, planoPor, taxa, type Orcamento, type Precos, type Tipo, type Veiculo } from '../shared/regras.ts'
import { CENTRO, PROD, confereSenha, db, hashSenha, semear, transacao } from './db.ts'

type Usuario = { id: number; papel: string; nome: string; celular: string; email: string; situacao: string; lat: number; lng: number; raio_km: number; seguro_validade: string; cnh_validade: string }
type Chamado = Record<string, any> & { id: number; situacao: string }

class Erro extends Error { constructor(public status: number, msg: string) { super(msg) } }
const falha = (msg: string, status = 400): never => { throw new Erro(status, msg) }
const agora = () => Math.floor(Date.now() / 1000)
const CINCO_MIN = 300
const DIA = 86400

// ---- validação da entrada ----
const texto = (v: unknown, campo: string, max = 200) =>
  typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : falha(`Preencha o campo: ${campo}.`)
const inteiro = (v: unknown, campo: string, min: number, max: number) =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : falha(`Valor inválido em: ${campo}.`)
const digitos = (v: unknown, campo: string, ...tamanhos: number[]) => {
  const d = String(v ?? '').replace(/\D/g, '')
  return tamanhos.includes(d.length) ? d : falha(`Confira o campo: ${campo}.`)
}
const data = (v: unknown, campo: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : falha(`Informe a data: ${campo}.`)
const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/
const coord = (v: unknown, padrao: number, max: number) => (typeof v === 'number' && Math.abs(v) <= max ? v : padrao)

export const api = express.Router()
api.use(express.json({ limit: '1.5mb' }))

/** Cada rota roda numa transação síncrona: nada se intercala entre ler e gravar. */
function rota(metodo: 'get' | 'post', caminho: string, papeis: string[] | null, fn: (req: Request, u: Usuario) => unknown) {
  api[metodo](caminho, (req: Request, res: Response) => {
    const token = req.headers.authorization?.replace('Bearer ', '') ?? ''
    const u = db.prepare('SELECT u.* FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token = ? AND s.expira > ?').get(token, agora()) as Usuario
    if (papeis && !u) falha('Entre para continuar.', 401)
    if (papeis?.length && !papeis.includes(u.papel)) falha('Seu perfil não tem acesso a isso.', 403)
    res.json(transacao(() => fn(req, u)) ?? { ok: true })
  })
}

function abrirSessao(id: number | bigint) {
  const token = randomBytes(32).toString('hex')
  db.prepare('INSERT INTO sessoes VALUES (?,?,?)').run(token, id, agora() + 7 * DIA)
  return { token }
}

// ---- login e cadastro ----
rota('post', '/codigo', null, req => {
  // ponytail: sem provedor de SMS, o código volta na tela só fora de produção.
  if (PROD) falha('O envio de SMS ainda não foi configurado.', 501)
  const celular = digitos(req.body.celular, 'celular com DDD', 11)
  const codigo = String(randomInt(1000, 10000))
  db.prepare('INSERT OR REPLACE INTO codigos_login VALUES (?,?,?,0)').run(celular, codigo, agora() + CINCO_MIN)
  return { codigoDemo: codigo }
})

// Fora da transação de `rota`: a tentativa errada precisa ficar gravada mesmo com erro.
api.post('/entrar/motorista', (req, res) => {
  const celular = digitos(req.body.celular, 'celular com DDD', 11)
  const c = db.prepare('UPDATE codigos_login SET tentativas = tentativas + 1 WHERE celular = ? AND expira > ? AND tentativas < 5 RETURNING codigo').get(celular, agora()) as { codigo: string }
  if (!c) falha('Código vencido. Peça um novo.', 401)
  if (c.codigo !== String(req.body.codigo)) falha('Código incorreto.', 401)
  db.prepare('DELETE FROM codigos_login WHERE celular = ?').run(celular)
  db.prepare("INSERT OR IGNORE INTO usuarios (papel,nome,celular,situacao) VALUES ('motorista',?,?,'aprovado')").run(texto(req.body.nome || 'Motorista', 'nome', 80), celular)
  const u = db.prepare("SELECT id FROM usuarios WHERE papel = 'motorista' AND celular = ?").get(celular) as Usuario
  res.json(abrirSessao(u.id))
})

rota('post', '/entrar', null, req => {
  const u = db.prepare('SELECT id, senha FROM usuarios WHERE email = ?').get(String(req.body.email ?? '').toLowerCase().trim()) as any
  if (!u?.senha || !confereSenha(String(req.body.senha ?? ''), u.senha)) falha('E-mail ou senha incorretos.', 401)
  return abrirSessao(u.id)
})

if (!PROD) {
  rota('post', '/entrar/demo', null, req => {
    const u = db.prepare("SELECT id FROM usuarios WHERE papel = ? AND situacao = 'aprovado' ORDER BY id").get(String(req.body.papel)) as Usuario
    return abrirSessao((u ?? falha('Perfil não encontrado.', 404)).id)
  })
  rota('post', '/demo/zerar', null, () => semear())
}

rota('post', '/cadastro', null, req => {
  const b = req.body
  const papel = ['oficina', 'guincho'].includes(b.papel) ? b.papel : falha('Escolha oficina ou guincho.')
  const email = texto(b.email, 'e-mail', 120).toLowerCase()
  if (!/^\S+@\S+\.\S+$/.test(email)) falha('Confira o e-mail.')
  if (texto(b.senha, 'senha', 100).length < 8) falha('A senha precisa ter pelo menos 8 caracteres.')
  if (db.prepare('SELECT 1 FROM usuarios WHERE email = ?').get(email)) falha('Este e-mail já tem cadastro.', 409)
  const guincho = papel === 'guincho'
  const r = db.prepare(`INSERT INTO usuarios (papel,nome,celular,email,documento,senha,endereco,placa,seguro_validade,cnh_validade,lat,lng) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    papel, texto(b.nome, 'nome', 80), digitos(b.celular, 'celular com DDD', 11), email,
    digitos(b.documento, guincho ? 'CPF ou CNPJ' : 'CNPJ', ...(guincho ? [11, 14] : [14])), hashSenha(b.senha),
    texto(b.endereco, 'endereço'),
    guincho ? texto(b.placa, 'placa', 8) : null, guincho ? data(b.seguro_validade, 'validade do seguro') : null, guincho ? data(b.cnh_validade, 'validade da CNH') : null,
    coord(b.lat, CENTRO.lat, 90), coord(b.lng, CENTRO.lng, 180))
  return abrirSessao(r.lastInsertRowid)
})

rota('get', '/eu', [], (_req, u) => ({ id: u.id, papel: u.papel, nome: u.nome, situacao: u.situacao, reputacao: reputacao(u.id), ...(['oficina', 'guincho'].includes(u.papel) && { plano: planoDe(u.id), mes: { atendidos: atendidos(u.id, 0), faltam: Math.max(0, META_PRO - atendidos(u.id, 0)) } }) }))

// ---- plano ----
/** Chamados pagos e encerrados no mês (0 = atual, 1 = anterior), no horário de Brasília. Reembolsado não conta. */
const atendidos = (id: number, mesesAtras: number) =>
  (db.prepare(`SELECT count(DISTINCT c.id) n FROM chamados c JOIN pagamentos p ON p.chamado_id = c.id WHERE p.prestador_id = ? AND p.situacao <> 'reembolsado' AND c.situacao = 'encerrado'
    AND strftime('%Y-%m', c.encerrado, 'unixepoch', '-3 hours') = strftime('%Y-%m', 'now', '-3 hours', 'start of month', ?)`).get(id, `-${mesesAtras} months`) as { n: number }).n
/** A taxa deste mês segue o plano alcançado no fechamento do anterior; quem é novo começa no Básico. */
const planoDe = (id: number) => planoPor(atendidos(id, 1))

// ---- meus preços ----
rota('get', '/precos', ['oficina', 'guincho'], (_req, u) => ({ precos: precosDe(u.id, agora()), raio_km: u.raio_km }))
rota('post', '/precos', ['oficina', 'guincho'], (req, u) => {
  const b = req.body, valor = (v: unknown, campo: string, min = 0) => inteiro(v ?? 0, campo, min, 1_000_000)
  const p: Precos = {
    km: valor(b.km, 'valor por km', 1), saida: valor(b.saida, u.papel === 'oficina' ? 'atendimento no local' : 'valor de saída', 100),
    noturno: valor(b.noturno, 'adicional noturno'), folga: valor(b.folga, 'adicional de fim de semana'),
    veiculos: Object.fromEntries(Object.keys(VEICULOS).map(v => [v, valor(b.veiculos?.[v], 'adicional por veículo')])) as Record<Veiculo, number>, consertos: {},
  }
  for (const [k, nome] of Object.entries(CONSERTOS)) {
    const f = b.consertos?.[k]
    if (!f) continue
    const [de, ate] = [valor(f[0], nome, 1), valor(f[1], nome, 1)]
    p.consertos[k] = de <= ate ? [de, ate] : falha(`Em ${nome}, o menor valor vem primeiro.`)
  }
  db.prepare('UPDATE usuarios SET raio_km = ? WHERE id = ?').run(inteiro(b.raio_km, 'distância máxima', 1, 200), u.id)
  db.prepare('INSERT INTO precos (prestador_id, dados) VALUES (?,?)').run(u.id, JSON.stringify(p))
})

/** Preço novo só vale para chamado novo: usa a versão que valia quando o chamado abriu (ou a primeira cadastrada). */
function precosDe(id: number, quando: number): Precos | null {
  const p = (db.prepare('SELECT dados FROM precos WHERE prestador_id = ? AND desde <= ? ORDER BY id DESC').get(id, quando) ?? db.prepare('SELECT dados FROM precos WHERE prestador_id = ? ORDER BY id').get(id)) as { dados: string } | undefined
  return p ? JSON.parse(p.dados) : null
}

// ponytail: linha reta com folga de 30% para as ruas; trocar por uma API de rotas.
const kmRua = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.max(1, Math.round(distancia(a, b) * 1.3))

/** Mecânico: da oficina até o carro. Guincho: do carro até o destino. */
function orcamento(u: Usuario, c: Chamado): Orcamento | null {
  const quando = c.guincho_desde ?? c.criado, p = precosDe(u.id, quando)
  if (!p) return null
  const destino = c.destino ? null : c.oficina_id && (db.prepare('SELECT lat, lng FROM usuarios WHERE id = ?').get(c.oficina_id) as Usuario)
  const km = u.papel === 'oficina' ? kmRua(u, c as any) : destino ? kmRua(c as any, destino) : (c.destino_km ?? 10)
  return orcar(u.papel === 'oficina' ? 'visita' : 'guincho', p, { km, veiculo: c.veiculo, categoria: c.categoria, quando })
}

// ---- chamados ----
function reputacao(id: number) {
  const notas = (db.prepare('SELECT nota FROM avaliacoes WHERE prestador_id = ? AND criado > ?').all(id, agora() - 90 * DIA) as { nota: number }[]).map(n => n.nota)
  const n = nps(notas)
  return { nps: n, nota: n === null ? null : Math.round((notas.reduce((a, b) => a + b, 0) / notas.length) * 10) / 10, respostas: notas.length }
}

rota('get', '/avaliacoes', ['oficina', 'guincho'], (_req, u) =>
  db.prepare('SELECT c.id, a.nota, a.motivo, a.criado, c.problema, c.carro FROM avaliacoes a JOIN chamados c ON c.id = a.chamado_id WHERE a.prestador_id = ? ORDER BY a.criado DESC LIMIT 30').all(u.id))

// Só nome e nota: endereço e telefone aparecem depois do aceite.
rota('get', '/prestadores', ['motorista'], () =>
  (db.prepare("SELECT id, papel, nome FROM usuarios WHERE papel IN ('oficina','guincho') AND situacao = 'aprovado' ORDER BY papel DESC, nome LIMIT 50").all() as any[]).map(p => ({ ...p, reputacao: reputacao(p.id) })))

function distancia(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

const chamado = (id: unknown) => (db.prepare('SELECT * FROM chamados WHERE id = ?').get(Number(id)) as Chamado) ?? falha('Chamado não encontrado.', 404)
const meuChamado = (id: unknown, u: Usuario) => {
  const c = chamado(id)
  return c[`${u.papel}_id`] === u.id ? c : falha('Chamado não encontrado.', 404)
}
const exige = (c: Chamado, ...situacoes: string[]) => { if (!situacoes.includes(c.situacao)) falha('O chamado já mudou de etapa.', 409) }
const mudar = (id: number, situacao: string) => db.prepare('UPDATE chamados SET situacao = ? WHERE id = ?').run(situacao, id)
const liquidar = (id: number, situacao: 'repassado' | 'reembolsado') =>
  db.prepare("UPDATE pagamentos SET situacao = ? WHERE chamado_id = ? AND situacao = 'retido'").run(situacao, id)
const encerrar = (id: number) => db.prepare("UPDATE chamados SET situacao = 'encerrado', encerrado = ? WHERE id = ?").run(agora(), id)

const podeAtender = (u: Usuario) => {
  const hoje = new Date().toISOString().slice(0, 10)
  return u.situacao === 'aprovado' && (u.papel !== 'guincho' || (u.seguro_validade >= hoje && u.cnh_validade >= hoje))
}

/** Sem resposta em 5 minutos: o raio dobra; guincho não vinculado passa a ver o chamado. */
function alcanca(u: Usuario, c: Chamado) {
  const desde = c.guincho_desde ?? c.criado
  const esperou = agora() - desde > CINCO_MIN
  if (distancia(u, c as any) > u.raio_km * (esperou ? 2 : 1)) return false
  if (u.papel === 'oficina') return c.situacao === 'buscando_mecanico'
  if (c.situacao !== 'buscando_guincho') return false
  return !c.oficina_id || esperou || !!db.prepare('SELECT 1 FROM vinculos WHERE oficina_id = ? AND guincho_id = ? AND aceito = 1').get(c.oficina_id, u.id)
}

function propostas(c: Chamado) {
  const tipo = c.situacao === 'buscando_mecanico' ? 'visita' : c.situacao === 'buscando_guincho' ? 'guincho' : null
  const lista = db.prepare('SELECT p.id, p.prestador_id, p.centavos, p.minutos, p.inclui, p.detalhe, u.nome FROM propostas p JOIN usuarios u ON u.id = p.prestador_id WHERE p.chamado_id = ? AND p.tipo = ?').all(c.id, tipo) as any[]
  // Tempo, preço e avaliação. O plano não altera a posição.
  return lista.map(p => ({ ...p, detalhe: JSON.parse(p.detalhe ?? 'null'), ...reputacao(p.prestador_id) }))
    .sort((a, b) => a.minutos + a.centavos / 1000 - (a.nps ?? 0) / 5 - (b.minutos + b.centavos / 1000 - (b.nps ?? 0) / 5))
    .slice(0, 3)
}

function ver(c: Chamado, u: Usuario) {
  const pessoa = (id: number | null) => id && db.prepare('SELECT nome, celular, placa FROM usuarios WHERE id = ?').get(id)
  const { codigo_chegada, codigo_retirada, codigo_entrega, foto_retirada, foto_entrega, ...resto } = c
  const pagos = db.prepare('SELECT tipo, centavos, taxa, situacao FROM pagamentos WHERE chamado_id = ? AND (prestador_id = ? OR ?)').all(c.id, u.id, u.papel === 'motorista' || u.papel === 'admin' ? 1 : 0)
  return {
    ...resto, ...(u.papel === 'admin' && { foto_retirada, foto_entrega }), pagamentos: pagos, motorista: pessoa(c.motorista_id), oficina: pessoa(c.oficina_id), guincho: pessoa(c.guincho_id),
    ...(u.papel === 'motorista' && {
      propostas: propostas(c),
      codigo: { mecanico_a_caminho: codigo_chegada, guincho_a_caminho: codigo_retirada, em_transporte: codigo_entrega }[c.situacao],
      avaliado: !!db.prepare('SELECT 1 FROM avaliacoes WHERE chamado_id = ?').get(c.id),
    }),
  }
}

rota('get', '/chamados', ['motorista', 'oficina', 'guincho'], (_req, u) => {
  // Sem contestação em 24 h, o valor retido é liberado.
  db.prepare("UPDATE pagamentos SET situacao = 'repassado' WHERE situacao = 'retido' AND chamado_id IN (SELECT id FROM chamados WHERE situacao = 'encerrado' AND disputa IS NULL AND encerrado < ?)").run(agora() - DIA)
  const meus = (db.prepare(`SELECT * FROM chamados WHERE ${u.papel}_id = ? ORDER BY id DESC LIMIT 30`).all(u.id) as Chamado[]).map(c => ver(c, u))
  if (u.papel === 'motorista' || !podeAtender(u)) return { meus, abertos: [] }
  // Sem "Meus preços" preenchido, não recebe chamados.
  if (!precosDe(u.id, agora())) return { meus, abertos: [], semPrecos: true }
  const plano = planoDe(u.id)
  const abertos = (db.prepare("SELECT * FROM chamados WHERE situacao IN ('buscando_mecanico','buscando_guincho') ORDER BY id DESC").all() as Chamado[])
    .filter(c => alcanca(u, c))
    // Antes do aceite, o prestador vê a distância, não o endereço nem o contato.
    .map(c => ({ c, orc: orcamento(u, c)! })).map(({ c, orc }) => ({
      orcamento: orc, liquido: orc.total - taxa(u.papel === 'oficina' ? 'visita' : 'guincho', orc.total, plano),
      id: c.id, problema: c.problema, carro: c.carro, liga: c.liga, foto: c.foto, laudo: c.laudo, destino: c.destino ? 'Endereço escolhido pelo motorista' : null,
      km: Math.round(distancia(u, c as any) * 10) / 10,
      minhaProposta: db.prepare('SELECT centavos, minutos FROM propostas WHERE chamado_id = ? AND prestador_id = ?').get(c.id, u.id) ?? null,
    }))
  return { meus, abertos }
})

rota('post', '/chamados', ['motorista'], (req, u) => {
  const b = req.body
  if (b.vitima) falha('Há alguém ferido? Ligue agora para o 192.')
  if (db.prepare("SELECT 1 FROM chamados WHERE motorista_id = ? AND situacao NOT IN ('encerrado','cancelado')").get(u.id)) falha('Você já tem um chamado aberto.', 409)
  if (b.foto && !JPEG.test(b.foto)) falha('Envie a foto em JPEG.')
  const direto = b.direto === true
  const cod = () => String(randomInt(1000, 10000))
  const r = db.prepare(`INSERT INTO chamados (motorista_id,endereco,lat,lng,problema,carro,liga,foto,destino,situacao,codigo_chegada,codigo_retirada,codigo_entrega,guincho_desde,veiculo,categoria,destino_km) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    u.id, texto(b.endereco, 'onde você está'), coord(b.lat, CENTRO.lat, 90), coord(b.lng, CENTRO.lng, 180),
    texto(b.problema, 'o que aconteceu', 500), texto(b.carro, 'carro', 80), b.liga ? 1 : 0, b.foto || null,
    direto ? texto(b.destino, 'para onde levar') : null, direto ? 'buscando_guincho' : 'buscando_mecanico', cod(), cod(), cod(), direto ? agora() : null,
    Object.hasOwn(VEICULOS, String(b.veiculo)) ? b.veiculo : 'passeio', Object.hasOwn(CONSERTOS, String(b.categoria)) ? b.categoria : 'outro', direto ? inteiro(b.destino_km, 'distância até o destino', 1, 500) : null)
  return { id: r.lastInsertRowid }
})

rota('post', '/chamados/:id/proposta', ['oficina', 'guincho'], (req, u) => {
  const c = chamado(req.params.id)
  if (!podeAtender(u)) falha('Seu cadastro precisa estar aprovado e com documentos em dia.', 403)
  if (!alcanca(u, c)) falha('Este chamado não está mais disponível.', 409)
  // O valor sai de "Meus preços" e da distância: o prestador não digita preço nem km.
  const o = orcamento(u, c) ?? falha('Preencha Meus preços para receber chamados.', 409)
  db.prepare('INSERT INTO propostas (chamado_id,prestador_id,tipo,centavos,detalhe,minutos,inclui) VALUES (?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET centavos = excluded.centavos, detalhe = excluded.detalhe, minutos = excluded.minutos, inclui = excluded.inclui').run(
    c.id, u.id, u.papel === 'oficina' ? 'visita' : 'guincho', o.total, JSON.stringify(o), inteiro(req.body.minutos, 'tempo de chegada', 1, 600), texto(req.body.inclui, 'o que está incluído'))
})

// O valor vem da proposta gravada e o cliente confirma o que viu: se o preço mudou, não cobra.
rota('post', '/chamados/:id/pagar', ['motorista'], (req, u) => {
  const c = meuChamado(req.params.id, u)
  exige(c, 'buscando_mecanico', 'buscando_guincho')
  const tipo: Tipo = c.situacao === 'buscando_mecanico' ? 'visita' : 'guincho'
  const p = db.prepare('SELECT * FROM propostas WHERE id = ? AND chamado_id = ? AND tipo = ?').get(Number(req.body.proposta), c.id, tipo) as any ?? falha('Proposta não encontrada.', 404)
  if (p.centavos !== req.body.centavos) falha('O valor desta proposta mudou. Confira antes de pagar.', 409)
  const prestador = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(p.prestador_id) as Usuario
  if (!podeAtender(prestador)) falha('Este prestador não está mais disponível.', 409)
  // ponytail: pagamento simulado; trocar por um provedor com split (o PRD ainda não escolheu qual).
  if (PROD) falha('O pagamento ainda não foi configurado.', 501)
  db.prepare('INSERT INTO pagamentos (chamado_id,prestador_id,tipo,centavos,taxa) VALUES (?,?,?,?,?)').run(c.id, p.prestador_id, tipo, p.centavos, taxa(tipo, p.centavos, planoDe(prestador.id)))
  db.prepare(`UPDATE chamados SET ${tipo === 'visita' ? 'oficina_id' : 'guincho_id'} = ?, situacao = ? WHERE id = ?`).run(p.prestador_id, tipo === 'visita' ? 'mecanico_a_caminho' : 'guincho_a_caminho', c.id)
})

rota('post', '/chamados/:id/codigo', ['oficina', 'guincho'], (req, u) => {
  const c = meuChamado(req.params.id, u)
  const [campo, proxima] = u.papel === 'oficina' && c.situacao === 'mecanico_a_caminho' ? ['codigo_chegada', 'em_atendimento']
    : u.papel === 'guincho' && c.situacao === 'guincho_a_caminho' ? ['codigo_retirada', 'em_transporte']
    : u.papel === 'guincho' && c.situacao === 'em_transporte' ? ['codigo_entrega', 'encerrado']
    : falha('O chamado já mudou de etapa.', 409)
  if (String(req.body.codigo) !== c[campo]) falha('Código incorreto. Peça ao motorista o código da tela.')
  // Foto do carro na retirada e na entrega: sem ela, a etapa não fecha e o repasse não sai.
  if (u.papel === 'guincho') {
    if (!JPEG.test(String(req.body.foto ?? ''))) falha('Tire uma foto do carro para continuar.')
    db.prepare(`UPDATE chamados SET ${campo === 'codigo_retirada' ? 'foto_retirada' : 'foto_entrega'} = ? WHERE id = ?`).run(req.body.foto, c.id)
  }
  if (proxima === 'encerrado') encerrar(c.id)
  else mudar(c.id, proxima)
})

rota('post', '/chamados/:id/resultado', ['oficina'], (req, u) => {
  const c = meuChamado(req.params.id, u)
  exige(c, 'em_atendimento')
  db.prepare('UPDATE chamados SET laudo = ? WHERE id = ?').run(texto(req.body.laudo, 'o que foi feito', 500), c.id)
  if (req.body.resolvido === true) encerrar(c.id)
  else db.prepare("UPDATE chamados SET situacao = 'buscando_guincho', guincho_desde = ? WHERE id = ?").run(agora(), c.id)
})

rota('post', '/chamados/:id/cancelar', ['motorista'], (req, u) => {
  const c = meuChamado(req.params.id, u)
  // Recusou o guincho depois da visita: encerra e a visita é cobrada.
  if (c.situacao === 'buscando_guincho' && c.oficina_id) return void encerrar(c.id)
  exige(c, 'buscando_mecanico', 'buscando_guincho', 'mecanico_a_caminho')
  // ponytail: reembolso total até a chegada; cobrar deslocamento exige registrar a saída do prestador.
  liquidar(c.id, 'reembolsado')
  mudar(c.id, 'cancelado')
})

rota('post', '/chamados/:id/avaliar', ['motorista'], (req, u) => {
  const c = meuChamado(req.params.id, u)
  exige(c, 'encerrado')
  const notas = Array.isArray(req.body.notas) ? req.body.notas : []
  const prestadores = [c.oficina_id, c.guincho_id].filter(Boolean)
  if (notas.length !== prestadores.length || !prestadores.every(id => notas.some((n: any) => n.prestador === id))) falha('Avalie cada prestador.')
  if (db.prepare('SELECT 1 FROM avaliacoes WHERE chamado_id = ?').get(c.id)) falha('Este chamado já foi avaliado.', 409)
  let dano = false
  for (const n of notas) {
    const nota = inteiro(n.nota, 'nota', 0, 10)
    const motivo = nota <= 6 ? (['atraso', 'preço', 'atendimento', 'qualidade', 'dano ao carro'].includes(n.motivo) ? n.motivo : falha('Escolha o motivo da nota.')) : null
    dano ||= motivo === 'dano ao carro'
    db.prepare('INSERT INTO avaliacoes (chamado_id,prestador_id,nota,motivo) VALUES (?,?,?,?)').run(c.id, n.prestador, nota, motivo)
    const r = reputacao(n.prestador)
    if (r.nps !== null && r.nps < 0) db.prepare("UPDATE usuarios SET situacao = 'suspenso' WHERE id = ?").run(n.prestador)
  }
  if (dano && !c.disputa) db.prepare("UPDATE chamados SET disputa = 'Dano ao carro informado na avaliação' WHERE id = ?").run(c.id)
  else if (!c.disputa) liquidar(c.id, 'repassado')
})

rota('post', '/chamados/:id/contestar', ['motorista'], (req, u) => {
  const c = meuChamado(req.params.id, u)
  exige(c, 'encerrado')
  if (c.disputa || !db.prepare("SELECT 1 FROM pagamentos WHERE chamado_id = ? AND situacao = 'retido'").get(c.id)) falha('O valor deste chamado já foi liberado ou está em análise.', 409)
  db.prepare('UPDATE chamados SET disputa = ? WHERE id = ?').run(texto(req.body.motivo, 'motivo', 500), c.id)
})

// ---- vínculo oficina e guincho ----
rota('get', '/vinculos', ['oficina', 'guincho'], (_req, u) => {
  const outro = u.papel === 'oficina' ? 'guincho' : 'oficina'
  return db.prepare(`SELECT u.id, u.nome, v.aceito FROM vinculos v JOIN usuarios u ON u.id = v.${outro}_id WHERE v.${u.papel}_id = ?`).all(u.id)
})
rota('post', '/vinculos', ['oficina'], (req, u) => {
  const g = db.prepare("SELECT id FROM usuarios WHERE papel = 'guincho' AND celular = ?").get(digitos(req.body.celular, 'celular do guincho', 11)) as Usuario ?? falha('Nenhum guincho cadastrado com esse celular.', 404)
  db.prepare('INSERT OR IGNORE INTO vinculos (oficina_id, guincho_id) VALUES (?,?)').run(u.id, g.id)
})
rota('post', '/vinculos/:id/aceitar', ['guincho'], (req, u) => {
  db.prepare('UPDATE vinculos SET aceito = 1 WHERE oficina_id = ? AND guincho_id = ?').run(Number(req.params.id), u.id)
})

// ---- equipe interna ----
rota('get', '/admin', ['admin'], (_req, u) => ({
  prestadores: (db.prepare("SELECT id,papel,nome,celular,email,documento,endereco,placa,situacao,seguro_validade,cnh_validade FROM usuarios WHERE papel IN ('oficina','guincho') ORDER BY situacao = 'pendente' DESC, id DESC").all() as any[]).map(p => ({ ...p, plano: planoDe(p.id), reputacao: reputacao(p.id) })),
  disputas: (db.prepare("SELECT * FROM chamados c WHERE disputa IS NOT NULL AND EXISTS (SELECT 1 FROM pagamentos WHERE chamado_id = c.id AND situacao = 'retido')").all() as Chamado[]).map(c => ver(c, u)),
  numeros: db.prepare(`SELECT (SELECT count(*) FROM chamados) chamados,
    (SELECT count(*) FROM chamados WHERE situacao = 'encerrado') encerrados,
    (SELECT count(*) FROM chamados WHERE situacao = 'encerrado' AND oficina_id IS NOT NULL AND guincho_id IS NULL) no_local,
    (SELECT coalesce(sum(centavos),0) FROM pagamentos WHERE situacao <> 'reembolsado') movimentado,
    (SELECT coalesce(sum(taxa),0) FROM pagamentos WHERE situacao <> 'reembolsado') taxas`).get(),
}))
rota('post', '/admin/prestadores/:id', ['admin'], req => {
  const s = ['aprovado', 'suspenso'].includes(req.body.situacao) ? req.body.situacao : falha('Situação inválida.')
  db.prepare("UPDATE usuarios SET situacao = ? WHERE id = ? AND papel IN ('oficina','guincho')").run(s, Number(req.params.id))
})
rota('post', '/admin/disputas/:id', ['admin'], req => {
  const c = chamado(req.params.id)
  if (!c.disputa) falha('Este chamado não está em análise.', 409)
  liquidar(c.id, req.body.reembolsar === true ? 'reembolsado' : 'repassado')
})

api.use((_req, res) => void res.status(404).json({ erro: 'Rota não encontrada.' }))
api.use((e: any, _req: Request, res: Response, _next: NextFunction) => {
  if (e instanceof Erro) return void res.status(e.status).json({ erro: e.message })
  if (e.type === 'entity.too.large') return void res.status(413).json({ erro: 'A foto é grande demais.' })
  if (e.status === 400) return void res.status(400).json({ erro: 'Pedido inválido.' })
  console.error(e)
  res.status(500).json({ erro: 'Algo falhou aqui. Tente de novo.' })
})
