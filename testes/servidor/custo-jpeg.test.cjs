/* O CUSTO DE DECODIFICAR UM JPEG, ANTES DE DECODIFICAR (servidor/custo-jpeg.js,
   MESA3D.md etapa F).

     A. A conta é a do jpeg-js, BYTE A BYTE: decodificar com o teto igual
        ao custo calculado passa; com 1 byte a menos, o jpeg-js recusa.
        (4:4:4 do próprio jpeg-js, em vários tamanhos, inclusive ímpares;
        os 4:2:0 de verdade, do navegador, estão no roteiro 54.)
     B. A decisão perto do teto seguro (90% de 160 MB), em 4:4:4, 4:2:0
        e tons de cinza — e a sugestão de tamanho cabe.
     C. Arquivos ruins: não-JPEG, truncado em vários pontos, segmentos
        mentindo o tamanho, quadro estranho (0 px, 12 bits, 2 ou 5
        componentes, amostragem 0 ou 5, componente repetido, dois
        quadros), varredura antes do quadro ou citando componente que não
        existe, marcadores que o jpeg-js não decodifica (SOF3, aritmético),
        dimensões exageradas. Todos recusados, com o código certo.
     D. No servidor de ladrilhos: o plano recusa sem ler o arquivo de novo
        e sem ir ao worker; o worker, se chamado assim mesmo, recusa ANTES
        do jpeg-js (decodificações = 0); a memória não sobe; perto do teto
        (por dentro), decodifica e gera os ladrilhos como sempre. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const jpeg = require('jpeg-js');
const { lerJpeg, custoDeDecodificar, subamostragem, limiteSeguro, avaliarJpeg } = require('../../servidor/custo-jpeg.js');
const { criarLadrilhos, planoDe, LIMITES_PADRAO } = require('../../servidor/ladrilhos.js');

let falhas = 0;
const ok = (c, t) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + t); if (!c) falhas++; };
const comPrazo = (promessa, ms, oque) => Promise.race([promessa, new Promise((_, n) => setTimeout(() => n(new Error(oque + ': sem resposta em ' + ms / 1000 + ' s')), ms))]);
const MB = 1024 * 1024;
const L = LIMITES_PADRAO;
const TETO = limiteSeguro(L);

/* jpeg-js com o teto em BYTES (aceita fração de MB): true, false (o teto
   de memória) ou o texto de outro erro. */
const decodificaCom = (bytes, teto) => {
  try { jpeg.decode(bytes, { useTArray: true, formatAsRGBA: false, maxResolutionInMP: 100, maxMemoryUsageInMB: teto / MB }); return true; }
  catch (e) { return /maxMemoryUsageInMB/.test(e.message) ? false : e.message; }
};
const pintado = (w, h, q) => {
  const d = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) { const x = i % w, y = (i / w) | 0; d[i * 4] = (x * 7) & 255; d[i * 4 + 1] = (y * 5) & 255; d[i * 4 + 2] = ((x ^ y) >> 3) & 255; d[i * 4 + 3] = 255; }
  return jpeg.encode({ data: d, width: w, height: h }, q || 80).data;
};
/* Um JPEG LISO (pequeno no disco, grande na memória) — 4:4:4, do jpeg-js. */
const liso = (w, h) => jpeg.encode({ data: Buffer.alloc(w * h * 4, 90), width: w, height: h }, 50).data;

