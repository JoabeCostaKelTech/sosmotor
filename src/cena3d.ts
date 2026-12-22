// Cena procedural: nenhum modelo ou imagem externa. A rolagem (0 a 1) dirige os veículos.
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const mat = (color: number, roughness = 0.45, metalness = 0.1) => new T.MeshStandardMaterial({ color, roughness, metalness })
const luz = (color: number) => new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0 })
const trecho = (p: number, a: number, b: number) => T.MathUtils.smootherstep(p, a, b)
const mistura = T.MathUtils.lerp

function caixa(pai: T.Object3D, m: T.Material, [w, h, d]: number[], [x, y, z]: number[], raio = 0.06) {
  const o = new T.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(raio, w / 2.1, h / 2.1, d / 2.1)), m)
  o.position.set(x, y, z)
  o.castShadow = o.receiveShadow = true
  pai.add(o)
  return o
}

/** Extruda um perfil lateral (x, y) na largura do veículo. */
function perfil(pai: T.Object3D, m: T.Material, pontos: number[][], largura: number, chanfro = 0.1) {
  const g = new T.ExtrudeGeometry(new T.Shape(pontos.map(([x, y]) => new T.Vector2(x, y))), { depth: largura - chanfro * 2, bevelSize: chanfro, bevelThickness: chanfro, bevelSegments: 5 })
  const o = new T.Mesh(g.translate(0, 0, -(largura - chanfro * 2) / 2), m)
  o.castShadow = o.receiveShadow = true
  pai.add(o)
}

function rodas(pai: T.Object3D, xs: number[], z: number, r = 0.34) {
  const g = new T.CylinderGeometry(r, r, 0.26, 28).rotateX(Math.PI / 2)
  const aro = new T.CylinderGeometry(r * 0.58, r * 0.58, 0.28, 20).rotateX(Math.PI / 2)
  for (const x of xs) for (const s of [-1, 1]) for (const [geo, m] of [[g, mat(0x11151a, 0.9)], [aro, mat(0xaab4bd, 0.3, 0.7)]] as const) {
    const o = new T.Mesh(geo, m)
    o.position.set(x, r, z * s)
    o.castShadow = true
    pai.add(o)
  }
}

function farois(pai: T.Object3D, x: number, y: number, z: number) {
  const m = luz(0xfff0c9)
  m.emissiveIntensity = 2.5
  for (const s of [-1, 1]) caixa(pai, m, [0.12, 0.16, 0.36], [x, y, z * s], 0.05)
  const foco = new T.SpotLight(0xffe7b0, 70, 15, 0.62, 0.9, 1.5)
  foco.position.set(x, y + 0.5, 0)
  foco.target.position.set(x + 4, 0, 0)
  pai.add(foco, foco.target)
}

function carro(cor: number) {
  const g = new T.Group()
  const lata = mat(cor, 0.5, 0.15)
  const vidro = mat(0x0b1622, 0.12, 0.6)
  perfil(g, lata, [[-2, 0.38], [-2.02, 0.78], [-1.5, 0.88], [0.85, 0.86], [1.9, 0.72], [2.02, 0.38]], 1.78)
  perfil(g, vidro, [[-1.55, 0.88], [-1.05, 1.32], [0.2, 1.32], [0.95, 0.88]], 1.52)
  perfil(g, lata, [[-1.02, 1.36], [-0.95, 1.4], [0.1, 1.4], [0.18, 1.36]], 1.42, 0.07)
  rodas(g, [-1.25, 1.25], 0.8)
  const pisca = luz(0xff9d1e)
  for (const x of [-2.02, 2.02]) for (const s of [-1, 1]) caixa(g, pisca, [0.16, 0.14, 0.3], [x, 0.66, 0.68 * s], 0.05)
  const brilho = [-2.5, 2.5].map(x => { const l = new T.PointLight(0xff8a14, 0, 6, 1.7); l.position.set(x, 0.7, 0); g.add(l); return l })
  return { g, pisca: (v: number) => { pisca.emissiveIntensity = v * 5; brilho.forEach(l => (l.intensity = v * 16)) } }
}

/** Placa de serviço no teto, para ler de cima. */
function placa() {
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 })
  const x = c.getContext('2d')!
  x.fillStyle = '#0b4ea2'; x.fillRect(0, 0, 256, 256)
  x.fillStyle = '#fff'; x.beginPath(); x.roundRect(26, 26, 204, 204, 18); x.fill()
  x.translate(42, 42); x.scale(3.8, 3.8); x.lineWidth = 3.4; x.lineJoin = 'round'; x.strokeStyle = '#26323f'
  x.stroke(new Path2D('M31 7a10 10 0 0 0-12.6 12.6L6 32a4.2 4.2 0 0 0 6 6l12.4-12.4A10 10 0 0 0 37 13l-6 6-6-6z'))
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  return t
}

