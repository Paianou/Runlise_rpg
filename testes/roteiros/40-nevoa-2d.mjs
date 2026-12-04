/* A NÉVOA DE GUERRA NO MAPA 2D (MESA3D.md, etapa 3).

   A névoa fica LIGADA o roteiro inteiro: é o assunto dele. O Mestre
   abre uma cena com imagem de fundo VERMELHA (de propósito: qualquer
   pixel vermelho numa célula escondida é vazamento), e a jogadora (Ana,
   Lyra) olha a aba Mesa em 2D.

   Duas formas de conferir a cobertura:
     - pela geometria: path.isPointInFill no centro e nos quatro cantos
       de cada célula (exato, sem depender de pixel);
     - pelos pixels: a planta da jogadora, como está, desenhada num
       canvas no tamanho de tela de agora — nenhum pixel vermelho dentro
       de uma célula escondida, vermelho no meio de cada revelada.
   Toda espera tem prazo (aguardar: 8 s; o resto, um passo só). */

/* ---- Mestre, Ana (Lyra) e a cena ---- */
await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Teste Névoa 2D'`);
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
await js(`document.getElementById('cenaNome').value='Cripta'; document.getElementById('cenaColunas').value='12'; document.getElementById('cenaLinhas').value='8'; document.getElementById('cenaLinhas').dispatchEvent(new Event('input')); document.getElementById('salvarCena').click()`);
await espera(300);
await js(`document.querySelector('[data-acao="trazer-grupo"]').click()`); await espera(400);
/* A imagem vermelha (um JPEG feito aqui), uma parede, um inimigo e um
   aliado (Bram, de outro jogador). A Lyra em (3, 4). */
await js(`(async()=>{const cv=document.createElement('canvas'); cv.width=120; cv.height=80; const g=cv.getContext('2d'); g.fillStyle='#ff0000'; g.fillRect(0,0,120,80); const img=cv.toDataURL('image/jpeg',0.9); const e=await T.gravado(); const c=e.cenas[0]; c.imagem=img; c.paredes=[[4,1,3,1]]; c.tokens[0].col=3; c.tokens[0].lin=4; c.tokens.push({id:'tv1',nome:'Esqueleto',inicial:'E',tipo:'inimigo',col:9,lin:3},{id:'th2',nome:'Bram',inicial:'B',tipo:'heroi',col:10,lin:6}); await T.trocar(e);})()`);
await espera(600);
ok(await js(`Estado.cenas[0].nevoa && Estado.cenas[0].nevoa.ativa === true && Nevoa.quantas(Nevoa.exploracao(Estado.cenas[0])) === 0`), 'a cena nova nasce com a névoa ligada e toda escondida');
const imagemOriginal = await js(`Estado.cenas[0].imagem`);
/* O servidor guarda a foto como arquivo (img/<hash>.jpg): o que conta
   é ela ser uma imagem válida da cena. */
ok(await js(`!!imagemDaCena(Estado.cenas[0])`), 'a cena tem a imagem de fundo (vermelha): ' + String(imagemOriginal).slice(0, 24));

/* ---- ajudantes, na página da jogadora ----
   cobre(col, lin): quantos dos 5 pontos da célula (centro e cantos,
   1 unidade para dentro) caem dentro da névoa. 5 = coberta; 0 = livre.
   pixels(escala): a planta desenhada num canvas; devolve, por célula,
   se há vermelho (vazou) e se o meio é vermelho (à mostra). */
