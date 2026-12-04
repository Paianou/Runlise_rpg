/* DESEMPENHO DA MESA COM DOIS JOGADORES (MESA3D.md, etapa E). MEDE — não
   inventa: tudo aqui é medido nesta máquina, no Edge sem janela (o
   WebGL dele pode ser bem diferente de uma placa de vídeo de verdade).
   Nenhum número vira FPS: o Edge sem janela desenha só quando pedem.

   Mapas: pequeno 480×320, médio 1600×1067 (o maior que o site envia),
   grande 3000×2000 e largo 4800×1600 (7,7 MP, perto do teto REAL dos
   ladrilhos); e um gigante 4800×3200 (15,4 MP), que o servidor de
   ladrilhos não consegue decodificar (MESA3D.md, etapa E) e, desde a
   etapa F, recusa pelo cabeçalho: ali se confere que a recusa é SEGURA
   (o jogador fica no escuro, nada vaza, e não fica tentando de novo).
   Placas simuladas de 2048, 4096 e 8192.

   Para cada placa × mapa, com os DOIS jogadores na mesa 3D:
     - tempo da troca de cena até os ladrilhos prontos (cada jogador);
     - tempo de "o Mestre revela 2×2 casas" até o canvas mostrar;
     - envios da textura (Mesa3D.texturaInfo.envios) e o tamanho enviado;
     - quanto custa refazer a cópia reduzida (quando há);
     - um render() completo com gl.finish() (média de 10).
   As medidas vão para medidas.json (na pasta de saída do roteiro). */

