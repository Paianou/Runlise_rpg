/* ===================================================================
   visao.js — a fronteira entre a mesa e o jogador

   Tudo o que o jogador pode VER e tudo o que ele pode FAZER passa por
   aqui, e só por aqui:

     visaoDoJogador()     O QUE ele vê. O painel do jogador desenha só o
                          que sai desta função — nunca a campanha inteira.
     ACOES_JOGADOR        o que ele pode FAZER, com nome — como as ações
                          do Mestre no acoes.js:
                            salvarHeroi    a PRÓPRIA ficha
                            concentracao   "Concentrando" no próprio combatente
                            rolagem        o SERVIDOR rola, e grava no
                                           registro da mesa
                            mensagem       o chat (serve ao Mestre também,
                                           com as regras dele)

   RODA NOS DOIS LADOS (como o acoes.js e o modelo.js)
   No servidor, visaoDoJogador() roda ANTES de enviar: o que ela tira
   não chega ao navegador do jogador (problema 5 do CLAUDE.md: dado de
   Mestre não é escondido, é NÃO ENVIADO). E as ações rodam lá, com a
   SESSÃO que o servidor conferiu pela chave — nunca com quem o
   navegador diz ser.

   No navegador, enviarMeuHeroi() e companhia (no fim do arquivo)
   mandam essas ações ao servidor pela conexão (conexao.js).


   LISTA BRANCA, SEMPRE
   Cada campo público é copiado UM A UM. O contrário — copiar tudo e
   apagar os segredos — vazaria o primeiro campo secreto que alguém
   criasse e esquecesse de apagar aqui. Com lista branca, um campo
   novo nasce escondido até alguém decidir mostrá-lo.
   =================================================================== */

