/* Os ladrilhos do mapa (servidor/ladrilhos.js, MESA3D.md etapa 6.2),
   com PIXELS DE VERDADE: cada cenário pinta um mapa, gera os blocos,
   decodifica cada JPEG que sairia para o jogador e remonta a imagem.

   AS CORES-ASSINATURA
     vermelho  células que ficam VISÍVEIS
     verde     células ESCONDIDAS
     azul      a margem (fora da grade, na imagem calibrada)
   Um pixel com cara de verde (ou de azul, com a margem escondida) em
   qualquer lugar da imagem remontada é VAZAMENTO — inclusive na borda
   entre células: o borrão do JPEG perto da borda puxa para o vermelho
   ou para o preto, nunca para o verde, que não chegou ao codificador.
   E um mapa de ruído confere que o escondido sai PRETO.

   Também: a geometria (blocos cobrem a imagem sem buraco nem
   sobreposição), os limites (dimensões, memória, pedido grande demais),
   o cache (reaproveita, invalida, sem trabalho duplicado) e o worker
   (erro, prazo, a linha principal livre). Toda espera tem prazo. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const jpeg = require('jpeg-js');
const { criarLadrilhos, planoDe, tamanhoDoJpeg } = require('../../servidor/ladrilhos.js');
const { quadroDaImagem } = require('../../publico/modelo.js');

let falhas = 0;
const ok = (c, t) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + t); if (!c) falhas++; };
const comPrazo = (promessa, ms, oque) => Promise.race([promessa, new Promise((_, n) => setTimeout(() => n(new Error(oque + ': sem resposta em ' + ms / 1000 + ' s')), ms))]);

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'plainus-ladrilhos-'));
process.on('exit', () => fs.rmSync(pasta, { recursive: true, force: true }));
const arquivoDe = (nome) => (/^[0-9a-f]{64}\.jpg$/.test(String(nome)) ? path.join(pasta, nome) : null);

/* Grava um JPEG (RGBA → q) com o nome = resumo, como o site guarda. */
function gravar(largura, altura, pintar, qualidade) {
  const data = Buffer.alloc(largura * altura * 4);
  for (let y = 0; y < altura; y++) for (let x = 0; x < largura; x++) {
    const c = pintar(x, y); const o = (y * largura + x) * 4;
    data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
  }
  const bytes = jpeg.encode({ data, width: largura, height: altura }, qualidade || 95).data;
  const resumo = crypto.createHash('sha256').update(bytes).digest('hex');
  fs.writeFileSync(path.join(pasta, resumo + '.jpg'), bytes);
  return { resumo, bytes, largura, altura };
}

/* A célula do centro de um pixel — a mesma conta do servidor. */
const celulaDe = (p, x, y) => ({ col: Math.floor(p.qx + (x + 0.5) / p.sx), lin: Math.floor(p.qy + (y + 0.5) / p.sy) });
const naGrade = (p, c) => c.col >= 0 && c.lin >= 0 && c.col < p.colunas && c.lin < p.linhas;

/* Pinta pelas cores-assinatura, para uma máscara. */
const pintorAssinatura = (largura, altura, colunas, linhas, grade, visiveis) => {
  const q = quadroDaImagem({ colunas, linhas, grade });
  const p = { qx: q.x, qy: q.y, sx: largura / q.largura, sy: altura / q.altura, colunas, linhas };
  return (x, y) => {
    const c = celulaDe(p, x, y);
    if (!naGrade(p, c)) return [0, 0, 255];
    return (!visiveis || visiveis[c.lin * colunas + c.col]) ? [255, 0, 0] : [0, 255, 0];
  };
};

/* Remonta a imagem que o jogador teria: cada ladrilho decodificado no
   lugar; vazio = preto. Devolve RGB. */
