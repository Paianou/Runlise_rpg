/* O LOTE DE LADRILHOS QUE CHEGA ATRASADO (MESA3D.md, etapa 7).
   publico/ladrilhos.js: um lote pedido ANTES de a Mestre esconder
   células pode chegar DEPOIS da visão nova, ainda com elas à mostra; e
   uma resposta velha pode chegar depois de uma nova. As regras:
     - todo ladrilho pintado passa pela exploração de AGORA (cobrirBloco);
     - um bloco pintado por um pedido mais novo não é repintado por uma
       resposta mais velha (o número do pedido).

   A PORTEIRA (só neste teste). Para o atraso ser certo, e não sorte de
   relógio, o teste embrulha Ladrilhos.pedir: o SERVIDOR responde de
   verdade (com a exploração da hora do pedido), e a resposta fica presa
   no navegador até o teste soltar — como um lote lento na rede. Nada do
   servidor nem da regra é trocado.

   O mapa (520×360, calibrado, margem AMARELA de 20 px; células de 40 px):
     verde/azul alternados; (8..9, 1..2) MAGENTA; (8..9, 5..6) VERMELHO;
     (2..3, 6..7) LARANJA. A party explorou as colunas 0..7.
   Cenários:
     1-2. lote a caminho; a Mestre esconde antes de ele chegar: ao ser
          pintado, o que está escondido continua preto;
     3.   o mesmo, com a conexão caindo antes de o lote chegar;
     4.   reconexão: o mapa inteiro volta ao estado certo;
     5.   resposta velha chegando depois da nova: não sobrescreve.
   Toda espera tem prazo. */

await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Lote atrasado'`);
await clicarENavegar(`document.getElementById('btnCriar').click()`);
await js(`const b=()=>document.getElementById('btnAvancar').click(); b(); document.getElementById('premissa').value='p'; document.getElementById('cenario').value='c'; b(); b(); b(); b();`);
await clicarENavegar(`document.getElementById('btnAvancar').click()`);
const codigo = await js(`Estado.campanha.codigo`);

const ana = await novaAba();
await ana.ir('index.html');
await ana.js(`document.getElementById('nome').value='Ana'; document.getElementById('codigo').value=${JSON.stringify(codigo)};`);
await ana.navegarPor(`document.getElementById('btnEntrar').click()`);
await ana.js(`try { localStorage.setItem('plainus:mapa-3d', '0'); } catch (e) {} if (window.MesaJogador) MesaJogador.em3D = false;`);
await ana.js(digita('#f-nome', 'Lyra') + digita('#f-raca', 'Elfa') + digita('#f-classe', 'Maga'));
await ana.js(`document.querySelector('[data-acao="salvar-ficha"]').click()`); await espera(500);
await ana.js(`(async()=>{for(let i=0;i<20&&!document.querySelector('.tour-pular');i++)await new Promise(r=>setTimeout(r,100));const b=document.querySelector('.tour-pular');if(b)b.click();})()`); await espera(300);

/* ---- a Mestre: o mapa e a névoa ---- */
const COR = `(c, l) => (c >= 8 && c <= 9 && l >= 1 && l <= 2) ? [210, 0, 210] : (c >= 8 && c <= 9 && l >= 5 && l <= 6) ? [230, 0, 0] : (c >= 2 && c <= 3 && l >= 6) ? [240, 140, 0] : ((c + l) % 2 === 0 ? [0, 170, 0] : [0, 0, 190])`;
await cmd('Page.bringToFront');
await ir('mapas.html');
await js(`(async()=>{ const cor = ${COR}; const cv = document.createElement('canvas'); cv.width = 520; cv.height = 360; const g = cv.getContext('2d');
  g.fillStyle = 'rgb(230,230,0)'; g.fillRect(0, 0, 520, 360);
  for (let l = 0; l < 8; l++) for (let c = 0; c < 12; c++) { const k = cor(c, l); g.fillStyle = 'rgb(' + k.join(',') + ')'; g.fillRect(20 + c * 40, 20 + l * 40, 40, 40); }
  const e = await T.gravado();
  e.cenas = (e.cenas || []).concat([{ id: 'lote', nome: 'Lote', colunas: 12, linhas: 8, imagem: cv.toDataURL('image/jpeg', 0.92),
    grade: { x0: 20 / 520, y0: 20 / 360, lado: 40 / 520, proporcao: 360 / 520 }, nevoa: Nevoa.nova(12, 8), paredes: [], tokens: [], marcadores: [], areas: [] }]);
  e.cenaAtual = 'lote'; await T.trocar(e); return true; })()`);
