/* O LIMITE DE JPEG DOS LADRILHOS, NO NAVEGADOR (MESA3D.md, etapa F).
   O servidor calcula, pelo cabeçalho, quanto o jpeg-js gastaria para
   decodificar o mapa (servidor/custo-jpeg.js) e recusa ANTES — em vez de
   o worker descobrir no meio e a jogadora pedir para sempre.

   As cenas (cada mapa guardado no servidor como o site guarda):
     normal      480×320, 4:2:0 (navegador)            — controle
     cabe420     4700×2350, 4:2:0 (navegador), perto do teto por DENTRO,
                 com VERMELHO na metade escondida      — aceito
     margem420   4760×2380, 4:2:0 — entre 144 e 160 MB  — recusado
     grande420   4800×3200, 4:2:0 — o caso da etapa E   — recusado
     cabe444     2680×2680, 4:4:4 (jpeg-js), por dentro — aceito
     grande444   2900×2900, 4:4:4 — acima de 160 MB     — recusado
     truncado    um JPEG cortado no meio                — ilegível
   Confere: a subamostragem e o custo dos arquivos de VERDADE (4:2:0 do
   navegador: teto = custo decodifica, 1 byte a menos não — a conta é a
   do jpeg-js); o aviso do Mestre (tamanho, MP, subamostragem, sugestão)
   e o sumiço dele quando o mapa é trocado; a jogadora (outro
   computador, rede escutada): estado 'incompativel', a mensagem certa,
   o mapa escuro, NENHUM pedido de ladrilhos e nenhuma nova tentativa
   sozinha, nenhum detalhe da imagem na resposta; o mapa aceito perto
   do teto com o escondido preto; o servidor sem nenhuma tentativa de
   decodificar (o registro dele) e o console sem erros. */

const { createRequire } = await import('node:module');
const { readdirSync, readFileSync, statSync } = await import('node:fs');
const doProjeto = createRequire(path.join(process.env.PLAINUS_RAIZ, 'package.json'));
const jpeg = doProjeto('jpeg-js');
const { lerJpeg, custoDeDecodificar, subamostragem, limiteSeguro } = doProjeto('./servidor/custo-jpeg.js');
const { LIMITES_PADRAO } = doProjeto('./servidor/ladrilhos.js');
const TETO = limiteSeguro(LIMITES_PADRAO), MB = 1024 * 1024;

/* ---- a jogadora em outro computador, com a rede escutada (como o 46) ---- */
const rede = { quadros: [], pedidos: [] };
async function abaIsolada() {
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
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') erros.push('jogadora, console: ' + d.params.args.map((a) => a.value !== undefined ? String(a.value) : (a.description || '')).join(' '));
    if (d.method === 'Page.loadEventFired' && carregada) { carregada(); carregada = null; }
    if (d.method === 'Network.requestWillBeSent') rede.pedidos.push(d.params.request.url);
    if (d.method === 'Network.webSocketFrameSent' || d.method === 'Network.webSocketFrameReceived') rede.quadros.push({ dir: d.method === 'Network.webSocketFrameSent' ? 'enviado' : 'recebido', opcode: d.params.response.opcode, dados: d.params.response.payloadData, t: Date.now() });
  });
  await c('Page.enable'); await c('Runtime.enable'); await c('Network.enable', {});
  await c('Page.addScriptToEvaluateOnNewDocument', { source: AJUDANTE });
  await c('Emulation.setFocusEmulationEnabled', { enabled: true });
  const aba = {
    js: async (e) => { const r = await c('Runtime.evaluate', { expression: comAwait(e), returnByValue: true, awaitPromise: true }); if (!r.result) throw new Error(e + ' => o navegador respondeu com erro: ' + JSON.stringify(r.error)); if (r.result.exceptionDetails) throw new Error(e + ' => ' + r.result.exceptionDetails.exception?.description); return r.result.result.value; },
    ir: async (f) => { const w = new Promise((r) => { carregada = r; }); await c('Page.navigate', { url: url(f) }); await comPrazo(w, f); await esperarPronta(aba.js); await espera(300); },
    navegarPor: async (e) => { const w = new Promise((r) => { carregada = r; }); await aba.js(e); await comPrazo(w, e.slice(0, 120)); await esperarPronta(aba.js); await espera(300); },
    frente: async () => { await c('Page.bringToFront'); },
    fechar: async () => { s.close(); await nc('Target.closeTarget', { targetId: alvoId }); await nc('Target.disposeBrowserContext', { browserContextId: contexto }); nav.close(); }
  };
  return aba;
}
const enviados = (evento, desde) => rede.quadros.filter((q) => q.dir === 'enviado' && q.opcode === 1 && q.t >= (desde || 0) && q.dados.includes('"' + evento + '"')).length;

