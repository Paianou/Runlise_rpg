/* ===================================================================
   servidor/custo-jpeg.js — quanto custa decodificar um JPEG, ANTES de
   decodificar (MESA3D.md, etapa F)

   O PROBLEMA
   O worker dos ladrilhos decodifica com o jpeg-js, que tem um teto de
   memória (maxMemoryUsageInMB, 160 MB em servidor/ladrilhos.js). O teto
   antigo, só de largura × altura (16 MP), deixava passar mapas que o
   jpeg-js recusava depois — e o jogador ficava pedindo para sempre, e
   o worker alocava até o teto a cada tentativa antes de desistir.

   A CONTA DO JPEG-JS (versão 0.4.4, lib/decoder.js) — conferida no
   código e com o próprio decodificador (testes/servidor/custo-jpeg)
   O jpeg-js soma num contador, e recusa assim que a soma passa do teto:
     - cada tabela de quantização (DQT): 64 × 4 = 256 bytes;
     - cada tabela de Huffman (DHT): 16 + a soma dos 16 comprimentos;
     - no quadro (SOF), POR COMPONENTE, os blocos de 8×8 coeficientes
       (Int32Array(64) = 256 bytes cada), contados em MCUs inteiras:
         mcusPorLinha  = ceil(largura / 8 / maxH)
         mcusPorColuna = ceil(altura  / 8 / maxV)
         blocos        = (mcusPorColuna × v) × (mcusPorLinha × h) × 256
     - depois, POR COMPONENTE, as linhas já em 8 bits:
         blocosPorLinha  = ceil(ceil(largura / 8) × h / maxH)
         blocosPorColuna = ceil(ceil(altura  / 8) × v / maxV)
         linhas          = (blocosPorLinha × 8) × blocosPorColuna × 8
     - a imagem de saída: largura × altura × 3 (RGB, formatAsRGBA: false);
     - a imagem intermediária (getData): largura × altura × componentes.
   (h e v: a amostragem de cada componente; maxH e maxV: os maiores.)
   Por isso o custo NÃO é um número fixo por pixel: depende da
   subamostragem — ~21 bytes/px em 4:4:4, ~13,5 bytes/px em 4:2:0, ~9 em
   tons de cinza — e do arredondamento para MCUs inteiras.

   CONSERVADOR
   Só passa o que o jpeg-js 0.4.4 decodifica de verdade e cuja conta
   sai certa: SOI no começo; só os marcadores que ele conhece (APPn,
   COM, DQT, DHT, DRI, DNL, SOF0/1/2, SOS, RSTn dentro dos dados, EOI);
   UM quadro só, com 8 bits, 1, 3 ou 4 componentes, amostragem de 1 a
   4, identificadores sem repetição; cada varredura (SOS) depois do
   quadro e citando componentes dele; tabelas inteiras; o arquivo até o
   EOI. Qualquer outra coisa — truncado, marcador desconhecido, dois
   quadros, aritmético, sem perdas, 12 bits — é RECUSADA: sem saber o
   formato com certeza, não há conta confiável.
   =================================================================== */

/* O cabeçalho inteiro (andando pelos segmentos e pulando os dados de
   cada varredura). → { largura, altura, progressivo, componentes:
   [{ id, h, v }], tabelas (bytes que o jpeg-js conta pelas tabelas) }
   ou { erro: 'motivo curto' }. */
