/* UMA SESSÃO DE VERDADE: O MESTRE E DOIS JOGADORES (MESA3D.md, etapa E).
   A Helena (Mestre), a Ana (Lyra) e o Bruno (Borin) ao mesmo tempo. Cada
   jogador num contexto isolado do navegador (outro "computador": cookies,
   cache e armazenamento só dele), com a rede escutada (HTTP, cada quadro
   do WebSocket, o console) — como o roteiro 46.

   AS CENAS
     Masmorra 12×8 (mapa 480×320): VERMELHO em (8..11, 0..3) — o segredo,
       nunca revelado até o controle final; MAGENTA em (0..1, 6..7) —
       revelado e escondido de novo; o resto verde/azul.
     Floresta 10×6 (mapa 400×240): AMARELO em (7..9, 0..2) — o segredo
       dela; o resto verde/azul.
   Figuras: Lyra e Borin (dos jogadores), um Goblin à vista e um Dragão
   na névoa. Área do Mestre na névoa ("Armadilha Secreta").

   O que se confere (os 14 pontos da etapa E):
     1. o Mestre alterna 2D ↔ 3D;  2. os dois jogadores abrem 2D e 3D;
     3. cada um move a SUA figura (e não a do outro);  4. as três mesas
     mexendo ao mesmo tempo convergem;  5. o Mestre cria e edita áreas;
     6. as áreas iguais no 2D e no 3D das três telas;  7. revelar e
     esconder durante a sessão;  8. trocar de cena com todos conectados;
     9/10. o Bruno cai e volta (socket) e a Ana recarrega a página: a
     visão volta certa, sem mostrar o que foi escondido enquanto isso;
     11. a câmera fica onde o jogador deixou se a cena não muda;  12. de
     cima ao abrir, controles livres, "Enquadrar" e "De cima";  13. o
     console sem erros;  14. nada vaza — rede (nenhum /img, nenhum mapa
     original, nenhum nome de área/figura escondida), canvas 2D, textura
     e tela 3D (o escondido é preto). Um controle no fim revela tudo e
     confere que os detectores ACHAM o vermelho quando ele pode sair. */

const { createRequire } = await import('node:module');
const { createHash } = await import('node:crypto');
const doProjeto = createRequire(path.join(process.env.PLAINUS_RAIZ, 'package.json'));
const jpeg = doProjeto('jpeg-js');
const sha = (b) => createHash('sha256').update(b).digest('hex');

/* ---- a escuta da rede de cada jogador ---- */
function novaEscuta(rotulo) {
  const rede = { rotulo, pedidos: [], corpos: [], quadros: [], console: [], respostas: new Map() };
  const ouvir = (d, c) => {
    const p = d.params || {};
    if (d.method === 'Network.requestWillBeSent') rede.pedidos.push({ url: p.request.url, metodo: p.request.method, corpo: p.request.postData || '' });
    else if (d.method === 'Network.responseReceived') rede.respostas.set(p.requestId, { url: p.response.url, status: p.response.status, tipo: p.response.mimeType });
    else if (d.method === 'Network.loadingFinished') {
      const info = rede.respostas.get(p.requestId);
      if (info) rede.corpos.push(c('Network.getResponseBody', { requestId: p.requestId }).then((r) => Object.assign({}, info, r.result || { semCorpo: true })));
    }
    else if (d.method === 'Network.webSocketFrameReceived' || d.method === 'Network.webSocketFrameSent') {
      rede.quadros.push({ dir: d.method === 'Network.webSocketFrameReceived' ? 'recebido' : 'enviado', opcode: p.response.opcode, dados: p.response.payloadData });
    }
    else if (d.method === 'Runtime.consoleAPICalled') {
      const texto = p.type + ': ' + p.args.map((a) => a.value !== undefined ? String(a.value) : (a.description || '')).join(' ');
      rede.console.push(texto);
      if (p.type === 'error') erros.push(rotulo + ', console: ' + texto);
    }
  };
  return { rede, ouvir };
}

/* ---- uma aba num contexto isolado (como no roteiro 46) ---- */
async function abaIsolada(rotulo, ouvir) {
  const versaoNav = await (await fetch('http://127.0.0.1:9333/json/version')).json();
  const nav = new WebSocket(versaoNav.webSocketDebuggerUrl);
  await new Promise((r) => nav.addEventListener('open', r));
  let k = 0; const pk = new Map();
  nav.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pk.has(d.id)) { pk.get(d.id)(d); pk.delete(d.id); } });
  const nc = (method, params = {}) => { const id = ++k; nav.send(JSON.stringify({ id, method, params })); return new Promise((r) => pk.set(id, r)); };
  const contexto = (await nc('Target.createBrowserContext', {})).result.browserContextId;
  const alvoId = (await nc('Target.createTarget', { url: 'about:blank', browserContextId: contexto })).result.targetId;
  const s = new WebSocket('ws://127.0.0.1:9333/devtools/page/' + alvoId);
  await new Promise((r) => s.addEventListener('open', r));
  let n = 8000; const p = new Map(); let carregada = null;
  const c = (method, params = {}) => { const id = ++n; s.send(JSON.stringify({ id, method, params })); return new Promise((r) => p.set(id, r)); };
  s.addEventListener('message', (m) => {
    const d = JSON.parse(m.data);
    if (d.id && p.has(d.id)) { p.get(d.id)(d); p.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') erros.push(rotulo + ': ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === 'Page.loadEventFired' && carregada) { carregada(); carregada = null; }
    if (d.method) ouvir(d, c);
  });
  await c('Page.enable'); await c('Runtime.enable');
  await c('Network.enable', { maxTotalBufferSize: 200000000, maxResourceBufferSize: 50000000 });
  await c('Page.addScriptToEvaluateOnNewDocument', { source: AJUDANTE });
  await c('Emulation.setFocusEmulationEnabled', { enabled: true });
  /* Menos movimento: sem o embalo do OrbitControls (o Edge sem janela
     desenha poucos quadros; como no roteiro 48). */
  await c('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const aba = {
    js: async (e) => { const r = await c('Runtime.evaluate', { expression: comAwait(e), returnByValue: true, awaitPromise: true }); if (!r.result) throw new Error(e + ' => o navegador respondeu com erro: ' + JSON.stringify(r.error)); if (r.result.exceptionDetails) throw new Error(e + ' => ' + r.result.exceptionDetails.exception?.description); return r.result.result.value; },
    ir: async (f) => { const w = new Promise((r) => { carregada = r; }); await c('Page.navigate', { url: url(f) }); await comPrazo(w, f); await esperarPronta(aba.js); await espera(300); },
    navegarPor: async (e) => { const w = new Promise((r) => { carregada = r; }); await aba.js(e); await comPrazo(w, e.slice(0, 120)); await esperarPronta(aba.js); await espera(300); },
    foto: async (nome) => { const r = await comLimite(c('Page.captureScreenshot', { format: 'png' })); if (r && r.result) writeFileSync(path.join(AQUI, 'fotos', nome + '.png'), Buffer.from(r.result.data, 'base64')); },
    frente: async () => { await c('Page.bringToFront'); },
    recarregar: async () => { const w = new Promise((r) => { carregada = r; }); await c('Page.reload', {}); await comPrazo(w, 'F5'); await esperarPronta(aba.js); await espera(300); },
    cmd: c,
    fechar: async () => { s.close(); await nc('Target.closeTarget', { targetId: alvoId }); await nc('Target.disposeBrowserContext', { browserContextId: contexto }); nav.close(); }
  };
  return aba;
}

