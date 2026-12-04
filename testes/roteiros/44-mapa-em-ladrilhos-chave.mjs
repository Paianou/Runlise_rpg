/* O MAPA EM LADRILHOS COM A CHAVE LIGADA, nos navegadores (MESA3D.md,
   etapa 6.3). Desde a 6.4 a chave (PLAINUS_MAPA_EM_LADRILHOS) já vem
   ligada no padrão; o roteiro continua ligando-a de modo explícito
   (religa o servidor de teste, como o 24), para não depender do padrão.
   A montagem do mapa no 2D e no 3D da jogadora é o roteiro 45.

   O que se confere AQUI, nos navegadores de verdade:
     - o Mestre continua vendo o mapa (o cookie chega antes da campanha;
       /img entrega com o cookie), inclusive depois de perder o cookie e
       recarregar;
     - a jogadora: a visão sem o endereço da imagem; o navegador dela
       NUNCA pede o mapa ao /img (Network); e o pedido de ladrilhos
       responde pelo socket, só o que a party explorou.
   A tranca do /img contra quem não tem cookie é conferida no Node
   (as duas abas aqui dividem o mesmo pote de cookies do navegador). */

process.env.PLAINUS_MAPA_EM_LADRILHOS = '1';
servidor.kill(); await espera(800); await ligarServidor();

await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Chave dos ladrilhos'`);
await clicarENavegar(`document.getElementById('btnCriar').click()`);
await js(`const b=()=>document.getElementById('btnAvancar').click(); b(); document.getElementById('premissa').value='p'; document.getElementById('cenario').value='c'; b(); b(); b(); b();`);
await clicarENavegar(`document.getElementById('btnAvancar').click()`);
const codigo = await js(`Estado.campanha.codigo`);

/* A jogadora. Tudo o que a página dela baixa fica no registro de
   recursos (performance) — aumentado, para nenhum pedido se perder. */
const ana = await novaAba();
await ana.ir('index.html');
await ana.js(`document.getElementById('nome').value='Ana'; document.getElementById('codigo').value=${JSON.stringify(codigo)};`);
await ana.navegarPor(`document.getElementById('btnEntrar').click()`);
await ana.js(`performance.setResourceTimingBufferSize(20000)`);
await ana.js(digita('#f-nome', 'Lyra') + digita('#f-raca', 'Elfa') + digita('#f-classe', 'Maga'));
await ana.js(`document.querySelector('[data-acao="salvar-ficha"]').click()`); await espera(500);
await ana.js(`(async()=>{for(let i=0;i<20&&!document.querySelector('.tour-pular');i++)await new Promise(r=>setTimeout(r,100));const b=document.querySelector('.tour-pular');if(b)b.click();})()`); await espera(300);

