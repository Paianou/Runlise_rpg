/* A ferramenta ÁREA na mesa 3D do Mestre (MESA3D.md, etapa C): com a
   ferramenta ligada, o botão esquerdo aponta na mesa (raycasting) — o
   centro, de meia em meia casa (numa figura, o centro dela), e arrastar
   dá o raio. Soltar deixa uma PRÉVIA, que não sai da tela do Mestre até
   Confirmar (a MESMA ação marcarArea do 2D, agora com nome opcional).
   Cancelar, Esc, trocar de ferramenta ou de vista desistem sem deixar a
   mesa presa.

   Tudo com o mouse de verdade (Input.dispatchMouseEvent), com a câmera
   de cima e girada/inclinada. Confere: prévia × gravado, 2D ↔ 3D,
   editar, apagar, nomes/raios/posições, figuras (clique numa figura não
   a pega; sem a ferramenta, arrastar figura e girar a câmera continuam),
   cancelamentos, permissões (a jogadora não marca área do Mestre nem
   escolhe nome), área na névoa (não vaza) e a névoa intacta. */

/* ---- Mestre, Ana (Lyra, maga) e o Salão (12 × 8) ---- */
await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Teste da área 3D'`);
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
const ESCUTA = `window.__errosConsole=[]; window.__avisosResize=0; (()=>{const o=console.error; console.error=function(){ window.__errosConsole.push([].map.call(arguments,String).join(' ')); return o.apply(console, arguments); };})(); window.addEventListener('error', e => { if (/ResizeObserver loop/.test(e.message)) window.__avisosResize++; else window.__errosConsole.push('erro: ' + e.message); });`;
await ana.js(ESCUTA);
/* "Reduzir movimento": sem o embalo do amortecimento, cada gesto de
   câmera termina quando o mouse para (sem janela, a mesa desenha poucos
   quadros por segundo). */
const MENOS = [{ name: 'prefers-reduced-motion', value: 'reduce' }];
await ana.emular(MENOS);