/* ---- as cores ---- */
const classe = (r, g, b) => r > 140 && g < 90 && b < 90 ? 'verm' : r > 140 && g > 140 && b < 90 ? 'amar' : r > 140 && b > 140 && g < 90 ? 'mag' : g > 120 && r < 60 && b < 60 ? 'verde' : b > 120 && r < 60 && g < 60 ? 'azul' : null;
function coresDoJpeg(buf) {
  const im = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true });
  const n = { verm: 0, amar: 0, mag: 0, verde: 0, azul: 0 };
  for (let i = 0; i < im.width * im.height; i++) { const k = classe(im.data[i * 4], im.data[i * 4 + 1], im.data[i * 4 + 2]); if (k) n[k]++; }
  return n;
}
/* Os ladrilhos que passaram pela rede (a resposta com "_placeholder" e,
   logo depois, o binário com os JPEGs juntos), cada um decodificado. */
function ladrilhosDaRede(rede, de, ate) {
  const soma = { respostas: 0, ladrilhos: 0, verm: 0, amar: 0, mag: 0, verde: 0, azul: 0 };
  let resposta = null;
  for (const q of rede.quadros.slice(de, ate)) {
    if (q.dir !== 'recebido') continue;
    if (q.opcode === 2) {
      if (!resposta) continue;
      const buf = Buffer.from(q.dados, 'base64');
      soma.respostas++;
      for (const l of resposta.ladrilhos) {
        if (l.length !== 4) continue;
        soma.ladrilhos++;
        const c = coresDoJpeg(buf.subarray(l[2], l[2] + l[3]));
        for (const x of ['verm', 'amar', 'mag', 'verde', 'azul']) soma[x] += c[x];
      }
      resposta = null; continue;
    }
    resposta = null;
    if (q.dados.includes('"_placeholder"') && q.dados.includes('"ladrilhos"')) resposta = JSON.parse(q.dados.slice(q.dados.indexOf('[')))[0];
  }
  return soma;
}

/* ---- os mapas (desenhados na página do Mestre) ---- */
const DESENHOS = `window.__masmorra = () => { const cv = document.createElement('canvas'); cv.width = 480; cv.height = 320; const g = cv.getContext('2d');
  for (let l = 0; l < 8; l++) for (let c = 0; c < 12; c++) {
    g.fillStyle = (c >= 8 && l <= 3) ? 'rgb(230,0,0)' : (c <= 1 && l >= 6) ? 'rgb(210,0,210)' : ((c + l) % 2 === 0 ? 'rgb(0,170,0)' : 'rgb(0,0,190)');
    g.fillRect(c * 40, l * 40, 40, 40); }
  return cv.toDataURL('image/jpeg', 0.92); };
  window.__floresta = () => { const cv = document.createElement('canvas'); cv.width = 400; cv.height = 240; const g = cv.getContext('2d');
  for (let l = 0; l < 6; l++) for (let c = 0; c < 10; c++) {
    g.fillStyle = (c >= 7 && l <= 2) ? 'rgb(230,230,0)' : ((c + l) % 2 === 0 ? 'rgb(0,170,0)' : 'rgb(0,0,190)');
    g.fillRect(c * 40, l * 40, 40, 40); }
  return cv.toDataURL('image/jpeg', 0.92); }; true`;