function remontar(p, ladrilhos) {
  const rgb = new Uint8Array(p.largura * p.altura * 3);
  const cobertura = new Uint8Array(p.largura * p.altura);
  ladrilhos.forEach((l) => {
    for (let y = 0; y < l.altura; y++) for (let x = 0; x < l.largura; x++) cobertura[(l.y + y) * p.largura + l.x + x]++;
    if (l.vazio) return;
    const d = jpeg.decode(l.jpeg, { useTArray: true, formatAsRGBA: false });
    if (d.width !== l.largura || d.height !== l.altura) throw new Error('ladrilho com tamanho errado');
    for (let y = 0; y < l.altura; y++) for (let x = 0; x < l.largura; x++) {
      const i = (y * l.largura + x) * 3, o = ((l.y + y) * p.largura + l.x + x) * 3;
      rgb[o] = d.data[i]; rgb[o + 1] = d.data[i + 1]; rgb[o + 2] = d.data[i + 2];
    }
  });
  return { rgb, cobertura };
}

const verde = (r, g, b) => g > 90 && g > r + 50 && g > b + 50;
const azul = (r, g, b) => b > 90 && b > r + 50 && b > g + 50;
const vermelho = (r, g, b) => r > 170 && g < 80 && b < 80;

/* Confere a imagem remontada pixel a pixel. */
function conferir(p, imagem, visiveis, margemVisivel) {
  const erros = [];
  let vazamentos = 0, semMapa = 0, buracos = 0, margemVista = 0, margemTotal = 0;
  for (let y = 0; y < p.altura; y++) for (let x = 0; x < p.largura; x++) {
    const k = y * p.largura + x;
    if (imagem.cobertura[k] !== 1) { buracos++; continue; }
    const r = imagem.rgb[k * 3], g = imagem.rgb[k * 3 + 1], b = imagem.rgb[k * 3 + 2];
    const c = celulaDe(p, x, y);
    if (verde(r, g, b)) { vazamentos++; if (erros.length < 3) erros.push('verde em (' + x + ',' + y + ') célula ' + c.col + ',' + c.lin); }
    if (!naGrade(p, c)) {
      margemTotal++;
      if (azul(r, g, b)) { margemVista++; if (!margemVisivel) { vazamentos++; if (erros.length < 3) erros.push('azul (margem escondida) em (' + x + ',' + y + ')'); } }
    }
  }
  /* O centro de cada célula visível: o mapa (vermelho). */
  for (let l = 0; l < p.linhas; l++) for (let c = 0; c < p.colunas; c++) {
    if (visiveis && !visiveis[l * p.colunas + c]) continue;
    const x = Math.floor((c + 0.5 - p.qx) * p.sx), y = Math.floor((l + 0.5 - p.qy) * p.sy);
    if (x < 0 || y < 0 || x >= p.largura || y >= p.altura) continue;
    const k = y * p.largura + x;
    if (!vermelho(imagem.rgb[k * 3], imagem.rgb[k * 3 + 1], imagem.rgb[k * 3 + 2])) { semMapa++; if (erros.length < 6) erros.push('célula visível ' + c + ',' + l + ' sem o mapa'); }
  }
  return { vazamentos, semMapa, buracos, margemVista, margemTotal, erros };
}

const todos = (p) => Array.from(p.blocos.keys());
const mascara = (colunas, linhas, f) => { const m = new Uint8Array(colunas * linhas); for (let l = 0; l < linhas; l++) for (let c = 0; c < colunas; c++) m[l * colunas + c] = f(c, l) ? 1 : 0; return m; };