ok(await aguardar(`Estado.cenas.some(c => c.id === 'lote' && /^img\\//.test(c.imagem) && !!c.grade && !!c.nevoa)`), 'Mestre: a cena com o mapa calibrado e a névoa');
await js(`Acoes.executar('escolherCena', { id: 'lote' })`);
const forma = (c0, l0, c1, l1) => `Nevoa.paraTexto(Nevoa.forma(12, 8, { forma: 'retangulo', de: { col: ${c0}, lin: ${l0} }, ate: { col: ${c1}, lin: ${l1} } }))`;
const pintar = async (modo, c0, l0, c1, l1) => { await cmd('Page.bringToFront'); await js(`Acoes.executar('pintarNevoa', { cenaId: 'lote', modo: '${modo}', celulas: ${forma(c0, l0, c1, l1)} })`); await ana.frente(); };
await pintar('revelar', 0, 0, 7, 7);

/* ---- a jogadora: ajudas, e a porteira ---- */
await ana.frente();
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(500);
await ana.js(`
window.__cor = ${COR};
window.__ret = (c, l, folga) => { const p = Ladrilhos.atual.plano; return [Math.round((c - p.qx) * p.sx) + folga, Math.round((l - p.qy) * p.sy) + folga, Math.round(p.sx) - 2 * folga, Math.round(p.sy) - 2 * folga]; };
window.__max = (c, l) => { const r = __ret(c, l, 4); const d = Ladrilhos.atual.ctx.getImageData(r[0], r[1], r[2], r[3]).data; let m = 0; for (let i = 0; i < d.length; i += 4) m = Math.max(m, d[i], d[i + 1], d[i + 2]); return m; };
window.__preta = (c, l) => __max(c, l) < 30;
window.__certo = (c, l) => { const r = __ret(c, l, 0); const d = Ladrilhos.atual.ctx.getImageData(r[0] + (r[2] >> 1), r[1] + (r[3] >> 1), 1, 1).data, e = __cor(c, l); return [0, 1, 2].every(i => Math.abs(d[i] - e[i]) <= 60); };
window.__regiaoPreta = (c0, l0, c1, l1) => { for (let l = l0; l <= l1; l++) for (let c = c0; c <= c1; c++) if (!__preta(c, l)) return false; return true; };
window.__regiaoCerta = (c0, l0, c1, l1) => { for (let l = l0; l <= l1; l++) for (let c = c0; c <= c1; c++) if (!__certo(c, l)) return false; return true; };
window.__margemPreta = () => { const cv = Ladrilhos.atual.canvas, d = Ladrilhos.atual.ctx.getImageData(0, 0, cv.width, cv.height).data; let n = 0;
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { if (x >= 16 && x < 504 && y >= 16 && y < 344) continue; const i = (y * cv.width + x) * 4; if (Math.max(d[i], d[i + 1], d[i + 2]) > 40) n++; } return n; };
window.__explorada = (c, l) => Nevoa.doTexto(Conexao.visao.cena.nevoa.exploradas, 12, 8).celulas[l * 12 + c] === 1;
/* O mapa inteiro, célula por célula, contra a exploração de agora. */
window.__tudoCerto = () => { const ruins = []; for (let l = 0; l < 8; l++) for (let c = 0; c < 12; c++) { const ok = __explorada(c, l) ? __certo(c, l) : __preta(c, l); if (!ok) ruins.push(c + ',' + l); } const m = __margemPreta(); if (m) ruins.push('margem:' + m); return ruins; };
window.__pedir = (ev, d) => new Promise(r => Conexao.socket.timeout(8000).emit(ev, d, (e, x) => r(e ? { erro: 'tempo' } : x)));
window.__portao = { prender: 0, presos: [] };
const __pedirOriginal = Ladrilhos.pedir;
Ladrilhos.pedir = function (ev, d) {
  const p = __pedirOriginal.call(this, ev, d);
  if (ev !== 'mapa:ladrilhos' || __portao.prender <= 0) return p;
  __portao.prender--;
  return p.then(r => new Promise(soltar => __portao.presos.push({ r, d, soltar: () => soltar(r) })));
};
window.__soltar = () => { const l = __portao.presos.splice(0); l.forEach(x => x.soltar()); return l.length; };
window.__marcaPresa = (bloco) => { for (const x of __portao.presos) { const l = (x.r.ladrilhos || []).find(t => t[0] === bloco); if (l) return l[1]; } return null; };
/* A VIGIA DAS MARCAS (etapa G). A marca do lote velho pode durar só uma
   ida e volta ao servidor (a rodada seguinte já a troca): procurá-la de
   tempos em tempos é corrida. Em vez disso, cada marca gravada num bloco
   vigiado entra no histórico NO INSTANTE em que o ladrilhos.js a grava
   (ele pinta, cobre o escondido e SÓ ENTÃO grava a marca — tudo no mesmo
   passo), com a região conferida nesse mesmo instante. Só observa: a
   marca é gravada pelo próprio Map, como sempre. */
window.__vigias = {};            /* bloco → [c0, l0, c1, l1] da região que tem de estar preta */
window.__historico = [];
window.__ouvintesMarca = [];
window.__ligarVigia = () => {
  const m = Ladrilhos.atual.marcas;
  if (m === window.__marcasVigiadas) return true;
  const gravar = m.set;
  m.set = function (bloco, marca) {
    const r = gravar.call(this, bloco, marca);
    const g = __vigias[bloco];
    if (g) {
      __historico.push({ bloco: bloco, marca: marca, preta: __regiaoPreta(g[0], g[1], g[2], g[3]), t: Math.round(performance.now() * 10) / 10 });
      __ouvintesMarca.splice(0).forEach(f => f());
    }
    return r;
  };
  window.__marcasVigiadas = m;
  return true;
};
/* Espera o EVENTO (a marca gravada), não um instante de sorte; o prazo é só um teto. */
window.__esperarMarca = (bloco, marca, ms) => new Promise(resolver => {
  const tem = () => __historico.some(h => h.bloco === bloco && h.marca === marca);
  if (tem()) return resolver(true);
  const relogio = setTimeout(() => resolver(false), ms);
  const ouvir = () => { if (tem()) { clearTimeout(relogio); resolver(true); } else __ouvintesMarca.push(ouvir); };
  __ouvintesMarca.push(ouvir);
});
window.__doBloco = (bloco) => JSON.stringify(__historico.filter(h => h.bloco === bloco));
true`);
const PRONTO = `!!Ladrilhos.atual && Ladrilhos.atual.estado === 'pronto' && !Ladrilhos.atual.ocupado && !!Ladrilhos.atual.plano && Ladrilhos.atual.cenaId === 'lote'`;
ok(await aguardar(`${PRONTO} && Ladrilhos.atual.canvas.width === 520 && Ladrilhos.atual.plano.celulasPorBloco === 4`, ana.js, 150), 'jogadora: o mapa montado (520×360, blocos de 4×4 células)');
const inicio = JSON.parse(await ana.js(`JSON.stringify(__tudoCerto())`));
ok(inicio.length === 0, 'ponto de partida: colunas 0..7 com a cor certa, 8..11 e a margem pretas — ' + JSON.stringify(inicio));