/* ---- ajudas na página de cada jogador ---- */
const AJUDA = `
window.__classe = ${classe.toString()};
window.__analise = () => {
  const a = Ladrilhos.atual, cv = a.canvas, plano = a.plano;
  const cena = Conexao.visao.cena, C = cena.colunas, L = cena.linhas;
  const exp = cena.nevoa ? Nevoa.doTexto(cena.nevoa.exploradas, C, L).celulas : null;
  const tudo = !exp || exp.every(v => v === 1);
  const W = cv.width, H = cv.height, d = cv.getContext('2d').getImageData(0, 0, W, H).data;
  const vis = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { const l = Math.floor(plano.qy + (y + 0.5) / plano.sy);
    for (let x = 0; x < W; x++) { const c = Math.floor(plano.qx + (x + 0.5) / plano.sx);
      vis[y * W + x] = (c >= 0 && c < C && l >= 0 && l < L) ? (!exp || exp[l * C + c] === 1 ? 1 : 0) : (tudo ? 1 : 0); } }
  const n = { W, H, verm: 0, amar: 0, mag: 0, verde: 0, azul: 0, escondidos: 0, claroLonge: 0 };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], k = __classe(r, g, b);
    if (k) n[k]++;
    if (vis[i]) continue;
    n.escondidos++;
    if (Math.max(r, g, b) > 40) { let perto = false;
      for (let dy = -8; dy <= 8 && !perto; dy++) for (let dx = -8; dx <= 8; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && vis[yy * W + xx]) { perto = true; break; } }
      if (!perto) n.claroLonge++; }
  }
  return n;
};
window.__classe3d = (r, g, b) => r > 100 && g < r / 2 && b < r / 2 ? 'verm' : r > 90 && g > 90 && b < Math.min(r, g) / 2 ? 'amar' : r > 90 && b > 90 && g < Math.min(r, b) / 2 ? 'mag' : g > 60 && r < g / 2 && b < g / 2 ? 'verde' : null;
window.__tela3d = () => { const M = Mesa3D; M.deCima(); M.camera.updateMatrixWorld(); M.cena3d.updateMatrixWorld(true); M.renderer.render(M.cena3d, M.camera);
  const gl = M.renderer.getContext(); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, buf = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  const n = { w, h, verm: 0, amar: 0, mag: 0, verde: 0 };
  for (let i = 0; i < w * h; i++) { const k = __classe3d(buf[i * 4], buf[i * 4 + 1], buf[i * 4 + 2]); if (k) n[k]++; }
  return n; };
window.__figuras = () => JSON.stringify([...Mesa3D.figuras.values()].map(f => [f.texto, Math.round(f.grupo.position.x * 2) / 2, Math.round(f.grupo.position.z * 2) / 2]).sort());
window.__areas3d = () => JSON.stringify((Mesa3D.areasInfo || []).map(a => [a.texto, a.x, a.y, a.minha]).sort());
window.__areasVisao = () => JSON.stringify((Conexao.visao.cena.areas || []).map(a => [Planta.rotuloDaArea(a), a.x, a.y, !!a.minha]).sort());
true`;
const PRONTO = `!!window.Ladrilhos && !!Ladrilhos.atual && Ladrilhos.atual.estado === 'pronto' && !Ladrilhos.atual.ocupado && !!Ladrilhos.atual.plano`;
const curto = (n) => JSON.stringify(n).replace(/"/g, '');

/* ---- a câmera (como no roteiro 48) ---- */
const CAMERA = `(()=>{const M=Mesa3D, t=M.controles.target, o=M.camera.position.clone().sub(t), d=o.length();
  return JSON.stringify({ polar: Math.acos(Math.min(1, o.y / d)) * 180 / Math.PI, az: Math.atan2(o.x, o.z) * 180 / Math.PI, d: d,
    tx: t.x, tz: t.z, y: M.camera.position.y, max: M.controles.maxDistance, colunas: M.colunas, linhas: M.linhas, cabe: M.distanciaParaCaber() });})()`;
const camera = async (quem) => JSON.parse(await quem(CAMERA));
const perto = (a, b, folga) => Math.abs(a - b) <= folga;
const deCima = (c) => c.polar < 0.5 && perto(c.tx, c.colunas / 2, 0.01) && perto(c.tz, c.linhas / 2, 0.01) && perto(c.d, Math.min(c.max, c.cabe), 0.05) && c.y > 0;
const mostra = (c) => `polar ${c.polar.toFixed(2)}°, giro ${c.az.toFixed(1)}°, distância ${c.d.toFixed(2)}, alvo (${c.tx.toFixed(2)}, ${c.tz.toFixed(2)})`;
const mesma = (a, b) => perto(a.polar, b.polar, 0.2) && perto(a.az, b.az, 0.2) && perto(a.d, b.d, 0.02) && perto(a.tx, b.tx, 0.01) && perto(a.tz, b.tz, 0.01);
const assentar = async (quem) => { let a = await quem(CAMERA); for (let i = 0; i < 40; i++) { await espera(100); const b = await quem(CAMERA); if (a === b && !(await quem(`!!Mesa3D.rodando`))) return; a = b; } };
const arrastarFundo = async (c, quem, dx, dy) => {
  await quem(`(()=>{const c=[...document.querySelectorAll('canvas.mesa-3d')].find(c=>!c.hidden); c.scrollIntoView({block:'center'});})()`);
  await espera(150);
  const r = JSON.parse(await quem(`JSON.stringify(Object.assign(document.querySelector('canvas.mesa-3d').getBoundingClientRect().toJSON(), {alto: innerHeight}))`));
  const x0 = r.left + 20, y0 = Math.min(r.top + r.height, r.alto) - 20;
  if (y0 + dy < r.top + 5 || y0 + dy < 5) dy = Math.max(r.top, 0) + 5 - y0;
  const mouse = (type, x, y, buttons) => c('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  await mouse('mouseMoved', x0, y0, 0); await mouse('mousePressed', x0, y0, 1);
  for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', x0 + dx * i / 10, y0 + dy * i / 10, 1); await espera(16); }
  await mouse('mouseReleased', x0 + dx, y0 + dy, 0);
  await assentar(quem);
};
const botao3D = (quem, texto) => quem(`[...document.querySelectorAll('.controles-3d button')].find(b=>!b.closest('[hidden]') && b.textContent.trim()===${JSON.stringify(texto)}).click()`);

/* ---- o Mestre ---- */
const mestre = async (expr) => { await cmd('Page.bringToFront'); return js(expr); };
const forma = (C, L, c0, l0, c1, l1) => `Nevoa.paraTexto(Nevoa.forma(${C}, ${L}, { forma: 'retangulo', de: { col: ${c0}, lin: ${l0} }, ate: { col: ${c1}, lin: ${l1} } }))`;
const pintar = (cena, modo, c0, l0, c1, l1) => mestre(`(Acoes.executar('pintarNevoa', { cenaId: '${cena}', modo: '${modo}', celulas: ${cena === 'masmorra' ? forma(12, 8, c0, l0, c1, l1) : forma(10, 6, c0, l0, c1, l1)} }).erro || '')`);
const ESCUTA_MESTRE = `window.__errosConsole=[]; (()=>{const o=console.error; console.error=function(){ window.__errosConsole.push([].map.call(arguments,String).join(' ')); return o.apply(console, arguments); };})(); window.addEventListener('error', e => { if (!/ResizeObserver loop/.test(e.message)) window.__errosConsole.push('erro: ' + e.message); }); true`;

/* ==== 0. A campanha, os dois jogadores e as cenas ==== */
await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Sessão com dois jogadores'`);
await clicarENavegar(`document.getElementById('btnCriar').click()`);
await js(`const b=()=>document.getElementById('btnAvancar').click(); b(); document.getElementById('premissa').value='p'; document.getElementById('cenario').value='c'; b(); b(); b(); b();`);
await clicarENavegar(`document.getElementById('btnAvancar').click()`);
const codigo = await js(`Estado.campanha.codigo`);

const escutaAna = novaEscuta('Ana'), escutaBruno = novaEscuta('Bruno');
const entrar = async (rotulo, escuta, nome, heroi, raca, classeH) => {
  const aba = await abaIsolada(rotulo, escuta.ouvir);
  await aba.ir('index.html');
  ok(await aba.js(`document.cookie === '' && localStorage.length === 0`), rotulo + ': navegador limpo (outro computador: sem cookie nem armazenamento da Mestre)');
  await aba.js(`document.getElementById('nome').value=${JSON.stringify(nome)}; document.getElementById('codigo').value=${JSON.stringify(codigo)};`);
  await aba.navegarPor(`document.getElementById('btnEntrar').click()`);
  await aba.js(`try { localStorage.setItem('plainus:mapa-3d', '0'); } catch (e) {} true`);
  await aba.js(digita('#f-nome', heroi) + digita('#f-raca', raca) + digita('#f-classe', classeH));
  await aba.js(`document.querySelector('[data-acao="salvar-ficha"]').click()`); await espera(500);
  await aba.js(`(async()=>{for(let i=0;i<20&&!document.querySelector('.tour-pular');i++)await new Promise(r=>setTimeout(r,100));const b=document.querySelector('.tour-pular');if(b)b.click();})()`); await espera(300);
  return aba;
};
const ana = await entrar('Ana', escutaAna, 'Ana', 'Lyra', 'Elfa', 'Maga');
const bruno = await entrar('Bruno', escutaBruno, 'Bruno', 'Borin', 'Anão', 'Guerreiro');
const sessaoAna = JSON.parse(await ana.js(`JSON.stringify(Conexao.sessao)`));
const sessaoBruno = JSON.parse(await bruno.js(`JSON.stringify(Conexao.sessao)`));
ok(sessaoAna.papel === 'jogador' && sessaoBruno.papel === 'jogador' && sessaoAna.jogadorId !== sessaoBruno.jogadorId && sessaoAna.campanhaId === sessaoBruno.campanhaId, 'dois jogadores diferentes na mesma mesa (Ana e Bruno)');

await cmd('Page.bringToFront');
await ir('mapas.html');
await js(ESCUTA_MESTRE);
await js(`(async()=>{ ${DESENHOS}; const e = await T.gravado();
  e.cenas = (e.cenas || []).concat([
    { id: 'masmorra', nome: 'Masmorra', colunas: 12, linhas: 8, imagem: __masmorra(), nevoa: Nevoa.nova(12, 8), paredes: [], tokens: [], marcadores: [], areas: [] },
    { id: 'floresta', nome: 'Floresta', colunas: 10, linhas: 6, imagem: __floresta(), nevoa: Nevoa.nova(10, 6), paredes: [], tokens: [], marcadores: [], areas: [] }]);
  e.cenaAtual = 'masmorra'; await T.trocar(e); return true; })()`);
ok(await aguardar(`Estado.cenas.length === 2 && Estado.cenas.every(c => /^img\\/[0-9a-f]{64}\\.jpg$/.test(c.imagem))`, js, 100), 'duas cenas com mapa no servidor: Masmorra (12×8) e Floresta (10×6), as duas com névoa');
const MAPAS = await js(`JSON.stringify(Estado.cenas.map(c => c.imagem.slice(4, 68)))`).then(JSON.parse);
await js(`Acoes.executar('escolherCena', { id: 'masmorra' })`); await espera(300);
await js(`document.querySelector('[data-acao="trazer-grupo"]').click()`); await espera(500);
await js(`(async()=>{ const e = await T.gravado(); const c = e.cenas.find(x => x.id === 'masmorra');
  const lyra = c.tokens.find(t => t.nome === 'Lyra'), borin = c.tokens.find(t => t.nome === 'Borin');
  lyra.col = 1; lyra.lin = 1; borin.col = 2; borin.lin = 1;
  c.tokens.push({ id: 'gob', nome: 'Goblin', inicial: 'G', tipo: 'inimigo', col: 4, lin: 4 }, { id: 'dra', nome: 'Dragão', inicial: 'D', tipo: 'inimigo', col: 9, lin: 2 });
  await T.trocar(e); return true; })()`);
ok(await aguardar(`(()=>{ const c = Estado.cenas.find(x => x.id === 'masmorra'); return c.tokens.length === 4 && c.tokens.some(t => t.nome === 'Lyra' && t.heroiId) && c.tokens.some(t => t.nome === 'Borin' && t.heroiId); })()`, js, 100), 'na Masmorra: Lyra e Borin (dos jogadores), Goblin e Dragão');
ok(!(await pintar('masmorra', 'revelar', 0, 0, 5, 5)), 'a Mestre revela a sala (0..5, 0..5); o resto da Masmorra fica na névoa');
/* Pelo caminho da própria tela (Mapa.marcarArea: a ação E o redesenho, como o
   clique faz). Só o Acoes.executar não redesenha o mapa 2D: a área só aparecia
   se algum redesenho alheio viesse depois (o módulo 3D chegando) — corrida. */
ok(!(await mestre(`(() => { Mapa.marcarArea({ x: 9.5, y: 1.5, raio: 3, nome: 'Armadilha Secreta' }); return Estado.cenaAtual === 'masmorra' && Estado.cenas.find(c => c.id === 'masmorra').areas.some(a => a.nome === 'Armadilha Secreta' && a.dono === 'mestre') ? '' : 'não marcou'; })()`)), 'a Mestre marca a área dela NA NÉVOA ("Armadilha Secreta", em (9,5; 1,5))');
await espera(400);

/* ==== 1. O Mestre: 2D ↔ 3D ==== */
await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d"]')`);
await js(`if (Mapa.em3D) document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`!Mapa.em3D && document.querySelectorAll('#mapa svg .areas-planta > g, svg .areas-planta > g').length >= 1`), 'Mestre 2D: a Masmorra, com a área dele desenhada — ' + await js(`JSON.stringify({ em3D: Mapa.em3D, cena: Estado.cenaAtual, areas: (Estado.cenas.find(c => c.id === 'masmorra') || {}).areas, svgs: document.querySelectorAll('svg').length, grupos: document.querySelectorAll('svg .areas-planta > g').length, ferramenta: Mapa.ferramenta })`));
await js(`document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`Mapa.em3D && !Mesa3D.canvas.hidden && Mesa3D.figuras.size === 4 && (Mesa3D.areasInfo || []).length === 1`, js, 100), 'Mestre 3D: as 4 figuras (vê o Dragão) e a área na névoa');
ok(await js(`Mesa3D.nevoaInfo.ligada === false`), 'Mestre 3D: sem névoa na mesa dele (vê tudo)');
await js(`document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`!Mapa.em3D && Mesa3D.canvas.hidden`), 'Mestre: de volta ao 2D (a mesa 3D se esconde)');
await js(`document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`Mapa.em3D && !Mesa3D.canvas.hidden && Mesa3D.figuras.size === 4 && document.querySelectorAll('canvas.mesa-3d').length === 1`, js, 100), 'Mestre: e no 3D de novo — uma mesa 3D só na página');