function lerJpeg(bytes) {
  if (!bytes || typeof bytes.length !== 'number' || bytes.length < 4) return { erro: 'curto demais' };
  if (bytes[0] !== 0xFF || bytes[1] !== 0xD8) return { erro: 'não começa com SOI' };
  const n = bytes.length;
  const u16 = function (i) { return (bytes[i] << 8) | bytes[i + 1]; };
  let i = 2;
  let quadro = null;
  let varreduras = 0;
  let tabelas = 0;

  for (;;) {
    if (i >= n) return { erro: 'acabou antes do EOI' };
    if (bytes[i] !== 0xFF) return { erro: 'esperava um marcador' };
    while (i + 1 < n && bytes[i + 1] === 0xFF) i++;          /* bytes de enchimento */
    if (i + 1 >= n) return { erro: 'acabou antes do EOI' };
    const m = bytes[i + 1];
    i += 2;
    if (m === 0xD9) break;                                    /* EOI */
    /* Marcadores sem comprimento fora dos dados de uma varredura: não
       são esperados aqui (um segundo SOI, RSTn solto, TEM). */
    if (m === 0x00 || m === 0x01 || m === 0xD8 || (m >= 0xD0 && m <= 0xD7)) return { erro: 'marcador fora do lugar' };
    if (i + 2 > n) return { erro: 'acabou antes do EOI' };
    const comprimento = u16(i);
    if (comprimento < 2) return { erro: 'segmento com comprimento inválido' };
    if (i + comprimento > n) return { erro: 'acabou antes do EOI' };
    const ini = i + 2, fim = i + comprimento;                 /* o conteúdo do segmento */

    if ((m >= 0xE0 && m <= 0xEF) || m === 0xFE) {
      /* APPn e COM: o jpeg-js lê e não aloca nada contado. */
    } else if (m === 0xDB) {                                  /* DQT */
      let k = ini;
      while (k < fim) {
        const precisao = bytes[k] >> 4;
        if (precisao > 1) return { erro: 'tabela de quantização inválida' };
        const tamanho = 1 + 64 * (precisao === 1 ? 2 : 1);
        if (k + tamanho > fim) return { erro: 'tabela de quantização incompleta' };
        tabelas += 64 * 4;
        k += tamanho;
      }
    } else if (m === 0xC4) {                                  /* DHT */
      let k = ini;
      while (k < fim) {
        if (k + 17 > fim) return { erro: 'tabela de Huffman incompleta' };
        let soma = 0;
        for (let j = 1; j <= 16; j++) soma += bytes[k + j];
        if (k + 17 + soma > fim) return { erro: 'tabela de Huffman incompleta' };
        tabelas += 16 + soma;
        k += 17 + soma;
      }
    } else if (m === 0xDD || m === 0xDC) {                    /* DRI, DNL */
      if (comprimento !== 4) return { erro: 'segmento com comprimento inválido' };
    } else if (m === 0xC0 || m === 0xC1 || m === 0xC2) {      /* SOF0/1/2 */
      if (quadro) return { erro: 'mais de um quadro' };
      if (comprimento < 8) return { erro: 'quadro incompleto' };
      const precisao = bytes[ini];
      const altura = u16(ini + 1), largura = u16(ini + 3), quantos = bytes[ini + 5];
      if (precisao !== 8) return { erro: 'precisão diferente de 8 bits' };
      if (!largura || !altura) return { erro: 'dimensões zeradas' };
      if (quantos !== 1 && quantos !== 3 && quantos !== 4) return { erro: 'número de componentes não suportado' };
      if (comprimento !== 8 + 3 * quantos) return { erro: 'quadro com comprimento inválido' };
      const componentes = [];
      const ids = new Set();
      for (let c = 0; c < quantos; c++) {
        const p = ini + 6 + c * 3;
        const id = bytes[p], h = bytes[p + 1] >> 4, v = bytes[p + 1] & 15;
        if (h < 1 || h > 4 || v < 1 || v > 4) return { erro: 'amostragem inválida' };
        if (ids.has(id)) return { erro: 'componente repetido' };
        ids.add(id);
        componentes.push({ id: id, h: h, v: v });
      }
      quadro = { largura: largura, altura: altura, progressivo: m === 0xC2, componentes: componentes };
    } else if (m === 0xDA) {                                  /* SOS */
      if (!quadro) return { erro: 'varredura antes do quadro' };
      const quantos = bytes[ini];
      if (quantos < 1 || quantos > 4 || comprimento !== 6 + 2 * quantos) return { erro: 'varredura com cabeçalho inválido' };
      for (let c = 0; c < quantos; c++) {
        const id = bytes[ini + 1 + c * 2];
        if (!quadro.componentes.some(function (x) { return x.id === id; })) return { erro: 'varredura cita componente que não existe' };
      }
      varreduras++;
      /* Os dados da varredura: até o próximo marcador de verdade (FF
         seguido de algo que não é 00, RSTn nem outro FF). */
      let k = fim;
      for (;;) {
        if (k >= n) return { erro: 'acabou antes do EOI' };
        if (bytes[k] !== 0xFF) { k++; continue; }
        if (k + 1 >= n) return { erro: 'acabou antes do EOI' };
        const d = bytes[k + 1];
        if (d === 0x00 || (d >= 0xD0 && d <= 0xD7)) { k += 2; continue; }
        if (d === 0xFF) { k++; continue; }
        break;
      }
      i = k;
      continue;
    } else {
      /* SOF3/5..15 (sem perdas, hierárquico, aritmético), DAC, DHP,
         EXP, JPGn, reservados: o jpeg-js não decodifica. */
      return { erro: 'marcador não suportado (0x' + m.toString(16).toUpperCase() + ')' };
    }
    i = fim;
  }

  if (!quadro) return { erro: 'sem quadro (SOF)' };
  if (!varreduras) return { erro: 'sem dados (SOS)' };
  return Object.assign(quadro, { tabelas: tabelas });
}

/* Os bytes que o jpeg-js 0.4.4 CONTA para decodificar este cabeçalho
   (a mesma ordem e os mesmos arredondamentos de lib/decoder.js). */