await cmd('Page.bringToFront');
await ir('mapas.html');
await js(ESCUTA);
await cmd('Emulation.setEmulatedMedia', { features: MENOS });
await js(`document.querySelector('[data-acao="nova-cena"]').click()`);
await js(`document.getElementById('cenaNome').value='Salão'; document.getElementById('cenaColunas').value='12'; document.getElementById('cenaLinhas').value='8'; document.getElementById('cenaLinhas').dispatchEvent(new Event('input')); document.getElementById('salvarCena').click()`);
await espera(300);
await js(`document.querySelector('[data-acao="trazer-grupo"]').click()`); await espera(400);
await js(`(async()=>{const e=await T.gravado(); const c=e.cenas[0]; c.tokens.push({id:'tv1',nome:'Esqueleto',inicial:'E',tipo:'inimigo',col:5,lin:2},{id:'tv2',nome:'Cultista',inicial:'C',tipo:'inimigo',col:9,lin:5}); c.tokens[0].col=1; c.tokens[0].lin=6; await T.trocar(e);})()`);
await espera(600);
const fundo = `Nevoa.paraTexto(Nevoa.forma(12, 8, { forma: 'retangulo', de: { col: 8, lin: 0 }, ate: { col: 11, lin: 7 } }))`;
ok(!(await js(`Acoes.executar('revelarTudo', { cenaId: Estado.cenas[0].id }).erro || ''`)), 'o Mestre revela o Salão…');
ok(!(await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'esconder', celulas: ${fundo} }).erro || ''`)), '…e esconde as colunas 8 a 11 (a névoa continua ligada)');
await js(`Mapa.render()`);
await espera(300);

/* ---- As mesas em 3D ---- */
await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d"]')`);
await js(`if (!Mapa.em3D) document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`!Mesa3D.canvas.hidden && Mesa3D.figuras.size === 3`, js, 100), 'Mestre: a mesa 3D, com as três figuras');
await ana.frente();
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(300);
await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d-jogador"]')`, ana.js);
await ana.js(`if (!MesaJogador.em3D) document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`!Mesa3D.canvas.hidden && Mesa3D.figuras.size === 2`, ana.js, 100), 'jogadora: a mesa 3D dela (Lyra e Esqueleto; o Cultista está na névoa)');
const nevoaAna = await ana.js(`JSON.stringify(Mesa3D.nevoaInfo)`);
await cmd('Page.bringToFront');

/* O mouse de verdade na mesa do Mestre: um ponto (x, y, z) da mesa vira
   um ponto da tela pela câmera de AGORA. */
const visivel = async () => { await js(`Mesa3D.canvas.scrollIntoView({block:'center'})`); await espera(100); };
const naTela = async (x, z, y) => JSON.parse(await js(`(()=>{const M=Mesa3D; M.camera.updateMatrixWorld(); const v=M.camera.position.clone().set(${x}, ${y || 0}, ${z}); v.project(M.camera); const c=M.canvas.getBoundingClientRect(); return JSON.stringify({x:c.left+(v.x+1)/2*c.width, y:c.top+(1-v.y)/2*c.height});})()`));
const mouse = (type, p, buttons) => cmd('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons, clickCount: 1 });
const clicar = async (x, z, y) => { await visivel(); const p = await naTela(x, z, y); await mouse('mouseMoved', p, 0); await mouse('mousePressed', p, 1); await mouse('mouseReleased', p, 0); await espera(200); };
const arrastar = async (de, ate) => {
  await visivel();
  const a = await naTela(de[0], de[1]), b = await naTela(ate[0], ate[1]);
  await mouse('mouseMoved', a, 0); await mouse('mousePressed', a, 1);
  for (let i = 1; i <= 8; i++) await mouse('mouseMoved', { x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }, 1);
  await mouse('mouseReleased', b, 0); await espera(250);
};
const ferramenta = (id) => js(`document.querySelector('[data-acao="ferramenta"][data-valor="${id}"]').click()`);
const campo = (id, valor) => js(`(()=>{const e=document.getElementById(${JSON.stringify(id)}); e.value=${JSON.stringify(String(valor))}; e.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
const gravada = async () => JSON.parse(await js(`T.gravado().then(e=>JSON.stringify((e.cenas[0].areas||[]).find(a=>a.dono==='mestre')||null))`));
const previa = async () => JSON.parse(await js(`JSON.stringify(Mapa.previa3D)`));
const textoDaPrevia = () => js(`(Mesa3D.areasInfo||[]).filter(a=>a.id==='previa').map(a=>a.texto).join()`);

/* ---- 1. Ligar e desligar a ferramenta ---- */
await js(`Mesa3D.deCima()`);
ok(await js(`!Mesa3D.opcoes.apontar && Mesa3D.canvas.style.cursor === ''`), 'ferramenta Mover: a mesa não está apontando');
await ferramenta('area');
ok(await aguardar(`!!Mesa3D.opcoes.apontar && Mesa3D.canvas.style.cursor === 'crosshair' && !!document.getElementById('nomeArea')`), 'ferramenta Área: a mesa aponta (cursor em cruz), com os campos de raio e nome');
await ferramenta('mover');
ok(await aguardar(`!Mesa3D.opcoes.apontar && Mesa3D.canvas.style.cursor === ''`), 'de volta a Mover: desligada');

/* ---- 2. Criar no 3D (de cima): prévia, depois Confirmar ---- */
await ferramenta('area');
await campo('raioArea', 6);
await campo('nomeArea', 'Bola de Fogo');
await clicar(3.3, 4.2);
let pv = await previa();
ok(!!pv && pv.x === 3.5 && pv.y === 4 && pv.raio === 6 && pv.nome === 'Bola de Fogo', 'um clique em (3,3; 4,2): a prévia no centro (3,5; 4) — de meia em meia casa —, raio do campo, o nome — ' + JSON.stringify(pv));
ok(await textoDaPrevia() === 'Bola de Fogo · 6 m', 'a prévia aparece na mesa 3D ("Bola de Fogo · 6 m")');
ok(await js(`/Prévia: Bola de Fogo · 6 m/.test(document.querySelector('.previa-area').textContent) && !!document.querySelector('[data-acao="confirmar-area"]') && !!document.querySelector('[data-acao="cancelar-area"]')`), 'o painel mostra a prévia, com Confirmar e Cancelar');
ok((await gravada()) === null, 'a prévia NÃO foi gravada');
await ana.frente(); await espera(500);
ok(await ana.js(`Conexao.visao.cena.areas.length === 0 && (Mesa3D.areasInfo||[]).length === 0`), '…nem chegou à jogadora');
await cmd('Page.bringToFront');
await js(`document.querySelector('[data-acao="confirmar-area"]').click()`);
let g = await gravada();
ok(!!g && g.x === 3.5 && g.y === 4 && g.raio === 6 && g.nome === 'Bola de Fogo', 'Confirmar: gravada no servidor (a ação marcarArea) — ' + JSON.stringify(g));
ok(await js(`Mapa.previa3D === null && (Mesa3D.areasInfo||[]).some(a => a.texto === 'Bola de Fogo · 6 m' && a.minha && a.id !== 'previa')`), 'a prévia vira a área gravada na mesa do Mestre (traço cheio)');
await ana.frente();
ok(await aguardar(`(Mesa3D.areasInfo||[]).some(a => a.texto === 'Bola de Fogo · 6 m' && a.x === 3.5 && a.y === 4 && a.tracejada)`, ana.js), 'jogadora: a área aparece na mesa 3D dela, com o nome e o raio, tracejada');
ok(await ana.js(`/Bola de Fogo · 6 m/.test(document.querySelector('.mapa-jogador svg .areas-planta').textContent)`), 'jogadora: e no 2D dela (a planta, montada por baixo)');
await cmd('Page.bringToFront');

/* ---- 3. Câmera girada e inclinada: arrastar dá o raio ---- */
const GIRAR = `(()=>{const M=Mesa3D, t=M.controles.target; t.set(M.colunas/2,0,M.linhas/2); const d=14, pol=50*Math.PI/180, az=135*Math.PI/180;
  M.camera.position.set(t.x+d*Math.sin(pol)*Math.sin(az), d*Math.cos(pol), t.z+d*Math.sin(pol)*Math.cos(az)); M.camera.lookAt(t); M.controles.update(); M.pedirQuadro(); return true;})()`;
await js(GIRAR);
ok(await js(`(()=>{const o=Mesa3D.camera.position.clone().sub(Mesa3D.controles.target); return Math.abs(Math.acos(o.y/o.length())*180/Math.PI-50)<1 && Math.abs(Math.atan2(o.x,o.z)*180/Math.PI-135)<1;})()`), 'câmera girada (135°) e inclinada (50°)');
await arrastar([6.5, 4.5], [9.5, 4.5]);
pv = await previa();
ok(!!pv && pv.x === 6.5 && pv.y === 4.5 && pv.raio === 4.5, 'arrastar de (6,5; 4,5) até 3 casas: prévia em (6,5; 4,5), raio 4,5 m — ' + JSON.stringify(pv));
ok(await js(`document.getElementById('raioArea').value === '4.5'`), 'o campo do raio acompanha o arrasto');
ok(await js(`Mesa3D.controles.enabled === true && !Mesa3D.apontando`), 'soltou: a câmera volta a responder');
await js(`(()=>{const e=document.getElementById('nomeArea'); e.focus(); e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); return true;})()`);
g = await gravada();
ok(!!g && g.x === 6.5 && g.y === 4.5 && g.raio === 4.5 && g.nome === 'Bola de Fogo', 'Enter no nome confirma: a área do Mestre MUDA (continua uma só) — ' + JSON.stringify(g));
ok(await js(`T.gravado().then(e=>e.cenas[0].areas.filter(a=>a.dono==='mestre').length===1)`), 'uma área do Mestre só, como antes');

/* ---- 4. Clique numa figura: o centro dela; a figura não é pega ---- */
await js(`Mesa3D.deCima()`);
await clicar(5.5, 2.5, 0.05);
pv = await previa();
ok(!!pv && pv.x === 5.5 && pv.y === 2.5, 'clicar no Esqueleto: a prévia no centro da figura (5,5; 2,5) — ' + JSON.stringify(pv));
ok(await js(`T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.id==='tv1'); return t.col===5 && t.lin===2;}) .then(ok => ok && !Mapa.selecionado)`), '…e o Esqueleto não se moveu nem foi selecionado');
await js(GIRAR);
await clicar(5.5, 2.5, 0.05);
pv = await previa();
ok(!!pv && pv.x === 5.5 && pv.y === 2.5, 'com a câmera girada e inclinada também: o centro da figura (o raio até o chão passaria atrás dela)');

/* ---- 5. Cancelar ---- */
await js(`document.querySelector('[data-acao="cancelar-area"]').click()`);
g = await gravada();
ok(await js(`Mapa.previa3D === null && !(Mesa3D.areasInfo||[]).some(a=>a.id==='previa')`) && g.x === 6.5 && g.raio === 4.5, 'Cancelar: a prévia some; a área gravada continua a de antes');
await clicar(2.5, 2.5);
ok(!!(await previa()), 'outra prévia…');
await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
ok(await js(`Mapa.previa3D === null && Mesa3D.controles.enabled === true && !Mesa3D.apontando`), '…Esc: desiste, a mesa não fica presa');
/* No meio do gesto (botão apertado), troca de ferramenta. */
await visivel();
const meio = await naTela(4.5, 6.5);
await mouse('mouseMoved', meio, 0); await mouse('mousePressed', meio, 1);
ok(await js(`!!Mesa3D.apontando && Mesa3D.controles.enabled === false && !!Mapa.previa3D`), 'botão apertado: a mesa está apontando (a câmera fica parada)');
await ferramenta('mover');
ok(await js(`Mapa.previa3D === null && !Mesa3D.apontando && Mesa3D.controles.enabled === true`), 'trocar para Mover no meio do gesto: termina o gesto e devolve a câmera');
await mouse('mouseReleased', meio, 0); await espera(200);
g = await gravada();
ok(g.x === 6.5 && g.raio === 4.5, '…e soltar o botão depois não grava nada');
await ferramenta('area');
await clicar(-1.5, 4);
ok((await previa()) === null, 'clicar FORA da grade (no tampo): nenhuma prévia');
await clicar(4.5, 6.5);
ok(!!(await previa()), 'prévia de novo…');
await js(`document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`!Mapa.em3D && Mapa.previa3D === null`), '…"Ver em 2D" desiste dela');
await js(`document.querySelector('[data-acao="ver-3d"]').click()`);
await aguardar(`Mapa.em3D && !Mesa3D.canvas.hidden`);

/* ---- 6. Sem a ferramenta: figuras e câmera como sempre ---- */
await ferramenta('mover');
await js(`Mesa3D.deCima()`);
await arrastar([5.5, 2.5], [6.5, 2.5]);
ok(await aguardar(`T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.id==='tv1'); return t.col===6 && t.lin===2;})`), 'Mover: arrastar o Esqueleto no 3D continua movendo (6, 2)');
ok((await previa()) === null && (await gravada()).x === 6.5, '…sem criar área');
{
  const antes = await js(`Mesa3D.camera.position.toArray().join()`);
  await visivel();
  const r = JSON.parse(await js(`JSON.stringify(Mesa3D.canvas.getBoundingClientRect())`));
  const p = { x: r.left + 15, y: r.top + r.height / 2 };
  await mouse('mouseMoved', p, 0); await mouse('mousePressed', p, 1);
  for (let i = 1; i <= 6; i++) await mouse('mouseMoved', { x: p.x + 20 * i, y: p.y }, 1);
  await mouse('mouseReleased', { x: p.x + 120, y: p.y }, 0); await espera(300);
  ok(await js(`Mesa3D.camera.position.toArray().join()`) !== antes, 'Mover: arrastar o fundo continua girando a câmera');
}

/* ---- 7. Criar no 2D e ver no 3D (e o nome no 2D) ---- */
await js(`document.querySelector('[data-acao="ver-3d"]').click()`);
await aguardar(`!Mapa.em3D`);
await ferramenta('area');
await campo('nomeArea', 'Raio Gélido');
await campo('raioArea', 3);
{
  const p = JSON.parse(await js(`(()=>{const s=document.querySelector('#quadro > svg'); s.scrollIntoView({block:'center'}); const pt=s.createSVGPoint(); pt.x=2*CELULA; pt.y=2*CELULA; const q=pt.matrixTransform(s.getScreenCTM()); return JSON.stringify({x:q.x, y:q.y});})()`));
  await espera(100);
  await mouse('mouseMoved', p, 0); await mouse('mousePressed', p, 1); await mouse('mouseReleased', p, 0); await espera(300);
}
g = await gravada();
ok(!!g && g.x === 2 && g.y === 2 && g.raio === 3 && g.nome === 'Raio Gélido', 'no 2D, a ferramenta de sempre (clicar grava) agora leva o nome: "Raio Gélido", (2, 2), 3 m — ' + JSON.stringify(g));
ok(await js(`/Raio Gélido · 3 m/.test(document.querySelector('#quadro > svg .areas-planta').textContent)`), 'o 2D do Mestre mostra "Raio Gélido · 3 m"');
await js(`document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`Mapa.em3D && (Mesa3D.areasInfo||[]).some(a => a.texto === 'Raio Gélido · 3 m' && a.x === 2 && a.y === 2 && a.minha)`), '…e a mesa 3D dele também');
await ana.frente();
ok(await aguardar(`(Mesa3D.areasInfo||[]).some(a => a.texto === 'Raio Gélido · 3 m' && a.x === 2 && a.y === 2) && !(Mesa3D.areasInfo||[]).some(a => /Bola de Fogo/.test(a.texto))`, ana.js), 'jogadora: a área nova na mesa 3D dela (a velha saiu — é a mesma área do Mestre)');
await cmd('Page.bringToFront');