function furgao() {
  const g = new T.Group()
  const branco = mat(0xf2f0e6, 0.4)
  perfil(g, branco, [[-2.5, 0.4], [-2.5, 2], [1.1, 2], [1.75, 1.15], [2.4, 1], [2.45, 0.4]], 1.95, 0.12)
  perfil(g, mat(0x0b1622, 0.12, 0.6), [[1.16, 1.98], [1.3, 1.95], [1.86, 1.2], [1.76, 1.18]], 1.7, 0.05)
  for (const s of [-1, 1]) caixa(g, mat(0x0b4ea2), [3.4, 0.34, 0.04], [-0.7, 1.05, 0.99 * s], 0.02)
  const teto = new T.Mesh(new T.PlaneGeometry(1.45, 1.45), new T.MeshStandardMaterial({ map: placa(), roughness: 0.6 }))
  teto.rotation.x = -Math.PI / 2
  teto.position.set(-0.7, 2.135, 0)
  g.add(teto)
  rodas(g, [-1.6, 1.55], 0.88, 0.38)
  farois(g, 2.5, 0.78, 0.7)
  return g
}

function guincho() {
  const g = new T.Group()
  const amarelo = mat(0xffbd12, 0.38, 0.15)
  const metal = mat(0x6b7a88, 0.5, 0.5)
  perfil(g, amarelo, [[1.6, 0.5], [1.6, 2.1], [2.9, 2.1], [3.45, 1.35], [3.7, 1.2], [3.7, 0.5]], 2.1, 0.12)
  perfil(g, mat(0x0b1622, 0.12, 0.6), [[2.95, 2.08], [3.08, 2.05], [3.58, 1.4], [3.48, 1.38]], 1.8, 0.05)
  caixa(g, metal, [5.4, 0.16, 2.2], [-1.35, 0.86, 0], 0.04)
  for (const s of [-1, 1]) caixa(g, amarelo, [5.4, 0.2, 0.12], [-1.35, 0.98, 1.08 * s], 0.04)
  for (let x = -3.6; x < 1.2; x += 0.6) caixa(g, mat(0x4d5a66, 0.7), [0.07, 0.03, 1.9], [x, 0.95, 0], 0.01)
  const giro = luz(0xffa51f)
  caixa(g, giro, [0.3, 0.2, 1.4], [2.2, 2.3, 0], 0.08)
  const clarao = new T.PointLight(0xff9b1f, 0, 11, 1.5)
  clarao.position.set(2.2, 3.1, 0)
  g.add(clarao)
  rodas(g, [-2.6, 2.7], 0.95, 0.44)
  farois(g, 3.78, 0.82, 0.78)
  return { g, giro: (v: number) => { giro.emissiveIntensity = 1 + v * 5; clarao.intensity = v * 26 } }
}

