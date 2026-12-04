/* O LIMITE DE TEXTURA da placa de vídeo (MESA3D.md, etapa D). Cada
   placa aceita um lado máximo de textura (MAX_TEXTURE_SIZE). Um mapa
   maior não cabe: a mesa 3D sobe uma CÓPIA REDUZIDA (proporção mantida),
   feita uma vez e refeita só quando os ladrilhos mudam — sem o Three.js
   reduzir de novo a cada envio (e avisar no console a cada vez). O que
   cabe vai como está.

   Simula placas de 2048, 4096 e 8192 (o limite que o Three.js leu é
   trocado antes de a textura nascer) com mapas de 480×320, 3000×2000 e
   4800×1600 (perto do teto REAL dos ladrilhos: o jpeg-js do servidor
   não decodifica muito além de ~8 MP). Confere: o tamanho
   enviado, a névoa DENTRO da cópia (o escondido continua preto), revelar
   e esconder (a cópia acompanha), troca de cena, troca da imagem, o 2D
   (o canvas inteiro, sem redução), a mesa do Mestre (a imagem também
   reduzida; o cache de texturas com no máximo duas), memória da placa
   estável, área escondida sem vazar, e o console sem erros nem o aviso
   "Texture has been resized". */

await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Limite de textura'`);
await clicarENavegar(`document.getElementById('btnCriar').click()`);
await js(`const b=()=>document.getElementById('btnAvancar').click(); b(); document.getElementById('premissa').value='p'; document.getElementById('cenario').value='c'; b(); b(); b(); b();`);
await clicarENavegar(`document.getElementById('btnAvancar').click()`);
const codigo = await js(`Estado.campanha.codigo`);

const ana = await novaAba();
await ana.ir('index.html');
await ana.js(`document.getElementById('nome').value='Ana'; document.getElementById('codigo').value=${JSON.stringify(codigo)};`);
await ana.navegarPor(`document.getElementById('btnEntrar').click()`);
await ana.js(digita('#f-nome', 'Lyra') + digita('#f-raca', 'Elfa') + digita('#f-classe', 'Maga'));
await ana.js(`document.querySelector('[data-acao="salvar-ficha"]').click()`); await espera(500);
await ana.js(`(async()=>{for(let i=0;i<20&&!document.querySelector('.tour-pular');i++)await new Promise(r=>setTimeout(r,100));const b=document.querySelector('.tour-pular');if(b)b.click();})()`); await espera(300);
/* A escuta: erros, e os avisos do Three.js sobre textura reduzida. */
const ESCUTA = `window.__errosConsole=[]; window.__avisosResize=0; window.__reduzidaPeloThree=0;
  (()=>{const o=console.error; console.error=function(){ window.__errosConsole.push([].map.call(arguments,String).join(' ')); return o.apply(console, arguments); };
        const w=console.warn; console.warn=function(){ const t=[].map.call(arguments,String).join(' '); if (/has been resized/.test(t)) window.__reduzidaPeloThree++; return w.apply(console, arguments); };})();
  window.addEventListener('error', e => { if (/ResizeObserver loop/.test(e.message)) window.__avisosResize++; else window.__errosConsole.push('erro: ' + e.message); });`;
await ana.js(ESCUTA);

/* ---- O Mestre: três cenas com mapa, sem figuras (as figuras deixam
   texturas de esqueleto na placa — o boneTexture, assunto à parte —, e
   aqui a conta da memória é a do mapa). Cada uma nasce escondida; o
   Mestre revela uma sala (colunas 1–3, linhas 1–3). ---- */
const DESENHO = `window.__mapa = (w, h, col, lin, q) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); const sx = w / col, sy = h / lin;
  for (let l = 0; l < lin; l++) for (let c = 0; c < col; c++) { g.fillStyle = 'rgb(' + (l >= 4 ? 200 : 0) + ',' + (c % 2 === 0 ? 200 : 0) + ',' + (c % 2 === 1 ? 220 : 0) + ')'; g.fillRect(Math.round(c * sx), Math.round(l * sy), Math.ceil(sx), Math.ceil(sy)); }
  const url = cv.toDataURL('image/jpeg', q || 0.85); cv.width = 0; return url; };`;
