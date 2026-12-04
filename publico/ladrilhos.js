/* ===================================================================
   ladrilhos.js — o mapa do jogador, montado com ladrilhos
   (MESA3D.md, etapa 6.4)

   O PROBLEMA
   O jogador não recebe mais o endereço da imagem da cena (visao.js,
   cenaPublica): com ele, o navegador baixaria o mapa INTEIRO, inclusive
   o que a party ainda não explorou. A cena chega só com "mapa": uma
   marca opaca que muda quando a imagem ou a calibração mudam.

   A SAÍDA
   O mapa vem pelo socket, em blocos (servidor/mesa.js, mapa:plano e
   mapa:ladrilhos). Cada bloco sai do servidor com as células escondidas
   JÁ pintadas de preto — o que não foi explorado nunca chega aqui.
   Este arquivo junta os blocos num <canvas> do tamanho da imagem:
     - o 2D (planta.js) põe o canvas no SVG, no lugar da imagem;
     - o 3D (mesa3d.js) usa o MESMO canvas como textura da folha.

   NÃO HÁ PLANO B
   Se o pedido falha, o mapa fica escuro e a tela diz que está tentando
   de novo. Se o servidor diz que o mapa não serve DE VEZ (etapa F:
   { codigo: 'mapaIncompativel' } — grande demais para decodificar, ou
   num formato que não dá para conferir), o estado vira 'incompativel'
   e NÃO se pede de novo sozinho: só com outra conexão ou outro mapa. Nada aqui volta a pedir a imagem ao /img: este arquivo nem
   conhece o endereço dela.

   ATUALIZAR SEM REFAZER TUDO
   O plano traz uma marca por bloco (opaca, do servidor); só os blocos
   cuja marca mudou são pedidos de novo. E o que deixou de estar
   explorado é pintado de preto AQUI, na mesma hora em que a visão
   chega — sem esperar o servidor —, para nada continuar à mostra no
   canvas enquanto o bloco novo não vem.

   O LOTE QUE CHEGA ATRASADO (etapa 7)
   Um lote pedido ANTES de a Mestre esconder células pode chegar DEPOIS
   da visão nova — com essas células ainda à mostra. Duas regras:
     - todo ladrilho, ao ser pintado, passa pela exploração de AGORA
       (cobrirBloco): o que está escondido agora volta a preto no mesmo
       instante, e a margem também, se a cena não está toda explorada.
       Vale mesmo com a conexão caída: não depende de outra rodada;
     - cada pedido ganha um número; um bloco já pintado por um pedido
       mais NOVO não é repintado por uma resposta mais velha.

   TROCAR DE CENA, DE IMAGEM, DE CALIBRAÇÃO
   A marca do mapa (ou a versão do plano) mudou: o canvas antigo é
   descartado (largura 0 libera a memória) e tudo começa do zero.

   Uso:
     Ladrilhos.daCena(cena)  -> { canvas, estado } ou null (sem mapa)
     Ladrilhos.ouvir(fn)     -> fn() a cada vez que o canvas muda
     Ladrilhos.descartar()   -> larga o canvas atual
   =================================================================== */

