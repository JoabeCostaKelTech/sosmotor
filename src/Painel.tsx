import { useState } from 'react'
import { CONSERTOS, MENSALIDADE, META_PRO, VEICULOS, orcar, reais, taxa, type Orcamento, type Precos, type Veiculo } from '../shared/regras.ts'
import { api, useDados } from './api.ts'
import { Cena, Dividido } from './Historia.tsx'
import { Campo, Form, Guias, Regua } from './ui.tsx'

const ETAPA: Record<string, string> = {
  buscando_mecanico: 'Buscando mecânico', mecanico_a_caminho: 'Mecânico a caminho', em_atendimento: 'Mecânico no local',
  buscando_guincho: 'Buscando guincho', guincho_a_caminho: 'Guincho a caminho', em_transporte: 'Carro no guincho',
  encerrado: 'Encerrado', cancelado: 'Cancelado',
}
const vivo = (c: any) => !['encerrado', 'cancelado'].includes(c.situacao)
const dia = (s: number) => new Date(s * 1000).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })
const centavos = (v: string) => Math.round(parseFloat(v.replace(',', '.')) * 100)

async function reduzirFoto(f: File) {
  const img = await createImageBitmap(f).catch(() => { throw new Error('Não foi possível ler a foto. Tente outra.') })
  const k = Math.min(1, 900 / Math.max(img.width, img.height))
  const c = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k })
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.7)
}

// Na demo, o pedido já vem preenchido para não gastar tempo de palco.
const EXEMPLO = window.name.startsWith('demo-')

/** Foto fictícia, para a demo não depender de arquivo no palco. */
function fotoExemplo() {
  const c = Object.assign(document.createElement('canvas'), { width: 640, height: 360 }), g = c.getContext('2d')!
  g.fillStyle = '#1c2836'; g.fillRect(0, 0, 640, 360)
  g.fillStyle = '#fff3d6'; g.font = '700 44px sans-serif'; g.textAlign = 'center'; g.fillText('Foto de exemplo', 320, 195)
  return c.toDataURL('image/jpeg', 0.7)
}

