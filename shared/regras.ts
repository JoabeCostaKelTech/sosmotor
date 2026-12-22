// Regras de cobrança do PRD (hipóteses). Dinheiro sempre em centavos inteiros.
export type Plano = 'basico' | 'pro'
export type Tipo = 'visita' | 'guincho'

export const META_PRO = 10
export const MENSALIDADE: Record<Plano, number> = { basico: 6990, pro: 0 }

/** O plano vem dos chamados atendidos no mês, não de escolha. */
export const planoPor = (atendidos: number): Plano => (atendidos >= META_PRO ? 'pro' : 'basico')

export const taxa = (tipo: Tipo, centavos: number, plano: Plano) =>
  Math.round((centavos * (tipo === 'visita' && plano === 'basico' ? 15 : 5)) / 100)

/** O que a oficina paga à plataforma num mês com esse volume. */
export const custoMensal = (chamados: number, visita: number) =>
  MENSALIDADE[planoPor(chamados)] + chamados * taxa('visita', visita, planoPor(chamados))

// ---- orçamento: o app calcula, o prestador só cadastra os próprios preços ----
export const VEICULOS = { passeio: 'Carro de passeio', moto: 'Moto', utilitario: 'Utilitário' }
export const CONSERTOS = { partida: 'Não liga ou apagou', bateria: 'Bateria', pneu: 'Pneu ou roda', motor: 'Motor ou aquecimento', freio: 'Freio' }
export type Veiculo = keyof typeof VEICULOS
export type Precos = { km: number; saida: number; noturno: number; folga: number; veiculos: Record<Veiculo, number>; consertos: Partial<Record<string, [number, number]>> }
export type Orcamento = { km: number; linhas: [string, number][]; total: number; estimativa: [number, number] | null }

// ponytail: só feriados nacionais de data fixa; os móveis (Carnaval, Páscoa) pedem um calendário.
const FERIADOS = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25']
const BRASILIA = 3 * 3600

export function orcar(tipo: Tipo, p: Precos, c: { km: number; veiculo: Veiculo; categoria: string; quando: number }): Orcamento {
  const d = new Date((c.quando - BRASILIA) * 1000)
  const noite = d.getUTCHours() >= 22 || d.getUTCHours() < 6
  const folga = [0, 6].includes(d.getUTCDay()) || FERIADOS.includes(d.toISOString().slice(5, 10))
  const linhas = ([
    [`Distância: ${c.km} km × ${reais(p.km)}`, c.km * p.km],
    [tipo === 'visita' ? 'Atendimento no local' : 'Saída do guincho', p.saida],
    ...(tipo === 'guincho' ? [[`Adicional: ${VEICULOS[c.veiculo].toLowerCase()}`, p.veiculos[c.veiculo]], ['Adicional noturno', noite ? p.noturno : 0], ['Fim de semana ou feriado', folga ? p.folga : 0]] : []),
  ] as [string, number][]).filter(l => l[1] > 0)
  return { km: c.km, linhas, total: linhas.reduce((s, l) => s + l[1], 0), estimativa: (tipo === 'visita' && p.consertos[c.categoria]) || null }
}

/** NPS só existe a partir de 10 respostas; antes disso, null. */
export const nps = (notas: number[]) =>
  notas.length < 10
    ? null
    : Math.round(((notas.filter(n => n >= 9).length - notas.filter(n => n <= 6).length) / notas.length) * 100)

export const reais = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: centavos % 100 ? 2 : 0 })