/* ---- os mapas ---- */
/* 4:4:4 do jpeg-js: liso (pequeno no disco, grande na memória). */
const liso444 = (w, h) => 'data:image/jpeg;base64,' + Buffer.from(jpeg.encode({ data: Buffer.alloc(w * h * 4, 120), width: w, height: h }, 50).data).toString('base64');
const pequeno = Buffer.from(jpeg.encode({ data: Buffer.alloc(64 * 48 * 4, 200), width: 64, height: 48 }, 90).data);
const truncado = 'data:image/jpeg;base64,' + pequeno.subarray(0, 200).toString('base64');
/* 4:2:0 do navegador: metade esquerda verde/azul, metade direita VERMELHA (o segredo). */
const DESENHO = `window.__mapa = (w, h, col, lin) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
  const cw = w / col, ch = h / lin;
  for (let l = 0; l < lin; l++) for (let c = 0; c < col; c++) { g.fillStyle = c >= col / 2 ? 'rgb(230,0,0)' : ((c + l) % 2 ? 'rgb(0,0,190)' : 'rgb(0,170,0)'); g.fillRect(Math.floor(c * cw), Math.floor(l * ch), Math.ceil(cw), Math.ceil(ch)); }
  return cv.toDataURL('image/jpeg', 0.85); }; true`;
const CENAS = [
  ['normal', 12, 8, `__mapa(480, 320, 12, 8)`, 'aceito'],
  ['cabe420', 24, 12, `__mapa(4700, 2350, 24, 12)`, 'aceito'],
  ['margem420', 24, 12, `__mapa(4760, 2380, 24, 12)`, 'grande'],
  ['grande420', 24, 16, `__mapa(4800, 3200, 24, 16)`, 'grande'],
  ['cabe444', 12, 12, JSON.stringify(liso444(2680, 2680)), 'aceito'],
  ['grande444', 12, 12, JSON.stringify(liso444(2900, 2900)), 'grande'],
  ['truncado', 12, 8, JSON.stringify(truncado), 'ilegivel']
];

/* ==== 0. A Mestre, as cenas e a jogadora ==== */
await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Limite de JPEG'`);
await clicarENavegar(`document.getElementById('btnCriar').click()`);
await js(`const b=()=>document.getElementById('btnAvancar').click(); b(); document.getElementById('premissa').value='p'; document.getElementById('cenario').value='c'; b(); b(); b(); b();`);
await clicarENavegar(`document.getElementById('btnAvancar').click()`);
const codigo = await js(`Estado.campanha.codigo`);
await ir('mapas.html');
await js(`window.__errosConsole=[]; (()=>{const o=console.error; console.error=function(){ window.__errosConsole.push([].map.call(arguments,String).join(' ')); return o.apply(console, arguments); };})(); true`);
await js(DESENHO);
for (const [id, col, lin, imagem] of CENAS) {
  await js(`(async()=>{ const e = await T.gravado(); const n = Nevoa.nova(${col}, ${lin});
    e.cenas = (e.cenas || []).concat([{ id: '${id}', nome: '${id}', colunas: ${col}, linhas: ${lin}, imagem: ${imagem}, nevoa: n, paredes: [], tokens: [], marcadores: [], areas: [] }]);
    e.cenaAtual = '${id}'; await T.trocar(e); return true; })()`);
  ok(await aguardar(`Estado.cenas.some(c => c.id === '${id}' && /^img\\/[0-9a-f]{64}\\.jpg$/.test(c.imagem))`, js, 150), `cena ${id}: o mapa guardado no servidor (como o site guarda)`);
  await js(`Acoes.executar('pintarNevoa', { cenaId: '${id}', modo: 'revelar', celulas: Nevoa.paraTexto(Nevoa.forma(${col}, ${lin}, { forma: 'retangulo', de: { col: 0, lin: 0 }, ate: { col: ${col / 2 - 1}, lin: ${lin - 1} } })) })`);
}