await cmd('Page.bringToFront');
await ir('mapas.html');
await js(ESCUTA);
await js(DESENHO);
const CENAS = { pequena: [480, 320, 12, 8], media: [3000, 2000, 15, 10], grande: [4800, 1600, 24, 8] };
const tamanhos = await js(`(async()=>{ const e = await T.gravado(); const t = {};
  for (const [id, w, h, c, l] of ${JSON.stringify(Object.entries(CENAS).map(([id, v]) => [id, ...v]))}) {
    const imagem = __mapa(w, h, c, l); t[id] = imagem.length;
    e.cenas.push({ id, nome: id, colunas: c, linhas: l, imagem, nevoa: Nevoa.nova(c, l), paredes: [], tokens: [], marcadores: [], areas: [] });
  }
  e.cenaAtual = 'pequena'; await T.trocar(e); return JSON.stringify(t); })()`);
ok(await aguardar(`Estado.cenas.length === 3 && Estado.cenas.every(c => /^img\\//.test(c.imagem))`, js, 200), 'as três cenas com mapa guardadas no servidor (JPEG de ' + Object.values(JSON.parse(tamanhos)).map((n) => Math.round(n * 0.75 / 1024) + ' KB').join(', ') + ')');
for (const id of Object.keys(CENAS)) {
  const [, , c, l] = CENAS[id];
  ok(!(await js(`Acoes.executar('pintarNevoa', { cenaId: '${id}', modo: 'revelar', celulas: Nevoa.paraTexto(Nevoa.forma(${c}, ${l}, { forma: 'retangulo', de: { col: 1, lin: 1 }, ate: { col: 3, lin: 3 } })) }).erro || ''`)), `${id}: o Mestre revela a sala (1..3, 1..3)`);
}
/* Uma área do Mestre na névoa da cena grande: não pode vazar. */
ok(!(await js(`Acoes.executar('marcarArea', { cenaId: 'grande', x: 20, y: 6, raio: 3, nome: 'Tesouro Escondido' }).erro || ''`)), 'grande: uma área do Mestre ("Tesouro Escondido") na névoa');
await js(`Mapa.render()`);