function piso(cor: string, repeticao: number) {
  const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 })
  const x = c.getContext('2d')!
  x.fillStyle = cor; x.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 26000; i++) {
    x.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${Math.random() * 0.13})` : `rgba(0,0,0,${Math.random() * 0.24})`
    x.fillRect(Math.random() * 512, Math.random() * 512, 1.6, 1.6)
  }
  const t = new T.CanvasTexture(c)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.repeat.set(repeticao, repeticao)
  t.anisotropy = 8
  t.colorSpace = T.SRGBColorSpace
  const o = new T.Mesh(new T.PlaneGeometry(160, 160), new T.MeshStandardMaterial({ map: t, roughness: 0.92 }))
  o.rotation.x = -Math.PI / 2
  o.receiveShadow = true
  return o
}

function faixa(cena: T.Object3D, w: number, d: number, x: number, z: number, cor = 0xf4ecd4) {
  const o = new T.Mesh(new T.PlaneGeometry(w, d), mat(cor, 0.8))
  o.rotation.x = -Math.PI / 2
  o.position.set(x, 0.012, z)
  o.receiveShadow = true
  cena.add(o)
}

function poste(cena: T.Scene, cor: number, forca: number, [x, y, z]: number[], alvo: number[], angulo = 0.6) {
  const l = new T.SpotLight(cor, forca, 40, angulo, 0.9, 1.7)
  l.position.set(x, y, z)
  l.target.position.set(alvo[0], alvo[1], alvo[2])
  l.castShadow = true
  l.shadow.mapSize.set(1024, 1024)
  l.shadow.bias = -0.0004
  l.shadow.normalBias = 0.03
  l.shadow.radius = 5
  cena.add(l, l.target)
  return l
}

export type Estado = { p: number; semMecanico?: boolean; boxVazio?: boolean; resolvido?: boolean }
type Quadro = (e: Estado, pisca: number, camera: T.PerspectiveCamera, retrato: boolean) => void

function estrada(cena: T.Scene): Quadro {
  cena.add(piso('#27415f', 34), new T.HemisphereLight(0x9cc4ff, 0x1d3450, 1.7))
  const lampada = poste(cena, 0xffc777, 950, [2, 13, -5], [0.5, 0, 0.6], 0.68)
  for (let x = -60; x < 80; x += 5) faixa(cena, 2.6, 0.15, x, -2.1)
  faixa(cena, 160, 0.15, 0, 1.75 + 1.1); faixa(cena, 160, 0.13, 0, -6.2, 0xffc61a); faixa(cena, 160, 0.13, 0, -6.5, 0xffc61a)

  const c = carro(0xc93a2b), v = furgao(), g = guincho()
  cena.add(c.g, v, g.g)
  const triangulo = new T.Mesh(new T.TorusGeometry(0.42, 0.07, 8, 3), luz(0xff3b1f))
  ;(triangulo.material as T.MeshStandardMaterial).emissiveIntensity = 0.9
  triangulo.rotation.set(-1.05, 0, Math.PI / 2)
  triangulo.position.set(-4, 0.32, 0.9)
  triangulo.castShadow = true
  cena.add(triangulo)

  const alvo = new T.Vector3()
  return ({ p, semMecanico, resolvido }, pisca, camera, retrato) => {
    v.visible = !semMecanico
    if (resolvido) pisca = 0
    const chega = trecho(p, 0.08, 0.36), encosta = trecho(p, 0.42, 0.63), sobe = trecho(p, 0.65, 0.78), parte = trecho(p, 0.82, 1)
    v.position.set(mistura(-30, -7.6, chega), 0, mistura(-0.4, 0.6, trecho(p, 0.24, 0.36)))
    const gx = mistura(-34, 8.4, encosta) + parte * 26
    // O guincho passa pela faixa ao lado e volta à frente do carro.
    const gz = mistura(-4.2, 0.6, trecho(p, 0.54, 0.63))
    g.g.position.set(gx, 0, gz)
    g.g.rotation.y = -Math.sin(trecho(p, 0.54, 0.63) * Math.PI) * 0.16
    c.g.position.set(mistura(0, gx - 1.5, sobe), Math.sin(Math.min(sobe * 1.3, 1) * Math.PI / 2) * 0.95, 0.6)
    c.g.rotation.z = Math.sin(sobe * Math.PI) * 0.16
    c.pisca(pisca * (1 - parte))
    g.giro(encosta > 0 ? pisca : 0)
    const longe = trecho(p, 0.05, 0.3)
    const foco = mistura(mistura(0, -3, chega), 4.6, encosta) + parte * 9
    // O poste acompanha a ação, para o assunto nunca ficar no escuro.
    lampada.position.x = foco + 2
    lampada.target.position.x = foco + 0.5
    const meio = !retrato && camera.aspect < 1.5
    const k = retrato ? mistura(1.75, 2.35, longe) : meio ? 1.4 : 1
    alvo.set(foco - (retrato ? 0 : mistura(1.1, 0, longe)), 0, retrato ? 0.6 : mistura(-0.5, 0.4, longe) - (meio ? mistura(1.7, 2.3, longe) : 0))
    camera.position.set(alvo.x + mistura(-1.6, 1, longe), mistura(11.5, 19, longe) * k, alvo.z + mistura(6.5, 9.5, longe) * k)
    camera.up.set(mistura(0.22, 0.06, longe), 1, 0)
    camera.lookAt(alvo)
  }
}

function oficina(cena: T.Scene): Quadro {
  cena.add(piso('#364c63', 20), new T.HemisphereLight(0xcfe2ff, 0x1c2f47, 1.5))
  poste(cena, 0xffdca0, 1000, [0, 14, -3], [0, 0, 0.4], 0.5)
  for (const x of [-6.9, -2.3, 2.3, 6.9]) faixa(cena, 0.16, 7, x, 0, 0xffc61a)
  faixa(cena, 13.96, 0.16, 0, -3.5, 0xffc61a)
  // Elevador de duas colunas em cada box.
  for (const x of [-4.6, 0, 4.6]) for (const s of [-1, 1]) {
    caixa(cena, mat(0x0b4ea2, 0.4), [0.34, 2.7, 0.44], [x + 1.75 * s, 1.35, -0.2], 0.05)
    caixa(cena, mat(0x26323f), [0.8, 0.1, 0.9], [x + 1.75 * s, 0.05, -0.2], 0.03)
    if (x) caixa(cena, mat(0xffc61a), [0.9, 0.12, 0.16], [x + 1.25 * s, 0.24, -0.2], 0.03)
  }
  const bancada = mat(0xb3322a, 0.4, 0.2)
  for (const x of [-5.2, -3.6, 0.8, 4.4]) { caixa(cena, bancada, [1.4, 1, 0.65], [x, 0.5, -4.7]); caixa(cena, mat(0x26323f, 0.6), [1.46, 0.07, 0.7], [x, 1.03, -4.7], 0.03) }
  for (const [x, z, n] of [[-1.5, -4.8, 4], [-1.9, -5.9, 3], [6, -4.8, 3]]) for (let i = 0; i < n; i++) {
    const o = new T.Mesh(new T.TorusGeometry(0.34, 0.14, 12, 28), mat(0x12171d, 0.95))
    o.rotation.x = Math.PI / 2
    o.position.set(x, 0.15 + i * 0.27, z)
    o.castShadow = true
    cena.add(o)
  }
  const vizinho = (cor: number, x: number) => { const v = carro(cor); v.g.rotation.y = Math.PI / 2; v.g.position.set(x, 0.12, 0); v.pisca(0); cena.add(v.g) }
  vizinho(0x1f5a4c, -4.6); vizinho(0x3f7fc4, 4.6)
  const c = carro(0xc93a2b)
  c.g.rotation.y = Math.PI / 2
  cena.add(c.g)
  const alvo = new T.Vector3()
  return ({ p, boxVazio }, pisca, camera, retrato) => {
    c.g.visible = !boxVazio
    const entra = trecho(p, 0.12, 0.72)
    c.g.position.set(0, 0, mistura(15, 0, entra))
    c.pisca(pisca * (1 - trecho(p, 0.72, 0.85)))
    const meio = !retrato && camera.aspect < 1.5
    const k = retrato ? 1.45 : meio ? 1.25 : 1
    alvo.set(retrato ? 0 : mistura(-1.8, 0, entra), 0, mistura(-0.2, 0.3, entra) - (meio ? 2.2 : 0))
    camera.position.set(alvo.x + mistura(2.4, -1.5, entra), mistura(13, 15.5, entra) * k, alvo.z + mistura(6, 8.5, entra) * k)
    camera.up.set(mistura(-0.14, 0.05, entra), 1, 0)
    camera.lookAt(alvo)
  }
}

/** Monta a cena no elemento e devolve a função de limpeza. */
export function montar(el: HTMLElement, qual: 'estrada' | 'oficina', estado: () => Estado, inicio = estado().p, suavidade = 0.09) {
  const r = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  r.setPixelRatio(Math.min(devicePixelRatio, 1.5))
  r.shadowMap.enabled = true
  r.shadowMap.type = T.PCFShadowMap
  r.toneMapping = T.ACESFilmicToneMapping
  el.append(r.domElement)
  const cena = new T.Scene()
  cena.background = new T.Color(0x0d1d33)
  const camera = new T.PerspectiveCamera(34, 1, 0.5, 120)
  const quadro = (qual === 'estrada' ? estrada : oficina)(cena)

  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches
  let p = inicio, id = 0
  const desenhar = (t: number) => {
    const e = estado()
    p = calmo ? e.p : p + (e.p - p) * suavidade
    // Pisca-alerta real: cerca de 85 ciclos por minuto, com a lâmpada esquentando e esfriando.
    quadro({ ...e, p }, calmo ? 0.7 : T.MathUtils.smoothstep(Math.sin(t / 112), -0.25, 0.35), camera, camera.aspect < 0.8)
    r.render(cena, camera)
  }
  const medir = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = el
    if (!w || !h) return
    r.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    desenhar(performance.now())
  })
  medir.observe(el)
  const laco = (t: number) => { desenhar(t); id = requestAnimationFrame(laco) }
  // Fora da tela, não gasta bateria.
  const visivel = new IntersectionObserver(([e]) => { cancelAnimationFrame(id); if (e.isIntersecting) id = requestAnimationFrame(laco) })
  visivel.observe(el)

  return () => {
    cancelAnimationFrame(id); medir.disconnect(); visivel.disconnect()
    cena.traverse(o => { if (o instanceof T.Mesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose() } })
    r.dispose(); r.domElement.remove()
  }
}