const { visaoDoJogador, canalPrivado, mensagensDoJogador, LIMITE_TEXTO_MENSAGEM, ACOES_JOGADOR, aplicarAcaoJogador, Sorte, cenaEmJogo, olharDaCena } = (function () {

/* As regras que vêm do modelo.js: no navegador, ele já foi carregado
   antes deste arquivo; no Node, entra por require(). */
const modelo = (typeof require === 'function' && typeof module !== 'undefined')
  ? require('./modelo.js')
  : { retratoSeguro: retratoSeguro, regrasPersonagem: regrasPersonagem, marcarAreaNaCena: marcarAreaNaCena, imagemDaCena: imagemDaCena };
/* A Névoa de Guerra (nevoa.js): do mesmo jeito. No navegador, a página
   carrega o nevoa.js antes deste arquivo. */
const NEVOA = (typeof require === 'function' && typeof module !== 'undefined')
  ? require('./nevoa.js')
  : (typeof Nevoa !== 'undefined' ? Nevoa : null);

/* O que se vê de um inimigo de longe: o estado, não o número. "Está
   sangrando" é o que o Mestre diria em voz alta; "faltam 7 PV" não. */
function palavraDeVida(pv, pvMax) {
  if (pv <= 0) return 'Abatido';
  const proporcao = pvMax ? pv / pvMax : 1;
  if (proporcao <= 0.25) return 'Quase caindo';
  if (proporcao <= 0.5) return 'Sangrando';
  if (proporcao < 1) return 'Ferido';
  return 'Ileso';
}


/* opcoes.mapaEmLadrilhos (servidor/mesa.js, a chave do MESA3D.md etapa
   6): a cena vai SEM o endereço da imagem — o mapa chega em ladrilhos,
   pedidos pelo socket (mapa:plano, mapa:ladrilhos). */
function visaoDoJogador(estado, jogadorId, opcoes) {
  const c = estado.campanha;
  const herois = estado.herois || [];
  const meu = herois.find(function (h) { return h.dono === jogadorId; }) || null;
  const combate = estado.combate || { combatentes: [] };
  const combatentes = combate.combatentes || [];

  /* As condições de cada herói vêm do combate (é lá que o Mestre as
     aplica). Visíveis para todos: ninguém esconde que está caído. */
  function condicoesDe(heroiId) {
    const noCombate = combatentes.find(function (x) { return x.heroiId === heroiId; });
    return noCombate ? (noCombate.condicoes || []).slice() : [];
  }

  return {
    campanha: {
      nome: c.nome, sistema: c.sistema, sessao: c.sessao,
      premissa: c.premissa, cenario: c.cenario, tom: c.tom,
      /* Linhas e véus são justamente para os jogadores verem. */
      linhas: c.linhas || c.limites, veus: c.veus,
      nivelInicial: c.nivelInicial, regra: c.regra
    },
    mestre: estado.mestre.nome,
    /* O som ambiente: o Mestre escolhe, todos ouvem. Só o que tocar —
       o painel de áudio do Mestre não vem. */
    audio: {
      pista: String((estado.audio && estado.audio.pista) || '').slice(0, 60),
      tocando: !!(estado.audio && estado.audio.tocando),
      volume: inteiro(estado.audio && estado.audio.volume, 0, 100, 0)
    },
    grupo: estado.grupo ? estado.grupo.nome : '',
    regras: modelo.regrasPersonagem(estado),

    /* A própria ficha vem inteira — é dele. Cópia, para a tela não
       mexer no Estado por engano. */
    meuHeroi: meu ? JSON.parse(JSON.stringify(meu)) : null,

    /* Os companheiros: o que se vê olhando para o lado. A vida dos
       aliados é pública na mesa — é o que decide quem curar. */
    party: herois.filter(function (h) { return h !== meu; }).map(function (h) {
      return {
        id: h.id, nome: h.nome, classe: h.classe, nivel: h.nivel, jogador: h.jogador || '',
        pv: h.pv, pvMax: h.pvMax, condicoes: condicoesDe(h.id),
        /* O retrato é o que se vê do companheiro — público. */
        foto: h.ficha ? modelo.retratoSeguro(h.ficha.foto) : null
      };
    }),

    cena: cenaPublica(estado, meu, jogadorId, opcoes),
    combate: combatePublico(estado, meu),

    /* Do diário, só o que a party viveu: o resumo. As notas do Mestre
       ficam de fora, e as pendências também (são a lista de afazeres
       dele, e várias contam o que ainda vai acontecer). */
    diario: (estado.diario || []).map(function (d) {
      return { id: d.id, sessao: d.sessao, data: d.data, titulo: d.titulo, resumo: d.resumo, emAberto: !!d.emAberto };
    }).sort(function (a, b) { return b.sessao - a.sessao; }),

    /* Segredo só vira público quando o Mestre marca como revelado. */
    segredos: (estado.segredos || []).filter(function (s) { return s.revelado; }).map(function (s) {
      return { id: s.id, titulo: s.titulo, texto: s.texto, reveladoEm: s.reveladoEm || null };
    }),

    /* NPCs que a party já conheceu: quem são e como são. Objetivo,
       atitude, facção, segredo e notas são do Mestre. */
    conhecidos: (estado.npcs || []).filter(function (n) { return n.conhecido; }).map(function (n) {
      return { id: n.id, nome: n.nome, papel: n.papel, local: n.local, aparencia: n.aparencia, morto: n.status === 'morto' };
    }),

    mensagens: mensagensDoJogador(estado, jogadorId),

    rolagensMesa: (estado.rolagensMesa || []).slice(0, 15).map(function (r) {
      return { id: r.id, autor: r.autor, personagem: r.personagem, texto: r.texto, formula: r.formula, total: r.total, marca: r.marca };
    })
  };
}


/* ===================================================================
   O CHAT

   Três tipos de conversa (o "canal" de cada mensagem):
     'mesa'                 todos leem: o Mestre e os jogadores
     'equipe'               só os jogadores — o Mestre fica de fora
     'privado:<jogadorId>'  só aquele jogador e o Mestre

   Do jogador, saem a mesa, a equipe e a conversa DELE com o Mestre.
   A conversa privada de outro jogador não sai daqui — não chega ao
   navegador dele. Do mesmo jeito, a conversa da equipe não vai para o
   Mestre (o servidor/mesa.js a tira antes de mandar a campanha a ele).

   O AUTOR, NA VISÃO DO JOGADOR
   Sai o nome, o personagem e se a mensagem é dele mesmo — mas NÃO o
   jogadorId de quem escreveu: os ids dos outros não são da conta de
   ninguém (quem identifica cada jogador é a chave, no servidor).
   =================================================================== */

const LIMITE_MENSAGENS = 300;
const LIMITE_TEXTO_MENSAGEM = 500;

function canalPrivado(jogadorId) {
  return 'privado:' + jogadorId;
}

function mensagensDoJogador(estado, jogadorId) {
  const meu = canalPrivado(jogadorId);
  return (estado.mensagens || [])
    .filter(function (m) { return m.canal === 'mesa' || m.canal === 'equipe' || m.canal === meu; })
    .map(function (m) {
      return {
        id: m.id, canal: m.canal, texto: m.texto, quando: m.quando,
        autor: {
          papel: m.autor.papel, nome: m.autor.nome, personagem: m.autor.personagem || '',
          eu: m.autor.papel === 'jogador' && m.autor.jogadorId === jogadorId
        }
      };
    });
}


/* O dono de uma área marcada por um jogador (modelo.js, as áreas). */
function donoDaArea(jogadorId) {
  return 'j:' + jogadorId;
}

/* A cena em jogo — a mesma regra para a visão e para moverMeuToken. */
function cenaEmJogo(estado) {
  const cenas = estado.cenas || [];
  return cenas.find(function (x) { return x.id === estado.cenaAtual; }) || cenas[0] || null;
}

/* A cena em jogo, sem os marcadores: eles são as notas do Mestre
   sobre a sala ("Glifo de Chamas, CD 15", "a coroa está aqui"). Um
   jogador que visse o marcador de armadilha nunca cairia nela.
   Cada token diz se é o "meu" de quem está olhando — é o que a tela
   usa para deixar arrastar só esse. As áreas vão todas (a bola de fogo
   é para a mesa ver), cada uma com o nome de quem marcou e se é a
   "minha" — o dono em si (o id do jogador) fica aqui. */
/* A figura de cada token, já RESOLVIDA aqui no servidor
   (CATALOGO_FIGURAS.daMesa): a do painel do token, a da ficha do herói
   ou a do bestiário, ou a sugerida. É o servidor que sabe de quem é
   cada token — o jogador não recebe o heroiId dos outros, nem o
   bestiário do Mestre, então não teria como decidir sozinho. O catálogo
   é procurado na hora (no Node, por require; no navegador, a página o
   carrega). */
const CATALOGO_NODE = (typeof require === 'function' && typeof module !== 'undefined')
  ? require('./figuras/catalogo.js').CATALOGO_FIGURAS : null;
function catalogoDeFiguras() {
  return CATALOGO_NODE || (typeof CATALOGO_FIGURAS !== 'undefined' ? CATALOGO_FIGURAS : null);
}
function figuraDoToken(estado, t) {
  const catalogo = catalogoDeFiguras();
  if (!catalogo) return { modelo: t.modelo, tamanho: t.tamanho };
  return catalogo.daMesa(estado, t);
}

/* ===================================================================
   A NÉVOA DE GUERRA, NA VISÃO DO JOGADOR

   O que a névoa esconde NÃO É ENVIADO (o mesmo princípio dos
   marcadores). As duas camadas vêm do nevoa.js (estadoDaVisao):
     explorada   o MAPA que a party conhece: as paredes vão só daí (e
                 das células vizinhas, para o contorno da sala aparecer)
     visivel     o que se vê AGORA: inimigos e as áreas do Mestre só
                 vão daí. (Hoje, na névoa manual, as duas são iguais.)
   Os heróis vão sempre — o próprio e os aliados (decisão B do
   MESA3D.md): a party sabe onde a party está.

   Névoa ligada sem o nevoa.js carregado (não acontece no servidor, que
   o carrega por require): tudo escondido. Na dúvida, escondido.
   =================================================================== */
function olharDaCena(cena) {
  if (!(cena && cena.nevoa && cena.nevoa.ativa)) return null;
  if (!NEVOA) return { explorada: { colunas: cena.colunas, linhas: cena.linhas, celulas: new Uint8Array(cena.colunas * cena.linhas) }, visivel: { colunas: cena.colunas, linhas: cena.linhas, celulas: new Uint8Array(cena.colunas * cena.linhas) }, semRegra: true };
  return NEVOA.estadoDaVisao(cena);
}

function celulaLigada(m, col, lin) {
  return col >= 0 && lin >= 0 && col < m.colunas && lin < m.linhas && m.celulas[lin * m.colunas + col] === 1;
}

/* Um token se vê se ALGUMA das células dele está visível (uma figura
   grande ocupa 2 × 2 ou 3 × 3). Herói, sempre. O tamanho é o DECIDIDO
   (CATALOGO_FIGURAS.daMesa, fase 7: o do painel, o do bestiário, o da
   raça), o mesmo que a figura mostra; sem o estado, o do painel. */
function tokenAVista(t, olhar, estado) {
  if (!olhar || t.tipo === 'heroi') return true;
  const catalogo = catalogoDeFiguras();
  const tamanhos = catalogo && catalogo.tamanhos;
  const tamanho = estado && catalogo && catalogo.daMesa ? catalogo.daMesa(estado, t).tamanho : t.tamanho;
  const lado = (tamanho && tamanhos && tamanhos[tamanho] && tamanhos[tamanho].celulas) || 1;
  for (let dl = 0; dl < lado; dl++) {
    for (let dc = 0; dc < lado; dc++) {
      if (celulaLigada(olhar.visivel, t.col + dc, t.lin + dl)) return true;
    }
  }
  return false;
}

/* As paredes que o jogador recebe: cada célula de parede explorada, ou
   vizinha (as 8 em volta) de uma explorada — a parede que fecha a sala
   revelada aparece; a planta do resto, não. Saem em tiras por linha
   ([col, lin, comprimento, 1]), o mesmo formato de sempre. */
function paredesVistas(cena, explorada) {
  const parede = NEVOA ? NEVOA.paredes(cena) : null;
  if (!parede) return [];
  const tiras = [];
  for (let lin = 0; lin < cena.linhas; lin++) {
    let inicio = -1;
    for (let col = 0; col <= cena.colunas; col++) {
      let vista = false;
      if (col < cena.colunas && celulaLigada(parede, col, lin)) {
        for (let dl = -1; dl <= 1 && !vista; dl++) {
          for (let dc = -1; dc <= 1 && !vista; dc++) vista = celulaLigada(explorada, col + dc, lin + dl);
        }
      }
      if (vista && inicio === -1) inicio = col;
      if (!vista && inicio !== -1) { tiras.push([inicio, lin, col - inicio, 1]); inicio = -1; }
    }
  }
  return tiras;
}

/* O token de um combatente na cena: pelo id (tokens novos) ou, nos
   tokens antigos sem o id, pelo nome — a mesma ligação do acoes.js
   (trazerCombatentesAoMapa). */
function tokenDoCombatente(cena, x) {
  return (cena.tokens || []).find(function (t) {
    return t.tipo !== 'heroi' && (t.combatenteId ? t.combatenteId === x.id : t.nome === x.nome);
  }) || null;
}

function cenaPublica(estado, meu, jogadorId, opcoes) {
  const cena = cenaEmJogo(estado);
  if (!cena) return null;
  const olhar = olharDaCena(cena);
  const minha = donoDaArea(jogadorId);
  const emLadrilhos = !!(opcoes && opcoes.mapaEmLadrilhos);

  return {
    id: cena.id, nome: cena.nome, visibilidade: cena.visibilidade,
    colunas: cena.colunas, linhas: cena.linhas,
    paredes: olhar ? paredesVistas(cena, olhar.explorada) : cena.paredes.map(function (p) { return p.slice(); }),
    /* O mapa em ladrilhos: o endereço da imagem NÃO vai (com ele, o
       jogador baixaria o mapa inteiro); vai só "esta cena tem mapa". */
    imagem: emLadrilhos ? null : cena.imagem,
    /* "mapa": uma marca opaca (opcoes.marcaDoMapa, do servidor) que
       muda quando a imagem ou a calibração mudam — o navegador sabe que
       precisa pedir de novo sem saber que imagem é. Sem imagem, false. */
    mapa: emLadrilhos ? (modelo.imagemDaCena(cena) ? (opcoes.marcaDoMapa ? opcoes.marcaDoMapa(cena) : true) : false) : undefined,
    /* A calibração da grade (fase 3): sem ela, o 3D esticaria a imagem. */
    grade: cena.grade,
    /* A névoa: só a camada EXPLORADA (é o que se desenha escuro ou não).
       Sem névoa, null — a tela desenha tudo à mostra. */
    nevoa: olhar ? { exploradas: NEVOA ? NEVOA.paraTexto(olhar.explorada) : '' } : null,
    marcadores: [],
    /* As áreas dos jogadores vão sempre (são da party). As do Mestre,
       só com o centro numa célula visível: uma área marcada na névoa
       contaria onde está o perigo. */
    areas: (cena.areas || []).filter(function (a) {
      if (!olhar || a.dono !== 'mestre') return true;
      return celulaLigada(olhar.visivel, Math.min(cena.colunas - 1, Math.floor(a.x)), Math.min(cena.linhas - 1, Math.floor(a.y)));
    }).map(function (a) {
      return { id: a.id, x: a.x, y: a.y, raio: a.raio, nome: a.nome, minha: a.dono === minha };
    }),
    tokens: cena.tokens.filter(function (t) { return tokenAVista(t, olhar, estado); }).map(function (t) {
      const figura = figuraDoToken(estado, t);
      return { id: t.id, nome: t.nome, inicial: t.inicial, tipo: t.tipo, col: t.col, lin: t.lin, meu: !!(meu && t.heroiId === meu.id),
        /* A figura (fases 5 e 7). O heroiId NÃO vai: o jogador só sabe
           qual é o dele (meu); de quem são os outros é do Mestre. */
        modelo: figura.modelo, direcao: t.direcao, tamanho: figura.tamanho };
    })
  };
}


/* A ordem de iniciativa como a mesa a vê:
     - de aliados, o PV de verdade; de inimigos, só a palavra;
     - CA de inimigo, nunca (é o que se descobre errando o ataque);
     - a 'nota' de cada combatente fica de fora: é anotação do Mestre
       ("Drenar Vida usado", "Garras paralisantes");
     - as condições ficam: estar caído ou amedrontado se vê;
     - inimigo com token NA NÉVOA da cena em jogo não vem (nem o nome,
       nem a iniciativa, nem a vez): a lista contaria quem está
       escondido. Na vez dele, ninguém aparece com a vez. Inimigo sem
       token no mapa continua vindo: o Mestre o pôs na luta sem lugar. */
function combatePublico(estado, meu) {
  const combate = estado.combate;
  if (!combate || (!combate.ativo && !(combate.combatentes || []).length)) return null;

  const lista = combate.combatentes || [];
  /* De quem é a vez: o primeiro que ainda não agiu e está de pé — a
     mesma regra da tela de Combate. Calculado aqui porque o PV dos
     inimigos não sai desta função. */
  const vez = lista.find(function (x) { return !x.agiu && x.pv > 0; });

  const cena = cenaEmJogo(estado);
  const olhar = olharDaCena(cena);
  const aVista = function (x) {
    if (!olhar || x.tipo === 'heroi') return true;
    const token = tokenDoCombatente(cena, x);
    return !token || tokenAVista(token, olhar, estado);
  };

  return {
    ativo: !!combate.ativo,
    rodada: combate.rodada,
    encontro: combate.encontro || '',
    combatentes: lista.filter(aVista).map(function (x) {
      const aliado = x.tipo === 'heroi';
      const publico = {
        id: x.id, nome: x.nome, tipo: aliado ? 'heroi' : 'inimigo',
        iniciativa: x.iniciativa, agiu: !!x.agiu,
        vez: !!combate.ativo && vez === x, meu: !!(meu && x.heroiId === meu.id),
        caido: x.pv <= 0,
        condicoes: (x.condicoes || []).slice()
      };
      if (aliado) {
        publico.pv = x.pv;
        publico.pvMax = x.pvMax;
      } else {
        publico.vida = palavraDeVida(x.pv, x.pvMax);
      }
      return publico;
    })
  };
}


/* ===================================================================
   AS AÇÕES DO JOGADOR

   Mesmo roteiro do acoes.js: cada ação recebe a campanha, a SESSÃO de
   quem pede e os dados do pedido; confere se aquela pessoa pode fazer
   aquilo; muda só o pedaço dela. Devolve {} se deu certo, ou
   { erro: 'texto' } — e aí não mudou nada.

   A sessão: { papel: 'jogador' | 'mestre', jogadorId, nome }. No
   servidor ela vem da CHAVE conferida, nunca do que o navegador diz.
   =================================================================== */

const LIMITE_HEROI = 260000;      /* a ficha inteira, com o retrato */
const LIMITE_HEROIS = 12;
const ID = /^[A-Za-z0-9_-]{1,40}$/;

function inteiro(valor, minimo, maximo, padrao) {
  const n = parseInt(valor, 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, minimo), maximo) : padrao;
}

function ehObjeto(x) {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}

const ACOES_JOGADOR = {

  /* Salvar a própria ficha. O PV ATUAL não vem da ficha: quem tira e
     dá PV na mesa é o Mestre, no combate. A ficha só muda o máximo. */
  salvarHeroi: function (estado, sessao, dados) {
    if (sessao.papel !== 'jogador') return { erro: 'Só jogador salva a própria ficha.' };
    const enviado = dados.heroi;
    if (!ehObjeto(enviado) || !ID.test(String(enviado.id))) return { erro: 'Ficha inválida.' };
    if (enviado.ficha !== undefined && !ehObjeto(enviado.ficha)) return { erro: 'Ficha inválida.' };
    if (JSON.stringify(enviado).length > LIMITE_HEROI) return { erro: 'A ficha ficou grande demais (a foto, talvez).' };
    /* A foto vem do navegador do jogador: só entra se for o JPEG que o
       site gera, no tamanho de retrato — nunca 5 MB, nunca um SVG. */
    if (enviado.ficha && enviado.ficha.foto && !modelo.retratoSeguro(enviado.ficha.foto)) {
      return { erro: 'Essa foto não é válida. Escolha outra imagem.' };
    }

    /* LISTA BRANCA, como na visão: o herói guardado é montado campo a
       campo, com o tipo conferido — o que o navegador mandar a mais fica
       de fora. Antes, o objeto que chegava era guardado inteiro: uma
       "classe" que fosse um objeto, ou um campo inventado de 200 KB, ia
       para a tela do Mestre e para a party de todo mundo.
       Quem é o dono sai da SESSÃO: o navegador não escolhe de quem é o
       personagem. Os números que a mesa inteira vê chegam conferidos.
       Os campos são os do Ficha.resumoDoHeroi (ficha.js). A ficha em si
       (heroi.ficha) só é lida pelo próprio jogador — vai como veio. */
    const textoCurto = function (valor, limite) { return typeof valor === 'string' ? valor.slice(0, limite) : ''; };
    const heroi = {
      id: enviado.id,
      dono: sessao.jogadorId,
      jogador: String(sessao.nome || 'Jogador').slice(0, 30),
      nome: typeof enviado.nome === 'string' && enviado.nome.trim() ? enviado.nome.trim().slice(0, 40) : 'Sem nome',
      classe: textoCurto(enviado.classe, 120),
      nivel: inteiro(enviado.nivel, 1, 20, 1),
      ca: inteiro(enviado.ca, 0, 40, 10),
      pp: inteiro(enviado.pp, 0, 99, 10),
      bonusIniciativa: inteiro(enviado.bonusIniciativa, -10, 20, 0),
      pvMax: inteiro(enviado.pvMax, 1, 999, 1),
      rodape: textoCurto(enviado.rodape, 80),
      estado: textoCurto(enviado.estado, 80),
      /* A figura 3D que o jogador escolheu na ficha (fase 7): só um id do
         catálogo; qualquer outra coisa vira '' (= a sugestão pela classe).
         Sempre presente, para o Object.assign abaixo não manter a antiga
         quando ele volta para "pela classe". */
      figura: catalogoDeFiguras() && typeof enviado.figura === 'string' && catalogoDeFiguras().idValido(enviado.figura) ? enviado.figura : ''
    };
    /* A terceira estatística do cartão do Mestre (mestre.js lê
       heroi.terceira.rotulo direto): sempre existe. */
    heroi.terceira = ehObjeto(enviado.terceira)
      ? { rotulo: textoCurto(enviado.terceira.rotulo, 30), valor: textoCurto(String(enviado.terceira.valor === undefined ? '' : enviado.terceira.valor), 30) }
      : { rotulo: 'Iniciativa', valor: (heroi.bonusIniciativa >= 0 ? '+' : '') + heroi.bonusIniciativa };
    /* A ficha só vai quando veio; um herói novo sem ficha ganha uma vazia
       (as telas do jogador leem meuHeroi.ficha por dentro). */
    if (enviado.ficha) heroi.ficha = enviado.ficha;

    estado.herois = estado.herois || [];
    const posicao = estado.herois.findIndex(function (h) { return h.id === heroi.id; });

    if (posicao === -1) {
      if (estado.herois.some(function (h) { return h.dono === sessao.jogadorId; })) return { erro: 'Você já tem um personagem nesta campanha.' };
      if (estado.herois.length >= LIMITE_HEROIS) return { erro: 'Esta mesa já está cheia.' };
      heroi.pv = heroi.pvMax;
      if (!heroi.ficha) heroi.ficha = {};
      estado.herois.push(heroi);
      return { novo: true };
    }

    const antigo = estado.herois[posicao];
    if (antigo.dono !== sessao.jogadorId) return { erro: 'Esse personagem não é seu.' };

    /* Estava com a vida cheia? Continua cheio com o máximo novo (subir
       de nível não deixa ninguém ferido). Estava ferido? O atual fica
       como estava — curar é com o Mestre. */
    heroi.pv = antigo.pv >= antigo.pvMax ? heroi.pvMax : Math.min(antigo.pv, heroi.pvMax);
    estado.herois[posicao] = Object.assign({}, antigo, heroi);

    /* O token dele, em qualquer cena, acompanha o nome. */
    (estado.cenas || []).forEach(function (cena) {
      (cena.tokens || []).forEach(function (t) {
        if (t.heroiId !== heroi.id || !heroi.nome) return;
        t.nome = heroi.nome;
        t.inicial = heroi.nome.charAt(0).toUpperCase();
      });
    });

    /* Se ele estiver no combate, nome, CA e PV máximo acompanham. */
    ((estado.combate && estado.combate.combatentes) || []).forEach(function (c) {
      if (c.heroiId !== heroi.id) return;
      c.nome = heroi.nome;
      c.ca = heroi.ca;
      c.pvMax = heroi.pvMax;
      c.pv = Math.min(c.pv, heroi.pvMax);
    });
    return { novo: false };
  },

  /* Começar ou parar de manter uma magia de concentração. A ficha
     guarda QUAL magia (é do jogador); a condição "Concentrando" vai
     para o combatente dele, se estiver no combate — é ela que o Mestre
     e o sino de avisos enxergam. Só mexe no PRÓPRIO combatente. */
  concentracao: function (estado, sessao, dados) {
    if (sessao.papel !== 'jogador') return { erro: 'Só jogador.' };
    const meu = (estado.herois || []).find(function (h) { return h.dono === sessao.jogadorId; });
    if (!meu) return { erro: 'Você ainda não tem personagem nesta campanha.' };
    ((estado.combate && estado.combate.combatentes) || []).forEach(function (c) {
      if (c.heroiId !== meu.id) return;
      c.condicoes = (c.condicoes || []).filter(function (x) { return x !== 'Concentrando'; });
      if (dados.concentrando) c.condicoes.push('Concentrando');
    });
    return {};
  },

  /* Andar com o próprio token na cena em jogo. Só o token do SEU herói
     (o heroiId, que o Mestre pôs ao trazer o grupo — acoes.js), só
     dentro da cena, nunca para dentro de parede nem para cima de outro
     token. No combate, só na sua vez: fora dela, quem anda é quem está
     agindo. Quantos metros cabem no turno, o Mestre julga — o servidor
     não conta deslocamento. */
  moverMeuToken: function (estado, sessao, dados) {
    if (sessao.papel !== 'jogador') return { erro: 'Só jogador.' };
    const meu = (estado.herois || []).find(function (h) { return h.dono === sessao.jogadorId; });
    if (!meu) return { erro: 'Você ainda não tem personagem nesta campanha.' };
    const cena = cenaEmJogo(estado);
    const token = cena && (cena.tokens || []).find(function (t) { return t.heroiId === meu.id; });
    if (!token) return { erro: 'Seu personagem ainda não está no mapa. Peça ao Mestre.' };

    const combate = estado.combate;
    const lista = (combate && combate.combatentes) || [];
    if (combate && combate.ativo && lista.some(function (c) { return c.heroiId === meu.id; })) {
      const vez = lista.find(function (x) { return !x.agiu && x.pv > 0; });
      if (!vez || vez.heroiId !== meu.id) return { erro: 'No combate, você anda na sua vez.' };
    }

    const col = inteiro(dados.col, 0, cena.colunas - 1, null);
    const lin = inteiro(dados.lin, 0, cena.linhas - 1, null);
    if (col === null || lin === null) return { erro: 'Casa inválida.' };
    if (col === token.col && lin === token.lin) return {};
    /* A névoa: o jogador só anda no que a party já explorou. A recusa é
       a MESMA para qualquer célula escondida, e vem ANTES de olhar
       parede e ocupante — "Ali tem parede" ou "casa ocupada" contariam o
       que a névoa esconde. Quem leva uma figura para o escuro é o Mestre. */
    const olhar = olharDaCena(cena);
    if (olhar && !celulaLigada(olhar.explorada, col, lin)) return { erro: 'Essa área ainda não foi revelada.' };
    const parede = (cena.paredes || []).some(function (p) {
      return col >= p[0] && col < p[0] + p[2] && lin >= p[1] && lin < p[1] + p[3];
    });
    if (parede) return { erro: 'Ali tem parede.' };
    /* Ocupada por quem o jogador NÃO vê (explorada, mas fora da visão
       atual — só acontece quando a visão automática existir): a resposta
       não diz por quê. */
    const ocupante = cena.tokens.find(function (t) { return t !== token && t.col === col && t.lin === lin; });
    if (ocupante) return { erro: tokenAVista(ocupante, olhar, estado) ? 'Essa casa já está ocupada.' : 'Não dá para ir até lá.' };
    token.col = col;
    token.lin = lin;
    return {};
  },

  /* Marcar a própria área na cena em jogo — uma por pessoa; marcar de
     novo muda a sua. O que é uma área válida (centro, raio) é a regra
     do modelo.js, a mesma do Mestre. O nome na etiqueta é o do herói. */
  /* Girar a própria figura (fase 6): só a sua, e no combate só na sua
     vez — a mesma regra de andar. passo +1 (horário) ou -1. */
  virarMinhaFigura: function (estado, sessao, dados) {
    if (sessao.papel !== 'jogador') return { erro: 'Só jogador.' };
    const meu = (estado.herois || []).find(function (h) { return h.dono === sessao.jogadorId; });
    if (!meu) return { erro: 'Você ainda não tem personagem nesta campanha.' };
    const cena = cenaEmJogo(estado);
    const token = cena && (cena.tokens || []).find(function (t) { return t.heroiId === meu.id; });
    if (!token) return { erro: 'Seu personagem ainda não está no mapa. Peça ao Mestre.' };
    const combate = estado.combate;
    const lista = (combate && combate.combatentes) || [];
    if (combate && combate.ativo && lista.some(function (c) { return c.heroiId === meu.id; })) {
      const vez = lista.find(function (x) { return !x.agiu && x.pv > 0; });
      if (!vez || vez.heroiId !== meu.id) return { erro: 'No combate, você se vira na sua vez.' };
    }
    const passo = Number(dados.passo) === -1 ? -1 : 1;
    token.direcao = ((Number.isInteger(token.direcao) ? token.direcao : 0) + passo + 8) % 8;
    return {};
  },

  marcarMinhaArea: function (estado, sessao, dados) {
    if (sessao.papel !== 'jogador') return { erro: 'Só jogador.' };
    const cena = cenaEmJogo(estado);
    if (!cena) return { erro: 'O Mestre ainda não abriu nenhuma cena.' };
    const meu = (estado.herois || []).find(function (h) { return h.dono === sessao.jogadorId; });
    const id = 'a' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    return modelo.marcarAreaNaCena(cena, donoDaArea(sessao.jogadorId), meu ? meu.nome : sessao.nome, dados, id);
  },

  /* Apagar a própria área (a dos outros, só o Mestre apaga). */
  tirarMinhaArea: function (estado, sessao) {
    if (sessao.papel !== 'jogador') return { erro: 'Só jogador.' };
    const cena = cenaEmJogo(estado);
    if (!cena) return { erro: 'O Mestre ainda não abriu nenhuma cena.' };
    const dono = donoDaArea(sessao.jogadorId);
    const antes = (cena.areas || []).length;
    cena.areas = (cena.areas || []).filter(function (a) { return a.dono !== dono; });
    if (cena.areas.length === antes) return { erro: 'Você não tem área no mapa.' };
    return {};
  },

  /* Uma rolagem no registro da mesa, que todos veem. Quem ROLA é o
     servidor: o navegador só pede O QUE rolar — antes ele mandava o
     resultado pronto, e dava para "rolar" um 20 pelo console.

     O pedido (dados.rolagem):
       tipo     'teste'  d20 + bônus (perícia, atributo, ataque)
                'dado'   um dado solto (d4 a d100; o d20 com o modo)
                'dano'   quantos × faces + bônus (o dano de um ataque)
       texto    o que aparece no registro ("Ataque — Adaga")
       modo     'normal' | 'vantagem' | 'desvantagem' (só o d20)
       bonus    o que a ficha calculou — vem do jogador, mas fica
                ESCRITO na fórmula ("d20 (12) + 5"): a ficha é dele e o
                Mestre a vê; forjar um bônus fica à vista de todos
       ataque   o teste é um ataque (o crítico do dano depende dele)
       critico  o dano é de crítico: só vale se o último ataque DESTE
                jogador (sem dano depois) foi um 20 natural

     Devolve { rolagem } com os dados que caíram: a animação do
     navegador encena exatamente o que o servidor rolou. */
  rolagem: function (estado, sessao, dados) {
    if (sessao.papel !== 'jogador') return { erro: 'Só jogador.' };
    const pedido = ehObjeto(dados.rolagem) ? dados.rolagem : {};
    const tipo = pedido.tipo;
    if (tipo !== 'teste' && tipo !== 'dado' && tipo !== 'dano') return { erro: 'Rolagem desconhecida.' };
    const meu = (estado.herois || []).find(function (h) { return h.dono === sessao.jogadorId; });
    const modo = pedido.modo === 'vantagem' || pedido.modo === 'desvantagem' ? pedido.modo : 'normal';
    const comSinal = function (n) { return n < 0 ? ' − ' + Math.abs(n) : ' + ' + n; };

    let r;
    if (tipo === 'dano') {
      const faces = inteiro(pedido.faces, 2, 100, 0);
      const base = inteiro(pedido.quantos, 1, 20, 0);
      if (!faces || !base) return { erro: 'O dano precisa de dados (ex.: 1d8).' };
      const critico = pedido.critico === true;
      if (critico && !criticoPendente(estado, sessao.jogadorId)) {
        return { erro: 'O dano crítico só vale logo depois de um 20 natural no ataque.' };
      }
      const quantos = base * (critico ? 2 : 1);
      const extra = inteiro(pedido.bonus, -10, 30, 0);
      const valores = [];
      for (let i = 0; i < quantos; i++) valores.push(Sorte.face(faces));
      const soma = valores.reduce(function (a, b) { return a + b; }, 0);
      r = {
        tipo: 'dano', faces: faces, valores: valores, bonus: extra,
        total: Math.max(0, soma + extra),
        formula: quantos + 'd' + faces + ' (' + valores.join(', ') + ')' + (extra ? comSinal(extra) : '') + (critico ? ' — crítico' : ''),
        marca: critico ? 'critico' : null
      };
    } else {
      /* O d% e os dados soltos: um dado, sem bônus. O d20 (teste ou
         solto) leva o modo: dois dados, fica o maior (ou o menor). */
      const faces = tipo === 'teste' ? 20 : [4, 6, 8, 10, 12, 20, 100].indexOf(Number(pedido.faces)) !== -1 ? Number(pedido.faces) : 0;
      if (!faces) return { erro: 'Esse dado não existe.' };
      const rotulo = faces === 100 ? 'd%' : 'd' + faces;
      if (faces !== 20) {
        const valor = Sorte.face(faces);
        r = { tipo: 'dado', faces: faces, valores: [valor], escolhido: 0, natural: valor, bonus: 0, total: valor, formula: rotulo, marca: null };
      } else {
        const valores = modo === 'normal' ? [Sorte.face(20)] : [Sorte.face(20), Sorte.face(20)];
        const natural = modo === 'vantagem' ? Math.max.apply(null, valores) : Math.min.apply(null, valores);
        const bonus = tipo === 'teste' ? inteiro(pedido.bonus, -20, 30, 0) : 0;
        r = {
          tipo: tipo, faces: 20, valores: valores, escolhido: valores.indexOf(natural), natural: natural, bonus: bonus,
          total: natural + bonus,
          formula: 'd20 (' + valores.join(', ') + ')' + (modo === 'normal' ? '' : ' ' + modo) + (tipo === 'teste' ? comSinal(bonus) : ''),
          marca: natural === 20 ? 'critico' : (natural === 1 ? 'falha' : null)
        };
      }
    }

    const registro = {
      id: 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36),
      autor: String(sessao.nome || 'Jogador').slice(0, 30),
      personagem: meu ? meu.nome : '',
      texto: String(pedido.texto || '').slice(0, 60) || (r.faces === 100 ? 'd%' : 'd' + r.faces),
      formula: r.formula.slice(0, 120),
      total: r.total,
      marca: r.marca,
      quando: Date.now(),
      /* Só para o servidor (a visão do jogador não copia): de quem é, e
         se foi ataque ou dano — o crítico do dano confere por eles. */
      dono: sessao.jogadorId,
      tipo: r.tipo,
      ataque: tipo === 'teste' && pedido.ataque === true
    };
    estado.rolagensMesa = [registro].concat(estado.rolagensMesa || []).slice(0, 30);
    return { rolagem: Object.assign({ texto: registro.texto }, r) };
  },

  /* Mandar uma mensagem. Serve aos dois papéis, com regras diferentes:
       jogador   na mesa, na equipe, ou na conversa DELE com o Mestre
       mestre    na mesa ou na conversa com qualquer jogador que tenha
                 personagem nesta campanha — na equipe, não
     O autor sai da SESSÃO, nunca do que veio na mensagem. */
  mensagem: function (estado, sessao, dados) {
    const limpo = String(dados.texto || '').trim();
    const canal = String(dados.canal || '');
    if (!limpo) return { erro: 'Escreva alguma coisa.' };
    if (limpo.length > LIMITE_TEXTO_MENSAGEM) return { erro: 'A mensagem pode ter até ' + LIMITE_TEXTO_MENSAGEM + ' caracteres.' };

    const herois = estado.herois || [];
    let autor;
    if (sessao.papel === 'mestre') {
      const donos = herois.filter(function (h) { return h.dono; }).map(function (h) { return canalPrivado(h.dono); });
      if (canal === 'equipe') return { erro: 'A conversa da equipe é só dos jogadores.' };
      if (canal !== 'mesa' && donos.indexOf(canal) === -1) return { erro: 'Essa conversa não existe.' };
      autor = { papel: 'mestre', nome: (estado.mestre && estado.mestre.nome) || 'Mestre' };
    } else if (sessao.papel === 'jogador') {
      if (canal !== 'mesa' && canal !== 'equipe' && canal !== canalPrivado(sessao.jogadorId)) return { erro: 'Você não participa dessa conversa.' };
      const meu = herois.find(function (h) { return h.dono === sessao.jogadorId; });
      autor = {
        papel: 'jogador', jogadorId: sessao.jogadorId,
        nome: String(sessao.nome || 'Jogador').slice(0, 30), personagem: meu ? meu.nome : ''
      };
    } else {
      return { erro: 'Sessão inválida.' };
    }

    estado.mensagens = (estado.mensagens || []).concat([{
      id: 'msg' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36),
      canal: canal, autor: autor, texto: limpo, quando: Date.now()
    }]).slice(-LIMITE_MENSAGENS);
    return {};
  }
};