/* ==== 2. Os dois jogadores: 2D, depois 3D ==== */
for (const [rotulo, aba] of [['Ana', ana], ['Bruno', bruno]]) {
  await aba.frente();
  await aba.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(400);
  await aba.js(AJUDA);
  ok(await aguardar(`${PRONTO} && Ladrilhos.atual.cenaId === 'masmorra' && Ladrilhos.atual.canvas.width === 480 && !MesaJogador.em3D`, aba.js, 150), rotulo + ' 2D: o mapa em ladrilhos da Masmorra (480×320) montado');
  ok(await aba.js(`document.querySelectorAll('.mapa-jogador svg [data-token], .mapa-jogador svg .token').length >= 0 && JSON.stringify(Conexao.visao.cena.tokens.map(t => t.nome).sort()) === '["Borin","Goblin","Lyra"]'`), rotulo + ' 2D: na visão, Lyra, Borin e Goblin — o Dragão (na névoa) não');
  const n = JSON.parse(await aba.js(`JSON.stringify(__analise())`));
  ok(n.verm === 0 && n.mag === 0 && n.claroLonge === 0 && n.verde > 3000, rotulo + ' 2D: no canvas, nenhum vermelho/magenta; o escondido é preto; a sala aparece — ' + curto(n));
  ok(await aba.js(`(Conexao.visao.cena.areas || []).length === 0 && JSON.stringify(Conexao.visao).indexOf('Armadilha') === -1`), rotulo + ': a área do Mestre na névoa não chega (nem o nome)');
  await aguardar(`!!window.Mesa3D && Mesa3D.disponivel() && !!document.querySelector('[data-acao="ver-3d-jogador"]')`, aba.js);
  await aba.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
  ok(await aguardar(`MesaJogador.em3D && !Mesa3D.canvas.hidden && Mesa3D.figuras.size === 3 && Mesa3D.texturaMapa && Mesa3D.texturaMapa.image === Ladrilhos.atual.canvas && Mesa3D.imagemAtual === null`, aba.js, 150), rotulo + ' 3D: 3 figuras; a textura é o canvas dos ladrilhos (nenhuma imagem por endereço)');
  await assentar(aba.js);
  const c = await camera(aba.js);
  ok(deCima(c), rotulo + ' 3D: abre DE CIMA, no centro da Masmorra — ' + mostra(c));
}

