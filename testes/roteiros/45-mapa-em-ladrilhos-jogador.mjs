/* O MAPA DO JOGADOR MONTADO COM LADRILHOS (MESA3D.md, etapa 6.4).
   A chave PLAINUS_MAPA_EM_LADRILHOS está no padrão (LIGADA): é o fluxo
   normal do site.

   A imagem de teste tem uma cor por célula (dá para saber, pixel a
   pixel, se o que está no canvas é da célula certa):
     coluna par → verde, ímpar → azul; da linha 4 para baixo, + vermelho.
   O que se confere:
     - 2D: o canvas dos ladrilhos no lugar da imagem; célula explorada
       com a cor dela; célula escondida PRETA no próprio canvas (não só
       coberta pela névoa);
     - revelar e esconder sem recarregar; ao esconder, o canvas já está
       preto no mesmo instante em que a visão chega;
     - 3D: o MESMO canvas como textura; a cor de cima; a textura sobe de
       novo (não é recriada) quando a exploração muda;
     - troca de cena e de calibração: canvas antigo descartado;
     - reconexão: o que mudou durante a queda chega;
     - cena antiga (imagem embutida, sem névoa, sem calibração) e
       imagem grande (2048×1536);
     - o Mestre vê o mapa completo, no 2D e no 3D, pelo /img;
     - a jogadora NUNCA pede imagem de mapa ao /img, e não há <image>
       nem textura por endereço na página dela (sem plano B);
     - memória: texturas na placa não crescem ao trocar de cena; nenhum
       erro de JS. Toda espera tem prazo. */

await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Ladrilhos do jogador'`);
await clicarENavegar(`document.getElementById('btnCriar').click()`);
await js(`const b=()=>document.getElementById('btnAvancar').click(); b(); document.getElementById('premissa').value='p'; document.getElementById('cenario').value='c'; b(); b(); b(); b();`);
await clicarENavegar(`document.getElementById('btnAvancar').click()`);
const codigo = await js(`Estado.campanha.codigo`);

const ana = await novaAba();
await ana.ir('index.html');
await ana.js(`document.getElementById('nome').value='Ana'; document.getElementById('codigo').value=${JSON.stringify(codigo)};`);
await ana.navegarPor(`document.getElementById('btnEntrar').click()`);
await ana.js(`performance.setResourceTimingBufferSize(20000)`);
await ana.js(`try { localStorage.setItem('plainus:mapa-3d', '0'); } catch (e) {} if (window.MesaJogador) MesaJogador.em3D = false;`);
await ana.js(digita('#f-nome', 'Lyra') + digita('#f-raca', 'Elfa') + digita('#f-classe', 'Maga'));
await ana.js(`document.querySelector('[data-acao="salvar-ficha"]').click()`); await espera(500);
await ana.js(`(async()=>{for(let i=0;i<20&&!document.querySelector('.tour-pular');i++)await new Promise(r=>setTimeout(r,100));const b=document.querySelector('.tour-pular');if(b)b.click();})()`); await espera(300);
await ana.js(`window.__semRecarregar = 'sim'`);
/* Quedas da conexão que NÃO foram pedidas pelo teste (ex.: o Socket.IO
   recusando uma resposta: "parse error"). A queda de propósito, na
   reconexão, é "io client disconnect" e não conta. */
await ana.js(`(Conexao.socket.on('disconnect', (r, d) => { if (r !== 'io client disconnect') window.__quedas = (window.__quedas || []).concat(r + (d && d.message ? ' (' + d.message + ')' : '')); }), true)`);

/* ---- o Mestre: a cena 1 (12×8, 40 px por célula), névoa com uma sala ---- */
const DESENHO = `window.__mapa = (w, h, col, lin) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); const sx = w / col, sy = h / lin;
  for (let l = 0; l < lin; l++) for (let c = 0; c < col; c++) { g.fillStyle = 'rgb(' + (l >= 4 ? 200 : 0) + ',' + (c % 2 === 0 ? 200 : 0) + ',' + (c % 2 === 1 ? 220 : 0) + ')'; g.fillRect(Math.round(c * sx), Math.round(l * sy), Math.ceil(sx), Math.ceil(sy)); }
  return cv.toDataURL('image/jpeg', 0.9); };`;
