/* ===================================================================
   mesa3d.js — a mesa em 3D (ver MESA3D.md)
     fase 2: a mesa, a folha, a grade, as paredes, a câmera livre
     fase 3: a folha no lugar que a calibração diz (quadroDaImagem)
     fase 5: as FIGURAS — as miniaturas em pé sobre bases, selecionar,
             arrastar (encaixando na célula) e girar

   A IDEIA
   Uma cena é uma mesa física. O tampo é de ardósia; sobre ele, a folha
   do mapa (a imagem da cena, ou pedra escura quando não há imagem); a
   grade desenhada sobre a folha; as paredes pintadas no 2D erguidas
   como blocos; as figuras em pé, cada uma na sua célula, com uma base
   de anel azul (grupo) ou vermelho (inimigo). A câmera é a cabeça de
   quem olha a mesa: gira, inclina, aproxima e desliza.

   AS UNIDADES
   1 célula = 1 unidade do 3D. A coluna vira X, a linha vira Z (o
   "para baixo" do mapa 2D é o "para a frente" da mesa), e Y é a
   altura. O canto da célula (0, 0) é a origem — exatamente como o SVG
   do 2D, só que deitado.

   DESENHA SÓ QUANDO ALGO MUDA
   Um jogo 3D redesenha 60 vezes por segundo. Uma mesa não precisa: ela
   só muda quando a câmera se mexe, a cena muda ou uma figura chega.
   Cada mudança pede UM quadro; com a câmera parada nada é desenhado.

   QUEM MANDA É O 2D
   Este arquivo não conhece o Estado nem as ações. O mapas.js lhe dá a
   cena e as figuras já resolvidas (qual modelo, qual tamanho) e três
   funções: aoSelecionar(id), aoMover(id, col, lin) e aoGirar(id, passo).
   Arrastar uma figura aqui termina na MESMA ação moverToken de sempre,
   conferida pelo servidor e espalhada para a mesa — o 3D é só outro
   jeito de desenhar e de mexer nos mesmos dados.

   ESTE ARQUIVO É UM MÓDULO (<script type="module">): só assim ele
   importa o Three.js e os extras de vendor/three/. O mapas.js, que é
   script comum, fala com ele por window.Mesa3D.
   =================================================================== */

import * as THREE from './vendor/three/three.module.min.js';
import { OrbitControls } from './vendor/three/OrbitControls.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';

/* As medidas da mesa, em células. */
const MARGEM_TAMPO = 3;          /* quanto o tampo sobra em volta da folha */
const ESPESSURA_TAMPO = 0.35;
const ALTURA_PAREDE = 1.4;       /* ~2,1 m: mais alta que uma figura média */
const INCLINACAO_INICIAL = 52;   /* graus a partir da vertical: "sentado à mesa" */
const ALTURA_BASE = 0.06;

/* As cores da identidade (DESIGN.md): ardósia e pedra, e o azul arcano;
   o vermelho é cor de ESTADO (inimigo), como no 2D. */
const COR_TAMPO = 0x1b1e24;
const COR_FOLHA_SEM_IMAGEM = 0x0e1116;
/* Grafite mais claro que o tampo (fase 8): com o mesmo tom, a parede
   sumia na mesa e a sala perdia o volume. */
const COR_PAREDE = 0x3b404a;
const COR_BASE = 0x15171c;
const COR_AZUL = 0x4d8dff;
const COR_PERIGO = 0xc2413f;
const COR_FUNDO = 0x08090b;
/* A Névoa de Guerra: a mesma cor da névoa do 2D (planta.js), e um
   bloco baixo — da folha até um fio acima da grade. */
const COR_NEVOA = 0x0a0c10;
const ALTURA_NEVOA = 0.03;

const MENOS_MOVIMENTO = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');