const AJUDA = `window.__n2d = {
  svg: () => document.querySelector('.mapa-jogador > svg'),
  caminho: () => { const s = window.__n2d.svg(); return s && s.querySelector('.nevoa-planta path'); },
  cobre: (col, lin) => { const p = window.__n2d.caminho(); if (!p) return 0; const C = CELULA; const pts = [[C/2, C/2], [1, 1], [C-1, 1], [1, C-1], [C-1, C-1]]; return pts.filter(([dx, dy]) => p.isPointInFill(new DOMPoint(col*C+dx, lin*C+dy))).length; },
  pixels: async (largura, semNevoa) => {
    const s = window.__n2d.svg(); const cols = Conexao.visao.cena.colunas, lins = Conexao.visao.cena.linhas;
    /* Um SVG desenhado como imagem não busca arquivos de fora: a foto
       do mapa (img/<hash>.jpg) vai embutida numa CÓPIA da planta — sem
       isso, a conferência de pixels ficaria cega para o mapa. */
    const copia = s.cloneNode(true); copia.removeAttribute('hidden');
    /* Só a imagem, a grade e a névoa: o que vai POR CIMA da névoa
       (paredes, áreas, tokens) não tem pixel do mapa e escurece o meio
       das casas. Que fica por cima, o roteiro confere pela ordem. */
    copia.querySelectorAll('.areas-planta, .token-planta, rect[fill="#1b1f27"]').forEach((e) => e.remove());
    if (semNevoa) copia.querySelectorAll('.nevoa-planta').forEach((e) => e.remove());
    /* Desde a etapa 6.4 o mapa da jogadora é o canvas dos ladrilhos
       (ladrilhos.js), num <foreignObject> — que um SVG desenhado como
       imagem não mostra. A composição: o fundo, o canvas no quadro dele
       e, por cima, a cópia da planta sem o fundo e sem o foreignObject. */
    const caixa = s.querySelector('foreignObject.mapa-em-ladrilhos');
    const lad = caixa && caixa.querySelector('canvas');
    const quadro = caixa ? ['x', 'y', 'width', 'height'].map((k) => Number(caixa.getAttribute(k))) : null;
    if (caixa) {
      copia.querySelectorAll('foreignObject').forEach((e) => e.remove());
      const fundo = copia.querySelector('rect'); if (fundo && fundo.getAttribute('fill') === '#0a0c10') fundo.remove();
    }
    for (const im of copia.querySelectorAll('image')) {
      const href = im.getAttribute('href');
      if (href && href.indexOf('data:') !== 0) {
        const resp = await Promise.race([fetch(href), new Promise((_, n) => setTimeout(() => n(new Error('a foto do mapa não veio em 5 s')), 5000))]);
        const blob = await resp.blob();
        const dado = await new Promise((ok, n) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = () => n(new Error('a foto do mapa não leu')); l.readAsDataURL(blob); });
        im.setAttribute('href', dado);
      }
    }
    const texto = new XMLSerializer().serializeToString(copia);
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(texto.indexOf('xmlns=') === -1 ? texto.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"') : texto);
    const img = new Image(); img.src = url;
    await Promise.race([img.decode(), new Promise((_, n) => setTimeout(() => n(new Error('a planta não virou imagem em 5 s')), 5000))]);
    const altura = Math.round(largura * lins / cols);
    const cv = document.createElement('canvas'); cv.width = largura; cv.height = altura;
    const g = cv.getContext('2d');
    if (caixa) {
      const ex = largura / (cols * CELULA), ey = altura / (lins * CELULA);
      g.fillStyle = '#0a0c10'; g.fillRect(0, 0, largura, altura);
      if (lad && lad.width > 1) g.drawImage(lad, quadro[0] * ex, quadro[1] * ey, quadro[2] * ex, quadro[3] * ey);
    }
    g.drawImage(img, 0, 0, largura, altura);
    const d = g.getImageData(0, 0, largura, altura).data;
    const sx = largura / cols, sy = altura / lins; const vermelho = (i) => d[i] > 110 && d[i+1] < 70 && d[i+2] < 70;
    const res = [];
    for (let lin = 0; lin < lins; lin++) for (let col = 0; col < cols; col++) {
      let vazou = 0;
      for (let y = Math.ceil(lin*sy) + 1; y < Math.floor((lin+1)*sy) - 1; y++) for (let x = Math.ceil(col*sx) + 1; x < Math.floor((col+1)*sx) - 1; x++) if (vermelho((y*largura + x)*4)) vazou++;
      const meio = vermelho((Math.floor((lin+0.5)*sy)*largura + Math.floor((col+0.25)*sx))*4);
      res.push({ col, lin, vazou, meio });
    }
    return res;
  }
};`;
/* Confere a planta inteira contra a exploração: cada célula escondida
   coberta (geometria) e sem vermelho (pixels); cada explorada livre e
   vermelha no meio. Devolve a lista de problemas (vazia = certo). */
