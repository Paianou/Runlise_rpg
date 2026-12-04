/* A escolha da figura (MESA3D.md, fase 7): a jogadora escolhe a sua na
   ficha; o Mestre, a de um monstro no bestiário — e o tamanho do livro
   (o Ogro é Grande) chega à mesa 3D sozinho. */

/* ---- Mestre e Ana ---- */
await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Teste Figuras'`);
await clicarENavegar(`document.getElementById('btnCriar').click()`);
await js(`const b=()=>document.getElementById('btnAvancar').click(); b(); document.getElementById('premissa').value='p'; document.getElementById('cenario').value='c'; b(); b(); b(); b();`);
await clicarENavegar(`document.getElementById('btnAvancar').click()`);
const codigo = await js(`Estado.campanha.codigo`);

const ana = await novaAba();
await ana.ir('index.html');
await ana.js(`document.getElementById('nome').value='Ana'; document.getElementById('codigo').value=${JSON.stringify(codigo)};`);
await ana.navegarPor(`document.getElementById('btnEntrar').click()`);

/* ---- A ficha: "Figura na mesa 3D" ---- */
ok(await aguardar(`!!document.getElementById('f-figura')`, ana.js), 'a ficha tem o campo "Figura na mesa 3D"');
ok(await ana.js(`document.querySelector('#f-figura option[value=""]').textContent === 'Pela classe (sugestão)' && [...document.querySelectorAll('#f-figura optgroup')].map(g=>g.label).join() === 'Aventureiros,Outras'`), '…com "pela classe" e os grupos Aventureiros / Outras');
await ana.js(digita('#f-nome', 'Lyra') + digita('#f-raca', 'Halfling') + digita('#f-classe', 'Maga'));
await ana.js(`document.getElementById('f-figura').value='arqueiro'`);
await ana.js(`document.querySelector('[data-acao="salvar-ficha"]').click()`); await espera(500);
await ana.js(`(async()=>{for(let i=0;i<20&&!document.querySelector('.tour-pular');i++)await new Promise(r=>setTimeout(r,100));const b=document.querySelector('.tour-pular');if(b)b.click();})()`); await espera(300);
ok(await ana.js(`T.gravado().then(e=>e.herois[0].figura==='arqueiro')`), 'salvar a ficha: o servidor guarda a figura "arqueiro"');

/* ---- O bestiário: a figura do Ogro ---- */
await cmd('Page.bringToFront');
await ir('bestiario.html');
await js(`Bestiario.abrir('Ogro')`);
ok(await aguardar(`!!document.getElementById('figuraDoMonstro')`), 'a ficha do Ogro tem "Figura na mesa 3D"');
ok(await js(`/Grande: 2 × 2 células/.test(document.querySelector('.figura-monstro').textContent)`), '…e diz que, Grande, ele ocupa 2 × 2 células (SRD)');
await js(`{const s=document.getElementById('figuraDoMonstro'); s.value='barbaro'; s.dispatchEvent(new Event('change', {bubbles:true}))}`);
ok(await aguardar(`T.gravado().then(e=>(e.figurasMonstros||{}).Ogro==='barbaro')`), 'escolher "Bárbaro": gravado em figurasMonstros.Ogro');
await js(`document.querySelector('[data-acao="somar"]').click()`); await espera(300);
await foto('39-bestiario-figura');

/* ---- Mapas: a cena, o grupo e o Ogro ---- */
await ir('mapas.html');
await js(`document.querySelector('[data-acao="nova-cena"]').click()`);
await js(`document.getElementById('cenaNome').value='Ponte'; document.getElementById('cenaColunas').value='12'; document.getElementById('cenaLinhas').value='8'; document.getElementById('cenaLinhas').dispatchEvent(new Event('input')); document.getElementById('salvarCena').click()`);
await espera(300);
/* A cena nova nasce com a Névoa de Guerra ligada e toda escondida
   (decisão A do MESA3D.md). Este roteiro é sobre as figuras, não sobre a
   névoa: ela é desligada SÓ nesta cena de teste, pela mesma ação do
   Mestre (como no 26). A névoa na mesa 3D tem roteiros próprios (42, 46). */
