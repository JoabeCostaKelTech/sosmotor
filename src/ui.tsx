import { useEffect, useState, type CSSProperties, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react'
import { ir, sessao } from './api.ts'

export const Link = ({ para, className, atual, children }: { para: string; className?: string; atual?: boolean; children: ReactNode }) => (
  <a href={para} className={className} aria-current={atual ? 'page' : undefined} onClick={e => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); ir(para) } }}>{children}</a>
)

/** O símbolo é o A do nome: triângulo de sinalização em cima, pista embaixo. */
export const Marca = () => <Link para="/" className="marca"><img src="/simbolo.svg" alt="Acode" width="19" height="18" /><span aria-hidden="true">code</span></Link>

const DESTINOS = [
  { para: '/', nome: 'Preciso de socorro', em: ['/'] },
  { para: '/oficinas', nome: 'Sou oficina', em: ['/oficinas', '/cadastro/oficina'] },
  { para: '/cadastro/guincho', nome: 'Tenho guincho', em: ['/cadastro/guincho'] },
]

/** Menu de todas as páginas. Nos painéis, `children` ocupa o lugar dos destinos. */
export function Menu({ children }: { children?: ReactNode }) {
  const [rolou, setRolou] = useState(false)
  useEffect(() => {
    const f = () => setRolou(scrollY > 12)
    f()
    addEventListener('scroll', f, { passive: true })
    return () => removeEventListener('scroll', f)
  }, [])
  const aqui = location.pathname
  const conta = sessao() ? '/painel' : '/entrar'
  return (
    <header className="topo" data-rolou={rolou || undefined}>
      <Marca />
      {children ?? <>
        <button className="abre-menu" popoverTarget="menu">Menu</button>
        {/* No celular é um popover nativo (Esc e toque fora fecham); no computador, a mesma lista fica na barra. */}
        <nav id="menu" popover="auto" aria-label="Principal" onClick={e => { const n = e.currentTarget; if (n.matches(':popover-open')) n.hidePopover() }}>
          {DESTINOS.map(d => <Link key={d.para} para={d.para} atual={d.em.includes(aqui)}>{d.nome}</Link>)}
          <Link para={conta} className="conta-menu" atual={aqui === conta}>{sessao() ? 'Meu painel' : 'Entrar'}</Link>
        </nav>
      </>}
    </header>
  )
}

export const Campo = ({ rotulo, dica, ...p }: { rotulo: string; dica?: string } & InputHTMLAttributes<HTMLInputElement>) => (
  <label className="campo"><span>{rotulo}</span><input required {...p} />{dica && <small>{dica}</small>}</label>
)

/** Formulário que trava durante o envio e mostra o erro no lugar. */
export function Form({ enviar, botao, children, classe = 'amarelo' }: { enviar: (d: Record<string, string>) => Promise<unknown>; botao: string; children?: ReactNode; classe?: string }) {
  const [erro, setErro] = useState('')
  const [indo, setIndo] = useState(false)
  const [lento, setLento] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErro(''); setIndo(true)
    // Resposta rápida não pisca "Enviando…"; só avisa se demorar.
    const t = setTimeout(() => setLento(true), 300)
    try { await enviar(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>) }
    catch (x) { setErro((x as Error).message) }
    finally { clearTimeout(t); setIndo(false); setLento(false) }
  }
  return (
    <form onSubmit={submit}>
      {children}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <button className={`botao ${classe}`} disabled={indo} data-lento={lento || undefined}>{lento ? 'Enviando…' : botao}</button>
    </form>
  )
}

/** Abas do painel: barra embaixo no celular, no alto do conteúdo no computador. */
export const Guias = ({ nomes, atual, trocar, novos = 0 }: { nomes: string[]; atual: number; trocar: (i: number) => void; novos?: number }) => (
  <nav className="guias" aria-label="Seções do painel" style={{ '--n': nomes.length, '--i': atual } as CSSProperties}>
    {nomes.map((n, i) => (
      <button key={n} aria-current={i === atual ? 'page' : undefined} onClick={() => { trocar(i); scrollTo(0, 0) }}>
        {n}{i === 0 && novos > 0 && <b aria-label={`${novos} em aberto`}>{novos}</b>}
      </button>
    ))}
  </nav>
)

export function Regua({ rotulo, valor, mudar, min, max, passo = 1, mostra }: { rotulo: string; valor: number; mudar: (n: number) => void; min: number; max: number; passo?: number; mostra: string }) {
  return <label className="regua"><span>{rotulo}<output>{mostra}</output></span><input type="range" min={min} max={max} step={passo} value={valor} onChange={e => mudar(+e.target.value)} /></label>
}

const TRACOS = {
  mecanico: 'M31 7a10 10 0 0 0-12.600 12.600L6 32a4.200 4.200 0 0 0 6 6l12.400-12.400A10 10 0 0 0 37 13l-6 6-6-6z',
  guincho: 'M3 30V17h9l5 7v6zM17 27h26M22 27 40 14M10 34a3 3 0 1 0 .01 0M34 34a3 3 0 1 0 .01 0',
  carro: 'M5 29v-7l5-2 4-8h15l6 8 5 2v7zM13 32a3 3 0 1 0 .01 0M32 32a3 3 0 1 0 .01 0M14 20h19',
}
export const Pictograma = ({ de }: { de: keyof typeof TRACOS }) => (
  <svg className="pictograma" viewBox="0 0 46 44" aria-hidden="true"><path d={TRACOS[de]} /></svg>
)