/* OS DADOS DO SERVIDOR
   crypto.getRandomValues (no Node e no navegador): um sorteio que não
   se adivinha. O "% faces" sozinho puxaria um pouco para os números
   baixos; jogar fora o resto da divisão deixa cada face com a mesma
   chance. viciado: só os testes (testes/rotas-de-teste.cjs) mexem —
   'maximo' faz todo dado cair na face mais alta. */
const Sorte = {
  viciado: null,
  face: function (faces) {
    if (this.viciado === 'maximo') return faces;
    const limite = Math.floor(0x100000000 / faces) * faces;
    const caixa = new Uint32Array(1);
    do { globalThis.crypto.getRandomValues(caixa); } while (caixa[0] >= limite);
    return (caixa[0] % faces) + 1;
  }
};

/* O jogador tem um crítico para o dano? O último ataque DELE foi um 20
   natural, e ainda não houve dano depois. Outra rolagem no meio (uma
   perícia) não apaga — o crítico é daquele ataque. */
function criticoPendente(estado, jogadorId) {
  const minhas = (estado.rolagensMesa || []).filter(function (r) { return r && r.dono === jogadorId; });
  for (let i = 0; i < minhas.length; i++) {
    if (minhas[i].tipo === 'dano') return false;
    if (minhas[i].ataque) return minhas[i].marca === 'critico';
  }
  return false;
}

