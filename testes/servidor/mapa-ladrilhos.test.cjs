/* O MAPA EM LADRILHOS, de ponta a ponta (MESA3D.md, etapa 6.3).
   Liga o server.js de verdade com a chave PLAINUS_MAPA_EM_LADRILHOS=1
   (visão sem endereço + tranca do /img + pedidos mapa:plano e
   mapa:ladrilhos) e conversa como os navegadores: o Mestre, a Ana e a
   Bia (de OUTRA mesa), pelo socket.

   O mapa da cena é VERDE (fora da grade, AZUL): no ladrilho que chega,
   o centro de cada célula explorada tem de ser verde e o de cada
   escondida, PRETO. Tudo o que sai do servidor (visões, cartões,
   respostas, erros, o log) é varrido atrás do resumo das imagens.
   Toda espera tem prazo. */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const jpeg = require('jpeg-js');
const { io } = require('socket.io-client');
const { estadoVazio } = require('../../publico/modelo.js');
const Nevoa = require('../../publico/nevoa.js');
const { novaSemente } = require('../../publico/acoes.js');

let falhas = 0;
const ok = (c, t) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + t); if (!c) falhas++; };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const comPrazo = (promessa, ms, oque) => Promise.race([promessa, new Promise((_, n) => setTimeout(() => n(new Error(oque + ': sem resposta em ' + ms / 1000 + ' s')), ms))]);

const PORTA = 3985;
const SITE = 'http://127.0.0.1:' + PORTA;
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'plainus-mapaladrilhos-'));
const servidor = spawn(process.execPath, [path.join(__dirname, '..', '..', 'server.js')], {
  env: Object.assign({}, process.env, { PORT: String(PORTA), DATA_DIR: pasta, PLAINUS_ESPERA_GRAVAR: '0', PLAINUS_PASTA_COPIAS: 'desligado', PLAINUS_MAPA_EM_LADRILHOS: '1' }),
  stdio: ['ignore', 'pipe', 'pipe']
});
let fala = '';
servidor.stdout.on('data', (d) => { fala += d; });
servidor.stderr.on('data', (d) => { fala += d; });
process.on('exit', () => { try { servidor.kill(); } catch (e) { /* já saiu */ } fs.rmSync(pasta, { recursive: true, force: true }); });

const post = (rota, corpo, cookie) => comPrazo(fetch(SITE + '/api/' + rota, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, cookie ? { Cookie: cookie } : {}), body: JSON.stringify(corpo) })
  .then(async (r) => ({ status: r.status, cookies: r.headers.getSetCookie(), corpo: await r.json().catch(() => null) })), 5000, 'POST ' + rota);
const get = (rota, cookie) => comPrazo(fetch(SITE + '/' + rota, { headers: cookie ? { Cookie: cookie } : {} })
  .then(async (r) => ({ status: r.status, cache: r.headers.get('cache-control'), bytes: Buffer.from(await r.arrayBuffer()) })), 5000, 'GET ' + rota);

/* Tudo o que cada conexão recebe fica guardado (para varrer atrás de vazamento). */
function conectar() {
  const s = io(SITE, { transports: ['websocket'], forceNew: true, reconnection: false });
  s.recebido = [];
  s.onAny((evento, ...args) => s.recebido.push(evento + ' ' + JSON.stringify(args)));
  return s;
}
const pedir = (s, evento, dados, ms) => comPrazo(new Promise((r) => s.emit(evento, dados, r)), ms || 10000, evento);
const conectou = (s) => comPrazo(new Promise((r) => { s.on('connect', () => r(true)); s.on('connect_error', () => r(false)); }), 5000, 'conectar');
const ultimaVisao = (s) => { for (let i = s.recebido.length - 1; i >= 0; i--) if (s.recebido[i].startsWith('mesa ')) return JSON.parse(s.recebido[i].slice(5))[0]; return null; };

/* Uma imagem: o mapa (verde dentro da grade, azul na margem). */
function imagem(largura, altura, cor) {
  const data = Buffer.alloc(largura * altura * 4);
  for (let i = 0; i < largura * altura; i++) { data[i * 4] = cor[0]; data[i * 4 + 1] = cor[1]; data[i * 4 + 2] = cor[2]; data[i * 4 + 3] = 255; }
  return 'data:image/jpeg;base64,' + Buffer.from(jpeg.encode({ data, width: largura, height: altura }, 90).data).toString('base64');
}