/* ==== 12. Os controles livres e os botões (Ana) ==== */
await ana.frente();
await arrastarFundo(ana.cmd, ana.js, 0, -150);
let cA = await camera(ana.js);
ok(cA.polar > 15 && cA.polar <= 85.01, 'Ana: arrastar o fundo inclina a câmera (controle livre) — ' + mostra(cA));
await arrastarFundo(ana.cmd, ana.js, 200, 0);
const girada = await camera(ana.js);
ok(Math.abs(((girada.az - cA.az + 540) % 360) - 180) > 15, 'Ana: arrastar para o lado gira — ' + mostra(girada));
await botao3D(ana.js, 'Enquadrar'); await assentar(ana.js);
cA = await camera(ana.js);
ok(perto(cA.polar, 52, 0.5) && perto(cA.tx, 6, 0.01) && perto(cA.tz, 4, 0.01), 'Ana: "Enquadrar" — ' + mostra(cA));
await botao3D(ana.js, 'De cima'); await assentar(ana.js);
ok(deCima(await camera(ana.js)), 'Ana: "De cima" volta à visão superior');
/* A Ana deixa a câmera inclinada e girada; o Bruno, de cima. */
await arrastarFundo(ana.cmd, ana.js, 150, -120);
const camAna = await camera(ana.js);
await bruno.frente();
await arrastarFundo(bruno.cmd, bruno.js, -120, -100);
const camBruno = await camera(bruno.js);
ok(camAna.polar > 15 && camBruno.polar > 15, 'as duas câmeras inclinadas, cada uma do seu jeito (Ana ' + mostra(camAna) + '; Bruno ' + mostra(camBruno) + ')');

/* ==== 3. Cada jogador move a SUA figura ==== */
await ana.js(`enviarMeuToken(3, 2)`);
ok(await aguardar(`(()=>{ const t = Estado.cenas.find(c => c.id === 'masmorra').tokens.find(t => t.nome === 'Lyra'); return t.col === 3 && t.lin === 2; })()`, js, 100), 'Ana move a Lyra para (3, 2): o servidor grava (a tela do Mestre mostra)');
ok(await aguardar(`__figuras().includes('["Lyra",3.5,2.5]')`, bruno.js, 100), '…e a mesa 3D do Bruno acompanha');
await bruno.js(`enviarMeuToken(2, 3)`);
ok(await aguardar(`__figuras().includes('["Borin",2.5,3.5]')`, ana.js, 100), 'Bruno move o Borin para (2, 3): a mesa 3D da Ana acompanha');
ok(await aguardar(`(()=>{ const t = Estado.cenas.find(c => c.id === 'masmorra').tokens.find(t => t.nome === 'Borin'); return t.col === 2 && t.lin === 3; })()`, js, 100), '…e o Mestre também');
/* Permissões: só a SUA figura; ações de Mestre recusadas pelo servidor. */
const recusa = async (aba, nome, dados) => JSON.stringify(await aba.js(`Conexao.acaoJogador(${JSON.stringify(nome)}, ${JSON.stringify(dados)})`));
const r1 = await recusa(bruno, 'moverToken', { cenaId: 'masmorra', id: 'gob', col: 0, lin: 0 });
const r2 = await recusa(bruno, 'pintarNevoa', { cenaId: 'masmorra', modo: 'revelar', celulas: 'x' });
const r3 = await recusa(ana, 'marcarArea', { cenaId: 'masmorra', x: 1, y: 1, raio: 3, nome: 'Hack' });
const r4 = await recusa(ana, 'escolherCena', { id: 'floresta' });
await espera(400);
ok([r1, r2, r3, r4].every((r) => /erro/.test(r)), 'ações de Mestre pelo canal de jogador: recusadas pelo servidor — ' + [r1, r2, r3, r4].join(' | '));
ok(await js(`(async()=>{ const e = await T.gravado(); const c = e.cenas.find(x => x.id === 'masmorra'); return e.cenaAtual === 'masmorra' && c.tokens.find(t => t.id === 'gob').col === 4 && !c.areas.some(a => a.nome === 'Hack') && Nevoa.doTexto(c.nevoa.exploradas, 12, 8).celulas[11] !== 1; })()`), '…e nada mudou no servidor (Goblin no lugar, sem "Hack", segredo escondido, mesma cena)');

