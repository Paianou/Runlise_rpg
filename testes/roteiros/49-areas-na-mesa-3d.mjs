/* As ÁREAS na mesa 3D (MESA3D.md, etapa B): a "bola de fogo" que o 2D
   já desenha aparece deitada na mesa 3D — do jogador e do Mestre —, com
   o mesmo desenho: as casas que ela pega acesas em azul, o círculo
   (cheio na minha, tracejado nas dos outros), o centro e a etiqueta
   "Nome · raio". Tudo das MESMAS listas do 2D: o jogador desenha só o
   que veio na visão; a área do Mestre com o centro na névoa nem chega.

   A névoa fica LIGADA o roteiro inteiro: o Mestre revela o Salão e
   esconde as colunas 8 a 11. Confere: posições, raios, casas, cores
   (pelos pixels do WebGL), cheia × tracejada, atualização sem recriar a
   mesa, área escondida (nada vaza: visão, cena 3D, 2D, pixels), troca
   de cena, a mesa do Mestre (vê tudo) e o console. */

/* ---- Mestre, Ana (Lyra, maga) e o Salão (12 × 8) ---- */
await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Teste das áreas'`);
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
/* As duas páginas guardam console.error e erros soltos (o aviso do
   ResizeObserver, que é do navegador e de antes desta etapa, à parte). */
const ESCUTA = `window.__errosConsole=[]; window.__avisosResize=0; (()=>{const o=console.error; console.error=function(){ window.__errosConsole.push([].map.call(arguments,String).join(' ')); return o.apply(console, arguments); };})(); window.addEventListener('error', e => { if (/ResizeObserver loop/.test(e.message)) window.__avisosResize++; else window.__errosConsole.push('erro: ' + e.message); });`;
await ana.js(ESCUTA);

