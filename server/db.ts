import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { taxa } from '../shared/regras.ts'

export const PROD = process.env.NODE_ENV === 'production'
const arquivo = process.env.DB_PATH ?? 'data/socorro.db'
if (arquivo === 'data/socorro.db') mkdirSync('data', { recursive: true })

// ponytail: SQLite atende um bairro em um servidor; migrar para PostgreSQL ao ter mais de uma instância.
export const db = new DatabaseSync(arquivo)
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON')
db.exec(`
CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY,
  papel TEXT NOT NULL CHECK (papel IN ('motorista','oficina','guincho','admin')),
  nome TEXT NOT NULL, celular TEXT, email TEXT UNIQUE, documento TEXT, senha TEXT,
  situacao TEXT NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente','aprovado','suspenso')),
  plano TEXT NOT NULL DEFAULT 'basico' CHECK (plano IN ('basico','pro')),
  endereco TEXT, placa TEXT, seguro_validade TEXT, cnh_validade TEXT,
  lat REAL, lng REAL, raio_km REAL NOT NULL DEFAULT 10,
  criado INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS motorista_celular ON usuarios(celular) WHERE papel = 'motorista';
CREATE TABLE IF NOT EXISTS sessoes (token TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL REFERENCES usuarios(id), expira INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS codigos_login (celular TEXT PRIMARY KEY, codigo TEXT NOT NULL, expira INTEGER NOT NULL, tentativas INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS vinculos (
  oficina_id INTEGER NOT NULL REFERENCES usuarios(id), guincho_id INTEGER NOT NULL REFERENCES usuarios(id),
  aceito INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (oficina_id, guincho_id)
);
CREATE TABLE IF NOT EXISTS chamados (
  id INTEGER PRIMARY KEY, motorista_id INTEGER NOT NULL REFERENCES usuarios(id),
  endereco TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL,
  problema TEXT NOT NULL, carro TEXT NOT NULL, liga INTEGER NOT NULL, foto TEXT, destino TEXT,
  situacao TEXT NOT NULL CHECK (situacao IN ('buscando_mecanico','mecanico_a_caminho','em_atendimento','buscando_guincho','guincho_a_caminho','em_transporte','encerrado','cancelado')),
  oficina_id INTEGER REFERENCES usuarios(id), guincho_id INTEGER REFERENCES usuarios(id),
  codigo_chegada TEXT NOT NULL, codigo_retirada TEXT NOT NULL, codigo_entrega TEXT NOT NULL,
  laudo TEXT, disputa TEXT, criado INTEGER NOT NULL DEFAULT (unixepoch()), guincho_desde INTEGER, encerrado INTEGER
);
CREATE TABLE IF NOT EXISTS propostas (
  id INTEGER PRIMARY KEY, chamado_id INTEGER NOT NULL REFERENCES chamados(id), prestador_id INTEGER NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('visita','guincho')), centavos INTEGER NOT NULL CHECK (centavos > 0),
  minutos INTEGER NOT NULL CHECK (minutos > 0), inclui TEXT NOT NULL,
  UNIQUE (chamado_id, prestador_id, tipo)
);
CREATE TABLE IF NOT EXISTS pagamentos (
  id INTEGER PRIMARY KEY, chamado_id INTEGER NOT NULL REFERENCES chamados(id), prestador_id INTEGER NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL, centavos INTEGER NOT NULL, taxa INTEGER NOT NULL,
  situacao TEXT NOT NULL DEFAULT 'retido' CHECK (situacao IN ('retido','repassado','reembolsado')),
  UNIQUE (chamado_id, tipo)
);
CREATE TABLE IF NOT EXISTS avaliacoes (
  chamado_id INTEGER NOT NULL REFERENCES chamados(id), prestador_id INTEGER NOT NULL REFERENCES usuarios(id),
  nota INTEGER NOT NULL CHECK (nota BETWEEN 0 AND 10), motivo TEXT, criado INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (chamado_id, prestador_id)
);
`)

