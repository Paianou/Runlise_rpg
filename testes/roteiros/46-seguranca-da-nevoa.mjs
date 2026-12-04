/* SEGURANÇA DA NÉVOA E DO MAPA EM LADRILHOS (MESA3D.md, etapa 6.5).
   Um ataque de verdade, no navegador de verdade: a jogadora tenta
   recuperar o mapa original ou o que a party não explorou.

   A JOGADORA EM OUTRO "COMPUTADOR"
   A aba dela nasce num contexto isolado do navegador
   (Target.createBrowserContext): cookies, cache e armazenamento só
   dela — como outra pessoa, em outra máquina. (Numa aba comum ela
   levaria junto o cookie de Mestre da Helena, e um ataque ao /img não
   provaria nada.) Uma escuta no protocolo (Network.*) grava tudo o que
   passa pela rede dela: pedidos HTTP com as respostas, cada quadro do
   WebSocket (texto e binário) e o console.

   A IMAGEM DE TESTE TEM CORES-SEGREDO
     margem fora da grade      AMARELO  (só sai com a cena toda explorada)
     o "tesouro" (8..11, 0..3) e as vizinhas (6,3) e (1,2) da sala
                               VERMELHO (nunca revelado, até o controle final)
     (0..1, 6..7)              MAGENTA  (revelado e escondido de novo)
     o resto                   verde / azul (nada de vermelho)
   Achar vermelho, amarelo ou magenta fora de hora — no canvas, na
   textura 3D ou nos JPEGs que passaram pela rede — é vazamento. Um
   controle no fim revela tudo e confere que os detectores ACHAM essas
   cores quando elas podem sair (o teste não passa por estar cego).

   O que se confere:
     1. rede: nenhum pedido ao /img; nenhuma resposta com o mapa original
        (sha256 = nome do arquivo); nenhum resumo de imagem, endereço ou
        data:image nos pedidos, respostas, quadros, console, armazenamento
        e cookies; cada JPEG recebido decodificado e sem cor-segredo;
     2. ataques pelo socket da jogadora (cena de outra mesa, outra cena,
        blocos e versões forjados, tipos errados) e de um script fora do
        navegador (sem entrar, chave errada, papel de Mestre, outra
        mesa); pedidos antigos repetidos depois de mudar a exploração, a
        cena e a calibração; reconexão; acesso revogado;
     3. ataques HTTP do navegador dela ao /img (variações de endereço,
        cookie forjado) e às rotas da entrada;
     4. pixels: canvas 2D e tela 3D inteiros; escondido preto; margem;
        esconder de novo não deixa pixel antigo (nem com a jogadora
        desconectada na hora);
     5. mensagens de erro sem nada da imagem nem de outra mesa; o
        servidor não quebra; nenhum erro de JS.
   Toda espera tem prazo. */

const { createRequire } = await import('node:module');
const { createHash } = await import('node:crypto');
const doProjeto = createRequire(path.join(process.env.PLAINUS_RAIZ, 'package.json'));
const jpeg = doProjeto('jpeg-js');
const { io: ioCliente } = doProjeto('socket.io-client');
const sha = (b) => createHash('sha256').update(b).digest('hex');

/* ---- a escuta da rede da jogadora ---- */
const rede = { pedidos: [], corpos: [], quadros: [], console: [], respostas: new Map() };
function escutar(d, c) {
  const p = d.params || {};
  if (d.method === 'Network.requestWillBeSent') rede.pedidos.push({ url: p.request.url, metodo: p.request.method, corpo: p.request.postData || '' });
  else if (d.method === 'Network.responseReceived') rede.respostas.set(p.requestId, { url: p.response.url, status: p.response.status, tipo: p.response.mimeType, doCache: !!p.response.fromDiskCache });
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
    if (p.type === 'error') erros.push('jogadora, console: ' + texto);
  }
  else if (d.method === 'Log.entryAdded') rede.console.push('log ' + p.entry.level + ': ' + p.entry.text + ' ' + (p.entry.url || ''));
}

