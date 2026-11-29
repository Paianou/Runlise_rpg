/* A mesa em 3D (MESA3D.md, fases 5 e 6): as figuras em pé, o Mestre
   arrasta e gira qualquer uma, o jogador só a dele — e só na vez dele,
   no combate. Tudo pela mesma ação de sempre, conferida pelo servidor. */

/* ---- Mestre, Ana (Lyra, maga) e uma cena com dois inimigos ---- */
await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Teste 3D'`);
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

await cmd('Page.bringToFront');
await ir('mapas.html');
await js(`document.querySelector('[data-acao="nova-cena"]').click()`);
await js(`document.getElementById('cenaNome').value='Salão'; document.getElementById('cenaColunas').value='12'; document.getElementById('cenaLinhas').value='8'; document.getElementById('cenaLinhas').dispatchEvent(new Event('input')); document.getElementById('salvarCena').click()`);
await espera(300);
await js(`document.querySelector('[data-acao="trazer-grupo"]').click()`); await espera(400);
await js(`(async()=>{const e=await T.gravado(); const c=e.cenas[0]; c.tokens.push({id:'tv1',nome:'Esqueleto',inicial:'E',tipo:'inimigo',col:8,lin:3},{id:'tv2',nome:'Cultista',inicial:'C',tipo:'inimigo',col:9,lin:5}); c.tokens[0].col=3; c.tokens[0].lin=4; await T.trocar(e);})()`);
await espera(600);