/* Remonta os ladrilhos recebidos e devolve a cor no centro de cada célula. */
function centros(plano, resposta) {
  const tela = new Uint8Array(plano.largura * plano.altura * 3);
  const lugar = new Map(plano.blocos.map((b) => [b[0], b]));
  const dados = Buffer.from(resposta.dados || []);
  resposta.ladrilhos.forEach(([nome, marca, inicio, tamanho]) => {
    if (!marca) return;
    const [, x, y, w, h] = lugar.get(nome);
    const d = jpeg.decode(dados.subarray(inicio, inicio + tamanho), { useTArray: true, formatAsRGBA: false });
    if (d.width !== w || d.height !== h) throw new Error('ladrilho ' + nome + ' com tamanho errado');
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const o = ((y + j) * plano.largura + x + i) * 3, k = (j * w + i) * 3;
      tela[o] = d.data[k]; tela[o + 1] = d.data[k + 1]; tela[o + 2] = d.data[k + 2];
    }
  });
  return (c, l) => {
    const x = Math.floor((c + 0.5 - plano.qx) * plano.sx), y = Math.floor((l + 0.5 - plano.qy) * plano.sy);
    const k = (y * plano.largura + x) * 3;
    return [tela[k], tela[k + 1], tela[k + 2]];
  };
}
const ehVerde = (p) => p[1] > 170 && p[0] < 80 && p[2] < 80;
const ehPreto = (p) => Math.max(p[0], p[1], p[2]) < 20;

/* Confere a cena inteira contra uma exploração (1 = explorada). */
async function conferirMapa(s, cenaId, explorada, rotulo) {
  const plano = await pedir(s, 'mapa:plano', { cenaId });
  if (plano.erro) { ok(false, rotulo + ': o plano veio com erro "' + plano.erro + '"'); return null; }
  const nomes = plano.blocos.map((b) => b[0]);
  const r = await pedir(s, 'mapa:ladrilhos', { cenaId, versao: plano.versao, blocos: nomes }, 30000);
  if (r.erro) { ok(false, rotulo + ': os ladrilhos vieram com erro "' + r.erro + '"'); return null; }
  const cor = centros(plano, r);
  const erros = [];
  for (let l = 0; l < plano.linhas; l++) for (let c = 0; c < plano.colunas; c++) {
    const v = explorada[l * plano.colunas + c] === 1;
    const p = cor(c, l);
    if (v && !ehVerde(p)) erros.push('explorada ' + c + ',' + l + ' sem o mapa ' + p);
    if (!v && !ehPreto(p)) erros.push('ESCONDIDA ' + c + ',' + l + ' com ' + p);
  }
  ok(erros.length === 0, rotulo + ': cada célula certa no ladrilho (' + (erros.slice(0, 3).join('; ') || plano.colunas * plano.linhas + ' células') + ')');
  return { plano, r };
}

