/* A mesa em 3D, acabamento (MESA3D.md, fase 8): o jogador abre a mesa
   já enquadrada; no celular gira a figura pelos botões e anda com o dedo;
   "reduzir movimento" tira a inércia da câmera. */

/* ---- Mestre, Ana e uma cena 12 × 8 ---- */
await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Teste Acabamento'`);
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
/* A cena nova nasce com a Névoa de Guerra ligada e toda escondida
   (decisão A do MESA3D.md). Este roteiro é sobre as figuras, não sobre a
   névoa: ela é desligada SÓ nesta cena de teste, pela mesma ação do
   Mestre (como no 26). A névoa na mesa 3D tem roteiros próprios (42, 46). */
ok(!(await js(`Acoes.executar('ligarNevoa', { cenaId: Estado.cenas[0].id, ativa: false }).erro || ''`)) && await js(`Estado.cenas[0].nevoa.ativa === false`) && await aguardar(`T.gravado().then(e=>!!e.cenas[0].nevoa && e.cenas[0].nevoa.ativa===false)`), 'cena de teste sem névoa (o assunto aqui são as figuras)');
await js(`document.querySelector('[data-acao="trazer-grupo"]').click()`); await espera(300);
await js(`(async()=>{const e=await T.gravado(); const c=e.cenas[0]; c.paredes=[[0,0,12,1],[0,7,12,1],[0,1,1,6],[11,1,1,6],[5,3,1,3]]; c.tokens.push({id:'tv1',nome:'Esqueleto',inicial:'E',tipo:'inimigo',col:8,lin:3}); c.tokens[0].col=3; c.tokens[0].lin=4; await T.trocar(e);})()`);
await espera(500);

/* Quanto da largura do quadro a mesa (a grade) ocupa, pela câmera. */
const ocupacao = (quem) => quem(`(()=>{const c=document.querySelector('canvas.mesa-3d').getBoundingClientRect(); const xs=[[0,0],[12,0],[0,8],[12,8]].map(p=>{const v=Mesa3D.camera.position.clone().set(p[0],0,p[1]); v.project(Mesa3D.camera); return (v.x+1)/2;}); return Math.max(...xs)-Math.min(...xs);})()`);