const Opcoes = ({ rotulo, name, de, inicial }: { rotulo: string; name: string; de: Record<string, string>; inicial: string }) => (
  <label className="campo"><span>{rotulo}</span><select name={name} defaultValue={inicial}>{Object.entries(de).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
)

/** Valor fechado de um lado, estimativa do outro: só o fechado é cobrado agora. */
function Conta({ o, total }: { o: Orcamento; total: string }) {
  return (
    <>
      <ul className="conta-linhas">{o.linhas.map(([nome, v]) => <li key={nome}><span>{nome}</span><span>{reais(v)}</span></li>)}<li><strong>{total}</strong><strong>{reais(o.total)}</strong></li></ul>
      {o.estimativa && <div className="estimativa">
        <p><span>Conserto, se precisar</span><strong>{reais(o.estimativa[0])} a {reais(o.estimativa[1])}</strong></p>
        <small>Valor estimado com base no que você informou. O preço final do conserto só é definido após a avaliação do mecânico e depende da sua aprovação.</small>
      </div>}
    </>
  )
}

// ---- motorista ----
export function NovoChamado({ aoEnviar }: { aoEnviar: (enviar: () => Promise<unknown>) => Promise<unknown> }) {
  const [direto, setDireto] = useState(false)
  const [vitima, setVitima] = useState(false)
  const [gps, setGps] = useState<{ lat: number; lng: number }>()
  const [aviso, setAviso] = useState('')
  if (vitima) return (
    <div className="alerta" role="alert">
      <h3>Ligue agora para o 192</h3>
      <p>O SAMU atende 24 horas. Cuide primeiro das pessoas; o carro fica para depois.</p>
      <a className="botao amarelo" href="tel:192">Ligar para o 192</a>
      <button className="texto" onClick={() => setVitima(false)}>Ninguém se feriu, voltar ao pedido</button>
    </div>
  )
  return (
    <Form botao="Pedir socorro" enviar={async d => {
      const arquivo = (document.getElementById('foto') as HTMLInputElement).files?.[0]
      const foto = arquivo ? await reduzirFoto(arquivo) : null
      await aoEnviar(() => api('/chamados', { ...d, ...gps, foto, direto, destino_km: Number(d.destino_km), liga: d.liga === 'sim' }))
    }}>
      <Campo rotulo="Onde você está" name="endereco" defaultValue={EXEMPLO ? 'Av. Exemplo, 500, em frente ao posto' : undefined} placeholder="Rua, número e ponto de referência" maxLength={200} />
      <button type="button" className="texto" onClick={() => {
        setAviso('Buscando sua localização…')
        if (!navigator.geolocation) return setAviso('Este navegador não informa a localização. Escreva o endereço.')
        navigator.geolocation.getCurrentPosition(
          p => { setGps({ lat: p.coords.latitude, lng: p.coords.longitude }); setAviso('Localização anexada ao pedido.') },
          () => setAviso('Localização não liberada. O endereço escrito já basta.'), { timeout: 8000 })
      }}>Anexar minha localização</button>
      {aviso && <small role="status">{aviso}</small>}
      <Campo rotulo="O que aconteceu" name="problema" defaultValue={EXEMPLO ? 'Apagou andando e não liga mais' : undefined} placeholder="Ex.: apagou andando e não liga mais" maxLength={500} />
      <Campo rotulo="Carro" name="carro" defaultValue={EXEMPLO ? 'Gol 2015 vermelho' : undefined} placeholder="Modelo, ano e placa" maxLength={80} />
      <div className="par">
        <Opcoes rotulo="Parece ser" name="categoria" de={{ outro: 'Não sei', ...CONSERTOS }} inicial={EXEMPLO ? 'partida' : 'outro'} />
        <Opcoes rotulo="Veículo" name="veiculo" de={VEICULOS} inicial="passeio" />
      </div>
      <fieldset className="lado">
        <legend>O carro liga?</legend>
        <label className="opcao"><input type="radio" name="liga" value="sim" required /> Liga</label>
        <label className="opcao"><input type="radio" name="liga" value="nao" defaultChecked={EXEMPLO} /> Não liga</label>
      </fieldset>
      <label className="campo"><span>Foto (opcional)</span><input id="foto" type="file" accept="image/*" /></label>
      <label className="opcao"><input type="checkbox" checked={direto} onChange={e => setDireto(e.target.checked)} /> Quero ir direto de guincho</label>
      {direto && <><Campo rotulo="Levar para onde" name="destino" maxLength={200} /><Campo rotulo="Quantos km até lá, mais ou menos" name="destino_km" type="number" min={1} max={500} dica="O preço do guincho depende dessa distância." /></>}
      <button type="button" className="texto perigo" onClick={() => setVitima(true)}>Houve acidente com vítima</button>
    </Form>
  )
}

function Trilho({ c }: { c: any }) {
  const passos = [...(c.oficina_id || c.situacao === 'buscando_mecanico' ? ['buscando_mecanico', 'mecanico_a_caminho', 'em_atendimento'] : []),
    ...(c.guincho_id || c.situacao === 'buscando_guincho' ? ['buscando_guincho', 'guincho_a_caminho', 'em_transporte'] : []), 'encerrado']
  const i = passos.indexOf(c.situacao)
  return <ol className="trilho">{passos.map((p, n) => <li key={p} className={n < i ? 'feito' : n === i ? 'agora' : ''} aria-current={n === i ? 'step' : undefined}>{ETAPA[p]}</li>)}</ol>
}

const Pessoa = ({ p, papel }: { p: any; papel: string }) => p ? <p className="pessoa"><span>{papel}</span><strong>{p.nome}</strong>{p.placa && <span>Placa {p.placa}</span>}<a href={`tel:${p.celular}`}>Ligar</a></p> : null

// Onde a cena 3D para em cada etapa do chamado.
const PONTO: Record<string, number> = { buscando_mecanico: 0, mecanico_a_caminho: 0.27, em_atendimento: 0.38, buscando_guincho: 0.4, guincho_a_caminho: 0.6, em_transporte: 0.86 }

function Visor({ c, titulo }: { c?: any; titulo: string }) {
  const naOficina = c?.situacao === 'encerrado' && c.guincho_id && !c.destino
  const p = !c ? 0 : c.situacao === 'encerrado' ? (c.guincho_id ? 0.86 : 0.38) : PONTO[c.situacao] ?? 0
  return (
    <>
      {naOficina ? <Cena key="o" qual="oficina" estado={() => ({ p: 1 })} inicio={0.2} suavidade={0.02} />
        : <Cena key="e" qual="estrada" estado={() => ({ p: c && !c.oficina_id && c.situacao === 'buscando_guincho' ? 0 : p, semMecanico: !c?.oficina_id, resolvido: c?.situacao === 'encerrado' })} suavidade={0.022} />}
      <h1 key={titulo}>{titulo}</h1>
      {c && <Trilho c={c} />}
    </>
  )
}

export function Motorista() {
  const { dados, erro, atualizar } = useDados('/chamados')
  const [aba, setAba] = useState(false)
  const [guia, setGuia] = useState(0)
  if (!dados) return <main className="estreito"><p role="status">{erro || 'Carregando…'}</p></main>
  const [c, ...antigos] = dados.meus
  const mostra = c && (vivo(c) || (c.situacao === 'encerrado' && !c.avaliado)) && !aba
  const guias = <Guias nomes={['Socorro', 'Histórico', 'Quem atende']} atual={guia} trocar={setGuia} novos={mostra ? 1 : 0} />
  const outras = <>
    {guia === 1 && <div className="guia"><h2>Seus chamados</h2>{!dados.meus.length && <p className="espera">Seus pedidos de socorro ficam guardados aqui.</p>}{dados.meus.map((x: any) => <Resumo key={x.id} c={x} />)}</div>}
    {guia === 2 && <QuemAtende />}
  </>
  if (!mostra) return (
    <Dividido visor={<Visor titulo="O carro parou?" />}>
      {guias}
      {/* A primeira aba só se esconde: o que foi digitado no pedido não se perde. */}
      <div className="guia" hidden={guia !== 0}>
        <h2>Preciso de socorro</h2>
        <NovoChamado aoEnviar={async f => { await f(); setAba(false); await atualizar() }} />
      </div>
      {outras}
    </Dividido>
  )
  const agir = (rota: string, body: unknown = {}) => api(`/chamados/${c.id}/${rota}`, body).then(atualizar)
  const buscando = c.situacao.startsWith('buscando')
  return (
    <Dividido visor={<Visor c={c} titulo={c.situacao === 'encerrado' ? (c.guincho_id ? 'Carro entregue.' : 'Resolvido.') : `${ETAPA[c.situacao]}.`} />}>
      {guias}
      <div className="guia" hidden={guia !== 0}>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {c.laudo && <p className="nota">Mecânico: {c.laudo}</p>}
      {c.codigo && (
        <div className="codigo">
          <p>{c.situacao === 'em_transporte' ? 'Informe este código quando o carro for entregue' : 'Informe este código quando o prestador chegar'}</p>
          <strong>{c.codigo}</strong>
        </div>
      )}
      <Pessoa p={c.oficina} papel="Mecânico" /><Pessoa p={c.guincho} papel="Guincho" />
      {buscando && <>
        {!c.propostas.length && <p role="status" className="espera">Avisamos quem atende perto de você. As propostas chegam aqui em até 5 minutos; depois disso, a busca vai mais longe.</p>}
        {c.propostas.map((p: any) => (
          <article className="proposta" key={p.id}>
            <div><h3>{p.nome}</h3><span>{p.nps === null ? 'Novo na plataforma' : `Nota ${p.nota.toLocaleString('pt-BR', { minimumFractionDigits: 1 })}`}</span></div>
            <p className="numeros"><strong>{reais(p.centavos)}</strong><span>chega em {p.minutos} min</span></p>
            {p.detalhe && <Conta o={p.detalhe} total="Total a pagar ao aceitar" />}
            <p>{p.inclui}</p>
            <Form botao={`Aceitar e pagar ${reais(p.centavos)}`} enviar={() => agir('pagar', { proposta: p.id, centavos: p.centavos })} />
          </article>
        ))}
        {c.propostas.length > 0 && <p className="miudo">{c.situacao === 'buscando_mecanico' ? 'A visita é cobrada mesmo sem conserto e vira crédito se você fechar na mesma oficina: aí você paga só a diferença, direto a ela. ' : ''}O valor fica retido até o fim. Pagamento simulado nesta versão.</p>}
      </>}
      {(buscando || c.situacao === 'mecanico_a_caminho') && <Form classe="contorno" botao={c.situacao === 'buscando_guincho' && c.oficina_id ? 'Recusar guincho e encerrar' : 'Cancelar chamado'} enviar={() => agir('cancelar')} />}
      {c.situacao === 'encerrado' && <Avaliar c={c} agir={agir} />}
      {antigos.length > 0 && <button className="texto" onClick={() => setAba(!vivo(c))} hidden={vivo(c)}>Abrir outro chamado</button>}
      </div>
      {outras}
    </Dividido>
  )
}

function QuemAtende() {
  const { dados = [], erro } = useDados<any[]>('/prestadores')
  return (
    <div className="guia">
      <h2>Quem atende pelo app</h2>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <ul className="lista">{dados.map(p => <li key={p.id}><div><strong>{p.nome}</strong><small>{p.papel === 'oficina' ? 'Mecânico' : 'Guincho'}</small></div>{p.reputacao.nps === null ? <span>Novo no app</span> : <div className="nota-lista"><strong>{p.reputacao.nota.toLocaleString('pt-BR', { minimumFractionDigits: 1 })}</strong><small>{p.reputacao.respostas} avaliações</small></div>}</li>)}</ul>
    </div>
  )
}

function Avaliacoes({ reputacao: r }: { reputacao: any }) {
  const { dados, erro } = useDados<any[]>('/avaliacoes')
  return (
    <div className="guia">
      <h2>O que os motoristas acharam</h2>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {r.nps !== null && <p className="espera">Nota média {r.nota.toLocaleString('pt-BR', { minimumFractionDigits: 1 })} e NPS {r.nps} nos últimos 90 dias.</p>}
      {dados?.length === 0 && <p className="espera">As notas aparecem aqui depois do primeiro atendimento.</p>}
      <ul className="lista">{dados?.map(a => <li key={a.id}><div><strong>{a.problema}</strong><small>{a.carro}, {dia(a.criado)}{a.motivo ? `. Motivo: ${a.motivo}` : ''}</small></div><b className="selo" data-baixa={a.nota <= 6 || undefined} aria-label={`Nota ${a.nota}`}>{a.nota}</b></li>)}</ul>
    </div>
  )
}

function Avaliar({ c, agir }: { c: any; agir: (r: string, b?: unknown) => Promise<unknown> }) {
  const quem = [[c.oficina_id, c.oficina, 'mecânico'], [c.guincho_id, c.guincho, 'guincho']].filter(q => q[0])
  const [notas, setNotas] = useState<Record<number, number>>({})
  return (
    <>
      <Pagamentos c={c} />
      {c.oficina && c.guincho && !c.destino && <p className="nota">Vai fechar o conserto com {c.oficina.nome}? Os {reais(c.pagamentos.find((p: any) => p.tipo === 'visita')?.centavos ?? 0)} da visita viram crédito. A diferença é paga direto à oficina, sem taxa do app.</p>}
      <Form botao="Enviar avaliação" enviar={d => agir('avaliar', { notas: quem.map(([id]) => ({ prestador: id, nota: Number(d[`n${id}`]), motivo: d[`m${id}`] })) })}>
        {quem.map(([id, p, papel]) => (
          <fieldset key={id}>
            <legend>De 0 a 10, quanto você recomendaria este {papel} ({p.nome}) a um amigo?</legend>
            <div className="escala">{Array.from({ length: 11 }, (_, n) => <label key={n}><input type="radio" name={`n${id}`} value={n} required onChange={() => setNotas({ ...notas, [id]: n })} /><span>{n}</span></label>)}</div>
            {notas[id] <= 6 && <label className="campo"><span>O que pesou na nota?</span><select name={`m${id}`} required defaultValue=""><option value="" disabled>Escolha</option>{['atraso', 'preço', 'atendimento', 'qualidade', 'dano ao carro'].map(m => <option key={m}>{m}</option>)}</select></label>}
          </fieldset>
        ))}
      </Form>
      {c.disputa ? <p className="nota">Em análise pela equipe: {c.disputa}</p> : (
        <details><summary>Algo deu errado? Contestar o pagamento</summary>
          <Form classe="contorno" botao="Contestar pagamento" enviar={d => agir('contestar', d)}><Campo rotulo="O que aconteceu" name="motivo" maxLength={500} /></Form>
        </details>
      )}
    </>
  )
}

const Pagamentos = ({ c, liquido }: { c: any; liquido?: boolean }) => (
  <ul className="pagamentos">{c.pagamentos.map((p: any) => <li key={p.tipo}><span>{p.tipo === 'visita' ? 'Visita do mecânico' : 'Guincho'}</span><strong>{reais(p.centavos - (liquido ? p.taxa : 0))}</strong><small>{liquido ? `já sem a taxa de ${reais(p.taxa)}, ` : ''}{p.situacao}</small></li>)}</ul>
)
const Resumo = ({ c, liquido }: { c: any; liquido?: boolean }) => <article className="resumo"><h3>{c.problema}</h3><p>{dia(c.criado)}. {c.carro}, {ETAPA[c.situacao].toLowerCase()}{c.disputa ? ', com contestação' : ''}</p><Pagamentos c={c} liquido={liquido} /></article>

// ---- oficina e guincho ----
// Em tela estreita (e na demo, com três telas) o valor basta; a cena fica para o computador.
const LARGO = matchMedia('(min-width: 861px)').matches

function VisorPrestador({ c, oficina }: { c?: any; oficina: boolean }) {
  if (!LARGO) return null
  return (
    <>
      {oficina && !c ? <Cena key="o" qual="oficina" estado={() => ({ p: 1, boxVazio: true })} />
        : <Cena key="e" qual="estrada" estado={() => ({ p: c ? PONTO[c.situacao] : 0.62, semMecanico: !c?.oficina_id })} inicio={c ? undefined : 0.45} suavidade={0.022} />}
      <h1 key={c?.situacao}>{c ? `${ETAPA[c.situacao]}.` : oficina ? 'Box livre.' : 'Pronto para sair.'}</h1>
    </>
  )
}

export function Prestador({ eu }: { eu: any }) {
  const { dados, erro, atualizar } = useDados('/chamados')
  const oficina = eu.papel === 'oficina'
  const [guia, setGuia] = useState(0)
  if (eu.situacao === 'pendente') return <Dividido visor={<><Cena qual={oficina ? 'oficina' : 'estrada'} estado={() => ({ p: 0 })} /><h1>Quase lá.</h1></>}><h2>Cadastro em análise</h2><p>A equipe está conferindo seus dados. Os chamados aparecem aqui assim que o acesso for liberado. Enquanto isso, deixe seus preços prontos.</p><MeusPrecos eu={eu} /></Dividido>
  if (eu.situacao === 'suspenso') return <main className="estreito"><h1>Acesso suspenso</h1><p>Você não recebe novos chamados até a equipe concluir a análise.</p></main>
  if (!dados) return <main className="estreito"><p role="status">{erro || 'Carregando…'}</p></main>
  const ativos = dados.meus.filter(vivo).filter((c: any) => !(oficina && ['buscando_guincho', 'guincho_a_caminho', 'em_transporte'].includes(c.situacao)))
  const outros = dados.meus.filter((c: any) => !ativos.includes(c))
  const recebido = dados.meus.flatMap((c: any) => c.pagamentos).filter((p: any) => p.situacao !== 'reembolsado').reduce((s: number, p: any) => s + p.centavos - p.taxa, 0)
  return (
    <Dividido classe="ganho" visor={<><VisorPrestador c={ativos[0]} oficina={oficina} /><p className="saldo"><span>Seus atendimentos somam</span><strong key={recebido}>{reais(recebido)}</strong><span>{eu.reputacao.nps === null ? `Novo na plataforma, ${eu.reputacao.respostas} de 10 avaliações` : `Nota ${eu.reputacao.nota.toLocaleString('pt-BR', { minimumFractionDigits: 1 })} em ${eu.reputacao.respostas} avaliações`}</span><span>{eu.mes.faltam ? `${eu.mes.faltam === 1 ? 'Falta 1 chamado' : `Faltam ${eu.mes.faltam} chamados`} para ${eu.plano === 'pro' ? 'manter o' : 'chegar ao'} Pro no mês que vem` : 'Pro garantido no mês que vem'}</span></p></>}>
      <Guias nomes={['Chamados', 'Histórico', 'Notas', oficina ? 'Guinchos' : 'Oficinas', 'Preços']} atual={guia} trocar={setGuia} novos={ativos.length + dados.abertos.length} />
      <div className="guia" hidden={guia !== 0}>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ativos.map((c: any) => <Atender key={c.id} c={c} oficina={oficina} atualizar={atualizar} />)}
      <h2>Chamados perto de você</h2>
      {dados.semPrecos && <div className="nota"><p><strong>Preencha seus preços para receber chamados.</strong> O app calcula a distância e monta a proposta por você.</p><button className="botao amarelo" onClick={() => setGuia(4)}>Preencher meus preços</button></div>}
      {!dados.semPrecos && !dados.abertos.length && <p className="espera">Nenhum chamado agora. Deixe esta tela aberta: eles aparecem sozinhos.</p>}
      {dados.abertos.map((c: any) => (
        <article className="chamado" key={c.id}>
          <h3>{c.problema}</h3>
          <p>{c.carro}. {c.liga ? 'O carro liga.' : 'O carro não liga.'} A {c.km.toLocaleString('pt-BR')} km de você.</p>
          {c.laudo && <p className="nota">Mecânico: {c.laudo}</p>}
          {c.foto && <img src={c.foto} alt="Foto enviada pelo motorista" />}
          {c.minhaProposta && <p className="nota">Proposta enviada: {reais(c.minhaProposta.centavos)}, em {c.minhaProposta.minutos} min. Aguardando o motorista.</p>}
          <Form botao={c.minhaProposta ? 'Atualizar proposta' : 'Enviar proposta'} classe={c.minhaProposta ? 'contorno' : 'amarelo'} enviar={d => api(`/chamados/${c.id}/proposta`, { minutos: Number(d.minutos), inclui: d.inclui }).then(atualizar)}>
            <Conta o={{ ...c.orcamento, estimativa: null }} total="O motorista paga" />
            <p className="miudo">Você recebe {reais(c.liquido)}, já sem a taxa. O valor vem dos seus preços.</p>
            <Campo rotulo="Chego em (min)" name="minutos" type="number" min={1} max={600} defaultValue={20} />
            <Campo rotulo="O que está incluído" name="inclui" defaultValue={oficina ? 'Deslocamento, diagnóstico e reparo simples' : 'Retirada, transporte e entrega'} maxLength={200} />
          </Form>
        </article>
      ))}
      </div>
      {guia === 1 && <div className="guia"><h2>Seus atendimentos</h2>{!outros.length && <p className="espera">Os atendimentos encerrados ficam guardados aqui, com o valor de cada um.</p>}{outros.map((c: any) => <Resumo key={c.id} c={c} liquido />)}</div>}
      {guia === 2 && <Avaliacoes reputacao={eu.reputacao} />}
      {guia === 3 && <Vinculos oficina={oficina} />}
      {guia === 4 && <MeusPrecos eu={eu} />}
    </Dividido>
  )
}