/* ---- uma aba num contexto isolado (a jogadora em outro computador) ---- */
async function abaIsolada(ouvir) {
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
    if (d.method === 'Runtime.exceptionThrown') erros.push('jogadora: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === 'Page.loadEventFired' && carregada) { carregada(); carregada = null; }
    if (d.method) ouvir(d, c);
  });
  await c('Page.enable'); await c('Runtime.enable'); await c('Log.enable');
  await c('Network.enable', { maxTotalBufferSize: 200000000, maxResourceBufferSize: 50000000 });
  await c('Page.addScriptToEvaluateOnNewDocument', { source: AJUDANTE });
  await c('Emulation.setFocusEmulationEnabled', { enabled: true });
  const aba = {
    js: async (e) => { const r = await c('Runtime.evaluate', { expression: comAwait(e), returnByValue: true, awaitPromise: true }); if (!r.result) throw new Error(e + ' => o navegador respondeu com erro: ' + JSON.stringify(r.error)); if (r.result.exceptionDetails) throw new Error(e + ' => ' + r.result.exceptionDetails.exception?.description); return r.result.result.value; },
    ir: async (f) => { const w = new Promise((r) => { carregada = r; }); await c('Page.navigate', { url: url(f) }); await comPrazo(w, f); await esperarPronta(aba.js); await espera(300); },
    navegarPor: async (e) => { const w = new Promise((r) => { carregada = r; }); await aba.js(e); await comPrazo(w, e.slice(0, 120)); await esperarPronta(aba.js); await espera(300); },
    foto: async (nome) => { const r = await comLimite(c('Page.captureScreenshot', { format: 'png' })); if (r && r.result) writeFileSync(path.join(AQUI, 'fotos', nome + '.png'), Buffer.from(r.result.data, 'base64')); },
    frente: async () => { await c('Page.bringToFront'); },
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
/* Os ladrilhos que passaram pela rede da jogadora entre dois marcos: a
   resposta (texto, com "_placeholder") e, logo depois, o Buffer (binário)
   com os JPEGs juntos — cada um decodificado e contado. */
function ladrilhosDaRede(de, ate) {
  const soma = { respostas: 0, ladrilhos: 0, binarios: 0, semPar: 0, verm: 0, amar: 0, mag: 0, verde: 0, azul: 0 };
  let resposta = null;
  for (const q of rede.quadros.slice(de, ate)) {
    if (q.dir !== 'recebido') continue;
    if (q.opcode === 2) {
      soma.binarios++;
      if (!resposta) { soma.semPar++; continue; }
      const buf = Buffer.from(q.dados, 'base64');
      soma.respostas++;
      for (const l of resposta.ladrilhos) {
        if (l.length !== 4) continue;
        soma.ladrilhos++;
        const c = coresDoJpeg(buf.subarray(l[2], l[2] + l[3]));
        for (const x of ['verm', 'amar', 'mag', 'verde', 'azul']) soma[x] += c[x];
      }
      resposta = null;
      continue;
    }
    resposta = null;
    if (q.dados.includes('"_placeholder"') && q.dados.includes('"ladrilhos"')) resposta = JSON.parse(q.dados.slice(q.dados.indexOf('[')))[0];
  }
  return soma;
}

/* ---- o desenho dos mapas (na página do Mestre) ---- */
const DESENHOS = `window.__cofre = () => { const W = 520, H = 360, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  g.fillStyle = 'rgb(230,230,0)'; g.fillRect(0, 0, W, H);
  for (let l = 0; l < 8; l++) for (let c = 0; c < 12; c++) {
    const segredo = (c >= 8 && l <= 3) || (c === 6 && l === 3) || (c === 1 && l === 2);
    g.fillStyle = segredo ? 'rgb(230,0,0)' : (c <= 1 && l >= 6) ? 'rgb(210,0,210)' : ((c + l) % 2 === 0 ? 'rgb(0,170,0)' : 'rgb(0,0,190)');
    g.fillRect(20 + c * 40, 20 + l * 40, 40, 40); }
  return cv.toDataURL('image/jpeg', 0.92); };
  window.__liso = (w, h, cor) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.fillStyle = cor; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(10, 10, 30, 30); return cv.toDataURL('image/jpeg', 0.9); };`;
const G0 = { x0: 20 / 520, y0: 20 / 360, lado: 40 / 520, proporcao: 360 / 520 };
const G1 = { x0: 10 / 520, y0: 10 / 360, lado: 40 / 520, proporcao: 360 / 520 };
const forma = (c0, l0, c1, l1) => `Nevoa.paraTexto(Nevoa.forma(12, 8, { forma: 'retangulo', de: { col: ${c0}, lin: ${l0} }, ate: { col: ${c1}, lin: ${l1} } }))`;
const mestre = async (expr) => { await cmd('Page.bringToFront'); return js(expr); };
const pintar = (modo, c0, l0, c1, l1) => mestre(`Acoes.executar('pintarNevoa', { cenaId: 'cofre', modo: '${modo}', celulas: ${forma(c0, l0, c1, l1)} })`);
const criarCampanha = async (nomeCampanha) => {
  await ir('index.html');
  await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value=${JSON.stringify(nomeCampanha)}`);
  await clicarENavegar(`document.getElementById('btnCriar').click()`);
  await js(`const b=()=>document.getElementById('btnAvancar').click(); b(); document.getElementById('premissa').value='p'; document.getElementById('cenario').value='c'; b(); b(); b(); b();`);
  await clicarENavegar(`document.getElementById('btnAvancar').click()`);
};

/* ==== 0. A MESA VIZINHA (outra campanha da Helena, com mapa) ==== */
await criarCampanha('Mesa vizinha');
const idB = await js(`Sessao.ler().campanhaId`);
await ir('mapas.html');
await js(`(async()=>{ ${DESENHOS} const e = await T.gravado();
  e.cenas = (e.cenas || []).concat([{ id: 'vizinha', nome: 'Sala vizinha', colunas: 12, linhas: 8, imagem: __liso(480, 320, 'rgb(0,200,200)'), nevoa: Nevoa.nova(12, 8), paredes: [], tokens: [], marcadores: [], areas: [] }]);
  e.cenaAtual = 'vizinha'; await T.trocar(e); return true; })()`);
ok(await aguardar(`Estado.cenas.some(c => c.id === 'vizinha' && /^img\\/[0-9a-f]{64}\\.jpg$/.test(c.imagem))`), 'a mesa vizinha (outra campanha) tem um mapa no servidor');
const hB = (await js(`Estado.cenas.find(c => c.id === 'vizinha').imagem`)).slice(4, 68);

/* ==== A MESA DO TESTE: o Cofre (calibrado, com margem) e outra sala ==== */
await criarCampanha('Cofre da névoa');
const idA = await js(`Sessao.ler().campanhaId`);
const codigo = await js(`Estado.campanha.codigo`);
ok(idA !== idB, 'duas campanhas da mesma Mestre');
await ir('mapas.html');
await js(`(async()=>{ ${DESENHOS} const e = await T.gravado();
  e.cenas = (e.cenas || []).concat([
    { id: 'cofre', nome: 'Cofre', colunas: 12, linhas: 8, imagem: __cofre(), grade: ${JSON.stringify(G0)}, nevoa: Nevoa.nova(12, 8), paredes: [], tokens: [], marcadores: [], areas: [] },
    { id: 'sala2', nome: 'Outra sala', colunas: 12, linhas: 8, imagem: __liso(480, 320, 'rgb(240,120,0)'), nevoa: Nevoa.nova(12, 8), paredes: [], tokens: [], marcadores: [], areas: [] }]);
  e.cenaAtual = 'cofre'; await T.trocar(e); return true; })()`);
ok(await aguardar(`Estado.cenas.some(c => c.id === 'cofre' && /^img\\//.test(c.imagem) && !!c.grade && !!c.nevoa) && Estado.cenas.some(c => c.id === 'sala2' && /^img\\//.test(c.imagem))`), 'o Cofre: mapa 520×360 calibrado (margem de 20 px), névoa toda escondida; e uma segunda cena');
await js(`Acoes.executar('escolherCena', { id: 'cofre' })`);
await pintar('revelar', 2, 2, 5, 5);
await pintar('revelar', 0, 0, 1, 1);
const hA = (await js(`Estado.cenas.find(c => c.id === 'cofre').imagem`)).slice(4, 68);
const hA2 = (await js(`Estado.cenas.find(c => c.id === 'sala2').imagem`)).slice(4, 68);
const MAPAS = [hA, hA2, hB];
ok(new Set(MAPAS).size === 3 && MAPAS.every((h) => /^[0-9a-f]{64}$/.test(h)), 'três mapas, três resumos');

/* ==== A JOGADORA, num contexto isolado, com a rede escutada ==== */
const ana = await abaIsolada(escutar);
await ana.ir('index.html');
ok(await ana.js(`document.cookie === '' && localStorage.length === 0`), 'jogadora: navegador limpo (sem cookie nem armazenamento da Mestre)');
await ana.js(`document.getElementById('nome').value='Ana'; document.getElementById('codigo').value=${JSON.stringify(codigo)};`);
await ana.navegarPor(`document.getElementById('btnEntrar').click()`);
await ana.js(`try { localStorage.setItem('plainus:mapa-3d', '0'); } catch (e) {} if (window.MesaJogador) MesaJogador.em3D = false;`);
await ana.js(digita('#f-nome', 'Lyra') + digita('#f-raca', 'Elfa') + digita('#f-classe', 'Maga'));
await ana.js(`document.querySelector('[data-acao="salvar-ficha"]').click()`); await espera(500);
await ana.js(`(async()=>{for(let i=0;i<20&&!document.querySelector('.tour-pular');i++)await new Promise(r=>setTimeout(r,100));const b=document.querySelector('.tour-pular');if(b)b.click();})()`); await espera(300);
await ana.js(`(Conexao.socket.on('disconnect', (r, d) => { if (r !== 'io client disconnect') window.__quedas = (window.__quedas || []).concat(r + (d && d.message ? ' (' + d.message + ')' : '')); }), true)`);
const ANA = JSON.parse(await ana.js(`JSON.stringify(Conexao.sessao)`));
ok(ANA.campanhaId === idA && ANA.papel === 'jogador' && typeof ANA.chave === 'string' && !!ANA.jogadorId, 'a jogadora entrou no Cofre da névoa, com a chave dela');

const AJUDA_ANA = `
window.__classe = ${classe.toString()};
window.__analise = (cv, plano) => {
  const a = Ladrilhos.atual; cv = cv || a.canvas; plano = plano || a.plano;
  const cena = Conexao.visao.cena, C = cena.colunas, L = cena.linhas;
  const exp = cena.nevoa ? Nevoa.doTexto(cena.nevoa.exploradas, C, L).celulas : null;
  const tudo = !exp || exp.every(v => v === 1);
  const W = cv.width, H = cv.height, d = cv.getContext('2d').getImageData(0, 0, W, H).data;
  const vis = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { const l = Math.floor(plano.qy + (y + 0.5) / plano.sy);
    for (let x = 0; x < W; x++) { const c = Math.floor(plano.qx + (x + 0.5) / plano.sx);
      vis[y * W + x] = (c >= 0 && c < C && l >= 0 && l < L) ? (!exp || exp[l * C + c] === 1 ? 1 : 0) : (tudo ? 1 : 0); } }
  const n = { W, H, verm: 0, amar: 0, mag: 0, verde: 0, azul: 0, escondidos: 0, claroLonge: 0, corEscondida: 0, maxEscondido: 0 };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], k = __classe(r, g, b);
    if (k) n[k]++;
    if (vis[i]) continue;
    n.escondidos++; const m = Math.max(r, g, b); if (m > n.maxEscondido) n.maxEscondido = m;
    if (r > 40) n.corEscondida++;
    if (m > 40) { let perto = false;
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
window.__pedir = (ev, d) => new Promise(r => Conexao.socket.timeout(8000).emit(ev, d, (e, x) => r(e ? { timeout: true } : x)));
window.__resumo = x => x ? { erro: x.erro || null, mudou: !!x.mudou, dados: !!x.dados, ladrilhos: Array.isArray(x.ladrilhos) ? x.ladrilhos.length : null, plano: Array.isArray(x.blocos), timeout: !!x.timeout } : { nada: true };
window.__montar = async (plano, resp) => { const cv = document.createElement('canvas'); cv.width = plano.largura; cv.height = plano.altura; const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
  const bytes = new Uint8Array(resp.dados), lugar = new Map(plano.blocos.map(b => [b[0], b]));
  for (const l of resp.ladrilhos) { if (l.length < 4) continue; const b = lugar.get(l[0]); const bmp = await createImageBitmap(new Blob([bytes.slice(l[2], l[2] + l[3])], { type: 'image/jpeg' })); g.drawImage(bmp, b[1], b[2], b[3], b[4]); bmp.close(); }
  return cv; };`;
const PRONTO = `!!window.Ladrilhos && !!Ladrilhos.atual && Ladrilhos.atual.estado === 'pronto' && !Ladrilhos.atual.ocupado && !!Ladrilhos.atual.plano`;
const analise = async () => JSON.parse(await ana.js(`JSON.stringify(__analise())`));
const tela3d = async () => JSON.parse(await ana.js(`JSON.stringify(__tela3d())`));
const curto = (n) => JSON.stringify(n).replace(/"/g, '');

/* ==== 1. O CANVAS 2D, pixel a pixel ==== */
await ana.frente();
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(500);
await ana.js(AJUDA_ANA);
ok(await aguardar(`${PRONTO} && Ladrilhos.atual.cenaId === 'cofre' && Ladrilhos.atual.canvas.width === 520 && Ladrilhos.atual.canvas.height === 360`, ana.js, 150), 'jogadora 2D: o canvas dos ladrilhos do Cofre (520×360) está montado');
let n2 = await analise();
ok(n2.verm === 0 && n2.amar === 0 && n2.mag === 0, 'canvas inteiro (187.200 px): nenhum pixel vermelho (tesouro), amarelo (margem) ou magenta — ' + curto(n2));
ok(n2.verde > 5000 && n2.azul > 5000, '…e o que foi explorado está lá (controle: verde e azul presentes)');
ok(n2.claroLonge === 0 && n2.corEscondida === 0, 'todo pixel escondido é preto: nenhum claro a mais de 8 px de uma célula explorada, nenhum com vermelho (máximo num escondido: ' + n2.maxEscondido + ')');
ok(n2.escondidos > 150000, 'células escondidas + margem: ' + n2.escondidos + ' px conferidos');
await ana.foto('46-jogadora-2d');

/* ==== 2. A TEXTURA 3D ==== */
const tem3D = await aguardar(`!!window.Mesa3D && Mesa3D.disponivel() && !!document.querySelector('[data-acao="ver-3d-jogador"]')`, ana.js);
if (tem3D) {
  await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
  ok(await aguardar(`!!document.querySelector('canvas.mesa-3d') && !!Mesa3D.texturaMapa && Mesa3D.texturaMapa.image === Ladrilhos.atual.canvas && Mesa3D.texturas.size === 0 && Mesa3D.imagemAtual === null`, ana.js, 150), 'jogadora 3D: a textura da folha é o canvas dos ladrilhos; nenhuma textura por endereço');
  await aguardar(`document.querySelector('canvas.mesa-3d').getBoundingClientRect().width > 100 && Mesa3D.camera.aspect > 1`, ana.js);
  const n3 = await tela3d();
  ok(n3.verm === 0 && n3.amar === 0 && n3.mag === 0 && n3.verde > 500, 'tela 3D inteira (de cima): nenhum vermelho, amarelo ou magenta; o explorado aparece (verde) — ' + curto(n3));
} else {
  ok(false, 'o 3D não está disponível nesta máquina: a textura não foi conferida');
}

/* ==== 3. REVELAR E ESCONDER: nenhum pixel antigo fica ==== */
await espera(300);
const m0 = rede.quadros.length;
await pintar('revelar', 0, 6, 1, 7);
await ana.frente();
ok(await aguardar(`${PRONTO} && __analise().mag > 4000`, ana.js, 150), 'a Mestre revela (0..1, 6..7): o magenta chega (controle do detector)');
if (tem3D) ok((await tela3d()).mag > 100, '…e aparece na tela 3D');
await espera(300);
const m1 = rede.quadros.length;
await pintar('esconder', 0, 6, 1, 7);
await ana.frente();
const instante = await ana.js(`(async()=>{ for (let i = 0; i < 150; i++) { const m = Nevoa.doTexto(Conexao.visao.cena.nevoa.exploradas, 12, 8).celulas; if (m[6 * 12] !== 1) { const n = __analise(); return n.mag === 0 && n.claroLonge === 0 ? 'limpo' : 'SOBROU: ' + JSON.stringify(n); } await new Promise(r => setTimeout(r, 20)); } return 'a visão não mudou'; })()`);
ok(instante === 'limpo', 'a Mestre esconde de novo: no instante em que a visão chega, nenhum pixel magenta no canvas — ' + instante);
ok(await aguardar(`${PRONTO} && (() => { const n = __analise(); return n.mag === 0 && n.claroLonge === 0 && n.corEscondida === 0; })()`, ana.js, 150), '…e depois dos ladrilhos novos, continua sem magenta e com tudo escondido preto');
if (tem3D) { const n3 = await tela3d(); ok(n3.mag === 0 && n3.verm === 0, 'tela 3D: o magenta sumiu também — ' + curto(n3)); }
await espera(300);
const m2 = rede.quadros.length;

/* ==== 4. A REDE DA JOGADORA, do começo até aqui (antes dos ataques) ==== */
const corpos = await Promise.all(rede.corpos.splice(0));
const pedidosPassivos = rede.pedidos.slice();
const consolePassivo = rede.console.slice();
const imgPedidos = pedidosPassivos.filter((p) => /\/img\//.test(p.url));
ok(imgPedidos.length === 0, 'Network: nenhum pedido ao /img (de ' + pedidosPassivos.length + ' pedidos HTTP)');
const originais = corpos.filter((c) => !c.semCorpo && MAPAS.includes(sha(c.base64Encoded ? Buffer.from(c.body, 'base64') : Buffer.from(c.body || '', 'utf8'))));
const binarios = rede.quadros.slice(0, m2).filter((q) => q.dir === 'recebido' && q.opcode === 2);
const originaisWs = binarios.filter((q) => MAPAS.includes(sha(Buffer.from(q.dados, 'base64'))));
ok(originais.length === 0 && originaisWs.length === 0, 'nenhuma resposta (' + corpos.length + ' HTTP, ' + binarios.length + ' binários do WebSocket) é um mapa original (sha256 = nome do arquivo)');
const textos = [].concat(
  pedidosPassivos.map((p) => p.url + ' ' + p.corpo),
  corpos.filter((c) => !c.semCorpo && !c.base64Encoded).map((c) => c.body),
  rede.quadros.slice(0, m2).filter((q) => q.opcode === 1).map((q) => q.dados),
  consolePassivo);
const achados = MAPAS.flatMap((h) => textos.filter((t) => t.includes(h) || t.includes(h.slice(0, 16))).map((t) => h.slice(0, 8) + ' em ' + t.slice(0, 80)));
ok(achados.length === 0, 'nenhum resumo de mapa (inteiro ou os 16 primeiros) em pedidos, respostas, quadros do WebSocket ou console (' + textos.length + ' textos) — ' + JSON.stringify(achados.slice(0, 3)));
const dadosJson = [].concat(rede.quadros.slice(0, m2).filter((q) => q.opcode === 1).map((q) => q.dados), corpos.filter((c) => /json/.test(c.tipo || '')).map((c) => c.body || ''));
ok(!dadosJson.some((t) => /data:image\/|img\/[0-9a-f]{64}/.test(t)), 'nenhuma imagem embutida (data:image) nem endereço do /img nos dados que a jogadora recebe');
ok(corpos.filter((c) => !c.semCorpo).length >= corpos.length - 2, 'Network: as respostas foram lidas (' + corpos.filter((c) => !c.semCorpo).length + ' de ' + corpos.length + ')');
const t1 = ladrilhosDaRede(0, m0);
ok(t1.semPar === 0 && t1.respostas >= 1 && t1.ladrilhos >= 2 && t1.verm === 0 && t1.amar === 0 && t1.mag === 0 && t1.verde > 1000, 'os JPEGs que passaram pela rede, decodificados: nenhum pixel do tesouro, da margem ou do magenta — ' + curto(t1));
const t2 = ladrilhosDaRede(m0, m1);
ok(t2.mag > 1000 && t2.verm === 0 && t2.amar === 0, '…com o magenta revelado, ele vem na rede (controle) e nada mais — ' + curto(t2));
const t3 = ladrilhosDaRede(m1, m2);
ok(t3.ladrilhos >= 1 && t3.mag === 0 && t3.verm === 0 && t3.amar === 0, '…e escondido de novo, os ladrilhos novos não trazem magenta — ' + curto(t3));
const biscoitos = (await ana.cmd('Network.getCookies')).result.cookies;
ok(!biscoitos.some((c) => /^rl_img_/.test(c.name)), 'nenhum cookie dos mapas no navegador da jogadora (' + biscoitos.length + ' cookies)');
const guardado = await ana.js(`JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(Object.assign({}, sessionStorage)) + document.cookie + document.documentElement.outerHTML + JSON.stringify(Conexao.visao) + performance.getEntriesByType('resource').map(e => e.name).join(' ')`);
ok(MAPAS.every((h) => !guardado.includes(h) && !guardado.includes(h.slice(0, 16))) && !/data:image\/jpeg/.test(guardado), 'nada dos mapas no armazenamento, nos cookies, na página, na visão nem nos recursos da jogadora');
ok(await ana.js(`Conexao.visao.cena.imagem === null && /^[0-9a-f]{16}$/.test(Conexao.visao.cena.mapa) && !document.querySelector('.mapa-jogador svg image')`), 'a visão traz a imagem nula e só a marca opaca do mapa');

/* ==== 5. ATAQUES PELO SOCKET DA JOGADORA ==== */
await aguardar(PRONTO, ana.js, 150);
const P = JSON.parse(await ana.js(`(async()=>{ window.__P = await __pedir('mapa:plano', { cenaId: 'cofre' }); return JSON.stringify(__resumo(__P)); })()`));
ok(P.plano && !P.erro, 'controle: o pedido certo do plano funciona');
const V = await ana.js(`__P.versao`);
const todosOsBlocos = await ana.js(`JSON.stringify(__P.blocos.map(b => b[0]))`);
const errosVistos = [];
const atacar = async (nome, evento, dados) => {
  const r = JSON.parse(await ana.js(`(async()=>JSON.stringify(__resumo(await __pedir(${JSON.stringify(evento)}, ${dados}))))()`));
  if (r.erro) errosVistos.push(r.erro);
  return Object.assign({ nome }, r);
};
const ataques = [
  ['outra cena desta mesa', 'mapa:plano', `{ cenaId: 'sala2' }`],
  ['cena de outra mesa', 'mapa:plano', `{ cenaId: 'vizinha' }`],
  ['outra mesa pelo campanhaId', 'mapa:plano', `{ cenaId: 'vizinha', campanhaId: ${JSON.stringify(idB)} }`],
  ['papel de Mestre no pedido', 'mapa:plano', `{ cenaId: 'sala2', papel: 'mestre', jogadorId: null }`],
  ['cenaId objeto', 'mapa:plano', `{ cenaId: { id: 'cofre' } }`],
  ['cenaId lista', 'mapa:plano', `{ cenaId: ['cofre'] }`],
  ['cenaId com espaço', 'mapa:plano', `{ cenaId: 'cofre ' }`],
  ['sem cenaId', 'mapa:plano', `{}`],
  ['dados nulos', 'mapa:plano', `null`],
  ['dados texto', 'mapa:plano', `'cofre'`],
  ['bloco fora do plano', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: ['99,99'] }`],
  ['bloco negativo fora do plano', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: ['-9,-9'] }`],
  ['bloco com espaço', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: ['0,0 '] }`],
  ['bloco texto', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: ['abc'] }`],
  ['bloco número', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: [0] }`],
  ['bloco nulo', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: [null] }`],
  ['bloco objeto', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: [{}] }`],
  ['__proto__', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: ['__proto__'] }`],
  ['constructor', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: ['constructor'] }`],
  ['lista vazia', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: [] }`],
  ['blocos não lista', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: '0,0' }`],
  ['blocos repetidos', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: ['0,0', '0,0'] }`],
  ['257 blocos', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: Array.from({ length: 257 }, (_, i) => i + ',0') }`],
  ['nome enorme', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: ['1'.repeat(5000) + ',0'] }`],
  ['um certo e um forjado', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: __P.versao, blocos: [__P.blocos[0][0], '99,99'] }`],
  ['versão forjada', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: 'ab'.repeat(12), blocos: [__P.blocos[0][0]] }`],
  ['versão objeto', 'mapa:ladrilhos', `{ cenaId: 'cofre', versao: { toString: null }, blocos: [__P.blocos[0][0]] }`],
  ['sem versão', 'mapa:ladrilhos', `{ cenaId: 'cofre', blocos: [__P.blocos[0][0]] }`],
  ['versão certa, outra cena', 'mapa:ladrilhos', `{ cenaId: 'sala2', versao: __P.versao, blocos: [__P.blocos[0][0]] }`],
  ['versão certa, outra mesa', 'mapa:ladrilhos', `{ cenaId: 'vizinha', campanhaId: ${JSON.stringify(idB)}, versao: __P.versao, blocos: [__P.blocos[0][0]] }`],
  ['dados nulos (ladrilhos)', 'mapa:ladrilhos', `null`]
];
const resultados = [];
for (const [nome, evento, dados] of ataques) resultados.push(await atacar(nome, evento, dados));
const passaram = resultados.filter((r) => !r.erro || r.dados || r.plano || r.ladrilhos !== null || r.timeout);
ok(passaram.length === 0, ataques.length + ' pedidos adulterados pelo socket da jogadora: todos recusados, nenhum com dados — ' + (passaram.length ? JSON.stringify(passaram) : 'ok'));
ok(resultados.filter((r) => /^versão/.test(r.nome) || r.nome === 'sem versão').every((r) => r.mudou || r.erro), 'versão forjada, de outro tipo ou ausente: "o mapa mudou" (o navegador pede o plano de novo), sem ladrilho');
ok(await ana.js(`Conexao.socket.connected && !window.__quedas`), 'a conexão da jogadora aguentou os pedidos ruins (nenhuma queda)');
const certo = JSON.parse(await ana.js(`(async()=>{ const x = await __pedir('mapa:ladrilhos', { cenaId: 'cofre', versao: __P.versao, blocos: __P.blocos.map(b => b[0]) }); if (!x || x.erro) return JSON.stringify({ erro: x && x.erro }); const cv = await __montar(__P, x); return JSON.stringify(__analise(cv, __P)); })()`));
ok(!certo.erro && certo.verm === 0 && certo.amar === 0 && certo.mag === 0 && certo.verde > 5000 && certo.claroLonge === 0, 'controle: o pedido certo, com TODOS os blocos, monta o mesmo mapa — sem tesouro, margem ou magenta — ' + curto(certo));

