/* ===================================================================
   nevoa.js — a Névoa de Guerra: a REGRA (não o desenho)

   Este arquivo não desenha nada e não conhece tela nem rede. Ele diz
   quais células de uma cena estão exploradas, quais se veem agora, e
   como uma pincelada do Mestre muda isso. Roda igual nos dois lados
   (como o modelo.js e o acoes.js): no navegador por <script>, ANTES do
   acoes.js; no servidor, por require().

   Quem desenha a névoa é o planta.js (2D) e o mesa3d.js (3D), a partir
   do que este arquivo calcula. Quem decide o que o JOGADOR recebe é o
   visao.js — com as máscaras daqui.


   AS DUAS CAMADAS (não confundir)

     EXPLORAÇÃO   o que a party já conhece da sala. É PERSISTENTE: fica
                  salva na cena (cena.nevoa.exploradas) e sobrevive a
                  recarregar a página, ao backup e ao "Desfazer". Hoje
                  quem a muda é só o Mestre, com o pincel.

     VISÃO ATUAL  o que os personagens enxergam AGORA. NUNCA é salva:
                  é calculada a cada vez a partir das FONTES de visão
                  (cada token que enxerga; um dia, tochas e luzes),
                  das paredes (que bloqueiam) e do alcance.

   O jogador vê o MAPA de tudo o que foi explorado; vê as CRIATURAS só
   onde há visão atual (é assim nas mesas de verdade: você lembra da
   sala, mas não sabe quem entrou nela depois que você saiu).

   Hoje a névoa é MANUAL (modo 'manual'): não há fontes de visão ligadas,
   e a visão atual é a própria exploração — o que o Mestre revelou, a
   party vê, com quem estiver lá. O dia em que a visão automática
   chegar, ela entra como modo novo ('visao'), calculando a visão atual
   com campoDeVisao() para cada fonte, e somando-a à exploração. Nada
   do que existe precisa ser reescrito: só estadoDaVisao() ganha o caso
   novo. Iluminação e tochas, depois, são mais uma máscara cruzada com a
   visão (uma célula escura não se vê, mesmo no alcance).


   COMO A CENA GUARDA A NÉVOA

     cena.nevoa = { ativa: true, exploradas: '<base64>' }

   Sem cena.nevoa, não há névoa (as cenas de antes dela continuam como
   eram). 'exploradas' é um bit por célula, linha a linha (o índice da
   célula é lin * colunas + col), empacotado em bytes e escrito em
   base64: uma cena 60 × 40 (o máximo) cabe em 400 letras. Ela viaja a
   cada ação junto com a campanha, então tinha de ser pequena.

   NA DÚVIDA, ESCONDIDO
   Um texto faltando, curto demais ou estragado vira células ESCONDIDAS,
   nunca reveladas. Erro na névoa não pode mostrar a sala ao jogador.
   =================================================================== */

