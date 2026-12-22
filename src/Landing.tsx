import { useRef, useState, type RefObject } from 'react'
import { custoMensal, reais } from '../shared/regras.ts'
import { ir, sessao } from './api.ts'
import { EntrarCelular } from './App.tsx'
import { Historia } from './Historia.tsx'
import { NovoChamado } from './Painel.tsx'
import { Link, Menu, Pictograma } from './ui.tsx'

const Rodape = () => (
  <footer>
    <p>Protótipo do Hackathon Keltech. O nome é provisório. Valores marcados como hipótese ainda serão confirmados no piloto.</p>
    <Link para="/demo">Ver a demonstração</Link>
  </footer>
)

/** Gaveta nativa: Esc, foco e leitor de tela já vêm do <dialog>. */
function Pedido({ gaveta }: { gaveta: RefObject<HTMLDialogElement | null> }) {
  const [enviar, setEnviar] = useState<(() => Promise<unknown>) | null>(null)
  const fechar = () => gaveta.current?.close()
  return (
    <dialog className="gaveta" ref={gaveta} aria-label="Preciso de socorro" onClick={e => e.target === e.currentTarget && fechar()}>
      <div>
        <button className="texto fechar" onClick={fechar}>Fechar</button>
        {enviar ? (
          <><h2>Para onde avisamos?</h2><p>Falta só confirmar seu celular.</p><EntrarCelular aoEntrar={async () => { try { await enviar() } finally { ir('/painel') } }} /></>
        ) : (
          <><h2>Preciso de socorro</h2><NovoChamado aoEnviar={async f => { if (sessao()) { await f(); ir('/painel') } else setEnviar(() => f) }} /></>
        )}
      </div>
    </dialog>
  )
}

export function Inicio() {
  const gaveta = useRef<HTMLDialogElement>(null)
  const abrir = () => gaveta.current?.showModal()
  return (
    <div className="noite">
      <Menu />
      <main>
        <Historia cena="estrada"
          abertura={<><h1>O carro parou?</h1><p>Um pedido só. O mecânico vai até você e, se não resolver ali, o guincho leva o carro.</p><span className="role">Role para ver como funciona</span></>}
          passos={[
            { titulo: 'O mecânico vai até você.', texto: 'Compare até 3 propostas, com valor, tempo de chegada e o que a visita inclui.' },
            { titulo: 'Não deu ali?\nO guincho vem.', texto: 'Primeiro chamamos o parceiro da oficina. Você aprova o valor antes de o carro subir.' },
            { titulo: 'Seu dinheiro só sai no fim.', texto: 'O pagamento fica retido até a entrega. Fechou o conserto na mesma oficina? A visita vira crédito.' },
          ]}
          acao={<button className="botao amarelo" onClick={abrir}>Preciso de socorro</button>} />
        <section className="fecho">
          <div className="placa">
            <ul className="direcoes">
              <li><Pictograma de="mecanico" /><span>Mecânico no local</span><b aria-hidden="true">↑</b></li>
              <li><Pictograma de="guincho" /><span>Guincho, se precisar</span><b aria-hidden="true">↗</b></li>
            </ul>
          </div>
          <div>
            <h2>Você atende na região?</h2>
            <p>Oficinas e guinchos recebem chamados de motoristas parados por perto.</p>
            <p className="links"><Link para="/oficinas">Sou oficina</Link><Link para="/cadastro/guincho">Tenho guincho</Link></p>
          </div>
        </section>
      </main>
      <Rodape />
      <Pedido gaveta={gaveta} />
    </div>
  )
}

function Regua({ rotulo, valor, mudar, min, max, passo = 1, mostra }: { rotulo: string; valor: number; mudar: (n: number) => void; min: number; max: number; passo?: number; mostra: string }) {
  return <label className="regua"><span>{rotulo}<output>{mostra}</output></span><input type="range" min={min} max={max} step={passo} value={valor} onChange={e => mudar(+e.target.value)} /></label>
}