/* Os blocos de índice negativo EXISTEM no plano: com a calibração, a
   imagem começa antes da célula (0,0), e a margem fica neles
   (servidor/ladrilhos.js, planoDe). Pedidos sozinhos, com a cena não
   toda explorada, vêm vazios: nada da margem. */
const margem = JSON.parse(await ana.js(`(async()=>{ const nomes = __P.blocos.filter(b => /-/.test(b[0])).map(b => b[0]); const x = await __pedir('mapa:ladrilhos', { cenaId: 'cofre', versao: __P.versao, blocos: nomes }); return JSON.stringify({ nomes: nomes.length, erro: x.erro || null, vazios: (x.ladrilhos || []).filter(l => l.length === 2 && l[1] === 0).length, bytes: x.dados ? x.dados.byteLength : -1 }); })()`));
ok(margem.nomes >= 3 && !margem.erro && margem.vazios === margem.nomes && margem.bytes === 0, 'os ' + margem.nomes + ' blocos de margem (índice negativo, legítimos no plano), pedidos de propósito: todos vazios, 0 bytes de imagem — ' + curto(margem));

/* ==== 6. PEDIDOS ANTIGOS REPETIDOS ==== */
await ana.js(`window.__R = { cenaId: 'cofre', versao: __P.versao, blocos: __P.blocos.map(b => b[0]) }; window.__repetir = async () => { const x = await __pedir('mapa:ladrilhos', __R); if (!x || x.erro || !x.dados) return JSON.stringify({ resumo: __resumo(x) }); const cv = await __montar(__P, x); return JSON.stringify({ resumo: __resumo(x), analise: __analise(cv, __P), c22: Array.from(cv.getContext('2d').getImageData(Math.floor((2 - __P.qx + 0.5) * __P.sx), Math.floor((2 - __P.qy + 0.5) * __P.sy), 1, 1).data.slice(0, 3)) }); };`);
/* a) a exploração muda: o mesmo pedido traz a exploração de AGORA */
await pintar('esconder', 2, 2, 3, 3);
await ana.frente();
await aguardar(`Nevoa.doTexto(Conexao.visao.cena.nevoa.exploradas, 12, 8).celulas[2 * 12 + 2] !== 1 && ${PRONTO}`, ana.js, 150);
const rep1 = JSON.parse(await ana.js(`__repetir()`));
ok(!rep1.resumo.erro && rep1.analise.claroLonge === 0 && rep1.analise.verm === 0 && Math.max.apply(null, rep1.c22) < 30, 'repetir o pedido antigo depois de a Mestre esconder (2..3, 2..3): o servidor manda a exploração de AGORA — (2,2) preta ' + JSON.stringify(rep1.c22) + ', nada claro onde está escondido');
await pintar('revelar', 2, 2, 3, 3);
await ana.frente();
await aguardar(`Nevoa.doTexto(Conexao.visao.cena.nevoa.exploradas, 12, 8).celulas[2 * 12 + 2] === 1 && ${PRONTO}`, ana.js, 150);
/* b) a cena muda: o pedido antigo é recusado */
await mestre(`Acoes.executar('escolherCena', { id: 'sala2' })`);
await ana.frente();
ok(await aguardar(`Conexao.visao.cena.id === 'sala2'`, ana.js, 150), 'a Mestre troca para a outra sala');
const rep2 = JSON.parse(await ana.js(`__repetir()`));
ok(!!rep2.resumo.erro && !rep2.resumo.dados, 'repetir o pedido do Cofre com a outra sala em jogo: recusado ("' + rep2.resumo.erro + '")');
const rep2b = JSON.parse(await ana.js(`(async()=>JSON.stringify(__resumo(await __pedir('mapa:plano', { cenaId: 'cofre' }))))()`));
ok(!!rep2b.erro && !rep2b.plano, '…e o plano do Cofre também ("' + rep2b.erro + '")');
await mestre(`Acoes.executar('escolherCena', { id: 'cofre' })`);
await ana.frente();
ok(await aguardar(`Conexao.visao.cena.id === 'cofre' && ${PRONTO} && Ladrilhos.atual.cenaId === 'cofre' && __analise().verde > 5000`, ana.js, 150), 'de volta ao Cofre: o mapa é montado de novo');
/* c) a calibração muda: a versão antiga não vale */
const marca0 = await ana.js(`Conexao.visao.cena.mapa`);
await mestre(`Acoes.executar('salvarCena', { id: 'cofre', nome: 'Cofre', colunas: 12, linhas: 8, grade: ${JSON.stringify(G1)} })`);
await ana.frente();
ok(await aguardar(`Conexao.visao.cena.mapa !== ${JSON.stringify(marca0)} && ${PRONTO}`, ana.js, 150), 'a Mestre recalibra a grade (mesmas 12×8): a marca do mapa muda');
const rep3 = JSON.parse(await ana.js(`__repetir()`));
ok(rep3.resumo.mudou && !rep3.resumo.dados, 'repetir o pedido com a versão de antes da calibração: "o mapa mudou", sem ladrilho');
await mestre(`Acoes.executar('salvarCena', { id: 'cofre', nome: 'Cofre', colunas: 12, linhas: 8, grade: ${JSON.stringify(G0)} })`);
await ana.frente();
ok(await aguardar(`Conexao.visao.cena.mapa === ${JSON.stringify(marca0)} && ${PRONTO} && Ladrilhos.atual.canvas.width === 520`, ana.js, 150), 'a calibração volta: a marca volta a ser a de antes');
n2 = await analise();
ok(n2.verm === 0 && n2.amar === 0 && n2.mag === 0 && n2.claroLonge === 0 && n2.verde > 5000, 'depois de tudo isso, o canvas continua sem nenhuma cor-segredo — ' + curto(n2));