/* ---- 8. Editar e apagar ---- */
ok(await aguardar(`!!document.querySelector('[data-acao="editar-area"]')`), '"Editar a minha" aparece (o Mestre tem uma área)');
await js(`document.querySelector('[data-acao="editar-area"]').click()`);
pv = await previa();
ok(!!pv && pv.x === 2 && pv.y === 2 && pv.raio === 3 && pv.nome === 'Raio Gélido' && await js(`document.getElementById('nomeArea').value === 'Raio Gélido'`), 'Editar: a área vira a prévia (mesmo centro, raio e nome)');
await campo('raioArea', 9);
await campo('nomeArea', 'Cone de Frio');
ok(await textoDaPrevia() === 'Cone de Frio · 9 m', 'mudar raio e nome muda a prévia na hora');
ok((await gravada()).nome === 'Raio Gélido', '…sem gravar ainda');
await js(`document.querySelector('[data-acao="confirmar-area"]').click()`);
g = await gravada();
ok(g.x === 2 && g.y === 2 && g.raio === 9 && g.nome === 'Cone de Frio', 'Confirmar: "Cone de Frio", 9 m, no mesmo centro');
await campo('nomeArea', '');
await clicar(4, 4);
await js(`document.querySelector('[data-acao="confirmar-area"]').click()`);
ok((await gravada()).nome === 'Mestre', 'nome vazio: "Mestre", como sempre');
/* A Ana marca a dela; o Mestre apaga as duas pelo ×. */
await ana.frente();
await ana.js(`enviarMinhaArea(1.5, 6.5, 3)`);
await cmd('Page.bringToFront');
ok(await aguardar(`(Mesa3D.areasInfo||[]).length === 2 && document.querySelectorAll('[data-acao="tirar-area"]').length === 2`), 'o Mestre vê as duas áreas (a dele e a da Lyra), cada uma com o ×');
const idMestre = (await gravada()).id;
await js(`document.querySelector('[data-acao="tirar-area"][data-id="${idMestre}"]').click()`);
ok(await aguardar(`(Mesa3D.areasInfo||[]).length === 1 && Mesa3D.areasInfo[0].texto === 'Lyra · 3 m'`), 'apagar a do Mestre: some da mesa 3D dele');
await ana.frente();
ok(await aguardar(`(Mesa3D.areasInfo||[]).length === 1 && Mesa3D.areasInfo[0].minha`, ana.js), '…e da mesa da jogadora');
await cmd('Page.bringToFront');
await js(`document.querySelector('[data-acao="tirar-area"]').click()`);
ok(await aguardar(`(Mesa3D.areasInfo||[]).length === 0`), 'o Mestre apaga a da Lyra também');
await ana.frente();
ok(await aguardar(`(Mesa3D.areasInfo||[]).length === 0 && document.querySelectorAll('.mapa-jogador svg .areas-planta > g').length === 0`, ana.js), '…e ela some do 3D e do 2D da jogadora');
await cmd('Page.bringToFront');

