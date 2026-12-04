/* ===================================================================
   jogador-mesa.js — a mesa vista pelo jogador: cena, combate, diário
   e o rolador

   Tudo aqui desenha a partir da VISÃO (visao.js), nunca do Estado. É
   por isso que este arquivo pode mostrar a ordem de iniciativa sem
   medo: o PV dos inimigos, a CA deles e as notas do Mestre já não
   vêm na visão — não há o que esconder, porque não chegou.

   O jogador-mesa.js só desenha e rola. Quem decide a aba, escuta os
   cliques e redesenha é o jogador.js (Jogador.ligar).
   =================================================================== */

const MesaJogador = {

  /* Um chip de condição. Se ela é uma condição do livro (CONDICOES),
     o chip é um botão que abre a regra na aba Regras — "Amedrontado"
     no meio do combate e um clique para lembrar o que faz. Efeitos
     anotados pelo Mestre ("Concentrando", "Abençoado") ficam só texto. */
  chip: function (nome) {
    if (!CONDICOES[nome]) return criar('span.chip-condicao', nome);
    const botao = criar('button.chip-condicao.chip-regra', nome);
    botao.type = 'button';
    botao.dataset.acao = 'ver-regra';
    botao.dataset.tipo = 'condicoes';
    botao.dataset.nome = nome;
    botao.title = 'O que ' + nome + ' faz';
    return botao;
  },


  /* ===================================================================
     ABA MESA: a cena em jogo e a ordem de iniciativa
     =================================================================== */

  montarMesa: function (area, visao) {
    const meu = visao.meuHeroi;
    const combate = visao.combate;

    /* O aviso que mais importa na sessão inteira. */
    if (combate && combate.ativo && combate.combatentes.some(function (c) { return c.vez && c.meu; })) {
      area.appendChild(criar('div.sua-vez', [
        Icone.svg('iniciativa', 18),
        criar('span', 'É a sua vez, ' + meu.nome + '.')
      ]));
    }

    area.appendChild(this.montarCena(visao.cena, meu, combate));
    area.appendChild(this.montarCombate(combate));
  },


  /* Arrastando o próprio token agora? Enquanto sim, uma visão nova que
     chegue não redesenha a aba (jogador.js, ocupado) — senão o token
     sumiria da mão no meio do gesto. */
  arrastando: false,

  /* A medição em área (a "bola de fogo"): o botão "Marcar área" liga o
     modo — o próximo clique no mapa põe o centro — e o raio do campo
     fica guardado aqui entre um redesenho e outro. */
  modoArea: false,
  raioArea: 6,

  /* A mesa em 3D (mesa3d.js) ligada ou desligada — escolha de quem
     olha, guardada no navegador (a mesma chave do Mestre: quem gosta do
     3D gosta nas duas telas). Nasce desligada: o 2D é o plano B. */
  em3D: (function () { try { return localStorage.getItem('plainus:mapa-3d') === '1'; } catch (erro) { return false; } })(),

  montarCena: function (cena, meu, combate) {
    const cartao = criar('div.cartao', [criarComIcone('h2', 'mapa', cena ? cena.nome : 'A cena', 16)]);

    if (!cena) {
      cartao.appendChild(criar('p.dica', 'O Mestre ainda não abriu nenhuma cena.'));
      return cartao;
    }

    /* Dá para andar? Precisa ter token na cena — e, no combate, ser a
       sua vez. É a mesma regra que o servidor confere (visao.js,
       moverMeuToken); aqui ela só decide o que a tela oferece. */
    const meuToken = cena.tokens.find(function (t) { return t.meu; });
    const lutando = !!(combate && combate.ativo && combate.combatentes.some(function (c) { return c.meu; }));
    const minhaVez = lutando && combate.combatentes.some(function (c) { return c.meu && c.vez; });
    const andar = !!meuToken && (!lutando || minhaVez);

    const mapa = criar('div.mapa.mapa-jogador');
    /* O seu token aparece destacado: "você está aqui". A Névoa de
       Guerra vai por cima do que a party ainda não explorou (planta.js,
       desenharNevoa) — o que está lá dentro o servidor já não mandou. */
    /* O mapa em ladrilhos (ladrilhos.js, MESA3D.md etapa 6.4): a cena
       chega sem o endereço da imagem e com "mapa" (uma marca); o mapa
       vem pelo socket, só o que a party explorou. Sem plano B: se não
       chegar, fica escuro e a tela avisa — nunca se pede a imagem. */
    const fonte = typeof window.Ladrilhos !== 'undefined' ? Ladrilhos.daCena(cena) : null;
    this.fonteDoMapa = fonte;
    this.ouvirLadrilhos();
    const planta = Planta.desenhar(cena, { destacar: meu ? meu.nome : null, andar: andar, nevoa: 'jogador', mapa: fonte ? fonte.canvas : null });
    mapa.appendChild(planta);

    /* Ver em 3D: o botão só existe quando o mesa3d.js chegou (é um módulo,
       roda depois da página) e o navegador tem WebGL. */
    const tem3D = typeof window.Mesa3D !== 'undefined' && Mesa3D.disponivel() && typeof CATALOGO_FIGURAS !== 'undefined';
    if (tem3D) {
      const botao3D = criarBotao('mini-botao', 'ver-3d-jogador', 'olho', this.em3D ? 'Ver em 2D' : 'Ver em 3D');
      cartao.appendChild(criar('div.linha-botoes', [botao3D]));
    }
    const em3D = tem3D && this.em3D;
    if (em3D) {
      /* O SVG continua (o leitor de tela e o teclado usam), só não aparece. */
      planta.setAttribute('hidden', '');
      this.mostrar3D(mapa, cena, meuToken, andar);
    } else if (typeof window.Mesa3D !== 'undefined') {
      Mesa3D.esconder();
    }
    if (cena.visibilidade) {
      mapa.appendChild(criar('div.mapa-faixa', [criar('span.mapa-selo', cena.visibilidade)]));
    }
    cartao.appendChild(mapa);
    if (fonte) {
      const aviso = criar('p.dica.estado-do-mapa', '');
      aviso.setAttribute('role', 'status');
      cartao.appendChild(aviso);
      this.mostrarEstadoDoMapa();
    }

    let legenda = 'Quem move os tokens é o Mestre.';
    /* Tela de toque (celular): não há botão direito nem roda — a
       legenda fala dos gestos que existem lá (fase 8). */
    const toque = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (andar && em3D && toque) legenda = 'Arraste a sua figura para andar; os botões "Girar" a viram. Um dedo gira a mesa, dois aproximam e deslizam.';
    else if (andar && em3D) legenda = 'Arraste a sua figura para andar; botão direito nela gira. Arraste o fundo para girar a mesa, a roda aproxima.';
    else if (andar) legenda = 'Arraste o seu token para andar — ou clique nele e use as setas.';
    else if (em3D && toque) legenda = 'Um dedo gira a mesa, dois aproximam e deslizam.';
    else if (em3D) legenda = 'Arraste para girar a mesa, a roda aproxima, o botão direito desliza.';
    else if (meuToken) legenda = 'No combate, você anda na sua vez.';
    else if (meu) legenda = 'O Mestre ainda não pôs você no mapa.';
    cartao.appendChild(criar('p.dica.legenda-mapa-jogador', 'Cada quadrado tem 1,5 m. ' + legenda));

    cartao.appendChild(this.montarArea(cena, meuToken));

    if (andar) this.ligarAndar(planta, cena, meuToken);
    if (this.modoArea) this.ligarArea(planta, cena, mapa);
    return cartao;
  },


  /* Uma vez só: quando chegam ladrilhos, o 3D sobe a textura de novo (o
     2D já mostra o próprio canvas) e o aviso de estado se atualiza —
     sem redesenhar a aba inteira. */
  ouvirLadrilhos: function () {
    if (this.ouvindoLadrilhos || typeof window.Ladrilhos === 'undefined') return;
    this.ouvindoLadrilhos = true;
    const self = this;
    Ladrilhos.ouvir(function () {
      if (typeof window.Mesa3D !== 'undefined' && Mesa3D.mapaMudou) Mesa3D.mapaMudou();
      self.mostrarEstadoDoMapa();
    });
  },

  mostrarEstadoDoMapa: function () {
    const aviso = document.querySelector('.estado-do-mapa');
    if (!aviso) return;
    const a = typeof window.Ladrilhos !== 'undefined' ? Ladrilhos.atual : null;
    const estado = a ? a.estado : 'pronto';
    const texto = estado === 'erro' ? 'O mapa não chegou agora — tentando de novo.'
      : estado === 'incompativel' ? 'O mapa desta cena não pode ser mostrado. Avise o Mestre.'
      : estado === 'carregando' ? 'Carregando o mapa…' : '';
    if (aviso.textContent !== texto) aviso.textContent = texto;
    aviso.hidden = !texto;
  },


  /* A mesa em 3D para o jogador: as mesmas figuras do Mestre (o modelo
     já vem resolvido do servidor, visao.js), e só a SUA se arrasta —
     quando pode andar. Soltar manda a mesma ação de sempre
     (moverMeuToken), que o servidor confere: parede, casa ocupada, vez. */
  mostrar3D: function (mapa, cena, meuToken, andar) {
    const self = this;
    const figuras = cena.tokens.map(function (t) {
      const figura = CATALOGO_FIGURAS.porId(t.modelo) || CATALOGO_FIGURAS.porId(t.tipo === 'heroi' ? 'guerreiro' : 'esqueleto');
      const tamanho = t.tamanho || 'medio';
      return {
        id: t.id, nome: t.nome, tipo: t.tipo, col: t.col, lin: t.lin,
        modelo: figura.id, arquivo: figura.arquivo,
        escala: CATALOGO_FIGURAS.escala(figura.id, tamanho),
        celulas: CATALOGO_FIGURAS.tamanhos[tamanho].celulas,
        direcao: t.direcao || 0,
        /* "Você está aqui": a sua figura sempre com o anel aceso. */
        selecionada: !!t.meu
      };
    });
    Mesa3D.mostrar(mapa, cena, {
      grade: true,
      /* A câmera começa de cima, como o mapa 2D (ao abrir e em cena
         nova); depois o jogador gira e inclina à vontade. */
      inicio: 'deCima',
      /* A Névoa de Guerra na mesa 3D: os mesmos dados do 2D
         (cena.nevoa da visão), desenhados pelo mesa3d.js. */
      nevoa: true,
      /* O mapa em ladrilhos: o MESMO canvas do 2D vira a textura. */
      mapa: this.fonteDoMapa,
      /* As áreas da VISÃO, como o 2D as desenha: o servidor já tirou as
         do Mestre com o centro na névoa; "minha" já vem marcada. */
      areas: cena.areas || [],
      figuras: figuras,
      podeMover: andar,
      podeArrastar: function (id) { return !!meuToken && id === meuToken.id; },
      selecionada: meuToken ? meuToken.id : null,
      aoPegar: function () { self.arrastando = true; },
      aoSoltar: function () { self.arrastando = false; },
      aoSelecionar: function () { /* clicar na própria figura não muda nada */ },
      aoMover: function (id, col, lin) {
        enviarMeuToken(col, lin);
        Jogador.render();
      },
      aoGirar: function (id, passo) {
        Conexao.acaoJogador('virarMinhaFigura', { passo: passo });
      },
      aoPerder: function () { self.em3D = false; Jogador.render(); }
    });
  },

  /* O raio digitado, conferido: de 1,5 em 1,5 m, dentro dos limites
     (os mesmos do servidor — RAIO_AREA, no modelo.js). */
  lerRaio: function (valor) {
    const n = Number(valor);
    if (!Number.isFinite(n)) return this.raioArea;
    return Math.min(RAIO_AREA[1], Math.max(RAIO_AREA[0], Math.round(n / 1.5) * 1.5));
  },


  /* Embaixo do mapa: o raio, os botões e, em texto, as áreas que estão
     no mapa — o que o desenho mostra, para quem não vê o desenho. */
  montarArea: function (cena, meuToken) {
    const self = this;
    const areas = cena.areas || [];
    const minha = areas.find(function (a) { return a.minha; });

    const campo = criar('div.campo-form.campo-raio');
    const rotulo = criar('label', 'Raio (m)');
    rotulo.htmlFor = 'raioMinhaArea';
    const entrada = document.createElement('input');
    entrada.type = 'number';
    entrada.id = 'raioMinhaArea';
    entrada.min = String(RAIO_AREA[0]);
    entrada.max = String(RAIO_AREA[1]);
    entrada.step = '1.5';
    entrada.value = String(this.raioArea);
    entrada.addEventListener('input', function () { self.raioArea = self.lerRaio(entrada.value); });
    campo.appendChild(rotulo);
    campo.appendChild(entrada);

    const marcar = criarBotao('mini-botao' + (this.modoArea ? '.ligado' : ''), 'marcar-area', 'magia', 'Marcar área');
    marcar.setAttribute('aria-pressed', this.modoArea ? 'true' : 'false');
    const linha = criar('div.linha-area', [campo, marcar]);
    if (meuToken) linha.appendChild(criarBotao('mini-botao', 'area-no-token', 'escudo', 'No meu personagem'));
    if (minha) linha.appendChild(criarBotao('mini-botao', 'apagar-minha-area', 'remover', 'Apagar a minha'));

    const bloco = criar('div.bloco-area', [linha]);
    if (this.modoArea) {
      bloco.appendChild(criar('p.dica', 'Clique no mapa para pôr o centro — ou clique e arraste para escolher o raio. Bola de Fogo: 6 m.'));
    }
    if (areas.length) {
      bloco.appendChild(criar('p.dica', 'No mapa: ' + areas.map(function (a) {
        return a.nome + ' · ' + String(a.raio).replace('.', ',') + ' m (' + casasDaArea(a, cena).length + ' casas)';
      }).join('; ') + '.'));
    }
    return bloco;
  },


  /* Com o modo ligado, o mapa inteiro recebe o clique: apertar põe o
     centro (de meia em meia casa — na linha da grade ou no meio dela),
     arrastar escolhe o raio, soltar manda para o servidor. Durante o
     gesto só a camada das áreas se redesenha (Planta.desenharAreas),
     como o token, que só se move. */
  ligarArea: function (svg, cena, mapa) {
    const self = this;
    let previa = null;
    mapa.classList.add('marcando-area');

    function ponto(evento) {
      const p = svg.createSVGPoint();
      p.x = evento.clientX;
      p.y = evento.clientY;
      const matriz = svg.getScreenCTM();
      return matriz ? p.matrixTransform(matriz.inverse()) : { x: 0, y: 0 };
    }

    function redesenhar() {
      const comPrevia = Object.assign({}, cena, {
        areas: (cena.areas || []).filter(function (a) { return !a.minha; }).concat([previa])
      });
      const velha = svg.querySelector('.areas-planta');
      const nova = Planta.desenharAreas(comPrevia);
      if (velha) velha.replaceWith(nova);
    }

    svg.addEventListener('pointerdown', function (evento) {
      if (evento.button !== 0) return;
      evento.preventDefault();
      const p = ponto(evento);
      previa = { x: Math.round(p.x / CELULA * 2) / 2, y: Math.round(p.y / CELULA * 2) / 2, raio: self.raioArea, nome: (Conexao.visao.meuHeroi || {}).nome || '', minha: true };
      self.arrastando = true;
      try { svg.setPointerCapture(evento.pointerId); } catch (erro) { /* segue sem captura */ }
      redesenhar();
    });

    svg.addEventListener('pointermove', function (evento) {
      if (!previa) return;
      if (evento.buttons === 0) { soltar(); return; }
      const p = ponto(evento);
      const metros = Math.hypot(p.x - previa.x * CELULA, p.y - previa.y * CELULA) / CELULA * METROS_POR_CELULA;
      if (metros < METROS_POR_CELULA) return;
      const raio = self.lerRaio(metros);
      if (raio === previa.raio) return;
      previa.raio = raio;
      self.raioArea = raio;
      redesenhar();
    });

    function soltar() {
      if (!previa) return;
      const fim = previa;
      previa = null;
      self.arrastando = false;
      self.modoArea = false;
      enviarMinhaArea(fim.x, fim.y, fim.raio);
      Jogador.render();
    }
    svg.addEventListener('pointerup', soltar);
    svg.addEventListener('pointercancel', soltar);
    svg.addEventListener('lostpointercapture', soltar);
  },


  /* O próprio token, pela mão ou pelo teclado. Mesma conta do mapas.js
     do Mestre: o ponto da tela vira ponto do SVG (getScreenCTM, porque
     o mapa está escalado) e o ponto vira célula. Durante o arrasto só o
     grupo do token se move; ao soltar, a casa vai para o servidor
     (enviarMeuToken), que confere parede, casa ocupada e a vez. */
  ligarAndar: function (svg, cena, token) {
    const self = this;
    const grupo = svg.querySelector('.token-meu');
    if (!grupo) return;
    let arrasto = null;

    function ponto(evento) {
      const p = svg.createSVGPoint();
      p.x = evento.clientX;
      p.y = evento.clientY;
      const matriz = svg.getScreenCTM();
      return matriz ? p.matrixTransform(matriz.inverse()) : { x: 0, y: 0 };
    }

    function andarPara(col, lin) {
      col = Math.max(0, Math.min(cena.colunas - 1, col));
      lin = Math.max(0, Math.min(cena.linhas - 1, lin));
      if (col === token.col && lin === token.lin) return false;
      enviarMeuToken(col, lin);
      return true;
    }

    grupo.addEventListener('pointerdown', function (evento) {
      /* Marcando área, o clique no token é o centro da área (ligarArea). */
      if (evento.button !== 0 || self.modoArea) return;
      evento.preventDefault();
      grupo.focus();
      arrasto = { inicio: ponto(evento), moveu: false };
      self.arrastando = true;
      grupo.classList.add('pegando');
      /* Sem a captura, um movimento rápido escapa do token (ver mapas.js). */
      try { grupo.setPointerCapture(evento.pointerId); } catch (erro) { /* segue sem captura */ }
    });

    grupo.addEventListener('pointermove', function (evento) {
      if (!arrasto) return;
      /* O botão já foi solto, fora do token (o pointerup não chegou
         aqui): o gesto acabou. Sem isto o token ficaria "na mão" — e a
         aba pararia de receber as novidades (ver arrastando). */
      if (evento.buttons === 0) { soltar(); return; }
      const p = ponto(evento);
      arrasto.dx = p.x - arrasto.inicio.x;
      arrasto.dy = p.y - arrasto.inicio.y;
      arrasto.moveu = true;
      grupo.setAttribute('transform', 'translate(' + arrasto.dx + ',' + arrasto.dy + ')');
    });

    /* Soltou: encaixa na casa onde caiu o CENTRO do token. Redesenha
       sempre — mesmo num clique sem arrastar —, porque o que chegou do
       servidor durante o gesto esperou por ele (como no mapas.js). */
    function soltar() {
      if (!arrasto) return;
      const fim = arrasto;
      arrasto = null;
      self.arrastando = false;
      if (fim.moveu) {
        andarPara(Math.floor((token.col * CELULA + CELULA / 2 + fim.dx) / CELULA),
          Math.floor((token.lin * CELULA + CELULA / 2 + fim.dy) / CELULA));
      }
      Jogador.render();
    }
    grupo.addEventListener('pointerup', soltar);
    grupo.addEventListener('pointercancel', soltar);
    /* O navegador soltou a captura por conta própria (a aba perdeu o
       foco, por exemplo): o gesto acabou também. */
    grupo.addEventListener('lostpointercapture', soltar);

    /* As setas andam uma casa. O foco volta ao token depois do redesenho
       (jogador.js, render) — dá para andar várias casas seguidas. */
    grupo.addEventListener('keydown', function (evento) {
      const passo = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[evento.key];
      if (!passo) return;
      evento.preventDefault();
      if (andarPara(token.col + passo[0], token.lin + passo[1])) Jogador.render();
    });
  },


  montarCombate: function (combate) {
    /* O liga/desliga do aviso da vez mora aqui, junto do combate. */
    const ligado = AvisoVez.ligado();
    const aviso = criarBotao('mini-botao' + (ligado ? '.ligado' : ''), 'alternar-aviso-vez', 'sino',
      ligado ? 'Aviso da vez ligado' : 'Aviso da vez desligado');
    aviso.setAttribute('aria-pressed', ligado ? 'true' : 'false');
    aviso.title = 'Toca um sino (e avisa o sistema, se você permitir) quando chegar a sua vez';
    const cartao = criar('div.cartao', [criar('div.titulo-coluna', [criarComIcone('h2', 'ampulheta', 'Ordem de iniciativa', 16), aviso])]);

    if (!combate) {
      cartao.appendChild(criar('p.dica', 'Nenhum combate agora.'));
      return cartao;
    }

    cartao.appendChild(criar('div.sub.cabeca-combate-jogador',
      (combate.ativo ? 'Rodada ' + combate.rodada : 'Combate encerrado')
      + (combate.encontro ? ' · ' + combate.encontro : '')));

    const lista = criar('div.iniciativa-jogador');

    combate.combatentes.forEach(function (c) {
      const classes = '.linha-jogador'
        + (c.vez ? '.vez' : '') + (c.agiu && !c.vez ? '.agiu' : '')
        + (c.tipo === 'inimigo' ? '.inimigo' : '') + (c.meu ? '.meu' : '')
        + (c.caido ? '.caido' : '');

      /* Aliado: o PV de verdade, com a barra. Inimigo: só a palavra
         ("Sangrando") — é tudo o que a visão manda. */
      let vida;
      if (c.tipo === 'heroi') {
        const proporcao = c.pvMax ? Math.max(0, c.pv / c.pvMax) : 0;
        const faixa = proporcao > .6 ? '' : (proporcao > .3 ? '.media' : '.baixa');
        const preenchimento = criar('div.preenchimento' + faixa);
        preenchimento.style.width = (proporcao * 100) + '%';
        vida = criar('div.vida-jogador', [
          criar('span.numeros', c.pv + ' / ' + c.pvMax + ' PV'),
          criar('div.barra', preenchimento)
        ]);
      } else {
        vida = criar('span.pilula' + (c.caido ? '' : '.perigo'), c.vida);
      }

      const nome = criar('div.nome', c.nome);
      if (c.meu) nome.appendChild(criar('span.pilula.azul', 'Você'));
      if (c.vez) nome.appendChild(criar('span.pilula.azul', 'Vez'));

      const condicoes = c.condicoes.length
        ? criar('div.condicoes-jogador', c.condicoes.map(function (cond) { return MesaJogador.chip(cond); }))
        : null;

      lista.appendChild(criar('div' + classes, [
        criar('div.ordem-numero', String(c.iniciativa)),
        criar('div.quem', [nome, condicoes]),
        vida
      ]));
    });

    cartao.appendChild(lista);
    return cartao;
  },


  /* ===================================================================
     ABA DIÁRIO: o que a party viveu e sabe
     =================================================================== */

  montarDiario: function (area, visao) {
    /* Sessões */
    const sessoes = criar('div.cartao', [criarComIcone('h2', 'diario', 'Sessões', 16)]);
    if (!visao.diario.length) {
      sessoes.appendChild(criar('p.dica', 'Nenhuma sessão registrada ainda.'));
    }
    visao.diario.forEach(function (d) {
      const cabeca = criar('div.cabeca-sessao-jogador', [
        criar('span.numero-sessao', 'Sessão ' + d.sessao),
        criar('span.titulo', d.titulo || 'Sem título')
      ]);
      if (d.emAberto) cabeca.appendChild(criar('span.pilula.azul', 'Em andamento'));
      sessoes.appendChild(criar('div.sessao-jogador', [
        cabeca,
        d.resumo ? criar('p', d.resumo) : criar('p.dica', 'O Mestre ainda não escreveu o resumo.')
      ]));
    });
    area.appendChild(sessoes);

    /* Segredos que já vieram à tona */
    const segredos = criar('div.cartao', [criarComIcone('h2', 'olho', 'O que já se descobriu', 16)]);
    if (!visao.segredos.length) {
      segredos.appendChild(criar('p.dica', 'Nada revelado ainda.'));
    }
    visao.segredos.forEach(function (s) {
      segredos.appendChild(criar('div.sessao-jogador', [
        criar('div.cabeca-sessao-jogador', [
          criar('span.titulo', s.titulo),
          s.reveladoEm ? criar('span.pilula', 'Sessão ' + s.reveladoEm) : null
        ]),
        criar('p', s.texto)
      ]));
    });
    area.appendChild(segredos);

    /* Gente que a party conheceu */
    const pessoas = criar('div.cartao', [criarComIcone('h2', 'npcs', 'Pessoas que vocês conhecem', 16)]);
    if (!visao.conhecidos.length) {
      pessoas.appendChild(criar('p.dica', 'Ninguém ainda.'));
    }
    visao.conhecidos.forEach(function (n) {
      pessoas.appendChild(criar('div.companheiro' + (n.morto ? '.morto' : ''), [
        criar('span.inicial-npc', n.nome.charAt(0)),
        criar('div', [
          criar('div.nome', n.morto ? n.nome + ' (morto)' : n.nome),
          criar('div.sub', [n.papel, n.local].filter(Boolean).join(' · ')),
          n.aparencia ? criar('div.sub', n.aparencia) : null
        ])
      ]));
    });
    area.appendChild(pessoas);
  }
};