/* ==== 4. Tudo ao mesmo tempo ==== */
await Promise.all([
  ana.js(`enviarMeuToken(4, 2)`),
  bruno.js(`enviarMeuToken(1, 4)`),
  js(`Acoes.executar('moverToken', { cenaId: 'masmorra', id: 'gob', col: 5, lin: 5 }).erro || ''`),
  js(`Acoes.executar('pintarNevoa', { cenaId: 'masmorra', modo: 'revelar', celulas: ${forma(12, 8, 6, 4, 7, 5)} }).erro || ''`)
]);
const FIM4 = `["Borin",1.5,4.5]`;
for (const [rotulo, aba] of [['Ana', ana], ['Bruno', bruno]]) {
  ok(await aguardar(`(()=>{ const f = __figuras(); return f.includes('["Lyra",4.5,2.5]') && f.includes('${FIM4}') && f.includes('["Goblin",5.5,5.5]'); })()`, aba.js, 150), rotulo + ': as três mudanças simultâneas chegaram à mesa 3D (Lyra, Borin e Goblin)');
  ok(await aguardar(`Nevoa.doTexto(Conexao.visao.cena.nevoa.exploradas, 12, 8).celulas[4 * 12 + 6] === 1 && ${PRONTO}`, aba.js, 150), rotulo + ': e a névoa revelada ao mesmo tempo (6..7, 4..5)');
}
ok(await aguardar(`(async()=>{ const e = await T.gravado(); const t = e.cenas.find(x => x.id === 'masmorra').tokens; const p = n => { const k = t.find(x => x.nome === n); return k.col + ',' + k.lin; }; return p('Lyra') === '4,2' && p('Borin') === '1,4' && p('Goblin') === '5,5'; })()`, js, 100), 'o servidor ficou com as três posições (ninguém sobrescreveu ninguém)');

/* ==== 11. A câmera ficou onde cada um deixou (a cena não mudou) ==== */
const camAna2 = await camera(ana.js), camBruno2 = await camera(bruno.js);
ok(mesma(camAna2, camAna), 'Ana: depois de figuras, névoa e Goblin mudarem, a câmera ficou onde ela deixou — ' + mostra(camAna2));
ok(mesma(camBruno2, camBruno), 'Bruno: idem — ' + mostra(camBruno2));

/* ==== 5 e 6. Áreas: o Mestre cria e edita; os jogadores marcam as deles ==== */
ok(!(await mestre(`Acoes.executar('marcarArea', { cenaId: 'masmorra', x: 3, y: 3, raio: 3, nome: 'Bola de Fogo' }).erro || ''`)), 'a Mestre traz a área dela para a luz: "Bola de Fogo" em (3, 3), 3 m');
await ana.js(`enviarMinhaArea(1, 1, 1.5)`);
await bruno.js(`enviarMinhaArea(5, 1, 3)`);
const esperadasAna = JSON.stringify([['Bola de Fogo · 3 m', 3, 3, false], ['Borin · 3 m', 5, 1, false], ['Lyra · 1,5 m', 1, 1, true]].sort());
const esperadasBruno = JSON.stringify([['Bola de Fogo · 3 m', 3, 3, false], ['Borin · 3 m', 5, 1, true], ['Lyra · 1,5 m', 1, 1, false]].sort());
for (const [rotulo, aba, esp] of [['Ana', ana, esperadasAna], ['Bruno', bruno, esperadasBruno]]) {
  ok(await aguardar(`__areas3d() === ${JSON.stringify(esp)}`, aba.js, 150), rotulo + ' 3D: as três áreas (a do Mestre e as duas da party), a "minha" certa — ' + await aba.js(`__areas3d()`));
  ok(await aba.js(`__areasVisao() === __areas3d() && document.querySelectorAll('.mapa-jogador svg .areas-planta > g').length === 3`), rotulo + ': 2D e 3D com as mesmas áreas');
  ok(await aba.js(`JSON.stringify(Conexao.visao.cena.areas).indexOf('"dono"') === -1`), rotulo + ': as áreas chegam sem o "dono"');
}
ok(await aguardar(`(Mesa3D.areasInfo || []).length === 3`, js, 100), 'Mestre 3D: as três áreas');
/* Editar: raio e nome. */
ok(!(await mestre(`Acoes.executar('marcarArea', { cenaId: 'masmorra', x: 3, y: 3, raio: 6, nome: 'Bola de Fogo Maior' }).erro || ''`)), 'a Mestre edita a área: 6 m, "Bola de Fogo Maior"');
for (const [rotulo, aba] of [['Ana', ana], ['Bruno', bruno]]) {
  ok(await aguardar(`__areas3d().includes('Bola de Fogo Maior · 6 m') && (Mesa3D.areasInfo || []).length === 3 && __areasVisao() === __areas3d()`, aba.js, 150), rotulo + ': a edição chega ao 3D e ao 2D, sem duplicar');
}
ok(await mestre(`Estado.cenas.find(c => c.id === 'masmorra').areas.filter(a => a.dono === 'mestre').length === 1`), 'continua UMA área do Mestre na cena');
/* De volta à névoa: some dos jogadores (com nome e tudo). */
ok(!(await mestre(`Acoes.executar('marcarArea', { cenaId: 'masmorra', x: 10, y: 2, raio: 3, nome: 'Emboscada Oculta' }).erro || ''`)), 'a Mestre leva a área para a névoa: "Emboscada Oculta" em (10, 2)');
for (const [rotulo, aba] of [['Ana', ana], ['Bruno', bruno]]) {
  ok(await aguardar(`(Mesa3D.areasInfo || []).length === 2 && !__areas3d().includes('Bola') && !__areas3d().includes('Emboscada') && JSON.stringify(Conexao.visao).indexOf('Emboscada') === -1 && document.querySelectorAll('.mapa-jogador svg .areas-planta > g').length === 2`, aba.js, 150), rotulo + ': a área some do 2D e do 3D; "Emboscada" não chega');
}
await js(`document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`!Mapa.em3D && document.querySelectorAll('svg .areas-planta > g').length === 3`), 'Mestre 2D: as três áreas (vê a da névoa)');
await js(`document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`Mapa.em3D && (Mesa3D.areasInfo || []).length === 3`, js, 100), 'Mestre 3D: as mesmas três');

