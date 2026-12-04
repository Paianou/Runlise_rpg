/* ===================================================================
   servidor/ladrilhos.js — o mapa em ladrilhos, já mascarado
   (MESA3D.md, etapa 6.2)

   O PROBLEMA
   A névoa no navegador é só desenho: se a imagem inteira do mapa chega
   ao jogador, ela pode ser tirada de lá. A saída é o jogador receber
   SÓ os pedaços do mapa que a party explorou — e o que não foi
   explorado nunca sair do servidor.

   OS LADRILHOS
   A imagem é cortada em BLOCOS de células (até 4×4, e o bloco com até
   ~256 px de lado — o tamanho de célula da imagem decide). Cada bloco
   sai como um JPEG pequeno, com cada pixel de célula NÃO visível
   pintado de PRETO antes de codificar: o JPEG de um bloco meio
   explorado não tem a parte escondida — nem borrada, nem "por baixo".

     - o pixel pertence à célula onde cai o CENTRO dele (a mesma conta
       com que o navegador põe o ladrilho no lugar);
     - fora da grade (a margem de uma imagem calibrada): visível só se
       margemVisivel (a cena toda explorada, ou sem névoa) — a mesma
       regra do 3D (mesa3d.js);
     - bloco sem nada visível não vai ao codificador: { vazio: true }.

   QUEM DECIDE O QUE É VISÍVEL
   Não é este arquivo. Quem chama (a 6.3: o pedido pelo socket) passa a
   máscara que o SERVIDOR calculou (nevoa.js, estadoDaVisao) — nunca a
   que o navegador disse. Aqui só se corta, mascara e guarda.

   O TRABALHO PESADO, NUM WORKER (servidor/ladrilhos-trabalho.js)
   Decodificar um mapa de 600 KB leva centenas de milissegundos; a mesa
   não pode parar. O worker guarda as imagens decodificadas (com teto
   de memória); se travar além do prazo, é encerrado e recriado.

   O CACHE (aqui, na linha principal)
   Cada ladrilho codificado é guardado pela chave
       resumo da imagem | tamanho | grade | calibração | bloco | máscara do bloco
   O mesmo bloco com a mesma máscara (o caso comum: blocos todos
   revelados, e os mesmos para todos os jogadores) sai do cache. Imagem
   nova ou calibração nova = chave nova: o ladrilho velho nunca serve
   para o mapa novo (e sai pelo teto de bytes). Pedidos iguais ao mesmo
   tempo esperam o MESMO trabalho (sem trabalho duplicado).

   LIMITES (memória e abuso)
     lado de até 8192 px e até 16 megapixels — lido do CABEÇALHO do
     JPEG antes de decodificar (uma imagem que mente o tamanho para no
     decodificador, que também tem teto de memória); até 256 blocos por
     pedido; cena de 1 a 200 colunas/linhas; tetos de bytes para as
     imagens decodificadas e para os ladrilhos guardados.

   O CUSTO DE DECODIFICAR (etapa F, servidor/custo-jpeg.js)
     Antes de qualquer decodificação, o cabeçalho inteiro é lido e o
     custo de memória é calculado com a MESMA conta do jpeg-js (que
     depende da subamostragem: 4:4:4 custa bem mais que 4:2:0). Passou
     de 90% do teto do jpeg-js (160 MB → 144 MB): recusada com
     { codigo: 'mapaGrandeDemais' }. Formato que não dá para conferir
     com certeza: { codigo: 'mapaIlegivel' }. A recusa fica guardada
     (o arquivo não muda: o nome é o resumo dele) e o worker confere
     de novo antes de decodificar.
   =================================================================== */

const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const { quadroDaImagem, gradeValida } = require('../publico/modelo.js');
const { avaliarJpeg } = require('./custo-jpeg.js');

const PADRAO = {
  lado: 8192,                          /* px, cada lado da imagem */
  megapixels: 16,
  memoriaDecodificarMB: 160,           /* o teto do próprio jpeg-js */
  margemDecodificar: 0.9,              /* só passa o que custar até 90% dele (etapa F) */
  bytesArquivo: 1024 * 1024,           /* o arquivo JPEG (o site guarda até 600 KB) */
  bytesDecodificadas: 96 * 1024 * 1024, /* imagens decodificadas no worker (RGB) */
  bytesLadrilhos: 32 * 1024 * 1024,    /* ladrilhos codificados guardados */
  blocosPorPedido: 256,
  prazoMs: 20000,
  ladoBloco: 256,                      /* px, o alvo de cada bloco */
  celulasBloco: 4,                     /* no máximo 4×4 células */
  qualidade: 85
};