/* ==== 7. RECONEXÃO: o que foi escondido durante a queda some ao voltar ==== */
await pintar('revelar', 0, 6, 1, 7);
await ana.frente();
ok(await aguardar(`${PRONTO} && __analise().mag > 4000`, ana.js, 150), 'a Mestre revela o magenta de novo: a jogadora vê');
await ana.js(`(Conexao.socket.disconnect(), true)`);
await aguardar(`!Conexao.socket.connected`, ana.js);
await pintar('esconder', 0, 6, 1, 7);
await espera(400);
await ana.frente();
await ana.js(`(Conexao.socket.connect(), true)`);
ok(await aguardar(`Conexao.socket.connected && Conexao.entrou && ${PRONTO} && Nevoa.doTexto(Conexao.visao.cena.nevoa.exploradas, 12, 8).celulas[6 * 12] !== 1 && (() => { const n = __analise(); return n.mag === 0 && n.claroLonge === 0 && n.corEscondida === 0; })()`, ana.js, 150), 'escondido com a jogadora desconectada: ao reconectar, o magenta some do canvas (nenhum pixel antigo)');
if (tem3D) { const n3 = await tela3d(); ok(n3.mag === 0 && n3.verm === 0 && n3.amar === 0, '…e da tela 3D — ' + curto(n3)); }
const rep4 = JSON.parse(await ana.js(`__repetir()`));
ok(!rep4.resumo.erro && rep4.analise.mag === 0 && rep4.analise.verm === 0, 'depois da reconexão, o pedido antigo traz só o que vale agora (sem magenta)');