const Mesa3D = {

  /* --- o que fica montado entre um desenho e outro --- */
  renderer: null,
  cena3d: null,
  camera: null,
  controles: null,
  canvas: null,
  caixa: null,             /* o elemento onde o <canvas> mora (o quadro do mapa) */
  observador: null,        /* ResizeObserver: a caixa mudou de tamanho */
  botoes: null,            /* "De cima" e "Enquadrar" */

  /* --- as peças da cena --- */
  tampo: null,
  folha: null,
  grade: null,
  paredes: null,           /* InstancedMesh */
  nevoa: null,             /* InstancedMesh: os blocos da Névoa de Guerra (só com opcoes.nevoa) */
  chaveNevoa: '',
  nevoaInfo: { ligada: false, escondidas: 0, blocos: 0, margem: false },
  luzes: null,
  texturas: new Map(),     /* url → THREE.Texture, para não baixar duas vezes */

  /* --- as figuras --- */
  figuras: new Map(),      /* id do token → { grupo, modelo, tamanho, tipo, nome, selecionada } */
  arquivos: new Map(),     /* arquivo .glb → Promise<ArrayBuffer> (baixado uma vez) */
  carregador: null,        /* GLTFLoader */
  grupoFiguras: null,
  selecionada: null,       /* id do token selecionado */
  arrasto: null,           /* { id, col, lin, deslocou } enquanto se arrasta */
  opcoes: {},

  /* --- o que está desenhado --- */
  cenaId: null,
  colunas: 0,
  linhas: 0,
  chaveQuadro: '',
  imagemAtual: null,
  canvasMapa: null,        /* o mapa em ladrilhos do jogador (ladrilhos.js) */
  texturaMapa: null,
  tamanhoMapa: null,
  quadroPedido: false,
  rodando: false,
  medida: false,           /* a caixa já tem largura (está na página)? */
  enquadrarPendente: false,
  perdeu: null,            /* o que fazer se o navegador derrubar o 3D */


  /* ===================================================================
     TEM 3D? — a mesma pergunta do dados3d.js
     =================================================================== */
  disponivel: function () {
    if (this._disponivel !== undefined) return this._disponivel;
    let ok = false;
    try {
      const teste = document.createElement('canvas');
      ok = !!(teste.getContext('webgl2') || teste.getContext('webgl'));
    } catch (erro) { ok = false; }
    this._disponivel = ok;
    return ok;
  },


  /* ===================================================================
     MOSTRAR — monta na primeira vez, atualiza nas seguintes

     mostrar(caixa, cena, opcoes)
       grade          true/false: a grade à vista
       areas          as áreas a desenhar, já como a tela as vê:
                      { id, x, y, raio, nome, minha } (x, y em células,
                      raio em metros). O jogador passa as da VISÃO (o
                      servidor já tirou as que ele não pode ver); o
                      Mestre, as da cena. Sem ela, nenhuma.
       inicio         'deCima': a câmera começa de cima (ao abrir a mesa e
                      a cada cena nova) — o jogador. Sem ela, "Enquadrar"
                      só na cena nova — o Mestre, como sempre foi.
       figuras        a lista de figuras já resolvidas (mapas.js):
                      { id, nome, tipo, col, lin, modelo, arquivo, escala,
                        celulas, direcao, selecionada }
       podeMover      true: dá para arrastar e girar (o Mestre)
       podeArrastar   fn(id) → true/false: QUAL figura (o jogador: só a
                      dele, e só quando pode andar). Sem ela, todas.
       aoPegar        fn(): começou um arrasto (o jogador avisa a tela
                      para não redesenhar no meio do gesto)
       aoSoltar       fn(): terminou
       aoSelecionar   fn(id ou null)
       aoMover        fn(id, col, lin)
       aoGirar        fn(id, +1/-1)
       aoPerder       fn(): o 3D caiu, volte ao 2D
       apontar        { aoComecar(p), aoMover(p), aoSoltar(p ou null) }:
                      o botão esquerdo aponta pontos da mesa (p = { x, z,
                      figura } em células) em vez de girar a câmera ou
                      pegar figuras — a ferramenta Área do Mestre.
     =================================================================== */
  mostrar: function (caixa, cena, opcoes) {
    if (!this.disponivel()) return false;
    this.opcoes = opcoes || {};
    this.perdeu = this.opcoes.aoPerder || null;

    /* A mesa estava escondida (a tela estava no 2D): reabrir é "abrir". */
    const reaberta = !!this.renderer && this.canvas.hidden;
    if (!this.renderer) this.montar(caixa);
    if (this.caixa !== caixa) {
      this.caixa = caixa;
      caixa.appendChild(this.canvas);
      caixa.appendChild(this.botoes);
      this.observarTamanho();
    }
    this.canvas.hidden = false;
    this.botoes.hidden = false;
    /* A ferramenta de apontar saiu no meio de um gesto (trocou de
       ferramenta, de cena): o gesto acaba, a câmera volta. */
    if (!this.opcoes.apontar && this.apontando && this.terminarApontar) this.terminarApontar();
    this.canvas.style.cursor = this.opcoes.apontar ? 'crosshair' : '';

    const trocouDeCena = cena.id !== this.cenaId;
    this.atualizar(cena, this.opcoes);
    this.ajustarTamanho();
    /* Cena nova na mesa: a câmera enquadra. Na mesma cena, quem olha
       continua olhando de onde estava — redesenhar não "puxa" a câmera.
       Com opcoes.inicio === 'deCima' (o jogador, MESA3D.md etapa A), a
       câmera começa DE CIMA, como o mapa 2D — ao abrir a mesa e a cada
       cena nova; depois gira e inclina livre, com os mesmos limites. O
       botão "Enquadrar" continua valendo para os dois (fase 8).
       Se a caixa ainda não está na página (a aba do jogador monta o
       quadro antes de pendurá-lo), ela tem largura 0 e a conta daria
       uma câmera longe demais: a vista de cima e o enquadrar esperam a
       caixa ter tamanho (ajustarTamanho, chamado pelo ResizeObserver). */
    if (this.opcoes.inicio === 'deCima') {
      if (trocouDeCena || reaberta) {
        this.comecarDeCima();
        this.deCimaPendente = !(this.caixa.clientWidth > 0);
      }
    } else if (trocouDeCena) {
      if (this.medida) this.enquadrar(); else this.enquadrarPendente = true;
    }
    this.pedirQuadro();
    return true;
  },


  esconder: function () {
    if (!this.renderer) return;
    this.canvas.hidden = true;
    this.botoes.hidden = true;
  },


  /* ===================================================================
     MONTAR — uma vez só. Criar um contexto WebGL a cada redesenho
     vazaria memória da placa de vídeo (o dados3d.js tem o mesmo cuidado).
     =================================================================== */
  montar: function (caixa) {
    const self = this;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    /* No máximo 2x: em tela 3x o custo triplica e ninguém vê diferença. */
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(COR_FUNDO, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    /* ACES: o mesmo "filme" dos jogos — as luzes fortes não estouram em
       branco, escurecem com graça. É o que dá o ar de mesa real. */
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    /* Recorte por planos: só quem pede (as áreas, que não passam da
       borda da grade, como no 2D). O resto da mesa não muda. */
    this.renderer.localClippingEnabled = true;

    this.canvas = this.renderer.domElement;
    this.canvas.className = 'mesa-3d';
    this.canvas.setAttribute('role', 'img');
    this.canvas.addEventListener('webglcontextlost', function (evento) {
      evento.preventDefault();
      if (self.perdeu) self.perdeu();
    });

    this.cena3d = new THREE.Scene();
    this.cena3d.background = new THREE.Color(COR_FUNDO);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);

    /* A câmera: OrbitControls — gira em volta de um ponto (o alvo), com
       o botão esquerdo; aproxima com a roda (ou pinça); desliza com o
       botão direito (ou dois dedos). zoomToCursor: a roda aproxima o
       ponto sob o mouse, não o centro — é como se inclinar sobre a mesa. */
    this.controles = new OrbitControls(this.camera, this.canvas);
    /* "Reduzir movimento" (do sistema): a câmera para onde o dedo parou,
       sem o deslizar de inércia. Se a pessoa mudar a preferência com a
       página aberta, vale na hora. */
    this.controles.enableDamping = !(MENOS_MOVIMENTO && MENOS_MOVIMENTO.matches);
    if (MENOS_MOVIMENTO && MENOS_MOVIMENTO.addEventListener) {
      MENOS_MOVIMENTO.addEventListener('change', function () { self.controles.enableDamping = !MENOS_MOVIMENTO.matches; });
    }
    this.controles.dampingFactor = 0.08;
    this.controles.screenSpacePanning = false;   /* deslizar segue o tampo, não a tela */
    this.controles.zoomToCursor = true;
    this.controles.minPolarAngle = 0;
    this.controles.maxPolarAngle = THREE.MathUtils.degToRad(85);   /* nunca por baixo do tampo */
    this.controles.addEventListener('start', function () { self.animar(); });
    this.controles.addEventListener('change', function () { self.pedirQuadro(); });

    this.montarLuzes();
    this.botoes = this.montarBotoes();
    this.carregador = new GLTFLoader();
    this.grupoFiguras = new THREE.Group();
    this.cena3d.add(this.grupoFiguras);
    this.ligarPonteiro();

    caixa.appendChild(this.canvas);
    caixa.appendChild(this.botoes);
    this.caixa = caixa;
    this.observarTamanho();
  },


  /* As luzes: uma do céu (fria, azulada, com o chão escuro), uma
     "janela" de cima com sombra, e a luz arcana azul de um canto — a
     mesma receita do d20 (dados3d.js), em escala de mesa. */
  montarLuzes: function () {
    const ceu = new THREE.HemisphereLight(0x9fb4ff, 0x0a0c10, 0.85);

    const janela = new THREE.DirectionalLight(0xffffff, 2.4);
    janela.castShadow = true;
    /* A sombra é a parte mais cara do desenho. Em tela de toque
       (celular, tablet) ela vai a 1024: a placa é mais fraca e a tela,
       menor — a diferença não aparece, a bateria sente. */
    const toque = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    janela.shadow.mapSize.set(toque ? 1024 : 2048, toque ? 1024 : 2048);
    janela.shadow.bias = -0.0005;
    janela.shadow.normalBias = 0.02;

    const arcana = new THREE.PointLight(COR_AZUL, 40, 0, 2);

    this.luzes = { ceu: ceu, janela: janela, arcana: arcana };
    this.cena3d.add(ceu, janela, janela.target, arcana);
  },


  /* Os botões sobre o quadro. Botões comuns, com os ícones da mesa. */
  montarBotoes: function () {
    const self = this;
    const barra = document.createElement('div');
    barra.className = 'controles-3d';
    /* Girar a figura selecionada (fase 8): no celular não há botão
       direito nem Q/E; no teclado, é o caminho sem atalho. Só aparecem
       quando há uma figura selecionada que quem olha pode mexer. */
    this.botoesGirar = [];
    [
      ['girar', 'recarregar', 'Girar à esquerda', -1],
      ['girar', 'recarregar', 'Girar à direita', 1],
      ['deCima', 'mapa', 'De cima'],
      ['enquadrar', 'expandir', 'Enquadrar']
    ].forEach(function (b) {
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'mini-botao';
      /* Icone é "const" de um script comum: mora no escopo global, mas
         NÃO em window — por isso typeof, e não window.Icone. */
      if (typeof Icone !== 'undefined') botao.appendChild(Icone.svg(b[1], 14));
      botao.appendChild(document.createTextNode(b[2]));
      if (b[0] === 'girar') {
        botao.dataset.girar = String(b[3]);
        botao.hidden = true;
        /* O ícone da esquerda, espelhado: a seta gira para o outro lado. */
        if (b[3] < 0 && botao.firstChild && botao.firstChild.style) botao.firstChild.style.transform = 'scaleX(-1)';
        self.botoesGirar.push(botao);
        botao.addEventListener('click', function () {
          const id = self.opcoes.selecionada;
          if (id && self.podePegar(id) && self.opcoes.aoGirar) self.opcoes.aoGirar(id, b[3]);
        });
      } else {
        botao.addEventListener('click', function () { self[b[0]](); });
      }
      barra.appendChild(botao);
    });
    return barra;
  },

  /* Esta figura pode ser pega (arrastada, girada) por quem olha? */
  podePegar: function (id) {
    if (!this.opcoes.podeMover) return false;
    return this.opcoes.podeArrastar ? !!this.opcoes.podeArrastar(id) : true;
  },


  /* ===================================================================
     ATUALIZAR — a cena mudou (ou é outra): refaz só o que mudou
     =================================================================== */
  atualizar: function (cena, opcoes) {
    opcoes = opcoes || {};
    const colunas = Math.max(1, cena.colunas | 0);
    const linhas = Math.max(1, cena.linhas | 0);
    const quadro = typeof quadroDaImagem === 'function' ? quadroDaImagem(cena) : { x: 0, y: 0, largura: colunas, altura: linhas };
    const chaveQuadro = [quadro.x, quadro.y, quadro.largura, quadro.altura].map(function (v) { return v.toFixed(4); }).join(',');
    const mudouTamanho = colunas !== this.colunas || linhas !== this.linhas || chaveQuadro !== this.chaveQuadro;
    this.colunas = colunas;
    this.linhas = linhas;
    this.chaveQuadro = chaveQuadro;
    this.cenaId = cena.id;

    if (mudouTamanho) {
      this.montarTampo(quadro);
      this.montarFolha(quadro);
      this.montarGrade();
      this.posicionarLuzes();
      this.limitarCamera();
    }

    /* O mapa em ladrilhos (ladrilhos.js, etapa 6.4): o painel do jogador
       passa o <canvas> montado — a cena dele não traz o endereço da
       imagem. Sem ele, a imagem da cena (o Mestre) ou pedra escura. */
    const ladrilhos = opcoes.mapa && opcoes.mapa.canvas && opcoes.mapa.canvas.tagName === 'CANVAS' ? opcoes.mapa.canvas : null;
    if (ladrilhos) {
      if (ladrilhos !== this.canvasMapa || mudouTamanho) this.vestirComLadrilhos(ladrilhos);
    } else {
      const imagem = (typeof imagemDaCena === 'function' ? imagemDaCena(cena) : null) || null;
      if (imagem !== this.imagemAtual || mudouTamanho || this.canvasMapa) this.vestirFolha(imagem);
    }

    if (this.grade) this.grade.visible = opcoes.grade !== false;
    this.montarParedes(cena.paredes || []);
    this.montarNevoa(cena, quadro, opcoes.nevoa === true);
    this.montarAreas(opcoes.areas);
    this.atualizarFiguras(opcoes.figuras || []);
    const girar = !!opcoes.selecionada && this.figuras.has(opcoes.selecionada) && this.podePegar(opcoes.selecionada);
    (this.botoesGirar || []).forEach(function (b) { b.hidden = !girar; });
    this.canvas.setAttribute('aria-label', 'Mesa em 3D da cena ' + cena.nome + '. '
      + (this.nevoaInfo.escondidas ? 'Parte da cena ainda não foi explorada. ' : '')
      + 'Arraste para girar, use a roda para aproximar, o botão direito para deslizar.');
    this.pedirQuadro();
  },


  /* O tampo de ardósia: um bloco que envolve a grade E a folha (a maior
     das duas), com margem, com a face de cima logo abaixo de y = 0. */
  montarTampo: function (quadro) {
    if (this.tampo) { this.cena3d.remove(this.tampo); this.tampo.geometry.dispose(); }
    const x0 = Math.min(0, quadro.x), z0 = Math.min(0, quadro.y);
    const x1 = Math.max(this.colunas, quadro.x + quadro.largura), z1 = Math.max(this.linhas, quadro.y + quadro.altura);
    const largura = (x1 - x0) + MARGEM_TAMPO * 2;
    const fundo = (z1 - z0) + MARGEM_TAMPO * 2;
    const geometria = new THREE.BoxGeometry(largura, ESPESSURA_TAMPO, fundo);
    if (!this.materialTampo) {
      this.materialTampo = new THREE.MeshStandardMaterial({ color: COR_TAMPO, roughness: 0.92, metalness: 0.05 });
    }
    this.tampo = new THREE.Mesh(geometria, this.materialTampo);
    this.tampo.position.set((x0 + x1) / 2, -ESPESSURA_TAMPO / 2 - 0.01, (z0 + z1) / 2);
    this.tampo.receiveShadow = true;
    this.cena3d.add(this.tampo);
  },


  /* A folha do mapa: a IMAGEM inteira, deitada, no lugar que a
     calibração diz (modelo.js, quadroDaImagem). Sem calibração, a folha
     é exatamente a grade; com, ela pode ser maior (a margem do mapa
     aparece em volta da grade — é a folha de verdade sobre a mesa). */
  montarFolha: function (quadro) {
    if (this.folha) { this.cena3d.remove(this.folha); this.folha.geometry.dispose(); }
    const geometria = new THREE.PlaneGeometry(quadro.largura, quadro.altura);
    if (!this.materialFolha) {
      this.materialFolha = new THREE.MeshStandardMaterial({ color: COR_FOLHA_SEM_IMAGEM, roughness: 0.95, metalness: 0 });
    }
    this.folha = new THREE.Mesh(geometria, this.materialFolha);
    this.folha.rotation.x = -Math.PI / 2;            /* deita o plano */
    this.folha.position.set(quadro.x + quadro.largura / 2, 0, quadro.y + quadro.altura / 2);
    this.folha.receiveShadow = true;
    this.cena3d.add(this.folha);
  },


  /* A imagem da cena vira a textura da folha. Sem imagem, pedra escura. */
  vestirFolha: function (imagem) {
    const self = this;
    this.largarLadrilhos();
    this.imagemAtual = imagem;
    this.texturaInfo = null;
    const material = this.materialFolha;
    if (!imagem) {
      material.map = null;
      material.color.setHex(COR_FOLHA_SEM_IMAGEM);
      material.needsUpdate = true;
      this.pintarGrade(false);
      return;
    }
    material.color.setHex(0xffffff);
    this.pintarGrade(true);

    const pronta = function (textura) {
      if (self.imagemAtual !== imagem) return;     /* a cena já trocou */
      material.map = textura;
      material.needsUpdate = true;
      self.pedirQuadro();
    };
    if (this.texturas.has(imagem)) {
      const guardada = this.texturas.get(imagem);
      this.guardarTextura(imagem, guardada);        /* a mais recente vai para o fim da fila */
      this.texturaInfo = guardada.userData.info || null;
      pronta(guardada);
      return;
    }
    new THREE.TextureLoader().load(imagem, function (textura) {
      textura.colorSpace = THREE.SRGBColorSpace;
      /* Anisotropia: a textura continua nítida vista de raspão — é o
         ângulo normal de quem olha uma mesa. */
      textura.anisotropy = self.renderer.capabilities.getMaxAnisotropy();
      /* Maior que a placa aguenta: a cópia reduzida, feita UMA vez. */
      const original = textura.image;
      const copia = self.reduzirParaCaber(original, null);
      if (copia) { textura.image = copia; textura.needsUpdate = true; }
      textura.userData.info = self.medirTextura('imagem', original, copia || original);
      self.guardarTextura(imagem, textura);
      if (self.imagemAtual === imagem) self.texturaInfo = textura.userData.info;
      pronta(textura);
    });
  },


  /* ===================================================================
     O LIMITE DA PLACA DE VÍDEO (MESA3D.md, etapa D)

     Cada placa tem um lado máximo de textura (MAX_TEXTURE_SIZE: 4096 em
     muito celular, 8192 ou 16384 num computador). Uma imagem maior não
     cabe: o Three.js a reduz sozinho, mas A CADA ENVIO (o canvas dos
     ladrilhos sobe de novo a cada lote) e com um aviso no console a cada
     vez. Aqui a redução é nossa: uma cópia do tamanho que cabe, mantida
     a proporção, refeita só quando o mapa muda. O mapa que cabe vai
     como está — nada é reduzido sem precisar.

     A cópia sai do canvas dos ladrilhos, que só tem o que o jogador pode
     ver (o escondido já é preto no próprio canvas): reduzir não traz
     dado novo. A névoa 3D (os blocos) continua por cima, igual.
     =================================================================== */
  limiteDeTextura: function () {
    return (this.renderer && this.renderer.capabilities.maxTextureSize) || 2048;
  },

  /* A fonte cabe? null. Não cabe? Um canvas reduzido (o "copia" dado é
     reaproveitado — mesma memória, sem criar outro a cada lote). */
  reduzirParaCaber: function (fonte, copia) {
    const limite = this.limiteDeTextura();
    const w = fonte.naturalWidth || fonte.width, h = fonte.naturalHeight || fonte.height;
    if (!(w > limite || h > limite)) return null;
    const escala = limite / Math.max(w, h);
    const nw = Math.max(1, Math.min(limite, Math.floor(w * escala))), nh = Math.max(1, Math.min(limite, Math.floor(h * escala)));
    const c = copia || document.createElement('canvas');
    if (c.width !== nw || c.height !== nh) { c.width = nw; c.height = nh; }
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.clearRect(0, 0, nw, nh);
    g.drawImage(fonte, 0, 0, nw, nh);
    return c;
  },

  medirTextura: function (tipo, original, enviada) {
    return {
      tipo: tipo, limite: this.limiteDeTextura(),
      origem: [original.naturalWidth || original.width, original.naturalHeight || original.height],
      enviada: [enviada.width, enviada.height],
      reduzida: enviada !== original, envios: 1
    };
  },

  /* As texturas de imagem do Mestre: ficam as DUAS mais recentes (ir e
     voltar entre duas cenas não baixa de novo); as outras saem da placa
     de vídeo. Antes, cada mapa visto ficava lá até fechar a aba. */
  guardarTextura: function (url, textura) {
    this.texturas.delete(url);
    this.texturas.set(url, textura);
    while (this.texturas.size > 2) {
      const velha = this.texturas.keys().next().value;
      const t = this.texturas.get(velha);
      this.texturas.delete(velha);
      if (this.materialFolha && this.materialFolha.map === t) { this.texturas.set(velha, t); break; }   /* em uso: fica */
      t.dispose();
    }
  },


  /* O mapa em ladrilhos como textura (etapa 6.4). Uma CanvasTexture só
     para o canvas: quando chegam ladrilhos novos, mapaMudou() marca a
     MESMA textura para subir de novo (não cria outra). Muda o tamanho
     do canvas (imagem ou calibração novas) → textura nova, a velha é
     descartada da placa de vídeo. */
  vestirComLadrilhos: function (canvas) {
    this.largarLadrilhos();
    this.imagemAtual = null;
    this.canvasMapa = canvas;
    /* Maior que a placa: a textura é a cópia reduzida (etapa D), refeita
       a cada lote em mapaMudou — a MESMA cópia, sem criar outra. */
    this.copiaMapa = this.reduzirParaCaber(canvas, null);
    const textura = new THREE.CanvasTexture(this.copiaMapa || canvas);
    textura.colorSpace = THREE.SRGBColorSpace;
    textura.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.texturaInfo = this.medirTextura('ladrilhos', canvas, this.copiaMapa || canvas);
    this.texturaMapa = textura;
    this.tamanhoMapa = canvas.width + 'x' + canvas.height;
    const material = this.materialFolha;
    material.map = textura;
    material.color.setHex(0xffffff);
    material.needsUpdate = true;
    this.pintarGrade(true);
    this.pedirQuadro();
  },

  largarLadrilhos: function () {
    if (this.copiaMapa) { this.copiaMapa.width = 0; this.copiaMapa = null; }   /* devolve a memória da cópia */
    if (!this.texturaMapa) { this.canvasMapa = null; return; }
    if (this.materialFolha && this.materialFolha.map === this.texturaMapa) {
      this.materialFolha.map = null;
      this.materialFolha.needsUpdate = true;
    }
    this.texturaMapa.dispose();
    this.texturaMapa = null;
    this.canvasMapa = null;
    this.tamanhoMapa = null;
  },

  /* O ladrilhos.js avisa: o canvas mudou. */
  mapaMudou: function () {
    if (!this.renderer || !this.canvasMapa) return;
    const canvas = this.canvasMapa;
    if (canvas.width + 'x' + canvas.height !== this.tamanhoMapa) {
      if (canvas.width === 0) { this.largarLadrilhos(); this.materialFolha.color.setHex(COR_FOLHA_SEM_IMAGEM); }
      else this.vestirComLadrilhos(canvas);
    } else {
      if (this.copiaMapa) this.reduzirParaCaber(canvas, this.copiaMapa);
      this.texturaMapa.needsUpdate = true;
      if (this.texturaInfo) this.texturaInfo.envios++;
    }
    this.pedirQuadro();
  },


  /* A grade: linhas de verdade (LineSegments), um fio acima da folha.
     Uma linha WebGL tem sempre 1 pixel, em qualquer zoom. */
  montarGrade: function () {
    if (this.grade) { this.cena3d.remove(this.grade); this.grade.geometry.dispose(); }
    const pontos = [];
    const y = 0.004;
    for (let c = 0; c <= this.colunas; c++) pontos.push(c, y, 0, c, y, this.linhas);
    for (let l = 0; l <= this.linhas; l++) pontos.push(0, y, l, this.colunas, y, l);
    const geometria = new THREE.BufferGeometry();
    geometria.setAttribute('position', new THREE.Float32BufferAttribute(pontos, 3));
    if (!this.materialGrade) {
      this.materialGrade = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, depthWrite: false });
    }
    this.grade = new THREE.LineSegments(geometria, this.materialGrade);
    this.cena3d.add(this.grade);
  },

  /* Sobre imagem a grade é escura (a de .07 branca sumiria); sem
     imagem, clara e discreta — os mesmos tons do 2D. */
  pintarGrade: function (sobreImagem) {
    if (!this.materialGrade) return;
    this.materialGrade.color.setHex(sobreImagem ? 0x000000 : 0xffffff);
    this.materialGrade.opacity = sobreImagem ? 0.35 : 0.07;
  },


  /* As paredes: UM objeto para todas (InstancedMesh). Cada parede do 2D
     é [coluna, linha, largura, altura] em células; aqui vira um bloco
     esticado — mil paredes custam o mesmo que uma. */
  montarParedes: function (paredes) {
    const quantas = paredes.length;
    if (!this.paredes || this.paredes.count !== quantas) {
      if (this.paredes) { this.cena3d.remove(this.paredes); this.paredes.dispose(); }
      if (!quantas) { this.paredes = null; return; }
      if (!this.geometriaParede) this.geometriaParede = new THREE.BoxGeometry(1, ALTURA_PAREDE, 1);
      if (!this.materialParede) this.materialParede = new THREE.MeshStandardMaterial({ color: COR_PAREDE, roughness: 0.85, metalness: 0.08 });
      this.paredes = new THREE.InstancedMesh(this.geometriaParede, this.materialParede, quantas);
      this.paredes.castShadow = true;
      this.paredes.receiveShadow = true;
      this.cena3d.add(this.paredes);
    }
    const matriz = new THREE.Matrix4();
    const posicao = new THREE.Vector3();
    const escala = new THREE.Vector3();
    const giro = new THREE.Quaternion();
    paredes.forEach(function (p, i) {
      const largura = Math.max(0.001, p[2]), fundo = Math.max(0.001, p[3]);
      posicao.set(p[0] + largura / 2, ALTURA_PAREDE / 2, p[1] + fundo / 2);
      escala.set(largura, 1, fundo);
      matriz.compose(posicao, giro, escala);
      this.paredes.setMatrixAt(i, matriz);
    }, this);
    this.paredes.instanceMatrix.needsUpdate = true;
  },


  /* ===================================================================
     A NÉVOA DE GUERRA (etapa 5 do MESA3D.md)

     Os MESMOS dados do 2D: a cena da visão do jogador (visao.js) traz
     cena.nevoa = { exploradas } com a névoa ligada, ou null desligada —
     decodificados pelo nevoa.js, como no planta.js. Nada é guardado à
     parte: a cada atualização a camada sai do que chegou.

     Só quando a tela pede (opcoes.nevoa: a aba Mesa do jogador). A mesa
     do Mestre não pede: ele vê tudo.

     BLOCOS, E NÃO UM PLANO. Um plano fino acima da folha deixaria ver,
     com a câmera bem inclinada, um pedaço da célula escondida por baixo
     da borda dele. Cada pedaço da névoa é um bloco que começa abaixo da
     folha e sobe um fio acima da grade: de qualquer ângulo, o raio que
     chega à folha escondida atravessa a tampa ou a lateral do bloco.

     OPACO, SEM LUZ, SEM SOMBRA. MeshBasicMaterial: luz nenhuma clareia a
     névoa nem desenha nela o relevo do que está embaixo; ela não recebe
     nem projeta sombra. O que está no escuro (inimigos, paredes do fundo)
     o servidor já não mandou — não há sombra deles para cair em lugar
     nenhum.

     A MARGEM. Com a grade calibrada, a folha é maior que a grade (a
     margem do mapa aparece em volta). Enquanto houver célula escondida,
     a margem também fica coberta — ela é mapa, e o 2D nunca a mostra.

     NA DÚVIDA, ESCONDIDO. Só cena.nevoa === null deixa sem névoa. Campo
     ausente, texto estragado ou grande demais, nevoa.js não carregado:
     a grade inteira (e a margem) coberta.
     =================================================================== */

  /* As células exploradas (1) de uma cena — null quando a névoa está
     desligada. Sem dependências além do nevoa.js (o roteiro a chama com
     dados estragados). */
  celulasDaNevoa: function (cena) {
    if (cena.nevoa === null) return null;
    const colunas = Math.max(1, cena.colunas | 0);
    const linhas = Math.max(1, cena.linhas | 0);
    const n = cena.nevoa;
    if (typeof Nevoa !== 'undefined' && n && typeof n === 'object' && Nevoa.textoValido(n.exploradas)) {
      return Nevoa.doTexto(n.exploradas, colunas, linhas).celulas;
    }
    return new Uint8Array(colunas * linhas);
  },

  montarNevoa: function (cena, quadro, pedida) {
    const explorada = pedida ? this.celulasDaNevoa(cena) : null;
    const colunas = this.colunas, linhas = this.linhas;
    const chave = explorada ? colunas + 'x' + linhas + '|' + this.chaveQuadro + '|' + explorada.join('') : 'sem';
    if (chave === this.chaveNevoa) return;
    this.chaveNevoa = chave;

    if (this.nevoa) { this.cena3d.remove(this.nevoa); this.nevoa.dispose(); this.nevoa = null; }
    if (!explorada) { this.nevoaInfo = { ligada: false, escondidas: 0, blocos: 0, margem: false }; return; }

    /* As células escondidas de cada linha viram tiras; tiras iguais em
       linhas seguidas, um retângulo só (a mesma conta do planta.js). */
    const blocos = [];
    let abertos = {};
    let escondidas = 0;
    for (let lin = 0; lin < linhas; lin++) {
      const agora = {};
      let col = 0;
      while (col < colunas) {
        if (explorada[lin * colunas + col] === 1) { col++; continue; }
        const inicio = col;
        while (col < colunas && explorada[lin * colunas + col] !== 1) col++;
        escondidas += col - inicio;
        const k = inicio + ':' + col;
        const b = abertos[k] || { x: inicio, z: lin, largura: col - inicio, fundo: 0 };
        if (!abertos[k]) blocos.push(b);
        b.fundo++;
        agora[k] = b;
      }
      abertos = agora;
    }

    /* A margem da folha fora da grade: coberta enquanto houver célula
       escondida (até quatro faixas em volta da grade). */
    const margem = escondidas > 0 && (quadro.x < 0 || quadro.y < 0 || quadro.x + quadro.largura > colunas || quadro.y + quadro.altura > linhas);
    if (margem) {
      const x0 = Math.min(0, quadro.x), z0 = Math.min(0, quadro.y);
      const x1 = Math.max(colunas, quadro.x + quadro.largura), z1 = Math.max(linhas, quadro.y + quadro.altura);
      if (z0 < 0) blocos.push({ x: x0, z: z0, largura: x1 - x0, fundo: -z0 });
      if (z1 > linhas) blocos.push({ x: x0, z: linhas, largura: x1 - x0, fundo: z1 - linhas });
      if (x0 < 0) blocos.push({ x: x0, z: 0, largura: -x0, fundo: linhas });
      if (x1 > colunas) blocos.push({ x: colunas, z: 0, largura: x1 - colunas, fundo: linhas });
    }

    this.nevoaInfo = { ligada: true, escondidas: escondidas, blocos: blocos.length, margem: margem };
    if (!blocos.length) return;

    if (!this.geometriaNevoa) this.geometriaNevoa = new THREE.BoxGeometry(1, 1, 1);
    if (!this.materialNevoa) this.materialNevoa = new THREE.MeshBasicMaterial({ color: COR_NEVOA, toneMapped: false });
    const malha = new THREE.InstancedMesh(this.geometriaNevoa, this.materialNevoa, blocos.length);
    malha.name = 'nevoa';
    malha.castShadow = false;
    malha.receiveShadow = false;
    /* Os blocos mudam de lugar a cada pincelada: sem a esfera de recorte
       antiga decidindo que "não está na tela". */
    malha.frustumCulled = false;
    /* Um fio a mais para cada lado: blocos vizinhos se sobrepõem, sem
       fresta entre eles. De baixo da folha (-0,005) até ALTURA_NEVOA. */
    const folga = 0.01, base = -0.005;
    const matriz = new THREE.Matrix4();
    const posicao = new THREE.Vector3();
    const escala = new THREE.Vector3();
    const giro = new THREE.Quaternion();
    blocos.forEach(function (b, i) {
      posicao.set(b.x + b.largura / 2, (base + ALTURA_NEVOA) / 2, b.z + b.fundo / 2);
      escala.set(b.largura + 2 * folga, ALTURA_NEVOA - base, b.fundo + 2 * folga);
      matriz.compose(posicao, giro, escala);
      malha.setMatrixAt(i, matriz);
    });
    malha.instanceMatrix.needsUpdate = true;
    this.nevoa = malha;
    this.cena3d.add(malha);
  },


  /* ===================================================================
     AS ÁREAS (a "bola de fogo" — MESA3D.md, etapa B)

     O MESMO desenho do 2D (planta.js, desenharAreas), deitado na mesa:
     as casas que a área pega (casasDaArea, do modelo.js — a mesma conta
     para todos) acesas em azul; o círculo por cima, traço cheio na
     MINHA e tracejado nas dos outros; o ponto do centro; e a etiqueta
     "Nome · 6 m" (um letreiro que encara a câmera).

     Só desenha o que recebe (opcoes.areas). O jogador passa as áreas da
     VISÃO: as do Mestre com o centro na névoa o servidor nem mandou
     (visao.js). Nada aqui pede ou guarda área à parte.

     UMA CAMADA SÓ, refeita só quando as áreas mudam (a chave): mexer
     numa área não recria a mesa, as figuras nem a névoa. Por cima da
     névoa (como no 2D): o que ela mostra é a própria área, que já veio.
     Recortada na borda da grade (planos de recorte), como o SVG do 2D.
     Sem sombra, sem luz, sem clique: o ponteiro só olha as figuras.
     =================================================================== */
  montarAreas: function (lista) {
    const colunas = this.colunas, linhas = this.linhas;
    const areas = (Array.isArray(lista) ? lista : []).filter(function (a) {
      return a && Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.raio) && a.raio > 0 && a.raio <= 36;
    });
    const chave = colunas + 'x' + linhas + '|' + JSON.stringify(areas.map(function (a) { return [a.id, a.x, a.y, a.raio, String(a.nome || ''), !!a.minha]; }));
    if (chave === this.chaveAreas) return;
    this.chaveAreas = chave;

    if (this.grupoAreas) { this.cena3d.remove(this.grupoAreas); this.descartar(this.grupoAreas); this.grupoAreas = null; }
    this.areasInfo = [];
    if (!areas.length) return;

    const self = this;
    const grupo = new THREE.Group();
    grupo.name = 'areas';
    const recorte = [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), 0),
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), colunas),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), 0),
      new THREE.Plane(new THREE.Vector3(0, 0, -1), linhas)
    ];
    const material = function (opacidade) {
      return new THREE.MeshBasicMaterial({ color: COR_AZUL, transparent: opacidade < 1, opacity: opacidade, depthWrite: false,
        toneMapped: false, side: THREE.DoubleSide, clippingPlanes: recorte });
    };
    /* As alturas: logo acima da névoa (ALTURA_NEVOA), uma camada sobre a
       outra, na ordem do 2D (casas, círculo, traço, centro). */
    const Y = ALTURA_NEVOA + 0.004;
    const deitar = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    const celula = { minha: [], outras: [] };

    areas.forEach(function (a) {
      const minha = !!a.minha;
      const r = a.raio / 1.5;                     /* em células (1,5 m cada) */
      const sub = new THREE.Group();
      sub.name = 'area';
      sub.userData.areaId = a.id;

      const casas = typeof casasDaArea === 'function' ? casasDaArea(a, { colunas: colunas, linhas: linhas }) : [];
      casas.forEach(function (c) { (minha ? celula.minha : celula.outras).push(c); });

      /* O círculo (fundo bem leve) e o traço: cheio ou tracejado. */
      const disco = new THREE.Mesh(new THREE.CircleGeometry(r, 96), material(0.05));
      disco.quaternion.copy(deitar);
      disco.position.set(a.x, Y + 0.001, a.y);
      disco.renderOrder = 2;
      sub.add(disco);
      const traco = new THREE.Mesh(self.faixaDoCirculo(r, 2 / 40, minha ? null : [7 / 40, 5 / 40]), material(1));
      traco.name = 'traco';
      traco.position.set(a.x, Y + 0.002, a.y);
      traco.renderOrder = 3;
      sub.add(traco);
      const centro = new THREE.Mesh(new THREE.CircleGeometry(4 / 40, 24), material(1));
      centro.quaternion.copy(deitar);
      centro.position.set(a.x, Y + 0.003, a.y);
      centro.renderOrder = 4;
      sub.add(centro);

      /* A etiqueta: o primeiro nome e o raio, como no 2D. Em cima do
         círculo; sem lugar, embaixo; sem lugar nos dois, perto do centro
         — sempre dentro da mesa. */
      const texto = typeof Planta !== 'undefined' && Planta.rotuloDaArea ? Planta.rotuloDaArea(a)
        : String(a.nome || '?') + ' · ' + String(a.raio).replace('.', ',') + ' m';
      const letreiro = self.criarLetreiro(texto, 'area');
      letreiro.name = 'etiqueta';
      let z = a.y - r - 0.45;
      if (z < 0.35) z = a.y + r + 0.45 <= linhas - 0.35 ? a.y + r + 0.45 : Math.max(0.35, a.y - 0.6);
      const meia = letreiro.scale.x / 2;
      const x = Math.min(Math.max(a.x, meia), Math.max(meia, colunas - meia));
      letreiro.position.set(x, 0.35, z);
      sub.add(letreiro);

      grupo.add(sub);
      self.areasInfo.push({ id: a.id, x: a.x, y: a.y, raio: a.raio, r: r, minha: minha, casas: casas.length, texto: texto, tracejada: !minha, etiqueta: [x, z] });
    });

    /* As casas acesas: dois InstancedMesh (as minhas mais fortes), como
       os dois tons do 2D. Cada casa um fio menor que a célula. */
    [['minha', 0.22], ['outras', 0.12]].forEach(function (par) {
      const lista = celula[par[0]];
      if (!lista.length) return;
      const malha = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material(par[1]), lista.length);
      malha.name = 'casas-' + par[0];
      malha.frustumCulled = false;
      malha.renderOrder = 1;
      const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(38 / 40, 38 / 40, 1);
      lista.forEach(function (c, i) {
        p.set(c.col + 0.5, Y, c.lin + 0.5);
        m.compose(p, deitar, s);
        malha.setMatrixAt(i, m);
      });
      malha.instanceMatrix.needsUpdate = true;
      grupo.add(malha);
    });

    this.grupoAreas = grupo;
    this.cena3d.add(grupo);
  },

  /* Uma faixa em volta de um círculo deitado (raio r, largura w), cheia
     ou em traços [traço, vão] — medidos no próprio círculo, como o
     stroke-dasharray do 2D. Triângulos de verdade: a espessura segue o
     zoom, como a do 2D segue o mapa. */
  faixaDoCirculo: function (r, w, tracos) {
    const dentro = Math.max(0, r - w / 2), fora = r + w / 2;
    const volta = 2 * Math.PI;
    const arcos = [];
    if (!tracos) arcos.push([0, volta]);
    else {
      const passo = (tracos[0] + tracos[1]) / r, traco = tracos[0] / r;
      for (let t = 0; t + 1e-9 < volta; t += passo) arcos.push([t, Math.min(t + traco, volta)]);
    }
    const pos = [];
    arcos.forEach(function (arco) {
      const n = Math.max(2, Math.ceil((arco[1] - arco[0]) / (volta / 128)));
      for (let i = 0; i < n; i++) {
        const a0 = arco[0] + (arco[1] - arco[0]) * i / n, a1 = arco[0] + (arco[1] - arco[0]) * (i + 1) / n;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        pos.push(dentro * c0, 0, dentro * s0, fora * c0, 0, fora * s0, fora * c1, 0, fora * s1);
        pos.push(dentro * c0, 0, dentro * s0, fora * c1, 0, fora * s1, dentro * c1, 0, dentro * s1);
      }
    });
    const geometria = new THREE.BufferGeometry();
    geometria.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return geometria;
  },


  /* As luzes acompanham o tamanho da mesa: a "janela" vem de cima e de
     um lado, e a sombra dela cobre o tampo inteiro. */
  posicionarLuzes: function () {
    const maior = Math.max(this.colunas, this.linhas);
    const cx = this.colunas / 2, cz = this.linhas / 2;
    const janela = this.luzes.janela;
    janela.position.set(cx - maior * 0.45, maior * 1.3, cz + maior * 0.55);
    janela.target.position.set(cx, 0, cz);
    const alcance = maior * 0.75 + MARGEM_TAMPO;
    janela.shadow.camera.left = -alcance;
    janela.shadow.camera.right = alcance;
    janela.shadow.camera.top = alcance;
    janela.shadow.camera.bottom = -alcance;
    janela.shadow.camera.near = 0.5;
    janela.shadow.camera.far = maior * 4;
    janela.shadow.camera.updateProjectionMatrix();
    this.luzes.arcana.position.set(this.colunas + 2, 2.5, -1.5);
    this.luzes.arcana.intensity = 6 * maior;
  },


  /* ===================================================================
     AS FIGURAS (fase 5)

     Cada figura é um grupo: a base (um disco de pedra com o anel da cor
     do lado), o modelo (.glb do catálogo, na escala certa) e o nome
     (um letreiro que sempre encara a câmera). O grupo fica no centro
     da(s) célula(s) do token, e gira conforme a direção.

     O MODELO É BAIXADO UMA VEZ e montado uma vez por figura: cada
     figura precisa do seu próprio esqueleto (o .glb é "skinned": a
     malha é dobrada pelos ossos; dois esqueletos não podem dividir os
     mesmos ossos), e montar do mesmo arquivo baixado é mais simples e
     mais seguro que clonar.
     =================================================================== */
  atualizarFiguras: function (lista) {
    const self = this;
    const vistas = new Set();
    lista.forEach(function (f) {
      vistas.add(f.id);
      let figura = self.figuras.get(f.id);
      if (!figura) {
        figura = self.criarFigura(f);
        self.figuras.set(f.id, figura);
        self.grupoFiguras.add(figura.grupo);
      }
      self.vestirFigura(figura, f);
      self.posicionarFigura(figura, f);
    });
    /* Quem saiu do mapa sai da mesa. */
    self.figuras.forEach(function (figura, id) {
      if (vistas.has(id)) return;
      self.grupoFiguras.remove(figura.grupo);
      self.descartar(figura.grupo);
      self.figuras.delete(id);
    });
  },

  criarFigura: function (f) {
    const grupo = new THREE.Group();
    grupo.userData.tokenId = f.id;

    /* A base: o disco e o anel. O raio cresce com as células ocupadas. */
    const base = new THREE.Group();
    base.name = 'base';
    grupo.add(base);

    /* O letreiro com o nome. */
    const nome = this.criarLetreiro(f.nome);
    nome.name = 'nome';
    grupo.add(nome);

    return { grupo: grupo, base: base, nome: nome, modelo: null, arquivo: null, escala: 0, celulas: 0, tipo: null, texto: f.nome, selecionada: false, pedido: 0 };
  },

  /* Veste a figura: monta a base se o tamanho/tipo mudou, carrega o
     modelo se o arquivo/escala mudou, troca o nome se mudou. */
  vestirFigura: function (figura, f) {
    const self = this;
    if (figura.celulas !== f.celulas || figura.tipo !== f.tipo) {
      figura.celulas = f.celulas;
      figura.tipo = f.tipo;
      this.montarBase(figura);
    }
    if (figura.texto !== f.nome) {
      figura.texto = f.nome;
      figura.grupo.remove(figura.nome);
      figura.nome.material.map.dispose();
      figura.nome.material.dispose();
      figura.nome = this.criarLetreiro(f.nome);
      figura.nome.name = 'nome';
      figura.grupo.add(figura.nome);
    }
    if (figura.arquivo !== f.arquivo || figura.escala !== f.escala) {
      figura.arquivo = f.arquivo;
      figura.escala = f.escala;
      const pedido = ++figura.pedido;
      if (figura.modelo) { figura.grupo.remove(figura.modelo); this.descartar(figura.modelo); figura.modelo = null; }
      this.carregarModelo(f.arquivo).then(function (objeto) {
        if (figura.pedido !== pedido) { self.descartar(objeto); return; }   /* já trocou de novo */
        objeto.scale.setScalar(f.escala);
        objeto.position.y = ALTURA_BASE;
        objeto.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        figura.modelo = objeto;
        figura.grupo.add(objeto);
        self.ajustarLetreiro(figura);
        self.pedirQuadro();
      }).catch(function () { /* sem modelo, fica a base com o nome — a mesa continua */ });
    }
    if (figura.selecionada !== !!f.selecionada) {
      figura.selecionada = !!f.selecionada;
      this.montarBase(figura);
    }
    this.ajustarLetreiro(figura);
  },

  montarBase: function (figura) {
    const base = figura.base;
    while (base.children.length) { const filho = base.children.pop(); this.descartar(filho); }
    const raio = 0.44 * figura.celulas;
    const cor = figura.tipo === 'inimigo' ? COR_PERIGO : COR_AZUL;

    const disco = new THREE.Mesh(
      new THREE.CylinderGeometry(raio * 0.96, raio, ALTURA_BASE, 40),
      new THREE.MeshStandardMaterial({ color: COR_BASE, roughness: 0.6, metalness: 0.2 })
    );
    disco.position.y = ALTURA_BASE / 2;
    disco.castShadow = true;
    disco.receiveShadow = true;
    base.add(disco);

    /* O anel: aceso de leve (emissive) para ler mesmo na sombra. A
       figura selecionada ganha um anel mais forte e um segundo, maior. */
    const anel = new THREE.Mesh(
      new THREE.TorusGeometry(raio, 0.022 * figura.celulas, 8, 64),
      new THREE.MeshStandardMaterial({ color: cor, emissive: cor, emissiveIntensity: figura.selecionada ? 1.2 : 0.45, roughness: 0.4 })
    );
    anel.rotation.x = Math.PI / 2;
    anel.position.y = ALTURA_BASE;
    base.add(anel);
    if (figura.selecionada) {
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(raio + 0.08, raio + 0.16, 64),
        new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.008;
      base.add(halo);
    }
  },

  /* O nome num <canvas> que vira textura de um Sprite — um cartaz que
     sempre encara a câmera. Inter, como a interface. */
  criarLetreiro: function (texto, estilo) {
    /* estilo 'area': a pílula da etiqueta de área do 2D (fundo quase
       opaco, borda e letra azuis, Marcellus). Sem estilo: o nome de
       figura, como sempre foi. */
    const area = estilo === 'area';
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 128;
    const g = canvas.getContext('2d');
    g.font = area ? '52px Marcellus, Georgia, serif' : '600 56px Inter, "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const largura = Math.min(500, g.measureText(texto).width + 48);
    g.fillStyle = area ? 'rgba(8, 9, 11, .9)' : 'rgba(8, 9, 11, .72)';
    g.beginPath();
    g.roundRect((512 - largura) / 2, 20, largura, 88, area ? 44 : 24);
    g.fill();
    if (area) { g.strokeStyle = 'rgba(77, 141, 255, .5)'; g.lineWidth = 4; g.stroke(); }
    g.fillStyle = area ? '#a9c4ff' : '#e6e8f0';
    g.fillText(texto, 256, 66, 460);
    const textura = new THREE.CanvasTexture(canvas);
    textura.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: textura, transparent: true, depthTest: false }));
    /* Tamanho FIXO na tela (fase 8): sem isto o nome encolhia com a
       distância, como um objeto da mesa, e de longe — ou no celular —
       virava um risco. sizeAttenuation: false mede a escala na tela
       (0.06 ≈ 6% da altura do quadro), e center (0.5, 0) apoia o nome
       pela base: ele fica sempre logo acima da cabeça, em qualquer zoom. */
    sprite.material.sizeAttenuation = false;
    sprite.scale.set(0.24, 0.06, 1);
    sprite.center.set(0.5, 0.15);
    sprite.renderOrder = 10;
    return sprite;
  },

  ajustarLetreiro: function (figura) {
    let topo = ALTURA_BASE + 1.2 * (figura.celulas || 1);
    if (figura.modelo) {
      const caixa = new THREE.Box3().setFromObject(figura.modelo);
      if (isFinite(caixa.max.y)) topo = caixa.max.y;
    }
    figura.nome.position.y = topo + 0.08;
  },

  /* A direção: 0 olha para +Z (o "para baixo" do mapa 2D); cada passo
     gira 45° no sentido horário, visto de cima. */
  posicionarFigura: function (figura, f) {
    const meio = f.celulas / 2;
    figura.grupo.position.set(f.col + meio, 0, f.lin + meio);
    figura.grupo.rotation.y = -(f.direcao || 0) * Math.PI / 4;
  },

  /* Baixa o .glb uma vez e monta um objeto novo a cada pedido. */
  carregarModelo: function (arquivo) {
    const self = this;
    if (!this.arquivos.has(arquivo)) {
      this.arquivos.set(arquivo, fetch(arquivo).then(function (r) {
        if (!r.ok) throw new Error('não achei ' + arquivo);
        return r.arrayBuffer();
      }));
    }
    return this.arquivos.get(arquivo).then(function (bytes) {
      return new Promise(function (resolver, recusar) {
        self.carregador.parse(bytes.slice(0), '', function (gltf) { resolver(gltf.scene); }, recusar);
      });
    });
  },

  /* Libera a memória da placa de vídeo do que saiu da mesa. */
  descartar: function (objeto) {
    objeto.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const lista = Array.isArray(o.material) ? o.material : [o.material];
        lista.forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
  },


  /* ===================================================================
     O PONTEIRO: selecionar, arrastar, girar (só com podeMover)

     Um "raio" sai da câmera pelo ponto do clique (Raycaster): se bate
     numa figura, é ela. Enquanto se arrasta, o raio bate no plano da
     mesa (y = 0) e a figura segue o ponto, encaixando na célula. Ao
     soltar, o 2D recebe aoMover(id, col, lin) — a ação de sempre.
     =================================================================== */
  ligarPonteiro: function () {
    const self = this;
    const raio = new THREE.Raycaster();
    const ponto = new THREE.Vector2();
    const plano = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const alvo = new THREE.Vector3();

    /* AS MATRIZES DE AGORA, NÃO AS DO ÚLTIMO QUADRO
       O Three.js só atualiza a posição de cada objeto no mundo (o
       matrixWorld) quando desenha — e a mesa desenha por
       requestAnimationFrame, que o navegador PARA numa aba em segundo
       plano. Uma figura que mudou de célula (ou a câmera que mudou de
       ângulo) sem quadro desenhado ainda estaria, para o raio, no lugar
       antigo: o clique não a pegava. Antes de lançar o raio, as duas
       atualizações que o desenho faria — as mesmas contas, só mais
       cedo; nada muda na tela. (Os ossos das figuras só se atualizam no
       desenho; sem quadro, o raio pega a figura pela BASE, que é malha
       comum — basta para saber qual é.) */
    function lerPonto(evento) {
      const caixa = self.canvas.getBoundingClientRect();
      ponto.x = ((evento.clientX - caixa.left) / caixa.width) * 2 - 1;
      ponto.y = -((evento.clientY - caixa.top) / caixa.height) * 2 + 1;
      self.camera.updateMatrixWorld();
      raio.setFromCamera(ponto, self.camera);
    }
    function figuraSob(evento) {
      lerPonto(evento);
      self.grupoFiguras.updateMatrixWorld(true);
      const batidas = raio.intersectObjects(self.grupoFiguras.children, true);
      for (let i = 0; i < batidas.length; i++) {
        let o = batidas[i].object;
        while (o && o.userData.tokenId === undefined) o = o.parent;
        if (o) return o.userData.tokenId;
      }
      return null;
    }
    function celulaSob(evento) {
      lerPonto(evento);
      if (!raio.ray.intersectPlane(plano, alvo)) return null;
      return { col: Math.floor(alvo.x), lin: Math.floor(alvo.z) };
    }

    function pode(id) { return self.podePegar(id); }

    /* O ponto da mesa sob o ponteiro, em células ({ x, z }: x = coluna,
       z = linha, com fração). Com figuras: clicar numa figura vale o
       CENTRO dela (com a câmera inclinada, o raio que passa pela figura
       só chega ao chão bem atrás dela). Fora da grade: null. */
    function pontoSob(evento, comFiguras) {
      if (comFiguras) {
        const id = figuraSob(evento);
        const figura = id !== null ? self.figuras.get(id) : null;
        if (figura) return { x: figura.grupo.position.x, z: figura.grupo.position.z, figura: id };
      }
      lerPonto(evento);
      if (!raio.ray.intersectPlane(plano, alvo)) return null;
      return { x: alvo.x, z: alvo.z, figura: null };
    }
    function naGrade(p) { return !!p && p.x >= 0 && p.x <= self.colunas && p.z >= 0 && p.z <= self.linhas; }

    /* APONTAR (opcoes.apontar — a ferramenta Área do Mestre, MESA3D.md
       etapa C; e o que vier, como o futuro editor): o gesto do botão
       esquerdo é da ferramenta, não da câmera nem das figuras. Começa só
       DENTRO da grade (fora dela, o gesto é da câmera, como sempre). A
       roda e o botão direito continuam movendo a câmera. Soltar, cancelar
       ou perder o ponteiro termina o gesto e devolve a câmera. */
    function terminarApontar(evento, avisar) {
      const a = self.apontando;
      if (!a) return;
      self.apontando = null;
      self.controles.enabled = true;
      try { self.canvas.releasePointerCapture(a.ponteiro); } catch (erro) { /* já soltou */ }
      const fim = evento && avisar ? pontoSob(evento, false) : null;
      if (avisar && self.opcoes.apontar && self.opcoes.apontar.aoSoltar) self.opcoes.apontar.aoSoltar(fim);
    }
    this.canvas.addEventListener('pointerdown', function (evento) {
      if (evento.button !== 0 || !self.opcoes.apontar || self.apontando) return;
      const p = pontoSob(evento, true);
      if (!naGrade(p)) return;
      self.apontando = { ponteiro: evento.pointerId };
      self.controles.enabled = false;
      try { self.canvas.setPointerCapture(evento.pointerId); } catch (erro) { /* segue sem captura */ }
      evento.preventDefault();
      if (self.opcoes.apontar.aoComecar) self.opcoes.apontar.aoComecar(p);
    });
    this.canvas.addEventListener('pointermove', function (evento) {
      if (!self.apontando) return;
      if (evento.buttons === 0) { terminarApontar(evento, true); return; }
      const p = pontoSob(evento, false);
      if (p && self.opcoes.apontar && self.opcoes.apontar.aoMover) self.opcoes.apontar.aoMover(p);
    });
    this.canvas.addEventListener('pointerup', function (evento) { if (self.apontando) terminarApontar(evento, true); });
    this.canvas.addEventListener('pointercancel', function (evento) { if (self.apontando) terminarApontar(evento, true); });
    this.canvas.addEventListener('lostpointercapture', function (evento) { if (self.apontando) terminarApontar(evento, true); });
    this.terminarApontar = function () { terminarApontar(null, false); };

    this.canvas.addEventListener('pointerdown', function (evento) {
      if (evento.button !== 0 || !self.opcoes.podeMover || self.opcoes.apontar) return;
      const id = figuraSob(evento);
      if (id === null || !pode(id)) return;
      if (self.opcoes.aoPegar) self.opcoes.aoPegar();
      const figura = self.figuras.get(id);
      self.arrasto = { id: id, col: null, lin: null, deslocou: false, celulas: figura ? figura.celulas : 1 };
      self.controles.enabled = false;        /* o arrasto é da figura, não da câmera */
      self.canvas.setPointerCapture(evento.pointerId);
      self.canvas.style.cursor = 'grabbing';
      evento.preventDefault();
    });

    this.canvas.addEventListener('pointermove', function (evento) {
      if (!self.arrasto) return;
      const celula = celulaSob(evento);
      if (!celula) return;
      const col = THREE.MathUtils.clamp(celula.col, 0, self.colunas - self.arrasto.celulas);
      const lin = THREE.MathUtils.clamp(celula.lin, 0, self.linhas - self.arrasto.celulas);
      if (col === self.arrasto.col && lin === self.arrasto.lin) return;
      self.arrasto.col = col; self.arrasto.lin = lin; self.arrasto.deslocou = true;
      const figura = self.figuras.get(self.arrasto.id);
      if (figura) {
        const meio = self.arrasto.celulas / 2;
        figura.grupo.position.set(col + meio, 0.12, lin + meio);   /* um pouco erguida, "na mão" */
        self.pedirQuadro();
      }
    });

    function soltar(evento) {
      if (!self.arrasto) return;
      const a = self.arrasto;
      self.arrasto = null;
      self.controles.enabled = true;
      self.canvas.style.cursor = '';
      try { self.canvas.releasePointerCapture(evento.pointerId); } catch (erro) { /* já soltou */ }
      if (self.opcoes.aoSoltar) self.opcoes.aoSoltar();
      if (a.deslocou && a.col !== null) {
        if (self.opcoes.aoMover) self.opcoes.aoMover(a.id, a.col, a.lin);
      } else if (self.opcoes.aoSelecionar) {
        self.opcoes.aoSelecionar(a.id);
      }
    }
    this.canvas.addEventListener('pointerup', soltar);
    this.canvas.addEventListener('pointercancel', soltar);

    /* Q e E giram a figura selecionada; o botão direito sobre uma figura
       também (sem abrir o menu do navegador). */
    this.canvas.addEventListener('contextmenu', function (evento) {
      if (!self.opcoes.podeMover || self.opcoes.apontar) return;
      const id = figuraSob(evento);
      if (id === null || !pode(id)) return;
      evento.preventDefault();
      if (self.opcoes.aoGirar) self.opcoes.aoGirar(id, 1);
    });
    this.canvas.tabIndex = 0;
    this.canvas.addEventListener('keydown', function (evento) {
      if (!self.opcoes.podeMover || !self.opcoes.selecionada) return;
      if (evento.key === 'q' || evento.key === 'Q') { evento.preventDefault(); if (self.opcoes.aoGirar) self.opcoes.aoGirar(self.opcoes.selecionada, -1); }
      if (evento.key === 'e' || evento.key === 'E') { evento.preventDefault(); if (self.opcoes.aoGirar) self.opcoes.aoGirar(self.opcoes.selecionada, 1); }
    });
  },


  /* ===================================================================
     A CÂMERA
     =================================================================== */

  /* A distância de "enquadrar": a que faz a folha caber na tela, no
     eixo mais apertado. R é o raio da esfera que envolve a folha; a
     esfera sobra em volta de um retângulo deitado, daí o 0.82. */
  distanciaParaCaber: function () {
    const R = Math.sqrt(this.colunas * this.colunas + this.linhas * this.linhas) / 2;
    const fovV = THREE.MathUtils.degToRad(this.camera.fov);
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * this.camera.aspect);
    return R / Math.sin(Math.min(fovV, fovH) / 2) * 0.82;
  },

  limitarCamera: function () {
    const maior = Math.max(this.colunas, this.linhas);
    this.controles.minDistance = 1.2;
    this.controles.maxDistance = Math.max(12, maior * 4);
  },

  /* Sentado à mesa: inclinada, olhando a folha inteira. */
  enquadrar: function () {
    const alvo = new THREE.Vector3(this.colunas / 2, 0, this.linhas / 2);
    const d = this.distanciaParaCaber();
    const inclinacao = THREE.MathUtils.degToRad(INCLINACAO_INICIAL);
    this.controles.target.copy(alvo);
    this.camera.position.set(alvo.x, Math.cos(inclinacao) * d, alvo.z + Math.sin(inclinacao) * d);
    this.camera.lookAt(alvo);
    this.controles.update();
    this.pedirQuadro();
  },

  /* De cima, como o 2D — para quem quer medir e planejar. */
  deCima: function () {
    const alvo = new THREE.Vector3(this.colunas / 2, 0, this.linhas / 2);
    const d = this.distanciaParaCaber();
    this.controles.target.copy(alvo);
    /* Um fio fora da vertical: exatamente em cima, "para onde é o
       norte" fica indefinido e a câmera pode virar de repente. */
    this.camera.position.set(alvo.x, d, alvo.z + 0.001 * d);
    this.camera.lookAt(alvo);
    this.controles.update();
    this.pedirQuadro();
  },

  /* O COMEÇO de cima (opcoes.inicio, o jogador): como deCima, mas sem
     o resto do último gesto. O amortecimento guarda o "embalo" de um
     giro; se a cena troca logo depois, ele continuaria girando a vista
     nova. Um update() sem amortecimento gasta o embalo de uma vez; aí a
     vista de cima. O botão "De cima" (e o Mestre) não passam por aqui. */
  comecarDeCima: function () {
    const amortecer = this.controles.enableDamping;
    this.controles.enableDamping = false;
    this.controles.update();
    this.controles.enableDamping = amortecer;
    this.deCima();
  },

  /* O alvo (o ponto em volta do qual a câmera gira) não sai do tampo. */
  prenderAlvo: function () {
    const t = this.controles.target;
    const folga = MARGEM_TAMPO;
    t.x = THREE.MathUtils.clamp(t.x, -folga, this.colunas + folga);
    t.z = THREE.MathUtils.clamp(t.z, -folga, this.linhas + folga);
    t.y = 0;
  },


  /* ===================================================================
     TAMANHO — o <canvas> ocupa a largura do quadro, com a proporção de
     uma mesa vista de frente (16:10), entre um mínimo e um máximo.
     =================================================================== */
  observarTamanho: function () {
    const self = this;
    if (this.observador) this.observador.disconnect();
    if (!('ResizeObserver' in window)) return;
    this.observador = new ResizeObserver(function () { self.ajustarTamanho(); });
    this.observador.observe(this.caixa);
  },

  ajustarTamanho: function () {
    if (!this.caixa || this.canvas.hidden) return;
    /* Largura 0: a caixa está fora da página (ou escondida). Medir agora
       daria uma câmera de 1 pixel de largura; espera a próxima medida. */
    this.medida = this.caixa.clientWidth > 0;
    if (!this.medida) return;
    const largura = Math.round(this.caixa.clientWidth);
    const altura = Math.round(THREE.MathUtils.clamp(largura * 0.625, 320, 760));
    /* false: o tamanho NA TELA é do CSS (width 100%); aqui, a resolução. */
    this.renderer.setSize(largura, altura, false);
    this.canvas.style.height = altura + 'px';
    this.camera.aspect = largura / altura;
    this.camera.updateProjectionMatrix();
    /* A vista de cima pedida antes de a caixa ter largura (mostrar). */
    if (this.deCimaPendente && this.caixa.clientWidth > 0) {
      this.deCimaPendente = false;
      this.comecarDeCima();
    }
    if (this.enquadrarPendente) { this.enquadrarPendente = false; this.enquadrar(); }
    this.pedirQuadro();
  },


  /* ===================================================================
     DESENHAR — sob demanda
     =================================================================== */
  pedirQuadro: function () {
    if (this.quadroPedido || !this.renderer) return;
    this.quadroPedido = true;
    const self = this;
    requestAnimationFrame(function () {
      self.quadroPedido = false;
      self.desenhar();
    });
  },

  desenhar: function () {
    if (!this.renderer || this.canvas.hidden) return;
    this.prenderAlvo();
    this.renderer.render(this.cena3d, this.camera);
  },

  /* Enquanto a câmera "desliza" (o amortecimento do OrbitControls), ela
     continua se mexendo depois que o mouse parou: um laço desenha até
     update() dizer que nada mudou. Fora disso, nenhum laço roda. */
  animar: function () {
    if (this.rodando) return;
    this.rodando = true;
    const self = this;
    function laco() {
      const mudou = self.controles.update();
      if (mudou) { self.desenhar(); requestAnimationFrame(laco); }
      else self.rodando = false;
    }
    requestAnimationFrame(laco);
  }
};

window.Mesa3D = Mesa3D;
/* Quem estava esperando (o mapas.js desenha o botão "Ver em 3D"). */
document.dispatchEvent(new CustomEvent('runlise:mesa3d'));