(async function () {
  const L = criarLadrilhos({ arquivoDe });

  /* ============ A. 12×8, sem calibração, exploração parcial ============ */
  {
    const vis = mascara(12, 8, (c, l) => (c >= 2 && c <= 5 && l >= 2 && l <= 5) || (c === 9 && l === 1) || (c === l) || (c === 11 && l === 7));
    const img = gravar(480, 320, pintorAssinatura(480, 320, 12, 8, null, vis));
    const p = L.plano(img.resumo, 12, 8, null);
    ok(!p.erro && p.celulasPorBloco === 4 && p.blocos.size === 6, 'A: 480×320 em 12×8 (40 px por célula): blocos de 4×4 células (160 px), 6 blocos');
    const lad = await comPrazo(L.gerar(p, vis, false, todos(p)), 20000, 'A gerar');
    const r = conferir(p, remontar(p, lad), vis, false);
    ok(r.buracos === 0, 'A: os blocos cobrem a imagem inteira, sem buraco nem sobreposição');
    ok(r.vazamentos === 0, 'A: nenhum pixel das células escondidas em nenhum ladrilho (' + (r.erros.join('; ') || 'pixel a pixel, 153.600 pixels') + ')');
    ok(r.semMapa === 0, 'A: o mapa aparece no centro de cada célula visível');
    ok(lad.every((l) => l.vazio || (l.jpeg[0] === 0xFF && l.jpeg[1] === 0xD8)), 'A: cada ladrilho é um JPEG (ou vazio)');
  }

  /* ============ B. Calibrada (margem), tamanho de célula quebrado ============ */
  {
    const grade = { x0: 0.1, y0: 0.1, lado: 0.075, proporcao: 0.75 };
    const vis = mascara(12, 8, (c, l) => c < 6 && l < 4);
    const img = gravar(533, 400, pintorAssinatura(533, 400, 12, 8, grade, vis));
    const p = L.plano(img.resumo, 12, 8, grade);
    const negativos = Array.from(p.blocos.values()).some((b) => b.bc < 0 || b.bl < 0);
    ok(!p.erro && negativos && Array.from(p.blocos.values()).some((b) => b.margem), 'B: imagem calibrada: há blocos de margem (índices negativos e além da grade)');
    const lad = await comPrazo(L.gerar(p, vis, false, todos(p)), 20000, 'B gerar');
    const r = conferir(p, remontar(p, lad), vis, false);
    ok(r.buracos === 0 && r.vazamentos === 0 && r.semMapa === 0, 'B: margem escondida, exploração parcial: nenhum vazamento, nem da margem (' + (r.erros.join('; ') || r.margemTotal + ' pixels de margem, nenhum azul') + ')');
    const soMargem = lad.filter((l) => { const b = p.blocos.get(l.bloco); return b.c1 < 0 || b.l1 < 0 || b.c0 >= 12 || b.l0 >= 8; });
    ok(soMargem.length > 0 && soMargem.every((l) => l.vazio), 'B: os ' + soMargem.length + ' blocos que são só margem saem vazios (nem vão ao codificador)');
    const tudo = new Uint8Array(96).fill(1);
    const img2 = gravar(533, 400, pintorAssinatura(533, 400, 12, 8, grade, tudo));
    const p2 = L.plano(img2.resumo, 12, 8, grade);
    const lad2 = await comPrazo(L.gerar(p2, tudo, true, todos(p2)), 20000, 'B2 gerar');
    const r2 = conferir(p2, remontar(p2, lad2), tudo, true);
    ok(r2.vazamentos === 0 && r2.semMapa === 0 && r2.margemVista > r2.margemTotal * 0.9, 'B: tudo explorado: a margem aparece (' + r2.margemVista + ' de ' + r2.margemTotal + ' pixels azuis)');
  }

  /* ============ C. Células pequenas (60×40 em 600×400: 10 px) ============ */
  {
    const vis = mascara(60, 40, (c, l) => (c * 7 + l * 3) % 5 === 0 || (c > 20 && c < 30 && l > 10 && l < 20));
    const img = gravar(600, 400, pintorAssinatura(600, 400, 60, 40, null, vis));
    const p = L.plano(img.resumo, 60, 40, null);
    ok(p.celulasPorBloco === 4 && p.blocos.size === 150, 'C: células de 10 px: o bloco fica em 4×4 (o teto), 150 blocos');
    const lad = await comPrazo(L.gerar(p, vis, false, todos(p)), 30000, 'C gerar');
    const r = conferir(p, remontar(p, lad), vis, false);
    ok(r.buracos === 0 && r.vazamentos === 0 && r.semMapa === 0, 'C: células isoladas de 10 px no meio do escuro: nenhum vazamento (' + (r.erros.join('; ') || 'ok') + ')');
  }

  /* ============ D. Células grandes (2×2 em 1024×1024: 512 px) ============ */
  {
    const vis = mascara(2, 2, (c, l) => c === l);
    const img = gravar(1024, 1024, pintorAssinatura(1024, 1024, 2, 2, null, vis));
    const p = L.plano(img.resumo, 2, 2, null);
    ok(p.celulasPorBloco === 1 && p.blocos.size === 4, 'D: células de 512 px: um bloco por célula (passa de 256 px, mas nunca junta células)');
    const lad = await comPrazo(L.gerar(p, vis, false, todos(p)), 20000, 'D gerar');
    const r = conferir(p, remontar(p, lad), vis, false);
    ok(r.vazamentos === 0 && r.semMapa === 0 && lad.filter((l) => l.vazio).length === 2, 'D: as duas células escondidas: blocos vazios; as visíveis, o mapa');
  }

  /* ============ E. Mapa de verdade (ruído): o escondido sai PRETO ============ */
  let ruido;
  {
    let s = 12345; const aleatorio = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) % 256;
    ruido = gravar(480, 320, () => [aleatorio(), aleatorio(), aleatorio()], 90);
    const vis = mascara(12, 8, (c, l) => c < 6);
    const p = L.plano(ruido.resumo, 12, 8, null);
    const lad = await comPrazo(L.gerar(p, vis, false, todos(p)), 20000, 'E gerar');
    const im = remontar(p, lad);
    const original = jpeg.decode(ruido.bytes, { useTArray: true, formatAsRGBA: false }).data;
    let maxEscondido = 0, difVisivel = 0, nVis = 0;
    for (let y = 0; y < 320; y++) for (let x = 0; x < 480; x++) {
      const c = celulaDe(p, x, y); const k = (y * 480 + x) * 3;
      const borda = Math.min(Math.abs(x - 240), 99) < 9;          /* a fronteira visível|escondido fica em x = 240 */
      if (c.col >= 6 && !borda) maxEscondido = Math.max(maxEscondido, im.rgb[k], im.rgb[k + 1], im.rgb[k + 2]);
      if (c.col < 6 && !borda) { difVisivel += Math.abs(im.rgb[k] - original[k]) + Math.abs(im.rgb[k + 1] - original[k + 1]) + Math.abs(im.rgb[k + 2] - original[k + 2]); nVis++; }
    }
    ok(maxEscondido <= 8, 'E: ruído: no escondido (fora da faixa de 8 px da fronteira), o valor mais alto é ' + maxEscondido + ' (preto)');
    ok(difVisivel / nVis / 3 < 30, 'E: no visível, o mapa de verdade (diferença média ' + (difVisivel / nVis / 3).toFixed(1) + ' por canal, só a do JPEG)');
  }

  /* ============ F. Sem névoa (null = tudo): o mapa inteiro ============ */
  {
    const tudo = new Uint8Array(96).fill(1);
    const img = gravar(480, 320, pintorAssinatura(480, 320, 12, 8, null, tudo));
    const p = L.plano(img.resumo, 12, 8, null);
    const lad = await comPrazo(L.gerar(p, null, true, todos(p)), 20000, 'F gerar');
    const r = conferir(p, remontar(p, lad), null, true);
    ok(!lad.some((l) => l.vazio) && r.semMapa === 0 && r.vazamentos === 0, 'F: sem névoa: todos os blocos, o mapa inteiro');
  }

  /* ============ G. O cache ============ */
  {
    const vis = mascara(12, 8, (c, l) => c < 4);
    const pR = L.plano(ruido.resumo, 12, 8, null);
    const antes = L.estatisticas();
    await L.gerar(pR, vis, false, todos(pR));
    const meio = L.estatisticas();
    await L.gerar(pR, vis, false, todos(pR));
    const depois = L.estatisticas();
    ok(depois.geradas === meio.geradas && depois.acertos > meio.acertos, 'G: o mesmo pedido de novo: tudo do cache (nenhum ladrilho codificado a mais)');
    ok(depois.trabalho.decodificacoes === antes.trabalho.decodificacoes, 'G: a imagem já decodificada não é decodificada de novo (' + depois.trabalho.decodificacoes + ' decodificações no total)');
    /* Uma célula a mais revelada: só o bloco dela muda. */
    const vis2 = vis.slice(); vis2[0 * 12 + 4] = 1;
    await L.gerar(pR, vis2, false, todos(pR));
    const umaMais = L.estatisticas();
    ok(umaMais.geradas - depois.geradas === 1, 'G: revelar UMA célula: só o bloco dela é refeito (' + (umaMais.geradas - depois.geradas) + ')');
    /* Esconder de novo: volta a máscara anterior — o bloco velho serve (era o mesmo conteúdo). */
    const ladDeNovo = await L.gerar(pR, vis, false, todos(pR));
    ok(L.estatisticas().geradas === umaMais.geradas, 'G: esconder de novo: o bloco com a máscara anterior volta do cache');
    ok(conferirPreto(pR, remontar(pR, ladDeNovo), vis), 'G: …e a célula escondida de novo volta preta no ladrilho entregue');
    /* Outra calibração: chave nova, nada do cache velho. */
    const pG = L.plano(ruido.resumo, 12, 8, { x0: 0.05, y0: 0.05, lado: 0.08, proporcao: 0.66 });
    const g0 = L.estatisticas().geradas;
    await L.gerar(pG, mascara(12, 8, () => true), true, todos(pG));
    ok(L.estatisticas().geradas - g0 === pG.blocos.size, 'G: outra calibração: todos os blocos refeitos (' + pG.blocos.size + '), nenhum ladrilho velho reaproveitado');
    /* Pedidos iguais ao mesmo tempo: um trabalho só. */
    const visC = mascara(12, 8, (c, l) => l < 3);
    const g1 = L.estatisticas().geradas;
    const [a, b] = await Promise.all([L.gerar(pR, visC, false, todos(pR)), L.gerar(pR, visC, false, todos(pR))]);
    const novos = L.estatisticas().geradas - g1;
    ok(novos === a.filter((l) => !l.vazio).length && a.every((l, i) => l.vazio === b[i].vazio && (l.vazio || l.jpeg.equals(b[i].jpeg))), 'G: dois pedidos iguais ao mesmo tempo: um trabalho só (' + novos + ' blocos), a mesma resposta');
    /* Esquecer a imagem: os ladrilhos e a decodificada saem. */
    await L.esquecer(ruido.resumo);
    const dec0 = L.estatisticas().trabalho.decodificacoes;
    await L.gerar(L.plano(ruido.resumo, 12, 8, null), vis, false, todos(pR));
    ok(L.estatisticas().trabalho.decodificacoes === dec0 + 1 && L.estatisticas().geradas > 0, 'G: esquecer a imagem (mapa trocado): o próximo pedido decodifica de novo');
  }

  /* ============ H. Limites e entradas ruins ============ */
  {
    const pequeno = gravar(32, 24, () => [10, 20, 30]);
    ok(JSON.stringify(tamanhoDoJpeg(pequeno.bytes)) === JSON.stringify({ altura: 24, largura: 32 }), 'H: o tamanho lido do cabeçalho do JPEG, sem decodificar');
    const largo = gravar(9000, 8, () => [0, 0, 0], 50);
    ok(/dimensões/.test(L.plano(largo.resumo, 12, 8, null).erro || ''), 'H: imagem de 9000 px de lado: recusada pelo cabeçalho (teto 8192)');
    /* Um cabeçalho que MENTE: 8000×8000 (64 MP) num arquivo pequeno. */
    const mentira = Buffer.from(pequeno.bytes);
    for (let i = 2; i < mentira.length - 9; i++) {
      if (mentira[i] === 0xFF && mentira[i + 1] === 0xC0) { mentira.writeUInt16BE(8000, i + 5); mentira.writeUInt16BE(8000, i + 7); break; }
    }
    const resumoMentira = crypto.createHash('sha256').update(mentira).digest('hex');
    fs.writeFileSync(path.join(pasta, resumoMentira + '.jpg'), mentira);
    ok(/dimensões/.test(L.plano(resumoMentira, 12, 8, null).erro || ''), 'H: cabeçalho dizendo 8000×8000 (64 MP): recusado antes de decodificar (teto 16 MP)');
    const resumoTexto = crypto.createHash('sha256').update('não sou jpeg').digest('hex');
    fs.writeFileSync(path.join(pasta, resumoTexto + '.jpg'), 'não sou jpeg');
    ok(!!L.plano(resumoTexto, 12, 8, null).erro && !!L.plano('../x', 12, 8, null).erro && !!L.plano('f'.repeat(64), 12, 8, null).erro, 'H: arquivo que não é JPEG, nome estranho, imagem que não existe: recusados');
    ok(!!L.plano(pequeno.resumo, 0, 8, null).erro && !!L.plano(pequeno.resumo, 500, 8, null).erro && !!L.plano(pequeno.resumo, 1.5, 8, null).erro, 'H: cena com 0, 500 ou 1,5 colunas: recusada');
    ok(planoDe(32, 24, 12, 8, { x0: 9, y0: 9, lado: 9, proporcao: 9 }).blocos.size > 0, 'H: calibração estragada: ignorada (como sem calibração), sem quebrar');
    const pC = L.plano(pequeno.resumo, 60, 40, null);
    let recusou = '';
    try { await L.gerar(pC, null, true, Array(257).fill('0,0')); } catch (e) { recusou += 'a'; }
    try { await L.gerar(pC, null, true, ['99,99']); } catch (e) { recusou += 'b'; }
    try { await L.gerar(pC, new Uint8Array(5), true, ['0,0']); } catch (e) { recusou += 'c'; }
    try { await L.gerar({ erro: 'x' }, null, true, ['0,0']); } catch (e) { recusou += 'd'; }
    ok(recusou === 'abcd', 'H: 257 blocos num pedido, bloco fora do mapa, máscara do tamanho errado, plano inválido: recusados');
  }

  /* ============ I. Teto de memória (decodificadas e ladrilhos) ============ */
  {
    const P = criarLadrilhos({ arquivoDe, limites: { bytesDecodificadas: 600 * 1024, bytesLadrilhos: 20 * 1024 } });
    const imgs = [1, 2, 3].map((n) => gravar(480, 320, (x, y) => [(x * n) % 256, (y * n) % 256, 128], 90));
    for (const i of imgs) { const p = P.plano(i.resumo, 12, 8, null); await comPrazo(P.gerar(p, null, true, todos(p)), 20000, 'I gerar'); }
    const e = P.estatisticas();
    ok(e.trabalho.descartadas >= 2 && e.trabalho.bytesDecodificadas <= 480 * 320 * 3, 'I: teto das imagens decodificadas (600 KB): as antigas saem — ' + e.trabalho.guardadas + ' guardada(s), ' + Math.round(e.trabalho.bytesDecodificadas / 1024) + ' KB');
    ok(e.bytesCache <= 20 * 1024 && e.descartadas > 0, 'I: teto dos ladrilhos guardados (20 KB): ' + Math.round(e.bytesCache / 1024) + ' KB, ' + e.descartadas + ' descartados');
    await P.encerrar();
  }

  /* ============ J. O worker: erro, prazo, e a linha principal livre ============ */
  {
    /* JPEG com cabeçalho certo e dados estragados. */
    const bom = gravar(64, 64, () => [200, 0, 0]);
    const estragado = Buffer.from(bom.bytes);
    for (let i = estragado.length - 300; i < estragado.length - 2; i++) estragado[i] = 0xFF;
    const rE = crypto.createHash('sha256').update(estragado).digest('hex');
    fs.writeFileSync(path.join(pasta, rE + '.jpg'), estragado);
    const pE = L.plano(rE, 2, 2, null);
    let resultado = 'sem erro';
    try { const l = await comPrazo(L.gerar(pE, null, true, todos(pE)), 20000, 'J estragado'); resultado = 'gerou ' + l.length; } catch (e) { resultado = 'erro: ' + e.message.slice(0, 50); }
    const pB = L.plano(bom.resumo, 2, 2, null);
    const depois = await comPrazo(L.gerar(pB, null, true, todos(pB)), 20000, 'J depois');
    ok(depois.length === 1 && !depois[0].vazio, 'J: JPEG com dados estragados (' + resultado + '): o gerador continua atendendo o pedido seguinte');

    /* Prazo: um gerador com 1 ms de prazo falha com aviso, sem travar. */
    const P = criarLadrilhos({ arquivoDe, limites: { prazoMs: 1 } });
    const pP = P.plano(ruido.resumo, 12, 8, null);
    let prazo = '';
    try { await comPrazo(P.gerar(pP, null, true, todos(pP)), 10000, 'J prazo'); } catch (e) { prazo = e.message; }
    ok(/prazo|reiniciado/.test(prazo), 'J: passou do prazo: o pedido falha com aviso ("' + prazo + '") e o worker é encerrado');
    await P.encerrar();

    /* A linha principal não para: um mapa de 2048×2048 inteiro, com um
       relógio de 10 ms batendo ao lado. */
    /* Um mapa grande de verdade cabe nos 600 KB do site: desenho suave
       (o ruído puro passaria de 1 MB, além do teto de arquivo). */
    const grande = gravar(2048, 2048, (x, y) => [(x >> 3) & 255, (y >> 3) & 255, ((x ^ y) >> 4) & 255], 80);
    const pG = L.plano(grande.resumo, 40, 40, null);
    ok(!pG.erro && grande.bytes.length <= 600 * 1024, 'J: mapa de 2048×2048 (' + Math.round(grande.bytes.length / 1024) + ' KB, dentro do limite do site)');
    let maior = 0, ultimo = Date.now();
    const relogio = setInterval(() => { const agora = Date.now(); maior = Math.max(maior, agora - ultimo); ultimo = agora; }, 10);
    const t0 = Date.now();
    const lad = await comPrazo(L.gerar(pG, null, true, todos(pG)), 60000, 'J grande');
    const total = Date.now() - t0;
    clearInterval(relogio);
    ok(lad.length === pG.blocos.size && maior < 200, 'J: 2048×2048 (' + pG.blocos.size + ' blocos) em ' + total + ' ms no worker; a linha principal nunca parou mais de ' + maior + ' ms');
    const kb = lad.reduce((t, l) => t + (l.jpeg ? l.jpeg.length : 0), 0) / 1024;
    console.log('     (tamanho: original ' + Math.round(grande.bytes.length / 1024) + ' KB; todos os ladrilhos ' + Math.round(kb) + ' KB)');
  }

  console.log('\n     estatísticas: ' + JSON.stringify(L.estatisticas()));
  await L.encerrar();
  console.log(falhas ? '\n' + falhas + ' FALHAS' : '\nOs ladrilhos: certo.');
  process.exit(falhas ? 1 : 0);
})().catch((erro) => { console.log('FALHA ' + (erro && erro.stack || erro)); process.exit(1); });

/* O bloco com a célula escondida de novo: o centro dela é preto. */
function conferirPreto(p, imagem, visiveis) {
  for (let l = 0; l < p.linhas; l++) for (let c = 0; c < p.colunas; c++) {
    if (visiveis[l * p.colunas + c]) continue;
    const x = Math.floor((c + 0.5) * p.sx), y = Math.floor((l + 0.5) * p.sy);
    const k = (y * p.largura + x) * 3;
    if (Math.max(imagem.rgb[k], imagem.rgb[k + 1], imagem.rgb[k + 2]) > 8) return false;
  }
  return true;
}