/* Roda uma ação de jogador (ou a mensagem do Mestre). É o que o
   servidor chama, com a sessão que ELE conferiu. */
function aplicarAcaoJogador(nome, estado, sessao, dados) {
  if (!Object.prototype.hasOwnProperty.call(ACOES_JOGADOR, nome)) return { erro: 'Ação desconhecida.' };
  if (!sessao || (sessao.papel !== 'jogador' && sessao.papel !== 'mestre')) return { erro: 'Sessão inválida.' };
  return ACOES_JOGADOR[nome](estado, sessao, dados || {}) || {};
}

return { visaoDoJogador: visaoDoJogador, canalPrivado: canalPrivado, mensagensDoJogador: mensagensDoJogador,
  LIMITE_TEXTO_MENSAGEM: LIMITE_TEXTO_MENSAGEM, ACOES_JOGADOR: ACOES_JOGADOR, aplicarAcaoJogador: aplicarAcaoJogador, Sorte: Sorte,
  /* As mesmas regras para o pedido dos ladrilhos (servidor/mesa.js): a
     cena em jogo e o que a party explorou nela. */
  cenaEmJogo: cenaEmJogo, olharDaCena: olharDaCena };
})();


/* ===================================================================
   NO NAVEGADOR: AS AÇÕES VÃO PARA O SERVIDOR

   As telas chamam estas quatro. Cada uma manda o pedido pela conexão
   (conexao.js); o servidor roda a ação acima com a sessão que a CHAVE
   provou, grava e manda a visão nova — e a tela se redesenha quando ela
   chega. Por isso devolvem null na hora (o pedido foi): se o servidor
   recusar, o motivo aparece como aviso.

   A ficha é a exceção que vale o cuidado: ela é atualizada na tela já
   (Conexao.visao.meuHeroi), para a pessoa ver o que salvou sem esperar
   a volta — e a visão que chega do servidor confirma (ou desfaz).
   =================================================================== */