await cmd('Page.bringToFront');
await ir('mapas.html');
await js(`document.querySelector('[data-acao="nova-cena"]').click()`);
await js(`document.getElementById('cenaNome').value='Cripta'; document.getElementById('cenaColunas').value='12'; document.getElementById('cenaLinhas').value='8'; document.getElementById('cenaLinhas').dispatchEvent(new Event('input')); document.getElementById('cenaContorno').checked=false; document.getElementById('salvarCena').click()`);
await espera(300);
await js(`document.querySelector('[data-acao="trazer-grupo"]').click()`); await espera(400);
await js(`(async()=>{ ${DESENHO} const e = await T.gravado(); e.cenas[0].imagem = __mapa(480, 320, 12, 8); await T.trocar(e); })()`);
await espera(600);
const forma = (c0, l0, c1, l1) => `Nevoa.paraTexto(Nevoa.forma(12, 8, { forma: 'retangulo', de: { col: ${c0}, lin: ${l0} }, ate: { col: ${c1}, lin: ${l1} } }))`;
await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'revelar', celulas: ${forma(2, 2, 5, 5)} })`);
ok(await aguardar(`/^img\\/[0-9a-f]{64}\\.jpg$/.test(Estado.cenas[0].imagem) && !!Estado.cenas[0].nevoa`), 'Mestre: cena com mapa (endereço no servidor) e névoa com uma sala');
const cena1 = await js(`Estado.cenas[0].id`);

/* ---- a jogadora, 2D ---- */
const PIXEL = `window.__px = (c, l) => { const a = Ladrilhos.atual, p = a.plano; const x = Math.floor((c - p.qx + 0.5) * p.sx), y = Math.floor((l - p.qy + 0.5) * p.sy); const d = a.ctx.getImageData(x, y, 1, 1).data; return [d[0], d[1], d[2]]; };
  window.__cor = (c, l) => [l >= 4 ? 200 : 0, c % 2 === 0 ? 200 : 0, c % 2 === 1 ? 220 : 0];
  window.__certo = (c, l) => { const v = __px(c, l), e = __cor(c, l); return v.every((x, i) => Math.abs(x - e[i]) <= 60); };
  window.__preto = (c, l) => Math.max.apply(null, __px(c, l)) < 30;`;
const pronto = `!!window.Ladrilhos && !!Ladrilhos.atual && Ladrilhos.atual.estado === 'pronto' && !Ladrilhos.atual.ocupado && !!Ladrilhos.atual.plano`;
await ana.frente();
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(500);
await ana.js(PIXEL);
ok(await aguardar(`${pronto} && !!document.querySelector('.mapa-jogador > svg foreignObject.mapa-em-ladrilhos > canvas')`, ana.js, 150), 'jogadora 2D: o canvas dos ladrilhos está na planta, no lugar da imagem');
ok(await ana.js(`Ladrilhos.atual.canvas.width === 480 && Ladrilhos.atual.canvas.height === 320 && document.querySelector('.mapa-jogador > svg foreignObject').getAttribute('width') === String(12 * CELULA)`), '…do tamanho da imagem (480×320), esticado sobre a grade inteira');
ok(await ana.js(`!document.querySelector('.mapa-jogador svg image') && Conexao.visao.cena.imagem === null && /^[0-9a-f]{16}$/.test(Conexao.visao.cena.mapa)`), '…sem <image> nenhum (nada de endereço), a cena com a marca opaca do mapa');
const sala = await ana.js(`(()=>{ const r = []; for (let l = 2; l <= 5; l++) for (let c = 2; c <= 5; c++) r.push(__certo(c, l)); return r.every(Boolean); })()`);
ok(sala, 'as 16 células da sala: cada uma com a SUA cor no canvas (verde/azul, vermelho abaixo da linha 4)');
const escuro = await ana.js(`(()=>{ let n = 0, pretas = 0; for (let l = 0; l < 8; l++) for (let c = 0; c < 12; c++) { if (c >= 2 && c <= 5 && l >= 2 && l <= 5) continue; n++; if (__preto(c, l)) pretas++; } return n + '/' + pretas; })()`);
ok(escuro === '80/80', 'as 80 células não exploradas: PRETAS no próprio canvas (o dado não chegou) — ' + escuro);
ok(await ana.js(`!!document.querySelector('.mapa-jogador > svg .nevoa-planta') && document.querySelector('.mapa-jogador > svg .nevoa-planta').getAttribute('data-escondidas') === '80'`), 'e a névoa do 2D continua por cima (80 escondidas)');
ok(await ana.js(`(()=>{ const e = document.querySelector('.estado-do-mapa'); return !!e && e.hidden && e.textContent === ''; })()`), 'mapa pronto: o aviso "Carregando o mapa…" sumiu');
await ana.foto('45-jogadora-2d');

/* ---- revelar sem recarregar ---- */
await cmd('Page.bringToFront');
await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'revelar', celulas: ${forma(8, 6, 9, 7)} })`);
await ana.frente();
ok(await aguardar(`${pronto} && __certo(8, 6) && __certo(9, 7) && __certo(8, 7) && __certo(9, 6)`, ana.js, 150), 'o Mestre revela (8..9, 6..7): as cores chegam ao canvas da jogadora sem recarregar');
ok(await ana.js(`window.__semRecarregar === 'sim' && __preto(7, 6) && __preto(10, 7)`), '…a página é a mesma, e as vizinhas continuam pretas');