/* ==== 1-2. lote a caminho; a Mestre esconde antes de ele chegar ==== */
await ana.js(`__portao.prender = 99`);
await pintar('revelar', 8, 1, 9, 2);
ok(await aguardar(`__marcaPresa('2,0') !== null`, ana.js, 150), '1. a Mestre revela (8..9, 1..2): o lote com o bloco 2,0 sai do servidor e fica a caminho (preso na porteira)');
const marcaVelha = await ana.js(`__marcaPresa('2,0')`);
ok(await ana.js(`__regiaoPreta(8, 1, 9, 2) && Ladrilhos.atual.ocupado`), '…o canvas ainda não tem nada dali (o lote não chegou), e a rodada está em andamento');
await pintar('esconder', 8, 1, 9, 2);
ok(await aguardar(`!__explorada(8, 1) && !__explorada(9, 2)`, ana.js, 150), '1. a Mestre esconde de novo, ANTES de o lote chegar: a visão nova já está na jogadora');
await ana.js(`__vigias['2,0'] = [8, 1, 9, 2]; __ligarVigia()`);
await ana.js(`__soltar()`);
ok(await ana.js(`__esperarMarca('2,0', ${JSON.stringify(marcaVelha)}, 15000)`), '2. o lote velho chega e é pintado (a marca dele foi aplicada)');
const h2 = JSON.parse(await ana.js(`__doBloco('2,0')`));
ok(h2.length >= 1 && h2[0].marca === marcaVelha && h2[0].preta === true, '2. …no INSTANTE em que a marca velha foi gravada, a área escondida estava preta (o magenta do lote velho foi coberto no mesmo passo) — ' + JSON.stringify(h2[0]));
const r2 = await ana.js(`JSON.stringify({ preta: __regiaoPreta(8, 1, 9, 2), max: Math.max(__max(8, 1), __max(9, 1), __max(8, 2), __max(9, 2)) })`);
ok(JSON.parse(r2).preta, '2. …e a área escondida antes da chegada CONTINUA PRETA no mesmo instante (o magenta do lote velho não aparece) — ' + r2);
/* A rodada seguinte (a exploração mudou no meio): o bloco 2,0 agora não
   tem nada visível — o plano diz marca 0 e ele é pintado de preto aqui,
   sem pedir ladrilho. */