function enviarMeuHeroi(sessao, heroi) {
  if (heroi && heroi.ficha && heroi.ficha.foto && !retratoSeguro(heroi.ficha.foto)) return 'Essa foto não é válida. Escolha outra imagem.';
  if (Conexao.visao) {
    const antigo = Conexao.visao.meuHeroi;
    Conexao.visao.meuHeroi = Object.assign({}, antigo || {}, JSON.parse(JSON.stringify(heroi)), {
      pv: antigo ? Math.min(antigo.pv >= antigo.pvMax ? heroi.pvMax : antigo.pv, heroi.pvMax) : heroi.pvMax
    });
  }
  Conexao.acaoJogador('salvarHeroi', { heroi: heroi });
  return null;
}
function enviarConcentracao(sessao, concentrando) { Conexao.acaoJogador('concentracao', { concentrando: !!concentrando }); return null; }
/* A rolagem é a exceção ao "devolve null": ela ESPERA o servidor, que é
   quem rola. Devolve uma Promise com o que ele rolou, ou null se recusou
   (o motivo já virou aviso na tela). */
function enviarRolagem(sessao, pedido) {
  return Conexao.acaoJogador('rolagem', { rolagem: pedido }).then(function (resposta) {
    return resposta && resposta.resultado && resposta.resultado.rolagem ? resposta.resultado.rolagem : null;
  });
}
/* O token anda na tela já (como a ficha): a visão que volta do servidor
   confirma — ou, se ele recusou, devolve o token para onde estava. */
