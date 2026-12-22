import { useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'

// Sessão por aba (e por janela da demo), para usar perfis diferentes lado a lado.
const chave = `sessao:${window.name}`
export const sessao = () => sessionStorage.getItem(chave) ?? ''
export const guardarSessao = (t: string) => (t ? sessionStorage.setItem(chave, t) : sessionStorage.removeItem(chave))

export async function api<T = any>(rota: string, body?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch('/api' + rota, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${sessao()}` },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error('Sem conexão. Confira a internet e tente de novo.')
  }
  const dados = await r.json().catch(() => ({}))
  if (!r.ok) {
    if (r.status === 401 && sessao()) { guardarSessao(''); ir('/entrar') }
    throw new Error(dados.erro ?? 'Algo falhou aqui. Tente de novo.')
  }
  return dados
}

/** Busca a rota e atualiza a cada 2,5 s. */
export function useDados<T = any>(rota: string) {
  const [dados, setDados] = useState<T>()
  const [erro, setErro] = useState('')
  const atualizar = useCallback(() => api<T>(rota).then(d => { setDados(d); setErro('') }, e => setErro(e.message)), [rota])
  useEffect(() => {
    atualizar()
    const t = setInterval(atualizar, 2500)
    return () => clearInterval(t)
  }, [atualizar])
  return { dados, erro, atualizar }
}

/** Troca de página. O menu fica parado e o conteúdo cruza; sem suporte, a troca é direta. */
export function ir(caminho: string) {
  const trocar = () => {
    history.pushState(null, '', caminho)
    flushSync(() => dispatchEvent(new PopStateEvent('popstate')))
    scrollTo(0, 0)
  }
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return trocar()
  document.startViewTransition(trocar).ready.catch(() => {}) // aba oculta: o navegador pula a animação
}
