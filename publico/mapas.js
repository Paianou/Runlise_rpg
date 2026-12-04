/* ===================================================================
   mapas.js — a planta da cena, com tokens arrastáveis

   O QUE É NOVO AQUI EM RELAÇÃO ÀS OUTRAS TELAS

   1. Desenho em SVG a partir da grade. Cada célula tem CELULA
      unidades de lado no SVG; as posições no Estado são em células
      (col, lin), nunca em pixels. O SVG se estica com a tela e as
      posições continuam valendo.

   2. Arrastar. Três eventos: pointerdown (pega), pointermove (move),
      pointerup (solta). Usa Pointer Events, e não mouse+touch
      separados, porque um conjunto só já cobre mouse, dedo e caneta.

   3. Conversão de coordenadas. A posição do ponteiro vem em pixels da
      TELA; o SVG tem o sistema dele, possivelmente escalado. Converter
      não é subtrair a posição da borda: é aplicar a matriz de
      transformação que o próprio navegador calcula. Ver pontoNoMapa().

   4. setPointerCapture. Sem isso, mover o mouse rápido demais faz o
      ponteiro "escapar" do token e o arrasto morre no meio. Com a
      captura, os eventos continuam chegando ao token até soltar.

   SOBRE A DISTÂNCIA
   A régua usa a regra padrão do PHB: cada célula é 1,5 m, e a
   diagonal conta como uma célula (não como 1,41). Por isso a conta é
   o MAIOR entre os deslocamentos, e não a hipotenusa.

   CRIAR CENAS E DESENHAR PAREDES
   "Nova cena" abre uma janela (<dialog> no mapas.html) com nome,
   tamanho e uma imagem de fundo opcional. As paredes se desenham na
   própria planta, com a ferramenta Parede: clicar numa célula vazia
   põe parede, numa ocupada tira — e arrastar continua fazendo o mesmo
   que o primeiro clique fez. Ver "Paredes" mais abaixo para entender
   por que elas viram células enquanto se pinta.

   A IMAGEM DE FUNDO
   Vai para o servidor dentro da ação, e ele a guarda como arquivo
   (servidor/imagens.js). Por isso é recomprimida antes
   (Imagens.comprimir, no imagens.js): reduzida e salva em JPEG, fica
   em algumas centenas de KB em vez de vários MB. Se a campanha passar
   do espaço de imagens dela, o servidor recusa, a tela volta ao que
   ele tem e avisa — em vez de deixar a campanha pela metade.
   =================================================================== */

/* O limite de tamanho de uma imagem de mapa está no imagens.js
   (Imagens.PERFIS.mapa): a compressão mora lá, junto com a dos retratos. */

/* CELULA e METROS_POR_CELULA vêm do dados.js, que carrega antes desta
   tela. Ficavam declaradas aqui, mas a Visão Geral desenha a mesma
   planta: dois arquivos com o próprio 40 é um convite a divergirem. */


