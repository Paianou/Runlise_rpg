/* A câmera da mesa 3D do JOGADOR (MESA3D.md, etapa A): começa DE CIMA,
   olhando o centro da mesa, como o mapa 2D — ao abrir a mesa, ao
   reabrir depois do 2D e a cada cena nova. Depois a jogadora gira e
   inclina à vontade, com o mouse de verdade, dentro dos mesmos limites
   de sempre (nunca por baixo da mesa: até 85°; nem longe demais). Uma
   visão nova na mesma cena NÃO puxa a câmera de volta.

   O Mestre continua exatamente como era: a mesa dele abre "Enquadrar"
   (inclinada, 52°), troca de cena enquadra, e ir ao 2D e voltar deixa a
   câmera onde estava. A névoa fica LIGADA o roteiro inteiro (o Mestre
   revela o Salão): a câmera não muda nada nela. */

/* ---- Mestre, Ana (Lyra, maga) e o Salão (12 × 8) ---- */
await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Teste da câmera'`);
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
/* A aba da jogadora não manda console.error ao roteiro (só exceções):
   uma escuta na página guarda os dois. */
const ESCUTA = `window.__errosConsole=[]; window.__avisosResize=0; (()=>{const o=console.error; console.error=function(){ window.__errosConsole.push([].map.call(arguments,String).join(' ')); return o.apply(console, arguments); };})(); window.addEventListener('error', e => { if (/ResizeObserver loop/.test(e.message)) window.__avisosResize++; else window.__errosConsole.push('erro: ' + e.message); });`;
await ana.js(ESCUTA);
/* "Reduzir movimento" (o mesmo ajuste de quem pede menos animação): a
   câmera para assim que o mouse para. No Edge sem janela a mesa desenha
   poucos quadros por segundo e o "embalo" do amortecimento levaria
   segundos — os gestos se misturariam. O embalo tem o seu próprio teste
   (parte 6). */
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
await js(`(async()=>{const e=await T.gravado(); const c=e.cenas[0]; c.tokens.push({id:'tv1',nome:'Esqueleto',inicial:'E',tipo:'inimigo',col:8,lin:3}); c.tokens[0].col=3; c.tokens[0].lin=4; await T.trocar(e);})()`);
await espera(600);
ok(!(await js(`Acoes.executar('revelarTudo', { cenaId: Estado.cenas[0].id }).erro || ''`)), 'o Mestre revela o Salão (a névoa continua ligada)');
await espera(300);

/* A câmera de agora, medida pela posição (sem mexer nos controles):
   polar = graus a partir da vertical (0 = de cima), az = giro em volta
   do alvo, d = distância ao alvo. */
const CAMERA = `(()=>{const M=Mesa3D, t=M.controles.target, o=M.camera.position.clone().sub(t), d=o.length();
  return JSON.stringify({ polar: Math.acos(Math.min(1, o.y / d)) * 180 / Math.PI, az: Math.atan2(o.x, o.z) * 180 / Math.PI, d: d,
    tx: t.x, tz: t.z, y: M.camera.position.y, max: M.controles.maxDistance, min: M.controles.minDistance, maxPolar: M.controles.maxPolarAngle * 180 / Math.PI,
    colunas: M.colunas, linhas: M.linhas, cabe: M.distanciaParaCaber(), inicio: (M.opcoes || {}).inicio || null, cena: M.cenaId });})()`;
const camera = async (quem) => JSON.parse(await quem(CAMERA));
const perto = (a, b, folga) => Math.abs(a - b) <= folga;
const deCima = (c) => c.polar < 0.5 && perto(c.tx, c.colunas / 2, 0.01) && perto(c.tz, c.linhas / 2, 0.01) && perto(c.d, Math.min(c.max, c.cabe), 0.05) && c.y > 0;
const mostra = (c) => `polar ${c.polar.toFixed(2)}°, giro ${c.az.toFixed(1)}°, distância ${c.d.toFixed(2)}, alvo (${c.tx.toFixed(2)}, ${c.tz.toFixed(2)})`;
/* O amortecimento do OrbitControls continua mexendo a câmera um pouco
   depois do mouse parar: espera assentar. */
const assentar = async (quem) => {
  let a = await quem(CAMERA);
  for (let i = 0; i < 60; i++) {
    await espera(100);
    const b = await quem(CAMERA);
    if (a === b && !(await quem(`!!Mesa3D.rodando`))) return;
    a = b;
  }
  ok(false, '(a câmera não assentou em 6 s: rodando=' + await quem(`!!Mesa3D.rodando`) + ', página ' + await quem(`document.visibilityState`) + ')');
};