/* ===================================================================
   O ROLADOR DO JOGADOR

   Dois jeitos de rolar:
     - clicar num dado do cartão (d4 a d100);
     - clicar na ficha: uma perícia, um atributo, uma salvaguarda ou a
       iniciativa rola d20 + o bônus que a ficha calculou.

   Vantagem e desvantagem valem para o d20: rola dois e fica com o
   maior (ou o menor). O 20 e o 1 NATURAIS — o número no dado, não o
   total — ganham destaque.

   QUEM ROLA É O SERVIDOR (visao.js, a ação 'rolagem'). Daqui vai só o
   pedido — que dado, qual bônus — por enviarRolagem(); o que volta são
   os dados que caíram, já gravados no registro da mesa. A animação
   encena esse resultado: ela nunca decide nada.
   =================================================================== */

const RoladorJogador = {

  modo: 'normal',       /* 'vantagem' | 'normal' | 'desvantagem' */
  cd: null,             /* a CD (ou CA do alvo) digitada no cartão — estado de vista */


  montar: function (area, visao) {
    const self = this;
    const cartao = criar('div.cartao.rolador-jogador');

    const modos = criar('div.modos-rolagem');
    [['vantagem', '+V', 'Vantagem'], ['normal', 'N', 'Normal'], ['desvantagem', '−D', 'Desvantagem']].forEach(function (trio) {
      const botao = criar('button.modo' + (self.modo === trio[0] ? '.ativo' : ''), trio[1]);
      botao.type = 'button';
      botao.dataset.acao = 'modo-rolagem';
      botao.dataset.modo = trio[0];
      botao.title = trio[2] + ' (vale para o d20)';
      botao.setAttribute('aria-pressed', self.modo === trio[0] ? 'true' : 'false');
      modos.appendChild(botao);
    });

    cartao.appendChild(criar('div.titulo-coluna', [criarComIcone('h2', 'dados', 'Dados', 16), modos]));

    const grade = criar('div.grade-dados-jogador');
    [4, 6, 8, 10, 12, 20, 100].forEach(function (faces) {
      const botao = criar('button.dado' + (faces === 20 ? '.principal' : ''), faces === 100 ? 'd%' : 'd' + faces);
      botao.type = 'button';
      botao.dataset.acao = 'rolar-dado';
      botao.dataset.faces = faces;
      grade.appendChild(botao);
    });
    cartao.appendChild(grade);

    /* A CD do teste (ou a CA do alvo, num ataque), quando o Mestre diz
       em voz alta: com ela, a animação mostra SUCESSO ou FALHA. Vale
       para as próximas rolagens até ser apagada. */
    const cd = document.createElement('input');
    cd.type = 'number';
    cd.id = 'cdTeste';
    cd.min = 1;
    cd.max = 40;
    cd.placeholder = '—';
    if (this.cd) cd.value = this.cd;
    cd.setAttribute('aria-label', 'CD do teste ou CA do alvo');

    const animacao = criarBotao('mini-botao' + (Dados3D.ativa() ? '.ligado' : ''), 'alternar-animacao', 'dados',
      Dados3D.ativa() ? 'Animação ligada' : 'Animação desligada');
    animacao.setAttribute('aria-pressed', Dados3D.ativa() ? 'true' : 'false');

    cartao.appendChild(criar('div.opcoes-rolagem', [
      criar('label.campo-cd', [criar('span', 'CD / CA'), cd]),
      animacao
    ]));
    cartao.appendChild(criar('p.dica', 'Na ficha, clique numa perícia, atributo ou salvaguarda para rolar o teste.'));

    /* O registro da mesa: as rolagens de todos. */
    const registro = criar('div.registro-rolagens');
    if (!visao.rolagensMesa.length) registro.appendChild(criar('p.dica', 'Ninguém rolou nada ainda.'));
    visao.rolagensMesa.slice(0, 8).forEach(function (r) {
      registro.appendChild(criar('div.rolagem-mesa' + (r.marca ? '.' + r.marca : ''), [
        criar('div', [
          criar('div.quem', (r.personagem || r.autor) + ' — ' + r.texto),
          criar('div.formula', r.formula)
        ]),
        criar('div.total', String(r.total))
      ]));
    });
    cartao.appendChild(criar('div.titulo-grupo', 'Rolagens da mesa'));
    cartao.appendChild(registro);

    area.appendChild(cartao);
  },


  /* A cena da animação de um teste de d20 (dados3d.js). */
  cenaTeste: function (texto, rolagem, bonus, formula, marca) {
    return {
      modo: 'teste', faces: 20, texto: texto,
      valores: rolagem.valores, escolhido: rolagem.escolhido,
      bonus: bonus, total: rolagem.dado + bonus, cd: this.cd,
      formula: formula, marca: marca
    };
  },


  /* Os três pedidos. Devolvem a Promise de pedir(). */
  rolarTeste: function (texto, bonus, opcoes) {
    return this.pedir({ tipo: 'teste', texto: texto, bonus: bonus, ataque: !!(opcoes && opcoes.ataque) }, opcoes);
  },

  rolarDado: function (faces) {
    return this.pedir({ tipo: 'dado', faces: faces, texto: faces === 100 ? 'd%' : 'd' + faces });
  },

  rolarDano: function (texto, expressao, critico) {
    return this.pedir({ tipo: 'dano', texto: texto, faces: expressao.faces, quantos: expressao.quantos, bonus: expressao.extra, critico: !!critico });
  },


  /* Pede ao servidor e mostra o que ele rolou. opcoes.antes(r) roda
     antes de redesenhar (o ataque marca o crítico ali, para o botão de
     dano já nascer marcado); opcoes.ataque vai para a animação.
     Devolve uma Promise com a rolagem, ou null se o servidor recusou. */
  pedir: function (pedido, opcoes) {
    const self = this;
    return enviarRolagem(Jogador.sessao, Object.assign({ modo: this.modo }, pedido)).then(function (r) {
      if (!r) return null;
      if (opcoes && opcoes.antes) opcoes.antes(r);
      self.mostrar(r, opcoes && opcoes.ataque);
      return r;
    });
  },


  /* Mostra o resultado: com a animação (dados3d.js), ou com o recado,
     se ela estiver desligada. O d20 cai em 3D; os outros, na bandeja. */
  mostrar: function (r, ataque) {
    Jogador.render();
    const cena = r.faces === 20 && r.tipo !== 'dano'
      ? Object.assign(this.cenaTeste(r.texto, { valores: r.valores, escolhido: r.escolhido, dado: r.natural }, r.bonus, r.formula, r.marca), ataque ? { ataque: true } : {})
      : { modo: 'dano', faces: r.faces, valores: r.valores, texto: r.texto, total: r.total, formula: r.formula, marca: r.marca };
    if (Dados3D.mostrar(cena)) return;

    const natural = r.faces === 20 && r.tipo !== 'dano';
    const destaque = natural && r.marca === 'critico' ? ' — 20 natural!' : (natural && r.marca === 'falha' ? ' — 1 natural.' : '');
    Layout.recado(r.texto + ': ' + r.total + '  (' + r.formula + ')' + destaque, r.marca === 'falha');
  }
};