const conferirPlanta = async (largura) => JSON.parse(await ana.js(`(async()=>{ ${AJUDA}
  /* Os ladrilhos da exploração de agora já chegaram (até 10 s). */
  for (let i = 0; i < 100 && window.Ladrilhos && Conexao.visao.cena.mapa && !(Ladrilhos.atual && Ladrilhos.atual.estado === 'pronto' && !Ladrilhos.atual.ocupado); i++) await new Promise(r => setTimeout(r, 100));
  const v = Conexao.visao.cena; const m = Nevoa.doTexto(v.nevoa.exploradas, v.colunas, v.linhas);
  const px = await window.__n2d.pixels(${largura});
  const erros = [];
  px.forEach(c => {
    const exp = m.celulas[c.lin*v.colunas + c.col] === 1;
    const cobre = window.__n2d.cobre(c.col, c.lin);
    if (!exp && cobre !== 5) erros.push('escondida (' + c.col + ',' + c.lin + ') só ' + cobre + '/5 pontos cobertos');
    if (!exp && c.vazou) erros.push('escondida (' + c.col + ',' + c.lin + ') com ' + c.vazou + ' pixels do mapa');
    if (exp && cobre !== 0) erros.push('explorada (' + c.col + ',' + c.lin + ') coberta em ' + cobre + '/5 pontos');
    if (exp && !c.meio) erros.push('explorada (' + c.col + ',' + c.lin + ') sem o mapa no meio');
  });
  return JSON.stringify(erros.slice(0, 6));
})()`));

/* ---- Jogadora: a aba Mesa, em 2D, tudo escondido ---- */
await ana.frente();
await ana.js(`try { localStorage.setItem('plainus:mapa-3d', '0'); } catch (e) {} if (window.MesaJogador) MesaJogador.em3D = false;`);
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(300);
ok(await aguardar(`!!document.querySelector('.mapa-jogador > svg .nevoa-planta')`, ana.js), 'jogadora: a planta tem a camada de névoa');
ok(await ana.js(`document.querySelector('.mapa-jogador .nevoa-planta').getAttribute('data-escondidas') === '96'`), 'tudo escondido: as 96 células cobertas');
let falhas = await conferirPlanta(480);
ok(falhas.length === 0, 'tudo escondido: nenhuma célula com o mapa à mostra (geometria e pixels) ' + falhas.join('; '));
/* Sem a camada de névoa: desde a etapa 6.4 o mapa chega em ladrilhos, e
   a célula escondida já vem PRETA do servidor — tirar a névoa não mostra
   nada. (Que a conferência não está cega, as células exploradas provam
   adiante: cada uma tem de mostrar o vermelho no meio.) */
ok(await ana.js(`window.__n2d.pixels(480, true).then(px => px.filter(c => c.vazou > 0).length)`) === 0, 'sem a camada de névoa, nenhuma das 96 células tem o mapa (o escondido não chegou ao navegador)');
ok(await ana.js(`document.querySelectorAll('.mapa-jogador .nevoa-planta path').length === 1`), 'a névoa é um path só (um elemento, não 96)');
ok(await ana.js(`/ainda não foi explorada/.test(document.querySelector('.mapa-jogador > svg').getAttribute('aria-label'))`), 'o leitor de tela ouve que parte da cena não foi explorada');

