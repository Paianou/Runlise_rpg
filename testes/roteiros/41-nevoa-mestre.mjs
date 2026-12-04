/* A FERRAMENTA NÉVOA DO MESTRE (MESA3D.md, etapa 4).

   A névoa fica LIGADA o roteiro inteiro: é o assunto dele. O Mestre
   pinta na tela de Mapas com o MOUSE DE VERDADE (Input.dispatchMouseEvent:
   pointerdown, pointermove, pointerup — o mesmo caminho de quem usa a
   tela), e duas jogadoras (Ana/Lyra e Bia/Bram) olham a mesma cena.

   Cada passo confere três lugares: o que o servidor gravou, a planta do
   Mestre (névoa translúcida) e a planta das duas jogadoras (opaca). Toda
   espera tem prazo (aguardar: 8 s). */

/* ---- Mestre ---- */
await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Teste Névoa Mestre'`);
await clicarENavegar(`document.getElementById('btnCriar').click()`);
await js(`const b=()=>document.getElementById('btnAvancar').click(); b(); document.getElementById('premissa').value='p'; document.getElementById('cenario').value='c'; b(); b(); b(); b();`);
await clicarENavegar(`document.getElementById('btnAvancar').click()`);
const codigo = await js(`Estado.campanha.codigo`);

/* ---- duas jogadoras, cada uma com o próprio herói ---- */
const entrar = async (nome, heroi, classe) => {
  const aba = await novaAba();
  await aba.ir('index.html');
  await aba.js(`document.getElementById('nome').value=${JSON.stringify(nome)}; document.getElementById('codigo').value=${JSON.stringify(codigo)};`);
  await aba.navegarPor(`document.getElementById('btnEntrar').click()`);
  await aba.js(digita('#f-nome', heroi) + digita('#f-raca', 'Humana') + digita('#f-classe', classe));
  await aba.js(`document.querySelector('[data-acao="salvar-ficha"]').click()`); await espera(500);
  await aba.js(`(async()=>{for(let i=0;i<20&&!document.querySelector('.tour-pular');i++)await new Promise(r=>setTimeout(r,100));const b=document.querySelector('.tour-pular');if(b)b.click();})()`); await espera(300);
  await aba.js(`try { localStorage.setItem('plainus:mapa-3d', '0'); } catch (e) {} if (window.MesaJogador) MesaJogador.em3D = false;`);
  return aba;
};
const ana = await entrar('Ana', 'Lyra', 'Maga');
const bia = await entrar('Bia', 'Bram', 'Guerreira');

/* ---- a cena (nasce com a névoa ligada e toda escondida) ---- */
await cmd('Page.bringToFront');
await ir('mapas.html');
await js(`document.querySelector('[data-acao="nova-cena"]').click()`);
await js(`document.getElementById('cenaNome').value='Catacumba'; document.getElementById('cenaColunas').value='12'; document.getElementById('cenaLinhas').value='8'; document.getElementById('cenaLinhas').dispatchEvent(new Event('input')); document.getElementById('salvarCena').click()`);
await espera(300);
await js(`document.querySelector('[data-acao="trazer-grupo"]').click()`); await espera(400);
await js(`(async()=>{const e=await T.gravado(); const c=e.cenas[0]; c.tokens.forEach((t,i)=>{t.col=1+i; t.lin=6;}); c.tokens.push({id:'tv1',nome:'Esqueleto',inicial:'E',tipo:'inimigo',col:9,lin:2}); await T.trocar(e);})()`);
await espera(600);
ok(await js(`Nevoa.ativa(Estado.cenas[0]) && Nevoa.quantas(Nevoa.exploracao(Estado.cenas[0])) === 0`), 'a cena nova nasce com a névoa ligada e toda escondida');