/* ==== 7. Revelar e esconder durante a sessão ==== */
ok(!(await pintar('masmorra', 'revelar', 0, 6, 1, 7)), 'a Mestre revela o canto magenta (0..1, 6..7)');
for (const [rotulo, aba] of [['Ana', ana], ['Bruno', bruno]]) ok(await aguardar(`${PRONTO} && __analise().mag > 3000`, aba.js, 150), rotulo + ': o magenta aparece no canvas (controle do detector)');
ok(!(await pintar('masmorra', 'esconder', 0, 6, 1, 7)), '…e esconde de novo');
for (const [rotulo, aba] of [['Ana', ana], ['Bruno', bruno]]) {
  ok(await aguardar(`${PRONTO} && (() => { const n = __analise(); return n.mag === 0 && n.verm === 0 && n.claroLonge === 0; })()`, aba.js, 150), rotulo + ': o magenta sumiu do canvas; o escondido é preto — ' + curto(JSON.parse(await aba.js(`JSON.stringify(__analise())`))));
  ok(await aba.js(`Mesa3D.texturaMapa.image === Ladrilhos.atual.canvas`), rotulo + ': a textura 3D é esse mesmo canvas');
}
ok(!(await mestre(`Acoes.executar('moverToken', { cenaId: 'masmorra', id: 'gob', col: 7, lin: 1 }).erro || ''`)), 'a Mestre leva o Goblin para a névoa (7, 1)');
for (const [rotulo, aba] of [['Ana', ana], ['Bruno', bruno]]) ok(await aguardar(`Mesa3D.figuras.size === 2 && !__figuras().includes('Goblin') && JSON.stringify(Conexao.visao.cena.tokens).indexOf('Goblin') === -1`, aba.js, 150), rotulo + ': o Goblin some da mesa e da visão');

/* ==== 9 e 10. O Bruno cai; a Mestre esconde coisas; o Bruno volta ==== */
await bruno.js(`Conexao.socket.disconnect(); true`);
ok(await aguardar(`!Conexao.socket.connected`, bruno.js), 'Bruno cai (o socket desconecta)');
ok(!(await pintar('masmorra', 'esconder', 4, 0, 5, 5)), 'com o Bruno fora: a Mestre esconde (4..5, 0..5) — onde a Lyra está');
ok(!(await mestre(`Acoes.executar('moverToken', { cenaId: 'masmorra', id: 'dra', col: 0, lin: 0 }).erro || ''`)), '…e traz o Dragão para (0, 0), à vista');
await espera(500);
await bruno.js(`Conexao.socket.connect(); true`);
ok(await aguardar(`Conexao.socket.connected && Nevoa.doTexto(Conexao.visao.cena.nevoa.exploradas, 12, 8).celulas[4] !== 1 && Conexao.visao.cena.tokens.some(t => t.nome === 'Dragão')`, bruno.js, 150), 'Bruno volta: a visão nova chega (4..5 escondidas, o Dragão à vista)');
ok(await aguardar(`${PRONTO} && (() => { const n = __analise(); return n.claroLonge === 0 && n.verm === 0 && n.mag === 0; })()`, bruno.js, 150), 'Bruno: os ladrilhos refeitos — (4..5, 0..5) agora PRETO, nada do que foi escondido enquanto ele estava fora');
ok(await aguardar(`__figuras() === '[["Borin",1.5,4.5],["Dragão",0.5,0.5],["Lyra",4.5,2.5]]'`, bruno.js, 150), 'Bruno 3D: Borin, o Dragão (agora à vista) e a Lyra — herói da party aparece mesmo na névoa (visao.js: "a party sabe onde a party está") — ' + await bruno.js(`__figuras()`));
ok(await bruno.js(`Mesa3D.texturaMapa.image === Ladrilhos.atual.canvas && MesaJogador.em3D`), 'Bruno: continua no 3D, com a textura dos ladrilhos novos');
/* A Ana recarrega a página (F5). */
await ana.recarregar();
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]') && document.querySelector('.nav-jogador [data-aba="mesa"]').click(); true`); await espera(400);
await ana.js(AJUDA);
ok(await aguardar(`!!Conexao.visao && Conexao.visao.cena && Conexao.visao.cena.nome === 'Masmorra' && ${PRONTO}`, ana.js, 150), 'Ana recarrega a página: volta à Masmorra com os ladrilhos montados');
ok(await ana.js(`(() => { const n = __analise(); return n.claroLonge === 0 && n.verm === 0 && n.mag === 0; })()`), 'Ana: depois de recarregar, o escondido continua preto (nada antigo reaparece)');
ok(await ana.js(`JSON.stringify(Conexao.visao).indexOf('Emboscada') === -1 && (Conexao.visao.cena.areas || []).length === 2`), 'Ana: as áreas certas (as duas da party), a escondida não');
if (!(await ana.js(`MesaJogador.em3D`))) await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`MesaJogador.em3D && !Mesa3D.canvas.hidden && Mesa3D.texturaMapa && Mesa3D.texturaMapa.image === Ladrilhos.atual.canvas && (Mesa3D.areasInfo || []).length === 2`, ana.js, 150), 'Ana 3D de novo: textura dos ladrilhos e as duas áreas');
await assentar(ana.js);
ok(deCima(await camera(ana.js)), 'Ana: a mesa reaberta depois de recarregar começa de cima');

