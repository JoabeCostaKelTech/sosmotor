import { useEffect, useState } from 'react'
import { api, guardarSessao, ir, sessao, useDados } from './api.ts'
import { Cena, Dividido } from './Historia.tsx'
import { Inicio, Oficinas } from './Landing.tsx'
import { Admin, Motorista, Prestador } from './Painel.tsx'
import { Campo, Form, Link, Menu } from './ui.tsx'

export function App() {
  const [caminho, setCaminho] = useState(location.pathname)
  useEffect(() => {
    const f = () => setCaminho(location.pathname)
    addEventListener('popstate', f)
    return () => removeEventListener('popstate', f)
  }, [])
  if (caminho === '/demo') return <Demo />
  if (caminho.startsWith('/demo/')) return <EntrarDemo papel={caminho.slice(6)} />
  if (caminho === '/painel') return sessao() ? <Painel /> : <Entrar />
  if (caminho === '/oficinas') return <Oficinas />
  if (caminho === '/cadastro/oficina') return <Cadastro papel="oficina" />
  if (caminho === '/cadastro/guincho') return <Cadastro papel="guincho" />
  if (caminho === '/entrar') return <Entrar />
  return <Inicio />
}

function Painel() {
  const { dados: eu, erro } = useDados('/eu')
  if (!eu) return <main className="estreito"><p role="status">{erro || 'Carregando…'}</p></main>
  return (
    <>
      <Menu>
        <span className="quem">{eu.nome}</span>
        {/* Na demo, sair deixaria um dos celulares sem uso. */}
        {!window.name.startsWith('demo-') && <button className="conta-menu" onClick={() => { guardarSessao(''); ir('/') }}>Sair</button>}
      </Menu>
      {eu.papel === 'motorista' ? <Motorista /> : eu.papel === 'admin' ? <main className="largo"><Admin /></main> : <Prestador eu={eu} />}
    </>
  )
}

export function EntrarCelular({ aoEntrar }: { aoEntrar: () => unknown }) {
  const [celular, setCelular] = useState('')
  const [demo, setDemo] = useState('')
  if (!demo) return (
    <Form key="celular" botao="Receber código" enviar={async d => { setDemo((await api('/codigo', d)).codigoDemo); setCelular(d.celular) }}>
      <Campo rotulo="Celular com DDD" name="celular" type="tel" autoComplete="tel" placeholder="11 90000-0000" />
    </Form>
  )
  return (
    <Form key="codigo" botao="Confirmar código" enviar={async d => { guardarSessao((await api('/entrar/motorista', { ...d, celular })).token); await aoEntrar() }}>
      <p className="nota">SMS simulado. Seu código é <strong>{demo}</strong>.</p>
      <Campo rotulo="Seu nome" name="nome" autoComplete="name" maxLength={80} />
      <Campo rotulo="Código de 4 dígitos" name="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={4} />
      <button type="button" className="texto" onClick={() => setDemo('')}>Trocar o celular</button>
    </Form>
  )
}

function Entrar() {
  const [prestador, setPrestador] = useState(false)
  return (
    <>
      <Menu />
      <Dividido visor={<><Cena qual="estrada" estado={() => ({ p: 0.38 })} inicio={0.1} suavidade={0.02} /><h1>{prestador ? 'Tem chamado esperando.' : 'Ajuda a caminho.'}</h1></>}>
        <h2>Entrar</h2>
        <div className="abas">
          <button aria-pressed={!prestador} onClick={() => setPrestador(false)}>Motorista</button>
          <button aria-pressed={prestador} onClick={() => setPrestador(true)}>Oficina ou guincho</button>
        </div>
        {prestador ? (
          <Form key="p" botao="Entrar" enviar={async d => { guardarSessao((await api('/entrar', d)).token); ir('/painel') }}>
            <Campo rotulo="E-mail" name="email" type="email" autoComplete="username" />
            <Campo rotulo="Senha" name="senha" type="password" autoComplete="current-password" />
            <p>Ainda não atende por aqui? <Link para="/cadastro/oficina">Cadastrar oficina</Link> ou <Link para="/cadastro/guincho">cadastrar guincho</Link>.</p>
          </Form>
        ) : <EntrarCelular aoEntrar={() => ir('/painel')} />}
      </Dividido>
    </>
  )
}