const Ladrilhos = {

  PRETO: '#000',
  PRAZO_MS: 15000,             /* espera de uma resposta do servidor */
  ESPERA_NOVA_TENTATIVA: 4000,
  MAXIMO_POR_PEDIDO: 256,      /* o mesmo limite do servidor */

  atual: null,
  ouvintes: [],
  contador: 0,                 /* cada mapa novo ganha um número */

  ouvir: function (fn) {
    if (this.ouvintes.indexOf(fn) === -1) this.ouvintes.push(fn);
  },

  avisar: function () {
    this.ouvintes.forEach(function (fn) { try { fn(); } catch (erro) { console.error(erro); } });
  },

  /* O que a tela usa. Chamado a cada redesenho: confere se algo mudou e,
     se mudou, pede ao servidor — sem bloquear o desenho. */
  daCena: function (cena) {
    if (!cena || typeof cena.mapa !== 'string' || !cena.mapa) { this.descartar(); return null; }
    const chave = cena.id + '|' + cena.mapa;
    if (!this.atual || this.atual.chave !== chave) this.comecar(cena, chave);
    const a = this.atual;

    /* A exploração de agora: o que deixou de estar explorado fica preto
       já, antes de o servidor responder. */
    const nevoa = cena.nevoa;
    const sinal = nevoa === null || nevoa === undefined ? '*' : (nevoa && typeof nevoa.exploradas === 'string' ? nevoa.exploradas : '?');
    const agora = this.exploradasDe(cena);
    if (a.plano) this.apagarEscondidas(a, a.exploradas, agora);
    a.exploradas = agora;

    const conexao = typeof Conexao !== 'undefined' && Conexao.socket ? Conexao.socket.id : null;
    /* Mapa recusado de vez: a névoa mudar não muda a resposta. */
    const deVez = a.estado === 'incompativel';
    if ((sinal !== a.sinal && !deVez) || conexao !== a.conexao || a.estado === 'erro') {
      a.sinal = sinal;
      a.conexao = conexao;
      this.sincronizar(a);
    }
    return { canvas: a.canvas, estado: a.estado, numero: a.numero };
  },

  /* As células exploradas (Uint8Array, 1 = à mostra), ou null = tudo à
     mostra (cena sem névoa). Na dúvida, tudo escondido. */
  exploradasDe: function (cena) {
    const n = cena.nevoa;
    if (n === null || n === undefined) return null;
    if (typeof Nevoa !== 'undefined' && n && typeof n === 'object' && Nevoa.textoValido(n.exploradas)) {
      return Nevoa.doTexto(n.exploradas, cena.colunas, cena.linhas).celulas;
    }
    return new Uint8Array(Math.max(0, cena.colunas * cena.linhas));
  },

  comecar: function (cena, chave) {
    this.descartar();
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    canvas.className = 'mapa-ladrilhos';
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = this.PRETO;
    ctx.fillRect(0, 0, 1, 1);
    this.contador++;
    this.atual = {
      chave: chave, cenaId: cena.id, numero: this.contador,
      canvas: canvas, ctx: ctx, estado: 'carregando',
      versao: null, plano: null, blocos: new Map(), marcas: new Map(),
      pedidos: 0, pintadoPor: new Map(),   /* nome → número do pedido que o pintou */
      exploradas: undefined, sinal: undefined, conexao: undefined,
      ocupado: false, deNovo: false, relogio: null, vivo: true
    };
  },

  descartar: function () {
    const a = this.atual;
    if (!a) return;
    a.vivo = false;
    clearTimeout(a.relogio);
    /* Largura 0: o navegador solta a memória do canvas na hora. */
    a.canvas.width = 0;
    a.canvas.height = 0;
    if (a.canvas.parentNode) a.canvas.parentNode.removeChild(a.canvas);
    this.atual = null;
    this.avisar();
  },

  /* Um pedido ao servidor, com prazo. */
  pedir: function (evento, dados) {
    const self = this;
    return new Promise(function (resolver) {
      if (typeof Conexao === 'undefined' || !Conexao.socket || !Conexao.socket.connected || !Conexao.entrou) {
        resolver({ erro: 'Sem conexão com a mesa.', semConexao: true });
        return;
      }
      Conexao.socket.timeout(self.PRAZO_MS).emit(evento, dados, function (erroDeTempo, resposta) {
        if (erroDeTempo) resolver({ erro: 'O servidor não respondeu.' });
        else resolver(resposta && typeof resposta === 'object' ? resposta : { erro: 'Resposta inválida.' });
      });
    });
  },

  /* Uma rodada: o plano; depois, só os blocos cuja marca mudou.
     Uma rodada por vez (o servidor também só atende um pedido de
     ladrilhos por vez por conexão); o que mudar no meio pede outra. */
  sincronizar: function (a) {
    const self = this;
    if (a.ocupado) { a.deNovo = true; return; }
    a.ocupado = true;
    a.deNovo = false;
    clearTimeout(a.relogio);

    this.rodada(a).then(function (resultado) {
      a.ocupado = false;
      if (!a.vivo) return;
      if (resultado.erro && resultado.codigo === 'mapaIncompativel') {
        a.estado = 'incompativel';
        a.erro = resultado.erro;
        self.avisar();
        return;
      }
      if (resultado.erro) {
        a.estado = 'erro';
        a.erro = resultado.erro;
        self.avisar();
        /* Sem conexão: a reconexão traz uma visão nova e um socket novo,
           e o daCena pede de novo. Outro erro: tenta mais tarde. */
        if (!resultado.semConexao) {
          a.relogio = setTimeout(function () { if (a.vivo) self.sincronizar(a); }, self.ESPERA_NOVA_TENTATIVA);
        }
        return;
      }
      if (a.deNovo || resultado.deNovo) { self.sincronizar(a); return; }
      a.estado = 'pronto';
      self.avisar();
    });
  },

  rodada: function (a) {
    const self = this;
    return this.pedir('mapa:plano', { cenaId: a.cenaId }).then(function (plano) {
      if (!a.vivo) return {};
      if (plano.erro) return plano;
      if (!self.planoValido(plano)) return { erro: 'Plano inválido.' };
      if (plano.versao !== a.versao) self.vestir(a, plano);

      /* Os blocos sem nada visível: pretos aqui mesmo. Os outros cuja
         marca mudou: pedidos ao servidor. */
      const faltam = [];
      const numero = ++a.pedidos;
      plano.blocos.forEach(function (b) {
        const nome = b[0], marca = b[5];
        if (a.marcas.get(nome) === marca) return;
        if (marca === 0) { self.pintar(a, nome, null); a.marcas.set(nome, 0); a.pintadoPor.set(nome, numero); }
        else faltam.push(nome);
      });
      if (faltam.length === 0) { self.avisar(); return {}; }

      const lotes = [];
      for (let i = 0; i < faltam.length; i += self.MAXIMO_POR_PEDIDO) lotes.push(faltam.slice(i, i + self.MAXIMO_POR_PEDIDO));
      let corrente = Promise.resolve({});
      lotes.forEach(function (lote) {
        corrente = corrente.then(function (r) {
          if (r.erro || r.deNovo || !a.vivo) return r;
          return self.lote(a, lote);
        });
      });
      return corrente;
    });
  },

  lote: function (a, nomes) {
    const self = this;
    const numero = ++a.pedidos;
    const versao = a.versao;
    return this.pedir('mapa:ladrilhos', { cenaId: a.cenaId, versao: versao, blocos: nomes }).then(function (r) {
      if (!a.vivo) return {};
      if (r.mudou) return { deNovo: true };
      if (r.erro) return r;
      if (r.versao !== a.versao || !Array.isArray(r.ladrilhos)) return { deNovo: true };
      /* Os JPEGs vêm juntos em "dados" (um anexo só: o Socket.IO do
         navegador não aceita mais de 10 por mensagem); cada ladrilho
         diz onde começa e quanto mede. */
      const dados = r.dados instanceof ArrayBuffer ? new Uint8Array(r.dados) : ArrayBuffer.isView(r.dados) ? new Uint8Array(r.dados.buffer, r.dados.byteOffset, r.dados.byteLength) : null;
      return Promise.all(r.ladrilhos.map(function (l) {
        if (!Array.isArray(l) || !a.blocos.has(l[0])) return null;
        if (!l[1]) return { nome: l[0], marca: 0, imagem: null };
        const inicio = l[2], tamanho = l[3];
        if (!dados || !Number.isInteger(inicio) || !Number.isInteger(tamanho) || inicio < 0 || tamanho <= 0 || inicio + tamanho > dados.length) return null;
        return self.decodificar(dados.subarray(inicio, inicio + tamanho)).then(function (imagem) {
          return { nome: l[0], marca: l[1], imagem: imagem };
        }, function () { return null; });
      })).then(function (prontos) {
        /* Pintar só se ainda vale: o mesmo mapa (a versão não mudou
           durante a decodificação) e nenhum pedido mais NOVO já pintou
           este bloco. E cada ladrilho passa pela exploração de AGORA. */
        prontos.forEach(function (p) {
          if (!p) return;
          const vale = a.vivo && a.versao === versao && !((a.pintadoPor.get(p.nome) || 0) > numero);
          if (vale) {
            self.pintar(a, p.nome, p.imagem);
            if (p.imagem) self.cobrirBloco(a, p.nome);
            a.marcas.set(p.nome, p.marca);
            a.pintadoPor.set(p.nome, numero);
          }
          if (p.imagem && p.imagem.close) p.imagem.close();
        });
        /* Algum ladrilho não decodificou: a marca dele fica sem
           atualizar, e a próxima rodada pede de novo. */
        if (prontos.some(function (p) { return !p; })) return { erro: 'Um pedaço do mapa não chegou.' };
        self.avisar();
        return {};
      });
    });
  },

  decodificar: function (bytes) {
    if (!(bytes instanceof ArrayBuffer) && !ArrayBuffer.isView(bytes)) return Promise.reject(new Error('sem bytes'));
    return createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
  },

  planoValido: function (p) {
    const inteiro = function (v, min, max) { return Number.isInteger(v) && v >= min && v <= max; };
    return typeof p.versao === 'string' && inteiro(p.largura, 1, 8192) && inteiro(p.altura, 1, 8192)
      && inteiro(p.colunas, 1, 200) && inteiro(p.linhas, 1, 200)
      && [p.qx, p.qy, p.sx, p.sy].every(Number.isFinite) && p.sx > 0 && p.sy > 0
      && Array.isArray(p.blocos) && p.blocos.every(function (b) {
        return Array.isArray(b) && b.length === 6 && typeof b[0] === 'string'
          && [b[1], b[2], b[3], b[4]].every(Number.isInteger);
      });
  },

  /* Versão nova do mapa (imagem ou calibração diferentes): o canvas é
     zerado no tamanho novo, e nenhuma marca antiga vale mais. */
  vestir: function (a, plano) {
    a.versao = plano.versao;
    a.plano = plano;
    a.marcas = new Map();
    a.pintadoPor = new Map();
    a.blocos = new Map();
    plano.blocos.forEach(function (b) { a.blocos.set(b[0], { x: b[1], y: b[2], largura: b[3], altura: b[4] }); });
    a.canvas.width = plano.largura;              /* mudar a largura limpa o canvas */
    a.canvas.height = plano.altura;
    a.ctx.fillStyle = this.PRETO;
    a.ctx.fillRect(0, 0, plano.largura, plano.altura);

    /* De que célula é cada coluna e cada linha de pixels: a mesma conta
       do servidor (o centro do pixel, ladrilhos-trabalho.js). */
    const faixas = function (tamanho, q, s, total) {
      const inicio = new Int32Array(total).fill(-1), fim = new Int32Array(total).fill(-1);
      let foraAntes = 0, foraDepois = tamanho;
      for (let p = 0; p < tamanho; p++) {
        const c = Math.floor(q + (p + 0.5) / s);
        if (c < 0) { foraAntes = p + 1; continue; }
        if (c >= total) { if (foraDepois === tamanho) foraDepois = p; continue; }
        if (inicio[c] === -1) inicio[c] = p;
        fim[c] = p + 1;
      }
      return { inicio: inicio, fim: fim, antes: foraAntes, depois: foraDepois };
    };
    a.px = faixas(plano.largura, plano.qx, plano.sx, plano.colunas);
    a.py = faixas(plano.altura, plano.qy, plano.sy, plano.linhas);
    a.margemVisivel = null;
    this.avisar();
  },

  /* Um bloco: a imagem que veio, ou preto. */
  pintar: function (a, nome, imagem) {
    const b = a.blocos.get(nome);
    if (!b) return;
    if (imagem) {
      a.ctx.drawImage(imagem, b.x, b.y, b.largura, b.altura);
    } else {
      a.ctx.fillStyle = this.PRETO;
      a.ctx.fillRect(b.x, b.y, b.largura, b.altura);
    }
  },

  /* Um ladrilho recém-pintado, conferido com a exploração de AGORA
     (a.exploradas: a última visão que chegou). O ladrilho pode ter sido
     pedido antes de a Mestre esconder células: o que está escondido
     agora volta a preto, e a margem também, se a cena não está toda
     explorada. Exploração desconhecida = tudo escondido. */
  cobrirBloco: function (a, nome) {
    const p = a.plano, b = a.blocos.get(nome);
    if (!p || !b || !a.px || !a.py) return;
    const agora = a.exploradas;
    const total = p.colunas * p.linhas;
    const visivel = function (i) { return agora === null || (!!agora && agora[i] === 1); };
    let tudo = agora === null;
    if (!tudo && agora) { tudo = true; for (let i = 0; i < total; i++) if (agora[i] !== 1) { tudo = false; break; } }
    const x0 = b.x, x1 = b.x + b.largura, y0 = b.y, y1 = b.y + b.altura;
    const ctx = a.ctx;
    ctx.fillStyle = this.PRETO;
    const preto = function (rx0, ry0, rx1, ry1) {
      const ax = Math.max(rx0, x0), ay = Math.max(ry0, y0), bx = Math.min(rx1, x1), by = Math.min(ry1, y1);
      if (bx > ax && by > ay) ctx.fillRect(ax, ay, bx - ax, by - ay);
    };
    /* Só as colunas e linhas que cruzam o bloco (poucas: até 4×4). */
    const cols = [], lins = [];
    for (let c = 0; c < p.colunas; c++) if (a.px.inicio[c] >= 0 && a.px.inicio[c] < x1 && a.px.fim[c] > x0) cols.push(c);
    for (let l = 0; l < p.linhas; l++) if (a.py.inicio[l] >= 0 && a.py.inicio[l] < y1 && a.py.fim[l] > y0) lins.push(l);
    lins.forEach(function (l) {
      cols.forEach(function (c) {
        if (!visivel(l * p.colunas + c)) preto(a.px.inicio[c], a.py.inicio[l], a.px.fim[c], a.py.fim[l]);
      });
    });
    if (!tudo) {
      preto(0, 0, a.px.antes, p.altura);
      preto(a.px.depois, 0, p.largura, p.altura);
      preto(0, 0, p.largura, a.py.antes);
      preto(0, a.py.depois, p.largura, p.altura);
    }
  },

  /* O que estava explorado e deixou de estar: preto já. E a margem da
     imagem (fora da grade), que só aparece com a cena toda explorada. */
  apagarEscondidas: function (a, antes, agora) {
    const p = a.plano;
    if (!p || !a.px || antes === undefined) return;
    const ctx = a.ctx;
    const total = p.colunas * p.linhas;
    const visivel = function (m, i) { return m === null || m[i] === 1; };
    let pintou = false;
    ctx.fillStyle = this.PRETO;
    for (let i = 0; i < total; i++) {
      if (!visivel(antes, i) || visivel(agora, i)) continue;
      const c = i % p.colunas, l = (i - c) / p.colunas;
      const x0 = a.px.inicio[c], x1 = a.px.fim[c], y0 = a.py.inicio[l], y1 = a.py.fim[l];
      if (x0 < 0 || y0 < 0) continue;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      pintou = true;
    }
    const tudo = function (m) {
      if (m === null) return true;
      for (let i = 0; i < total; i++) if (m[i] !== 1) return false;
      return true;
    };
    if (tudo(antes) && !tudo(agora)) {
      const L = p.largura, A = p.altura;
      if (a.px.antes > 0) ctx.fillRect(0, 0, a.px.antes, A);
      if (a.px.depois < L) ctx.fillRect(a.px.depois, 0, L - a.px.depois, A);
      if (a.py.antes > 0) ctx.fillRect(0, 0, L, a.py.antes);
      if (a.py.depois < A) ctx.fillRect(0, a.py.depois, L, A - a.py.depois);
      pintou = true;
    }
    if (pintou) this.avisar();
  }
};

window.Ladrilhos = Ladrilhos;