/* ==== 8. Trocar de cena com todos conectados ==== */
await ana.js(`window.__canvasVelho = Ladrilhos.atual.canvas; true`);
await bruno.js(`window.__canvasVelho = Ladrilhos.atual.canvas; true`);
ok(!(await pintar('floresta', 'revelar', 0, 0, 4, 5)), 'a Mestre revela metade da Floresta (0..4, 0..5)');
await mestre(`Mapa.trocarCena('floresta')`);
ok(await aguardar(`Estado.cenaAtual === 'floresta'`), 'a Mestre troca para a Floresta');
for (const [rotulo, aba] of [['Ana', ana], ['Bruno', bruno]]) {
  ok(await aguardar(`${PRONTO} && Ladrilhos.atual.cenaId === 'floresta' && Ladrilhos.atual.canvas.width === 400 && Mesa3D.colunas === 10 && Mesa3D.linhas === 6`, aba.js, 150), rotulo + ': a mesa troca para a Floresta (ladrilhos 400×240, mesa 10×6)');
  ok(await aba.js(`Ladrilhos.atual.canvas !== __canvasVelho && Mesa3D.texturaMapa.image === Ladrilhos.atual.canvas`), rotulo + ': canvas NOVO (nada reaproveitado da Masmorra), e é ele a textura');
  const n = JSON.parse(await aba.js(`JSON.stringify(__analise())`));
  ok(n.amar === 0 && n.verm === 0 && n.mag === 0 && n.claroLonge === 0 && n.verde > 1000, rotulo + ': na Floresta, nenhum amarelo (o segredo dela), nada da Masmorra; o escondido é preto — ' + curto(n));
  ok(await aba.js(`(Mesa3D.areasInfo || []).length === 0 && (Conexao.visao.cena.areas || []).length === 0 && JSON.stringify(Conexao.visao).indexOf('Emboscada') === -1 && JSON.stringify(Conexao.visao).indexOf('Dragão') === -1`), rotulo + ': nenhuma área nem figura da Masmorra na Floresta');
  await assentar(aba.js);
  ok(deCima(await camera(aba.js)), rotulo + ': cena nova começa de cima');
  const t = JSON.parse(await aba.js(`JSON.stringify(__tela3d())`));
  ok(t.verm === 0 && t.amar === 0 && t.mag === 0 && t.verde > 500, rotulo + ': a tela 3D inteira (de cima) sem amarelo, vermelho ou magenta — ' + curto(t));
}
await mestre(`Mapa.trocarCena('masmorra')`);
for (const [rotulo, aba] of [['Ana', ana], ['Bruno', bruno]]) {
  ok(await aguardar(`${PRONTO} && Ladrilhos.atual.cenaId === 'masmorra' && Mesa3D.colunas === 12 && (Mesa3D.areasInfo || []).length === 2`, aba.js, 150), rotulo + ': de volta à Masmorra, com as duas áreas da party');
  ok(await aba.js(`(() => { const n = __analise(); return n.verm === 0 && n.mag === 0 && n.amar === 0 && n.claroLonge === 0; })()`), rotulo + ': o canvas da Masmorra sem segredo (nem o amarelo da Floresta)');
}

/* ==== 13. O console ==== */
const errosMestre = await js(`JSON.stringify(window.__errosConsole || [])`);
ok(errosMestre === '[]', 'Mestre: nenhum erro no console — ' + errosMestre);
const doNavegador = erros.filter((e) => !/ResizeObserver loop/.test(e));
ok(doNavegador.length === 0, 'nenhum erro de JS nem console.error nas três páginas — ' + JSON.stringify(doNavegador.slice(0, 5)));
for (const escuta of [escutaAna, escutaBruno]) {
  const avisos = escuta.rede.console.filter((t) => /^warn/.test(t) && /resized|THREE/.test(t));
  ok(avisos.length === 0, escuta.rede.rotulo + ': nenhum aviso do Three.js no console — ' + JSON.stringify(avisos.slice(0, 3)));
}

/* ==== 14. A rede de cada jogador: nada vazou ==== */
await espera(500);
for (const escuta of [escutaAna, escutaBruno]) {
  const rede = escuta.rede, R = rede.rotulo;
  const corpos = await Promise.all(rede.corpos.splice(0));
  ok(rede.pedidos.filter((p) => /\/img\//.test(p.url)).length === 0, R + ': nenhum pedido ao /img (de ' + rede.pedidos.length + ' pedidos HTTP)');
  const originais = corpos.filter((c) => !c.semCorpo && MAPAS.includes(sha(c.base64Encoded ? Buffer.from(c.body, 'base64') : Buffer.from(c.body || '', 'utf8'))));
  const binarios = rede.quadros.filter((q) => q.dir === 'recebido' && q.opcode === 2);
  ok(originais.length === 0 && binarios.every((q) => !MAPAS.includes(sha(Buffer.from(q.dados, 'base64')))), R + ': nenhuma resposta (' + corpos.length + ' HTTP, ' + binarios.length + ' binários) é um mapa original');
  const textos = [].concat(rede.quadros.filter((q) => q.opcode === 1).map((q) => ['ws ' + q.dir, q.dados]), corpos.filter((c) => !c.base64Encoded && c.body).map((c) => ['http ' + c.url, c.body]), rede.pedidos.map((p) => ['pedido', p.url + ' ' + p.corpo]));
  /* Nos arquivos do site (regras.js, dados.js, ícones em SVG...) há
     "Armadilha simples", "img/" e "data:image" de verdade: os nomes das
     áreas são únicos, e endereço/data:image só se procuram no canal de
     DADOS (WebSocket e /api). O resumo dos mapas, em tudo. */
  const dados = textos.filter(([onde]) => /^ws|\/api\/|\/socket\.io\//.test(onde));
  const achados = [].concat(
    ['Armadilha Secreta', 'Emboscada Oculta'].concat(MAPAS.map((h) => h.slice(0, 16))).flatMap((p) => textos.filter(([, t]) => t.includes(p)).map(([onde]) => p + ' @ ' + onde.slice(0, 90))),
    ['img/', 'data:image', '.jpg'].flatMap((p) => dados.filter(([, t]) => t.includes(p)).map(([onde, t]) => p + ' @ ' + onde.slice(0, 90) + ' … ' + t.slice(Math.max(0, t.indexOf(p) - 40), t.indexOf(p) + 40))));
  ok(dados.length > 20, R + ': (' + dados.length + ' mensagens do canal de dados conferidas)');
  ok(achados.length === 0, R + ': nenhum texto da rede com nome de área escondida, endereço de imagem, data:image ou resumo do mapa — ' + JSON.stringify(achados));
  const l = ladrilhosDaRede(rede, 0, rede.quadros.length);
  ok(l.ladrilhos > 5 && l.verm === 0 && l.amar === 0, R + ': ' + l.ladrilhos + ' ladrilhos JPEG recebidos, decodificados: nenhum pixel vermelho (Masmorra) nem amarelo (Floresta) — ' + curto(l));
}

/* ==== Controle: com tudo revelado, os detectores ACHAM o vermelho ==== */
ok(!(await mestre(`Acoes.executar('revelarTudo', { cenaId: 'masmorra' }).erro || ''`)), 'controle: a Mestre revela a Masmorra inteira');
for (const [rotulo, aba] of [['Ana', ana], ['Bruno', bruno]]) {
  ok(await aguardar(`${PRONTO} && __analise().verm > 3000`, aba.js, 150), rotulo + ': agora o vermelho aparece no canvas (o detector não estava cego)');
  ok(await aguardar(`__areas3d().includes('Emboscada')`, aba.js, 150), rotulo + ': e a área "Emboscada", revelada, chega');
}
await ana.foto('52-ana-3d'); await bruno.foto('52-bruno-3d');
await ana.fechar(); await bruno.fechar();
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