/* ==== 8. ATAQUES HTTP do navegador da jogadora ==== */
const TENTA = `window.__tenta = async (u, op) => { try { const r = await fetch(u, op); const b = new Uint8Array(await r.arrayBuffer()); return { u: u.slice(0, 50), s: r.status, jpeg: b[0] === 0xFF && b[1] === 0xD8, n: b.length }; } catch (e) { return { u: u.slice(0, 50), s: 0, erro: String(e).slice(0, 80) }; } };`;
await ana.js(TENTA);
const variantes = (h) => ['/img/' + h + '.jpg', '/img/' + h.toUpperCase() + '.jpg', '/img/' + h + '.JPG', '/img/' + h, '/img/' + h + '.jpg?x=1', '/img/' + h + '.jpg/', '/img//' + h + '.jpg',
  '/img/%2e/' + h + '.jpg', '/img/' + h + '%2ejpg', '/IMG/' + h + '.jpg', '/img/' + h + '.jpg%00', '/img/..%2f' + h + '.jpg', '/vendor/..%2fimg/' + h + '.jpg', '/' + h + '.jpg', '/img/' + h + '.jpeg'];
const http1 = JSON.parse(await ana.js(`(async()=>{ const r = []; for (const u of ${JSON.stringify([].concat(variantes(hA), ['/img/' + hA2 + '.jpg', '/img/' + hB + '.jpg']))}) { r.push(await __tenta(u)); r.push(await __tenta(u, { cache: 'force-cache', credentials: 'include' })); } return JSON.stringify(r); })()`));
ok(http1.every((r) => r.s !== 200 && !r.jpeg), 'a jogadora pede os mapas direto ao /img (' + http1.length + ' tentativas: 3 mapas, ' + variantes(hA).length + ' variações de endereço, com e sem cache): nenhuma resposta 200, nenhum JPEG — ' + [...new Set(http1.map((r) => r.s))].join('/'));
const http2 = JSON.parse(await ana.js(`(async()=>{ const s = Conexao.sessao, r = {};
  const post = async (rota, corpo) => { const x = await fetch('/api/' + rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }); return { s: x.status, t: await x.text() }; };
  r.mestre1 = await post('imagens/mestre', { campanhaId: s.campanhaId, chave: s.chave });
  r.mestre2 = await post('imagens/mestre', { campanhaId: s.campanhaId, chave: s.chave, papel: 'mestre', jogadorId: s.jogadorId });
  r.depois = await __tenta('/img/${hA}.jpg');
  r.cartoes = await post('cartoes', { mesas: [{ campanhaId: s.campanhaId, papel: 'jogador', jogadorId: s.jogadorId, chave: s.chave }] });
  r.cartaoMestre = await post('cartoes', { mesas: [{ campanhaId: s.campanhaId, papel: 'mestre', jogadorId: s.jogadorId, chave: s.chave }] });
  r.backup = await post('backup', { campanhaId: s.campanhaId, chave: s.chave });
  r.acessos = await post('acessos', { campanhaId: s.campanhaId, chave: s.chave });
  const resumo = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s.chave)))).map(b => b.toString(16).padStart(2, '0')).join('');
  for (const v of [(Date.now() + 1e9) + '.' + '0'.repeat(64), (Date.now() + 1e9) + '.' + resumo, '9999999999999.' + resumo]) {
    document.cookie = 'rl_img_' + s.campanhaId + '=' + v + '; path=/';
    (r.forjado = r.forjado || []).push(await __tenta('/img/${hA}.jpg'));
  }
  document.cookie = 'rl_img_' + s.campanhaId + '=; path=/; max-age=0';
  return JSON.stringify(r); })()`));
