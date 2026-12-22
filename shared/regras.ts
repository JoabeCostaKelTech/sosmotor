// Regras de cobrança do PRD (hipóteses). Dinheiro sempre em centavos inteiros.
export type Plano = 'basico' | 'pro'
export type Tipo = 'visita' | 'guincho'

export const MENSALIDADE: Record<Plano, number> = { basico: 0, pro: 9900 }

export const taxa = (tipo: Tipo, centavos: number, plano: Plano) =>
  Math.round((centavos * (tipo === 'visita' && plano === 'basico' ? 15 : 5)) / 100)

/** O que a oficina paga à plataforma no mês. */
export const custoMensal = (plano: Plano, chamados: number, visita: number) =>
  MENSALIDADE[plano] + chamados * taxa('visita', visita, plano)

/** NPS só existe a partir de 10 respostas; antes disso, null. */
export const nps = (notas: number[]) =>
  notas.length < 10
    ? null
    : Math.round(((notas.filter(n => n >= 9).length - notas.filter(n => n <= 6).length) / notas.length) * 100)

export const reais = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: centavos % 100 ? 2 : 0 })