/* ---- Mestre, Ana e Bruno ---- */
await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Desempenho'`);
await clicarENavegar(`document.getElementById('btnCriar').click()`);
await js(`const b=()=>document.getElementById('btnAvancar').click(); b(); document.getElementById('premissa').value='p'; document.getElementById('cenario').value='c'; b(); b(); b(); b();`);
await clicarENavegar(`document.getElementById('btnAvancar').click()`);
const codigo = await js(`Estado.campanha.codigo`);
const entrar = async (nome, heroi) => {
  const aba = await novaAba();
  await aba.ir('index.html#convite=' + codigo);
  await aba.js(`document.getElementById('nome').value=${JSON.stringify(nome)}`);
  await aba.navegarPor(`document.getElementById('btnEntrar').click()`);
  await aba.emular([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await aba.js(digita('#f-nome', heroi) + digita('#f-raca', 'Humana') + digita('#f-classe', 'Guerreira') + `document.querySelector('[data-acao="salvar-ficha"]').click()`);
  await espera(500);
  await aba.js(`(async()=>{for(let i=0;i<20&&!document.querySelector('.tour-pular');i++)await new Promise(r=>setTimeout(r,100));const b=document.querySelector('.tour-pular');if(b)b.click();})()`); await espera(300);
  return aba;
};
const ana = await entrar('Ana', 'Lyra');
const bruno = await entrar('Bruno', 'Borin');
const jogadores = [['Ana', ana], ['Bruno', bruno]];

/* ---- As cenas (mapas JPEG feitos no navegador, metade revelada) ---- */
const CENAS = {
  pequeno: [480, 320, 12, 8], medio: [1600, 1067, 16, 10], grande: [3000, 2000, 15, 10],
  largo: [4800, 1600, 24, 8], gigante: [4800, 3200, 24, 16]
};
await cmd('Page.bringToFront');
await ir('mapas.html');
await js(`window.__mapa = (w, h, col, lin) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
  const cw = w / col, ch = h / lin;
  for (let l = 0; l < lin; l++) for (let c = 0; c < col; c++) { g.fillStyle = (c + l) % 2 ? 'rgb(0,0,190)' : 'rgb(0,170,0)'; g.fillRect(Math.floor(c * cw), Math.floor(l * ch), Math.ceil(cw), Math.ceil(ch)); }
  g.fillStyle = 'rgba(255,255,255,0.15)'; for (let i = 0; i < 400; i++) g.fillRect((i * 7919) % w, (i * 104729) % h, 6, 6);
  return cv.toDataURL('image/jpeg', 0.85); }; true`);
for (const [id, [w, h, c, l]] of Object.entries(CENAS)) {
  await js(`(async()=>{ const e = await T.gravado(); const n = Nevoa.nova(${c}, ${l});
    e.cenas = (e.cenas || []).concat([{ id: '${id}', nome: '${id}', colunas: ${c}, linhas: ${l}, imagem: __mapa(${w}, ${h}, ${c}, ${l}), nevoa: n, paredes: [], tokens: [], marcadores: [], areas: [] }]);
    e.cenaAtual = '${id}'; await T.trocar(e); return true; })()`);
  ok(await aguardar(`Estado.cenas.some(c => c.id === '${id}' && /^img\\//.test(c.imagem))`, js, 150), `cena ${id} (${w}×${h}, ${c}×${l}) com o mapa no servidor`);
  await js(`Acoes.executar('pintarNevoa', { cenaId: '${id}', modo: 'revelar', celulas: Nevoa.paraTexto(Nevoa.forma(${c}, ${l}, { forma: 'retangulo', de: { col: 0, lin: 0 }, ate: { col: ${Math.floor(c / 2) - 1}, lin: ${l - 1} } })) })`);
}
await js(`Acoes.executar('escolherCena', { id: 'pequeno' })`); await espera(300);
await js(`document.querySelector('[data-acao="trazer-grupo"]').click()`); await espera(400);

/* ---- Os dois na mesa 3D ---- */
const PRONTO = `!!window.Ladrilhos && !!Ladrilhos.atual && Ladrilhos.atual.estado === 'pronto' && !Ladrilhos.atual.ocupado && !!Ladrilhos.atual.plano`;
for (const [rotulo, aba] of jogadores) {
  await aba.frente();
  await aba.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(400);
  await aguardar(`!!window.Mesa3D && Mesa3D.disponivel() && !!document.querySelector('[data-acao="ver-3d-jogador"]')`, aba.js);
  await aba.js(`if (!MesaJogador.em3D) document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
  ok(await aguardar(`MesaJogador.em3D && !Mesa3D.canvas.hidden && ${PRONTO}`, aba.js, 150), rotulo + ': mesa 3D aberta, ladrilhos prontos');
  await aba.js(`window.__erros = []; (()=>{ const o = console.error; console.error = function () { window.__erros.push([].map.call(arguments, String).join(' ')); return o.apply(console, arguments); }; const w = console.warn; console.warn = function () { const t = [].map.call(arguments, String).join(' '); if (/THREE|resized/.test(t)) window.__erros.push('aviso: ' + t); return w.apply(console, arguments); }; })(); true`);
}
const limiteReal = await ana.js(`Mesa3D.renderer.capabilities.maxTextureSize`);
const placa = await ana.js(`(()=>{ const gl = Mesa3D.renderer.getContext(); const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); })()`);
console.log(`  (placa desta máquina, pelo WebGL do Edge sem janela: ${placa}; limite real ${limiteReal})`);

/* Em ms, do instante t0 (Date.now() do Node) até a expressão valer, nas
   duas páginas AO MESMO TEMPO (cada uma conferindo a cada 20 ms). */
const cronometrar = async (expr, limiteMs) => {
  const t0 = Date.now();
  const um = async (aba) => { for (;;) { const d = Date.now() - t0; if (d > limiteMs) return null; try { if (await aba.js(expr)) return Date.now() - t0; } catch (e) { /* trocando */ } await espera(20); } };
  return { t0, fim: await Promise.all(jogadores.map(([, aba]) => um(aba))) };
};
const RENDER = `(()=>{ const M = Mesa3D, gl = M.renderer.getContext(); M.renderer.render(M.cena3d, M.camera); gl.finish();
  const t = performance.now(); for (let i = 0; i < 10; i++) M.renderer.render(M.cena3d, M.camera); gl.finish(); return (performance.now() - t) / 10; })()`;
const COPIA = `(()=>{ if (!Mesa3D.copiaMapa) return null; const t = performance.now(); Mesa3D.reduzirParaCaber(Ladrilhos.atual.canvas, Mesa3D.copiaMapa); Mesa3D.copiaMapa.getContext('2d').getImageData(0, 0, 1, 1); return performance.now() - t; })()`;
const medidas = { placa, limiteReal, linhas: [] };

const ordem = ['pequeno', 'medio', 'grande', 'largo'];
/* Começa fora do primeiro mapa: cada medida é de uma troca de verdade. */
await cmd('Page.bringToFront'); await js(`Mapa.trocarCena('largo')`);
for (const [, aba] of jogadores) await aguardar(`${PRONTO} && Ladrilhos.atual.cenaId === 'largo'`, aba.js, 300);
for (const L of [2048, 4096, 8192]) {
  if (L > limiteReal) { ok(true, `placa de ${L}: maior que a desta máquina (${limiteReal}) — não simulada`); continue; }
  for (const [, aba] of jogadores) await aba.js(`Mesa3D.renderer.capabilities.maxTextureSize = ${L}; true`);
  for (const id of ordem) {
    const [w, h, c, l] = CENAS[id];
    /* Troca de cena: até os dois terem os ladrilhos prontos. */
    await cmd('Page.bringToFront');
    const troca = js(`Mapa.trocarCena('${id}')`);
    const t1 = await cronometrar(`${PRONTO} && Ladrilhos.atual.cenaId === '${id}' && !!Mesa3D.texturaInfo && Mesa3D.texturaInfo.origem[0] === ${w} && Mesa3D.texturaInfo.limite === ${L}`, 30000);
    await troca;
    ok(t1.fim.every((x) => x !== null), `placa ${L}, ${id} ${w}×${h}: os dois jogadores com os ladrilhos prontos — ${t1.fim.join(' / ')} ms`);
    const info = JSON.parse(await ana.js(`JSON.stringify(Mesa3D.texturaInfo)`));
    const enviosAntes = await Promise.all(jogadores.map(([, aba]) => aba.js(`Mesa3D.texturaInfo.envios`)));
    /* O Mestre revela 2×2 casas logo depois da metade: até aparecerem. */
    const c0 = Math.floor(c / 2), cx = Math.floor((c0 + 1) * w / c), cy = Math.floor(1 * h / l);
    const revela = js(`Acoes.executar('pintarNevoa', { cenaId: '${id}', modo: 'revelar', celulas: Nevoa.paraTexto(Nevoa.forma(${c}, ${l}, { forma: 'retangulo', de: { col: ${c0}, lin: 0 }, ate: { col: ${c0 + 1}, lin: 1 } })) })`);
    const t2 = await cronometrar(`${PRONTO} && Math.max.apply(null, Array.from(Ladrilhos.atual.canvas.getContext('2d').getImageData(${cx}, ${cy}, 1, 1).data.slice(0, 3))) > 100`, 30000);
    await revela;
    ok(t2.fim.every((x) => x !== null), `placa ${L}, ${id}: revelar 2×2 casas chega aos dois — ${t2.fim.join(' / ')} ms`);
    await espera(200);
    const enviosDepois = await Promise.all(jogadores.map(([, aba]) => aba.js(`Mesa3D.texturaInfo.envios`)));
    const copia = await ana.js(COPIA);
    const render = await ana.js(RENDER);
    /* De volta à metade escondida, para a próxima placa medir igual. */
    await js(`Acoes.executar('pintarNevoa', { cenaId: '${id}', modo: 'esconder', celulas: Nevoa.paraTexto(Nevoa.forma(${c}, ${l}, { forma: 'retangulo', de: { col: ${c0}, lin: 0 }, ate: { col: ${c0 + 1}, lin: 1 } })) })`);
    await aguardar(`${PRONTO} && Math.max.apply(null, Array.from(Ladrilhos.atual.canvas.getContext('2d').getImageData(${cx}, ${cy}, 1, 1).data.slice(0, 3))) < 30`, ana.js, 150);
    const linha = { placa: L, mapa: id, origem: `${w}×${h}`, enviada: info.enviada.join('×'), reduzida: info.reduzida,
      prontoMs: t1.fim, revelarMs: t2.fim, enviosPorRevelar: enviosDepois.map((x, i) => x - enviosAntes[i]),
      copiaMs: copia === null ? null : +copia.toFixed(1), renderMs: +render.toFixed(2) };
    medidas.linhas.push(linha);
    ok(linha.enviosPorRevelar.every((x) => x >= 1 && x <= 3), `placa ${L}, ${id}: um revelar = ${linha.enviosPorRevelar.join(' / ')} envio(s) da textura (sem recarregar tudo)`);
    ok(Math.max(...info.enviada) <= L && info.reduzida === (Math.max(w, h) > L), `placa ${L}, ${id}: textura de ${linha.enviada} (${info.reduzida ? 'reduzida' : 'como está'})`);
  }
}

/* ---- O gigante (15,4 MP): a falha é segura ----
   Etapa F: o servidor recusa pelo cabeçalho (custo de decodificar >
   144 MB) e responde { codigo: 'mapaIncompativel' }: o jogador fica em
   'incompativel', com a mensagem fixa, e NÃO tenta de novo sozinho.
   (Na etapa E o estado era 'erro', tentando de novo a cada 4 s.) */
await cmd('Page.bringToFront');
await js(`Mapa.trocarCena('gigante')`);
for (const [rotulo, aba] of jogadores) {
  ok(await aguardar(`!!Ladrilhos.atual && Ladrilhos.atual.cenaId === 'gigante' && Ladrilhos.atual.estado === 'incompativel' && Ladrilhos.atual.erro === 'O mapa desta cena não pode ser mostrado. Avise o Mestre.'`, aba.js, 300), rotulo + ': mapa de 15,4 MP — recusado pelo servidor antes de decodificar (estado "incompativel") — "' + await aba.js(`Ladrilhos.atual && Ladrilhos.atual.erro`) + '"');
  const t = await aba.js(`Ladrilhos.atual.relogio`);
  await espera(4500);
  ok(await aba.js(`Ladrilhos.atual.estado === 'incompativel' && !Ladrilhos.atual.ocupado`) && t === null, rotulo + ': …sem nova tentativa marcada (nenhum relógio de 4 s)');
  ok(await aba.js(`(()=>{ const cv = Ladrilhos.atual.canvas; if (!cv) return true; const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 0; i < d.length; i += 4 * 97) if (d[i] > 30 || d[i + 1] > 30 || d[i + 2] > 30) return false; return true; })()`), rotulo + ': …e a mesa fica no escuro (nada do mapa aparece, nem o revelado)');
}

/* ---- Erros ---- */
for (const [rotulo, aba] of jogadores) {
  const e = await aba.js(`JSON.stringify(window.__erros || [])`);
  ok(JSON.parse(e).length === 0, rotulo + ': console sem erros nem avisos do Three.js (fora a falha esperada do gigante) — ' + e);
}
writeFileSync(path.join(AQUI, 'medidas.json'), JSON.stringify(medidas, null, 1));
console.log('  MEDIDAS ' + JSON.stringify(medidas));
await ana.fechar(); await bruno.fechar();
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