/* ---- o Mestre: uma cena com mapa (vermelho), névoa com uma sala ---- */
await cmd('Page.bringToFront');
await ir('mapas.html');
await js(`document.querySelector('[data-acao="nova-cena"]').click()`);
await js(`document.getElementById('cenaNome').value='Cripta'; document.getElementById('cenaColunas').value='12'; document.getElementById('cenaLinhas').value='8'; document.getElementById('cenaLinhas').dispatchEvent(new Event('input')); document.getElementById('cenaContorno').checked=false; document.getElementById('salvarCena').click()`);
await espera(300);
await js(`document.querySelector('[data-acao="trazer-grupo"]').click()`); await espera(400);
await js(`(async()=>{const cv=document.createElement('canvas'); cv.width=240; cv.height=160; const g=cv.getContext('2d'); g.fillStyle='#ff0000'; g.fillRect(0,0,240,160); const e=await T.gravado(); const c=e.cenas[0]; c.imagem=cv.toDataURL('image/jpeg',0.9); await T.trocar(e);})()`);
await espera(600);
const sala = `Nevoa.paraTexto(Nevoa.forma(12, 8, { forma: 'retangulo', de: { col: 2, lin: 2 }, ate: { col: 5, lin: 5 } }))`;
await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'revelar', celulas: ${sala} })`);
const endereco = await js(`Estado.cenas[0].imagem`);
ok(/^img\/[0-9a-f]{64}\.jpg$/.test(endereco), 'o Mestre tem o endereço do mapa (ele vê tudo)');
const resumo = endereco.slice(4, 68);

/* O mapa na tela do Mestre: a imagem do SVG carregou (200, pelo cookie). */
const mapaDoMestreCarregou = `(()=>{ const e = performance.getEntriesByType('resource').filter(x => x.name.indexOf(${JSON.stringify(resumo)}) !== -1); return e.length > 0 && e[e.length - 1].responseStatus === 200; })()`;
ok(await aguardar(`!!document.querySelector('#quadro > svg image') && ${mapaDoMestreCarregou}`), 'Mestre: o mapa aparece na tela de Mapas (/img respondeu 200 com o cookie)');
ok(await js(`fetch(${JSON.stringify(endereco)}).then(r => r.status + ' ' + r.headers.get('cache-control'))`) === '200 private, no-cache', '…e o mapa vem "private, no-cache" (cada uso pergunta à tranca de novo)');

/* Sem cookie e recarregando: o painel pede o cookie antes da campanha. */
await cmd('Network.enable');
await cmd('Network.clearBrowserCookies');
ok(await js(`fetch(${JSON.stringify(endereco)}).then(r => r.status)`) === 404, 'sem o cookie, /img responde 404 ao próprio Mestre (a tranca está ligada)');
await ir('mapas.html');
ok(await aguardar(`!!document.querySelector('#quadro > svg image') && ${mapaDoMestreCarregou}`), 'recarregando Mapas sem cookie: o painel pede o cookie ao entrar e o mapa aparece (200)');
await ir('mestre.html');
ok(await aguardar(`!!document.querySelector('.mapa > svg image') && ${mapaDoMestreCarregou}`), 'a Visão Geral do Mestre também mostra o mapa');

/* ---- a jogadora ---- */
await ana.frente();
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(500);
ok(await aguardar(`Conexao.visao && Conexao.visao.cena && /^[0-9a-f]{16}$/.test(Conexao.visao.cena.mapa) && Conexao.visao.cena.imagem === null`, ana.js), 'jogadora: a cena chega SEM o endereço da imagem (só a marca opaca do mapa)');
ok(await ana.js(`JSON.stringify(Conexao.visao).indexOf(${JSON.stringify(resumo)}) === -1`), '…e o resumo do mapa não aparece em lugar nenhum da visão');

/* O pedido de ladrilhos, pelo socket da própria página. */
const plano = JSON.parse(await ana.js(`new Promise((ok)=>{ const t=setTimeout(()=>ok({erro:'sem resposta'}),8000); Conexao.socket.emit('mapa:plano', { cenaId: Conexao.visao.cena.id }, (r)=>{ clearTimeout(t); ok(r); }); }).then(JSON.stringify)`));
ok(!plano.erro && plano.largura === 240 && plano.altura === 160 && plano.blocos.length > 0, 'jogadora: o plano do mapa pelo socket (240×160, ' + (plano.blocos || []).length + ' blocos)');
const lad = JSON.parse(await ana.js(`new Promise((ok)=>{ const t=setTimeout(()=>ok({erro:'sem resposta'}),15000); Conexao.socket.emit('mapa:ladrilhos', { cenaId: Conexao.visao.cena.id, versao: ${JSON.stringify(plano.versao)}, blocos: ${JSON.stringify((plano.blocos || []).map((b) => b[0]))} }, (r)=>{ clearTimeout(t); ok(r); }); }).then((r)=>JSON.stringify({ erro: r.erro, n: r.ladrilhos ? r.ladrilhos.length : 0, com: r.ladrilhos ? r.ladrilhos.filter(l => l[1]).length : 0, jpeg: r.ladrilhos && r.dados ? r.ladrilhos.filter(l => l[1]).every(l => new Uint8Array(r.dados)[l[2]] === 0xFF && new Uint8Array(r.dados)[l[2] + 1] === 0xD8) : false }))`));
ok(!lad.erro && lad.n === plano.blocos.length && lad.com > 0 && lad.com < lad.n && lad.jpeg, 'jogadora: os ladrilhos chegam pelo socket — ' + lad.com + ' com imagem (a sala), ' + (lad.n - lad.com) + ' sem nada (o escuro)');

/* A rede da jogadora: nenhum pedido do mapa ao /img, do começo ao fim. */
await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]') && document.querySelector('[data-acao="ver-3d-jogador"]').click()`); await espera(1500);
await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]') && document.querySelector('[data-acao="ver-3d-jogador"]').click()`); await espera(500);
const rede = JSON.parse(await ana.js(`JSON.stringify({ total: performance.getEntriesByType('resource').length, mapa: performance.getEntriesByType('resource').filter(e => e.name.indexOf(${JSON.stringify(resumo)}) !== -1).length, img: performance.getEntriesByType('resource').filter(e => /\\/img\\//.test(e.name)).map(e => e.name.split('/img/')[1]) })`));
ok(rede.total > 10 && rede.total < 20000 && rede.mapa === 0, 'jogadora, no 2D e no 3D: o navegador dela nunca pediu o mapa ao /img (' + rede.total + ' recursos registrados, ' + rede.mapa + ' do mapa)');

await ana.fechar();
delete process.env.PLAINUS_MAPA_EM_LADRILHOS;
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