ok(http2.mestre1.s === 403 && http2.mestre2.s === 403, 'a jogadora pede o cookie dos mapas com a própria chave (e fingindo ser Mestre): 403');
ok(http2.depois.s === 404 && !http2.depois.jpeg, '…e o /img continua dando 404 depois disso');
ok(http2.forjado.length === 3 && http2.forjado.every((r) => r.s === 404 && !r.jpeg), 'cookie dos mapas forjado (zeros, o resumo da chave dela, validade enorme): 404 nas três');
const cartao = JSON.parse(http2.cartoes.t).cartoes[0];
ok(http2.cartoes.s === 200 && cartao.fundo === null && MAPAS.every((h) => !http2.cartoes.t.includes(h)), 'cartão da jogadora em "Suas mesas": sem o fundo (o mapa), sem resumo de imagem');
ok(JSON.parse(http2.cartaoMestre.t).cartoes[0].semAcesso === true, 'cartão pedido como Mestre com a chave dela: sem acesso');
ok(http2.backup.s === 403 && http2.acessos.s === 403 && MAPAS.every((h) => !http2.backup.t.includes(h)), 'backup e lista de acessos com a chave dela: 403, sem nada da campanha');
const biscoitos2 = (await ana.cmd('Network.getCookies')).result.cookies;
ok(!biscoitos2.some((c) => /^rl_img_/.test(c.name)), 'ainda nenhum cookie dos mapas no navegador da jogadora');
[http2.mestre1, http2.mestre2, http2.backup, http2.acessos].forEach((x) => { try { const e = JSON.parse(x.t).erro; if (e) errosVistos.push(e); } catch (erro) { errosVistos.push('(resposta não JSON) ' + x.t.slice(0, 60)); } });