ok(await aguardar(`${PRONTO} && Ladrilhos.atual.marcas.get('2,0') === 0 && __portao.presos.length === 0`, ana.js, 150), '1. a rodada seguinte já veio: o bloco 2,0 ficou com a marca de agora (nada visível), sem pedir ladrilho');
const s2 = JSON.parse(await ana.js(`JSON.stringify({ historico: JSON.parse(__doBloco('2,0')), mesmoMapa: Ladrilhos.atual.marcas === __marcasVigiadas })`));
console.log('     (a marca velha do bloco 2,0 durou ' + (s2.historico.length === 2 ? (s2.historico[1].t - s2.historico[0].t).toFixed(1) + ' ms' : '?') + ' até a rodada seguinte trocá-la)');
ok(s2.mesmoMapa && s2.historico.length === 2 && s2.historico[0].marca === marcaVelha && s2.historico[1].marca === 0 && s2.historico.every(h => h.preta), '1-2. a sequência exata do bloco 2,0: a marca VELHA (lote atrasado) e depois 0 (a rodada seguinte) — nenhuma outra, e preta nas duas — ' + JSON.stringify(s2));
ok(await ana.js(`__regiaoPreta(8, 1, 9, 2)`), '…e a área continua preta');
await ana.js(`__portao.prender = 0; __soltar()`);
const plano1 = JSON.parse(await ana.js(`(async()=>{ const p = await __pedir('mapa:plano', { cenaId: 'lote' }); return JSON.stringify(p.blocos.filter(b => Ladrilhos.atual.marcas.get(b[0]) !== b[5]).map(b => b[0])); })()`));
ok(plano1.length === 0, '1. as marcas do canvas batem com o plano do servidor (nenhum bloco desatualizado) — ' + JSON.stringify(plano1));
const r1 = JSON.parse(await ana.js(`JSON.stringify(__tudoCerto())`));
ok(r1.length === 0, '1. o mapa inteiro certo: explorado com cor, escondido e margem pretos — ' + JSON.stringify(r1));

/* ==== 3. o mesmo, com a conexão caindo antes de o lote chegar ==== */
await ana.js(`__portao.prender = 99`);
await pintar('revelar', 8, 5, 9, 6);
ok(await aguardar(`__marcaPresa('2,1') !== null`, ana.js, 150), '3. a Mestre revela (8..9, 5..6): o lote do bloco 2,1 fica a caminho');
const marcaVelha3 = await ana.js(`__marcaPresa('2,1')`);
await pintar('esconder', 8, 5, 9, 6);
ok(await aguardar(`!__explorada(8, 5) && !__explorada(9, 6)`, ana.js, 150), '3. a Mestre esconde de novo: a visão nova chega');
await ana.js(`(Conexao.socket.disconnect(), true)`);
ok(await aguardar(`!Conexao.socket.connected`, ana.js), '3. a conexão da jogadora cai');
await ana.js(`__vigias['2,1'] = [8, 5, 9, 6]; __ligarVigia()`);
await ana.js(`__soltar()`);
ok(await ana.js(`__esperarMarca('2,1', ${JSON.stringify(marcaVelha3)}, 15000)`), '3. o lote velho chega com a conexão caída, e é pintado');
const h3 = JSON.parse(await ana.js(`__doBloco('2,1')`));
ok(h3.length === 1 && h3[0].marca === marcaVelha3 && h3[0].preta === true, '3. …e no instante da gravação a área já estava preta — ' + JSON.stringify(h3));
ok(await ana.js(`__regiaoPreta(8, 5, 9, 6)`), '3. …e a área escondida continua preta (o vermelho do lote velho não aparece), sem depender de outra rodada');
await espera(1500);
const r3 = JSON.parse(await ana.js(`JSON.stringify({ desligada: !Conexao.socket.connected, preta: __regiaoPreta(8, 5, 9, 6), ruins: __tudoCerto() })`));
ok(r3.desligada && r3.preta && r3.ruins.length === 0, '3. 1,5 s depois, ainda desconectada: a área segue preta e o mapa inteiro está certo — ' + JSON.stringify(r3));