ok(!(await js(`Acoes.executar('ligarNevoa', { cenaId: Estado.cenas[0].id, ativa: false }).erro || ''`)) && await js(`Estado.cenas[0].nevoa.ativa === false`) && await aguardar(`T.gravado().then(e=>!!e.cenas[0].nevoa && e.cenas[0].nevoa.ativa===false)`), 'cena de teste sem névoa (o assunto aqui são as figuras)');
await js(`document.querySelector('[data-acao="trazer-grupo"]').click()`); await espera(300);
await js(`Mapa.trazerCombatentes()`); await espera(400);
ok(await js(`T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.nome==='Ogro'); return t && t.tamanhoDoLivro==='grande' && !t.tamanho;})`), 'o token do Ogro nasce com o tamanho do livro (Grande)');

ok(await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d"]')`), 'Mestre: "Ver em 3D"');
await js(`if (!Mapa.em3D) document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`Mesa3D.figuras.size === 2 && [...Mesa3D.figuras.values()].every(f=>!!f.modelo)`, js, 100), 'duas figuras na mesa');
const figuras = (quem) => quem(`JSON.stringify([...Mesa3D.figuras.values()].map(f=>[f.texto, f.arquivo, f.celulas]).sort())`);
ok(await figuras(js) === JSON.stringify([['Lyra', 'figuras/arqueiro.glb', 1], ['Ogro', 'figuras/barbaro.glb', 2]]), 'Mestre vê a Lyra como arqueira (a ficha) e o Ogro como bárbaro 2 × 2 (o bestiário): ' + await figuras(js));

/* O painel do token: "Do bestiário" é a primeira opção */
const idOgro = await js(`Estado.cenas[0].tokens.find(x=>x.nome==='Ogro').id`);
await js(`Mapa.selecionado=${JSON.stringify(idOgro)}; Mapa.render()`); await espera(200);
ok(await js(`document.querySelector('#figuraDoToken option[value=""]').textContent === 'Do bestiário: Bárbaro' && document.getElementById('figuraDoToken').value === ''`), 'painel do token: "Do bestiário: Bárbaro", selecionado');
ok(await js(`document.querySelector('#tamanhoDoToken option[value=""]').textContent === 'Do bestiário: Grande (2 × 2)' && document.querySelectorAll('#tamanhoDoToken option').length === 7`), '…tamanho "Do bestiário: Grande (2 × 2)", e os seis do SRD');
await js(`{const s=document.getElementById('tamanhoDoToken'); s.value='enorme'; s.dispatchEvent(new Event('change', {bubbles:true}))}`);
ok(await aguardar(`[...Mesa3D.figuras.values()].find(f=>f.texto==='Ogro').celulas === 3`), 'Enorme no painel: o Ogro passa a 3 × 3');
await js(`{const s=document.getElementById('tamanhoDoToken'); s.value=''; s.dispatchEvent(new Event('change', {bubbles:true}))}`);
ok(await aguardar(`[...Mesa3D.figuras.values()].find(f=>f.texto==='Ogro').celulas === 2`), '"Do bestiário" de novo: volta a 2 × 2');

/* ---- A jogadora vê o mesmo (decidido no servidor) ---- */
await ana.frente();
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(300);
ok(await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d-jogador"]')`, ana.js), 'jogadora: "Ver em 3D"');
await ana.js(`if (!MesaJogador.em3D) document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`Mesa3D.figuras.size === 2 && [...Mesa3D.figuras.values()].every(f=>!!f.modelo)`, ana.js, 100), 'ela vê as duas figuras');
ok(await figuras(ana.js) === await figuras(js), 'as mesmas figuras e tamanhos do Mestre (sem receber o bestiário nem o heroiId)');
ok(await ana.js(`Conexao.visao.cena.tokens.find(t=>t.meu).tamanho === 'pequeno'`), 'a Lyra é halfling: tamanho Pequeno (SRD), mas ainda numa célula');
await ana.foto('39-jogadora-figuras');

await ana.fechar();
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