/* ==== 1. Os arquivos de verdade: subamostragem e custo ==== */
const resumoDe = async (id) => (await js(`Estado.cenas.find(c => c.id === '${id}').imagem`)).slice(4, 68);
const acharArquivo = (pasta, nome) => { for (const f of readdirSync(pasta)) { const p = path.join(pasta, f); if (statSync(p).isDirectory()) { const r = acharArquivo(p, nome); if (r) return r; } else if (f === nome) return p; } return null; };
const arquivos = {};
for (const [id] of CENAS) arquivos[id] = readFileSync(acharArquivo(DADOS, (await resumoDe(id)) + '.jpg'));
const q = (id) => lerJpeg(arquivos[id]);
ok(['normal', 'cabe420', 'margem420', 'grande420'].every((id) => subamostragem(q(id)) === '4:2:0') && ['cabe444', 'grande444'].every((id) => subamostragem(q(id)) === '4:4:4'), 'os mapas do navegador são 4:2:0; os do jpeg-js, 4:4:4 (lido do cabeçalho do arquivo guardado)');
ok(!!q('truncado').erro, 'o truncado não se lê: ' + q('truncado').erro);
const custo = (id) => custoDeDecodificar(q(id));
const decodificaCom = (b, teto) => { try { jpeg.decode(b, { useTArray: true, formatAsRGBA: false, maxResolutionInMP: 100, maxMemoryUsageInMB: teto / MB }); return true; } catch (e) { return /maxMemoryUsageInMB/.test(e.message) ? false : e.message; } };
for (const id of ['cabe420', 'margem420']) {
  const c = custo(id);
  ok(decodificaCom(arquivos[id], c) === true && decodificaCom(arquivos[id], c - 1) === false, `${id} (4:2:0 do navegador): o jpeg-js decodifica com o teto = ${c} bytes, e recusa com 1 byte a menos — a conta é exata`);
}
ok(custo('cabe420') <= TETO && TETO - custo('cabe420') < 4 * MB, `cabe420: ${(custo('cabe420') / MB).toFixed(1)} MB, por dentro do teto seguro (144 MB), perto dele`);
ok(custo('margem420') > TETO && custo('margem420') < 160 * MB, `margem420: ${(custo('margem420') / MB).toFixed(1)} MB — entre o teto seguro e o do jpeg-js`);
ok(custo('grande420') > 160 * MB && custo('grande444') > 160 * MB && custo('cabe444') <= TETO, `grande420 ${(custo('grande420') / MB).toFixed(0)} MB e grande444 ${(custo('grande444') / MB).toFixed(0)} MB acima de 160; cabe444 ${(custo('cabe444') / MB).toFixed(1)} MB por dentro`);

/* ==== 2. A jogadora entra ==== */
const ana = await abaIsolada();
await ana.ir('index.html');
await ana.js(`document.getElementById('nome').value='Ana'; document.getElementById('codigo').value=${JSON.stringify(codigo)};`);
await ana.navegarPor(`document.getElementById('btnEntrar').click()`);
await ana.js(`try { localStorage.setItem('plainus:mapa-3d', '0'); } catch (e) {} true`);
await ana.js(digita('#f-nome', 'Lyra') + digita('#f-raca', 'Elfa') + digita('#f-classe', 'Maga'));
await ana.js(`document.querySelector('[data-acao="salvar-ficha"]').click()`); await espera(500);
await ana.js(`(async()=>{for(let i=0;i<20&&!document.querySelector('.tour-pular');i++)await new Promise(r=>setTimeout(r,100));const b=document.querySelector('.tour-pular');if(b)b.click();})()`); await espera(300);
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(400);
await ana.js(`window.__preto = () => { const cv = Ladrilhos.atual && Ladrilhos.atual.canvas; if (!cv || !cv.width) return true; const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 0; i < d.length; i += 4 * 61) if (d[i] > 30 || d[i + 1] > 30 || d[i + 2] > 30) return false; return true; };
  window.__cores = () => { const cv = Ladrilhos.atual.canvas, d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; const n = { verm: 0, verde: 0 }; for (let i = 0; i < d.length; i += 4 * 7) { if (d[i] > 140 && d[i + 1] < 90 && d[i + 2] < 90) n.verm++; if (d[i + 1] > 120 && d[i] < 60 && d[i + 2] < 60) n.verde++; } return n; }; true`);
