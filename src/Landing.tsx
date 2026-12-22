import { useRef, useState, type RefObject } from 'react'
import { MENSALIDADE, META_PRO, custoMensal, planoPor, reais, taxa } from '../shared/regras.ts'
import { ir, sessao } from './api.ts'
import { EntrarCelular } from './App.tsx'
import { Historia } from './Historia.tsx'
import { NovoChamado } from './Painel.tsx'
import { Link, Menu, Pictograma, Regua } from './ui.tsx'

const Rodape = () => (
  <footer>
    <p>Protótipo do Hackathon Keltech. Valores marcados como hipótese ainda serão confirmados no piloto.</p>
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
            { titulo: 'Seu dinheiro só sai no fim.', texto: 'A visita e o guincho ficam retidos no app até o fim. Fechou o conserto na mesma oficina? A visita vira crédito e você paga só a diferença, direto a ela.' },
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

// Exemplo do PRD, em centavos.
const VISITA = 20000, GUINCHO = 30000, CONSERTO = 80000

export function Oficinas() {
  const [horas, setHoras] = useState(40)
  const [hora, setHora] = useState(100)
  const [chamados, setChamados] = useState(10)
  const [visita, setVisita] = useState(200)
  const bruto = chamados * visita * 100
  const pro = planoPor(chamados) === 'pro'
  const custo = custoMensal(chamados, visita * 100)
  return (
    <div className="noite">
      <Menu />
      <main>
        <Historia cena="oficina"
          abertura={<><h1 className="longo">Receba chamados de motoristas perto da sua oficina.</h1><p>Seu box vazio vira serviço. Você define o preço e recebe pelo app.</p><span className="role">Role para encher o box</span></>}
          passos={[{ titulo: 'O carro chega.\nO conserto é todo seu.', texto: 'Se não resolver na rua, seu guincho traz o carro para cá. O serviço fechado na oficina não tem taxa.' }]}
          acao={<><Link para="/cadastro/oficina" className="botao amarelo">Quero receber chamados</Link><p className="miudo">Com {META_PRO} ou mais chamados atendidos no mês, sem mensalidade. Abaixo disso, {reais(MENSALIDADE.basico)} (hipótese).</p></>} />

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
              <p className="conta ganho">Sobram em visitas<strong>{reais(bruto - custo)}</strong>já pagos {reais(custo)} à plataforma no plano {pro ? 'Pro' : 'Básico'}</p>
            </div>
          </div>
          <small>Valores iniciais são hipótese, e o volume depende da região. O resultado não desconta combustível nem mão de obra, e não inclui os consertos.</small>
        </section>

        <section className="faixa">
          <h2>O que muda na sua oficina</h2>
          <div className="tres">
            <p><strong>Chamados perto da oficina</strong>O pedido já chega com o problema, a foto e a distância. Você responde só ao que vale a pena.</p>
            <p><strong>Pagamento garantido</strong>O motorista paga a visita antes de você sair. O repasse vem no fim do atendimento.</p>
            <p><strong>Conserto sem taxa</strong>O cliente paga o conserto direto a você, e a taxa é só da visita. Se 4 visitas virarem conserto de R$ 800, com 40% de margem, são R$ 1.280 no mês (hipótese).</p>
          </div>
        </section>

        <section className="faixa">
          <h2>Para onde vai o dinheiro</h2>
          <div className="divisao"><table>
            <thead><tr><th>O que aconteceu</th><th>Motorista paga no app</th><th>Acode</th><th>Oficina</th><th>Guincho</th></tr></thead>
            <tbody>{([['Resolveu no local', VISITA, 0], ['Precisou de guincho', VISITA, GUINCHO], ['Foi direto de guincho', 0, GUINCHO]] as const).map(([nome, v, g]) => {
              const tv = taxa('visita', v, 'pro'), tg = taxa('guincho', g, 'pro')
              return <tr key={nome}><th>{nome}</th><td>{reais(v + g)}</td><td>{reais(tv + tg)}</td><td>{v ? reais(v - tv) : '–'}</td><td>{g ? reais(g - tg) : '–'}</td></tr>
            })}</tbody>
          </table></div>
          <p className="nota"><strong>O conserto fica fora dessa conta.</strong> Se o cliente fechar com você, os {reais(VISITA)} da visita viram crédito: num conserto de {reais(CONSERTO)}, ele paga mais {reais(CONSERTO - VISITA)} direto à oficina, sem taxa.</p>
          <small>Exemplo com oficina e guincho no Pro (hipótese). No Básico, a taxa da visita é de {reais(taxa('visita', VISITA, 'basico'))} em vez de {reais(taxa('visita', VISITA, 'pro'))}.</small>
        </section>

        <section className="faixa planos">
          <div>
            <h2>{META_PRO} chamados no mês, mensalidade zero.</h2>
            <p>Você não escolhe plano: ele segue os chamados que você atendeu. O volume não é garantido, e a mensalidade não é devolvida se vierem poucos.</p>
            <Link para="/cadastro/oficina" className="botao amarelo">Quero receber chamados</Link>
          </div>
          <div>
            <table>
              <thead><tr><th>Chamados no mês</th><th>Plano</th><th>Mensalidade</th><th>Taxa da visita</th></tr></thead>
              <tbody>
                <tr><th>{META_PRO} ou mais</th><td>Pro</td><td>{reais(MENSALIDADE.pro)}</td><td>5%</td></tr>
                <tr><th>Menos de {META_PRO}</th><td>Básico</td><td>{reais(MENSALIDADE.basico)}</td><td>15%</td></tr>
              </tbody>
            </table>
            <small>Quem começa entra no Básico. A taxa de cada mês segue o plano alcançado no mês anterior. Preços em hipótese, a confirmar nas conversas e no piloto.</small>
          </div>
        </section>
      </main>
      <Rodape />
    </div>
  )
}