const Nevoa = (function () {

/* ---------- a máscara: uma célula, um byte (na memória) ----------
   Na memória, um byte por célula (2400 bytes no máximo — nada) deixa as
   contas simples; para guardar, empacota em bits. */

function criar(colunas, linhas, valor) {
  const celulas = new Uint8Array(Math.max(0, colunas * linhas));
  if (valor) celulas.fill(1);
  return { colunas: colunas, linhas: linhas, celulas: celulas };
}

function indice(m, col, lin) {
  return lin * m.colunas + col;
}

function dentro(m, col, lin) {
  return col >= 0 && lin >= 0 && col < m.colunas && lin < m.linhas;
}

function ligada(m, col, lin) {
  return dentro(m, col, lin) && m.celulas[indice(m, col, lin)] === 1;
}

function quantas(m) {
  let n = 0;
  for (let i = 0; i < m.celulas.length; i++) n += m.celulas[i];
  return n;
}

/* a ∪ b (mesmo tamanho), numa máscara nova. */
function unir(a, b) {
  const m = criar(a.colunas, a.linhas, false);
  for (let i = 0; i < m.celulas.length; i++) m.celulas[i] = a.celulas[i] | b.celulas[i];
  return m;
}


/* ---------- base64 (o mesmo no Node e no navegador) ----------
   Feito à mão: o Buffer só existe no Node e o btoa só no navegador, e
   os dois lados precisam escrever exatamente o mesmo texto. */

const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function paraTexto(m) {
  const bytes = new Uint8Array(Math.ceil(m.celulas.length / 8));
  for (let i = 0; i < m.celulas.length; i++) {
    if (m.celulas[i]) bytes[i >> 3] |= 1 << (i & 7);
  }
  let texto = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    texto += LETRAS[(n >> 18) & 63] + LETRAS[(n >> 12) & 63]
      + (i + 1 < bytes.length ? LETRAS[(n >> 6) & 63] : '=')
      + (i + 2 < bytes.length ? LETRAS[n & 63] : '=');
  }
  return texto;
}

/* O texto lido de volta numa máscara colunas × linhas. O que faltar
   (texto curto, vazio, estragado) fica ESCONDIDO; o que sobrar, é
   ignorado. */
function doTexto(texto, colunas, linhas) {
  const m = criar(colunas, linhas, false);
  if (typeof texto !== 'string' || !BASE64.test(texto)) return m;
  const limpo = texto.replace(/=+$/, '');
  const bytes = [];
  let acumulado = 0, bits = 0;
  for (let i = 0; i < limpo.length; i++) {
    acumulado = (acumulado << 6) | LETRAS.indexOf(limpo[i]);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((acumulado >> bits) & 255);
    }
  }
  const total = Math.min(m.celulas.length, bytes.length * 8);
  for (let i = 0; i < total; i++) {
    if (bytes[i >> 3] & (1 << (i & 7))) m.celulas[i] = 1;
  }
  return m;
}

/* O tamanho máximo do texto de uma máscara (60 × 40 = 2400 bits = 300
   bytes = 400 letras). Mais que isso é lixo. */
const LIMITE_TEXTO = 400;

function textoValido(texto) {
  return typeof texto === 'string' && texto.length <= LIMITE_TEXTO && BASE64.test(texto);
}


/* ---------- a névoa de uma cena ---------- */

/* A névoa de uma cena nova: ligada, tudo escondido. */
function nova(colunas, linhas) {
  return { ativa: true, exploradas: paraTexto(criar(colunas, linhas, false)) };
}

function ativa(cena) {
  return !!(cena && cena.nevoa && cena.nevoa.ativa);
}

/* A EXPLORAÇÃO da cena (o que está salvo). Sem névoa ligada, null: quem
   chama entende "tudo à mostra". */
function exploracao(cena) {
  if (!ativa(cena)) return null;
  return doTexto(cena.nevoa.exploradas, cena.colunas, cena.linhas);
}

function gravarExploracao(cena, m) {
  cena.nevoa.exploradas = paraTexto(m);
}

/* As duas camadas de uma vez: { explorada, visivel }, ou null sem
   névoa. É por AQUI que o visao.js pergunta — e é aqui que a visão
   automática entra um dia (ver o topo do arquivo). */
function estadoDaVisao(cena) {
  const explorada = exploracao(cena);
  if (!explorada) return null;
  /* Modo manual (o único hoje): a visão atual é o que foi explorado. */
  return { explorada: explorada, visivel: explorada };
}


/* ---------- as formas do pincel ----------
   Todas devolvem uma máscara do tamanho da cena com as células que a
   forma toca. O navegador do Mestre calcula a forma (é o que ele vê
   embaixo do cursor) e manda a MÁSCARA da pincelada; o servidor não
   precisa saber de formas — só aplica a máscara.

     { forma: 'redondo',   col, lin, tamanho }   pincel: o diâmetro em células
     { forma: 'quadrado',  col, lin, tamanho }   pincel: o lado em células
     { forma: 'retangulo', de: {col, lin}, ate: {col, lin} }
     { forma: 'circulo',   col, lin, raio }      centro numa célula, raio em células */