/* ---- Mestre: sem figura selecionada, sem botões de girar ---- */
await js(`if (!Mapa.em3D) document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`!!window.Mesa3D && Mesa3D.figuras.size === 2 && [...Mesa3D.figuras.values()].every(f=>!!f.modelo)`, js, 100), 'Mestre: a mesa em 3D com as duas figuras');
ok(await js(`Mesa3D.botoesGirar.every(b=>b.hidden)`), 'nenhuma figura selecionada: os botões de girar não aparecem');
await js(`Mapa.selecionado='tv1'; Mapa.render()`); await espera(200);
ok(await js(`Mesa3D.botoesGirar.every(b=>!b.hidden)`), 'figura selecionada: "Girar à esquerda / à direita" aparecem na barra do 3D');
await js(`Mesa3D.botoesGirar[1].click()`);
ok(await aguardar(`T.gravado().then(e=>e.cenas[0].tokens.find(t=>t.id==='tv1').direcao===1)`), 'Girar à direita (botão do 3D): direção 1 no servidor');
const ocupaMestre = await ocupacao(js);
ok(ocupaMestre > 0.55 && ocupaMestre < 1, 'Mestre: enquadrada, a mesa ocupa ' + Math.round(ocupaMestre * 100) + '% da largura');
await js(`Mapa.selecionado=null; Mapa.render()`); await espera(300);
await foto('40-mestre-3d');

/* ---- Jogadora: a aba Mesa abre enquadrada (o erro da fase 6) ---- */
await ana.frente();
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(300);
ok(await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d-jogador"]')`, ana.js), 'jogadora: "Ver em 3D"');
await ana.js(`if (!MesaJogador.em3D) document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`Mesa3D.figuras.size === 2 && [...Mesa3D.figuras.values()].every(f=>!!f.modelo)`, ana.js, 100), 'ela vê as duas figuras');
await espera(300);
const ocupaAna = await ocupacao(ana.js);
ok(ocupaAna > 0.55 && ocupaAna < 1, 'jogadora: a mesa abre enquadrada, ocupando ' + Math.round(ocupaAna * 100) + '% da largura (antes: uns 20%)');
ok(await ana.js(`Mesa3D.botoesGirar.every(b=>!b.hidden)`), 'a figura dela está selecionada: os botões de girar aparecem');
await ana.foto('40-jogadora-3d');

/* ---- Reduzir movimento: a câmera sem inércia, na hora ---- */
ok(await ana.js(`Mesa3D.controles.enableDamping === true`), 'normal: a câmera desliza um pouco depois de soltar (inércia)');
await ana.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
ok(await aguardar(`Mesa3D.controles.enableDamping === false`, ana.js), '"reduzir movimento" no sistema: a inércia some, sem recarregar a página');
await ana.cmd('Emulation.setEmulatedMedia', { features: [] });

/* ---- Celular: 400 px, toque ---- */
await ana.cmd('Emulation.setDeviceMetricsOverride', { width: 400, height: 860, deviceScaleFactor: 2, mobile: true });
await ana.cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
await espera(600);
ok(await ana.js(`(()=>{const c=document.querySelector('canvas.mesa-3d').getBoundingClientRect(); const b=document.querySelector('.controles-3d').getBoundingClientRect(); return c.width <= 400 && b.left >= c.left && b.right <= c.right + 1 && b.top >= c.top;})()`), 'celular: o quadro cabe na tela e os 4 botões ficam dentro dele');
await ana.js(`Mesa3D.enquadrar()`); await espera(200);
const tocar = async (tipo, p) => ana.cmd('Input.dispatchTouchEvent', { type: tipo, touchPoints: tipo === 'touchEnd' ? [] : [{ x: p.x, y: p.y }] });
const naTela = async (x, z) => JSON.parse(await ana.js(`(()=>{const v=Mesa3D.camera.position.clone().set(${x},0.3,${z}); v.project(Mesa3D.camera); const c=document.querySelector('canvas.mesa-3d').getBoundingClientRect(); return JSON.stringify({x:c.left+(v.x+1)/2*c.width, y:c.top+(1-v.y)/2*c.height});})()`));
const de = await naTela(3.5, 4.5), meio = await naTela(3.5, 5.5), ate = await naTela(3.5, 6.5);
await tocar('touchStart', de); await tocar('touchMove', meio); await tocar('touchMove', ate); await tocar('touchEnd', ate);
ok(await aguardar(`T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.nome==='Lyra'); return t.col===3 && t.lin===6;})`, ana.js), 'celular: arrastar a Lyra com o dedo, de (3, 4) para (3, 6)');
/* Depois do arrasto a aba se redesenha: mede o botão com a tela parada. */
await espera(400);
const botao = JSON.parse(await ana.js(`(()=>{const r=Mesa3D.botoesGirar[0].getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2, y:r.top+r.height/2});})()`));
await tocar('touchStart', botao); await tocar('touchEnd', botao);
ok(await aguardar(`T.gravado().then(e=>e.cenas[0].tokens.find(x=>x.nome==='Lyra').direcao===7)`, ana.js), 'celular: tocar "Girar à esquerda" gira a Lyra (direção 0 → 7)');
await ana.js(`Jogador.render()`); await espera(300);
ok(await ana.js(`/botões "Girar"/.test(document.querySelector('.legenda-mapa-jogador').textContent) && !/botão direito/.test(document.querySelector('.legenda-mapa-jogador').textContent)`), 'celular: a legenda fala dos botões "Girar" e dos dedos, não do botão direito');
await ana.foto('40-jogadora-celular');
await ana.cmd('Emulation.setTouchEmulationEnabled', { enabled: false });
await ana.cmd('Emulation.clearDeviceMetricsOverride');

await ana.fechar();
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
