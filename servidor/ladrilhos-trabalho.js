/* ===================================================================
   servidor/ladrilhos-trabalho.js — o trabalho pesado dos ladrilhos

   Roda num worker (worker_threads), fora da linha principal do
   servidor: decodificar um mapa de 600 KB leva centenas de
   milissegundos, e a mesa em tempo real não pode parar esse tempo.
   Quem fala com ele é o servidor/ladrilhos.js; aqui não se decide NADA
   de quem pode ver o quê — só se executa a máscara que vem pronta.

   Mensagens (de lá para cá):
     { id, tipo: 'ladrilhos', arquivo, resumo, largura, altura, blocos: [
         { x0, y0, x1, y1, qx, qy, sx, sy, colunas, linhas,
           visiveis: <Uint8Array colunas*linhas | null = todas>, margem: bool } ] }
     { id, tipo: 'esquecer', resumo }
   Cada bloco vem com a GEOMETRIA (a célula de cada pixel) e a lista das
   células visíveis — não uma máscara de pixels, que seria grande. O
   pixel é visível se a célula do CENTRO dele é visível: a mesma conta
   do servidor/ladrilhos.js (planoDe), que o navegador também usa para
   pôr o ladrilho no lugar.

   Respostas: { id, ok: true, ladrilhos: [{ jpeg: Uint8Array } | { vazio: true }],
   estatisticas } ou { id, erro }.

   A IMAGEM DECODIFICADA fica guardada aqui (RGB, 3 bytes por pixel),
   num cache com teto de bytes: o mais antigo sai primeiro.
   =================================================================== */

const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const jpeg = require('jpeg-js');
const { avaliarJpeg } = require('./custo-jpeg.js');

const LIMITES = workerData.limites;
const QUALIDADE = workerData.qualidade;

/* resumo → { largura, altura, rgb } — a ordem do Map é a do uso (LRU). */
const decodificadas = new Map();
let bytesDecodificadas = 0;
const estatisticas = { decodificacoes: 0, codificacoes: 0, descartadas: 0, recusadas: 0 };

function decodificada(arquivo, resumo) {
  if (decodificadas.has(resumo)) {
    const d = decodificadas.get(resumo);
    decodificadas.delete(resumo); decodificadas.set(resumo, d);   /* vai para o fim: usada agora */
    return d;
  }
  const bytes = fs.readFileSync(arquivo);
  if (bytes.length > LIMITES.bytesArquivo) throw new Error('arquivo grande demais');
  /* A segunda barreira (a primeira é o plano, servidor/ladrilhos.js):
     o custo de decodificar, pelo cabeçalho, ANTES do jpeg-js alocar
     qualquer coisa (servidor/custo-jpeg.js). */
  const custo = avaliarJpeg(bytes, LIMITES);
  if (custo.erro) { estatisticas.recusadas++; throw new Error('imagem recusada antes de decodificar: ' + custo.codigo); }
  const img = jpeg.decode(bytes, {
    useTArray: true, formatAsRGBA: false,
    maxResolutionInMP: LIMITES.megapixels, maxMemoryUsageInMB: LIMITES.memoriaDecodificarMB
  });
  if (!img || !img.width || !img.height || img.width > LIMITES.lado || img.height > LIMITES.lado) throw new Error('dimensões inválidas');
  const d = { largura: img.width, altura: img.height, rgb: img.data };
  estatisticas.decodificacoes++;
  bytesDecodificadas += d.rgb.length;
  decodificadas.set(resumo, d);
  /* Teto de memória: as mais antigas saem (a que acabou de entrar fica). */
  for (const [r, velha] of decodificadas) {
    if (bytesDecodificadas <= LIMITES.bytesDecodificadas || r === resumo) break;
    decodificadas.delete(r); bytesDecodificadas -= velha.rgb.length; estatisticas.descartadas++;
  }
  return d;
}

/* Um bloco: copia a faixa da imagem, pinta de PRETO cada pixel cuja
   célula não é visível, e só então codifica. O pixel escondido nunca
   chega ao codificador. */
function bloco(d, b) {
  const w = b.x1 - b.x0, h = b.y1 - b.y0;
  const rgba = Buffer.alloc(w * h * 4);
  let algumVisivel = false;
  /* A célula de cada coluna e de cada linha de pixels (centro do pixel). */
  const colDe = new Int32Array(w), linDe = new Int32Array(h);
  for (let x = 0; x < w; x++) colDe[x] = Math.floor(b.qx + (b.x0 + x + 0.5) / b.sx);
  for (let y = 0; y < h; y++) linDe[y] = Math.floor(b.qy + (b.y0 + y + 0.5) / b.sy);
  for (let y = 0; y < h; y++) {
    const lin = linDe[y];
    const dentroLin = lin >= 0 && lin < b.linhas;
    let o = y * w * 4;
    let i = ((b.y0 + y) * d.largura + b.x0) * 3;
    for (let x = 0; x < w; x++, o += 4, i += 3) {
      const col = colDe[x];
      const naGrade = dentroLin && col >= 0 && col < b.colunas;
      const visivel = naGrade ? (!b.visiveis || b.visiveis[lin * b.colunas + col] === 1) : b.margem;
      if (visivel) {
        rgba[o] = d.rgb[i]; rgba[o + 1] = d.rgb[i + 1]; rgba[o + 2] = d.rgb[i + 2];
        algumVisivel = true;
      }
      rgba[o + 3] = 255;
    }
  }
  if (!algumVisivel) return { vazio: true };
  estatisticas.codificacoes++;
  const saida = jpeg.encode({ data: rgba, width: w, height: h }, QUALIDADE);
  return { jpeg: new Uint8Array(saida.data.buffer, saida.data.byteOffset, saida.data.length) };
}

parentPort.on('message', function (m) {
  try {
    if (m.tipo === 'esquecer') {
      const d = decodificadas.get(m.resumo);
      if (d) { decodificadas.delete(m.resumo); bytesDecodificadas -= d.rgb.length; }
      parentPort.postMessage({ id: m.id, ok: true, estatisticas: Object.assign({ bytesDecodificadas: bytesDecodificadas, guardadas: decodificadas.size }, estatisticas) });
      return;
    }
    const d = decodificada(m.arquivo, m.resumo);
    if (d.largura !== m.largura || d.altura !== m.altura) throw new Error('a imagem não tem o tamanho do cabeçalho');
    const ladrilhos = m.blocos.map(function (b) { return bloco(d, b); });
    parentPort.postMessage({ id: m.id, ok: true, ladrilhos: ladrilhos,
      estatisticas: Object.assign({ bytesDecodificadas: bytesDecodificadas, guardadas: decodificadas.size }, estatisticas) });
  } catch (erro) {
    parentPort.postMessage({ id: m.id, erro: String(erro && erro.message || erro),
      estatisticas: Object.assign({ bytesDecodificadas: bytesDecodificadas, guardadas: decodificadas.size }, estatisticas) });
  }
});