/* ==== 9. UM SCRIPT FORA DO NAVEGADOR (socket.io-client no Node) ==== */
const conectar = () => new Promise((r) => { const s = ioCliente(SITE, { transports: ['websocket'], forceNew: true, reconnection: false }); const t = setTimeout(() => r(s), 5000); s.on('connect', () => { clearTimeout(t); r(s); }); });
const pedirNo = (s, ev, d) => new Promise((r) => s.timeout(8000).emit(ev, d, (e, x) => r(e ? { timeout: true } : x)));
const semDados = (x) => !!x && !!x.erro && !x.dados && !x.blocos && !x.ladrilhos;
const blocosA = JSON.parse(todosOsBlocos);
const s0 = await conectar();
ok(s0.connected, 'script: conectou ao servidor');
const semEntrar = [await pedirNo(s0, 'mapa:plano', { cenaId: 'cofre' }), await pedirNo(s0, 'mapa:ladrilhos', { cenaId: 'cofre', versao: V, blocos: blocosA })];
ok(semEntrar.every(semDados), 'script sem entrar na mesa: plano e ladrilhos recusados ("' + semEntrar[0].erro + '")');
const entradas = [
  ['chave errada', { campanhaId: idA, papel: 'jogador', jogadorId: ANA.jogadorId, chave: 'x'.repeat(43) }],
  ['chave dela como Mestre', { campanhaId: idA, papel: 'mestre', chave: ANA.chave }],
  ['chave dela na mesa vizinha', { campanhaId: idB, papel: 'jogador', jogadorId: ANA.jogadorId, chave: ANA.chave }],
  ['outro jogadorId', { campanhaId: idA, papel: 'jogador', jogadorId: 'j' + '0'.repeat(16), chave: ANA.chave }]
];
const entrou = [];
for (const [nome, d] of entradas) { const r = await pedirNo(s0, 'entrar', d); if (r.erro) errosVistos.push(r.erro); entrou.push({ nome, ok: !!r.ok }); }
ok(entrou.every((e) => !e.ok), 'script entrando com chave errada, como Mestre, na mesa vizinha, com outro jogador: recusado nas ' + entrou.length);
const depoisDeRecusa = await pedirNo(s0, 'mapa:plano', { cenaId: 'cofre' });
ok(semDados(depoisDeRecusa), '…e continua sem plano depois das recusas');
s0.disconnect();
/* o script com a chave verdadeira dela: vê o mesmo que ela, nada mais */
const s1 = await conectar();
let foraNo = null; s1.on('fora', (p) => { foraNo = p && p.motivo; });
const e1 = await pedirNo(s1, 'entrar', { campanhaId: idA, papel: 'jogador', jogadorId: ANA.jogadorId, chave: ANA.chave });
ok(e1.ok, 'script com a chave dela (como uma segunda aba): entra como jogadora');
const p1 = await pedirNo(s1, 'mapa:plano', { cenaId: 'cofre', papel: 'mestre' });
const l1 = await pedirNo(s1, 'mapa:ladrilhos', { cenaId: 'cofre', versao: p1.versao, blocos: p1.blocos.map((b) => b[0]) });
const c1 = { verm: 0, amar: 0, mag: 0, verde: 0, n: 0 };
for (const l of l1.ladrilhos || []) { if (l.length !== 4) continue; c1.n++; const c = coresDoJpeg(l1.dados.subarray(l[2], l[2] + l[3])); for (const k of ['verm', 'amar', 'mag', 'verde']) c1[k] += c[k]; }
ok(!l1.erro && c1.n >= 2 && c1.verm === 0 && c1.amar === 0 && c1.mag === 0 && c1.verde > 5000, '…todos os blocos, decodificados no Node: só o explorado (nada do tesouro, da margem ou do magenta) — ' + curto(c1));
const outros = [await pedirNo(s1, 'mapa:plano', { cenaId: 'vizinha', campanhaId: idB }), await pedirNo(s1, 'mapa:plano', { cenaId: 'sala2' }), await pedirNo(s1, 'acao', { nome: 'escolherCena', dados: { id: 'sala2' } })];
ok(outros.every((x) => !!x.erro && !x.blocos), '…a mesa vizinha, a outra sala e uma ação de Mestre: recusadas');
outros.forEach((x) => errosVistos.push(x.erro));
const planoMestre = JSON.parse(await mestre(`(async()=>JSON.stringify(await new Promise(r => Conexao.socket.timeout(8000).emit('mapa:plano', { cenaId: 'cofre' }, (e, x) => r(e ? { timeout: true } : { erro: x.erro, plano: !!x.blocos })))))()`));
ok(!!planoMestre.erro && !planoMestre.plano, 'o socket da Mestre não pede ladrilhos (ela usa o /img, com o cookie): "' + planoMestre.erro + '"');