const PRONTO = `!!Ladrilhos.atual && Ladrilhos.atual.estado === 'pronto' && !Ladrilhos.atual.ocupado`;
const AVISO_ANA = `(document.querySelector('.estado-do-mapa') || {}).textContent || ''`;
const AVISO_MESTRE = `(() => { const a = document.getElementById('avisoMapa'); return a && !a.hidden ? a.textContent : ''; })()`;

/* ==== 3. Cada cena, com a Mestre e a jogadora ==== */
const largura = {}; for (const [id] of CENAS) { const x = q(id); largura[id] = x.erro ? null : [x.largura, x.altura]; }
for (const [id, , , , esperado] of CENAS) {
  await cmd('Page.bringToFront');
  await js(`Mapa.trocarCena('${id}')`);
  if (esperado === 'aceito') {
    ok(await aguardar(`Estado.cenaAtual === '${id}' && Mapa.mapasConferidos[Estado.cenas.find(c => c.id === '${id}').imagem] && Mapa.mapasConferidos[Estado.cenas.find(c => c.id === '${id}').imagem].ok === true`, js, 100) && (await js(AVISO_MESTRE)) === '', `${id}: o servidor confere o mapa da Mestre — aceito, nenhum aviso`);
    ok(await aguardar(`${PRONTO} && Ladrilhos.atual.cenaId === '${id}'`, ana.js, 300), `${id}: a jogadora recebe o mapa em ladrilhos`);
    if (id === 'cabe420') {
      const n = JSON.parse(await ana.js(`JSON.stringify(__cores())`));
      ok(n.verm === 0 && n.verde > 1000, 'cabe420 (11 MP, perto do teto): o escondido continua preto — nenhum vermelho; a metade revelada aparece — ' + JSON.stringify(n));
    }
    continue;
  }
  const marca = Date.now();
  const texto = await (async () => { for (let i = 0; i < 100; i++) { const t = await js(AVISO_MESTRE); if (t) return t; await espera(100); } return ''; })();
  if (esperado === 'grande') {
    const [w, h] = largura[id];
    const sug = await js(`JSON.stringify(Mapa.mapasConferidos[Estado.cenas.find(c => c.id === '${id}').imagem].sugestao)`).then(JSON.parse);
    const mp = (w * h / 1e6).toFixed(1).replace('.', ',');
    ok(texto.includes('grande demais') && texto.includes(w + ' × ' + h + ' px') && texto.includes(mp + ' MP') && texto.includes(subamostragem(q(id))) && texto.includes('no máximo ' + sug.largura + ' × ' + sug.altura + ' px') && texto.includes('troque a imagem'), `${id}: a Mestre vê o aviso certo — "${texto}"`);
    ok(custoDeDecodificar(Object.assign({}, q(id), { largura: sug.largura, altura: sug.altura })) <= TETO, `${id}: a sugestão (${sug.largura}×${sug.altura}) cabe no teto`);
  } else {
    ok(texto.includes('não conseguiu conferir o arquivo') && texto.includes('Troque a imagem'), `${id}: a Mestre vê o aviso de arquivo ilegível — "${texto}"`);
  }
  ok(await aguardar(`!!Ladrilhos.atual && Ladrilhos.atual.cenaId === '${id}' && Ladrilhos.atual.estado === 'incompativel'`, ana.js, 150), `${id}: a jogadora fica no estado 'incompativel'`);
  ok((await ana.js(AVISO_ANA)) === 'O mapa desta cena não pode ser mostrado. Avise o Mestre.' && await ana.js(`__preto()`), `${id}: a mensagem dela, sem detalhe da imagem; o mapa escuro`);
  /* Esperar mais que duas novas tentativas (4 s cada): ela não pede de novo sozinha. */
  const planos0 = enviados('mapa:plano', marca);
  await espera(9000);
  const planos1 = enviados('mapa:plano', marca), lad = enviados('mapa:ladrilhos', marca);
  ok(planos1 === planos0 && planos0 <= 2 && lad === 0, `${id}: em 9 s, nenhuma nova tentativa (${planos0} pedido(s) de plano ao entrar na cena, ${planos1 - planos0} depois) e NENHUM pedido de ladrilhos`);
}
/* A resposta do plano recusado, como chegou na rede dela: só o erro e o código. */
const recusas = rede.quadros.filter((q) => q.dir === 'recebido' && q.dados.includes('mapaIncompativel'));
ok(recusas.length >= 4 && recusas.every((q) => !/largura|altura|subamostragem|custo|sugest|MP|px|img\//.test(q.dados)), `a rede da jogadora: ${recusas.length} respostas de recusa, nenhuma com tamanho, custo, sugestão ou endereço — ${recusas[0] ? recusas[0].dados.slice(0, 160) : ''}`);
ok(rede.pedidos.filter((u) => /\/img\//.test(u)).length === 0, 'a jogadora não pediu nada ao /img');

/* ==== 4. A Mestre pergunta de novo; a jogadora tenta perguntar ==== */
const r = JSON.parse(await ana.js(`new Promise(r => Conexao.socket.timeout(5000).emit('mapa:conferir', { cenaId: 'grande420' }, (e, x) => r(JSON.stringify(e ? { timeout: true } : x))))`));
ok(r.erro === 'Só o Mestre confere o mapa.' && !('largura' in r), 'a jogadora pedindo mapa:conferir: recusado (só o Mestre), sem detalhe nenhum');
const r2 = JSON.parse(await js(`new Promise(r => Conexao.socket.timeout(5000).emit('mapa:conferir', { cenaId: 'nao-existe' }, (e, x) => r(JSON.stringify(e ? { timeout: true } : x))))`));
ok(r2.erro === 'Cena não encontrada.', 'a Mestre pedindo uma cena que não existe: "Cena não encontrada."');

/* ==== 5. A Mestre troca a imagem grande por uma que cabe ==== */
await cmd('Page.bringToFront');
await js(`Mapa.trocarCena('grande420')`);
await aguardar(`${AVISO_MESTRE.replace(/;$/, '')} !== ''`, js, 100);
await js(`(async()=>{ const e = await T.gravado(); e.cenas.find(c => c.id === 'grande420').imagem = __mapa(2400, 1600, 24, 16); await T.trocar(e); return true; })()`);
ok(await aguardar(`Estado.cenaAtual === 'grande420' && ${AVISO_MESTRE} === '' && (() => { const k = Mapa.mapasConferidos[Estado.cenas.find(c => c.id === 'grande420').imagem]; return !!k && k.ok === true; })()`, js, 150), 'a Mestre troca por um mapa de 2400×1600: o aviso some');
ok(await aguardar(`${PRONTO} && Ladrilhos.atual.cenaId === 'grande420' && Ladrilhos.atual.canvas.width === 2400`, ana.js, 300), '…e a jogadora recebe o mapa novo (não ficou presa no "incompatível")');
ok((await ana.js(AVISO_ANA)) === '' && (JSON.parse(await ana.js(`JSON.stringify(__cores())`))).verm === 0, '…sem a mensagem, e com o escondido preto');

/* ==== 6. O servidor e o console ==== */
ok(!/não consegui montar|imagem recusada antes de decodificar|maxMemoryUsage|quebrou/.test(falaDoServidor), 'o registro do servidor: nenhuma tentativa de decodificar um mapa recusado (nenhum "não consegui montar o mapa"), nada quebrou');
const errosMestre = await js(`JSON.stringify(window.__errosConsole || [])`);
ok(errosMestre === '[]', 'Mestre: nenhum erro no console — ' + errosMestre);
await ana.fechar();
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