function Atender({ c, oficina, atualizar }: { c: any; oficina: boolean; atualizar: () => unknown }) {
  const agir = (rota: string, body: unknown) => api(`/chamados/${c.id}/${rota}`, body).then(atualizar)
  const mapa = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(c.endereco)}`
  return (
    <article className="chamado ativo">
      <h2>{ETAPA[c.situacao]}</h2>
      <p><strong>{c.problema}</strong><br />{c.carro}<br />{c.endereco} <a href={mapa} target="_blank" rel="noopener noreferrer">Ver rota</a></p>
      {!oficina && <p>Levar para: {c.destino ?? c.oficina?.nome}</p>}
      {c.situacao === 'em_atendimento' ? <Resultado agir={agir} /> : (
        <Form key={c.situacao} botao={c.situacao === 'em_transporte' ? 'Confirmar entrega' : oficina ? 'Confirmar chegada' : 'Confirmar retirada'} enviar={async d => {
          const arquivo = (document.getElementById('foto-carro') as HTMLInputElement | null)?.files?.[0]
          await agir('codigo', { codigo: d.codigo, ...(!oficina && { foto: arquivo ? await reduzirFoto(arquivo) : EXEMPLO ? fotoExemplo() : null }) })
        }}>
          <Campo rotulo="Código do motorista" name="codigo" inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" />
          {!oficina && <label className="campo"><span>Foto do carro na {c.situacao === 'em_transporte' ? 'entrega' : 'retirada'}</span><input id="foto-carro" type="file" accept="image/*" capture="environment" required={!EXEMPLO} /><small>{EXEMPLO ? 'Na demonstração, uma foto de exemplo vai junto.' : 'Obrigatória: sem ela, o repasse não é liberado.'}</small></label>}
        </Form>
      )}
      <Pessoa p={c.motorista} papel="Motorista" />
    </article>
  )
}

function Resultado({ agir }: { agir: (r: string, b: unknown) => Promise<unknown> }) {
  return (
    <Form botao="Registrar resultado" enviar={d => agir('resultado', { laudo: d.laudo, resolvido: d.resolvido === 'sim' })}>
      <Campo rotulo="O que você encontrou" name="laudo" defaultValue={EXEMPLO ? 'Correia dentada quebrada' : undefined} maxLength={500} />
      <fieldset>
        <legend>Resultado</legend>
        <label className="opcao"><input type="radio" name="resolvido" value="sim" required /> Resolvido no local</label>
        <label className="opcao"><input type="radio" name="resolvido" value="nao" /> Precisa de guincho</label>
      </fieldset>
    </Form>
  )
}

const emReais = (c = 0) => (c ? String(c / 100).replace('.', ',') : '')
const Dinheiro = (p: { rotulo: string; name: string; valor?: number; obrigatorio?: boolean }) => (
  <Campo rotulo={p.rotulo} name={p.name} inputMode="decimal" pattern="\d+([.,]\d{1,2})?" defaultValue={emReais(p.valor)} required={!!p.obrigatorio} placeholder={p.obrigatorio ? undefined : '0'} />
)
const lerPrecos = (d: Record<string, string>): Precos => {
  const v = (k: string) => (d[k] ? centavos(d[k]) || 0 : 0)
  return {
    km: v('km'), saida: v('saida'), noturno: v('noturno'), folga: v('folga'), veiculos: Object.fromEntries(Object.keys(VEICULOS).map(k => [k, v(`v_${k}`)])) as Record<Veiculo, number>,
    consertos: Object.fromEntries(Object.keys(CONSERTOS).filter(k => d[`de_${k}`] || d[`ate_${k}`]).map(k => [k, [v(`de_${k}`), v(`ate_${k}`)]])),
  }
}

function MeusPrecos({ eu }: { eu: any }) {
  const oficina = eu.papel === 'oficina', tipo = oficina ? 'visita' : 'guincho'
  const { dados, erro, atualizar } = useDados<{ precos: Precos | null; raio_km: number }>('/precos')
  const [rascunho, setRascunho] = useState<Precos>()
  const [km, setKm] = useState(10)
  const [salvo, setSalvo] = useState(false)
  if (!dados) return <p role="status">{erro || 'Carregando…'}</p>
  const p = dados.precos, vale = rascunho ?? p
  // Terça ao meio-dia: simula sem adicionais de horário.
  const total = vale ? orcar(tipo, vale, { km, veiculo: 'passeio', categoria: 'outro', quando: Date.UTC(2026, 11, 22, 15) / 1000 }).total : 0
  return (
    <div className="guia">
      <h2>Meus preços</h2>
      <p>O app calcula a distância e monta a proposta com estes valores. Mudanças valem só para novos chamados.</p>
      <div onInput={e => { const f = (e.target as HTMLElement).closest('form'); if (f) { setSalvo(false); setRascunho(lerPrecos(Object.fromEntries(new FormData(f)) as Record<string, string>)) } }}>
        <Form botao="Salvar preços" enviar={async d => { await api('/precos', { ...lerPrecos(d), raio_km: Number(d.raio_km) }); await atualizar(); setSalvo(true) }}>
          <div className="par">
            <Dinheiro rotulo={oficina ? 'Atendimento no local (R$)' : 'Saída do guincho (R$)'} name="saida" valor={p?.saida} obrigatorio />
            <Dinheiro rotulo="Por km (R$)" name="km" valor={p?.km} obrigatorio />
          </div>
          <Campo rotulo="Atendo até (km)" name="raio_km" type="number" min={1} max={200} defaultValue={dados.raio_km} />
          {oficina ? (
            <fieldset>
              <legend>Consertos mais comuns, de quanto a quanto</legend>
              <p className="miudo">O motorista vê como estimativa. O preço final é seu, depois de avaliar.</p>
              {Object.entries(CONSERTOS).map(([k, nome]) => <div className="faixa-preco" key={k}><span>{nome}</span><Dinheiro rotulo={`${nome}: de`} name={`de_${k}`} valor={p?.consertos[k]?.[0]} /><Dinheiro rotulo={`${nome}: até`} name={`ate_${k}`} valor={p?.consertos[k]?.[1]} /></div>)}
            </fieldset>
          ) : (
            <fieldset>
              <legend>Adicionais, se cobrar (R$)</legend>
              <div className="par"><Dinheiro rotulo="Noite, das 22h às 6h" name="noturno" valor={p?.noturno} /><Dinheiro rotulo="Fim de semana e feriado" name="folga" valor={p?.folga} /></div>
              <div className="par"><Dinheiro rotulo="Moto" name="v_moto" valor={p?.veiculos.moto} /><Dinheiro rotulo="Utilitário" name="v_utilitario" valor={p?.veiculos.utilitario} /></div>
            </fieldset>
          )}
          <div className="simulador">
            <Regua rotulo={oficina ? 'Simular distância até o carro' : 'Simular distância até o destino'} valor={km} mudar={setKm} min={1} max={50} mostra={`${km} km`} />
            <p><span>O motorista paga</span><strong>{reais(total)}</strong></p><p><span>Você recebe, sem a taxa</span><strong>{reais(total - taxa(tipo, total, eu.plano))}</strong></p>
          </div>
          {salvo && <p className="nota" role="status">Preços salvos. Valem para os próximos chamados.</p>}
        </Form>
      </div>
      <h2>Plano deste mês: {eu.plano === 'pro' ? 'Pro' : 'Básico'}</h2>
      <p>Neste mês você atendeu {eu.mes.atendidos} {eu.mes.atendidos === 1 ? 'chamado' : 'chamados'}. Com {META_PRO} ou mais, o mês fecha sem mensalidade; com menos, são {reais(MENSALIDADE.basico)}.{oficina && ' A taxa da visita no mês seguinte acompanha: 5% no Pro, 15% no Básico.'}</p>
    </div>
  )
}

function Vinculos({ oficina }: { oficina: boolean }) {
  const { dados = [], atualizar } = useDados<any[]>('/vinculos')
  return (
    <section className="guia">
      <h2>{oficina ? 'Seus guinchos' : 'Oficinas vinculadas'}</h2>
      {!dados.length && <p>{oficina ? 'Convide um guincho para receber seus chamados primeiro.' : 'Quando uma oficina convidar você, o convite aparece aqui.'}</p>}
      <ul className="lista">{dados.map(v => <li key={v.id}><strong>{v.nome}</strong>{v.aceito ? <span>Vinculado</span> : oficina ? <span>Convite enviado</span> : <button className="botao contorno" onClick={() => api(`/vinculos/${v.id}/aceitar`, {}).then(atualizar)}>Aceitar convite</button>}</li>)}</ul>
      {oficina && <details><summary>Convidar guincho</summary><Form classe="contorno" botao="Convidar" enviar={d => api('/vinculos', d).then(atualizar)}><Campo rotulo="Celular do guincho" name="celular" type="tel" /></Form></details>}
    </section>
  )
}

// ---- equipe interna ----
export function Admin() {
  const { dados: d, erro, atualizar } = useDados('/admin')
  if (!d) return <p role="status">{erro || 'Carregando…'}</p>
  const n = d.numeros
  const situar = (id: number, situacao: string) => () => api(`/admin/prestadores/${id}`, { situacao }).then(atualizar)
  return (
    <>
      <h1>Equipe interna</h1>
      <dl className="placar">
        {[['Chamados', n.chamados], ['Encerrados', n.encerrados], ['Resolvidos no local', n.encerrados ? `${Math.round((n.no_local / n.encerrados) * 100)}%` : '–'], ['Pago no app', reais(n.movimentado)], ['Taxas da plataforma', reais(n.taxas)]].map(([t, v]) => <div key={t}><dt>{t}</dt><dd>{v}</dd></div>)}
      </dl>
      <h2>Contestações</h2>
      {!d.disputas.length && <p>Nenhum pagamento contestado.</p>}
      {d.disputas.map((c: any) => (
        <article className="chamado" key={c.id}>
          <h3>Chamado {c.id}: {c.disputa}</h3><p>{c.carro}. {c.laudo}</p>
          {(c.foto_retirada || c.foto_entrega) && <div className="par">{[['Retirada', c.foto_retirada], ['Entrega', c.foto_entrega]].map(([t, f]) => f && <figure key={t}><img src={f} alt={`Carro na ${t.toLowerCase()}`} /><figcaption>{t}</figcaption></figure>)}</div>}<Pagamentos c={c} />
          <div className="par">
            <Form classe="contorno" botao="Reembolsar motorista" enviar={() => api(`/admin/disputas/${c.id}`, { reembolsar: true }).then(atualizar)} />
            <Form classe="contorno" botao="Liberar repasse" enviar={() => api(`/admin/disputas/${c.id}`, { reembolsar: false }).then(atualizar)} />
          </div>
        </article>
      ))}
      <h2>Prestadores</h2>
      <div className="rola"><table>
        <thead><tr><th>Nome</th><th>Tipo</th><th>Contato</th><th>Documentos</th><th>Avaliação</th><th>Situação</th><th>Ação</th></tr></thead>
        <tbody>{d.prestadores.map((p: any) => (
          <tr key={p.id}>
            <th>{p.nome}</th><td>{p.papel} {p.plano === 'pro' ? 'Pro' : 'Básico'}</td><td>{p.celular}<br />{p.email}</td>
            <td>{p.documento ?? 'Sem documento'}{p.placa && <><br />{p.placa}, seguro até {p.seguro_validade}, CNH até {p.cnh_validade}</>}</td>
            <td>{p.reputacao.nps === null ? 'Novo' : `NPS ${p.reputacao.nps}`}</td><td><span className="situacao" data-s={p.situacao}>{p.situacao}</span></td>
            <td>{p.situacao === 'aprovado' ? <button className="botao contorno" onClick={situar(p.id, 'suspenso')}>Suspender</button> : <button className="botao amarelo" onClick={situar(p.id, 'aprovado')}>Aprovar</button>}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </>
  )
}