/* Um JPEG de mentira, segmento por segmento (só o cabeçalho conta aqui). */
const seg = (m, conteudo) => { const b = Buffer.alloc(4); b[0] = 0xFF; b[1] = m; b.writeUInt16BE(conteudo.length + 2, 2); return Buffer.concat([b, Buffer.from(conteudo)]); };
const DQT = seg(0xDB, [0].concat(Array(64).fill(1)));
const DHT = seg(0xC4, [0x00, 1].concat(Array(15).fill(0), [0]));
const sof = (w, h, comps, o) => seg((o && o.marcador) || 0xC0, [(o && o.precisao) || 8, h >> 8, h & 255, w >> 8, w & 255, comps.length].concat(...comps.map(([id, hh, vv]) => [id, (hh << 4) | vv, 0])));
const sos = (ids) => seg(0xDA, [ids.length].concat(...ids.map((id) => [id, 0]), [0, 63, 0]));
const montar = (partes) => Buffer.concat([Buffer.from([0xFF, 0xD8])].concat(partes.map((p) => Buffer.isBuffer(p) ? p : Buffer.from(p))));
const Y420 = [[1, 2, 2], [2, 1, 1], [3, 1, 1]], Y444 = [[1, 1, 1], [2, 1, 1], [3, 1, 1]];
const falso = (w, h, comps, o) => montar([DQT, sof(w, h, comps || Y420, o), DHT, sos((comps || Y420).map((c) => c[0])), [0x12, 0x34, 0xFF, 0x00, 0x56, 0xFF, 0xD0, 0x78], [0xFF, 0xD9]]);
/* O maior lado L (imagem L × L, ou L × L/2) cujo custo cabe no teto. */
const maiorQueCabe = (comps, prop) => { let a = 1, b = 8192; while (a < b) { const m = Math.ceil((a + b) / 2); const q = { largura: m, altura: Math.max(1, Math.round(m * prop)), componentes: comps.map(([id, h, v]) => ({ id, h, v })), tabelas: 0 }; if (custoDeDecodificar(q) <= TETO) a = m; else b = m - 1; } return a; };