export function transacao<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const r = fn()
    db.exec('COMMIT')
    return r
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export function hashSenha(senha: string) {
  const sal = randomBytes(16).toString('hex')
  return `${sal}:${scryptSync(senha, sal, 32).toString('hex')}`
}
export function confereSenha(senha: string, guardada: string) {
  const [sal, hash] = guardada.split(':')
  return timingSafeEqual(scryptSync(senha, sal, 32), Buffer.from(hash, 'hex'))
}

// Centro do bairro do piloto. O PRD ainda não definiu o bairro: troque aqui.
export const CENTRO = { lat: -23.5505, lng: -46.6333 }

const vazio = !db.prepare('SELECT 1 FROM usuarios').get()
if (vazio && PROD) {
  if (!process.env.ADMIN_PASSWORD) throw new Error('Defina ADMIN_PASSWORD para criar o acesso administrativo.')
  db.prepare("INSERT INTO usuarios (papel,nome,email,senha,situacao) VALUES ('admin','Equipe interna','admin@socorroja.local',?,'aprovado')").run(hashSenha(process.env.ADMIN_PASSWORD))
} else if (vazio) {
  // Dados fictícios, só fora de produção.
  const senha = hashSenha('demo1234')
  const ins = db.prepare(`INSERT INTO usuarios (papel,nome,celular,email,senha,situacao,plano,endereco,placa,seguro_validade,cnh_validade,lat,lng)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  const { lat, lng } = CENTRO
  ins.run('admin', 'Equipe interna', null, 'admin@demo.test', senha, 'aprovado', 'basico', null, null, null, null, null, null)
  ins.run('motorista', 'Motorista Demo', '11900000001', null, null, 'aprovado', 'basico', null, null, null, null, null, null)
  const o = ins.run('oficina', 'Oficina Demo Centro', '11900000002', 'oficina@demo.test', senha, 'aprovado', 'pro', 'Rua Exemplo, 100', null, null, null, lat + 0.01, lng)
  ins.run('oficina', 'Oficina Demo Norte', '11900000003', 'oficina2@demo.test', senha, 'aprovado', 'basico', 'Rua Exemplo, 200', null, null, null, lat + 0.02, lng + 0.01)
  const g = ins.run('guincho', 'Guincho Demo', '11900000004', 'guincho@demo.test', senha, 'aprovado', 'basico', 'Rua Exemplo, 300', 'DEM0A00', '2099-12-31', '2099-12-31', lat - 0.01, lng)
  ins.run('oficina', 'Oficina Demo Pendente', '11900000005', 'oficina3@demo.test', senha, 'pendente', 'pro', 'Rua Exemplo, 400', null, null, null, lat, lng)
  db.prepare('INSERT INTO vinculos VALUES (?,?,1)').run(o.lastInsertRowid, g.lastInsertRowid)
}

// ---- histórico fictício da demo ----
const MOTORISTAS = ['Ana Souza', 'Bruno Lima', 'Carla Nunes', 'Diego Ramos', 'Elisa Prado', 'Fábio Teixeira', 'Gabriela Rocha'].map((nome, i) => ({ nome, celular: i ? `119000001${String(i).padStart(2, '0')}` : '11900000001' }))
type Linha = [dias: number, motorista: number, problema: string, carro: string, endereco: string, laudo: string, visita: number, guincho: number, notaMecanico?: number, notaGuincho?: number]
const HISTORICO: Linha[] = [
  [41, 1, 'Bateria descarregada', 'Onix 2019 prata', 'Rua das Palmeiras, 210', 'Bateria trocada no local', 180, 0, 10],
  [38, 2, 'Pneu furado e sem estepe', 'HB20 2017 branco', 'Av. do Mercado, 88', '', 0, 260, undefined, 9],
  [35, 3, 'Motor esquentou na subida', 'Palio 2012 azul', 'Rua do Campo, 45', 'Radiador com vazamento', 200, 320, 9, 10],
  [31, 0, 'Não dá partida', 'Gol 2015 vermelho', 'Rua das Acácias, 72', 'Cabo da bateria solto, resolvido', 180, 0, 10],
  [29, 4, 'Embreagem parou de funcionar', 'Fox 2014 preto', 'Av. da Estação, 1200', 'Cabo da embreagem rompido', 200, 300, 10, 10],
  [26, 5, 'Farol e painel apagaram', 'Civic 2016 cinza', 'Rua Nova, 310', 'Fusível principal trocado', 190, 0, 9],
  [23, 6, 'Carro caiu no buraco e entortou a roda', 'Ka 2018 branco', 'Rua da Feira, 19', '', 0, 280, undefined, 10],
  [20, 1, 'Barulho forte no motor', 'Onix 2019 prata', 'Av. do Mercado, 540', 'Correia do alternador gasta', 200, 300, 8, 9],
  [17, 2, 'Freio baixou até o fim', 'HB20 2017 branco', 'Rua do Campo, 130', 'Vazamento no cilindro de freio', 220, 340, 10, 10],
  [14, 3, 'Bateria descarregada', 'Palio 2012 azul', 'Rua das Palmeiras, 98', 'Carga feita e alternador testado', 180, 0, 10],
  [12, 4, 'Vazou óleo na garagem', 'Fox 2014 preto', 'Rua Nova, 77', 'Junta do cárter rompida', 200, 290, 9, 8],
  [9, 0, 'Pneu rasgou na avenida', 'Gol 2015 vermelho', 'Av. da Estação, 630', '', 0, 250, undefined, 10],
  [7, 5, 'Câmbio travou em ponto morto', 'Civic 2016 cinza', 'Rua da Feira, 204', 'Trambulador desgastado', 220, 360, 10, 9],
  [5, 6, 'Não dá partida', 'Ka 2018 branco', 'Rua das Acácias, 15', 'Motor de arranque limpo e testado', 190, 0, 7],
  [3, 1, 'Fumaça saindo do capô', 'Onix 2019 prata', 'Av. do Mercado, 1010', 'Mangueira do radiador furada', 200, 310, 10, 10],
  [2, 4, 'Bateu na guia e a roda travou', 'Fox 2014 preto', 'Rua do Campo, 402', 'Braço da suspensão quebrado', 200, 330, 9, 4],
]

/** Apaga e recria os chamados dos motoristas fictícios. Cadastros e chamados de outras pessoas ficam. */
export function semear() {
  const um = (onde: string) => (db.prepare(`SELECT id FROM usuarios WHERE ${onde}`).get() as { id: number } | undefined)?.id
  const oficina = um("email = 'oficina@demo.test'"), guincho = um("email = 'guincho@demo.test'")
  if (PROD || !oficina || !guincho) return
  const nomear = db.prepare('UPDATE usuarios SET nome = ? WHERE email = ?')
  for (const [email, nome] of [['oficina', 'Oficina do Beto'], ['oficina2', 'Mecânica Santa Rita'], ['oficina3', 'Auto Center Avenida'], ['guincho', 'Guincho do Tião']]) nomear.run(nome, `${email}@demo.test`)

  // Colegas de rede: aparecem nas listas, mas não têm senha para entrar.
  const colegas: [string, string, string, number][] = [['guincho', 'Guincho Dois Irmãos', '11900000201', 1], ['guincho', 'Reboque Boa Viagem', '11900000202', 0], ['oficina', 'Mecânica Santa Rita', '11900000003', 1], ['oficina', 'Elétrica do Jorge', '11900000203', 0]]
  for (const [papel, nome, celular, aceito] of colegas) {
    db.prepare(`INSERT INTO usuarios (papel,nome,celular,situacao,endereco,placa,seguro_validade,cnh_validade,lat,lng) SELECT ?,?,?,'aprovado','Rua Exemplo, 500',?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM usuarios WHERE celular = ?)`)
      .run(papel, nome, celular, papel === 'guincho' ? 'DEM0B00' : null, papel === 'guincho' ? '2099-12-31' : null, papel === 'guincho' ? '2099-12-31' : null, CENTRO.lat, CENTRO.lng, celular)
    const id = um(`celular = '${celular}'`)!
    db.prepare('INSERT INTO vinculos VALUES (?,?,?) ON CONFLICT DO UPDATE SET aceito = excluded.aceito').run(papel === 'guincho' ? oficina : id, papel === 'guincho' ? id : guincho, aceito)
  }

  const quem = MOTORISTAS.map(m => {
    db.prepare("INSERT INTO usuarios (papel,nome,celular,situacao) SELECT 'motorista',?,?,'aprovado' WHERE NOT EXISTS (SELECT 1 FROM usuarios WHERE papel = 'motorista' AND celular = ?)").run(m.nome, m.celular, m.celular)
    const id = um(`papel = 'motorista' AND celular = '${m.celular}'`)!
    db.prepare('UPDATE usuarios SET nome = ? WHERE id = ?').run(m.nome, id)
    return id
  })
  const deles = `(SELECT id FROM chamados WHERE motorista_id IN (${quem.join()}))`
  for (const t of ['avaliacoes', 'pagamentos', 'propostas']) db.exec(`DELETE FROM ${t} WHERE chamado_id IN ${deles}`)
  db.exec(`DELETE FROM chamados WHERE motorista_id IN (${quem.join()})`)

  const agora = Math.floor(Date.now() / 1000)
  const chamado = db.prepare(`INSERT INTO chamados (motorista_id,endereco,lat,lng,problema,carro,liga,destino,situacao,oficina_id,guincho_id,codigo_chegada,codigo_retirada,codigo_entrega,laudo,disputa,criado,guincho_desde,encerrado)
    VALUES (?,?,?,?,?,?,0,?,?,?,?,'0000','0000','0000',?,?,?,?,?)`)
  const pagar = db.prepare('INSERT INTO pagamentos (chamado_id,prestador_id,tipo,centavos,taxa,situacao) VALUES (?,?,?,?,?,?)')
  const avaliar = db.prepare('INSERT INTO avaliacoes (chamado_id,prestador_id,nota,motivo,criado) VALUES (?,?,?,?,?)')
  for (const [dias, m, problema, carro, endereco, laudo, visita, reboque, notaM, notaG] of HISTORICO) {
    const inicio = agora - dias * 86400, fim = inicio + 5400
    const dano = notaG !== undefined && notaG <= 6
    const { lastInsertRowid: id } = chamado.run(quem[m], endereco, CENTRO.lat, CENTRO.lng, problema, carro, visita ? null : 'Oficina escolhida pelo motorista', 'encerrado', visita ? oficina : null, reboque ? guincho : null, laudo || null, dano ? 'Risco na porta depois do transporte' : null, inicio, null, fim)
    const situacao = dano ? 'retido' : 'repassado'
    if (visita) pagar.run(id, oficina, 'visita', visita * 100, taxa('visita', visita * 100, 'pro'), situacao)
    if (reboque) pagar.run(id, guincho, 'guincho', reboque * 100, taxa('guincho', reboque * 100, 'basico'), situacao)
    if (notaM !== undefined) avaliar.run(id, oficina, notaM, null, fim)
    if (notaG !== undefined) avaliar.run(id, guincho, notaG, dano ? 'dano ao carro' : null, fim)
  }
  // Um pedido aberto para cada prestador, para a lista não começar vazia.
  chamado.run(quem[2], 'Rua Nova, 150', CENTRO.lat + 0.004, CENTRO.lng + 0.006, 'Luz da injeção acendeu e o carro engasga', 'HB20 2017 branco', null, 'buscando_mecanico', null, null, null, null, agora, null, null)
  chamado.run(quem[5], 'Av. da Estação, 900', CENTRO.lat - 0.018, CENTRO.lng + 0.004, 'Roda travada depois de bater na guia', 'Civic 2016 cinza', 'Oficina escolhida pelo motorista', 'buscando_guincho', null, null, null, null, agora, agora, null)
}