/* ---- Mestre: as figuras, arrastar, girar, trocar ---- */
ok(await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d"]')`), 'Mestre: o botão "Ver em 3D" aparece');
await js(`if (!Mapa.em3D) document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`Mesa3D.figuras.size === 3 && [...Mesa3D.figuras.values()].every(f=>!!f.modelo)`, js, 100), 'três figuras na mesa, cada uma com o seu modelo');
ok(await js(`[...Mesa3D.figuras.values()].map(f=>f.arquivo).sort().join()`) === 'figuras/esqueleto-mago.glb,figuras/esqueleto.glb,figuras/mago.glb', 'sugestões: Maga → mago, Esqueleto → esqueleto, Cultista → esqueleto mago');

/* Um ponto da mesa (x, z) na tela, pela câmera da página. */
const naTela = (quem) => async (x, z) => JSON.parse(await quem(`(()=>{const v=Mesa3D.camera.position.clone().set(${x},0.3,${z}); v.project(Mesa3D.camera); const c=document.querySelector('canvas.mesa-3d').getBoundingClientRect(); return JSON.stringify({x:c.left+(v.x+1)/2*c.width, y:c.top+(1-v.y)/2*c.height});})()`));
const arrastar = async (c, quem, de, ate) => {
  const tela = naTela(quem);
  const a = await tela(de[0] + 0.5, de[1] + 0.5), m = await tela((de[0] + ate[0]) / 2 + 0.5, (de[1] + ate[1]) / 2 + 0.5), b = await tela(ate[0] + 0.5, ate[1] + 0.5);
  const mouse = (type, p, buttons) => c('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons, clickCount: 1 });
  await mouse('mouseMoved', a, 0); await mouse('mousePressed', a, 1); await mouse('mouseMoved', m, 1); await mouse('mouseMoved', b, 1); await mouse('mouseReleased', b, 0);
};
await arrastar(cmd, js, [3, 4], [5, 4]);
ok(await aguardar(`T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.nome==='Lyra'); return t.col===5 && t.lin===4;})`), 'Mestre arrasta no 3D: o servidor grava a Lyra em (5, 4)');
await js(`document.querySelector('[data-acao="girar-direita"]').click()`); await espera(300);
ok(await js(`T.gravado().then(e=>e.cenas[0].tokens.find(x=>x.nome==='Lyra').direcao===1)`), 'girar à direita (painel): direção 1');
ok(await js(`Acoes.executar('definirFigura', {cenaId: Estado.cenas[0].id, id: 'tv1', modelo: 'dragao'}).erro`) === 'Essa figura não está no catálogo.', 'figura fora do catálogo: recusada');

/* ---- Jogadora: a aba Mesa em 3D ---- */
await ana.frente();
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(300);
ok(await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d-jogador"]')`, ana.js), 'Jogadora: o botão "Ver em 3D" na aba Mesa');
await ana.js(`if (!MesaJogador.em3D) document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`Mesa3D.figuras.size === 3 && [...Mesa3D.figuras.values()].every(f=>!!f.modelo)`, ana.js, 100), 'a jogadora vê as três figuras');
ok(await ana.js(`[...Mesa3D.figuras.values()].find(f=>f.texto==='Lyra').arquivo === 'figuras/mago.glb'`), '…a Lyra como mago (o servidor resolve a sugestão; o heroiId não vem)');
ok(await ana.js(`Conexao.visao.cena.tokens.every(t=>t.heroiId===undefined)`), 'nenhum heroiId na visão da jogadora');

/* Fora do combate ela anda: arrastar a própria figura */
await arrastar(ana.cmd, ana.js, [5, 4], [6, 5]);
ok(await aguardar(`T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.nome==='Lyra'); return t.col===6 && t.lin===5;})`, ana.js), 'a jogadora arrasta a Lyra no 3D: (6, 5) no servidor');
/* A figura de outro não se pega */
await arrastar(ana.cmd, ana.js, [8, 3], [8, 6]);
await espera(500);
ok(await ana.js(`T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.id==='tv1'); return t.col===8 && t.lin===3;})`), '…e o esqueleto não sai do lugar: só a própria figura se arrasta');
/* Girar a própria (botão direito) */
const lyra = await naTela(ana.js)(6.5, 5.5);
await ana.cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: lyra.x, y: lyra.y, button: 'right', buttons: 2, clickCount: 1 });
await ana.cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: lyra.x, y: lyra.y, button: 'right', buttons: 0, clickCount: 1 });
ok(await aguardar(`T.gravado().then(e=>e.cenas[0].tokens.find(x=>x.nome==='Lyra').direcao===2)`, ana.js), 'botão direito na própria figura: gira (direção 1 → 2)');

/* No combate, fora da vez: não anda nem gira */
await ana.js(`(async()=>{const e=await T.gravado(); e.combate={ativo:true,rodada:1,encontro:'',registro:[],combatentes:[{id:'c1',nome:'Esqueleto',tipo:'inimigo',pv:13,pvMax:13,ca:13,iniciativa:18,agiu:false,condicoes:[]},{id:'c2',heroiId:e.herois[0].id,nome:'Lyra',tipo:'heroi',pv:6,pvMax:6,ca:12,iniciativa:9,agiu:false,condicoes:[]}]}; await T.trocar(e);})()`);
ok(await aguardar(`/sua vez/.test(document.querySelector('.legenda-mapa-jogador').textContent) || /Arraste para girar a mesa/.test(document.querySelector('.legenda-mapa-jogador').textContent)`, ana.js), 'na vez do esqueleto, a legenda não oferece andar');
await arrastar(ana.cmd, ana.js, [6, 5], [7, 5]);
await espera(500);
ok(await ana.js(`T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.nome==='Lyra'); return t.col===6 && t.lin===5;})`), 'fora da vez, arrastar não move a Lyra');
await ana.js(`Conexao.acaoJogador('virarMinhaFigura', { passo: 1 })`); await espera(500);
ok(await ana.js(`T.gravado().then(e=>e.cenas[0].tokens.find(x=>x.nome==='Lyra').direcao===2)`), 'pedir para girar fora da vez, direto ao servidor: recusado (a direção continua 2)');

await ana.foto('38-jogadora-3d');
/* O Mestre vê tudo o que a jogadora fez */
await cmd('Page.bringToFront');
ok(await aguardar(`(()=>{const t=Estado.cenas[0].tokens.find(x=>x.nome==='Lyra'); return t.col===6 && t.lin===5 && t.direcao===2;})()`), 'o Mestre vê a Lyra em (6, 5), virada para a direção 2, sem recarregar');

/* Ver em 2D, nas duas telas */
await js(`document.querySelector('[data-acao="ver-3d"]').click()`); await espera(300);
ok(await js(`!document.querySelector('.quadro-mapa > svg').hasAttribute('hidden') && document.querySelectorAll('.quadro-mapa > svg .token-mapa').length===3`), 'Mestre, Ver em 2D: as três peças na planta');
await ana.frente();
await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`); await espera(300);
ok(await ana.js(`!document.querySelector('.mapa-jogador > svg').hasAttribute('hidden')`), 'jogadora, Ver em 2D: a planta volta');

await ana.fechar();
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