/* ==== 4. reconexão: o estado certo volta ==== */
await ana.js(`__portao.prender = 0; __soltar(); (Conexao.socket.connect(), true)`);
ok(await aguardar(`Conexao.socket.connected && Conexao.entrou && ${PRONTO} && Ladrilhos.atual.marcas.get('2,1') !== ${JSON.stringify(marcaVelha3)}`, ana.js, 150), '4. reconectou: uma rodada nova troca o bloco 2,1 pelo de agora');
const plano4 = JSON.parse(await ana.js(`(async()=>{ const p = await __pedir('mapa:plano', { cenaId: 'lote' }); return JSON.stringify(p.blocos.filter(b => Ladrilhos.atual.marcas.get(b[0]) !== b[5]).map(b => b[0])); })()`));
const r4 = JSON.parse(await ana.js(`JSON.stringify(__tudoCerto())`));
ok(plano4.length === 0 && r4.length === 0, '4. as marcas batem com o servidor e o mapa inteiro está certo — ' + JSON.stringify({ desatualizados: plano4, ruins: r4 }));

/* ==== 5. resposta velha chegando depois da nova ==== */
await pintar('esconder', 2, 6, 3, 7);
ok(await aguardar(`${PRONTO} && !__explorada(2, 6) && __regiaoPreta(2, 6, 3, 7)`, ana.js, 150), '5. a Mestre esconde (2..3, 6..7): preto');
await ana.js(`__portao.prender = 1; window.__loteA = Ladrilhos.lote(Ladrilhos.atual, ['0,1']).then(r => (window.__fimA = r || {}, r)); true`);
ok(await aguardar(`__marcaPresa('0,1') !== null`, ana.js, 150), '5. um pedido A (com a área ainda escondida) sai e fica a caminho');
const marcaA = await ana.js(`__marcaPresa('0,1')`);
await pintar('revelar', 2, 6, 3, 7);
ok(await aguardar(`${PRONTO} && __explorada(2, 6) && __regiaoCerta(2, 6, 3, 7) && Ladrilhos.atual.marcas.get('0,1') !== ${JSON.stringify(marcaA)}`, ana.js, 150), '5. a Mestre revela: a resposta NOVA (B) chega antes e pinta o laranja');
const marcaB = await ana.js(`Ladrilhos.atual.marcas.get('0,1')`);
await ana.js(`__soltar()`);
ok(await aguardar(`!!window.__fimA`, ana.js, 150), '5. a resposta VELHA (A) chega depois');
const r5 = JSON.parse(await ana.js(`JSON.stringify({ certa: __regiaoCerta(2, 6, 3, 7), marca: Ladrilhos.atual.marcas.get('0,1'), ruins: __tudoCerto() })`));
ok(r5.certa && r5.marca === marcaB && r5.ruins.length === 0, '5. …e NÃO sobrescreve: o laranja continua, a marca continua a da resposta nova, o mapa inteiro certo — ' + JSON.stringify(r5));

/* ---- o fluxo normal, sem a porteira: nada mudou ---- */
await pintar('revelar', 8, 0, 11, 3);
ok(await aguardar(`${PRONTO} && __explorada(10, 0) && __tudoCerto().length === 0 && __regiaoCerta(8, 1, 9, 2)`, ana.js, 150), 'fluxo normal: revelar (8..11, 0..3) traz o magenta e tudo segue certo');
await pintar('esconder', 8, 0, 11, 3);
ok(await aguardar(`${PRONTO} && !__explorada(10, 0) && __tudoCerto().length === 0`, ana.js, 150), 'fluxo normal: esconder de novo deixa tudo preto ali');

await ana.fechar();
ok(erros.length === 0, 'nenhum erro de JS nas duas abas');
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