/* O mapa: desde a etapa 6.4, o canvas dos ladrilhos (sem endereço). */
ok(await ana.js(`(()=>{const s=document.querySelector('.mapa-jogador > svg'); const f=s.querySelector('foreignObject.mapa-em-ladrilhos > canvas'); return !!f && f === Ladrilhos.atual.canvas && !s.querySelector('image') && Conexao.visao.cena.imagem === null;})()`) && /^img\//.test(imagemOriginal), 'o mapa da jogadora é o canvas dos ladrilhos (a visão não traz o endereço da imagem)');
const ordem = (seletorA, seletorB) => ana.js(`(()=>{const s=document.querySelector('.mapa-jogador > svg'); const a=s.querySelector(${JSON.stringify(seletorA)}), b=s.querySelector(${JSON.stringify(seletorB)}); return !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);})()`);
ok(await ordem('foreignObject.mapa-em-ladrilhos', '.nevoa-planta'), 'a névoa vem depois do mapa (por cima dele)');

/* Heróis no escuro: a própria e o aliado, por cima da névoa (decisão B). */
ok(await ana.js(`(()=>{const s=document.querySelector('.mapa-jogador > svg'); return ['Lyra','Bram'].every(n=>[...s.querySelectorAll('.token-planta')].some(g=>g.textContent.indexOf(n)!==-1));})()`), 'Lyra e Bram aparecem na planta, mesmo no escuro');
ok(await ordem('.nevoa-planta', '.token-meu, .token-planta'), 'os tokens vêm depois da névoa (por cima dela)');
ok(await ana.js(`(()=>{const t=JSON.stringify(Conexao.visao); return t.indexOf('Esqueleto')===-1 && t.indexOf('tv1')===-1 && document.querySelector('.mapa-jogador > svg').textContent.indexOf('Esqueleto')===-1;})()`), 'o inimigo escondido não chega nem aparece');

/* ---- A Visão Geral do Mestre: o mapa completo, sem névoa ---- */
await cmd('Page.bringToFront');
await ir('mestre.html');
ok(await aguardar(`!!document.querySelector('.mapa > svg')`), 'Mestre: a miniatura da cena na Visão Geral');
ok(await js(`(()=>{const s=document.querySelector('.mapa > svg'); return !s.querySelector('.nevoa-planta') && !!s.querySelector('image') && [...s.querySelectorAll('.token-planta')].some(g=>g.textContent.indexOf('Esqueleto')!==-1);})()`), 'Mestre: sem névoa na miniatura — imagem e o Esqueleto à vista');

/* ---- Tempo real: o Mestre revela uma sala ---- */
const sala = `Nevoa.paraTexto(Nevoa.forma(12, 8, { forma: 'retangulo', de: { col: 2, lin: 2 }, ate: { col: 5, lin: 6 } }))`;
ok(!(await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'revelar', celulas: ${sala} }).erro || ''`)), 'o Mestre revela a sala (colunas 2 a 5, linhas 2 a 6)');
await ana.frente();
ok(await aguardar(`(document.querySelector('.mapa-jogador .nevoa-planta')||{getAttribute:()=>''}).getAttribute('data-escondidas') === '76'`, ana.js), 'jogadora, sem recarregar: 20 células à mostra, 76 cobertas');
falhas = await conferirPlanta(480);
ok(falhas.length === 0, 'sala revelada: cada célula certa (geometria e pixels) ' + falhas.join('; '));
ok(await ana.js(`window.__n2d.cobre(3, 4) === 0 && window.__n2d.cobre(6, 4) === 5 && window.__n2d.cobre(1, 2) === 5`), 'a borda: (3,4) livre; (6,4) e (1,2), logo ao lado, cobertas');
ok(await ana.js(`Conexao.visao.cena.paredes.length === 1`) && await ordem('.nevoa-planta', 'rect[fill="#1b1f27"]'), 'a parede que fecha a sala (linha 1) chega e fica por cima da névoa');

/* Áreas: a do Mestre (centro na sala) e a da Lyra, por cima da névoa. */
await cmd('Page.bringToFront');
ok(!(await js(`Acoes.executar('marcarArea', { cenaId: Estado.cenas[0].id, x: 3.5, y: 3.5, raio: 3 }).erro || ''`)), 'o Mestre marca uma área no meio da sala');
await ana.frente();
await ana.js(`Conexao.acaoJogador('marcarMinhaArea', { x: 4, y: 5, raio: 3 })`);
ok(await aguardar(`document.querySelectorAll('.mapa-jogador .areas-planta > g').length === 2`, ana.js), 'jogadora: as duas áreas na planta');
ok(await ordem('.nevoa-planta', '.areas-planta'), 'as áreas vêm depois da névoa (por cima dela)');

/* ---- Tamanho de tela e zoom ---- */
for (const [w, fator] of [[420, 1], [1400, 1], [900, 1.5], [700, 2]]) {
  await ana.cmd('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: fator, mobile: w < 600 });
  await espera(400);
  const r = JSON.parse(await ana.js(`(()=>{const s=document.querySelector('.mapa-jogador > svg'); const b=s.getBoundingClientRect(); const c=s.querySelector('.nevoa-planta path').getBBox(); return JSON.stringify({w:b.width, h:b.height, vb:s.getAttribute('viewBox'), bx:[c.x,c.y,c.width,c.height]});})()`));
  ok(r.vb === '0 0 480 320' && Math.abs(r.w / r.h - 1.5) < 0.02, `${w}px, zoom ${fator}: a planta mantém a proporção da grade (${Math.round(r.w)}×${Math.round(r.h)})`);
  falhas = await conferirPlanta(Math.round(r.w * fator));
  ok(falhas.length === 0, `${w}px, zoom ${fator}: a névoa continua na grade, célula por célula, no tamanho da tela (${Math.round(r.w * fator)} px) ` + falhas.join('; '));
}
await ana.cmd('Emulation.clearDeviceMetricsOverride');
await espera(300);
await ana.foto('40-jogadora-nevoa-2d');

/* ---- Revelar tudo, esconder tudo, desligar ---- */
await cmd('Page.bringToFront');
await js(`Acoes.executar('revelarTudo', { cenaId: Estado.cenas[0].id })`);
await ana.frente();
ok(await aguardar(`(document.querySelector('.mapa-jogador .nevoa-planta')||{getAttribute:()=>''}).getAttribute('data-escondidas') === '0'`, ana.js), 'revelar tudo: nenhuma célula coberta');
falhas = await conferirPlanta(480);
ok(falhas.length === 0 && await ana.js(`!/ainda não foi explorada/.test(document.querySelector('.mapa-jogador > svg').getAttribute('aria-label'))`), 'revelar tudo: o mapa inteiro à mostra ' + falhas.join('; '));
ok(await ana.js(`Conexao.visao.cena.tokens.some(t=>t.nome==='Esqueleto')`), '…e o Esqueleto aparece');

await cmd('Page.bringToFront');
await js(`Acoes.executar('esconderTudo', { cenaId: Estado.cenas[0].id })`);
await ana.frente();
ok(await aguardar(`(document.querySelector('.mapa-jogador .nevoa-planta')||{getAttribute:()=>''}).getAttribute('data-escondidas') === '96'`, ana.js), 'esconder tudo: as 96 cobertas de novo');
falhas = await conferirPlanta(480);
ok(falhas.length === 0, 'esconder tudo: nada do mapa à mostra ' + falhas.join('; '));

await cmd('Page.bringToFront');
await js(`Acoes.executar('ligarNevoa', { cenaId: Estado.cenas[0].id, ativa: false })`);
await ana.frente();
ok(await aguardar(`!!document.querySelector('.mapa-jogador > svg') && !document.querySelector('.mapa-jogador .nevoa-planta') && Conexao.visao.cena.nevoa === null`, ana.js), 'névoa desligada: sem camada nenhuma');

/* ---- Na dúvida, escondido: o desenho com dados errados ----
   Direto no Planta.desenhar, com cópias da cena (nada vai ao servidor). */
const defeito = (mexe) => ana.js(`(()=>{ const c=JSON.parse(JSON.stringify(Conexao.visao.cena)); ${mexe}; const s=Planta.desenhar(c,{nevoa:'jogador'}); const g=s.querySelector('.nevoa-planta'); return g ? g.getAttribute('data-escondidas') : 'sem névoa'; })()`);
ok(await defeito(`delete c.nevoa`) === '96', 'campo da névoa ausente: tudo coberto');
ok(await defeito(`c.nevoa = { exploradas: '###' }`) === '96', 'texto estragado: tudo coberto');
ok(await defeito(`c.nevoa = { exploradas: 'A'.repeat(500) }`) === '96', 'texto grande demais: tudo coberto');
ok(await defeito(`c.nevoa = 'x'`) === '96', 'névoa que não é objeto: tudo coberto');
/* O nevoa.js é um const global (não dá para tirar da página): a mesma
   função roda num escopo em que o nome Nevoa não existe. */
ok(await defeito(`c.nevoa = { exploradas: Nevoa.paraTexto(Nevoa.criar(12, 8, true)) }; const semRegra = new Function('Nevoa', 'cena', 'return (' + Planta.desenharNevoa.toString() + ')(cena)'); return semRegra(undefined, c).getAttribute('data-escondidas')`) === '96', 'nevoa.js ausente: tudo coberto (mesmo com tudo explorado no dado)');
ok(await defeito(`c.nevoa = { exploradas: Nevoa.paraTexto(Nevoa.criar(12, 8, true)) }`) === '0', '…e, com o nevoa.js, o mesmo dado deixa tudo à mostra (o teste acima não é falso positivo)');
ok(await defeito(`c.nevoa = null`) === 'sem névoa', 'cena.nevoa === null (o servidor dizendo "desligada"): sem névoa');
ok(await ana.js(`(()=>{ const c=JSON.parse(JSON.stringify(Conexao.visao.cena)); c.nevoa={exploradas:''}; return !Planta.desenhar(c).querySelector('.nevoa-planta'); })()`), 'sem pedir (a miniatura do Mestre): nunca desenha névoa');

/* ---- O 3D não mudou nesta etapa ---- */
await cmd('Page.bringToFront');
await js(`Acoes.executar('ligarNevoa', { cenaId: Estado.cenas[0].id, ativa: true })`);
await ana.frente();
ok(await aguardar(`!!document.querySelector('.mapa-jogador .nevoa-planta')`, ana.js), 'névoa ligada de novo: a camada volta');
if (await ana.js(`!!window.Mesa3D && Mesa3D.disponivel() && !!document.querySelector('[data-acao="ver-3d-jogador"]')`)) {
  await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
  ok(await aguardar(`!!document.querySelector('canvas.mesa-3d') && document.querySelector('.mapa-jogador > svg').hasAttribute('hidden')`, ana.js), '3D: a mesa aparece e a planta 2D fica escondida, como antes');
  ok(await ana.js(`document.querySelectorAll('.nevoa-planta').length === 1 && !!document.querySelector('.mapa-jogador > svg .nevoa-planta')`), '3D: nada de névoa nova fora da planta (a do 3D é a etapa 5)');
  await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
  ok(await aguardar(`(()=>{const s=document.querySelector('.mapa-jogador > svg'); return !!s && !s.hasAttribute('hidden') && s.querySelector('.nevoa-planta').getAttribute('data-escondidas')==='96';})()`, ana.js), 'de volta ao 2D: a planta reaparece com a névoa inteira');
}
else ok(false, 'o 3D não está disponível nesta máquina: a troca 2D/3D não foi conferida');
await ana.fechar();
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