/* ---- 9. Na névoa: o Mestre vê, a jogadora não recebe nada ---- */
await campo('nomeArea', 'Armadilha Secreta');
await campo('raioArea', 3);
await clicar(10, 3);
await js(`document.querySelector('[data-acao="confirmar-area"]').click()`);
g = await gravada();
ok(!!g && g.x === 10 && g.y === 3 && g.nome === 'Armadilha Secreta', 'o Mestre marca "Armadilha Secreta" em (10, 3) — na névoa dos jogadores');
ok(await js(`(Mesa3D.areasInfo||[]).some(a => a.texto === 'Armadilha Secreta · 3 m')`), 'o Mestre a vê na mesa dele');
await ana.frente();
await espera(800);
ok(await ana.js(`(()=>{const t=JSON.stringify(Conexao.visao); return t.indexOf('Armadilha')===-1 && t.indexOf(${JSON.stringify(g.id)})===-1;})()`), 'jogadora: nada dela na visão (nem o nome, nem o id)');
ok(await ana.js(`(Mesa3D.areasInfo||[]).length === 0 && document.querySelectorAll('.mapa-jogador svg .areas-planta > g').length === 0`), 'jogadora: nada no 3D nem no 2D');
ok(await ana.js(`(()=>{let n=0; Mesa3D.cena3d.traverse(o=>{ if (o.userData && o.userData.areaId) n++; }); return n===0;})()`), 'jogadora: nenhum objeto de área na cena 3D');
ok(await ana.js(`JSON.stringify(Mesa3D.nevoaInfo)`) === nevoaAna, 'a névoa da jogadora continua a mesma');
await cmd('Page.bringToFront');
await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'revelar', celulas: ${fundo} })`);
await ana.frente();
ok(await aguardar(`(Mesa3D.areasInfo||[]).some(a => a.texto === 'Armadilha Secreta · 3 m')`, ana.js), 'revelado: a área aparece para a jogadora, com o nome');
await cmd('Page.bringToFront');
await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'esconder', celulas: ${fundo} })`);
await ana.frente();
ok(await aguardar(`(Mesa3D.areasInfo||[]).length === 0`, ana.js), 'escondido de novo: some');