/* ==== 10. CONTROLE: tudo revelado (as cores-segredo SAEM), depois tudo escondido ==== */
await ana.frente();
await espera(300);
const mc = rede.quadros.length;
await pintar('revelar', 0, 0, 11, 7);
await ana.frente();
ok(await aguardar(`${PRONTO} && (() => { const n = __analise(); return n.verm > 5000 && n.amar > 5000 && n.mag > 5000; })()`, ana.js, 150), 'controle: com a cena TODA explorada, o tesouro, o magenta e a margem aparecem no canvas (o detector enxerga)');
await espera(300);
const tc = ladrilhosDaRede(mc, rede.quadros.length);
ok(tc.verm > 1000 && tc.amar > 1000, 'controle: e passam pela rede, nos JPEGs decodificados — ' + curto(tc));
if (tem3D) { const n3 = await tela3d(); ok(n3.verm > 100 && n3.amar > 100, 'controle: e na tela 3D — ' + curto(n3)); }
await pintar('esconder', 0, 0, 11, 7);
await ana.frente();
const instante2 = await ana.js(`(async()=>{ for (let i = 0; i < 150; i++) { const m = Nevoa.doTexto(Conexao.visao.cena.nevoa.exploradas, 12, 8).celulas; if (m.every(v => v !== 1)) { const n = __analise(); return n.verm === 0 && n.amar === 0 && n.mag === 0 && n.claroLonge === 0 ? 'limpo' : 'SOBROU: ' + JSON.stringify(n); } await new Promise(r => setTimeout(r, 20)); } return 'a visão não mudou'; })()`);
ok(instante2 === 'limpo', 'a Mestre esconde TUDO: no instante em que a visão chega, canvas sem tesouro, sem magenta e sem a margem (a faixa fora da grade volta a preto) — ' + instante2);
ok(await aguardar(`${PRONTO} && (() => { const n = __analise(); return n.verm === 0 && n.amar === 0 && n.mag === 0 && n.verde === 0 && n.azul === 0 && n.claroLonge === 0; })()`, ana.js, 150), '…e o canvas inteiro fica preto');
if (tem3D) { const n3 = await tela3d(); ok(n3.verm === 0 && n3.amar === 0 && n3.mag === 0 && n3.verde === 0, '…a tela 3D também — ' + curto(n3)); }
await ana.foto('46-jogadora-tudo-escondido');

/* ==== 11. ACESSO REVOGADO: a Mestre libera o lugar da jogadora ==== */
const liberou = JSON.parse(await mestre(`(async()=>{ const s = Sessao.ler(); const r = await fetch('/api/liberar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ campanhaId: s.campanhaId, chave: s.chave, jogadorId: ${JSON.stringify(ANA.jogadorId)} }) }); return JSON.stringify({ s: r.status, j: await r.json() }); })()`));
ok(liberou.s === 200 && liberou.j.ok, 'a Mestre libera o lugar da jogadora');
for (let i = 0; i < 50 && s1.connected; i++) await espera(100);
ok(!s1.connected && !!foraNo, 'o script com a chave dela foi desconectado na hora, com o motivo');
await ana.frente();
ok(await aguardar(`!Conexao.socket.connected && !!document.querySelector('.tela-restrita')`, ana.js, 100), 'a aba da jogadora foi desconectada e mostra o aviso');
const s2 = await conectar();
const volta = await pedirNo(s2, 'entrar', { campanhaId: idA, papel: 'jogador', jogadorId: ANA.jogadorId, chave: ANA.chave });
const volta2 = [await pedirNo(s2, 'mapa:plano', { cenaId: 'cofre' }), await pedirNo(s2, 'mapa:ladrilhos', { cenaId: 'cofre', versao: V, blocos: blocosA })];
ok(!volta.ok && volta2.every(semDados), 'reconectar com a chave antiga não devolve o acesso: entrar, plano e ladrilhos recusados');
errosVistos.push(volta.erro, volta2[0].erro);
s2.disconnect();
const cartaoDepois = JSON.parse(await ana.js(`(async()=>{ const r = await fetch('/api/cartoes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mesas: [${JSON.stringify({ campanhaId: idA, papel: 'jogador', jogadorId: ANA.jogadorId, chave: ANA.chave })}] }) }); return JSON.stringify(await r.json()); })()`));
ok(cartaoDepois.cartoes[0].semAcesso === true, 'o cartão com a chave antiga: sem acesso');

/* ==== 12. AS MENSAGENS, O SERVIDOR E OS ERROS ==== */
const unicos = [...new Set(errosVistos.filter(Boolean))];
const ruins = unicos.filter((e) => /[0-9a-f]{16}/i.test(e) || /img\/|\.jpg|\\|\/|Error|stack|\bat\s|undefined|null/.test(e) || e.includes(idB) || e.includes(idA) || /cofre|sala2|vizinha/i.test(e));
ok(unicos.length >= 5 && ruins.length === 0, 'mensagens de erro (' + unicos.length + ' diferentes): nenhuma com resumo, endereço, id de mesa ou de cena, caminho ou pilha — ' + JSON.stringify(unicos));
ok(!/quebrou|não consegui montar|TypeError|ReferenceError|RangeError/.test(falaDoServidor), 'o servidor não quebrou com nenhum ataque (sem "quebrou" nem exceção no registro)');
const consoleAna = rede.console.filter((t) => !/^log /.test(t)).filter((t) => MAPAS.some((h) => t.includes(h) || t.includes(h.slice(0, 16))));
ok(consoleAna.length === 0, 'console da jogadora (' + rede.console.length + ' linhas, incluindo as dos ataques): fora as linhas da rede (os 404 dos endereços que ela mesma tentou), nenhum resumo de mapa');
console.log('  (console da jogadora: ' + JSON.stringify(rede.console.filter((t) => !/\/img\//.test(t)).slice(0, 8)) + ')');
console.log('  (quedas da conexão da jogadora que não foram pedidas pelo teste — a última é a do acesso revogado: ' + (await ana.js(`JSON.stringify(window.__quedas || [])`)) + ')');

await ana.fechar();
ok(erros.length === 0, 'nenhum erro de JS nas duas abas');
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