/* ---- esconder: preto no MESMO instante em que a visão chega ---- */
await ana.js(`window.__marcas = new Map(Ladrilhos.atual.marcas)`);
await cmd('Page.bringToFront');
await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'esconder', celulas: ${forma(3, 3, 3, 3)} })`);
await ana.frente();
/* Um só avaliar: se a visão já diz "escondida", o canvas TEM de estar preto. */
const instante = await ana.js(`(async()=>{ for (let i = 0; i < 100; i++) { const m = Nevoa.doTexto(Conexao.visao.cena.nevoa.exploradas, 12, 8).celulas; if (m[3 * 12 + 3] !== 1) return __preto(3, 3) ? 'preto' : 'AINDA COM COR'; await new Promise(r => setTimeout(r, 20)); } return 'a visão não mudou'; })()`);
ok(instante === 'preto', 'o Mestre esconde (3,3): no instante em que a visão chega, o canvas já está preto ali — ' + instante);
ok(await aguardar(`${pronto} && __preto(3, 3) && __certo(2, 3) && __certo(4, 3) && __certo(3, 2)`, ana.js, 150), '…e continua preto depois do ladrilho novo; as vizinhas, com cor');
ok(await ana.js(`[...Ladrilhos.atual.marcas].filter(([n, m]) => __marcas.get(n) !== m).length >= 1 && [...Ladrilhos.atual.marcas].filter(([n, m]) => __marcas.get(n) !== m).length <= 4`), 'só os blocos que mudaram foram pedidos de novo (' + await ana.js(`[...Ladrilhos.atual.marcas].filter(([n, m]) => __marcas.get(n) !== m).length`) + ' de ' + await ana.js(`Ladrilhos.atual.marcas.size`) + ')');

/* ---- 3D: o mesmo canvas como textura ---- */
const tem3D = await aguardar(`!!window.Mesa3D && Mesa3D.disponivel() && !!document.querySelector('[data-acao="ver-3d-jogador"]')`, ana.js);
const AJUDA3D = `window.__p3 = (pontos) => { const M = Mesa3D; M.deCima(); M.camera.updateMatrixWorld(); M.cena3d.updateMatrixWorld(true); M.renderer.render(M.cena3d, M.camera);
  const gl = M.renderer.getContext(); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const buf = new Uint8Array(4);
  return pontos.map(([x, z]) => { const s = M.camera.position.clone().set(x, 0, z).project(M.camera); if (Math.abs(s.x) > 0.98 || Math.abs(s.y) > 0.98 || s.z > 1) return null;
    gl.readPixels(Math.floor((s.x + 1) / 2 * w), Math.floor((s.y + 1) / 2 * h), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf); return [buf[0], buf[1], buf[2]]; }); };`;
if (tem3D) {
  await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
  ok(await aguardar(`!!document.querySelector('canvas.mesa-3d') && !!Mesa3D.texturaMapa && Mesa3D.materialFolha.map === Mesa3D.texturaMapa && Mesa3D.texturaMapa.image === Ladrilhos.atual.canvas`, ana.js, 150), 'jogadora 3D: a textura da folha é o MESMO canvas dos ladrilhos');
  ok(await ana.js(`Mesa3D.imagemAtual === null && Mesa3D.texturas.size === 0`), '…e nenhuma textura carregada por endereço (sem plano B para o /img)');
  await aguardar(`document.querySelector('canvas.mesa-3d').getBoundingClientRect().width > 100 && Mesa3D.camera.aspect > 1`, ana.js);
  await ana.js(AJUDA3D);
  /* De cima: (2,2) verde e (5,2) azul (exploradas); (0,0) é névoa (escuro). */
  const c3 = JSON.parse(await ana.js(`JSON.stringify(__p3([[2.5, 2.5], [5.5, 2.5], [0.5, 0.5]]))`));
  const verde = (c) => !!c && c[1] > 60 && c[1] > 1.5 * c[0] && c[1] > 1.5 * c[2];
  const azul = (c) => !!c && c[2] > 60 && c[2] > 1.5 * c[0] && c[2] > 1.5 * c[1];
  const escuro3 = (c) => !!c && Math.max(c[0], c[1], c[2]) < 45;
  ok(verde(c3[0]) && azul(c3[1]) && escuro3(c3[2]), '3D de cima: (2,2) verde, (5,2) azul — as cores certas no lugar certo; (0,0) escuro — ' + JSON.stringify(c3));
  const versao = await ana.js(`Mesa3D.texturaMapa.version`);
  const textura = await ana.js(`window.__tex = Mesa3D.texturaMapa; true`);
  await cmd('Page.bringToFront');
  await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'revelar', celulas: ${forma(0, 0, 1, 1)} })`);
  await ana.frente();
  ok(await aguardar(`${pronto} && __certo(0, 0) && __certo(1, 1) && Mesa3D.texturaMapa.version > ${versao}`, ana.js, 150), '3D: o Mestre revela (0..1, 0..1) e a textura sobe de novo, sem recarregar');
  ok(await ana.js(`Mesa3D.texturaMapa === __tex`), '…a MESMA textura (só marcada para subir de novo, não recriada)');
  const c4 = JSON.parse(await ana.js(`JSON.stringify(__p3([[0.5, 0.5], [1.5, 0.5]]))`));
  ok(verde(c4[0]) && azul(c4[1]), '3D de cima: (0,0) agora verde, (1,0) azul — ' + JSON.stringify(c4));
} else {
  ok(false, 'o 3D não está disponível nesta máquina: a textura dos ladrilhos não foi conferida');
}

