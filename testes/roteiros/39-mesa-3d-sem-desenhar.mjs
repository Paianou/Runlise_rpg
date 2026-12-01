/* A mesa em 3D pega a figura certa mesmo sem ter desenhado (mesa3d.js,
   ligarPonteiro).

   O PROBLEMA
   O Three.js só atualiza as matrizes de posição (matrixWorld) das
   figuras e da câmera quando desenha um quadro — e a mesa só desenha
   por requestAnimationFrame, que o navegador PARA numa aba em segundo
   plano. Se uma figura mudou de lugar (ou a câmera de ângulo) sem
   nenhum quadro desenhado, o raycast do clique procurava a figura no
   lugar antigo e o arrasto não começava. Era a falha intermitente do
   roteiro 38 ("Mestre arrasta no 3D"): a aba do Mestre ficava "hidden".

   O TESTE
   Em vez de depender do navegador esconder a aba (o que ele faz quando
   quer), o requestAnimationFrame vira uma FILA: os pedidos de quadro
   ficam guardados sem desenhar, como numa aba escondida, e são
   devolvidos no fim. Nesse meio-tempo a figura muda de célula e a
   câmera muda de ângulo; o arrasto com o mouse de verdade tem de pegar
   a figura onde ela está AGORA. Toda espera tem limite (aguardar: 8 s). */

/* ---- Mestre, uma cena e duas figuras ---- */
await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Teste sem desenhar'`);
await clicarENavegar(`document.getElementById('btnCriar').click()`);
await js(`const b=()=>document.getElementById('btnAvancar').click(); b(); document.getElementById('premissa').value='p'; document.getElementById('cenario').value='c'; b(); b(); b(); b();`);
await clicarENavegar(`document.getElementById('btnAvancar').click()`);
await ir('mapas.html');
await js(`document.querySelector('[data-acao="nova-cena"]').click()`);
await js(`document.getElementById('cenaNome').value='Galeria'; document.getElementById('cenaColunas').value='12'; document.getElementById('cenaLinhas').value='8'; document.getElementById('cenaLinhas').dispatchEvent(new Event('input')); document.getElementById('salvarCena').click()`);
await espera(300);
await js(`(async()=>{const e=await T.gravado(); e.cenas[0].tokens.push({id:'tg1',nome:'Guarda',inicial:'G',tipo:'inimigo',col:2,lin:2},{id:'tg2',nome:'Vigia',inicial:'V',tipo:'inimigo',col:9,lin:6}); await T.trocar(e);})()`);
ok(await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d"]')`), 'o botão "Ver em 3D" aparece');
await js(`if (!Mapa.em3D) document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`Mesa3D.figuras.size === 2 && [...Mesa3D.figuras.values()].every(f=>!!f.modelo)`, js, 100), 'duas figuras na mesa, com os modelos carregados');

/* Onde está, NA TELA, o ponto (x, z) da mesa — com as matrizes de
   AGORA (a câmera pode ter mudado sem desenhar). */
const naTela = async (x, z) => JSON.parse(await js(`(()=>{Mesa3D.camera.updateMatrixWorld(); const v=Mesa3D.camera.position.clone().set(${x},0.3,${z}); v.project(Mesa3D.camera); const c=document.querySelector('canvas.mesa-3d').getBoundingClientRect(); return JSON.stringify({x:c.left+(v.x+1)/2*c.width, y:c.top+(1-v.y)/2*c.height});})()`));
const arrastar = async (de, ate) => {
  const a = await naTela(de[0] + 0.5, de[1] + 0.5), m = await naTela((de[0] + ate[0]) / 2 + 0.5, (de[1] + ate[1]) / 2 + 0.5), b = await naTela(ate[0] + 0.5, ate[1] + 0.5);
  const mouse = (type, p, buttons) => cmd('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons, clickCount: 1 });
  await mouse('mouseMoved', a, 0); await mouse('mousePressed', a, 1); await mouse('mouseMoved', m, 1); await mouse('mouseMoved', b, 1); await mouse('mouseReleased', b, 0);
};

/* ---- "Segundo plano": nenhum quadro é desenhado ---- */
await js(`(()=>{ window.__rafDeVerdade = window.requestAnimationFrame; window.__filaDeQuadros = []; window.requestAnimationFrame = function (cb) { window.__filaDeQuadros.push(cb); return window.__filaDeQuadros.length; }; return true; })()`);

/* A Guarda muda de célula e a câmera vai para "De cima" — sem desenhar. */
ok(!(await js(`(()=>{ const r = Acoes.executar('moverToken', { cenaId: Estado.cenas[0].id, id: 'tg1', col: 6, lin: 3 }); Mapa.render(); return r.erro || ''; })()`)), 'a Guarda vai para (6, 3) — sem nenhum quadro desenhado');
ok(await aguardar(`Mesa3D.figuras.get('tg1').grupo.position.x === 6.5 && Mesa3D.figuras.get('tg1').grupo.position.z === 3.5`), '…a figura já está em (6, 3) nos dados da mesa');
await js(`Mesa3D.deCima()`);
ok(await js(`(()=>{const f=Mesa3D.figuras.get('tg1').grupo; return f.matrixWorld.elements[12] !== 6.5 || f.matrixWorld.elements[14] !== 3.5;})()`), 'a situação do problema: a matriz da figura ainda é a do último quadro (nada foi desenhado)');

/* O arrasto com o mouse de verdade, de onde a Guarda está agora. */
await arrastar([6, 3], [7, 4]);
ok(await aguardar(`T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.id==='tg1'); return t.col===7 && t.lin===4;})`), 'sem desenhar, o arrasto pega a Guarda na posição nova e o servidor grava (7, 4)');
ok(await js(`T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.id==='tg2'); return t.col===9 && t.lin===6;})`), '…e o Vigia, que não foi tocado, continua em (9, 6)');
ok(await js(`Mesa3D.arrasto === null && Mesa3D.controles.enabled === true`), '…e o arrasto terminou limpo (a câmera volta a responder)');

/* Clicar no vazio continua não pegando nada (a correção não "acha"
   figura onde não há). */
await arrastar([1, 6], [2, 6]);
await espera(400);
ok(await js(`T.gravado().then(e=>e.cenas[0].tokens.map(t=>t.id+':'+t.col+','+t.lin).sort().join())`) === 'tg1:7,4,tg2:9,6', 'arrastar uma célula vazia não move ninguém');

/* ---- Volta ao primeiro plano: os quadros guardados são desenhados ---- */
ok(await js(`(()=>{ const fila = window.__filaDeQuadros.splice(0); window.requestAnimationFrame = window.__rafDeVerdade; fila.forEach(function (cb) { window.requestAnimationFrame(cb); }); return true; })()`), 'os quadros guardados voltam a ser desenhados');
ok(await aguardar(`Mesa3D.quadroPedido === false`), 'a mesa desenhou o quadro pendente (não ficou presa)');
ok(await js(`(()=>{const f=Mesa3D.figuras.get('tg1').grupo; return Math.abs(f.matrixWorld.elements[12]-7.5)<1e-9 && Math.abs(f.matrixWorld.elements[14]-4.5)<1e-9;})()`), 'depois do desenho, a figura está em (7, 4) também na matriz');

/* E com a aba normal, desenhando, o arrasto continua como sempre. */
await arrastar([9, 6], [8, 6]);
ok(await aguardar(`T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.id==='tg2'); return t.col===8 && t.lin===6;})`), 'desenhando normalmente: arrastar o Vigia para (8, 6) funciona como antes');

await foto('39-sem-desenhar');
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
