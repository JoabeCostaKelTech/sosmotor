import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Estado } from './cena3d.ts'

export type Passo = { titulo: string; texto: string }

/** Cena 3D ao vivo. `estado` é lido a cada quadro, então mudar de etapa anima sem remontar. */
export function Cena({ qual, estado, inicio, suavidade }: { qual: 'estrada' | 'oficina'; estado: () => Estado; inicio?: number; suavidade?: number }) {
  const el = useRef<HTMLDivElement>(null)
  const atual = useRef(estado)
  atual.current = estado
  useEffect(() => {
    let limpar = () => {}, vivo = true
    // Sem WebGL, o texto continua sobre o fundo noturno.
    import('./cena3d.ts').then(m => { if (vivo && el.current) { limpar = m.montar(el.current, qual, () => atual.current(), inicio, suavidade); el.current.dataset.pronto = '' } }).catch(e => console.warn('Cena 3D indisponível:', e))
    return () => { vivo = false; limpar() }
  }, [qual])
  return <div className="cena" ref={el} aria-hidden="true" />
}

/** Cena de um lado, conteúdo do outro; no celular, a cena vira o topo. */
export const Dividido = ({ visor, children, classe = '' }: { visor: ReactNode; children: ReactNode; classe?: string }) => (
  <main className="dividido"><div className={`visor ${classe}`}>{visor}</div><div className="corpo">{children}</div></main>
)

/** Palco fixo: a rolagem avança a cena 3D e troca as legendas. */
export function Historia({ cena, abertura, passos, acao }: { cena: 'estrada' | 'oficina'; abertura: ReactNode; passos: Passo[]; acao: ReactNode }) {
  const trilha = useRef<HTMLElement>(null)
  const [etapa, setEtapa] = useState(0)
  const total = passos.length + 1

  const progresso = () => {
    const t = trilha.current
    return t ? Math.min(1, Math.max(0, -t.getBoundingClientRect().top / (t.offsetHeight - innerHeight))) : 0
  }
  useEffect(() => {
    const rolar = () => setEtapa(Math.min(total - 1, Math.floor(progresso() * total + 0.35)))
    addEventListener('scroll', rolar, { passive: true })
    return () => removeEventListener('scroll', rolar)
  }, [total])

  return (
    <section className="historia" ref={trilha} style={{ height: `${total * 100}svh` }}>
      <div className="palco">
        <Cena qual={cena} estado={() => ({ p: progresso() })} />
        <div className="abertura" data-ativo={etapa === 0 || undefined}>{abertura}</div>
        {passos.map((p, i) => (
          <div className="passo" key={p.titulo} data-ativo={etapa === i + 1 || undefined}><h2>{p.titulo}</h2><p>{p.texto}</p></div>
        ))}
        <div className="acao">{acao}</div>
      </div>
    </section>
  )
}