/* ---- o Mestre: o mapa completo, no 2D e no 3D ---- */
await cmd('Page.bringToFront');
const enderecos = JSON.parse(await js(`JSON.stringify(Estado.cenas.map(c => c.imagem))`));
const resumo1 = enderecos[0].slice(4, 68);
const mapaCarregou = (r) => `(()=>{ const e = performance.getEntriesByType('resource').filter(x => x.name.indexOf(${JSON.stringify(r)}) !== -1); return e.length > 0 && e[e.length - 1].responseStatus === 200; })()`;
await ir('mapas.html');
ok(await aguardar(`!!document.querySelector('#quadro > svg image') && ${mapaCarregou(resumo1)}`), 'Mestre 2D: a imagem original inteira (o /img entregou com o cookie)');
ok(await js(`(async()=>{ const r = await fetch(${JSON.stringify(enderecos[0])}); const b = await createImageBitmap(await r.blob()); const cv = document.createElement('canvas'); cv.width = b.width; cv.height = b.height; const g = cv.getContext('2d'); g.drawImage(b, 0, 0); const d = g.getImageData(Math.floor(10.5 * 40), Math.floor(0.5 * 40), 1, 1).data; return b.width === 480 && d[1] > 140 && d[0] < 60; })()`), 'Mestre: a imagem dele tem cor até onde a jogadora não explorou (célula 10,0 verde)');
if (tem3D) {
  await js(`document.querySelector('[data-acao="ver-3d"]') && document.querySelector('[data-acao="ver-3d"]').click()`);
  ok(await aguardar(`!!window.Mesa3D && !!Mesa3D.materialFolha && !!Mesa3D.materialFolha.map && !!Mesa3D.materialFolha.map.image && /img\\/[0-9a-f]{64}\\.jpg$/.test(Mesa3D.materialFolha.map.image.src || '') && Mesa3D.canvasMapa === null`, js, 150), 'Mestre 3D: a folha é a imagem original (pelo /img), não ladrilhos');
  await js(`document.querySelector('[data-acao="ver-3d"]').click()`);
}