const TAMANHO_PINCEL = [1, 9];

function forma(colunas, linhas, f) {
  const m = criar(colunas, linhas, false);
  const pinta = function (col, lin) { if (dentro(m, col, lin)) m.celulas[indice(m, col, lin)] = 1; };
  const num = function (v, padrao) { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : padrao; };
  if (!f || typeof f !== 'object') return m;

  if (f.forma === 'retangulo' && f.de && f.ate) {
    const c0 = Math.min(num(f.de.col, 0), num(f.ate.col, 0)), c1 = Math.max(num(f.de.col, 0), num(f.ate.col, 0));
    const l0 = Math.min(num(f.de.lin, 0), num(f.ate.lin, 0)), l1 = Math.max(num(f.de.lin, 0), num(f.ate.lin, 0));
    for (let lin = Math.max(0, l0); lin <= Math.min(linhas - 1, l1); lin++) {
      for (let col = Math.max(0, c0); col <= Math.min(colunas - 1, c1); col++) pinta(col, lin);
    }
    return m;
  }

  const col = num(f.col, 0), lin = num(f.lin, 0);
  if (f.forma === 'circulo') {
    /* Do centro da célula do meio ao centro de cada célula: dentro do
       raio (com 0,4 de folga: o raio 1 é uma cruz, o 2 é um disco de 21 —
       o mesmo do pincel redondo de 5). */
    const raio = Math.max(0, Math.min(Math.max(colunas, linhas), num(f.raio, 0)));
    for (let dl = -raio; dl <= raio; dl++) {
      for (let dc = -raio; dc <= raio; dc++) {
        if (dc * dc + dl * dl <= (raio + 0.4) * (raio + 0.4)) pinta(col + dc, lin + dl);
      }
    }
    return m;
  }

  /* Pincel: um quadrado ou um disco de 'tamanho' células, com a célula
     do cursor no meio (tamanho par: o meio fica no canto de cima e da
     esquerda — o mesmo em qualquer tela). */
  const tamanho = Math.min(TAMANHO_PINCEL[1], Math.max(TAMANHO_PINCEL[0], num(f.tamanho, 1)));
  const antes = Math.floor((tamanho - 1) / 2);
  const meio = (tamanho - 1) / 2;
  for (let i = 0; i < tamanho; i++) {
    for (let j = 0; j < tamanho; j++) {
      if (f.forma === 'redondo' && (i - meio) * (i - meio) + (j - meio) * (j - meio) > (tamanho / 2) * (tamanho / 2)) continue;
      pinta(col - antes + j, lin - antes + i);
    }
  }
  return m;
}


/* ---------- mudar a exploração ----------
   modo 'revelar' liga as células da pincelada; 'esconder' desliga. */
function aplicar(m, modo, pincelada) {
  const valor = modo === 'revelar' ? 1 : 0;
  for (let i = 0; i < m.celulas.length; i++) {
    if (pincelada.celulas[i]) m.celulas[i] = valor;
  }
  return m;
}

/* A cena mudou de tamanho (editar, ou a calibração da grade): cada
   célula que continua existindo guarda o que era; as novas nascem
   escondidas. */
function redimensionar(cena, colunasAntes, linhasAntes) {
  if (!cena.nevoa) return;
  const antes = doTexto(cena.nevoa.exploradas, colunasAntes, linhasAntes);
  const depois = criar(cena.colunas, cena.linhas, false);
  for (let lin = 0; lin < Math.min(linhasAntes, cena.linhas); lin++) {
    for (let col = 0; col < Math.min(colunasAntes, cena.colunas); col++) {
      depois.celulas[indice(depois, col, lin)] = antes.celulas[indice(antes, col, lin)];
    }
  }
  cena.nevoa.exploradas = paraTexto(depois);
}