function custoDeDecodificar(q) {
  const W = q.largura, H = q.altura, C = q.componentes;
  let maxH = 1, maxV = 1;
  C.forEach(function (c) { if (c.h > maxH) maxH = c.h; if (c.v > maxV) maxV = c.v; });
  const mcusPorLinha = Math.ceil(W / 8 / maxH);
  const mcusPorColuna = Math.ceil(H / 8 / maxV);
  let total = q.tabelas || 0;
  C.forEach(function (c) { total += (mcusPorColuna * c.v) * (mcusPorLinha * c.h) * 256; });
  C.forEach(function (c) {
    const blocosPorLinha = Math.ceil(Math.ceil(W / 8) * c.h / maxH);
    const blocosPorColuna = Math.ceil(Math.ceil(H / 8) * c.v / maxV);
    total += (blocosPorLinha << 3) * blocosPorColuna * 8;
  });
  total += W * H * 3;            /* a saída RGB */
  total += W * H * C.length;     /* getData */
  return total;
}

/* "4:4:4", "4:2:0", "4:2:2", "cinza", "CMYK" — para a mensagem. */
function subamostragem(q) {
  const C = q.componentes;
  if (C.length === 1) return 'tons de cinza';
  const resto = C.slice(1);
  const igual = resto.every(function (c) { return c.h === resto[0].h && c.v === resto[0].v; });
  const y = C[0];
  let nome = null;
  if (igual && resto[0].h === 1 && resto[0].v === 1) {
    if (y.h === 1 && y.v === 1) nome = '4:4:4';
    else if (y.h === 2 && y.v === 2) nome = '4:2:0';
    else if (y.h === 2 && y.v === 1) nome = '4:2:2';
    else if (y.h === 1 && y.v === 2) nome = '4:4:0';
    else if (y.h === 4 && y.v === 1) nome = '4:1:1';
  }
  nome = nome || C.map(function (c) { return c.h + 'x' + c.v; }).join(' ');
  return C.length === 4 ? nome + ' (4 componentes)' : nome;
}

/* O teto seguro: uma fração do teto do jpeg-js (L.memoriaDecodificarMB
   × L.margemDecodificar), em bytes. */
function limiteSeguro(L) {
  return Math.floor(L.memoriaDecodificarMB * 1024 * 1024 * L.margemDecodificar);
}

/* O maior tamanho com a MESMA proporção e a mesma amostragem que cabe
   no teto seguro — a sugestão para o Mestre. */
function tamanhoQueCabe(q, L) {
  const teto = limiteSeguro(L);
  const conta = function (w, h) { return custoDeDecodificar(Object.assign({}, q, { largura: w, altura: h })); };
  let s = Math.min(1, Math.sqrt(teto / Math.max(1, conta(q.largura, q.altura))));
  let w = Math.max(1, Math.floor(q.largura * s)), h = Math.max(1, Math.floor(q.altura * s));
  while ((conta(w, h) > teto || w * h > L.megapixels * 1e6 || w > L.lado || h > L.lado) && w > 1 && h > 1) {
    s *= 0.99; w = Math.max(1, Math.floor(q.largura * s)); h = Math.max(1, Math.floor(q.altura * s));
  }
  return { largura: w, altura: h };
}

/* A decisão: passa ou não, com os detalhes (para o Mestre e os testes).
   L: os limites (lado, megapixels, memoriaDecodificarMB, margemDecodificar).
   → { largura, altura, subamostragem, custo, limite }
   ou { erro, codigo: 'mapaIlegivel' | 'mapaGrandeDemais', ...detalhes } */
function avaliarJpeg(bytes, L) {
  const q = lerJpeg(bytes);
  if (q.erro) return { erro: 'Imagem inválida.', codigo: 'mapaIlegivel', motivo: q.erro };
  const base = { largura: q.largura, altura: q.altura, subamostragem: subamostragem(q), limite: limiteSeguro(L) };
  if (q.largura > L.lado || q.altura > L.lado || q.largura * q.altura > L.megapixels * 1e6) {
    return Object.assign({ erro: 'Imagem com dimensões fora do limite.', codigo: 'mapaGrandeDemais', custo: null, sugestao: tamanhoQueCabe(q, L) }, base);
  }
  const custo = custoDeDecodificar(q);
  if (custo > base.limite) {
    return Object.assign({ erro: 'Imagem grande demais para preparar os ladrilhos.', codigo: 'mapaGrandeDemais', custo: custo, sugestao: tamanhoQueCabe(q, L) }, base);
  }
  return Object.assign({ custo: custo }, base);
}

module.exports = { lerJpeg, custoDeDecodificar, subamostragem, limiteSeguro, tamanhoQueCabe, avaliarJpeg };