/* ---- troca de cena: cena ANTIGA (imagem embutida, sem névoa, sem calibração) ---- */
await js(`(async()=>{ ${DESENHO} const e = await T.gravado();
  const antiga = { id: 'antiga', nome: 'Cena antiga', colunas: 12, linhas: 8, imagem: __mapa(480, 320, 12, 8), paredes: [], tokens: [], marcadores: [], areas: [] };
  e.cenas.push(antiga); await T.trocar(e); })()`);
await espera(500);
ok(await aguardar(`Estado.cenas.some(c => c.id === 'antiga' && /^img\\//.test(c.imagem) && c.nevoa === undefined && c.grade === undefined)`), 'a cena antiga (imagem embutida no JSON) foi aceita: o servidor tirou a imagem para o disco; sem névoa, sem calibração');
await ana.frente();
await ana.js(`window.__velho = Ladrilhos.atual.canvas`);
await cmd('Page.bringToFront');
await js(`Acoes.executar('escolherCena', { id: 'antiga' })`);
await ana.frente();
ok(await aguardar(`Conexao.visao.cena.id === 'antiga' && Conexao.visao.cena.nevoa === null && ${pronto} && Ladrilhos.atual.cenaId === 'antiga'`, ana.js, 150), 'o Mestre troca para a cena antiga: a jogadora pede o mapa novo');
ok(await ana.js(`__velho.width === 0 && __velho !== Ladrilhos.atual.canvas && !__velho.isConnected`), 'o canvas da cena anterior foi descartado (largura 0, fora da página)');
ok(await ana.js(`(()=>{ for (let l = 0; l < 8; l++) for (let c = 0; c < 12; c++) if (!__certo(c, l)) return false; return true; })()`), 'cena sem névoa: as 96 células com a cor certa (mapa sem névoa funciona como antes)');
ok(await ana.js(`!document.querySelector('.mapa-jogador > svg .nevoa-planta')`), '…e sem névoa desenhada');
if (tem3D) {
  ok(await aguardar(`!!Mesa3D.texturaMapa && Mesa3D.texturaMapa !== __tex && Mesa3D.texturaMapa.image === Ladrilhos.atual.canvas`, ana.js, 150), '3D: textura nova para a cena nova (a anterior foi descartada)');
}

/* ---- calibração nova: a marca muda, o canvas é refeito ---- */
const marcaAntes = await ana.js(`Conexao.visao.cena.mapa`);
await ana.js(`window.__velho = Ladrilhos.atual.canvas`);
await cmd('Page.bringToFront');
await js(`Acoes.executar('salvarCena', { id: 'antiga', nome: 'Cena antiga', colunas: 12, linhas: 8, grade: { x0: 0, y0: 0, lado: 1 / 12, proporcao: 320 / 480 } })`);
await ana.frente();
ok(await aguardar(`Conexao.visao.cena.mapa !== ${JSON.stringify(marcaAntes)} && ${pronto} && Ladrilhos.atual.canvas !== __velho && __velho.width === 0`, ana.js, 150), 'calibração nova: a marca do mapa muda, os ladrilhos antigos são descartados e o mapa é pedido de novo');
ok(await ana.js(`__certo(0, 0) && __certo(11, 7) && __certo(6, 3)`), '…com as cores no lugar certo');