const Mapa = {

  svg: null,
  ferramenta: 'mover',      /* 'mover' | 'medir' | 'area' | 'marcar' | 'parede' | 'nevoa' */
  selecionado: null,        /* id do token selecionado */
  mostrarGrade: true,
  /* A mesa em 3D (mesa3d.js) ligada ou desligada — escolha de quem
     olha, guardada no navegador. Nasce desligada: o 2D é o plano B que
     sempre funciona, e é onde as ferramentas moram enquanto o 3D não
     as tem (fases 4–5 do MESA3D.md). */
  em3D: (function () { try { return localStorage.getItem('plainus:mapa-3d') === '1'; } catch (erro) { return false; } })(),

  /* Estado do arrasto em andamento. */
  arrasto: null,

  /* Pintura de paredes em andamento: { celulas, valor, ultima }. */
  pintura: null,

  /* A janela de cena: 'nova' ou 'editar', e a imagem escolhida nela
     (undefined = não mexeu; null = tirou; texto = imagem nova). */
  janela: null,
  imagemEscolhida: undefined,

  /* A área do Mestre: o raio do campo (em metros) e, enquanto se
     arrasta, a área que ainda não foi gravada {x, y, raio, dono, nome}. */
  raioArea: 6,
  areaPrevia: null,
  nomeArea: '',             /* o nome que o Mestre dá à área dele (vazio: "Mestre") */
  previa3D: null,           /* a área sendo marcada NA MESA 3D, antes de Confirmar */

  /* A ferramenta Névoa (a Névoa de Guerra, nevoa.js): revelar ou
     esconder, o pincel (lado ou diâmetro, em células) e a forma dele.
     Durante a pincelada, a máscara das células tocadas fica só nesta
     tela { modo, mascara, ultima } — ao soltar, vira UMA ação. */
  nevoaModo: 'revelar',
  nevoaPincel: 1,
  nevoaForma: 'quadrado',
  pinturaNevoa: null,

  /* Estado da régua: {de:{col,lin}, para:{col,lin}} */
  regua: null,


  iniciar: function () {
    this.render();
  },


  /* ---------- Acesso aos dados ---------- */

  cena: function () {
    const self = this;
    return Estado.cenas.find(function (c) { return c.id === Estado.cenaAtual; })
      || Estado.cenas[0];
  },

  token: function (id) {
    return this.cena().tokens.find(function (t) { return t.id === id; });
  },


  /* ---------- Desenho ---------- */

  render: function () {
    /* Campanha nova não tem cena nenhuma, e todo o resto deste arquivo
       parte do princípio de que cena() devolve uma. Melhor parar aqui
       com um aviso do que deixar cada função quebrar do seu jeito. */
    const semCena = !this.cena();

    /* Sem cena, o quadro do mapa, as ferramentas, o painel do token e
       os marcadores não têm o que mostrar — some tudo, em vez de
       sobrar caixa vazia. Fica só a lista de cenas, com o aviso. */
    ['quadro', 'ferramentas', 'blocoToken', 'seloVisibilidade'].forEach(function (id) {
      document.getElementById(id).hidden = semCena;
    });
    document.getElementById('listaMarcadores').closest('.bloco-lateral').hidden = semCena;

    if (semCena) {
      this.renderSemCena();
      return;
    }

    this.renderCabecalho();
    this.renderFerramentas();
    this.renderMapa();
    this.renderCenas();
    this.renderToken();
    this.renderMarcadores();
  },


  /* Não há o que mover, medir ou marcar (render() já escondeu essas
     partes). Sobra a lista de cenas — vazia, com o botão de criar. */
  renderSemCena: function () {
    document.getElementById('nomeCena').textContent = 'Nenhuma cena';
    document.getElementById('resumoCena').textContent = 'Esta campanha ainda não tem mapas. Crie a primeira em "Nova cena".';
    this.renderCenas();
  },


  renderCabecalho: function () {
    const cena = this.cena();

    document.getElementById('nomeCena').textContent = cena.nome;

    /* Visibilidade é opcional na janela de cena: sem ela, o selo some
       em vez de virar uma pílula vazia. */
    const selo = document.getElementById('seloVisibilidade');
    selo.textContent = cena.visibilidade || '';
    selo.hidden = !cena.visibilidade;

    const herois = cena.tokens.filter(function (t) { return t.tipo === 'heroi'; }).length;
    const inimigos = cena.tokens.filter(function (t) { return t.tipo === 'inimigo'; }).length;

    document.getElementById('resumoCena').textContent =
      cena.colunas + ' × ' + cena.linhas + ' células · '
      + Math.round(cena.colunas * METROS_POR_CELULA) + ' × ' + Math.round(cena.linhas * METROS_POR_CELULA) + ' m · '
      + herois + ' heróis · ' + inimigos + ' inimigos';
    this.mostrarAvisoDoMapa(cena);
  },


  /* O mapa desta cena dá para os jogadores verem? (MESA3D.md, etapa F)
     Os jogadores recebem o mapa em ladrilhos, que o servidor prepara
     decodificando a imagem — e uma imagem grande demais (ou num JPEG
     que ele não consegue conferir) é recusada. O servidor responde
     pelo mapa:conferir, uma vez por imagem; recusada, o aviso fica
     embaixo do nome da cena, com o tamanho que caberia. */
  mapasConferidos: {},             /* 'img/<resumo>.jpg' → resposta (null = perguntando) */
  mostrarAvisoDoMapa: function (cena) {
    const aviso = document.getElementById('avisoMapa');
    if (!aviso) return;
    const imagem = cena ? imagemDaCena(cena) : null;
    const chave = typeof imagem === 'string' && imagem.indexOf('img/') === 0 ? imagem : null;
    const r = chave ? this.mapasConferidos[chave] : null;
    const texto = r && r.erro && r.codigo ? this.textoDoAvisoDoMapa(r) : '';
    if (aviso.textContent !== texto) aviso.textContent = texto;
    aviso.hidden = !texto;
    if (!chave || r !== undefined) return;
    if (typeof Conexao === 'undefined' || !Conexao.socket || !Conexao.socket.connected) return;
    const self = this;
    this.mapasConferidos[chave] = null;
    Conexao.socket.timeout(10000).emit('mapa:conferir', { cenaId: cena.id }, function (erroDeTempo, resposta) {
      /* Sem resposta, ou um erro passageiro: pergunta de novo no próximo desenho. */
      if (erroDeTempo || !resposta || typeof resposta !== 'object' || (resposta.erro && !resposta.codigo)) { delete self.mapasConferidos[chave]; return; }
      self.mapasConferidos[chave] = resposta;
      const atual = self.cena();
      if (atual && imagemDaCena(atual) === chave) self.mostrarAvisoDoMapa(atual);
    });
  },

  textoDoAvisoDoMapa: function (r) {
    if (r.codigo === 'mapaIlegivel') {
      return 'Os jogadores não vão ver o mapa desta cena: o servidor não conseguiu conferir o arquivo da imagem (JPEG danificado ou num formato que ele não prepara). Troque a imagem.';
    }
    const mp = function (n) { return (n / 1e6).toFixed(1).replace('.', ','); };
    let texto = 'Os jogadores não vão ver o mapa desta cena: a imagem é grande demais para o servidor preparar com a névoa';
    if (r.largura && r.altura) texto += ' (' + r.largura + ' × ' + r.altura + ' px, ' + mp(r.largura * r.altura) + ' MP' + (r.subamostragem ? ', ' + r.subamostragem : '') + ')';
    else texto += ' (o arquivo passa do tamanho máximo)';
    texto += '. Reduza a resolução' + (r.sugestao && r.sugestao.largura ? ' para no máximo ' + r.sugestao.largura + ' × ' + r.sugestao.altura + ' px' : '') + ' ou troque a imagem.';
    return texto;
  },


  renderFerramentas: function () {
    const self = this;
    const area = document.getElementById('ferramentas');
    area.textContent = '';

    [
      { id: 'mover',  ico: 'passo',  texto: 'Mover' },
      { id: 'medir',  ico: 'regua',  texto: 'Medir' },
      { id: 'area',   ico: 'magia',  texto: 'Área' },
      { id: 'marcar', ico: 'alerta', texto: 'Marcar' },
      { id: 'parede', ico: 'parede', texto: 'Parede' },
      { id: 'nevoa',  ico: 'secreto', texto: 'Névoa' }
    ].forEach(function (ferramenta) {
      const botao = criar('button.filtro' + (self.ferramenta === ferramenta.id ? '.ativo' : ''));
      botao.type = 'button';
      botao.dataset.acao = 'ferramenta';
      botao.dataset.valor = ferramenta.id;
      botao.style.cssText = 'display:inline-flex;align-items:center;gap:7px;padding:8px 13px';
      botao.appendChild(Icone.svg(ferramenta.ico, 14));
      botao.appendChild(criar('span', ferramenta.texto));
      area.appendChild(botao);
    });

    area.appendChild(criar('div.separador-vertical'));

    /* O grupo (o mesmo ícone da aba Grupo) entra para explorar; os
       combatentes, para lutar. Os dois só põem quem ainda não está. */
    area.appendChild(criarBotao('mini-botao', 'trazer-grupo', 'npcs', 'Trazer o grupo'));
    area.appendChild(criarBotao('mini-botao', 'trazer', 'combate', 'Trazer combatentes'));
    area.appendChild(criarBotao('mini-botao', 'grade', 'tabelas', this.mostrarGrade ? 'Ocultar grade' : 'Mostrar grade'));

    /* O botão só existe quando o mesa3d.js já chegou (é um módulo, que
       roda depois da página) e o navegador tem WebGL. */
    if (window.Mesa3D && Mesa3D.disponivel()) {
      area.appendChild(criarBotao('mini-botao', 'ver-3d', 'olho', this.em3D ? 'Ver em 2D' : 'Ver em 3D'));
    }

    if (this.regua) {
      area.appendChild(criarBotao('mini-botao', 'limpar-regua', 'remover', 'Limpar medição'));
    }
  },


  renderMapa: function () {
    const cena = this.cena();
    const quadro = document.getElementById('quadro');

    /* Tira o SVG antigo, mas preserva a legenda (que é HTML).
       ":scope > svg", e não "svg": os botões do 3D (dentro do quadro)
       têm ícones SVG, e "svg" pegaria o primeiro deles em vez da planta. */
    const antigo = quadro.querySelector(':scope > svg');
    if (antigo) antigo.remove();

    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    const largura = cena.colunas * CELULA;
    const altura = cena.linhas * CELULA;

    svg.setAttribute('viewBox', '0 0 ' + largura + ' ' + altura);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Planta da cena: ' + cena.nome);

    function no(tag, atributos) {
      const elemento = document.createElementNS(NS, tag);
      Object.keys(atributos).forEach(function (chave) {
        elemento.setAttribute(chave, atributos[chave]);
      });
      return elemento;
    }
    this.no = no;

    /* chão */
    svg.appendChild(no('rect', { x: 0, y: 0, width: largura, height: altura, fill: '#0a0c10' }));

    /* imagem de fundo, esticada para cobrir a grade inteira. Por isso
       a janela de cena ajusta as linhas à proporção da imagem: com a
       proporção certa, esticar não deforma nada. */
    const imagem = imagemDaCena(cena);
    if (imagem) {
      /* Com a grade calibrada (modelo.js, quadroDaImagem) a imagem é
         maior que a grade e começa antes dela; o viewBox corta a margem. */
      const q = quadroDaImagem(cena);
      svg.appendChild(no('image', {
        href: imagem, x: q.x * CELULA, y: q.y * CELULA, width: q.largura * CELULA, height: q.altura * CELULA, preserveAspectRatio: 'none'
      }));
    }

    /* grade — mais visível sobre imagem, onde a de .05 sumiria */
    if (this.mostrarGrade) {
      const grade = no('g', {});
      const traco = imagem ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.05)';
      for (let c = 1; c < cena.colunas; c++) {
        grade.appendChild(no('line', {
          x1: c * CELULA, y1: 0, x2: c * CELULA, y2: altura,
          stroke: traco, 'stroke-width': 1
        }));
      }
      for (let l = 1; l < cena.linhas; l++) {
        grade.appendChild(no('line', {
          x1: 0, y1: l * CELULA, x2: largura, y2: l * CELULA,
          stroke: traco, 'stroke-width': 1
        }));
      }
      svg.appendChild(grade);
    }

    /* A Névoa de Guerra, na visão do Mestre: TRANSLÚCIDA (ele vê o mapa
       inteiro e sabe o que os jogadores não veem). Por baixo de paredes,
       marcadores, áreas e tokens, e sem pegar clique: arrastar, medir e
       marcar continuam iguais com a névoa ligada. */
    const nevoa = this.camadaDeNevoa();
    if (nevoa) svg.appendChild(nevoa);

    /* paredes */
    cena.paredes.forEach(function (p) {
      svg.appendChild(no('rect', {
        x: p[0] * CELULA, y: p[1] * CELULA,
        width: p[2] * CELULA, height: p[3] * CELULA,
        fill: '#1b1f27', stroke: 'rgba(255,255,255,.09)', 'stroke-width': 1, rx: 3
      }));
    });

    /* marcadores */
    cena.marcadores.forEach(function (marcador) {
      const x = marcador.col * CELULA + CELULA / 2;
      const y = marcador.lin * CELULA + CELULA / 2;
      const perigo = marcador.tipo === 'perigo';

      const grupo = no('g', {});
      grupo.appendChild(no('path', {
        d: 'M' + x + ' ' + (y - 13) + 'L' + (x + 13) + ' ' + y + 'L' + x + ' ' + (y + 13) + 'L' + (x - 13) + ' ' + y + 'Z',
        fill: perigo ? 'rgba(194,65,63,.25)' : 'rgba(77,141,255,.18)',
        stroke: perigo ? '#c2413f' : '#4d8dff',
        'stroke-width': 1.5
      }));

      const letra = no('text', {
        x: x, y: y + 4, 'text-anchor': 'middle',
        fill: perigo ? '#e0827d' : '#a9c4ff',
        'font-size': 13, 'font-family': 'Inter, sans-serif', 'font-weight': 'bold'
      });
      letra.textContent = perigo ? '!' : 'i';
      grupo.appendChild(letra);

      svg.appendChild(grupo);
    });

    /* áreas — por baixo dos tokens, com o desenho do planta.js (o mesmo
       que o jogador vê). Enquanto o Mestre arrasta, a dele aparece na
       prévia, no lugar da gravada. */
    svg.appendChild(this.camadaDeAreas());

    /* tokens */
    const self = this;
    cena.tokens.forEach(function (token) {
      svg.appendChild(self.desenharToken(token));
    });

    /* régua */
    if (this.regua) svg.appendChild(this.desenharRegua());

    quadro.appendChild(svg);
    this.svg = svg;

    /* Com o 3D ligado, o SVG continua existindo (as ferramentas, o
       arrasto e os cliques moram nele) — só não aparece. O <canvas> do
       mesa3d.js fica no lugar. Se o navegador derrubar o 3D, volta ao 2D. */
    if (this.em3D && window.Mesa3D && Mesa3D.disponivel()) {
      /* setAttribute, e não svg.hidden: um elemento SVG não tem a
         propriedade "hidden" (só os de HTML têm) — svg.hidden = true
         criaria um campo solto e o SVG continuaria na tela. O atributo
         vale, porque o [hidden] do style.css o esconde. */
      svg.setAttribute('hidden', '');
      this.mostrarMesa3D(quadro, cena);
    } else if (window.Mesa3D) {
      Mesa3D.esconder();
    }

    quadro.classList.toggle('medindo', this.ferramenta === 'medir' || this.ferramenta === 'area');
    quadro.classList.toggle('marcando', this.ferramenta === 'marcar');
    quadro.classList.toggle('pintando', this.ferramenta === 'parede' || this.ferramenta === 'nevoa');

    this.ligarMapa();
    this.renderLegenda();
  },


  /* A mesa 3D do Mestre. Separada do renderMapa para a PRÉVIA da área
     (etapa C) se redesenhar a cada movimento do mouse sem refazer o SVG
     inteiro: só a camada das áreas muda (mesa3d.js, montarAreas). */
  mostrarMesa3D: function (quadro, cena) {
    const marcandoArea = this.ferramenta === 'area';
    Mesa3D.mostrar(quadro, cena, {
      grade: this.mostrarGrade,
      /* As áreas, como o 2D do Mestre (camadaDeAreas): a "minha" é a do
         Mestre; a prévia (se houver) toma o lugar dela. O dono em si não
         vai para o desenho. */
      areas: this.areasDoDesenho3D(cena),
      figuras: this.figurasDaCena(cena),
      podeMover: true,
      selecionada: this.selecionado,
      aoSelecionar: function (id) { Mapa.selecionado = id; Mapa.render(); },
      aoMover: function (id, col, lin) {
        Acoes.executar('moverToken', { cenaId: cena.id, id: id, col: col, lin: lin });
        Mapa.selecionado = id;
        Mapa.render();
      },
      aoGirar: function (id, passo) {
        Acoes.executar('virarFigura', { cenaId: cena.id, id: id, passo: passo });
        Mapa.render();
      },
      aoPerder: function () { Mapa.em3D = false; Mapa.previa3D = null; Mapa.render(); },
      /* Com a ferramenta Área, o botão esquerdo aponta na mesa: o
         centro (clicar numa figura vale o centro dela), e arrastar dá o
         raio. Soltar deixa a PRÉVIA; Confirmar grava (a mesma ação
         marcarArea do 2D), Cancelar ou Esc desiste. */
      apontar: marcandoArea ? this.apontarArea3D() : null
    });
  },

  areasDoDesenho3D: function (cena) {
    const previa = this.previa3D;
    const lista = (cena.areas || []).filter(function (a) { return !(previa && a.dono === 'mestre'); }).map(function (a) {
      return { id: a.id, x: a.x, y: a.y, raio: a.raio, nome: a.nome, minha: a.dono === 'mestre' };
    });
    if (previa) lista.push({ id: 'previa', x: previa.x, y: previa.y, raio: previa.raio, nome: previa.nome, minha: true });
    return lista;
  },

  /* O nome da área do Mestre, do campo (vazio: "Mestre" — a regra da
     ação marcarArea faz a mesma conta no servidor). */
  nomeDaArea: function () {
    return String(this.nomeArea || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 30) || 'Mestre';
  },

  apontarArea3D: function () {
    const self = this;
    const meia = function (v, maximo) { return Math.min(Math.max(Math.round(v * 2) / 2, 0), maximo); };
    return {
      aoComecar: function (p) {
        const cena = self.cena();
        self.raioArea = self.lerRaioArea();
        self.previa3D = { x: meia(p.x, cena.colunas), y: meia(p.z, cena.linhas), raio: self.raioArea, nome: self.nomeDaArea() };
        self.mostrarMesa3D(document.getElementById('quadro'), cena);
      },
      /* A distância do centro até o ponteiro vira o raio, de 1,5 em
         1,5 m — perto do centro (menos de uma casa), vale o raio do
         campo: foi um clique, não um arrasto. A mesma conta do 2D. */
      aoMover: function (p) {
        const previa = self.previa3D;
        if (!previa) return;
        const metros = Math.hypot(p.x - previa.x, p.z - previa.y) * METROS_POR_CELULA;
        if (metros < METROS_POR_CELULA) return;
        const raio = Math.min(RAIO_AREA[1], Math.max(RAIO_AREA[0], Math.round(metros / 1.5) * 1.5));
        if (raio === previa.raio) return;
        previa.raio = raio;
        self.raioArea = raio;
        const entrada = document.getElementById('raioArea');
        if (entrada) entrada.value = String(raio);
        self.mostrarMesa3D(document.getElementById('quadro'), self.cena());
      },
      aoSoltar: function () { self.renderToken(); }
    };
  },

  confirmarArea3D: function () {
    const previa = this.previa3D;
    if (!previa) return;
    this.previa3D = null;
    const r = Acoes.executar('marcarArea', { cenaId: this.cena().id, x: previa.x, y: previa.y, raio: previa.raio, nome: previa.nome });
    if (r.erro) Layout.recado(r.erro, true);
    else Layout.recado('Área marcada: ' + previa.nome + '.');
    this.render();
  },

  cancelarArea3D: function () {
    if (!this.previa3D) return;
    this.previa3D = null;
    if (window.Mesa3D && Mesa3D.terminarApontar) Mesa3D.terminarApontar();
    this.render();
  },

  /* Editar a área do Mestre que já está no mapa: ela vira a prévia (o
     mesmo centro, raio e nome), para mexer e Confirmar de novo. */
  editarArea3D: function () {
    const minha = (this.cena().areas || []).find(function (a) { return a.dono === 'mestre'; });
    if (!minha) return;
    this.raioArea = minha.raio;
    this.nomeArea = minha.nome === 'Mestre' ? '' : minha.nome;
    this.previa3D = { x: minha.x, y: minha.y, raio: minha.raio, nome: minha.nome };
    this.render();
  },


  desenharToken: function (token) {
    const no = this.no;
    const x = token.col * CELULA + CELULA / 2;
    const y = token.lin * CELULA + CELULA / 2;

    const cores = {
      heroi:   { fundo: 'rgba(77,141,255,.9)',  aro: '#a9c4ff' },
      inimigo: { fundo: 'rgba(194,65,63,.9)',   aro: '#e0827d' },
      npc:     { fundo: 'rgba(120,128,148,.9)', aro: '#c7cddb' }
    };
    const cor = cores[token.tipo] || cores.npc;

    const grupo = no('g', {
      class: 'token-mapa' + (this.selecionado === token.id ? ' selecionado' : ''),
      transform: 'translate(' + x + ',' + y + ')'
    });
    grupo.dataset.token = token.id;

    grupo.appendChild(no('circle', {
      class: 'aro', cx: 0, cy: 0, r: CELULA / 2 - 4,
      fill: cor.fundo, stroke: cor.aro, 'stroke-width': 1.8
    }));

    /* A silhueta entra no lugar da inicial quando a criatura tem uma.

       Só inimigo: herói e NPC são pessoas com nome, e um bonequinho
       genérico diria menos que o "K" de Kaelen. Monstro é o contrário
       — o nome muda ("Aparição Sombria Alpha"), a espécie não. */
    const desenho = token.tipo === 'inimigo' ? Bicho.para(token.nome) : null;
    const silhueta = desenho ? Bicho.noMapa(desenho, CELULA * 0.62) : null;

    if (silhueta) {
      silhueta.setAttribute('fill', '#0a0c10');
      grupo.appendChild(silhueta);
    } else {
      const letra = no('text', {
        x: 0, y: 5, 'text-anchor': 'middle',
        fill: '#0a0c10', 'font-size': 15,
        'font-family': 'Marcellus, serif', 'font-weight': 'bold'
      });
      letra.textContent = token.inicial;
      grupo.appendChild(letra);
    }

    const nome = no('text', {
      x: 0, y: CELULA / 2 + 10, 'text-anchor': 'middle',
      fill: 'rgba(230,232,240,.8)', 'font-size': 9, 'font-family': 'Inter, sans-serif'
    });
    /* Só o primeiro nome, senão os rótulos se atropelam. */
    nome.textContent = token.nome.split(' ')[0];
    grupo.appendChild(nome);

    return grupo;
  },


  desenharRegua: function () {
    const no = this.no;
    const r = this.regua;

    const x1 = r.de.col * CELULA + CELULA / 2;
    const y1 = r.de.lin * CELULA + CELULA / 2;
    const x2 = r.para.col * CELULA + CELULA / 2;
    const y2 = r.para.lin * CELULA + CELULA / 2;

    const grupo = no('g', { 'pointer-events': 'none' });

    grupo.appendChild(no('line', {
      x1: x1, y1: y1, x2: x2, y2: y2,
      stroke: '#4d8dff', 'stroke-width': 2.5, 'stroke-dasharray': '7 5'
    }));
    grupo.appendChild(no('circle', { cx: x1, cy: y1, r: 5, fill: '#4d8dff' }));
    grupo.appendChild(no('circle', { cx: x2, cy: y2, r: 5, fill: '#4d8dff' }));

    /* A etiqueta com a distância, no meio da linha. */
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const texto = this.distancia() + ' m';

    grupo.appendChild(no('rect', {
      x: mx - 26, y: my - 13, width: 52, height: 24, rx: 12,
      fill: 'rgba(8,9,11,.9)', stroke: 'rgba(77,141,255,.5)', 'stroke-width': 1
    }));

    const etiqueta = no('text', {
      x: mx, y: my + 4, 'text-anchor': 'middle',
      fill: '#a9c4ff', 'font-size': 12, 'font-family': 'Marcellus, serif'
    });
    etiqueta.textContent = texto;
    grupo.appendChild(etiqueta);

    return grupo;
  },


  /* Regra do PHB: a diagonal custa uma célula, igual à reta. Por isso
     a distância é o MAIOR dos dois deslocamentos, não a hipotenusa. */
  distancia: function () {
    if (!this.regua) return 0;

    const dx = Math.abs(this.regua.para.col - this.regua.de.col);
    const dy = Math.abs(this.regua.para.lin - this.regua.de.lin);

    return (Math.max(dx, dy) * METROS_POR_CELULA).toFixed(1).replace('.', ',');
  },


  /* As figuras da cena, resolvidas para o 3D: o modelo e o tamanho
     (CATALOGO_FIGURAS.daMesa — o do token, o da ficha ou do bestiário,
     ou o sugerido: a MESMA decisão que o servidor manda aos jogadores),
     o arquivo, a escala e as células. O mesa3d.js não conhece o Estado:
     recebe isto pronto. */
  figurasDaCena: function (cena) {
    const self = this;
    return cena.tokens.map(function (t) {
      const decidida = CATALOGO_FIGURAS.daMesa(Estado, t);
      const figura = CATALOGO_FIGURAS.porId(decidida.modelo) || CATALOGO_FIGURAS.porId('guerreiro');
      const tamanho = decidida.tamanho;
      return {
        id: t.id, nome: t.nome, tipo: t.tipo, col: t.col, lin: t.lin,
        modelo: figura.id, arquivo: figura.arquivo,
        escala: CATALOGO_FIGURAS.escala(figura.id, tamanho),
        celulas: CATALOGO_FIGURAS.tamanhos[tamanho].celulas,
        direcao: t.direcao || 0,
        selecionada: t.id === self.selecionado
      };
    });
  },

  renderLegenda: function () {
    const cena = this.cena();
    const legenda = document.getElementById('legenda');
    legenda.textContent = '';

    if (cena.visibilidade) legenda.appendChild(criar('span.mapa-selo', cena.visibilidade));
    if (this.em3D && window.Mesa3D && Mesa3D.disponivel()) {
      /* No celular não há botão direito nem roda (fase 8). */
      const toque = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      legenda.appendChild(criar('span.mapa-selo', toque
        ? 'Em 3D: arraste uma figura para movê-la; os botões "Girar" a viram. Um dedo gira a mesa, dois aproximam. Paredes e marcadores: no 2D.'
        : 'Em 3D: arraste uma figura para movê-la; botão direito nela (ou Q/E) gira. Arraste o fundo para girar a mesa, roda para aproximar. Paredes e marcadores: no 2D.'));
    }

    const inimigos = cena.tokens.filter(function (t) { return t.tipo === 'inimigo'; }).length;
    if (inimigos > 0) {
      legenda.appendChild(criar('span.mapa-selo.perigo',
        inimigos + (inimigos === 1 ? ' inimigo em campo' : ' inimigos em campo')));
    }
  },


  renderCenas: function () {
    const area = document.getElementById('listaCenas');
    const aberta = this.cena();
    area.textContent = '';

    if (!Estado.cenas.length) {
      const vazio = criar('div.vazio', 'Nenhuma cena ainda.');
      vazio.style.padding = '14px';
      area.appendChild(vazio);
    }

    Estado.cenas.forEach(function (cena) {
      const botao = criar('button.item-cena' + (aberta && cena.id === aberta.id ? '.ativa' : ''));
      botao.type = 'button';
      botao.dataset.acao = 'cena';
      botao.dataset.id = cena.id;

      botao.appendChild(Icone.svg(imagemDaCena(cena) ? 'imagem' : 'mapa', 15));
      botao.appendChild(criar('span', cena.nome));
      botao.appendChild(criar('span.contagem', cena.tokens.length + ' tokens'));

      area.appendChild(botao);
    });

    /* Criar vale sempre; editar e apagar valem para a cena aberta. */
    const botoes = [criarBotao('mini-botao', 'nova-cena', 'mais', 'Nova cena')];
    if (aberta) {
      botoes.push(criarBotao('mini-botao', 'editar-cena', 'editar', 'Editar'));
      botoes.push(criarBotao('mini-botao.perigo-leve', 'apagar-cena', 'remover', 'Apagar'));
    }
    area.appendChild(criar('div.linha-botoes.botoes-cena', botoes));
  },


  renderToken: function () {
    if (this.ferramenta === 'area') { this.renderPainelArea(); return; }
    if (this.ferramenta === 'nevoa') { this.renderPainelNevoa(); return; }
    const bloco = document.getElementById('blocoToken');
    bloco.textContent = '';

    const token = this.selecionado ? this.token(this.selecionado) : null;

    if (!token) {
      bloco.appendChild(criarComIcone('h2', 'npcs', 'Token', 16));
      const vazio = criar('div.vazio', 'Clique num token para ver e mover.');
      vazio.style.border = '0';
      vazio.style.padding = '10px 0 0';
      bloco.appendChild(vazio);
      return;
    }

    bloco.appendChild(criarComIcone('h2', 'npcs', 'Token', 16));

    const ficha = criar('div.ficha-token', [
      criar('div.nome', token.nome),
      criar('div.posicao', 'Coluna ' + (token.col + 1) + ', linha ' + (token.lin + 1))
    ]);

    /* Se este token é alguém do combate, mostra a vida — o dado mora
       lá, e aqui a gente só reflete. */
    const combatente = Estado.combate.combatentes.find(function (c) {
      return c.nome === token.nome;
    });

    if (combatente) {
      const proporcao = combatente.pv / combatente.pvMax;
      const faixa = proporcao > .6 ? '' : (proporcao > .3 ? '.media' : '.baixa');

      ficha.appendChild(criar('div.linha-vida', [
        criar('span', 'Pontos de vida'),
        criar('span.numeros', combatente.pv + ' / ' + combatente.pvMax)
      ]));

      const preenchimento = criar('div.preenchimento' + faixa);
      preenchimento.style.width = Math.max(0, proporcao * 100) + '%';
      ficha.appendChild(criar('div.barra', preenchimento));
    }

    bloco.appendChild(ficha);

    /* A figura (fases 5 e 7): qual miniatura, o tamanho, e para onde
       olha. A primeira opção é "a de fora": a que a ficha do herói ou o
       bestiário decidem (sem escolha do token). As outras prendem ESTE
       token numa figura. <select> com os ids do catálogo; o servidor
       confere o id. */
    const semEscolha = CATALOGO_FIGURAS.daMesa(Estado, Object.assign({}, token, { modelo: undefined, tamanho: undefined }));
    const origem = token.tipo === 'heroi' ? 'Da ficha' : 'Do bestiário';
    const campoFigura = criar('div.campo-form');
    const rotuloFigura = criar('label', 'Figura');
    rotuloFigura.htmlFor = 'figuraDoToken';
    const seletorFigura = document.createElement('select');
    seletorFigura.id = 'figuraDoToken';
    seletorFigura.dataset.campo = 'figura';
    [['', origem + ': ' + CATALOGO_FIGURAS.porId(semEscolha.modelo).nome]].concat(CATALOGO_FIGURAS.figuras.map(function (f) { return [f.id, f.nome]; })).forEach(function (par) {
      const opcao = document.createElement('option');
      opcao.value = par[0];
      opcao.textContent = par[1];
      opcao.selected = (CATALOGO_FIGURAS.idValido(token.modelo) ? token.modelo : '') === par[0];
      seletorFigura.appendChild(opcao);
    });
    campoFigura.appendChild(rotuloFigura);
    campoFigura.appendChild(seletorFigura);
    bloco.appendChild(campoFigura);

    const campoTamanho = criar('div.campo-form');
    const rotuloTamanho = criar('label', 'Tamanho');
    rotuloTamanho.htmlFor = 'tamanhoDoToken';
    const seletorTamanho = document.createElement('select');
    seletorTamanho.id = 'tamanhoDoToken';
    seletorTamanho.dataset.campo = 'tamanho';
    /* Os seis tamanhos do SRD 5.1 ("Size Categories"). */
    const nomesTamanho = { miudo: 'Miúdo', pequeno: 'Pequeno', medio: 'Médio', grande: 'Grande (2 × 2)', enorme: 'Enorme (3 × 3)', imenso: 'Imenso (4 × 4)' };
    [['', origem + ': ' + nomesTamanho[semEscolha.tamanho]]].concat(Object.keys(nomesTamanho).map(function (k) { return [k, nomesTamanho[k]]; })).forEach(function (par) {
      const opcao = document.createElement('option');
      opcao.value = par[0];
      opcao.textContent = par[1];
      opcao.selected = (token.tamanho || '') === par[0];
      seletorTamanho.appendChild(opcao);
    });
    campoTamanho.appendChild(rotuloTamanho);
    campoTamanho.appendChild(seletorTamanho);
    bloco.appendChild(campoTamanho);

    bloco.appendChild(criar('div.linha-botoes', [
      criarBotao('mini-botao', 'girar-esquerda', 'recarregar', 'Girar à esquerda'),
      criarBotao('mini-botao', 'girar-direita', 'recarregar', 'Girar à direita')
    ]));

    bloco.appendChild(criar('div.linha-botoes', [
      criarBotao('mini-botao', 'centro', 'mapa', 'Ao centro'),
      criarBotao('mini-botao', 'tirar-token', 'remover', 'Tirar do mapa')
    ]));
  },


  renderMarcadores: function () {
    const cena = this.cena();
    const area = document.getElementById('listaMarcadores');
    area.textContent = '';

    if (cena.marcadores.length === 0) {
      const vazio = criar('div.vazio', 'Nenhum marcador. Use a ferramenta Marcar e clique no mapa.');
      vazio.style.border = '0';
      vazio.style.padding = '0';
      area.appendChild(vazio);
      return;
    }

    cena.marcadores.forEach(function (marcador) {
      const item = criar('div.item-marcador' + (marcador.tipo === 'perigo' ? '.perigo' : ''));
      item.appendChild(Icone.svg(marcador.tipo === 'perigo' ? 'alerta' : 'diario', 14));

      /* O texto é editável no lugar — sem abrir formulário para uma
         linha só. O 'change' salva quando o campo perde o foco. */
      const entrada = document.createElement('input');
      entrada.type = 'text';
      entrada.className = 'texto';
      entrada.value = marcador.texto;
      entrada.dataset.marcador = marcador.id;
      /* Sem rótulo à vista (o ícone ao lado diz o tipo): o nome vem do
         aria-label, como nos campos de PV e CA do Combate. */
      entrada.setAttribute('aria-label', marcador.tipo === 'perigo' ? 'Texto do marcador de perigo' : 'Texto do marcador');
      item.appendChild(entrada);

      const tirar = criar('button.tirar', '×');
      tirar.type = 'button';
      tirar.dataset.acao = 'tirar-marcador';
      tirar.dataset.id = marcador.id;
      tirar.setAttribute('aria-label', 'Remover marcador');
      item.appendChild(tirar);

      area.appendChild(item);
    });
  },


  /* ---------- Coordenadas ----------
     Converte a posição do ponteiro (pixels da tela) para o sistema de
     coordenadas de dentro do SVG.

     Não dá para simplesmente subtrair a posição da borda: o SVG pode
     estar escalado (ele é responsivo). getScreenCTM() devolve a matriz
     que o navegador usou para desenhar; invertê-la desfaz a conta. */

  pontoNoMapa: function (evento) {
    const ponto = this.svg.createSVGPoint();
    ponto.x = evento.clientX;
    ponto.y = evento.clientY;

    const matriz = this.svg.getScreenCTM();
    if (!matriz) return { x: 0, y: 0 };

    return ponto.matrixTransform(matriz.inverse());
  },


  /* Do ponto no SVG para a célula da grade, já presa às bordas. */
  celulaDoPonto: function (ponto) {
    const cena = this.cena();
    return {
      col: Math.max(0, Math.min(cena.colunas - 1, Math.floor(ponto.x / CELULA))),
      lin: Math.max(0, Math.min(cena.linhas - 1, Math.floor(ponto.y / CELULA)))
    };
  },


  /* ---------- Eventos do mapa ---------- */

  ligarMapa: function () {
    const self = this;
    const svg = this.svg;

    svg.addEventListener('pointerdown', function (evento) {
      const grupo = evento.target.closest('.token-mapa');

      /* Ferramenta medir: o clique começa uma medição. */
      if (self.ferramenta === 'medir') {
        const celula = self.celulaDoPonto(self.pontoNoMapa(evento));
        self.regua = { de: celula, para: celula };
        self.medindo = true;
        try { svg.setPointerCapture(evento.pointerId); } catch (erro) { /* segue sem captura */ }
        self.renderMapa();
        self.atualizarLeituraRegua();
        return;
      }

      /* Ferramenta área: o clique põe o centro, na linha da grade ou no
         meio da casa (de meia em meia casa — modelo.js). Arrastar
         escolhe o raio; soltar grava. */
      if (self.ferramenta === 'area') {
        evento.preventDefault();
        const p = self.pontoNoMapa(evento);
        self.raioArea = self.lerRaioArea();
        self.areaPrevia = {
          x: Math.round(p.x / CELULA * 2) / 2, y: Math.round(p.y / CELULA * 2) / 2,
          raio: self.raioArea, dono: 'mestre', nome: self.nomeDaArea()
        };
        try { svg.setPointerCapture(evento.pointerId); } catch (erro) { /* segue sem captura */ }
        self.redesenharAreas();
        return;
      }

      /* Ferramenta marcar: o clique cria um marcador. */
      if (self.ferramenta === 'marcar') {
        const celula = self.celulaDoPonto(self.pontoNoMapa(evento));
        self.criarMarcador(celula);
        return;
      }

      /* Ferramenta parede: o PRIMEIRO clique decide se este gesto põe
         ou tira — célula vazia, põe; com parede, tira. O arrasto
         continua fazendo a mesma coisa, para não virar um pisca-pisca
         de parede-sim, parede-não ao passar por cima do que já existe. */
      if (self.ferramenta === 'parede') {
        evento.preventDefault();
        const celula = self.celulaDoPonto(self.pontoNoMapa(evento));
        const chave = celula.col + ',' + celula.lin;
        const celulas = self.celulasDeParede(self.cena());

        self.pintura = { celulas: celulas, valor: !celulas.has(chave), ultima: null };
        try { svg.setPointerCapture(evento.pointerId); } catch (erro) { /* segue sem captura */ }
        self.pintar(celula);
        return;
      }

      /* Ferramenta névoa: o gesto inteiro revela (ou esconde, conforme o
         painel) cada célula por onde o pincel passa. Com a névoa
         desligada, o painel oferece ligar — o clique não faz nada. */
      if (self.ferramenta === 'nevoa') {
        evento.preventDefault();
        const cena = self.cena();
        if (typeof Nevoa === 'undefined' || !Nevoa.ativa(cena)) return;
        self.pinturaNevoa = { modo: self.nevoaModo, mascara: Nevoa.criar(cena.colunas, cena.linhas, false), ultima: null };
        try { svg.setPointerCapture(evento.pointerId); } catch (erro) { /* segue sem captura */ }
        self.pincelarNevoa(self.celulaDoPonto(self.pontoNoMapa(evento)));
        return;
      }

      /* Ferramenta mover: só faz algo se pegou um token. */
      if (!grupo) {
        if (self.selecionado) { self.selecionado = null; self.render(); }
        return;
      }

      evento.preventDefault();

      const token = self.token(grupo.dataset.token);
      self.selecionado = token.id;

      /* Guarda a diferença entre o centro do token e onde o ponteiro
         pegou, para o token não "pular" para debaixo do cursor. */
      const ponto = self.pontoNoMapa(evento);
      self.arrasto = {
        id: token.id,
        grupo: grupo,
        dx: ponto.x - (token.col * CELULA + CELULA / 2),
        dy: ponto.y - (token.lin * CELULA + CELULA / 2),
        moveu: false
      };

      /* Sem a captura, um movimento rápido faz o ponteiro escapar do
         token e o arrasto morre no meio. O try/catch existe porque
         alguns navegadores recusam a captura de um ponteiro que já
         não está ativo — e nesse caso o arrasto ainda funciona, só
         fica mais sensível a movimentos bruscos. */
      try { grupo.setPointerCapture(evento.pointerId); } catch (erro) { /* segue sem captura */ }
      self.renderToken();
    });

    svg.addEventListener('pointermove', function (evento) {
      /* Medindo: atualiza a ponta da régua. */
      if (self.medindo) {
        const celula = self.celulaDoPonto(self.pontoNoMapa(evento));
        if (celula.col === self.regua.para.col && celula.lin === self.regua.para.lin) return;

        self.regua.para = celula;
        self.renderMapa();
        self.atualizarLeituraRegua();
        return;
      }

      /* Marcando área: a distância do centro até o ponteiro vira o raio,
         de 1,5 em 1,5 m. Perto do centro (menos de uma casa), vale o
         raio do campo — foi um clique, não um arrasto. */
      if (self.areaPrevia) {
        if (evento.buttons === 0) { soltar(evento); return; }
        const p = self.pontoNoMapa(evento);
        const metros = Math.hypot(p.x - self.areaPrevia.x * CELULA, p.y - self.areaPrevia.y * CELULA) / CELULA * METROS_POR_CELULA;
        if (metros < METROS_POR_CELULA) return;
        const raio = Math.min(RAIO_AREA[1], Math.max(RAIO_AREA[0], Math.round(metros / 1.5) * 1.5));
        if (raio === self.areaPrevia.raio) return;
        self.areaPrevia.raio = raio;
        self.raioArea = raio;
        const entrada = document.getElementById('raioArea');
        if (entrada) entrada.value = String(raio);
        self.redesenharAreas();
        return;
      }

      /* Pintando parede: cada célula nova sob o ponteiro. Se nenhum
         botão está apertado, o mouse foi solto FORA do mapa (e o
         pointerup não chegou aqui): a pincelada acabou. Sem isto,
         passar o mouse por cima depois continuaria pintando sozinho. */
      if (self.pinturaNevoa) {
        if (evento.buttons === 0) { soltar(evento); return; }
        self.pincelarNevoa(self.celulaDoPonto(self.pontoNoMapa(evento)));
        return;
      }

      if (self.pintura) {
        if (evento.buttons === 0) { soltar(evento); return; }
        self.pintar(self.celulaDoPonto(self.pontoNoMapa(evento)));
        return;
      }

      if (!self.arrasto) return;

      /* Durante o arrasto NÃO redesenhamos o mapa inteiro: só movemos
         o grupo do token. Redesenhar a cada pixel deixaria pesado. */
      const ponto = self.pontoNoMapa(evento);
      self.arrasto.moveu = true;
      self.arrasto.grupo.setAttribute('transform',
        'translate(' + (ponto.x - self.arrasto.dx) + ',' + (ponto.y - self.arrasto.dy) + ')');
    });

    function soltar(evento) {
      if (self.medindo) {
        self.medindo = false;
        return;
      }

      if (self.areaPrevia) {
        const previa = self.areaPrevia;
        self.areaPrevia = null;
        self.marcarArea(previa);
        return;
      }

      /* Grava só ao soltar: a pincelada inteira vira UMA ação
         (definirParedes). Durante a pincelada, as paredes mudam só na
         memória desta tela, para o desenho acompanhar o mouse — com
         servidor, os outros veem a pincelada pronta, e não dezenas de
         pedidos por segundo. Se a ação recusar, volta ao gravado. */
      /* A pincelada de névoa: a máscara inteira numa ação só
         (pintarNevoa). O servidor confere de novo e manda a visão nova
         a cada jogador — eles veem a pincelada pronta, ao soltar. */
      if (self.pinturaNevoa) {
        const p = self.pinturaNevoa;
        self.pinturaNevoa = null;
        if (Nevoa.quantas(p.mascara)) {
          const r = Acoes.executar('pintarNevoa', { cenaId: self.cena().id, modo: p.modo, celulas: Nevoa.paraTexto(p.mascara) });
          if (r.erro) Layout.recado(r.erro, true);
        }
        self.render();
        return;
      }

      if (self.pintura) {
        self.pintura = null;
        const cena = self.cena();
        if (Acoes.executar('definirParedes', { cenaId: cena.id, paredes: cena.paredes }).erro) Conexao.voltarAoServidor();
        self.render();
        return;
      }

      if (!self.arrasto) return;

      const arrasto = self.arrasto;
      self.arrasto = null;

      if (!arrasto.moveu) {
        /* Foi um clique, não um arrasto: só selecionar. */
        self.render();
        return;
      }

      /* Solta: encaixa na célula mais próxima do centro do token. */
      const ponto = self.pontoNoMapa(evento);
      const token = self.token(arrasto.id);
      const celula = self.celulaDoPonto({
        x: ponto.x - arrasto.dx,
        y: ponto.y - arrasto.dy
      });

      Acoes.executar('moverToken', { cenaId: self.cena().id, id: token.id, col: celula.col, lin: celula.lin });
      self.render();
    }

    svg.addEventListener('pointerup', soltar);
    svg.addEventListener('pointercancel', soltar);
    /* O navegador soltou a captura sozinho (a janela perdeu o foco): a
       área em curso termina como se o botão tivesse sido solto. */
    svg.addEventListener('lostpointercapture', function (evento) { if (self.areaPrevia || self.pinturaNevoa) soltar(evento); });
  },


  /* ---------- A Névoa de Guerra (a ferramenta do Mestre) ---------- */

  /* A camada da névoa nesta tela: o desenho do planta.js (o mesmo
     path que o jogador vê, célula por célula), só que translúcido. Com
     uma pincelada em curso, desenha o resultado dela (a prévia). Sem
     névoa ligada, nada. */
  camadaDeNevoa: function () {
    const cena = this.cena();
    if (typeof Nevoa === 'undefined' || !Nevoa.ativa(cena)) return null;
    let explorada = Nevoa.exploracao(cena);
    if (this.pinturaNevoa) explorada = Nevoa.aplicar(explorada, this.pinturaNevoa.modo, this.pinturaNevoa.mascara);
    const camada = Planta.desenharNevoa({ colunas: cena.colunas, linhas: cena.linhas, nevoa: { exploradas: Nevoa.paraTexto(explorada) } });
    camada.setAttribute('class', 'nevoa-planta nevoa-mestre');
    /* Cinza-azulado translúcido, e não o preto do jogador: num chão
       escuro (cena sem imagem) o preto translúcido sumiria no fundo, e o
       Mestre não saberia o que está revelado. Este clareia o chão escuro
       e escurece a imagem — dá para ver nos dois casos. */
    const caminho = camada.querySelector('path');
    caminho.setAttribute('fill', '#3a4458');
    caminho.setAttribute('fill-opacity', '0.55');
    return camada;
  },

  /* Durante a pincelada só a camada da névoa se refaz — o <svg> fica,
     e com ele a captura do ponteiro (como na Área). */
  redesenharNevoa: function () {
    const velha = this.svg && this.svg.querySelector('.nevoa-mestre');
    const nova = this.camadaDeNevoa();
    if (velha && nova) velha.replaceWith(nova);
  },

  /* O pincel passa por uma célula. Do último ponto até este, cada
     célula do caminho entra (um arrasto rápido pula células entre um
     pointermove e outro — sem isto, a pincelada sairia pontilhada). */
  pincelarNevoa: function (celula) {
    const p = this.pinturaNevoa;
    const cena = this.cena();
    const chave = celula.col + ',' + celula.lin;
    if (chave === p.ultima) return;
    const de = p.ultima ? { col: Number(p.ultima.split(',')[0]), lin: Number(p.ultima.split(',')[1]) } : celula;
    p.ultima = chave;
    const passos = Math.max(Math.abs(celula.col - de.col), Math.abs(celula.lin - de.lin), 1);
    for (let i = 1; i <= passos; i++) {
      const col = Math.round(de.col + (celula.col - de.col) * i / passos);
      const lin = Math.round(de.lin + (celula.lin - de.lin) * i / passos);
      p.mascara = Nevoa.unir(p.mascara, Nevoa.forma(cena.colunas, cena.linhas, { forma: this.nevoaForma, col: col, lin: lin, tamanho: this.nevoaPincel }));
    }
    this.redesenharNevoa();
  },

  /* O tamanho do pincel, conferido: inteiro, dentro dos limites. */
  lerPincelNevoa: function () {
    const entrada = document.getElementById('pincelNevoa');
    const n = entrada ? Math.round(Number(entrada.value)) : this.nevoaPincel;
    if (!Number.isFinite(n)) return this.nevoaPincel;
    return Math.min(Nevoa.TAMANHO_PINCEL[1], Math.max(Nevoa.TAMANHO_PINCEL[0], n));
  },

  /* O painel da ferramenta Névoa, no lugar do painel do token. */
  renderPainelNevoa: function () {
    const self = this;
    const cena = this.cena();
    const bloco = document.getElementById('blocoToken');
    bloco.textContent = '';
    bloco.appendChild(criarComIcone('h2', 'secreto', 'Névoa de Guerra', 16));

    if (typeof Nevoa === 'undefined') {
      bloco.appendChild(criar('p.dica', 'A névoa não carregou. Recarregue a página.'));
      return;
    }
    if (!Nevoa.ativa(cena)) {
      bloco.appendChild(criar('p.dica.estado-nevoa', 'A névoa está desligada nesta cena: os jogadores veem o mapa inteiro.'));
      bloco.appendChild(criar('p.dica', cena.nevoa ? 'Ligar de novo volta ao que estava explorado.' : 'Ligar pela primeira vez começa com a cena toda escondida.'));
      bloco.appendChild(criar('div.linha-botoes', [criarBotao('mini-botao', 'ligar-nevoa', 'secreto', 'Ligar a névoa')]));
      return;
    }

    const total = cena.colunas * cena.linhas;
    const exploradas = Nevoa.quantas(Nevoa.exploracao(cena));
    bloco.appendChild(criar('p.dica.estado-nevoa', exploradas + ' de ' + total + ' células reveladas aos jogadores.'));

    function escolha(acao, valor, texto, ativo) {
      const b = criar('button.filtro' + (ativo ? '.ativo' : ''), texto);
      b.type = 'button';
      b.dataset.acao = acao;
      b.dataset.valor = valor;
      b.setAttribute('aria-pressed', ativo ? 'true' : 'false');
      b.style.cssText = 'padding:7px 12px';
      return b;
    }
    bloco.appendChild(criar('div.linha-botoes', [
      escolha('modo-nevoa', 'revelar', 'Revelar', self.nevoaModo === 'revelar'),
      escolha('modo-nevoa', 'esconder', 'Esconder', self.nevoaModo === 'esconder')
    ]));

    const campo = criar('div.campo-form');
    const rotulo = criar('label', 'Pincel (células)');
    rotulo.htmlFor = 'pincelNevoa';
    const entrada = document.createElement('input');
    entrada.type = 'number';
    entrada.id = 'pincelNevoa';
    entrada.min = String(Nevoa.TAMANHO_PINCEL[0]);
    entrada.max = String(Nevoa.TAMANHO_PINCEL[1]);
    entrada.step = '1';
    entrada.value = String(this.nevoaPincel);
    campo.appendChild(rotulo);
    campo.appendChild(entrada);
    bloco.appendChild(campo);
    bloco.appendChild(criar('div.linha-botoes', [
      escolha('forma-nevoa', 'quadrado', 'Quadrado', self.nevoaForma === 'quadrado'),
      escolha('forma-nevoa', 'redondo', 'Redondo', self.nevoaForma === 'redondo')
    ]));

    bloco.appendChild(criar('p.dica', (this.em3D ? 'A névoa se pinta no 2D. ' : '')
      + 'Clique ou arraste no mapa para ' + (this.nevoaModo === 'revelar' ? 'revelar' : 'esconder')
      + '. Os jogadores veem quando você solta. A parte acinzentada aqui é o que eles não veem.'));
    bloco.appendChild(criar('div.linha-botoes', [
      criarBotao('mini-botao', 'revelar-tudo', 'olho', 'Revelar tudo'),
      criarBotao('mini-botao.perigo-leve', 'esconder-tudo', 'secreto', 'Esconder tudo'),
      criarBotao('mini-botao', 'desligar-nevoa', 'remover', 'Desligar a névoa')
    ]));
  },

  /* Revelar tudo / esconder tudo, com "Desfazer": a exploração de antes
     volta pela mesma pincelada de sempre (o que estava escondido é
     escondido de novo; o que estava revelado, revelado). */
  encherNevoa: function (revelar) {
    const cena = this.cena();
    if (typeof Nevoa === 'undefined' || !Nevoa.ativa(cena)) return;
    const antes = Nevoa.exploracao(cena);
    const r = Acoes.executar(revelar ? 'revelarTudo' : 'esconderTudo', { cenaId: cena.id });
    if (r.erro) { Layout.recado(r.erro, true); return; }
    this.render();
    /* O que mudou: ao revelar tudo, as que estavam escondidas; ao
       esconder tudo, as que estavam reveladas. */
    const mudou = Nevoa.criar(cena.colunas, cena.linhas, false);
    for (let i = 0; i < mudou.celulas.length; i++) mudou.celulas[i] = revelar ? (antes.celulas[i] ? 0 : 1) : antes.celulas[i];
    const id = cena.id;
    const texto = revelar ? 'Cena toda revelada.' : 'Cena toda escondida.';
    if (!Nevoa.quantas(mudou)) { Layout.recado(texto); return; }
    Layout.recadoDesfazer(texto, function () {
      const d = Acoes.executar('pintarNevoa', { cenaId: id, modo: revelar ? 'esconder' : 'revelar', celulas: Nevoa.paraTexto(mudou) });
      if (d.erro) Layout.recado(d.erro, true);
      Mapa.render();
    });
  },

  ligarNevoa: function (ligar) {
    const r = Acoes.executar('ligarNevoa', { cenaId: this.cena().id, ativa: ligar });
    if (r.erro) { Layout.recado(r.erro, true); return; }
    this.render();
    Layout.recado(ligar ? 'Névoa ligada: os jogadores só veem o que estiver revelado.' : 'Névoa desligada: os jogadores veem o mapa inteiro. A exploração fica guardada.');
  },

  /* A camada das áreas, com a prévia do Mestre no lugar da gravada. */
  camadaDeAreas: function () {
    const cena = this.cena();
    const previa = this.areaPrevia;
    const comPrevia = previa
      ? Object.assign({}, cena, { areas: (cena.areas || []).filter(function (a) { return a.dono !== 'mestre'; }).concat([previa]) })
      : cena;
    return Planta.desenharAreas(comPrevia, function (a) { return a.dono === 'mestre'; });
  },

  /* Durante o gesto da Área, só a camada das áreas se refaz — o <svg>
     fica, e com ele a captura do ponteiro (soltar fora do mapa ainda
     chega aqui). Mesma ideia do token arrastado, que só se move. */
  redesenharAreas: function () {
    const velha = this.svg && this.svg.querySelector('.areas-planta');
    if (velha) velha.replaceWith(this.camadaDeAreas());
  },

  /* O painel da ferramenta Área, no lugar do painel do token: o raio,
     e as áreas que estão no mapa (de quem, de quanto), cada uma com o
     botão de apagar. */
  renderPainelArea: function () {
    const cena = this.cena();
    const bloco = document.getElementById('blocoToken');
    bloco.textContent = '';
    bloco.appendChild(criarComIcone('h2', 'magia', 'Área', 16));

    const campo = criar('div.campo-form');
    const rotulo = criar('label', 'Raio (m)');
    rotulo.htmlFor = 'raioArea';
    const entrada = document.createElement('input');
    entrada.type = 'number';
    entrada.id = 'raioArea';
    entrada.min = String(RAIO_AREA[0]);
    entrada.max = String(RAIO_AREA[1]);
    entrada.step = '1.5';
    entrada.value = String(this.raioArea);
    campo.appendChild(rotulo);
    campo.appendChild(entrada);
    bloco.appendChild(campo);

    /* O nome (opcional): a etiqueta da área do Mestre. Vazio, "Mestre". */
    const campoNome = criar('div.campo-form');
    const rotuloNome = criar('label', 'Nome (opcional)');
    rotuloNome.htmlFor = 'nomeArea';
    const entradaNome = document.createElement('input');
    entradaNome.type = 'text';
    entradaNome.id = 'nomeArea';
    entradaNome.maxLength = 30;
    entradaNome.placeholder = 'Mestre';
    entradaNome.autocomplete = 'off';
    entradaNome.value = this.nomeArea;
    campoNome.appendChild(rotuloNome);
    campoNome.appendChild(entradaNome);
    bloco.appendChild(campoNome);

    const em3D = this.em3D && window.Mesa3D && Mesa3D.disponivel();
    if (!em3D) {
      bloco.appendChild(criar('p.dica', 'Clique no mapa para pôr o centro — ou clique e arraste para escolher o raio. Bola de Fogo: 6 m.'));
    } else if (this.previa3D) {
      /* A prévia na mesa 3D: confirmar grava; cancelar (ou Esc) desiste. */
      const p = this.previa3D;
      const prev = criar('p.dica.previa-area', 'Prévia: ' + Planta.rotuloDaArea(p) + ', centro em (' + String(p.x).replace('.', ',') + '; ' + String(p.y).replace('.', ',') + ').');
      prev.setAttribute('role', 'status');
      bloco.appendChild(prev);
      bloco.appendChild(criar('div.linha-botoes', [
        criarBotao('mini-botao.ligado', 'confirmar-area', 'magia', 'Confirmar'),
        criarBotao('mini-botao', 'cancelar-area', 'remover', 'Cancelar')
      ]));
    } else {
      bloco.appendChild(criar('p.dica', 'Na mesa 3D: clique para pôr o centro (numa figura, o centro dela) — ou clique e arraste para o raio. Depois, Confirmar ou Cancelar (Esc). A roda e o botão direito movem a câmera.'));
      if ((cena.areas || []).some(function (a) { return a.dono === 'mestre'; })) {
        bloco.appendChild(criar('div.linha-botoes', [criarBotao('mini-botao', 'editar-area', 'magia', 'Editar a minha')]));
      }
    }

    const areas = cena.areas || [];
    if (!areas.length) return;
    /* A mesma lista dos marcadores (.lista-marcadores): ícone, texto e
       o × de apagar. */
    const lista = criar('div.lista-marcadores.lista-areas');
    areas.forEach(function (area) {
      const tirar = criar('button.tirar', '×');
      tirar.type = 'button';
      tirar.dataset.acao = 'tirar-area';
      tirar.dataset.id = area.id;
      tirar.setAttribute('aria-label', 'Apagar a área de ' + area.nome);
      lista.appendChild(criar('div.item-marcador', [
        Icone.svg('magia', 14),
        criar('span.texto', area.nome + ' · ' + String(area.raio).replace('.', ',') + ' m · ' + casasDaArea(area, cena).length + ' casas'),
        tirar
      ]));
    });
    bloco.appendChild(lista);
    if (areas.length > 1) bloco.appendChild(criarBotao('mini-botao', 'limpar-areas', 'remover', 'Apagar todas'));
  },

  /* O raio do campo, conferido: de 1,5 em 1,5, dentro dos limites. */
  lerRaioArea: function () {
    const entrada = document.getElementById('raioArea');
    const n = entrada ? Number(entrada.value) : this.raioArea;
    if (!Number.isFinite(n)) return this.raioArea;
    return Math.min(RAIO_AREA[1], Math.max(RAIO_AREA[0], Math.round(n / 1.5) * 1.5));
  },

  marcarArea: function (previa) {
    const r = Acoes.executar('marcarArea', { cenaId: this.cena().id, x: previa.x, y: previa.y, raio: previa.raio, nome: previa.nome });
    if (r.erro) Layout.recado(r.erro, true);
    this.render();
  },

  tirarArea: function (id) {
    const r = Acoes.executar('tirarArea', { cenaId: this.cena().id, id: id });
    if (r.erro) { Layout.recado(r.erro, true); return; }
    this.render();
  },

  limparAreas: function () {
    const r = Acoes.executar('limparAreas', { cenaId: this.cena().id });
    if (r.erro) { Layout.recado(r.erro); return; }
    this.render();
    Layout.recado(r.quantas + ' áreas apagadas.');
  },


  atualizarLeituraRegua: function () {
    /* A leitura fica no painel do token, quando há medição em curso. */
    const bloco = document.getElementById('blocoToken');
    bloco.textContent = '';
    bloco.appendChild(criarComIcone('h2', 'regua', 'Medição', 16));

    bloco.appendChild(criar('div.leitura-regua', [
      criar('div.distancia', this.distancia() + ' m'),
      criar('div.detalhe', 'Diagonal conta como uma célula (regra do PHB)')
    ]));
  },


  /* ---------- Ações ---------- */

  criarMarcador: function (celula) {
    const r = Acoes.executar('criarMarcador', { cenaId: this.cena().id, col: celula.col, lin: celula.lin });
    if (r.erro) { Layout.recado(r.erro, true); return; }
    this.render();
    Layout.recado('Marcador criado. Escreva o que ele é na lista ao lado.');
  },


  /* Traz para o mapa quem está no combate e ainda não tem token —
     onde cada um cai é regra da ação (celulaLivre, no acoes.js). */
  trazerCombatentes: function () {
    const r = Acoes.executar('trazerCombatentesAoMapa', { cenaId: this.cena().id });
    if (r.erro) { Layout.recado(r.erro); return; }
    this.render();
    Layout.recado(r.entraram + (r.entraram === 1 ? ' token entrou' : ' tokens entraram') + ' no mapa.');
  },


  /* Traz os heróis da party, fora do combate: cada jogador passa a
     andar com o próprio token no painel dele (visao.js, moverMeuToken). */
  trazerGrupo: function () {
    const r = Acoes.executar('trazerGrupoAoMapa', { cenaId: this.cena().id });
    if (r.erro) { Layout.recado(r.erro); return; }
    this.render();
    Layout.recado(r.entraram + (r.entraram === 1 ? ' herói entrou' : ' heróis entraram') + ' no mapa. Cada jogador já pode andar com o seu.');
  },


  trocarCena: function (id) {
    const r = Acoes.executar('escolherCena', { id: id });
    if (r.erro) return;
    this.selecionado = null;
    this.regua = null;
    this.previa3D = null;   /* a prévia era da outra cena */
    this.render();
    Layout.recado('Cena: ' + r.nome + '.');
  },


  tirarToken: function () {
    const token = this.token(this.selecionado);
    if (!token) return;
    const r = Acoes.executar('tirarToken', { cenaId: this.cena().id, id: token.id });
    if (r.erro) return;
    this.selecionado = null;
    this.render();
    Layout.recado(r.nome + ' saiu do mapa.');
  },


  girarFigura: function (passo) {
    const token = this.token(this.selecionado);
    if (!token) return;
    Acoes.executar('virarFigura', { cenaId: this.cena().id, id: token.id, passo: passo });
    this.render();
  },

  /* O <select> da figura ou do tamanho mudou (painel do token). */
  definirFigura: function (campo, valor) {
    const token = this.token(this.selecionado);
    if (!token) return;
    const dados = { cenaId: this.cena().id, id: token.id };
    /* '' = "como na ficha/no bestiário": tira a escolha do token. */
    if (campo === 'figura') dados.modelo = valor || null; else dados.tamanho = valor || null;
    const r = Acoes.executar('definirFigura', dados);
    if (r.erro) Layout.recado(r.erro);
    this.render();
  },

  aoCentro: function () {
    const cena = this.cena();
    const token = this.token(this.selecionado);
    if (!token) return;
    Acoes.executar('moverToken', { cenaId: cena.id, id: token.id, col: Math.floor(cena.colunas / 2), lin: Math.floor(cena.linhas / 2) });
    this.render();
  },


  tirarMarcador: function (id) {
    Acoes.executar('tirarMarcador', { cenaId: this.cena().id, id: id });
    this.render();
  },


  /* ===================================================================
     PAREDES

     No Estado, uma parede é um retângulo [coluna, linha, largura,
     altura]: uma muralha de 24 células é UM item, não 24. Ótimo para
     guardar e para desenhar — péssimo para tirar uma célula do meio.

     Por isso, enquanto se pinta, as paredes viram um CONJUNTO de
     células ("3,5", "4,5"...), onde pôr e tirar é uma linha. A cada
     célula pintada, o conjunto volta a ser retângulos: células
     vizinhas na mesma linha se juntam numa faixa só. O resto do código
     (o desenho, celulaLivre) continua vendo retângulos e nem sabe que
     a pintura existe.
     =================================================================== */

  celulasDeParede: function (cena) {
    const celulas = new Set();
    cena.paredes.forEach(function (p) {
      for (let c = p[0]; c < p[0] + p[2]; c++) {
        for (let l = p[1]; l < p[1] + p[3]; l++) {
          if (c >= 0 && l >= 0 && c < cena.colunas && l < cena.linhas) celulas.add(c + ',' + l);
        }
      }
    });
    return celulas;
  },

  /* Varre linha por linha juntando as células seguidas em faixas. O
     laço vai até `colunas` (uma casa além da última) para a faixa que
     encosta na borda direita também ser fechada. */
  paredesDeCelulas: function (celulas, cena) {
    const paredes = [];
    for (let l = 0; l < cena.linhas; l++) {
      let inicio = -1;
      for (let c = 0; c <= cena.colunas; c++) {
        const tem = c < cena.colunas && celulas.has(c + ',' + l);
        if (tem && inicio === -1) inicio = c;
        if (!tem && inicio !== -1) {
          paredes.push([inicio, l, c - inicio, 1]);
          inicio = -1;
        }
      }
    }
    return paredes;
  },

  /* Uma célula da pincelada. `ultima` evita refazer o desenho enquanto
     o ponteiro se mexe dentro da mesma célula. */
  pintar: function (celula) {
    const p = this.pintura;
    const chave = celula.col + ',' + celula.lin;
    if (chave === p.ultima) return;
    p.ultima = chave;

    if (p.valor) p.celulas.add(chave);
    else p.celulas.delete(chave);

    const cena = this.cena();
    cena.paredes = this.paredesDeCelulas(p.celulas, cena);
    this.renderMapa();
  },

  /* ===================================================================
     A JANELA DE CENA (criar e editar)
     =================================================================== */

  abrirJanela: function (modo) {
    const cena = modo === 'editar' ? this.cena() : null;
    if (modo === 'editar' && !cena) return;

    this.janela = modo;
    this.imagemEscolhida = undefined;
    this.gradeEscolhida = undefined;      /* undefined = não mexeu; null = tirou; objeto = calibrou */

    document.getElementById('tituloDialogoCena').textContent = cena ? 'Editar cena' : 'Nova cena';
    document.getElementById('salvarCena').textContent = cena ? 'Salvar' : 'Criar cena';
    document.getElementById('linhaContorno').hidden = !!cena;

    document.getElementById('cenaNome').value = cena ? cena.nome : '';
    document.getElementById('cenaVisibilidade').value = cena ? (cena.visibilidade || '') : '';
    document.getElementById('cenaColunas').value = cena ? cena.colunas : 20;
    document.getElementById('cenaLinhas').value = cena ? cena.linhas : 12;
    document.getElementById('cenaContorno').checked = true;
    document.getElementById('cenaImagem').value = '';
    document.getElementById('erroCena').textContent = '';

    this.mostrarPrevia(cena ? imagemDaCena(cena) : null, 'Imagem atual desta cena');
    this.mostrarCalibrador(cena ? imagemDaCena(cena) : null, cena ? (gradeValida(cena.grade) || null) : null);
    this.atualizarMedida();

    document.getElementById('dialogoCena').showModal();
    document.getElementById('cenaNome').focus();
  },

  fecharJanela: function () {
    const dialogo = document.getElementById('dialogoCena');
    if (dialogo.open) dialogo.close();
    this.janela = null;
    this.imagemEscolhida = undefined;
    this.gradeEscolhida = undefined;
  },

  /* ---- A calibração da grade (grade.js) ----
     Com imagem, a janela mostra a prévia grande com a grade por cima:
     "Detectar grade" tenta sozinho; dois cliques marcam uma célula. Com
     a grade calibrada, colunas e linhas são calculadas (e travadas). */
  mostrarCalibrador: function (imagem, grade) {
    const self = this;
    const bloco = document.getElementById('calibrador');
    bloco.hidden = !imagem;
    if (!imagem) { this.travarTamanho(false); return; }
    const foto = new Image();
    foto.onload = function () {
      Grade.Calibrador.ligar(document.getElementById('calibradorTela'), foto, grade, function (nova) {
        self.gradeEscolhida = nova;           /* null = tirou */
        self.mostrarResultadoDaGrade(nova);
      });
      self.mostrarResultadoDaGrade(grade || null);
    };
    foto.src = imagem;
  },

  mostrarResultadoDaGrade: function (grade) {
    const info = document.getElementById('calibradorInfo');
    document.getElementById('tirarCalibracao').hidden = !grade;
    if (!grade) {
      info.textContent = 'Sem calibração: a imagem é esticada sobre a grade. Clique em "Detectar grade", ou em dois cantos opostos de uma célula do desenho.';
      this.travarTamanho(false);
      return;
    }
    const t = tamanhoPelaGrade(grade);
    document.getElementById('cenaColunas').value = t.colunas;
    document.getElementById('cenaLinhas').value = t.linhas;
    this.travarTamanho(true);
    this.atualizarMedida();
    const fora = t.colunas < 5 || t.colunas > 60 || t.linhas < 5 || t.linhas > 40;
    info.textContent = 'Grade calibrada: ' + t.colunas + ' × ' + t.linhas + ' células.' + (fora ? ' Fora do limite (5 a 60 colunas, 5 a 40 linhas): marque uma célula maior ou menor.' : ' Confira as linhas azuis sobre o desenho; para corrigir, clique em dois cantos opostos de uma célula.');
  },

  travarTamanho: function (travar) {
    ['cenaColunas', 'cenaLinhas'].forEach(function (id) { document.getElementById(id).readOnly = travar; });
  },

  detectarGrade: function () {
    const foto = Grade.Calibrador.imagem;
    const info = document.getElementById('calibradorInfo');
    if (!foto) return;
    const achada = Grade.detectar(foto);
    if (!achada) { info.textContent = 'Não achei uma grade nessa imagem. Clique em dois cantos opostos de uma célula para marcar à mão.'; return; }
    Grade.Calibrador.definir({ x0: achada.x0, y0: achada.y0, lado: achada.lado, proporcao: achada.proporcao });
    if (achada.confianca < 0.35) info.textContent += ' (A detecção não teve certeza: confira as linhas.)';
  },

  /* "20 × 12 células = 30 × 18 m" — enquanto você digita o tamanho. */
  atualizarMedida: function () {
    const colunas = Number(document.getElementById('cenaColunas').value);
    const linhas = Number(document.getElementById('cenaLinhas').value);
    const metros = function (n) { return String(n * METROS_POR_CELULA).replace('.', ','); };

    document.getElementById('cenaMedida').textContent = colunas > 0 && linhas > 0
      ? colunas + ' × ' + linhas + ' células = ' + metros(colunas) + ' × ' + metros(linhas) + ' m (cada célula tem 1,5 m).'
      : 'Cada célula tem 1,5 m.';
  },

  mostrarPrevia: function (imagem, info) {
    const previa = document.getElementById('previaImagem');
    previa.hidden = !imagem;
    if (!imagem) return;
    document.getElementById('previaImagemFoto').src = imagem;
    document.getElementById('previaImagemInfo').textContent = info || '';
  },


  /* Escolheu um arquivo: comprime, mostra a prévia e acerta as linhas
     para a grade ter a mesma proporção da imagem. Nada é gravado aqui
     — só no Salvar. */
  escolherImagem: function (arquivo) {
    const self = this;
    const erro = document.getElementById('erroCena');
    erro.textContent = '';
    if (!arquivo) return;

    this.comprimirImagem(arquivo).then(function (r) {
      self.imagemEscolhida = r.dados;

      /* base64 gasta 4 caracteres para cada 3 bytes. */
      const kb = Math.round(r.dados.length * 3 / 4 / 1024);
      self.mostrarPrevia(r.dados, r.largura + ' × ' + r.altura + ' px · ' + kb + ' KB depois de comprimida');
      /* Imagem nova: a calibração antiga não vale mais. */
      self.gradeEscolhida = null;
      self.mostrarCalibrador(r.dados, null);

      const campoColunas = document.getElementById('cenaColunas');
      const colunas = Math.max(5, Math.min(60, Number(campoColunas.value) || 20));
      document.getElementById('cenaLinhas').value =
        Math.max(5, Math.min(40, Math.round(colunas * r.altura / r.largura)));
      self.atualizarMedida();
    }).catch(function (mensagem) {
      document.getElementById('cenaImagem').value = '';
      erro.textContent = typeof mensagem === 'string' ? mensagem : 'Não consegui ler essa imagem.';
    });
  },

  tirarImagem: function () {
    this.imagemEscolhida = null;
    this.gradeEscolhida = null;
    document.getElementById('cenaImagem').value = '';
    this.mostrarPrevia(null);
    this.mostrarCalibrador(null, null);
  },


  /* A compressão mora no imagens.js, que os retratos também usam. */
  comprimirImagem: function (arquivo) {
    return Imagens.comprimir(arquivo, 'mapa');
  },


  /* Salvar da janela. A tela confere os campos para mostrar o erro no
     lugar certo; a ação confere de novo (no servidor, é a que vale). */
  salvarJanela: function () {
    const erro = document.getElementById('erroCena');
    const nome = document.getElementById('cenaNome').value.trim();
    const visibilidade = document.getElementById('cenaVisibilidade').value.trim();
    const colunas = Number(document.getElementById('cenaColunas').value);
    const linhas = Number(document.getElementById('cenaLinhas').value);

    function falha(texto, id) {
      erro.textContent = texto;
      if (id) document.getElementById(id).focus();
    }

    if (!nome) return falha('Dê um nome à cena.', 'cenaNome');
    if (nome.length > 60) return falha('O nome pode ter até 60 letras.', 'cenaNome');
    if (visibilidade.length > 60) return falha('A visibilidade pode ter até 60 letras.', 'cenaVisibilidade');
    if (!Number.isInteger(colunas) || colunas < 5 || colunas > 60) return falha('Colunas: um número inteiro de 5 a 60.', 'cenaColunas');
    if (!Number.isInteger(linhas) || linhas < 5 || linhas > 40) return falha('Linhas: um número inteiro de 5 a 40.', 'cenaLinhas');

    /* A mudança em si é a ação salvarCena (acoes.js): nova ou editada,
       com o redimensionamento. Se a ação recusar (um campo fora do lugar),
       nada muda e o erro aparece na janela. */
    const nova = this.janela === 'nova';
    const r = Acoes.executar('salvarCena', {
      id: nova ? null : this.cena().id,
      nome: nome, visibilidade: visibilidade, colunas: colunas, linhas: linhas,
      contorno: nova && document.getElementById('cenaContorno').checked,
      imagem: this.imagemEscolhida,
      grade: this.gradeEscolhida
    });
    if (r.erro) return falha(r.erro);

    this.selecionado = null;
    this.regua = null;
    this.fecharJanela();
    this.render();
    Layout.recado(nova ? 'Cena "' + nome + '" criada. Use a ferramenta Parede para desenhar.' : 'Cena "' + nome + '" atualizada.');
  },


  /* (O redimensionar de uma cena com coisas dentro mora na ação
     salvarCena, no acoes.js.) */


  apagarCena: function () {
    const cena = this.cena();
    if (!cena) return;

    /* Apaga na hora e oferece desfazer (Layout.recadoDesfazer). A cena
       volta com paredes, tokens e marcadores — e volta a ser a atual. */
    const self = this;
    const r = Acoes.executar('apagarCena', { id: cena.id });
    if (r.erro) return;
    this.selecionado = null;
    this.regua = null;
    this.render();

    Layout.recadoDesfazer('Cena "' + cena.nome + '" apagada.', function () {
      if (Acoes.executar('devolverCena', { item: r.item, posicao: r.posicao }).erro) return;
      self.render();
      Layout.recado('Cena "' + cena.nome + '" de volta.');
    });
  }
};