/* ---- ajudantes ---- */
const noServidor = (expr) => js(`T.gravado().then(e=>{const m=Nevoa.exploracao(e.cenas[0]); return ${expr};})`);
const revelada = (col, lin) => `m.celulas[${lin}*m.colunas+${col}]===1`;
const quantasNoServidor = () => noServidor(`Nevoa.quantas(m)`);
/* A célula (col, lin) na tela do Mestre: o centro dela, em pixels. */
const naTela = async (col, lin) => JSON.parse(await js(`(()=>{const s=document.querySelector('#quadro > svg'); const p=s.createSVGPoint(); p.x=(${col}+0.5)*CELULA; p.y=(${lin}+0.5)*CELULA; const t=p.matrixTransform(s.getScreenCTM()); return JSON.stringify({x:t.x,y:t.y});})()`));
const mouse = (type, p, buttons) => cmd('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons, clickCount: 1 });
/* Uma pincelada: aperta na primeira célula, passa pelas do meio (se
   houver) e solta na última. */
const pincelar = async (...celulas) => {
  const pts = [];
  for (const [c, l] of celulas) pts.push(await naTela(c, l));
  await mouse('mouseMoved', pts[0], 0); await mouse('mousePressed', pts[0], 1);
  for (const p of pts.slice(1)) await mouse('mouseMoved', p, 1);
  await mouse('mouseReleased', pts[pts.length - 1], 0);
};
/* O que a jogadora vê: a exploração que chegou e a planta dela. */
const daJogadora = (aba) => aba.js(`(()=>{const v=Conexao.visao.cena; const g=document.querySelector('.mapa-jogador > svg .nevoa-planta'); return JSON.stringify({exploradas: v.nevoa && v.nevoa.exploradas, escondidas: g ? g.getAttribute('data-escondidas') : null});})()`).then(JSON.parse);
const jogadorasVeem = async (escondidas, rotulo) => {
  const textoServidor = await noServidor(`Nevoa.paraTexto(m)`);
  const okAna = await aguardar(`(()=>{const v=Conexao.visao.cena; const g=document.querySelector('.mapa-jogador > svg .nevoa-planta'); return v.nevoa && v.nevoa.exploradas===${JSON.stringify(textoServidor)} && g && g.getAttribute('data-escondidas')==='${escondidas}';})()`, ana.js);
  const okBia = await aguardar(`(()=>{const v=Conexao.visao.cena; const g=document.querySelector('.mapa-jogador > svg .nevoa-planta'); return v.nevoa && v.nevoa.exploradas===${JSON.stringify(textoServidor)} && g && g.getAttribute('data-escondidas')==='${escondidas}';})()`, bia.js);
  const a = await daJogadora(ana), b = await daJogadora(bia);
  ok(okAna && okBia, rotulo + ` — Ana e Bia, sem recarregar: ${escondidas} cobertas (Ana ${a.escondidas}, Bia ${b.escondidas})`);
};

/* As duas jogadoras na aba Mesa, em 2D. */
for (const aba of [ana, bia]) {
  await aba.frente();
  await aba.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(300);
}
await cmd('Page.bringToFront');
await jogadorasVeem(96, 'começo: tudo escondido');

/* ---- a ferramenta ---- */
await js(`document.querySelector('[data-acao="ferramenta"][data-valor="nevoa"]').click()`); await espera(200);
ok(await js(`/0 de 96 células reveladas/.test(document.getElementById('blocoToken').textContent) && !!document.querySelector('[data-acao="modo-nevoa"][data-valor="revelar"].ativo')`), 'Mestre: o painel da Névoa (0 de 96, modo Revelar)');
ok(await js(`(()=>{const g=document.querySelector('#quadro > svg .nevoa-mestre'); return !!g && g.getAttribute('pointer-events')==='none' && g.querySelector('path').getAttribute('fill-opacity')==='0.55';})()`), 'Mestre: a névoa dele é translúcida e não pega clique');
ok(await js(`(()=>{const s=document.querySelector('#quadro > svg'); return !!s.querySelector('[data-token="tv1"]') && [...s.children].indexOf(s.querySelector('.nevoa-mestre')) < [...s.children].indexOf(s.querySelector('[data-token="tv1"]'));})()`), 'Mestre: vê o Esqueleto no escuro, por cima da névoa');

/* 1. Revelar uma célula (clique) */
await pincelar([3, 4]);
ok(await aguardar(`T.gravado().then(e=>Nevoa.quantas(Nevoa.exploracao(e.cenas[0]))===1)`) && await noServidor(revelada(3, 4)), 'revelar uma célula: um clique em (3, 4) e o servidor grava só ela');
await jogadorasVeem(95, 'revelar uma célula');
ok(await js(`/1 de 96 células reveladas/.test(document.getElementById('blocoToken').textContent)`), 'Mestre: o painel conta 1 de 96');

/* 2. Esconder uma célula */
await js(`document.querySelector('[data-acao="modo-nevoa"][data-valor="esconder"]').click()`); await espera(150);
await pincelar([3, 4]);
ok(await aguardar(`T.gravado().then(e=>Nevoa.quantas(Nevoa.exploracao(e.cenas[0]))===0)`), 'esconder uma célula: o mesmo clique, no modo Esconder, volta a 0');
await jogadorasVeem(96, 'esconder uma célula');

/* 3. Revelar várias arrastando — só a ponta e o fim: as do meio entram
   pelo caminho (um arrasto rápido não deixa buraco). */
await js(`document.querySelector('[data-acao="modo-nevoa"][data-valor="revelar"]').click()`); await espera(150);
await pincelar([1, 1], [6, 1]);
ok(await aguardar(`T.gravado().then(e=>Nevoa.quantas(Nevoa.exploracao(e.cenas[0]))===6)`) && await noServidor([1, 2, 3, 4, 5, 6].map((c) => revelada(c, 1)).join('&&')), 'revelar arrastando de (1,1) a (6,1): as 6 células, sem buraco');
await jogadorasVeem(90, 'revelar arrastando');
/* …e com pincel maior, em L: 3×3 em cada célula do caminho. */
await js(`{ const e=document.getElementById('pincelNevoa'); e.value='3'; e.dispatchEvent(new Event('input',{bubbles:true})); }`);
await pincelar([9, 5], [9, 6], [10, 6]);
ok(await aguardar(`T.gravado().then(e=>Nevoa.quantas(Nevoa.exploracao(e.cenas[0]))===6+15)`), 'pincel 3 arrastado em L (9,5)→(9,6)→(10,6): 15 células (o 3×3 de cada ponto, unidos)');
await jogadorasVeem(75, 'pincel 3');

/* 4. Esconder várias arrastando */
await js(`{ const e=document.getElementById('pincelNevoa'); e.value='1'; e.dispatchEvent(new Event('input',{bubbles:true})); }`);
await js(`document.querySelector('[data-acao="modo-nevoa"][data-valor="esconder"]').click()`); await espera(150);
await pincelar([2, 1], [4, 1]);
ok(await aguardar(`T.gravado().then(e=>Nevoa.quantas(Nevoa.exploracao(e.cenas[0]))===18)`) && await noServidor(`${revelada(1, 1)}&&!(${revelada(2, 1)})&&!(${revelada(3, 1)})&&!(${revelada(4, 1)})&&${revelada(5, 1)}`), 'esconder arrastando de (2,1) a (4,1): as 3 do meio voltam ao escuro, (1,1) e (5,1) continuam');
await jogadorasVeem(78, 'esconder arrastando');

/* Uma pincelada é UMA ação: durante o arrasto, o servidor não muda. */
await js(`document.querySelector('[data-acao="modo-nevoa"][data-valor="revelar"]').click()`); await espera(150);
{
  const a = await naTela(0, 3), b = await naTela(5, 3);
  await mouse('mouseMoved', a, 0); await mouse('mousePressed', a, 1); await mouse('mouseMoved', b, 1);
  await espera(400);
  ok(await quantasNoServidor() === 18 && await js(`document.querySelector('#quadro > svg .nevoa-mestre').getAttribute('data-escondidas')`) === String(96 - 18 - 6), 'no meio do arrasto: o Mestre vê a prévia (6 a mais), o servidor ainda não mudou');
  ok((await daJogadora(ana)).escondidas === '78', '…e a jogadora também não (ela vê a pincelada pronta, ao soltar)');
  await mouse('mouseReleased', b, 0);
  ok(await aguardar(`T.gravado().then(e=>Nevoa.quantas(Nevoa.exploracao(e.cenas[0]))===24)`), 'ao soltar: as 6 gravadas de uma vez');
  await jogadorasVeem(72, 'ao soltar');
}

/* A camada do Mestre não atrapalha as outras ferramentas: com Mover,
   o Esqueleto no escuro se pega e se arrasta. */
await js(`document.querySelector('[data-acao="ferramenta"][data-valor="mover"]').click()`); await espera(200);
{
  const p = await naTela(9, 2);
  ok(await js(`!!document.elementFromPoint(${p.x}, ${p.y}).closest('[data-token="tv1"]')`), 'Mover: o ponteiro sobre o Esqueleto (no escuro) acha o token, não a névoa');
  const q = await naTela(8, 2);
  await mouse('mouseMoved', p, 0); await mouse('mousePressed', p, 1); await mouse('mouseMoved', q, 1); await mouse('mouseReleased', q, 0);
  ok(await aguardar(`T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.id==='tv1'); return t.col===8 && t.lin===2;})`), '…e arrasta ele para (8, 2), com a névoa ligada');
}
ok(await ana.js(`JSON.stringify(Conexao.visao).indexOf('Esqueleto')===-1`) && await bia.js(`JSON.stringify(Conexao.visao).indexOf('Esqueleto')===-1`), 'o Esqueleto no escuro continua sem chegar às jogadoras (filtro da etapa 2)');

/* ---- persistência: recarregar as páginas ---- */
const antes = await noServidor(`Nevoa.paraTexto(m)`);
await ana.ir('jogador.html');
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`);
ok(await aguardar(`(()=>{const g=document.querySelector('.mapa-jogador > svg .nevoa-planta'); return !!g && g.getAttribute('data-escondidas')==='72' && Conexao.visao.cena.nevoa.exploradas===${JSON.stringify(antes)};})()`, ana.js), 'Ana recarrega a página: a mesma exploração (72 cobertas)');
await cmd('Page.bringToFront');
await ir('mapas.html');
await js(`document.querySelector('[data-acao="ferramenta"][data-valor="nevoa"]').click()`); await espera(200);
ok(await js(`Estado.cenas[0].nevoa.exploradas===${JSON.stringify(antes)} && /24 de 96 células reveladas/.test(document.getElementById('blocoToken').textContent)`), 'o Mestre recarrega Mapas: a mesma exploração (24 de 96)');

/* ---- revelar tudo, esconder tudo (e o Desfazer) ---- */
await js(`document.querySelector('[data-acao="revelar-tudo"]').click()`);
ok(await aguardar(`T.gravado().then(e=>Nevoa.quantas(Nevoa.exploracao(e.cenas[0]))===96)`), 'Revelar tudo: as 96 no servidor');
await jogadorasVeem(0, 'revelar tudo');
ok(await ana.js(`JSON.stringify(Conexao.visao).indexOf('Esqueleto')!==-1`), '…e o Esqueleto aparece para as jogadoras');
await js(`document.querySelector('.desfazer-recado').click()`);
ok(await aguardar(`T.gravado().then(e=>Nevoa.paraTexto(Nevoa.exploracao(e.cenas[0]))===${JSON.stringify(antes)})`), 'Desfazer do Revelar tudo: volta exatamente ao que estava (24)');
await jogadorasVeem(72, 'desfeito o revelar tudo');
await js(`document.querySelector('[data-acao="esconder-tudo"]').click()`);
ok(await aguardar(`T.gravado().then(e=>Nevoa.quantas(Nevoa.exploracao(e.cenas[0]))===0)`), 'Esconder tudo: nenhuma no servidor');
await jogadorasVeem(96, 'esconder tudo');
await js(`document.querySelector('.desfazer-recado').click()`);
ok(await aguardar(`T.gravado().then(e=>Nevoa.paraTexto(Nevoa.exploracao(e.cenas[0]))===${JSON.stringify(antes)})`), 'Desfazer do Esconder tudo: volta exatamente ao que estava (24)');
await jogadorasVeem(72, 'desfeito o esconder tudo');

/* ---- desligar e ligar pela ferramenta ---- */
await js(`document.querySelector('[data-acao="desligar-nevoa"]').click()`);
ok(await aguardar(`!!document.querySelector('[data-acao="ligar-nevoa"]') && !document.querySelector('#quadro > svg .nevoa-mestre')`), 'Desligar a névoa: o Mestre fica sem a camada e o painel oferece ligar');
ok(await aguardar(`Conexao.visao.cena.nevoa===null && !document.querySelector('.mapa-jogador .nevoa-planta')`, ana.js), '…a Ana vê o mapa inteiro');
await pincelar([0, 0]);
await espera(300);
ok(await js(`T.gravado().then(e=>e.cenas[0].nevoa.ativa===false && e.cenas[0].nevoa.exploradas===${JSON.stringify(antes)})`), 'com a névoa desligada, clicar no mapa não pinta nada (e a exploração fica guardada)');
await js(`document.querySelector('[data-acao="ligar-nevoa"]').click()`);
ok(await aguardar(`T.gravado().then(e=>e.cenas[0].nevoa.ativa===true && e.cenas[0].nevoa.exploradas===${JSON.stringify(antes)})`), 'Ligar de novo: volta ao que estava explorado');
await jogadorasVeem(72, 'ligada de novo');

/* ---- as jogadoras NÃO controlam a névoa ----
   Direto no socket, como faria alguém mexendo no console. */
const pedir = (aba, evento, nome, dados) => aba.js(`new Promise((ok)=>{ const t=setTimeout(()=>ok({erro:'sem resposta em 5 s'}),5000); Conexao.socket.emit(${JSON.stringify(evento)}, {nome:${JSON.stringify(nome)}, dados:${dados}}, (r)=>{clearTimeout(t); ok(r||{});}); })`);
const cenaId = await js(`Estado.cenas[0].id`);
const tudo = `{cenaId:${JSON.stringify(cenaId)}, modo:'revelar', celulas: Nevoa.paraTexto(Nevoa.criar(12,8,true)), ativa:false}`;
for (const nome of ['pintarNevoa', 'revelarTudo', 'esconderTudo', 'ligarNevoa']) {
  const r1 = await pedir(ana, 'acao', nome, tudo);
  const r2 = await pedir(bia, 'acaoJogador', nome, tudo);
  ok(r1.erro === 'Só o Mestre faz isso.' && /desconhecida/.test(r2.erro || ''), `jogadora pedindo ${nome}: recusado ("${r1.erro}" / "${r2.erro}")`);
}
ok(await js(`T.gravado().then(e=>e.cenas[0].nevoa.ativa===true && e.cenas[0].nevoa.exploradas===${JSON.stringify(antes)})`), 'depois das tentativas: a névoa no servidor não mudou');
ok(await ana.js(`!document.querySelector('[data-acao="ferramenta"][data-valor="nevoa"]') && !document.querySelector('[data-acao="revelar-tudo"]')`), 'a tela da jogadora não tem a ferramenta');

await ana.foto('41-ana');
await cmd('Page.bringToFront');
await js(`document.querySelector('[data-acao="ferramenta"][data-valor="nevoa"]').click()`); await espera(200);
await foto('41-mestre');
await ana.fechar();
await bia.fechar();
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