/* ===================================================================
   AvisoVez — o sino quando chega a SUA vez no combate

   O Mestre passa o turno; o jogador está no Discord, ou lendo a aba
   de Regras. Um sino curto (feito na hora com WebAudio, sem arquivo de
   som) e, se a aba estiver escondida e a pessoa tiver permitido, uma
   notificação do sistema. Quem decide QUANDO é o jogador.js
   (vigiarMesa), que percebe a passagem de "não é minha vez" para "é".

   Vem ligado: é o aviso que mais importa numa sessão. Desliga no botão
   do cartão "Ordem de iniciativa", e a escolha fica neste navegador.

   A notificação do sistema pode não existir aqui: aberto por duplo
   clique (file://), o navegador costuma recusar a permissão. Aí sobra
   o sino e o título da aba — e tudo bem.
   =================================================================== */

const AvisoVez = {

  CHAVE: 'plainus:aviso-vez',

  ligado: function () {
    try { return localStorage.getItem(this.CHAVE) !== 'desligado'; } catch (erro) { return true; }
  },

  alternar: function () {
    const novo = !this.ligado();
    try { localStorage.setItem(this.CHAVE, novo ? 'ligado' : 'desligado'); } catch (erro) { /* fica só nesta visita */ }
    if (novo) this.pedirPermissao();
    return novo;
  },

  /* Só pergunta quando a pessoa LIGA o aviso — nunca ao abrir a página,
     que é o jeito certo de ter a permissão negada para sempre. */
  pedirPermissao: function () {
    try {
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    } catch (erro) { /* sem notificação; o sino basta */ }
  },

  tocar: function (nome) {
    if (!this.ligado()) return;
    this.sino();
    try {
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        /* tag: um aviso novo SUBSTITUI o anterior, em vez de empilhar. */
        new Notification('Sua vez!', { body: 'É a vez de ' + nome + ' no combate.', tag: 'plainus-vez' });
      }
    } catch (erro) { /* idem */ }
  },

  /* Duas notas de sino, uma quinta acima da outra: chama a atenção sem
     soar como alarme. Cada nota é uma senoide com um harmônico, que
     começa forte e se apaga devagar. */
  sino: function () {
    try {
      const Contexto = window.AudioContext || window.webkitAudioContext;
      if (!Contexto) return;
      if (!this.audio) this.audio = new Contexto();
      const ctx = this.audio;
      if (ctx.state === 'suspended') ctx.resume();
      const agora = ctx.currentTime;

      [[659.25, 0], [987.77, 0.16]].forEach(function (par) {
        [1, 2.01].forEach(function (multiplo, i) {
          const osc = ctx.createOscillator();
          const ganho = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = par[0] * multiplo;
          const inicio = agora + par[1];
          const pico = i === 0 ? 0.12 : 0.03;
          ganho.gain.setValueAtTime(0.0001, inicio);
          ganho.gain.exponentialRampToValueAtTime(pico, inicio + 0.012);
          ganho.gain.exponentialRampToValueAtTime(0.0001, inicio + 1.3);
          osc.connect(ganho);
          ganho.connect(ctx.destination);
          osc.start(inicio);
          osc.stop(inicio + 1.35);
        });
      });
    } catch (erro) { /* sem som; o título da aba ainda avisa */ }
  }
};