/* A névoa de uma cena que veio de fora (o "Desfazer" de cena apagada,
   um backup): só os dois campos, conferidos. Estragada → ligada e toda
   escondida (na dúvida, escondido). */
function conferir(nevoa, colunas, linhas) {
  if (nevoa === undefined || nevoa === null) return undefined;
  if (typeof nevoa !== 'object' || Array.isArray(nevoa) || !textoValido(nevoa.exploradas)) return nova(colunas, linhas);
  return { ativa: nevoa.ativa !== false, exploradas: paraTexto(doTexto(nevoa.exploradas, colunas, linhas)) };
}


/* ---------- as paredes como máscara ---------- */
function paredes(cena) {
  const m = criar(cena.colunas, cena.linhas, false);
  (cena.paredes || []).forEach(function (p) {
    for (let lin = p[1]; lin < p[1] + p[3]; lin++) {
      for (let col = p[0]; col < p[0] + p[2]; col++) {
        if (dentro(m, col, lin)) m.celulas[indice(m, col, lin)] = 1;
      }
    }
  });
  return m;
}


/* ---------- o campo de visão de UMA fonte (para o futuro) ----------
   Ainda NÃO está ligado a nada: é a peça que a visão automática vai
   usar (uma chamada por token que enxerga, ou por tocha). Fica aqui,
   pronta e testada, para essa fase não precisar mexer na regra.

   Uma célula se vê da origem se está no alcance (do centro da origem
   ao centro dela, em células) e se a linha entre os dois centros não
   atravessa nenhuma célula de parede no caminho. A parede em si se
   vê (é ela que você enxerga quando a sala acaba); o que está atrás
   dela, não. 'bloqueios' é uma máscara (as paredes; um dia, portas
   fechadas e obstáculos). */
function campoDeVisao(colunas, linhas, origem, raio, bloqueios) {
  const m = criar(colunas, linhas, false);
  if (!dentro(m, origem.col, origem.lin)) return m;
  const alcance = Math.max(0, Number(raio) || 0);
  const bloqueia = function (col, lin) { return !!(bloqueios && ligada(bloqueios, col, lin)); };

  for (let lin = 0; lin < linhas; lin++) {
    for (let col = 0; col < colunas; col++) {
      const dc = col - origem.col, dl = lin - origem.lin;
      if (dc * dc + dl * dl > (alcance + 0.4) * (alcance + 0.4)) continue;
      /* A linha de centro a centro, em passos de um quarto de célula:
         barato (só roda quando uma fonte se mexe, nunca por quadro) e
         sem os buracos do Bresenham nas diagonais. */
      const passos = Math.max(1, Math.ceil(Math.max(Math.abs(dc), Math.abs(dl)) * 4));
      let livre = true;
      for (let k = 1; k < passos; k++) {
        const c = Math.floor(origem.col + 0.5 + dc * k / passos);
        const l = Math.floor(origem.lin + 0.5 + dl * k / passos);
        if ((c !== col || l !== lin) && (c !== origem.col || l !== origem.lin) && bloqueia(c, l)) { livre = false; break; }
      }
      if (livre) m.celulas[indice(m, col, lin)] = 1;
    }
  }
  return m;
}


return {
  criar: criar, ligada: ligada, quantas: quantas, unir: unir,
  paraTexto: paraTexto, doTexto: doTexto, textoValido: textoValido, LIMITE_TEXTO: LIMITE_TEXTO,
  nova: nova, ativa: ativa, exploracao: exploracao, gravarExploracao: gravarExploracao, estadoDaVisao: estadoDaVisao,
  forma: forma, TAMANHO_PINCEL: TAMANHO_PINCEL, aplicar: aplicar, redimensionar: redimensionar, conferir: conferir,
  paredes: paredes, campoDeVisao: campoDeVisao
};
})();


if (typeof module !== 'undefined' && module.exports) {
  module.exports = Nevoa;
}