/* Arrastar o FUNDO da mesa com o mouse de verdade (botão esquerdo),
   começando no canto de baixo à esquerda do quadro — tampo, nenhuma
   figura ali. dy < 0: para cima (inclina); dx: para o lado (gira). */
const arrastarFundo = async (c, quem, dx, dy) => {
  /* A mesa à vista inteira (a aba pode estar rolada), e o ponto de
     partida dentro da janela. */
  await quem(`(()=>{const c=[...document.querySelectorAll('canvas.mesa-3d')].find(c=>!c.hidden); c.scrollIntoView({block:'center'});})()`);
  await espera(150);
  const r = JSON.parse(await quem(`JSON.stringify(Object.assign(document.querySelector('canvas.mesa-3d').getBoundingClientRect().toJSON(), {alto: innerHeight}))`));
  const x0 = r.left + 20, y0 = Math.min(r.top + r.height, r.alto) - 20;
  if (y0 + dy < r.top + 5 || y0 + dy < 5) dy = Math.max(r.top, 0) + 5 - y0;
  const mouse = (type, x, y, buttons) => c('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  await mouse('mouseMoved', x0, y0, 0); await mouse('mousePressed', x0, y0, 1);
  for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', x0 + dx * i / 10, y0 + dy * i / 10, 1); await espera(16); }
  await mouse('mouseReleased', x0 + dx, y0 + dy, 0);
  await assentar(quem);
};
const botao3D = (quem, texto) => quem(`[...document.querySelectorAll('.controles-3d button')].find(b=>!b.closest('[hidden]') && b.textContent.trim()===${JSON.stringify(texto)}).click()`);

/* ---- 1. A jogadora abre a mesa 3D: de cima ---- */
await ana.frente();
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(300);
ok(await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d-jogador"]')`, ana.js), 'jogadora: o botão "Ver em 3D" na aba Mesa');
await ana.js(`if (!MesaJogador.em3D) document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`!!document.querySelector('canvas.mesa-3d') && !document.querySelector('canvas.mesa-3d').hidden && Mesa3D.figuras.size === 2`, ana.js, 100), 'jogadora: a mesa 3D aberta, com as duas figuras');
await assentar(ana.js);
let c = await camera(ana.js);
ok(c.inicio === 'deCima', 'a tela do jogador pede a câmera de cima (opcoes.inicio)');
ok(deCima(c) && c.colunas === 12 && c.linhas === 8, 'ao abrir: câmera DE CIMA, olhando o centro da mesa (6, 4), na distância que enquadra a folha — ' + mostra(c));
await ana.foto('48-jogadora-de-cima');

/* ---- 2. Inclinar e girar com o mouse ---- */
await arrastarFundo(ana.cmd, ana.js, 0, -150);
const inclinada = await camera(ana.js);
ok(inclinada.polar > 15 && inclinada.polar <= 85.01 && inclinada.y > 0, 'arrastar o fundo para cima INCLINA a câmera — ' + mostra(inclinada));
await arrastarFundo(ana.cmd, ana.js, 250, 0);
const girada = await camera(ana.js);
ok(Math.abs(((girada.az - inclinada.az + 540) % 360) - 180) > 15 && perto(girada.polar, inclinada.polar, 3), 'arrastar o fundo para o lado GIRA a câmera em volta da mesa — antes ' + mostra(inclinada) + '; depois ' + mostra(girada));
ok(await ana.js(`T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.nome==='Lyra'); return t.col===3 && t.lin===4;})`), 'arrastar o fundo não moveu a Lyra (o gesto era da câmera)');

/* ---- 3. Os limites de sempre ---- */
for (let i = 0; i < 4; i++) await arrastarFundo(ana.cmd, ana.js, 0, -300);
c = await camera(ana.js);
ok(c.polar <= 85.01 && c.polar > 60 && c.y > 0, 'inclinar muito: para em até 85° — nunca por baixo da mesa — ' + mostra(c));
{
  const r = JSON.parse(await ana.js(`JSON.stringify(document.querySelector('canvas.mesa-3d').getBoundingClientRect())`));
  for (let i = 0; i < 6; i++) await ana.cmd('Input.dispatchMouseEvent', { type: 'mouseWheel', x: r.left + r.width / 2, y: r.top + r.height / 2, deltaX: 0, deltaY: 4000 });
  await assentar(ana.js);
}
c = await camera(ana.js);
ok(c.d <= c.max + 0.01 && c.y > 0, `afastar com a roda: para na distância máxima (${c.d.toFixed(2)} ≤ ${c.max})`);
{
  const r = JSON.parse(await ana.js(`JSON.stringify(document.querySelector('canvas.mesa-3d').getBoundingClientRect())`));
  for (let i = 0; i < 8; i++) await ana.cmd('Input.dispatchMouseEvent', { type: 'mouseWheel', x: r.left + r.width / 2, y: r.top + r.height / 2, deltaX: 0, deltaY: -4000 });
  await assentar(ana.js);
}
c = await camera(ana.js);
ok(c.d >= c.min - 0.01 && c.y > 0, `aproximar com a roda: para na distância mínima (${c.d.toFixed(2)} ≥ ${c.min})`);
ok(c.tx >= -3 && c.tx <= 15 && c.tz >= -3 && c.tz <= 11, 'o alvo da câmera não sai do tampo da mesa');

/* ---- 4. Os botões ---- */
await botao3D(ana.js, 'Enquadrar'); await assentar(ana.js);
c = await camera(ana.js);
ok(perto(c.polar, 52, 0.5) && perto(c.tx, 6, 0.01) && perto(c.tz, 4, 0.01), '"Enquadrar": a mesa inteira, inclinada a 52° — ' + mostra(c));
await botao3D(ana.js, 'De cima'); await assentar(ana.js);
c = await camera(ana.js);
ok(deCima(c), '"De cima": volta à visão superior — ' + mostra(c));

/* ---- 5. Uma visão nova na MESMA cena não puxa a câmera ---- */
await arrastarFundo(ana.cmd, ana.js, 120, -150);
const antes = await camera(ana.js);
await cmd('Page.bringToFront');
await js(`(async()=>{const e=await T.gravado(); e.cenas[0].tokens.find(t=>t.id==='tv1').col=9; await T.trocar(e);})()`);
await ana.frente();
ok(await aguardar(`(()=>{const f=[...Mesa3D.figuras.values()].find(f=>f.texto==='Esqueleto'); return !!f && Math.abs(f.grupo.position.x - 9.5) < 0.01;})()`, ana.js), 'o Mestre move o Esqueleto: a mesa da jogadora se atualiza');
await assentar(ana.js);
c = await camera(ana.js);
ok(perto(c.polar, antes.polar, 0.2) && perto(c.az, antes.az, 0.2) && perto(c.d, antes.d, 0.02) && antes.polar > 15, 'na mesma cena, a câmera fica onde a jogadora deixou — antes ' + mostra(antes) + '; depois ' + mostra(c));

/* ---- 6. Cena nova: de cima de novo ----
   Com o amortecimento LIGADO (o padrão de quem não pediu menos
   movimento) e um embalo de giro ainda por gastar — como se a jogadora
   tivesse acabado de girar quando o Mestre troca de cena. A vista nova
   não pode herdar o embalo. */
ok(await ana.js(`Mesa3D.controles.enableDamping = true; Mesa3D.controles._sphericalDelta.phi = 0.5; Mesa3D.controles._sphericalDelta.theta = 0.8; Mesa3D.controles.enableDamping === true`), 'amortecimento ligado, com um embalo de giro guardado');
await cmd('Page.bringToFront');
ok(!(await js(`Acoes.executar('salvarCena', { nome: 'Cripta', colunas: 10, linhas: 10 }).erro || ''`)), 'o Mestre cria a Cripta (10 × 10), que vira a cena em jogo');
await ana.frente();
ok(await aguardar(`Mesa3D.colunas === 10 && Mesa3D.linhas === 10 && Conexao.visao.cena.nome === 'Cripta'`, ana.js, 100), 'a mesa da jogadora troca para a Cripta');
await assentar(ana.js);
c = await camera(ana.js);
ok(deCima(c) && perto(c.tx, 5, 0.01) && perto(c.tz, 5, 0.01), 'cena nova: a câmera começa DE CIMA, no centro da Cripta (5, 5), sem o embalo de antes — ' + mostra(c));
ok(await ana.js(`Mesa3D.controles.enableDamping === true`), '…e o amortecimento continua ligado depois');
await ana.js(`Mesa3D.controles.enableDamping = false`);   /* de volta ao "reduzir movimento" do roteiro */
ok(await ana.js(`Mesa3D.nevoaInfo.ligada === true && Mesa3D.nevoaInfo.escondidas === 100`), 'a Cripta nasce toda escondida para a jogadora (a câmera não mexeu na névoa)');

await arrastarFundo(ana.cmd, ana.js, 0, -150);
ok((await camera(ana.js)).polar > 15, 'inclinada na Cripta…');
await cmd('Page.bringToFront');
await js(`Mapa.trocarCena(Estado.cenas[0].id)`);
ok(await aguardar(`Estado.cenaAtual === Estado.cenas[0].id`), '…e o Mestre volta ao Salão (a troca de cena da tela de Mapas)');
await ana.frente();
ok(await aguardar(`Mesa3D.colunas === 12 && Mesa3D.linhas === 8`, ana.js, 100), 'a mesa da jogadora volta ao Salão');
await assentar(ana.js);
c = await camera(ana.js);
ok(deCima(c) && perto(c.tx, 6, 0.01) && perto(c.tz, 4, 0.01), 'trocar de cena de novo: de cima, no centro do Salão — ' + mostra(c));

/* ---- 7. Ir ao 2D e voltar ao 3D: abrir de novo é de cima ---- */
await arrastarFundo(ana.cmd, ana.js, 150, -150);
ok((await camera(ana.js)).polar > 15, 'inclinada no Salão…');
await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`!MesaJogador.em3D && Mesa3D.canvas.hidden`, ana.js), '…"Ver em 2D": a mesa 3D se esconde');
await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`MesaJogador.em3D && !document.querySelector('canvas.mesa-3d').hidden`, ana.js), '"Ver em 3D" de novo');
await assentar(ana.js);
c = await camera(ana.js);
ok(deCima(c), 'reabrir a mesa 3D: de cima — ' + mostra(c));
ok(await ana.js(`Mesa3D.renderer === Mesa3D.renderer && document.querySelectorAll('canvas.mesa-3d').length === 1`), 'uma mesa 3D só na página (nenhum segundo renderizador)');

/* ---- 8. O Mestre: exatamente como antes ---- */
await cmd('Page.bringToFront');
await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d"]')`);
await js(`if (!Mapa.em3D) document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`!!document.querySelector('canvas.mesa-3d') && !document.querySelector('canvas.mesa-3d').hidden && Mesa3D.figuras.size === 2`, js, 100), 'Mestre: a mesa 3D dele, com as duas figuras');
await assentar(js);
c = await camera(js);
ok(c.inicio === null, 'Mestre: a tela dele NÃO pede a câmera de cima');
ok(perto(c.polar, 52, 0.5) && perto(c.tx, 6, 0.01) && perto(c.tz, 4, 0.01), 'Mestre: a mesa abre ENQUADRADA, inclinada a 52°, como sempre — ' + mostra(c));
await arrastarFundo(cmd, js, 200, -100);
const mestreAntes = await camera(js);
await js(`document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`!Mapa.em3D`), 'Mestre: "Ver em 2D"');
await js(`document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`Mapa.em3D && !document.querySelector('canvas.mesa-3d').hidden`), 'Mestre: "Ver em 3D" de novo');
await assentar(js);
c = await camera(js);
ok(perto(c.polar, mestreAntes.polar, 0.2) && perto(c.az, mestreAntes.az, 0.2) && perto(c.d, mestreAntes.d, 0.02), 'Mestre: voltar ao 3D deixa a câmera onde ele estava (como antes) — ' + mostra(c));
await js(`Mapa.trocarCena(Estado.cenas[1].id)`);
ok(await aguardar(`Estado.cenaAtual === Estado.cenas[1].id`), 'Mestre: troca para a Cripta (a troca de cena da tela de Mapas)');
ok(await aguardar(`Mesa3D.colunas === 10 && Mesa3D.linhas === 10`, js, 100), 'Mestre: a mesa dele mostra a Cripta');
await assentar(js);
c = await camera(js);
ok(perto(c.polar, 52, 0.5) && perto(c.tx, 5, 0.01) && perto(c.tz, 5, 0.01), 'Mestre: cena nova ENQUADRA (52°), como sempre — ' + mostra(c));
await botao3D(js, 'De cima'); await assentar(js);
ok(deCima(await camera(js)), 'Mestre: o botão "De cima" dele funciona como antes');
ok(await js(`Mesa3D.nevoaInfo.ligada === false && !Mesa3D.cena3d.getObjectByName('nevoa')`), 'Mestre: nenhuma névoa na mesa dele (vê tudo)');
await js(`document.querySelector('[data-acao="ver-3d"]').click()`); await espera(300);

/* ---- Sem erros no console ---- */
const errosAna = await ana.js(`JSON.stringify(window.__errosConsole || ['a escuta sumiu'])`);
ok(errosAna === '[]', 'jogadora: nenhum erro no console — ' + errosAna);
const errosMestre = await js(`JSON.stringify(window.__errosConsole || ['a escuta sumiu'])`);
ok(errosMestre === '[]', 'Mestre: nenhum erro no console — ' + errosMestre);
/* O aviso "ResizeObserver loop completed…" é do navegador (não é
   exceção nem console.error): a mesa ajusta a própria altura dentro do
   aviso de tamanho. Fica contado, para comparar a jogadora e o Mestre. */
console.log('     (aviso do ResizeObserver: jogadora ' + await ana.js(`window.__avisosResize`) + ', Mestre ' + await js(`window.__avisosResize`) + ')');
ok(erros.length === 0, 'nenhum erro de JS nas duas páginas — ' + JSON.stringify(erros));

await ana.fechar();
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