export function Oficinas() {
  const [horas, setHoras] = useState(40)
  const [hora, setHora] = useState(100)
  const [chamados, setChamados] = useState(10)
  const [visita, setVisita] = useState(200)
  const bruto = chamados * visita * 100
  const pro = custoMensal('pro', chamados, visita * 100)
  const basico = custoMensal('basico', chamados, visita * 100)
  const plano = pro <= basico ? 'Pro' : 'Básico'
  const custo = Math.min(pro, basico)
  return (
    <div className="noite">
      <Menu />
      <main>
        <Historia cena="oficina"
          abertura={<><h1>Seu box vazio vira serviço hoje.</h1><p>Receba chamados de motoristas parados perto da oficina. Você define o preço e recebe pelo app.</p><span className="role">Role para encher o box</span></>}
          passos={[{ titulo: 'O carro chega.\nO conserto é todo seu.', texto: 'Se não resolver na rua, seu guincho traz o carro para cá. O serviço fechado na oficina não tem taxa.' }]}
          acao={<><Link para="/cadastro/oficina" className="botao amarelo">Quero participar do piloto</Link><p className="miudo">Piloto Pro de 60 dias, a R$ 99 por mês. Para oficinas de 3 a 10 funcionários.</p></>} />

        <section className="calculo">
          <h2>Quanto custa o seu box vazio?</h2>
          <div className="lados">
            <div>
              <Regua rotulo="Horas de box vazio por mês" valor={horas} mudar={setHoras} min={0} max={160} passo={5} mostra={`${horas} h`} />
              <Regua rotulo="Quanto vale sua hora" valor={hora} mudar={setHora} min={50} max={300} passo={10} mostra={reais(hora * 100)} />
              <p className="conta">Você perde por mês<strong>{reais(horas * hora * 100)}</strong></p>
            </div>
            <div>
              <Regua rotulo="Chamados atendidos por mês" valor={chamados} mudar={setChamados} min={1} max={30} mostra={String(chamados)} />
              <Regua rotulo="Preço da sua visita" valor={visita} mudar={setVisita} min={80} max={400} passo={10} mostra={reais(visita * 100)} />
              <p className="conta ganho">Sobram em visitas<strong>{reais(bruto - custo)}</strong>já pagos {reais(custo)} à plataforma no plano {plano}</p>
            </div>
          </div>
          <small>Valores iniciais são hipótese. O resultado não desconta combustível nem mão de obra, e não inclui os consertos.</small>
        </section>

        <section className="faixa">
          <h2>O que muda no seu mês</h2>
          <div className="tres">
            <p><strong>Menos hora parada</strong>10 chamados por mês é a meta por oficina no piloto (hipótese).</p>
            <p><strong>Visita paga, mesmo sem conserto</strong>O motorista paga antes de você sair. O repasse vem no fim do atendimento.</p>
            <p><strong>O conserto é todo seu</strong>A taxa incide só sobre a visita. O serviço fechado na oficina não tem taxa.</p>
          </div>
        </section>

        <section className="faixa planos">
          <div>
            <h2>5 chamados no mês, ou a mensalidade volta.</h2>
            <p>Garantia do piloto (hipótese).</p>
            <Link para="/cadastro/oficina" className="botao amarelo">Quero participar do piloto</Link>
          </div>
          <div>
            <table>
              <thead><tr><th>Plano</th><th>Mensal</th><th>Taxa da visita</th><th>Com {chamados} chamados</th></tr></thead>
              <tbody>
                <tr><th>Pro</th><td>R$ 99</td><td>5%</td><td>{reais(pro)}</td></tr>
                <tr><th>Básico</th><td>R$ 0</td><td>15%</td><td>{reais(basico)}</td></tr>
              </tbody>
            </table>
            <small>Preços em hipótese, a confirmar nas conversas e no piloto.</small>
          </div>
        </section>
      </main>
      <Rodape />
    </div>
  )
}