/* ---- A jogadora: a aba Mesa em 3D ---- */
await ana.frente();
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(300);
await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d-jogador"]')`, ana.js);
await ana.js(`if (!MesaJogador.em3D) document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
const pronto = `!!window.Ladrilhos && !!Ladrilhos.atual && Ladrilhos.atual.estado === 'pronto' && !Ladrilhos.atual.ocupado && !!Ladrilhos.atual.plano`;
ok(await aguardar(`!Mesa3D.canvas.hidden && ${pronto} && !!Mesa3D.texturaMapa`, ana.js, 200), 'jogadora: a mesa 3D com o mapa em ladrilhos (cena pequena)');
const limiteReal = await ana.js(`Mesa3D.renderer.capabilities.maxTextureSize`);
console.log('     (o limite real desta placa: ' + limiteReal + ' px)');
ok(limiteReal >= 2048, 'a placa informa o limite (MAX_TEXTURE_SIZE = ' + limiteReal + ')');

/* A cor de uma célula NA CÓPIA enviada à placa (ou no próprio canvas,
   quando cabe), e no canvas dos ladrilhos (o 2D). */
await ana.js(`window.__fonte = () => Mesa3D.copiaMapa || Ladrilhos.atual.canvas;
  window.__naFonte = (c, l) => { const a = Ladrilhos.atual, p = a.plano, f = __fonte(), s = f.width / a.canvas.width;
    const x = Math.floor((c - p.qx + 0.5) * p.sx * s), y = Math.floor((l - p.qy + 0.5) * p.sy * s); const d = f.getContext('2d').getImageData(x, y, 1, 1).data; return [d[0], d[1], d[2]]; };
  window.__noCanvas = (c, l) => { const a = Ladrilhos.atual, p = a.plano; const x = Math.floor((c - p.qx + 0.5) * p.sx), y = Math.floor((l - p.qy + 0.5) * p.sy); const d = a.ctx.getImageData(x, y, 1, 1).data; return [d[0], d[1], d[2]]; };
  window.__cor = (c, l) => [l >= 4 ? 200 : 0, c % 2 === 0 ? 200 : 0, c % 2 === 1 ? 220 : 0];
  window.__certo = (v, c, l) => v.every((x, i) => Math.abs(x - __cor(c, l)[i]) <= 60);
  window.__preto = (v) => Math.max.apply(null, v) < 30; true`);
const INFO = `JSON.stringify(Mesa3D.texturaInfo)`;
const trocarCena = async (id) => { await cmd('Page.bringToFront'); await js(`Mapa.trocarCena('${id}')`); await ana.frente(); };
const limitar = (quem, n) => quem(`Mesa3D.renderer.capabilities.maxTextureSize = ${n}; true`);

/* ---- Cada placa × cada mapa ---- */
const esperado = (w, h, L) => { if (w <= L && h <= L) return [w, h]; const s = L / Math.max(w, h); return [Math.floor(w * s), Math.floor(h * s)]; };
const ordem = ['media', 'grande', 'pequena'];
for (const L of [2048, 4096, 8192]) {
  if (L > limiteReal) { ok(true, `placa de ${L}: maior que a desta máquina (${limiteReal}) — não simulada`); continue; }
  await limitar(ana.js, L);
  for (const id of ordem) {
    const [w, h, c, l] = CENAS[id];
    await trocarCena(id);
    ok(await aguardar(`${pronto} && Ladrilhos.atual.cenaId === '${id}' && Ladrilhos.atual.canvas.width === ${w} && !!Mesa3D.texturaInfo && Mesa3D.texturaInfo.origem[0] === ${w} && Mesa3D.texturaInfo.limite === ${L}`, ana.js, 300), `placa ${L}, mapa ${w}×${h}: os ladrilhos chegaram`);
    const info = JSON.parse(await ana.js(INFO));
    const [ew, eh] = esperado(w, h, L);
    ok(info.enviada[0] === ew && info.enviada[1] === eh && info.reduzida === (ew !== w) && Math.max(...info.enviada) <= L,
      `placa ${L}, mapa ${w}×${h}: textura de ${info.enviada.join('×')} (${info.reduzida ? 'reduzida' : 'como está'}) — esperado ${ew}×${eh}`);
    ok(await ana.js(`Mesa3D.texturaMapa.image === __fonte() && (Mesa3D.copiaMapa ? Mesa3D.texturaMapa.image !== Ladrilhos.atual.canvas : Mesa3D.texturaMapa.image === Ladrilhos.atual.canvas)`), `placa ${L}, mapa ${w}×${h}: a folha usa ${ew !== w ? 'a cópia' : 'o próprio canvas'}`);
    ok(await ana.js(`__certo(__naFonte(2, 2), 2, 2) && __certo(__naFonte(1, 3), 1, 3) && __preto(__naFonte(${c - 2}, ${l - 2})) && __preto(__naFonte(6, 1))`), `placa ${L}, mapa ${w}×${h}: na textura, a sala com a cor dela e o escondido PRETO`);
  }
}

/* ---- Revelar e esconder com a cópia (placa de 2048, mapa grande) ---- */
await limitar(ana.js, 2048);
await trocarCena('grande');
ok(await aguardar(`${pronto} && Ladrilhos.atual.cenaId === 'grande' && Mesa3D.texturaInfo.reduzida && Mesa3D.texturaInfo.limite === 2048`, ana.js, 300), 'placa 2048, mapa grande: a cópia reduzida');
const envios0 = await ana.js(`Mesa3D.texturaInfo.envios`);
const copia0 = await ana.js(`(window.__copia0 = Mesa3D.copiaMapa, true)`);
await cmd('Page.bringToFront');
await js(`Acoes.executar('pintarNevoa', { cenaId: 'grande', modo: 'revelar', celulas: Nevoa.paraTexto(Nevoa.forma(24, 8, { forma: 'retangulo', de: { col: 10, lin: 6 }, ate: { col: 11, lin: 7 } })) })`);
await ana.frente();
ok(await aguardar(`${pronto} && __certo(__naFonte(10, 6), 10, 6) && __certo(__naFonte(11, 7), 11, 7)`, ana.js, 300), 'o Mestre revela (10..11, 6..7): as cores chegam à cópia, sem recarregar');
ok(await ana.js(`Mesa3D.copiaMapa === __copia0 && Mesa3D.texturaInfo.envios > ${envios0} && Mesa3D.texturaInfo.reduzida`), '…na MESMA cópia (nenhum canvas novo), a textura subiu de novo');
await cmd('Page.bringToFront');
await js(`Acoes.executar('pintarNevoa', { cenaId: 'grande', modo: 'esconder', celulas: Nevoa.paraTexto(Nevoa.forma(24, 8, { forma: 'retangulo', de: { col: 2, lin: 2 }, ate: { col: 2, lin: 2 } })) })`);
await ana.frente();
ok(await aguardar(`__preto(__noCanvas(2, 2)) && __preto(__naFonte(2, 2)) && __certo(__naFonte(1, 2), 1, 2)`, ana.js, 300), 'o Mestre esconde (2, 2): preto no canvas E na cópia; a vizinha continua com cor');

/* ---- O 2D: o canvas inteiro, sem redução ---- */
await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`!MesaJogador.em3D && !!document.querySelector('.mapa-jogador > svg foreignObject.mapa-em-ladrilhos > canvas')`, ana.js), 'jogadora no 2D: o canvas dos ladrilhos na planta');
ok(await ana.js(`(()=>{ const k = document.querySelector('.mapa-jogador > svg foreignObject.mapa-em-ladrilhos > canvas'); return k === Ladrilhos.atual.canvas && k.width === 4800 && k.height === 1600; })()`), '…o MESMO canvas, 4800×1600 (o 2D não passa pela redução)');
ok(await ana.js(`__certo(__noCanvas(10, 6), 10, 6) && __preto(__noCanvas(2, 2)) && __preto(__noCanvas(20, 6))`), '…com as cores da sala e o escondido preto');
await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`MesaJogador.em3D && !Mesa3D.canvas.hidden && !!Mesa3D.texturaMapa && Mesa3D.texturaInfo.reduzida`, ana.js), 'de volta ao 3D: a cópia reduzida de novo');

/* ---- Troca da imagem da cena (outro tamanho) ---- */
await cmd('Page.bringToFront');
await js(`(async()=>{ const e = await T.gravado(); const c = e.cenas.find(x => x.id === 'grande'); c.imagem = __mapa(2400, 800, 24, 8); await T.trocar(e); })()`);
await ana.frente();
ok(await aguardar(`${pronto} && Ladrilhos.atual.canvas.width === 2400 && Mesa3D.texturaInfo.origem[0] === 2400 && Mesa3D.texturaInfo.enviada[0] === 2048 && Mesa3D.texturaInfo.enviada[1] === 682`, ana.js, 300), 'o Mestre troca a imagem (2400×800): a textura nova, reduzida a 2048×682');
ok(await ana.js(`__certo(__naFonte(10, 6), 10, 6) && __preto(__naFonte(2, 2)) && __preto(__naFonte(20, 6))`), '…com a mesma névoa (a sala com cor, o escondido preto)');
await limitar(ana.js, 4096);
await trocarCena('pequena');
await aguardar(`${pronto} && Ladrilhos.atual.cenaId === 'pequena'`, ana.js, 300);
await trocarCena('grande');
ok(await aguardar(`${pronto} && Ladrilhos.atual.cenaId === 'grande' && Mesa3D.texturaInfo.limite === 4096 && !Mesa3D.texturaInfo.reduzida && Mesa3D.texturaInfo.enviada[0] === 2400`, ana.js, 300), 'placa 4096, imagem 2400×800: vai como está (nada reduzido sem precisar)');
ok(await ana.js(`Mesa3D.copiaMapa === null || Mesa3D.copiaMapa === undefined`), '…e a cópia de antes foi largada');

/* ---- Memória da placa da jogadora: estável indo e voltando ---- */
await limitar(ana.js, 2048);
const texturasDepois = [];
for (let volta = 0; volta < 2; volta++) {
  for (const id of ordem) { await trocarCena(id); await aguardar(`${pronto} && Ladrilhos.atual.cenaId === '${id}' && !!Mesa3D.texturaMapa`, ana.js, 300); }
  await ana.js(`Mesa3D.renderer.render(Mesa3D.cena3d, Mesa3D.camera)`);
  texturasDepois.push(await ana.js(`Mesa3D.renderer.info.memory.textures`));
}
ok(texturasDepois[0] === texturasDepois[1], 'jogadora: as texturas na placa não crescem a cada volta pelas três cenas (' + texturasDepois.join(' → ') + ')');

/* ---- A área escondida não vaza ---- */
await trocarCena('grande');
await aguardar(`${pronto} && Ladrilhos.atual.cenaId === 'grande'`, ana.js, 300);
ok(await ana.js(`JSON.stringify(Conexao.visao).indexOf('Tesouro') === -1 && (Mesa3D.areasInfo || []).length === 0`), 'jogadora: a área do Mestre na névoa não chegou (nem o nome) e nada na mesa');

/* ---- O Mestre: a imagem também respeita o limite; o cache fica pequeno ---- */
await cmd('Page.bringToFront');
await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d"]')`);
await js(`if (!Mapa.em3D) document.querySelector('[data-acao="ver-3d"]').click()`);
await aguardar(`!Mesa3D.canvas.hidden`, js, 100);
await limitar(js, 2048);
for (const id of ['pequena', 'media']) { await js(`Mapa.trocarCena('${id}')`); await aguardar(`!!Mesa3D.texturaInfo && Mesa3D.imagemAtual && Mesa3D.texturaInfo.origem[0] === ${CENAS[id][0]}`, js, 300); }
let m = JSON.parse(await js(INFO));
ok(m.tipo === 'imagem' && m.origem.join('x') === '3000x2000' && m.enviada.join('x') === '2048x1365' && m.reduzida, 'Mestre, placa 2048, mapa 3000×2000: a imagem reduzida a 2048×1365 — ' + JSON.stringify(m));
await js(`Mapa.trocarCena('grande')`);
ok(await aguardar(`!!Mesa3D.texturaInfo && Mesa3D.texturaInfo.origem[0] === 2400 && Mesa3D.texturaInfo.enviada[0] === 2048`, js, 300), 'Mestre: a imagem trocada (2400×800) também, 2048×682');
ok(await js(`Mesa3D.texturas.size <= 2`), 'Mestre: depois de três mapas, no máximo duas texturas guardadas (' + await js(`Mesa3D.texturas.size`) + ')');
await js(`Mapa.trocarCena('pequena')`);
ok(await aguardar(`!!Mesa3D.texturaInfo && Mesa3D.texturaInfo.origem[0] === 480 && !Mesa3D.texturaInfo.reduzida && Mesa3D.materialFolha.map && Mesa3D.materialFolha.map.image`, js, 300), 'Mestre: voltar a um mapa que saiu do cache baixa de novo e mostra (480×320, como está)');
ok(await js(`Mesa3D.nevoaInfo.ligada === false && (Mesa3D.areasInfo||[]).length === 0`), 'Mestre: sem névoa na mesa dele');
await js(`Mapa.trocarCena('grande')`);
ok(await aguardar(`(Mesa3D.areasInfo||[]).some(a => /Tesouro Escondido/.test(a.texto))`, js, 100), 'Mestre: ele vê a área escondida na mesa dele');

/* ---- Console ---- */
const resumo = async (quem) => JSON.parse(await quem(`JSON.stringify({ erros: window.__errosConsole, three: window.__reduzidaPeloThree })`));
const ra = await resumo(ana.js), rm = await resumo(js);
ok(ra.erros.length === 0 && rm.erros.length === 0, 'nenhum erro no console — jogadora ' + JSON.stringify(ra.erros) + ', Mestre ' + JSON.stringify(rm.erros));
ok(ra.three === 0 && rm.three === 0, 'nenhum "Texture has been resized" do Three.js (a redução é nossa, feita uma vez) — jogadora ' + ra.three + ', Mestre ' + rm.three);

await ana.fechar();
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