await cmd('Page.bringToFront');
await ir('mapas.html');
await js(ESCUTA);
await js(`document.querySelector('[data-acao="nova-cena"]').click()`);
await js(`document.getElementById('cenaNome').value='Salão'; document.getElementById('cenaColunas').value='12'; document.getElementById('cenaLinhas').value='8'; document.getElementById('cenaLinhas').dispatchEvent(new Event('input')); document.getElementById('salvarCena').click()`);
await espera(300);
await js(`document.querySelector('[data-acao="trazer-grupo"]').click()`); await espera(400);
await js(`(async()=>{const e=await T.gravado(); const c=e.cenas[0]; c.tokens.push({id:'tv1',nome:'Esqueleto',inicial:'E',tipo:'inimigo',col:9,lin:3}); c.tokens[0].col=1; c.tokens[0].lin=6; await T.trocar(e);})()`);
await espera(600);
const fundo = `Nevoa.paraTexto(Nevoa.forma(12, 8, { forma: 'retangulo', de: { col: 8, lin: 0 }, ate: { col: 11, lin: 7 } }))`;
ok(!(await js(`Acoes.executar('revelarTudo', { cenaId: Estado.cenas[0].id }).erro || ''`)), 'o Mestre revela o Salão…');
ok(!(await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'esconder', celulas: ${fundo} }).erro || ''`)), '…e esconde as colunas 8 a 11 (a névoa continua ligada)');
await espera(300);

/* ---- As duas mesas em 3D ---- */
await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d"]')`);
await js(`if (!Mapa.em3D) document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`!!document.querySelector('canvas.mesa-3d') && !Mesa3D.canvas.hidden && Mesa3D.figuras.size === 2`, js, 100), 'Mestre: a mesa 3D dele aberta');
await ana.frente();
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(300);
await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d-jogador"]')`, ana.js);
await ana.js(`if (!MesaJogador.em3D) document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`!!document.querySelector('canvas.mesa-3d') && !Mesa3D.canvas.hidden && Mesa3D.figuras.size === 1`, ana.js, 100), 'jogadora: a mesa 3D dela aberta (só a Lyra; o Esqueleto está na névoa)');
ok(await ana.js(`!Mesa3D.cena3d.getObjectByName('areas') && (Mesa3D.areasInfo || []).length === 0`), 'sem área marcada, nenhuma camada de áreas');

/* Os pixels da mesa da jogadora, de cima (como o roteiro 45): um quadro
   desenhado na hora, lido do WebGL no ponto (x, z) da mesa. */
const PIXELS = `window.__p3 = (pontos) => { const M = Mesa3D; M.deCima(); M.camera.updateMatrixWorld(); M.cena3d.updateMatrixWorld(true); M.renderer.render(M.cena3d, M.camera);
  const gl = M.renderer.getContext(); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const buf = new Uint8Array(4);
  return pontos.map(([x, z]) => { const s = M.camera.position.clone().set(x, 0, z).project(M.camera); if (Math.abs(s.x) > 0.98 || Math.abs(s.y) > 0.98 || s.z > 1) return null;
    gl.readPixels(Math.floor((s.x + 1) / 2 * w), Math.floor((s.y + 1) / 2 * h), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf); return [buf[0], buf[1], buf[2]]; }); };`;
await ana.js(PIXELS);
await js(PIXELS);
const px = async (quem, pontos) => JSON.parse(await quem(`JSON.stringify(__p3(${JSON.stringify(pontos)}))`));
const azul = (c) => !!c && c[2] > 170 && c[2] > c[0] + 70;
const escuro = (c) => !!c && Math.max(...c) < 45;
/* A camada de áreas da página, como a mesa a montou. */
const AREAS = `JSON.stringify((Mesa3D.areasInfo || []).map(a => ({ id: a.id, x: a.x, y: a.y, raio: a.raio, r: a.r, minha: a.minha, casas: a.casas, texto: a.texto, tracejada: a.tracejada })).sort((a, b) => a.texto < b.texto ? -1 : 1))`;
const areas = async (quem) => JSON.parse(await quem(AREAS));
/* Revelado, longe de toda área e etiqueta, e CHÃO: a casa (1, 0), onde
   ficava o ponto antigo (1,3; 0,6), é parede da borda — e a parede ficou
   mais clara na fase 8. (1,5; 1,5) é chão, fora das áreas de (3, 4) e (6, 6). */
const semFundo = [[1.5, 1.5]];
const antesDasAreas = (await px(ana.js, semFundo))[0];
ok(!!antesDasAreas && antesDasAreas[2] < 60, 'antes: o chão revelado da jogadora, sem azul — ' + JSON.stringify(antesDasAreas));
const nevoaAntes = await ana.js(`JSON.stringify(Mesa3D.nevoaInfo)`);

/* ---- 1. O Mestre marca uma área; a jogadora marca a dela ---- */
await cmd('Page.bringToFront');
ok(!(await js(`Acoes.executar('marcarArea', { cenaId: Estado.cenas[0].id, x: 3, y: 4, raio: 3 }).erro || ''`)), 'o Mestre marca uma área em (3, 4), raio 3 m (a ação da ferramenta Área)');
await js(`Mapa.render()`);
await ana.frente();
ok(await aguardar(`Conexao.visao.cena.areas.length === 1`, ana.js), 'a área do Mestre chega na visão da jogadora');
await ana.js(`enviarMinhaArea(6, 6, 4.5)`);
ok(await aguardar(`Conexao.visao.cena.areas.length === 2 && Conexao.visao.cena.areas.some(a => a.minha && a.id !== 'aqui')`, ana.js), 'a jogadora marca a dela em (6, 6), raio 4,5 m (gravada no servidor)');
ok(await aguardar(`(Mesa3D.areasInfo || []).length === 2`, ana.js), 'jogadora: duas áreas na mesa 3D');
let a = await areas(ana.js);
const contaCasas = async (quem, x, y, raio, col, lin) => quem(`casasDaArea({ x: ${x}, y: ${y}, raio: ${raio} }, { colunas: ${col}, linhas: ${lin} }).length`);
const casasMestre = await contaCasas(ana.js, 3, 4, 3, 12, 8), casasLyra = await contaCasas(ana.js, 6, 6, 4.5, 12, 8);
ok(a[0].texto === 'Lyra · 4,5 m' && a[0].x === 6 && a[0].y === 6 && a[0].r === 3 && a[0].minha === true && a[0].tracejada === false && a[0].casas === casasLyra,
  `a da Lyra: centro (6, 6), 3 células de raio, ${casasLyra} casas, traço CHEIO (é a minha) — ` + JSON.stringify(a[0]));
ok(a[1].texto === 'Mestre · 3 m' && a[1].x === 3 && a[1].y === 4 && a[1].r === 2 && a[1].minha === false && a[1].tracejada === true && a[1].casas === casasMestre,
  `a do Mestre: centro (3, 4), 2 células de raio, ${casasMestre} casas, TRACEJADA (não é dela) — ` + JSON.stringify(a[1]));
ok(await ana.js(`(()=>{const g=Mesa3D.cena3d.getObjectByName('areas'); const t=[...g.children].filter(s=>s.name==='area').map(s=>{const m=s.getObjectByName('traco'); return [s.userData.areaId, m.position.x, m.position.z];}); return t.length===2 && t.every(([id,x,z])=>{const v=Conexao.visao.cena.areas.find(a=>a.id===id); return v && v.x===x && v.y===z;});})()`), 'cada círculo está no centro que a visão mandou (x → coluna, y → linha)');
ok(await ana.js(`(()=>{const g=Mesa3D.cena3d.getObjectByName('areas'); const t=[...g.children].filter(s=>s.name==='area').map(s=>s.getObjectByName('traco').geometry.attributes.position.count); return t.length===2 && t[0]!==t[1];})()`), 'o traço cheio e o tracejado são desenhos diferentes (o tracejado tem vãos)');
ok(await ana.js(`(()=>{let n=0, ok=true; Mesa3D.cena3d.getObjectByName('areas').traverse(o=>{ if (o.material && !o.isSprite) { n++; if (!o.material.clippingPlanes || o.material.clippingPlanes.length!==4) ok=false; } }); return n>0 && ok && Mesa3D.renderer.localClippingEnabled===true;})()`), 'as áreas são recortadas na borda da grade (a da Lyra passa da linha 8)');
ok(await ana.js(`(()=>{let ok=true; Mesa3D.cena3d.getObjectByName('areas').traverse(o=>{ if (o.isMesh && (o.castShadow || o.receiveShadow)) ok=false; }); return ok;})()`), 'as áreas não projetam nem recebem sombra');
ok(await ana.js(`Mesa3D.areasInfo.every(a=>{ const [x,z]=Mesa3D.cena3d.getObjectByName('areas').children.find(s=>s.userData.areaId===a.id).getObjectByName('etiqueta').position.toArray().filter((v,i)=>i!==1); return x>=0 && x<=12 && z>=0 && z<=8; })`), 'as etiquetas ficam dentro da mesa');

/* Os pixels (cores): o centro é azul forte; a casa dentro da área
   ganha azul; o chão fora, não. */
let p = await px(ana.js, [[3, 4], [2.3, 4.6], semFundo[0], [6, 6]]);
ok(azul(p[0]), 'pixel: o centro da área do Mestre é azul (#4d8dff) — ' + JSON.stringify(p[0]));
ok(!!p[1] && p[1][2] - p[2][2] > 15 && p[1][2] > p[1][0] + 20, 'pixel: uma casa dentro da área (de outro: 12%, como no 2D) fica azulada; o chão fora, não — dentro ' + JSON.stringify(p[1]) + ', fora ' + JSON.stringify(p[2]));
ok(azul(p[3]), 'pixel: o centro da área da Lyra é azul — ' + JSON.stringify(p[3]));
ok(await ana.js(`JSON.stringify(Mesa3D.nevoaInfo)`) === nevoaAntes, 'a névoa da jogadora não mudou com as áreas');

/* O 2D da jogadora (escondido, mas montado) desenha as MESMAS áreas. */
ok(await ana.js(`document.querySelectorAll('.mapa-jogador svg .areas-planta > g').length === Mesa3D.areasInfo.length`), '2D e 3D da jogadora: o mesmo número de áreas');

/* ---- 2. Atualizar não recria a mesa ---- */
await ana.js(`window.__antes = { renderer: Mesa3D.renderer, folha: Mesa3D.folha, nevoa: Mesa3D.nevoa, figura: [...Mesa3D.figuras.values()][0].grupo, areas: Mesa3D.cena3d.getObjectByName('areas') }; true`);
await cmd('Page.bringToFront');
ok(!(await js(`Acoes.executar('marcarArea', { cenaId: Estado.cenas[0].id, x: 4, y: 3, raio: 6 }).erro || ''`)), 'o Mestre muda a área dele: (4, 3), raio 6 m');
await js(`Mapa.render()`);
await ana.frente();
ok(await aguardar(`(Mesa3D.areasInfo||[]).some(a => a.texto === 'Mestre · 6 m' && a.x === 4 && a.y === 3 && a.r === 4)`, ana.js), 'a mesa 3D da jogadora mostra a área nova, sem recarregar');
ok(await ana.js(`Mesa3D.renderer === __antes.renderer && Mesa3D.folha === __antes.folha && Mesa3D.nevoa === __antes.nevoa && [...Mesa3D.figuras.values()][0].grupo === __antes.figura`), '…sem recriar a mesa: o mesmo renderizador, a mesma folha, a mesma névoa, a mesma figura');
ok(await ana.js(`Mesa3D.cena3d.getObjectByName('areas') !== __antes.areas && Mesa3D.cena3d.children.filter(o=>o.name==='areas').length === 1`), '…só a camada das áreas foi refeita (e só uma existe)');
await ana.js(`window.__areas = Mesa3D.cena3d.getObjectByName('areas'); true`);
await cmd('Page.bringToFront');
await js(`(async()=>{const e=await T.gravado(); e.cenas[0].tokens.find(t=>t.id==='tv1').lin=4; await T.trocar(e);})()`);
await ana.frente();
await espera(800);
ok(await ana.js(`Mesa3D.cena3d.getObjectByName('areas') === __areas`), 'uma visão nova sem mudança nas áreas não refaz a camada');
await ana.js(`enviarMinhaArea(6, 6, 1.5)`);
ok(await aguardar(`(Mesa3D.areasInfo||[]).some(a => a.texto === 'Lyra · 1,5 m' && a.r === 1)`, ana.js), 'a jogadora muda o raio da dela (1,5 m): a mesa acompanha');

/* ---- 3. A área do Mestre na névoa: não vaza ---- */
await cmd('Page.bringToFront');
ok(!(await js(`Acoes.executar('marcarArea', { cenaId: Estado.cenas[0].id, x: 10, y: 3, raio: 3 }).erro || ''`)), 'o Mestre põe a área dele em (10, 3) — centro na névoa');
await js(`Mapa.render()`);
const idMestre = await js(`Estado.cenas[0].areas.find(a => a.dono === 'mestre').id`);
await ana.frente();
ok(await aguardar(`Conexao.visao.cena.areas.length === 1 && Conexao.visao.cena.areas[0].minha`, ana.js), 'jogadora: na visão, só a área dela');
ok(await aguardar(`(Mesa3D.areasInfo||[]).length === 1 && Mesa3D.areasInfo[0].minha`, ana.js), 'jogadora: na mesa 3D, só a dela');
{ const t = JSON.parse(await ana.js(`JSON.stringify(JSON.stringify(Conexao.visao))`)); const trecho = (k) => { const j = t.indexOf(k); return j < 0 ? 'nenhum' : t.slice(Math.max(0, j - 80), j + 60); };
  ok(t.indexOf(idMestre) === -1, 'nada da área escondida na visão (nem o id) — ' + trecho(idMestre));
  /* (o "dono" do próprio herói, em meuHeroi, é dela e vem desde antes) */
  ok(await ana.js(`JSON.stringify(Conexao.visao.cena.areas).indexOf('"dono"') === -1`), 'as áreas da visão não levam o "dono" (só "minha")'); }
ok(await ana.js(`(()=>{const ids=[]; Mesa3D.cena3d.traverse(o=>{ if (o.userData && o.userData.areaId) ids.push(o.userData.areaId); }); return ids.length===1 && !ids.includes(${JSON.stringify(idMestre)});})()`), 'nenhum objeto da área escondida na cena 3D');
ok(await ana.js(`document.querySelectorAll('.mapa-jogador svg .areas-planta > g').length === 1`), '…nem no 2D dela');
p = await px(ana.js, [[10, 3], [10.6, 3.4]]);
ok(escuro(p[0]) && escuro(p[1]), 'pixel: onde a área escondida estaria, só a névoa — ' + JSON.stringify(p));
await cmd('Page.bringToFront');
ok(await aguardar(`(Mesa3D.areasInfo||[]).some(a => a.id === ${JSON.stringify(idMestre)} && a.minha && !a.tracejada)`, js), 'Mestre: a área dele na mesa 3D dele, traço cheio (vê tudo)');
ok(await js(`(Mesa3D.areasInfo||[]).some(a => a.texto === 'Lyra · 1,5 m' && a.tracejada)`), 'Mestre: a da Lyra, tracejada');
ok(azul((await px(js, [[10, 3]]))[0]), 'pixel: na mesa do Mestre, o centro da área dele em (10, 3) é azul');
ok(await js(`Mesa3D.nevoaInfo.ligada === false`), 'Mestre: nenhuma névoa na mesa dele');

/* Revelada a região, a área aparece para a jogadora. */
ok(!(await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'revelar', celulas: ${fundo} }).erro || ''`)), 'o Mestre revela as colunas 8 a 11');
await ana.frente();
ok(await aguardar(`(Mesa3D.areasInfo||[]).length === 2 && Mesa3D.areasInfo.some(a => a.id === ${JSON.stringify(idMestre)} && a.tracejada)`, ana.js), 'revelada: a área do Mestre aparece na mesa da jogadora');
ok(azul((await px(ana.js, [[10, 3]]))[0]), 'pixel: agora o centro dela é azul para a jogadora');
await cmd('Page.bringToFront');
await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'esconder', celulas: ${fundo} })`);
await ana.frente();
ok(await aguardar(`(Mesa3D.areasInfo||[]).length === 1`, ana.js), 'escondida de novo: some da mesa da jogadora');

/* Apagar: some de todas as mesas. */
await cmd('Page.bringToFront');
await js(`Mapa.tirarArea(${JSON.stringify(idMestre)})`);
ok(await aguardar(`(Mesa3D.areasInfo||[]).length === 1 && !Mesa3D.areasInfo.some(a => a.id === ${JSON.stringify(idMestre)})`, js), 'o Mestre apaga a área dele: some da mesa dele');

/* ---- 4. Troca de cena ---- */
ok(!(await js(`Acoes.executar('salvarCena', { nome: 'Cripta', colunas: 10, linhas: 10 }).erro || ''`)), 'o Mestre cria a Cripta (toda escondida), que vira a cena em jogo');
await js(`Mapa.trocarCena(Estado.cenas[1].id)`);
await ana.frente();
ok(await aguardar(`Mesa3D.colunas === 10 && (Mesa3D.areasInfo||[]).length === 0 && !Mesa3D.cena3d.getObjectByName('areas')`, ana.js, 100), 'jogadora na Cripta: as áreas do Salão saem da mesa');
await cmd('Page.bringToFront');
ok(!(await js(`Acoes.executar('marcarArea', { cenaId: Estado.cenas[1].id, x: 5, y: 5, raio: 4.5 }).erro || ''`)), 'o Mestre marca uma área no meio da Cripta (escondida)');
await js(`Mapa.render()`);
ok(await aguardar(`(Mesa3D.areasInfo||[]).length === 1 && Mesa3D.colunas === 10`, js), 'Mestre: a área na mesa dele');
await ana.frente();
await espera(600);
ok(await ana.js(`(Mesa3D.areasInfo||[]).length === 0 && Conexao.visao.cena.areas.length === 0`), 'jogadora: nada (o centro está na névoa)');
await cmd('Page.bringToFront');
await js(`Acoes.executar('revelarTudo', { cenaId: Estado.cenas[1].id })`);
await ana.frente();
ok(await aguardar(`(Mesa3D.areasInfo||[]).length === 1 && Mesa3D.areasInfo[0].texto === 'Mestre · 4,5 m'`, ana.js), 'revelada a Cripta: a área aparece para a jogadora');
await cmd('Page.bringToFront');
await js(`Mapa.trocarCena(Estado.cenas[0].id)`);
await ana.frente();
ok(await aguardar(`Mesa3D.colunas === 12 && (Mesa3D.areasInfo||[]).length === 1 && Mesa3D.areasInfo[0].texto === 'Lyra · 1,5 m'`, ana.js, 100), 'de volta ao Salão: a área da Lyra volta à mesa, e a da Cripta sai');

/* ---- 5. O 2D continua igual ---- */
await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`!MesaJogador.em3D && Mesa3D.canvas.hidden && !document.querySelector('.mapa-jogador svg').hasAttribute('hidden')`, ana.js), 'jogadora: "Ver em 2D" mostra a planta');
ok(await ana.js(`document.querySelectorAll('.mapa-jogador svg .areas-planta > g').length === 1 && /Lyra · 1,5 m/.test(document.querySelector('.mapa-jogador svg .areas-planta').textContent)`), '…com a área dela desenhada, como sempre');
await cmd('Page.bringToFront');
await js(`document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`!Mapa.em3D && document.querySelectorAll('#quadro svg .areas-planta > g').length === 1`), 'Mestre: no 2D, a área da Lyra desenhada, como sempre');

/* ---- Console ---- */
const errosAna = await ana.js(`JSON.stringify(window.__errosConsole || ['a escuta sumiu'])`);
ok(errosAna === '[]', 'jogadora: nenhum erro no console — ' + errosAna);
const errosMestre = await js(`JSON.stringify(window.__errosConsole || ['a escuta sumiu'])`);
ok(errosMestre === '[]', 'Mestre: nenhum erro no console — ' + errosMestre);
console.log('     (aviso do ResizeObserver: jogadora ' + await ana.js(`window.__avisosResize`) + ', Mestre ' + await js(`window.__avisosResize`) + ')');

await ana.fechar();
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