(async function () {
  for (let i = 0; i < 80 && !fala.includes('no ar'); i++) await espera(100);
  ok(fala.includes('no ar'), 'o servidor liga com a chave do mapa em ladrilhos');

  /* ---- a mesa: s1 (em jogo, névoa com uma sala), s2 (outra imagem), s3 (sem imagem) ---- */
  const exp = Nevoa.forma(12, 8, { forma: 'retangulo', de: { col: 1, lin: 1 }, ate: { col: 4, lin: 3 } });
  const base = estadoVazio();
  base.campanha.nome = 'Ladrilhos'; base.mestre.nome = 'Thiago';
  base.cenas.push({ id: 's1', nome: 'Cripta', colunas: 12, linhas: 8, paredes: [], tokens: [], imagem: imagem(480, 320, [0, 255, 0]), nevoa: { ativa: true, exploradas: Nevoa.paraTexto(exp) } });
  base.cenas.push({ id: 's2', nome: 'Salão', colunas: 12, linhas: 8, paredes: [], tokens: [], imagem: imagem(480, 320, [0, 250, 10]) });
  base.cenas.push({ id: 's3', nome: 'Vazio', colunas: 6, linhas: 4, paredes: [], tokens: [] });
  base.cenaAtual = 's1';
  const criada = (await post('campanhas', { estado: base })).corpo;
  const { id, codigo, chave } = criada;
  const base2 = estadoVazio(); base2.campanha.nome = 'Outra'; base2.mestre.nome = 'Bia';
  base2.cenas.push({ id: 's9', nome: 'Torre', colunas: 8, linhas: 5, paredes: [], tokens: [], imagem: imagem(320, 200, [0, 240, 20]) });
  base2.cenaAtual = 's9';
  const outra = (await post('campanhas', { estado: base2 })).corpo;

  const mestre = conectar(); await conectou(mestre);
  ok((await pedir(mestre, 'entrar', { campanhaId: id, papel: 'mestre', chave })).ok, 'o Mestre entra');
  await espera(300);
  const estado = JSON.parse(mestre.recebido.filter((x) => x.startsWith('mesa ')).pop().slice(5))[0].estado;
  const resumos = estado.cenas.filter((c) => c.imagem).map((c) => c.imagem.slice(4, 68));
  ok(resumos.length === 2 && resumos.every((r) => /^[0-9a-f]{64}$/.test(r)), 'o Mestre recebe os endereços dos dois mapas (ele vê tudo)');
  const mestre2 = conectar(); await conectou(mestre2);
  await pedir(mestre2, 'entrar', { campanhaId: outra.id, papel: 'mestre', chave: outra.chave });
  await espera(200);
  const resumoOutra = JSON.parse(mestre2.recebido.filter((x) => x.startsWith('mesa ')).pop().slice(5))[0].estado.cenas[0].imagem.slice(4, 68);
  resumos.push(resumoOutra);

  const anaE = (await post('entrar', { codigo, nome: 'Ana' })).corpo;
  const bia = (await post('entrar', { codigo: (await post('cartoes', { mesas: [{ campanhaId: outra.id, papel: 'mestre', chave: outra.chave }] })).corpo.cartoes[0].codigo, nome: 'Bia' })).corpo;
  const ana = conectar(); await conectou(ana);
  ok((await pedir(ana, 'entrar', { campanhaId: id, papel: 'jogador', jogadorId: anaE.jogadorId, chave: anaE.chave })).ok, 'a Ana entra na mesa');
  const biaS = conectar(); await conectou(biaS);
  ok((await pedir(biaS, 'entrar', { campanhaId: outra.id, papel: 'jogador', jogadorId: bia.jogadorId, chave: bia.chave })).ok, 'a Bia entra na OUTRA mesa');
  await espera(300);

  /* ================= a visão sem endereço ================= */
  const v = ultimaVisao(ana).visao;
  /* "mapa" é uma marca opaca (etapa 6.4): 16 letras do HMAC, nada do resumo. */
  ok(v.cena.id === 's1' && v.cena.imagem === null && typeof v.cena.mapa === 'string' && /^[0-9a-f]{16}$/.test(v.cena.mapa) && resumos.every((r) => r.indexOf(v.cena.mapa) === -1), 'a visão da Ana: cena sem o endereço da imagem, com a marca opaca do mapa');
  const cartoes = await post('cartoes', { mesas: [{ campanhaId: id, papel: 'jogador', jogadorId: anaE.jogadorId, chave: anaE.chave }] });
  ok(cartoes.corpo.cartoes[0].fundo === null && !(cartoes.cookies || []).length, 'o cartão da Ana: sem fundo e sem cookie');

  /* ================= /img: o Mestre sim, a Ana não ================= */
  ok((await get('img/' + resumos[0] + '.jpg')).status === 404, '/img do mapa sem cookie (como a Ana teria): 404');
  const cookieMestre = (await post('imagens/mestre', { campanhaId: id, chave })).cookies[0].split(';')[0];
  const doMestre = await get('img/' + resumos[0] + '.jpg', cookieMestre);
  ok(doMestre.status === 200 && doMestre.bytes[0] === 0xFF && doMestre.cache === 'private, no-cache', '/img do mapa com o cookie do Mestre: entregue, e "private, no-cache" (cada uso pergunta de novo)');
  ok((await post('imagens/mestre', { campanhaId: id, chave: anaE.chave })).status === 403, 'a chave da Ana não ganha o cookie');

  /* ================= o jogador autorizado: só o que pode ================= */
  const r1 = await conferirMapa(ana, 's1', exp.celulas, 'Ana, sala explorada');
  const planoA = r1.plano;
  ok(/^[0-9a-f]{24}$/.test(planoA.versao) && planoA.blocos.some((b) => b[5] === 0) && planoA.blocos.some((b) => /^[0-9a-f]{16}$/.test(b[5])), 'o plano: versão opaca, e cada bloco com uma marca opaca (0 = nada visível)');
  ok(r1.r.ladrilhos.filter((l) => !l[1]).every((l) => l.length === 2), 'blocos sem nada explorado: só o nome, sem imagem nenhuma');
  /* Um anexo binário só por resposta (etapa 6.4): o Socket.IO do
     navegador derruba a conexão com mais de 10 anexos numa mensagem. */
  const comImagem = r1.r.ladrilhos.filter((l) => l[1]);
  ok(Buffer.isBuffer(r1.r.dados) && comImagem.every((l) => l.length === 4 && Number.isInteger(l[2]) && Number.isInteger(l[3])) && comImagem.reduce((s, l) => s + l[3], 0) === r1.r.dados.length && comImagem.every((l) => r1.r.dados[l[2]] === 0xFF && r1.r.dados[l[2] + 1] === 0xD8), 'os JPEGs vêm juntos num Buffer só (' + comImagem.length + ' ladrilhos, ' + r1.r.dados.length + ' bytes), cada um com início e tamanho');

  /* ================= quem não pode ================= */
  ok(/Só o painel do jogador/.test((await pedir(mestre, 'mapa:plano', { cenaId: 's1' })).erro || ''), 'o Mestre pedindo ladrilhos: recusado (ele usa /img)');
  const ninguem = conectar(); await conectou(ninguem);
  ok(!!(await pedir(ninguem, 'mapa:plano', { cenaId: 's1' })).erro, 'conexão que não entrou em mesa nenhuma: recusada');
  const e2 = await pedir(ana, 'mapa:plano', { cenaId: 's2' });
  const e9 = await pedir(ana, 'mapa:plano', { cenaId: 's9' });
  ok(e2.erro === 'Essa cena não está em jogo.' && e9.erro === e2.erro, 'a Ana pedindo a cena que não está em jogo (s2) e a de OUTRA mesa (s9): a mesma recusa');
  ok((await pedir(biaS, 'mapa:plano', { cenaId: 's1' })).erro === 'Essa cena não está em jogo.', 'a Bia (outra mesa) pedindo a cena da Ana: recusada');
  const biaPlano = await pedir(biaS, 'mapa:plano', { cenaId: 's9' });
  ok(!biaPlano.erro && biaPlano.versao !== planoA.versao, 'a Bia recebe o plano da cena DELA (outra versão)');
  ok((await pedir(biaS, 'mapa:ladrilhos', { cenaId: 's9', versao: planoA.versao, blocos: ['0,0'] })).mudou === true, 'a Bia usando a versão do mapa da Ana: "o mapa mudou" (não serve para nada)');

  /* ================= pedidos adulterados, inválidos, excessivos ================= */
  const ruins = [
    ['blocos não é lista', { cenaId: 's1', versao: planoA.versao, blocos: '0,0' }],
    ['lista vazia', { cenaId: 's1', versao: planoA.versao, blocos: [] }],
    ['257 blocos', { cenaId: 's1', versao: planoA.versao, blocos: Array.from({ length: 257 }, (_, i) => i + ',0') }],
    ['nome fora do formato', { cenaId: 's1', versao: planoA.versao, blocos: ['0;0'] }],
    ['repetido', { cenaId: 's1', versao: planoA.versao, blocos: ['0,0', '0,0'] }],
    ['bloco que não existe', { cenaId: 's1', versao: planoA.versao, blocos: ['50,50'] }],
    ['cenaId que não é texto', { cenaId: { $ne: 1 }, versao: planoA.versao, blocos: ['0,0'] }],
    ['versão inventada', { cenaId: 's1', versao: 'f'.repeat(24), blocos: ['0,0'] }],
    ['sem versão', { cenaId: 's1', blocos: ['0,0'] }]
  ];
  for (const [rotulo, dados] of ruins) {
    const r = await pedir(ana, 'mapa:ladrilhos', dados);
    ok(!!r.erro && !r.ladrilhos, 'pedido ruim (' + rotulo + '): recusado — "' + r.erro + '"');
  }
  ok(!!(await pedir(ana, 'mapa:plano', 'lixo')).erro && !!(await pedir(ana, 'mapa:plano', null)).erro, 'plano pedido com lixo: recusado');
  /* ================= a exploração muda: a resposta acompanha ================= */
  const todos = planoA.blocos.map((b) => b[0]);
  const marcasAntes = new Map(planoA.blocos.map((b) => [b[0], b[5]]));
  const mais = Nevoa.forma(12, 8, { forma: 'retangulo', de: { col: 8, lin: 5 }, ate: { col: 10, lin: 6 } });
  ok(!(await pedir(mestre, 'acao', { nome: 'pintarNevoa', dados: { cenaId: 's1', modo: 'revelar', celulas: Nevoa.paraTexto(mais) }, semente: novaSemente() })).erro, 'o Mestre revela outro canto (8–10, 5–6)');
  await espera(200);
  /* Dois ao mesmo tempo na mesma conexão, com um bloco que ainda não
     existe (o worker tem trabalho): o segundo espera a vez. */
  const [x1, x2] = await Promise.all([pedir(ana, 'mapa:ladrilhos', { cenaId: 's1', versao: planoA.versao, blocos: todos }), pedir(ana, 'mapa:ladrilhos', { cenaId: 's1', versao: planoA.versao, blocos: todos })]);
  ok((!!x1.ladrilhos && x2.erro === 'Espere o pedido anterior.') || (!!x2.ladrilhos && x1.erro === 'Espere o pedido anterior.'), 'dois pedidos de ladrilhos ao mesmo tempo na mesma conexão: um espera a vez');
  const agora = Nevoa.unir(exp, mais);
  const r2 = await conferirMapa(ana, 's1', agora.celulas, 'depois de revelar');
  const mudaram = r2.plano.blocos.filter((b) => marcasAntes.get(b[0]) !== b[5]).map((b) => b[0]);
  ok(r2.plano.versao === planoA.versao && mudaram.length > 0 && mudaram.length < r2.plano.blocos.length, 'a versão do mapa é a mesma; só as marcas dos blocos tocados mudaram (' + mudaram.join(' ') + ')');
  ok(!!(await pedir(mestre, 'acao', { nome: 'pintarNevoa', dados: { cenaId: 's1', modo: 'esconder', celulas: Nevoa.paraTexto(mais) }, semente: novaSemente() })) && true, 'o Mestre esconde o canto de novo');
  await espera(200);
  /* Uma célula escondida de novo não volta pelos ladrilhos — nem pedindo
     com a marca antiga (a marca não é pedida: a resposta é a de agora). */
  await conferirMapa(ana, 's1', exp.celulas, 'escondido de novo (a célula não é recuperável)');

  /* ================= reconexão ================= */
  ana.disconnect();
  const ana2 = conectar(); await conectou(ana2);
  ok((await pedir(ana2, 'entrar', { campanhaId: id, papel: 'jogador', jogadorId: anaE.jogadorId, chave: anaE.chave })).ok, 'a Ana reconecta');
  const pRe = await pedir(ana2, 'mapa:plano', { cenaId: 's1' });
  ok(pRe.versao === planoA.versao, 'depois de reconectar: o mesmo plano, a mesma versão');

  /* ================= troca de cena e de calibração ================= */
  await pedir(mestre, 'acao', { nome: 'escolherCena', dados: { id: 's2' }, semente: novaSemente() });
  await espera(300);
  ok(ultimaVisao(ana2).visao.cena.id === 's2' && ultimaVisao(ana2).visao.cena.imagem === null, 'o Mestre troca para s2: a visão da Ana muda de cena, ainda sem endereço');
  ok((await pedir(ana2, 'mapa:ladrilhos', { cenaId: 's1', versao: planoA.versao, blocos: ['0,0'] })).erro === 'Essa cena não está em jogo.', 'pedir a cena antiga (s1): recusado');
  await conferirMapa(ana2, 's2', new Uint8Array(96).fill(1), 's2 sem névoa (cena antiga): o mapa inteiro');
  const pS2 = await pedir(ana2, 'mapa:plano', { cenaId: 's2' });
  const marcaS2 = ultimaVisao(ana2).visao.cena.mapa;
  await pedir(mestre, 'acao', { nome: 'salvarCena', dados: { id: 's2', nome: 'Salão', colunas: 12, linhas: 8, grade: { x0: 0.05, y0: 0.05, lado: 0.08, proporcao: 0.66 } }, semente: novaSemente() });
  await espera(300);
  ok(typeof marcaS2 === 'string' && ultimaVisao(ana2).visao.cena.mapa !== marcaS2 && /^[0-9a-f]{16}$/.test(ultimaVisao(ana2).visao.cena.mapa), 'nova calibração: a marca do mapa na visão muda (o navegador descarta os ladrilhos antigos)');
  const pS2b = await pedir(ana2, 'mapa:plano', { cenaId: 's2' });
  ok(!pS2b.erro && pS2b.versao !== pS2.versao && (await pedir(ana2, 'mapa:ladrilhos', { cenaId: 's2', versao: pS2.versao, blocos: [pS2.blocos[0][0]] })).mudou === true, 'nova calibração: versão nova; a versão velha → "o mapa mudou"');
  await pedir(mestre, 'acao', { nome: 'escolherCena', dados: { id: 's3' }, semente: novaSemente() });
  await espera(300);
  ok((await pedir(ana2, 'mapa:plano', { cenaId: 's3' })).erro === 'Esta cena não tem mapa.' && ultimaVisao(ana2).visao.cena.mapa === false, 'cena sem imagem: "mapa: false" e nenhum plano');

  /* ================= acesso que deixa de valer ================= */
  await pedir(mestre, 'acao', { nome: 'escolherCena', dados: { id: 's1' }, semente: novaSemente() });
  await espera(200);
  const fora = new Promise((r) => ana2.on('fora', () => r(true)));
  const lib = await post('liberar', { campanhaId: id, chave, jogadorId: anaE.jogadorId });
  ok(lib.status === 200 && await comPrazo(fora, 5000, 'fora').catch(() => false), 'o Mestre libera o lugar da Ana: a conexão dela sai da mesa');
  const ana3 = conectar(); await conectou(ana3);
  ok(!!(await pedir(ana3, 'entrar', { campanhaId: id, papel: 'jogador', jogadorId: anaE.jogadorId, chave: anaE.chave })).erro && !!(await pedir(ana3, 'mapa:plano', { cenaId: 's1' })).erro, '…e a chave velha não entra nem pede mapa');

  /* ================= excesso: o teto de pedidos da conexão ================= */
  const biaPedidos = [];
  for (let i = 0; i < 320; i++) biaPedidos.push(pedir(biaS, 'mapa:plano', { cenaId: 's9' }, 20000));
  const respostas = await Promise.all(biaPedidos);
  ok(respostas.some((r) => r.erro === 'Pedidos demais.'), 'mais de 300 pedidos por minuto na mesma conexão: "Pedidos demais."');

  /* ================= vazamentos: tudo o que saiu ================= */
  await espera(300);
  const tudoQueAnaViu = [ana, ana2, ana3, biaS, ninguem].map((s) => s.recebido.join('\n')).join('\n');
  const cartoesTexto = JSON.stringify(cartoes.corpo);
  const vazou = resumos.filter((r) => tudoQueAnaViu.includes(r) || cartoesTexto.includes(r) || fala.includes(r));
  ok(vazou.length === 0, 'nenhum resumo de imagem nas visões, eventos, respostas e erros dos jogadores, nos cartões nem no log do servidor');
  ok(!/img\/[0-9a-f]{64}/.test(tudoQueAnaViu.replace(/"foto":"img\/[0-9a-f]{64}\.jpg"/g, '')), 'nenhum endereço img/… de mapa em nada que os jogadores receberam');

  [mestre, mestre2, ana2, ana3, biaS, ninguem].forEach((s) => s.disconnect());
  console.log(falhas ? '\n' + falhas + ' FALHAS' : '\nO mapa em ladrilhos: certo.');
  process.exit(falhas ? 1 : 0);
})().catch((erro) => { console.log('FALHA ' + (erro && erro.stack || erro)); process.exit(1); });