(async () => {
  /* ============ A. A conta é a do jpeg-js ============ */
  {
    const tamanhos = [[1, 1], [8, 8], [9, 7], [17, 33], [100, 1], [1, 100], [480, 320], [1601, 1067], [1023, 769], [2400, 1601]];
    const exatos = [];
    for (const [w, h] of tamanhos) {
      const b = pintado(w, h);
      const q = lerJpeg(b);
      const c = custoDeDecodificar(q);
      const sim = decodificaCom(b, c), nao = decodificaCom(b, c - 1);
      exatos.push(sim === true && nao === false);
      if (!(sim === true && nao === false)) console.log('     ' + w + '×' + h + ': teto=custo → ' + sim + ', teto=custo-1 → ' + nao);
    }
    ok(exatos.every(Boolean), 'A: 4:4:4 em ' + tamanhos.length + ' tamanhos (1×1 a 2400×1601, ímpares inclusive): teto = custo calculado DECODIFICA; 1 byte a menos, o jpeg-js recusa — a conta é exata');
    const q1 = lerJpeg(pintado(1, 1)), q2 = lerJpeg(pintado(2400, 1600));
    ok(custoDeDecodificar(q1) > 1000 && Math.abs(custoDeDecodificar(q2) / (2400 * 1600) - 21) < 0.2, 'A: não é um número fixo por pixel: 1×1 custa ' + custoDeDecodificar(q1) + ' bytes; 2400×1600 4:4:4, ' + (custoDeDecodificar(q2) / 2400 / 1600).toFixed(2) + ' B/px');
    ok(subamostragem(q2) === '4:4:4' && subamostragem(lerJpeg(falso(64, 64))) === '4:2:0' && subamostragem(lerJpeg(falso(64, 64, [[1, 1, 1]]))) === 'tons de cinza', 'A: a subamostragem lida do cabeçalho: 4:4:4, 4:2:0, tons de cinza');
    /* O mesmo tamanho, outra subamostragem: outro custo. */
    const c444 = custoDeDecodificar(lerJpeg(falso(4000, 3000, Y444))), c420 = custoDeDecodificar(lerJpeg(falso(4000, 3000, Y420)));
    ok(c444 > c420 * 1.5, 'A: 4000×3000 em 4:4:4 custa ' + Math.round(c444 / MB) + ' MB; em 4:2:0, ' + Math.round(c420 / MB) + ' MB');
  }

  /* ============ B. A decisão perto do teto seguro ============ */
  {
    ok(TETO === Math.floor(160 * MB * 0.9) && L.memoriaDecodificarMB === 160, 'B: o teto do jpeg-js continua 160 MB; o seguro é 90% dele: ' + TETO + ' bytes (144 MB)');
    for (const [nome, comps] of [['4:4:4', Y444], ['4:2:0', Y420]]) {
      const lado = maiorQueCabe(comps, 0.5);
      const dentro = avaliarJpeg(falso(lado, Math.round(lado * 0.5), comps), L);
      const fora = avaliarJpeg(falso(lado + 8, Math.round((lado + 8) * 0.5), comps), L);
      const resto = (TETO - dentro.custo);
      ok(!dentro.erro && dentro.custo <= TETO && resto < 2 * MB, `B: ${nome}, ${dentro.largura}×${dentro.altura} (${(dentro.largura * dentro.altura / 1e6).toFixed(2)} MP): ACEITA — ${(dentro.custo / MB).toFixed(1)} MB, a ${(resto / 1024).toFixed(0)} KB do teto`);
      ok(fora.erro && fora.codigo === 'mapaGrandeDemais' && fora.custo > TETO, `B: ${nome}, ${fora.largura}×${fora.altura}: RECUSADA (${fora.custo ? (fora.custo / MB).toFixed(1) + ' MB' : 'dimensões'}) — "${fora.erro}"`);
      if (fora.sugestao) {
        const s = fora.sugestao, cabe = avaliarJpeg(falso(s.largura, s.altura, comps), L);
        ok(!cabe.erro && Math.abs(s.largura / s.altura - fora.largura / fora.altura) < 0.02, `B: ${nome}: a sugestão ${s.largura}×${s.altura} cabe e mantém a proporção`);
      }
    }
    /* Tons de cinza custam ~9 B/px: o que limita é o teto de 16 MP, antes da memória. */
    const cinza = [[1, 1, 1]];
    const c16 = avaliarJpeg(falso(5656, 2828, cinza), L), c17 = avaliarJpeg(falso(5800, 2900, cinza), L);
    ok(!c16.erro && c16.custo < TETO && c17.codigo === 'mapaGrandeDemais' && /dimensões/.test(c17.erro), 'B: tons de cinza: 5656×2828 (16,0 MP) aceita (' + (c16.custo / MB).toFixed(0) + ' MB); 5800×2900 (16,8 MP) recusada pelo teto de 16 MP');
    const g = avaliarJpeg(falso(4800, 3200, Y420), L);
    ok(g.codigo === 'mapaGrandeDemais' && g.custo > TETO, 'B: o mapa do relatório da etapa E (4800×3200, 4:2:0): recusado — ' + (g.custo / MB).toFixed(0) + ' MB > 144; sugestão ' + g.sugestao.largura + '×' + g.sugestao.altura);
    const m = avaliarJpeg(falso(4800, 1600, Y420), L);
    ok(!m.erro, 'B: 4800×1600 4:2:0 (o "largo" dos roteiros 51 e 53): aceito, como antes — ' + (m.custo / MB).toFixed(0) + ' MB');
    ok(!avaliarJpeg(falso(1600, 1067, Y420), L).erro && !avaliarJpeg(falso(1600, 1067, Y444), L).erro, 'B: o maior mapa que o site envia (1600 px), 4:2:0 ou 4:4:4: aceito');
  }

  /* ============ C. Arquivos ruins ============ */
  {
    const recusa = (b, codigo) => { const r = avaliarJpeg(b, L); return !!r.erro && r.codigo === codigo; };
    const motivo = (b) => avaliarJpeg(b, L).motivo || '(aceito)';
    const bom = falso(640, 480);
    ok(!avaliarJpeg(bom, L).erro, 'C: o JPEG de mentira bem-formado (com FF00 e RST nos dados) é lido');
    ok(recusa(Buffer.from('não sou jpeg'), 'mapaIlegivel') && recusa(Buffer.alloc(0), 'mapaIlegivel') && recusa(null, 'mapaIlegivel'), 'C: texto, vazio, nada: ilegível');
    const real = pintado(64, 48);
    const cortes = [3, 10, 30, 100, Math.floor(real.length / 2), real.length - 2, real.length - 1];
    ok(cortes.every((n) => recusa(real.subarray(0, n), 'mapaIlegivel')), 'C: truncado em ' + cortes.length + ' pontos (no cabeçalho, nos dados, sem o EOI): ilegível — ' + motivo(real.subarray(0, real.length - 2)));
    const mentindo = Buffer.from(bom); mentindo.writeUInt16BE(9000, 4);
    ok(recusa(mentindo, 'mapaIlegivel'), 'C: segmento dizendo que tem 9000 bytes: ilegível — ' + motivo(mentindo));
    const casos = [
      ['0 px de largura', falso(0, 480)],
      ['12 bits', falso(64, 64, Y420, { precisao: 12 })],
      ['2 componentes', falso(64, 64, [[1, 1, 1], [2, 1, 1]])],
      ['5 componentes', falso(64, 64, [[1, 1, 1], [2, 1, 1], [3, 1, 1], [4, 1, 1], [5, 1, 1]])],
      ['amostragem 0', falso(64, 64, [[1, 0, 1], [2, 1, 1], [3, 1, 1]])],
      ['amostragem 5', falso(64, 64, [[1, 5, 1], [2, 1, 1], [3, 1, 1]])],
      ['componente repetido', falso(64, 64, [[1, 1, 1], [1, 1, 1], [3, 1, 1]])],
      ['sem perdas (SOF3)', falso(64, 64, Y420, { marcador: 0xC3 })],
      ['aritmético (SOF9)', falso(64, 64, Y420, { marcador: 0xC9 })],
      ['dois quadros', montar([DQT, sof(64, 64, Y420), sof(8000, 8000, Y420), DHT, sos([1, 2, 3]), [0x11, 0xFF, 0xD9]])],
      ['varredura antes do quadro', montar([DQT, DHT, sos([1, 2, 3]), sof(64, 64, Y420), [0x11, 0xFF, 0xD9]])],
      ['varredura citando componente que não existe', montar([DQT, sof(64, 64, Y420), DHT, sos([1, 9]), [0x11, 0xFF, 0xD9]])],
      ['tabela aritmética (DAC)', montar([DQT, sof(64, 64, Y420), seg(0xCC, [0, 0]), DHT, sos([1, 2, 3]), [0x11, 0xFF, 0xD9]])],
      ['sem quadro', montar([DQT, DHT, [0xFF, 0xD9]])],
      ['sem dados', montar([DQT, sof(64, 64, Y420), DHT, [0xFF, 0xD9]])],
      ['tabela de Huffman cortada', montar([DQT, sof(64, 64, Y420), seg(0xC4, [0x00, 200].concat(Array(15).fill(0), [1, 2])), sos([1, 2, 3]), [0x11, 0xFF, 0xD9]])],
      ['um segundo SOI no meio', montar([DQT, [0xFF, 0xD8], sof(64, 64, Y420), DHT, sos([1, 2, 3]), [0x11, 0xFF, 0xD9]])]
    ];
    const erradas = casos.filter(([, b]) => !recusa(b, 'mapaIlegivel')).map(([n, b]) => n + ' → ' + JSON.stringify(avaliarJpeg(b, L)).slice(0, 80));
    ok(erradas.length === 0, 'C: ' + casos.length + ' cabeçalhos malformados ou que o jpeg-js não decodifica: todos ilegíveis — ' + (erradas.length ? JSON.stringify(erradas) : casos.map((c) => c[0]).join(', ')));
    ok(recusa(falso(9000, 8), 'mapaGrandeDemais') && recusa(falso(8000, 8000), 'mapaGrandeDemais') && /dimensões/.test(avaliarJpeg(falso(8000, 8000), L).erro), 'C: dimensões exageradas (9000 px de lado; 8000×8000 = 64 MP): recusadas como grandes demais');
    const progressivo = falso(640, 480, Y420, { marcador: 0xC2 });
    ok(!avaliarJpeg(progressivo, L).erro && lerJpeg(progressivo).progressivo, 'C: JPEG progressivo (SOF2, que o jpeg-js decodifica): aceito');
    /* Ruído depois do EOI (alguns programas deixam): o jpeg-js para no EOI, a conta também. */
    ok(!avaliarJpeg(Buffer.concat([real, Buffer.from('lixo depois do fim')]), L).erro, 'C: bytes depois do EOI: ignorados, como o jpeg-js faz');
  }

  /* ============ D. No servidor de ladrilhos ============ */
  {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'plainus-custo-'));
    process.on('exit', () => fs.rmSync(pasta, { recursive: true, force: true }));
    const arquivoDe = (nome) => (/^[0-9a-f]{64}\.jpg$/.test(String(nome)) ? path.join(pasta, nome) : null);
    const gravar = (bytes) => { const r = crypto.createHash('sha256').update(bytes).digest('hex'); fs.writeFileSync(path.join(pasta, r + '.jpg'), bytes); return r; };
    const Lad = criarLadrilhos({ arquivoDe });

    /* Na MARGEM (entre 144 e 160 MB): o jpeg-js ainda decodificaria;
       o servidor recusa — é o preço da margem de segurança. */
    const ladoMargem = maiorQueCabe(Y444, 1) + 16;
    const margem = liso(ladoMargem, ladoMargem);
    const avM = avaliarJpeg(margem, L);
    ok(avM.codigo === 'mapaGrandeDemais' && avM.custo > TETO && avM.custo <= 160 * MB && decodificaCom(margem, 160 * MB) === true, `D: ${ladoMargem}×${ladoMargem} 4:4:4 custa ${(avM.custo / MB).toFixed(1)} MB: entre 144 e 160 — o jpeg-js decodificaria, o servidor recusa (a margem)`);

    /* 4:4:4 ACIMA dos 160 MB (o caso da etapa E), num arquivo pequeno (liso). */
    const ladoFora = 2900;
    const grande = liso(ladoFora, ladoFora);
    const rG = gravar(grande);
    const av = avaliarJpeg(grande, L);
    ok(av.codigo === 'mapaGrandeDemais' && av.custo > 160 * MB && ladoFora * ladoFora < 16e6 && grande.length < 1024 * 1024, `D: ${ladoFora}×${ladoFora} 4:4:4 (${(ladoFora * ladoFora / 1e6).toFixed(1)} MP, abaixo dos 16 MP; arquivo de ${Math.round(grande.length / 1024)} KB): custo ${(av.custo / MB).toFixed(1)} MB > 160`);
    ok(decodificaCom(grande, 160 * MB) === false, 'D: …e o jpeg-js, com o teto de 160 MB, recusaria mesmo (o problema da etapa E): antes, só se descobria isso no worker');
    const lidos = [];
    const lerOriginal = fs.readFileSync;
    fs.readFileSync = function (f) { if (String(f).startsWith(pasta)) lidos.push(f); return lerOriginal.apply(fs, arguments); };
    global.gc && global.gc();
    const antes = process.memoryUsage();
    const p1 = Lad.plano(rG, 12, 12, null);
    const depois = process.memoryUsage();
    const p2 = Lad.plano(rG, 12, 12, null);
    fs.readFileSync = lerOriginal;
    ok(p1.erro && p1.codigo === 'mapaGrandeDemais' && p2.codigo === 'mapaGrandeDemais', 'D: o plano recusa com o código mapaGrandeDemais — "' + p1.erro + '"');
    ok(lidos.length === 1, 'D: a recusa fica guardada: pedir o plano de novo não lê o arquivo de novo (' + lidos.length + ' leitura)');
    const subiu = (depois.rss - antes.rss) / MB;
    ok(subiu < 10, 'D: avaliar não consome a memória da decodificação: +' + subiu.toFixed(1) + ' MB de RSS (decodificar pediria ' + (av.custo / MB).toFixed(0) + ' MB contados)');
    const e1 = await Lad.estatisticas();
    ok(e1.recusadas === 1 && !e1.trabalho.decodificacoes && !e1.pedidos, 'D: nada foi ao worker: 0 pedidos de ladrilhos, 0 decodificações');
    const av2 = Lad.avaliar(rG);
    ok(av2.codigo === 'mapaGrandeDemais' && av2.largura === ladoFora && av2.subamostragem === '4:4:4' && av2.sugestao && av2.sugestao.largura < ladoFora, 'D: a avaliação para o Mestre traz tamanho, subamostragem, custo, teto e a sugestão (' + av2.sugestao.largura + '×' + av2.sugestao.altura + ')');

    /* O worker, chamado assim mesmo (um plano montado à mão): recusa antes do jpeg-js. */
    const forcado = Object.assign(planoDe(ladoFora, ladoFora, 12, 12, null, L), { resumo: rG });
    let erroWorker = '';
    try { await comPrazo(Lad.gerar(forcado, null, true, ['0,0']), 20000, 'D worker'); } catch (e) { erroWorker = e.message; }
    const e2 = Lad.estatisticas();
    ok(/recusada antes de decodificar: mapaGrandeDemais/.test(erroWorker) && e2.trabalho.recusadas === 1 && e2.trabalho.decodificacoes === 0, 'D: o worker forçado: "' + erroWorker + '" — recusadas 1, decodificações 0 (o jpeg-js nem foi chamado)');

    /* Ilegível no disco: mesmo caminho. */
    const rT = gravar(pintado(64, 48).subarray(0, 200));
    const pT = Lad.plano(rT, 4, 4, null);
    ok(pT.erro && pT.codigo === 'mapaIlegivel', 'D: um JPEG truncado no disco: o plano recusa como mapaIlegivel');

    /* Perto do teto, POR DENTRO: decodifica e gera, como sempre. */
    const ladoDentro = maiorQueCabe(Y444, 1);
    const cabe = liso(ladoDentro, ladoDentro);
    const avC = avaliarJpeg(cabe, L);
    const rC = gravar(cabe);
    const pC = Lad.plano(rC, 12, 12, null);
    ok(!avC.erro && !pC.erro && TETO - avC.custo < 2 * MB, `D: ${ladoDentro}×${ladoDentro} 4:4:4: ${(avC.custo / MB).toFixed(1)} MB, a ${((TETO - avC.custo) / 1024).toFixed(0)} KB do teto — o plano aceita`);
    const t0 = Date.now();
    const feitos = await comPrazo(Lad.gerar(pC, null, true, Array.from(pC.blocos.keys()).slice(0, 4)), 60000, 'D perto do teto');
    const e3 = Lad.estatisticas();
    ok(feitos.length === 4 && feitos.every((l) => l.jpeg && l.jpeg.length > 0) && e3.trabalho.decodificacoes === 1, 'D: …e o worker decodifica e gera os ladrilhos (' + (Date.now() - t0) + ' ms)');
    await Lad.encerrar();
  }

  console.log(falhas ? '\n' + falhas + ' FALHAS' : '\nO custo de decodificar: certo.');
  process.exit(falhas ? 1 : 0);
})().catch((erro) => { console.log('FALHA ' + (erro && erro.stack || erro)); process.exit(1); });
