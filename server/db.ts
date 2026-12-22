import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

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