/* ---------- O tamanho de um JPEG, pelo cabeçalho (sem decodificar) ----------
   Anda pelos marcadores até o SOF (início do quadro), onde moram a
   altura e a largura. Devolve null se não achar ou se o arquivo acabar. */
function tamanhoDoJpeg(bytes) {
  if (!bytes || bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return null;
  let i = 2;
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xFF) return null;
    let marcador = bytes[i + 1];
    while (marcador === 0xFF && i + 2 < bytes.length) { i++; marcador = bytes[i + 1]; }
    if (marcador === 0xD8 || marcador === 0x01 || (marcador >= 0xD0 && marcador <= 0xD7)) { i += 2; continue; }
    if (marcador === 0xD9 || marcador === 0xDA) return null;      /* fim, ou os dados: SOF não veio antes */
    if (i + 4 > bytes.length) return null;
    const comprimento = bytes.readUInt16BE(i + 2);
    if (comprimento < 2) return null;
    const sof = marcador >= 0xC0 && marcador <= 0xCF && marcador !== 0xC4 && marcador !== 0xC8 && marcador !== 0xCC;
    if (sof) {
      if (i + 9 > bytes.length) return null;
      return { altura: bytes.readUInt16BE(i + 5), largura: bytes.readUInt16BE(i + 7) };
    }
    i += 2 + comprimento;
  }
  return null;
}

/* ---------- A geometria: onde cada bloco fica na imagem ----------
   A imagem (largura × altura px) cobre o quadro da calibração (em
   células: quadroDaImagem, modelo.js — o mesmo do 2D e do 3D). A célula
   c começa no pixel (c - qx) * sx. Os blocos são alinhados à GRADE
   (o bloco 0,0 começa na célula 0,0); a margem fica nos blocos de
   índice negativo ou além da grade. */
function planoDe(largura, altura, colunas, linhas, grade, limites) {
  const L = Object.assign({}, PADRAO, limites || {});
  const inteiro = function (v, min, max) { return Number.isInteger(v) && v >= min && v <= max; };
  if (!inteiro(largura, 1, L.lado) || !inteiro(altura, 1, L.lado) || largura * altura > L.megapixels * 1e6) return { erro: 'Imagem com dimensões fora do limite.' };
  if (!inteiro(colunas, 1, 200) || !inteiro(linhas, 1, 200)) return { erro: 'Cena com tamanho inválido.' };
  const g = gradeValida(grade);
  const q = quadroDaImagem({ colunas: colunas, linhas: linhas, grade: g });
  const sx = largura / q.largura, sy = altura / q.altura;
  if (!(sx > 0 && sy > 0 && Number.isFinite(sx) && Number.isFinite(sy))) return { erro: 'Calibração inválida.' };
  const B = Math.max(1, Math.min(L.celulasBloco, Math.floor(L.ladoBloco / Math.max(sx, sy))));

  const pxX = function (c) { return Math.max(0, Math.min(largura, Math.round((c - q.x) * sx))); };
  const pxY = function (l) { return Math.max(0, Math.min(altura, Math.round((l - q.y) * sy))); };
  const celX = function (px) { return Math.floor(q.x + (px + 0.5) / sx); };
  const celY = function (py) { return Math.floor(q.y + (py + 0.5) / sy); };

  const blocos = new Map();
  const bc0 = Math.floor(celX(0) / B), bc1 = Math.floor(celX(largura - 1) / B);
  const bl0 = Math.floor(celY(0) / B), bl1 = Math.floor(celY(altura - 1) / B);
  for (let bl = bl0; bl <= bl1; bl++) {
    for (let bc = bc0; bc <= bc1; bc++) {
      const x0 = pxX(bc * B), x1 = pxX((bc + 1) * B), y0 = pxY(bl * B), y1 = pxY((bl + 1) * B);
      if (x1 <= x0 || y1 <= y0) continue;
      /* As células cujo centro de pixel cai neste bloco, e se há margem. */
      const c0 = celX(x0), c1 = celX(x1 - 1), l0 = celY(y0), l1 = celY(y1 - 1);
      blocos.set(bc + ',' + bl, {
        bc: bc, bl: bl, x0: x0, y0: y0, x1: x1, y1: y1, c0: c0, c1: c1, l0: l0, l1: l1,
        margem: c0 < 0 || l0 < 0 || c1 >= colunas || l1 >= linhas
      });
    }
  }
  return {
    largura: largura, altura: altura, colunas: colunas, linhas: linhas, celulasPorBloco: B,
    qx: q.x, qy: q.y, sx: sx, sy: sy, blocos: blocos,
    chave: [largura, altura, colunas, linhas, g ? [g.x0, g.y0, g.lado, g.proporcao].join(',') : 'sem'].join('|')
  };
}