/* ---------- Eventos de fora do mapa ---------- */

function ligarPainel() {
  document.querySelector('.area-trabalho').addEventListener('click', function (evento) {
    const alvo = evento.target.closest('[data-acao]');
    if (!alvo) return;

    switch (alvo.dataset.acao) {
      case 'ferramenta':
        Mapa.ferramenta = alvo.dataset.valor;
        if (Mapa.ferramenta !== 'medir') Mapa.regua = null;
        if (Mapa.ferramenta !== 'area') Mapa.previa3D = null;   /* saiu da Área: a prévia some */
        Mapa.render();
        break;

      case 'confirmar-area': Mapa.confirmarArea3D(); break;
      case 'cancelar-area':  Mapa.cancelarArea3D(); break;
      case 'editar-area':    Mapa.editarArea3D(); break;

      case 'cena':           Mapa.trocarCena(alvo.dataset.id); break;
      case 'nova-cena':      Mapa.abrirJanela('nova'); break;
      case 'editar-cena':    Mapa.abrirJanela('editar'); break;
      case 'apagar-cena':    Mapa.apagarCena(); break;
      case 'trazer':         Mapa.trazerCombatentes(); break;
      case 'trazer-grupo':   Mapa.trazerGrupo(); break;
      case 'tirar-token':    Mapa.tirarToken(); break;
      case 'centro':         Mapa.aoCentro(); break;
      case 'girar-esquerda': Mapa.girarFigura(-1); break;
      case 'girar-direita':  Mapa.girarFigura(1); break;
      case 'tirar-marcador': Mapa.tirarMarcador(alvo.dataset.id); break;
      case 'tirar-area':     Mapa.tirarArea(alvo.dataset.id); break;
      case 'limpar-areas':   Mapa.limparAreas(); break;
      case 'ligar-nevoa':    Mapa.ligarNevoa(true); break;
      case 'desligar-nevoa': Mapa.ligarNevoa(false); break;
      case 'revelar-tudo':   Mapa.encherNevoa(true); break;
      case 'esconder-tudo':  Mapa.encherNevoa(false); break;
      case 'modo-nevoa':     Mapa.nevoaModo = alvo.dataset.valor === 'esconder' ? 'esconder' : 'revelar'; Mapa.renderToken(); break;
      case 'forma-nevoa':    Mapa.nevoaForma = alvo.dataset.valor === 'redondo' ? 'redondo' : 'quadrado'; Mapa.renderToken(); break;

      case 'grade':
        Mapa.mostrarGrade = !Mapa.mostrarGrade;
        Mapa.render();
        break;

      case 'ver-3d':
        Mapa.em3D = !Mapa.em3D;
        Mapa.previa3D = null;   /* a prévia é da mesa 3D: trocar de vista desiste dela */
        try { localStorage.setItem('plainus:mapa-3d', Mapa.em3D ? '1' : '0'); } catch (erro) { /* fica só nesta aba */ }
        Mapa.render();
        break;

      case 'limpar-regua':
        Mapa.regua = null;
        Mapa.render();
        break;
    }
  });

  /* Texto do marcador: salva quando o campo perde o foco. */
  /* O raio da área, guardado enquanto se digita: um redesenho do painel
     (outra pessoa marcou uma área) não perde o número. */
  document.getElementById('blocoToken').addEventListener('input', function (evento) {
    if (evento.target.id === 'raioArea') Mapa.raioArea = Mapa.lerRaioArea();
    if (evento.target.id === 'nomeArea') Mapa.nomeArea = evento.target.value;
    if (evento.target.id === 'pincelNevoa') Mapa.nevoaPincel = Mapa.lerPincelNevoa();
    /* Com uma prévia na mesa 3D, raio e nome mudam a prévia na hora. */
    if (Mapa.previa3D && (evento.target.id === 'raioArea' || evento.target.id === 'nomeArea')) {
      Mapa.previa3D.raio = Mapa.raioArea;
      Mapa.previa3D.nome = Mapa.nomeDaArea();
      const prev = document.querySelector('.previa-area');
      if (prev) prev.textContent = 'Prévia: ' + Planta.rotuloDaArea(Mapa.previa3D) + ', centro em (' + String(Mapa.previa3D.x).replace('.', ',') + '; ' + String(Mapa.previa3D.y).replace('.', ',') + ').';
      Mapa.mostrarMesa3D(document.getElementById('quadro'), Mapa.cena());
    }
  });
  /* Enter no nome confirma a prévia; Esc (em qualquer lugar) desiste. */
  document.getElementById('blocoToken').addEventListener('keydown', function (evento) {
    if (evento.key === 'Enter' && evento.target.id === 'nomeArea' && Mapa.previa3D) { evento.preventDefault(); Mapa.confirmarArea3D(); }
  });
  document.addEventListener('keydown', function (evento) {
    if (evento.key === 'Escape' && Mapa.previa3D && !Mapa.janela) { evento.preventDefault(); Mapa.cancelarArea3D(); }
  });
  document.getElementById('blocoToken').addEventListener('change', function (evento) {
    if (evento.target.dataset.campo) Mapa.definirFigura(evento.target.dataset.campo, evento.target.value);
  });

  document.getElementById('listaMarcadores').addEventListener('change', function (evento) {
    const campo = evento.target.closest('[data-marcador]');
    if (!campo) return;

    /* (Um marcador que fala de armadilha vira vermelho sozinho — regra
       da ação editarMarcador.) */
    Acoes.executar('editarMarcador', { cenaId: Mapa.cena().id, id: campo.dataset.marcador, texto: campo.value });
    Mapa.render();
  });


  /* ----- A janela de cena ----- */
  const dialogo = document.getElementById('dialogoCena');

  /* Enter num campo envia o form; o preventDefault impede o envio de
     verdade (que recarregaria a página) e deixa o mapas.js decidir. */
  document.getElementById('formCena').addEventListener('submit', function (evento) {
    evento.preventDefault();
    Mapa.salvarJanela();
  });

  document.getElementById('cancelarCena').addEventListener('click', function () {
    Mapa.fecharJanela();
  });

  /* Esc fecha o <dialog> sozinho; aqui só esquecemos a imagem que
     estava escolhida, para ela não reaparecer na próxima abertura. */
  dialogo.addEventListener('close', function () {
    Mapa.janela = null;
    Mapa.imagemEscolhida = undefined;
  });

  document.getElementById('cenaImagem').addEventListener('change', function (evento) {
    Mapa.escolherImagem(evento.target.files[0]);
  });

  document.getElementById('tirarImagem').addEventListener('click', function () {
    Mapa.tirarImagem();
  });
  document.getElementById('detectarGrade').addEventListener('click', function () { Mapa.detectarGrade(); });
  document.getElementById('tirarCalibracao').addEventListener('click', function () { Grade.Calibrador.definir(null); });

  ['cenaColunas', 'cenaLinhas'].forEach(function (id) {
    document.getElementById(id).addEventListener('input', function () { Mapa.atualizarMedida(); });
  });
}


/* A moldura decide se esta pessoa pode ver a tela; só então montamos. */
Layout.iniciar(function () {
  Mapa.iniciar();

  /* Outra aba mudou a campanha (ver 'plainus:externo' no layout.js). */
  /* O mesa3d.js é um módulo: chega depois desta tela desenhar. Quando
     chegar, a barra de ferramentas ganha o botão "Ver em 3D". */
  document.addEventListener('runlise:mesa3d', function () {
    if (typeof Estado !== 'undefined' && Estado && Estado.cenas && Estado.cenas.length && !Mapa.arrasto && !Mapa.pintura && !Mapa.pinturaNevoa) Mapa.render();
  });

  Layout.redesenhar = function () { if (!Mapa.arrasto && !Mapa.pintura && !Mapa.pinturaNevoa && !Mapa.areaPrevia && !Mapa.janela) Mapa.render(); };
  ligarPainel();

  /* Pedido da busca (ver Layout.aoPedir). O some() confere se a cena
     existe: o id veio do endereço, e qualquer um pode escrever um. */
  Layout.aoPedir(function (tipo, id) {
    if (tipo !== 'cena') return;
    if (!Estado.cenas.some(function (c) { return c.id === id; })) return;
    Mapa.trocarCena(id);
  });
});