/* ---- reconexão: o que mudou durante a queda chega ---- */
await cmd('Page.bringToFront');
await js(`Acoes.executar('escolherCena', { id: ${JSON.stringify(cena1)} })`);
await ana.frente();
ok(await aguardar(`Conexao.visao.cena.id === ${JSON.stringify(cena1)} && ${pronto} && Ladrilhos.atual.cenaId === ${JSON.stringify(cena1)} && __certo(2, 2) && __preto(3, 3)`, ana.js, 150), 'de volta à Cripta: a sala com cor, (3,3) preta');
await ana.js(`(Conexao.socket.disconnect(), true)`);
await aguardar(`!Conexao.socket.connected`, ana.js);
await cmd('Page.bringToFront');
await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'revelar', celulas: ${forma(10, 2, 11, 3)} })`);
await espera(400);
await ana.frente();
ok(await ana.js(`__preto(10, 2) && __preto(11, 3)`), 'jogadora desconectada: o que o Mestre revelou ainda não chegou (preto)');
await ana.js(`(Conexao.socket.connect(), true)`);
ok(await aguardar(`Conexao.socket.connected && Conexao.entrou && ${pronto} && __certo(10, 2) && __certo(11, 3) && __preto(3, 3)`, ana.js, 150), 'reconectou: os ladrilhos certos chegam (10..11, 2..3 com cor; (3,3) continua preta)');

/* ---- imagem grande: 2048×1536, 32×24 células ---- */
await cmd('Page.bringToFront');
await js(`(async()=>{ ${DESENHO} const e = await T.gravado();
  e.cenas.push({ id: 'grande', nome: 'Salão grande', colunas: 32, linhas: 24, imagem: __mapa(2048, 1536, 32, 24), nevoa: Nevoa.nova(32, 24), paredes: [], tokens: [], marcadores: [], areas: [] });
  await T.trocar(e); })()`);
ok(await aguardar(`Estado.cenas.some(c => c.id === 'grande' && /^img\\//.test(c.imagem))`), 'a cena grande (2048×1536) foi guardada');
await js(`Acoes.executar('escolherCena', { id: 'grande' })`);
await js(`Acoes.executar('pintarNevoa', { cenaId: 'grande', modo: 'revelar', celulas: Nevoa.paraTexto(Nevoa.forma(32, 24, { forma: 'retangulo', de: { col: 0, lin: 0 }, ate: { col: 15, lin: 23 } })) })`);
await ana.frente();
const t0 = Date.now();
ok(await aguardar(`Conexao.visao.cena.id === 'grande' && !!Conexao.visao.cena.nevoa && ${pronto} && Ladrilhos.atual.cenaId === 'grande' && Ladrilhos.atual.canvas.width === 2048`, ana.js, 300), 'imagem grande: o canvas 2048×1536 montado em ' + (Date.now() - t0) + ' ms');
const grande = JSON.parse(await ana.js(`(()=>{ const ok = [], pretas = []; for (let l = 0; l < 24; l += 5) for (let c = 0; c < 32; c += 3) { if (c <= 15) ok.push(__certo(c, l)); else pretas.push(__preto(c, l)); } return JSON.stringify({ ok: ok.every(Boolean), n: ok.length, pretas: pretas.every(Boolean), m: pretas.length, blocos: Ladrilhos.atual.blocos.size }); })()`));
ok(grande.ok && grande.pretas, 'imagem grande: metade esquerda com as cores certas (' + grande.n + ' pontos), metade direita preta (' + grande.m + ' pontos); ' + grande.blocos + ' blocos');

/* ---- memória: trocar de cena e de mapa não acumula na placa ----
   Entre duas cenas SEM figuras (a antiga e a grande): as figuras têm um
   vazamento próprio, anterior a esta etapa (cada figura recriada deixa
   texturas na placa, mesmo com a chave desligada — ver MESA3D.md), que
   esconderia o que se mede aqui: a textura dos ladrilhos. */
if (tem3D) {
  await ana.js(`Mesa3D.renderer.render(Mesa3D.cena3d, Mesa3D.camera)`);
  const antes = await ana.js(`Mesa3D.renderer.info.memory.textures`);
  for (const id of ['antiga', 'grande', 'antiga', 'grande']) {
    await cmd('Page.bringToFront');
    await js(`Acoes.executar('escolherCena', { id: ${JSON.stringify(id)} })`);
    await ana.frente();
    await aguardar(`Conexao.visao.cena.id === ${JSON.stringify(id)} && ${pronto} && Ladrilhos.atual.cenaId === ${JSON.stringify(id)} && !!Mesa3D.texturaMapa && Mesa3D.texturaMapa.image === Ladrilhos.atual.canvas`, ana.js, 150);
    await ana.js(`Mesa3D.renderer.render(Mesa3D.cena3d, Mesa3D.camera)`);
  }
  const depois = await ana.js(`Mesa3D.renderer.info.memory.textures`);
  ok(depois === antes, 'memória da placa: ' + antes + ' texturas antes, ' + depois + ' depois de trocar de cena 4 vezes (a textura antiga é descartada)');
  const trocas = await ana.js(`(()=>{ const M = Mesa3D, r = [], fica = M.canvasMapa; for (let i = 0; i < 4; i++) { const c = document.createElement('canvas'); c.width = 480; c.height = 320; M.vestirComLadrilhos(c); M.renderer.render(M.cena3d, M.camera); c.width = 200; c.height = 100; M.mapaMudou(); M.renderer.render(M.cena3d, M.camera); r.push(M.renderer.info.memory.textures); } M.vestirComLadrilhos(fica); M.renderer.render(M.cena3d, M.camera); r.push(M.renderer.info.memory.textures); return r.join(','); })()`);
  ok(new Set(trocas.split(',')).size === 1, 'trocar o canvas do mapa 4 vezes (e o tamanho dele): a contagem de texturas não muda (' + trocas + ')');
  await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`); await espera(300);
}
ok(await ana.js(`document.querySelectorAll('canvas.mapa-ladrilhos').length === 1`), 'um só canvas de ladrilhos na página da jogadora');

/* ---- a rede da jogadora: nada de mapa pelo /img, do começo ao fim ---- */
const todos = JSON.parse(await js(`JSON.stringify(Estado.cenas.map(c => c.imagem).filter(Boolean).map(i => i.slice(4, 68)))`));
const rede = JSON.parse(await ana.js(`JSON.stringify((()=>{ const r = performance.getEntriesByType('resource'); const lista = ${JSON.stringify(todos)}; return { total: r.length, mapas: r.filter(e => lista.some(h => e.name.indexOf(h) !== -1)).length, img: r.filter(e => /\\/img\\//.test(e.name)).length }; })())`));
ok(todos.length === 3 && rede.total > 10 && rede.mapas === 0, 'Network da jogadora: nenhum pedido de nenhum dos 3 mapas ao /img, no 2D e no 3D (' + rede.total + ' recursos, ' + rede.img + ' do /img, todos retratos)');
ok(await ana.js(`(()=>{ const t = document.documentElement.outerHTML + JSON.stringify(Conexao.visao); return ${JSON.stringify(todos)}.every(h => t.indexOf(h) === -1); })()`), 'nenhum resumo de mapa na página nem na visão da jogadora');

ok(await ana.js(`!window.__quedas`) === true, 'a conexão da jogadora nunca caiu sozinha (nenhuma resposta recusada pelo Socket.IO) — ' + (await ana.js(`JSON.stringify(window.__quedas || [])`)));
await ana.fechar();
ok(erros.length === 0, 'nenhum erro de JS nas duas abas');
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