/* ---- 10. Permissões: a jogadora ---- */
ok(await ana.js(`!Mesa3D.opcoes.apontar && !document.querySelector('[data-acao="confirmar-area"]') && !document.getElementById('nomeArea')`), 'a mesa da jogadora não aponta e não tem a ferramenta do Mestre');
const pedir = (evento, nome, dados) => ana.js(`new Promise((ok)=>{ const t=setTimeout(()=>ok({erro:'sem resposta em 5 s'}),5000); Conexao.socket.emit(${JSON.stringify(evento)}, {nome:${JSON.stringify(nome)}, dados:${dados}}, (r)=>{clearTimeout(t); ok(r||{});}); })`);
const cenaId = await js(`Estado.cenas[0].id`);
for (const [nome, dados] of [['marcarArea', `{cenaId:'${cenaId}', x:1, y:1, raio:3, nome:'Hack'}`], ['tirarArea', `{cenaId:'${cenaId}', id:'${g.id}'}`], ['limparAreas', `{cenaId:'${cenaId}'}`]]) {
  const r = await pedir('acao', nome, dados);
  ok(!!(r && r.erro), `a jogadora pede "${nome}" pelo canal do Mestre: recusado — ` + JSON.stringify(r));
}
const r2 = await pedir('acaoJogador', 'marcarArea', `{cenaId:'${cenaId}', x:1, y:1, raio:3, nome:'Hack'}`);
ok(!!(r2 && r2.erro), 'e pelo canal de jogador: recusado — ' + JSON.stringify(r2));
await ana.js(`Conexao.acaoJogador('marcarMinhaArea', { x: 1.5, y: 1.5, raio: 3, nome: 'Hack' })`);
await espera(600);
ok(await js(`T.gravado().then(e=>{const a=e.cenas[0].areas; const m=a.find(x=>x.dono==='mestre'); const l=a.find(x=>x.dono!=='mestre'); return a.length===2 && m.id===${JSON.stringify(g.id)} && m.nome==='Armadilha Secreta' && l && l.nome==='Lyra' && !a.some(x=>x.nome==='Hack');})`), 'nada mudou na área do Mestre; a área da jogadora leva o nome do herói ("Hack" ignorado)');

/* ---- Console ---- */
const errosAna = await ana.js(`JSON.stringify(window.__errosConsole || ['a escuta sumiu'])`);
ok(errosAna === '[]', 'jogadora: nenhum erro no console — ' + errosAna);
const errosMestre = await js(`JSON.stringify(window.__errosConsole || ['a escuta sumiu'])`);
ok(errosMestre === '[]', 'Mestre: nenhum erro no console — ' + errosMestre);

await ana.fechar();
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