function enviarMeuToken(col, lin) {
  const cena = Conexao.visao && Conexao.visao.cena;
  const token = cena && cena.tokens.find(function (t) { return t.meu; });
  if (token) { token.col = col; token.lin = lin; }
  Conexao.acaoJogador('moverMeuToken', { col: col, lin: lin });
  return null;
}
/* A área também aparece na hora; a visão do servidor confirma. */
function enviarMinhaArea(x, y, raio) {
  const cena = Conexao.visao && Conexao.visao.cena;
  if (cena) {
    const minha = { id: 'aqui', x: x, y: y, raio: raio, nome: Conexao.visao.meuHeroi ? Conexao.visao.meuHeroi.nome : '', minha: true };
    cena.areas = (cena.areas || []).filter(function (a) { return !a.minha; }).concat([minha]);
  }
  Conexao.acaoJogador('marcarMinhaArea', { x: x, y: y, raio: raio });
  return null;
}
function enviarTirarMinhaArea() {
  const cena = Conexao.visao && Conexao.visao.cena;
  if (cena) cena.areas = (cena.areas || []).filter(function (a) { return !a.minha; });
  Conexao.acaoJogador('tirarMinhaArea', {});
  return null;
}
function enviarMensagem(sessao, canal, texto) {
  const limpo = String(texto || '').trim();
  if (!limpo) return 'Escreva alguma coisa.';
  if (limpo.length > LIMITE_TEXTO_MENSAGEM) return 'A mensagem pode ter até ' + LIMITE_TEXTO_MENSAGEM + ' caracteres.';
  Conexao.acaoJogador('mensagem', { canal: canal, texto: limpo });
  return null;
}


if (typeof module !== 'undefined' && module.exports) {
  module.exports = { visaoDoJogador: visaoDoJogador, canalPrivado: canalPrivado, mensagensDoJogador: mensagensDoJogador, ACOES_JOGADOR: ACOES_JOGADOR, aplicarAcaoJogador: aplicarAcaoJogador, Sorte: Sorte, cenaEmJogo: cenaEmJogo, olharDaCena: olharDaCena };
}