function Cadastro({ papel }: { papel: 'oficina' | 'guincho' }) {
  const guincho = papel === 'guincho'
  return (
    <>
      <Menu />
      <Dividido visor={<><Cena key={papel} qual={guincho ? 'estrada' : 'oficina'} estado={() => ({ p: guincho ? 0.81 : 1 })} inicio={guincho ? 0.45 : 0} suavidade={0.02} /><h1>{guincho ? 'Corrida perto de você.' : 'Encha o seu box.'}</h1></>}>
        <h2>{guincho ? 'Cadastrar guincho' : 'Cadastrar oficina'}</h2>
        <p>A equipe confere os dados e libera o acesso aos chamados.</p>
        <Form key={papel} botao="Enviar cadastro" enviar={async d => { guardarSessao((await api('/cadastro', { ...d, papel })).token); ir('/painel') }}>
          <Campo rotulo={guincho ? 'Nome do guincho ou responsável' : 'Nome da oficina'} name="nome" maxLength={80} />
          <Campo rotulo={guincho ? 'CPF ou CNPJ' : 'CNPJ'} name="documento" inputMode="numeric" />
          <Campo rotulo="Celular com DDD" name="celular" type="tel" autoComplete="tel" />
          <Campo rotulo="Endereço" name="endereco" autoComplete="street-address" />
          {guincho ? <>
            <Campo rotulo="Placa do guincho" name="placa" maxLength={8} />
            <Campo rotulo="Validade da CNH" name="cnh_validade" type="date" />
            <Campo rotulo="Validade do seguro" name="seguro_validade" type="date" dica="Precisa cobrir o veículo transportado." />
          </> : (
            <fieldset>
              <legend>Plano</legend>
              <label className="opcao"><input type="radio" name="plano" value="pro" defaultChecked /><span><strong>Pro</strong>R$ 99 por mês e 5% da visita</span></label>
              <label className="opcao"><input type="radio" name="plano" value="basico" /><span><strong>Básico</strong>Sem mensalidade e 15% da visita</span></label>
            </fieldset>
          )}
          <Campo rotulo="E-mail" name="email" type="email" autoComplete="email" />
          <Campo rotulo="Senha" name="senha" type="password" minLength={8} autoComplete="new-password" dica="Pelo menos 8 caracteres." />
        </Form>
      </Dividido>
    </>
  )
}

function EntrarDemo({ papel }: { papel: string }) {
  const [erro, setErro] = useState('')
  useEffect(() => {
    api('/entrar/demo', { papel }).then(r => { guardarSessao(r.token); history.replaceState(null, '', '/painel'); dispatchEvent(new PopStateEvent('popstate')) }, e => setErro(e.message))
  }, [papel])
  return <main className="estreito"><p role="status">{erro || 'Entrando…'}</p></main>
}

/** De quem é a vez e o que fazer: conduz a apresentação. */
function vez(c: any): [string, string] {
  if (!c || c.situacao === 'cancelado' || c.avaliado) return ['motorista', 'O motorista pede socorro']
  const escolhe = c.propostas?.length > 0
  switch (c.situacao) {
    case 'buscando_mecanico': return escolhe ? ['motorista', 'O motorista compara e paga a visita'] : ['oficina', 'O mecânico envia a proposta']
    case 'mecanico_a_caminho': return ['oficina', 'O mecânico chega e digita o código do motorista']
    case 'em_atendimento': return ['oficina', 'O mecânico registra se resolveu']
    case 'buscando_guincho': return escolhe ? ['motorista', 'O motorista aprova o guincho'] : ['guincho', 'O guincho envia a proposta']
    case 'guincho_a_caminho': return ['guincho', 'O guincho retira o carro com o código']
    case 'em_transporte': return ['guincho', 'O guincho entrega o carro com o novo código']
    default: return ['motorista', 'O motorista avalia, e o pagamento é liberado']
  }
}

function Demo() {
  const [chamado, setChamado] = useState<any>()
  useEffect(() => {
    const ler = () => {
      const token = sessionStorage.getItem('sessao:demo-motorista')
      if (token) fetch('/api/chamados', { headers: { authorization: `Bearer ${token}` } }).then(r => (r.ok ? r.json() : null)).then(d => d && setChamado(d.meus[0]), () => {})
    }
    ler()
    const t = setInterval(ler, 1000)
    return () => clearInterval(t)
  }, [])
  const [quem, fala] = vez(chamado)
  // O destaque segue a vez; clicar em outro celular o traz para a frente até a próxima etapa.
  const [escolhido, setEscolhido] = useState('')
  useEffect(() => setEscolhido(''), [fala])
  const frente = escolhido || quem
  return (
    <div className="demo">
      <header className="topo">
        <Link para="/" className="marca">Socorro Já</Link>
        <p className="fala" role="status" key={fala}>{fala}</p>
        <div>
          <button className="texto" onClick={() => api('/demo/zerar', {}).then(() => location.reload())}>Recomeçar</button>
          <a href="/demo/admin" target="_blank" rel="noopener">Equipe interna</a>
        </div>
      </header>
      <main className="telas">
        {[['motorista', 'Motorista'], ['oficina', 'Mecânico'], ['guincho', 'Guincho']].map(([p, t]) => (
          <section key={p} data-vez={frente === p || undefined}><h2><button aria-pressed={frente === p} onClick={() => setEscolhido(p)}>{t}</button></h2><iframe onLoad={e => e.currentTarget.contentWindow?.addEventListener('pointerdown', () => setEscolhido(p))} name={`demo-${p}`} src={`/demo/${p}`} title={`Tela: ${t}`} /></section>
        ))}
      </main>
      <small>Dados fictícios. SMS e pagamento simulados.</small>
    </div>
  )
}