/* A máscara de UM bloco, em texto: as células da grade dele (1/0) e a
   margem. Entra na chave do cache — e diz se o bloco é todo escuro. */
function mascaraDoBloco(plano, b, visiveis, margemVisivel) {
  let bits = '';
  let algum = false;
  for (let l = Math.max(0, b.l0); l <= Math.min(plano.linhas - 1, b.l1); l++) {
    for (let c = Math.max(0, b.c0); c <= Math.min(plano.colunas - 1, b.c1); c++) {
      const v = !visiveis || visiveis[l * plano.colunas + c] === 1;
      bits += v ? '1' : '0';
      if (v) algum = true;
    }
  }
  if (b.margem) { bits += margemVisivel ? 'M' : 'm'; if (margemVisivel) algum = true; }
  return { texto: bits, algum: algum };
}

function criarLadrilhos(opcoes) {
  opcoes = opcoes || {};
  const L = Object.assign({}, PADRAO, opcoes.limites || {});
  const arquivoDe = opcoes.arquivoDe;           /* resumo → caminho do .jpg (ou null) */

  const tamanhos = new Map();                   /* resumo → { largura, altura } */
  const cache = new Map();                      /* chave → Buffer (ordem = uso) */
  let bytesCache = 0;
  const emAndamento = new Map();                /* chave → Promise<Buffer|null> */
  const conta = { acertos: 0, geradas: 0, vazias: 0, descartadas: 0, pedidos: 0, recusadas: 0 };
  let doTrabalho = {};

  /* ---------- o worker ---------- */
  let trabalhador = null;
  let proximoId = 1;
  const esperando = new Map();                  /* id → { ok, falha, relogio } */
  function worker() {
    if (trabalhador) return trabalhador;
    trabalhador = new Worker(path.join(__dirname, 'ladrilhos-trabalho.js'), {
      workerData: { limites: L, qualidade: L.qualidade },
      resourceLimits: { maxOldGenerationSizeMb: Math.ceil((L.bytesDecodificadas + 64 * 1024 * 1024) / 1048576) }
    });
    trabalhador.unref();
    trabalhador.on('message', function (m) {
      const e = esperando.get(m.id);
      if (!e) return;
      esperando.delete(m.id); clearTimeout(e.relogio);
      if (m.estatisticas) doTrabalho = m.estatisticas;
      if (m.erro) e.falha(new Error(m.erro)); else e.ok(m);
    });
    const caiu = function (erro) {
      const lista = Array.from(esperando.values());
      esperando.clear();
      trabalhador = null;
      lista.forEach(function (e) { clearTimeout(e.relogio); e.falha(erro instanceof Error ? erro : new Error('O gerador de ladrilhos parou.')); });
    };
    trabalhador.on('error', caiu);
    trabalhador.on('exit', function () { if (trabalhador) caiu(new Error('O gerador de ladrilhos parou.')); });
    return trabalhador;
  }
  function pedirAoWorker(mensagem) {
    return new Promise(function (ok, falha) {
      const w = worker();
      const id = proximoId++;
      const relogio = setTimeout(function () {
        esperando.delete(id);
        falha(new Error('O gerador de ladrilhos passou do prazo.'));
        /* Travado: encerra (os outros pedidos dele também falham) e o
           próximo pedido cria outro. */
        if (trabalhador === w) { trabalhador = null; w.terminate(); Array.from(esperando.values()).forEach(function (e) { clearTimeout(e.relogio); e.falha(new Error('O gerador de ladrilhos foi reiniciado.')); }); esperando.clear(); }
      }, L.prazoMs);
      esperando.set(id, { ok: ok, falha: falha, relogio: relogio });
      w.postMessage(Object.assign({ id: id }, mensagem));
    });
  }

  /* ---------- o cache dos ladrilhos ---------- */
  function guardar(chave, jpeg) {
    if (cache.has(chave)) return;
    cache.set(chave, jpeg);
    bytesCache += jpeg.length;
    for (const [k, velho] of cache) {
      if (bytesCache <= L.bytesLadrilhos) break;
      cache.delete(k); bytesCache -= velho.length; conta.descartadas++;
    }
  }
  function doCache(chave) {
    const j = cache.get(chave);
    if (j === undefined) return undefined;
    cache.delete(chave); cache.set(chave, j);    /* usado agora: vai para o fim */
    return j;
  }

  /* ---------- o tamanho e o custo da imagem (cabeçalho) ----------
     Lido e avaliado UMA vez por imagem (servidor/custo-jpeg.js): a
     resposta — aceita ou recusada — fica guardada, e pedir de novo não
     lê o arquivo de novo. Recusada, nada vai ao worker. */
  function tamanho(resumo) {
    if (!/^[0-9a-f]{64}$/.test(String(resumo))) return { erro: 'Imagem inválida.' };
    if (tamanhos.has(resumo)) return tamanhos.get(resumo);
    const arquivo = arquivoDe(resumo + '.jpg');
    let bytes;
    try {
      if (!arquivo) return { erro: 'Imagem inválida.' };
      if (fs.statSync(arquivo).size > L.bytesArquivo) {
        const grande = { erro: 'Imagem inválida.', codigo: 'mapaGrandeDemais', motivo: 'arquivo maior que ' + Math.round(L.bytesArquivo / 1024) + ' KB' };
        tamanhos.set(resumo, grande);
        return grande;
      }
      bytes = fs.readFileSync(arquivo);
    } catch (erro) { return { erro: 'Imagem não encontrada.' }; }
    const t = avaliarJpeg(bytes, L);
    if (t.erro) conta.recusadas++;
    tamanhos.set(resumo, t);
    return t;
  }

  /* Para a tela do Mestre (mapa:conferir): a avaliação com os detalhes. */
  function avaliar(resumo) {
    const arquivo = /^[0-9a-f]{64}$/.test(String(resumo)) && arquivoDe(resumo + '.jpg');
    if (!arquivo || !fs.existsSync(arquivo)) { tamanhos.delete(resumo); return { erro: 'Imagem não encontrada.' }; }
    return tamanho(resumo);
  }

  /* O plano de uma cena (sem decodificar nada): tamanho da imagem,
     blocos e onde cada um fica. */
  function plano(resumo, colunas, linhas, grade) {
    /* O arquivo ainda existe? (uma imagem sem uso é apagada de hora em
       hora — o tamanho guardado não pode fingir que ela continua lá) */
    const arquivo = /^[0-9a-f]{64}$/.test(String(resumo)) && arquivoDe(resumo + '.jpg');
    if (!arquivo || !fs.existsSync(arquivo)) { tamanhos.delete(resumo); return { erro: 'Imagem não encontrada.' }; }
    const t = tamanho(resumo);
    if (t.erro) return t;
    const p = planoDe(t.largura, t.altura, colunas, linhas, grade, L);
    if (!p.erro) p.resumo = resumo;
    return p;
  }

  /* Gerar (ou achar no cache) os ladrilhos pedidos.
       p              o plano (plano())
       visiveis       Uint8Array colunas*linhas (1 = visível) — calculada
                      pelo SERVIDOR; null = tudo visível (sem névoa)
       margemVisivel  a margem da imagem calibrada aparece?
       blocos         ['bc,bl', ...] (até blocosPorPedido)
     → Promise<[{ bloco, x, y, largura, altura, jpeg: Buffer } | { bloco, ..., vazio: true }]> */
  async function gerar(p, visiveis, margemVisivel, blocos) {
    conta.pedidos++;
    if (!p || p.erro || !(p.blocos instanceof Map)) throw new Error('Plano inválido.');
    if (!Array.isArray(blocos) || blocos.length > L.blocosPorPedido) throw new Error('Blocos demais num pedido.');
    if (visiveis !== null && !(visiveis instanceof Uint8Array && visiveis.length === p.colunas * p.linhas)) throw new Error('Máscara inválida.');
    const lista = blocos.map(function (nome) {
      const b = p.blocos.get(String(nome));
      if (!b) throw new Error('Bloco fora do mapa.');
      return b;
    });

    const saida = new Array(lista.length);
    const faltam = [];                   /* { i, b, chave } para o worker */
    const esperas = [];
    lista.forEach(function (b, i) {
      const base = { bloco: b.bc + ',' + b.bl, x: b.x0, y: b.y0, largura: b.x1 - b.x0, altura: b.y1 - b.y0 };
      const m = mascaraDoBloco(p, b, visiveis, margemVisivel);
      if (!m.algum) { conta.vazias++; saida[i] = Object.assign(base, { vazio: true }); return; }
      const chave = p.resumo + '|' + p.chave + '|' + base.bloco + '|' + m.texto;
      const pronto = doCache(chave);
      if (pronto) { conta.acertos++; saida[i] = Object.assign(base, { jpeg: pronto }); return; }
      if (emAndamento.has(chave)) {
        conta.acertos++;
        esperas.push(emAndamento.get(chave).then(function (j) { saida[i] = Object.assign(base, j ? { jpeg: j } : { vazio: true }); }));
        return;
      }
      faltam.push({ i: i, b: b, chave: chave, base: base });
    });

    if (faltam.length) {
      const arquivo = arquivoDe(p.resumo + '.jpg');
      const trabalho = pedirAoWorker({
        tipo: 'ladrilhos', arquivo: arquivo, resumo: p.resumo, largura: p.largura, altura: p.altura,
        blocos: faltam.map(function (f) {
          return { x0: f.b.x0, y0: f.b.y0, x1: f.b.x1, y1: f.b.y1, qx: p.qx, qy: p.qy, sx: p.sx, sy: p.sy,
            colunas: p.colunas, linhas: p.linhas, visiveis: visiveis, margem: !!margemVisivel };
        })
      });
      faltam.forEach(function (f, n) {
        const promessa = trabalho.then(function (r) {
          const l = r.ladrilhos[n];
          if (l.vazio) return null;
          const j = Buffer.from(l.jpeg.buffer, l.jpeg.byteOffset, l.jpeg.length);
          conta.geradas++;
          guardar(f.chave, j);
          return j;
        });
        emAndamento.set(f.chave, promessa);
        promessa.then(function () { emAndamento.delete(f.chave); }, function () { emAndamento.delete(f.chave); });
        esperas.push(promessa.then(function (j) { saida[f.i] = Object.assign(f.base, j ? { jpeg: j } : { vazio: true }); }));
      });
    }
    await Promise.all(esperas);
    return saida;
  }

  /* Uma imagem saiu (ou mudou): tira os ladrilhos e a decodificada dela. */
  function esquecer(resumo) {
    tamanhos.delete(resumo);
    for (const [k, j] of cache) { if (k.startsWith(resumo + '|')) { cache.delete(k); bytesCache -= j.length; } }
    if (trabalhador) return pedirAoWorker({ tipo: 'esquecer', resumo: resumo }).then(function () {}, function () {});
    return Promise.resolve();
  }

  function estatisticas() {
    return Object.assign({ bytesCache: bytesCache, ladrilhosGuardados: cache.size }, conta, { trabalho: doTrabalho });
  }

  function encerrar() {
    const w = trabalhador;
    trabalhador = null;
    return w ? w.terminate() : Promise.resolve();
  }

  return { plano: plano, gerar: gerar, avaliar: avaliar, esquecer: esquecer, estatisticas: estatisticas, encerrar: encerrar, limites: L };
}

module.exports = { criarLadrilhos, planoDe, tamanhoDoJpeg, mascaraDoBloco, LIMITES_PADRAO: PADRAO };
