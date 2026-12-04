/* O MAPA de uma cena só sai para o Mestre (servidor/acesso-imagens.js,
   MESA3D.md etapa 6.1). Liga o server.js de verdade, numa pasta de
   dados temporária, com a tranca LIGADA (PLAINUS_TRAVA_IMAGENS=1) — e,
   no fim, um segundo servidor sem ela: tudo como antes.

   Confere: /img recusa o mapa sem cookie (404, como imagem que não
   existe) e entrega retrato; o cookie só sai para a chave do Mestre,
   assinado, HttpOnly, SameSite=Strict, Path=/img; cookie adulterado,
   de outra campanha ou de uma chave de Mestre que saiu não abre; os
   cartões do jogador não levam o fundo. Toda espera tem prazo. */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { io } = require('socket.io-client');
const { estadoVazio } = require('../../publico/modelo.js');

let falhas = 0;
const ok = (c, t) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + t); if (!c) falhas++; };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const comPrazo = (promessa, ms, oque) => Promise.race([promessa, new Promise((_, n) => setTimeout(() => n(new Error(oque + ': sem resposta em ' + ms / 1000 + ' s')), ms))]);

/* Um "JPEG" com a assinatura certa (o servidor confere só ela e o tamanho). */
const jpeg = (tamanho, semente) => {
  const b = Buffer.alloc(tamanho, semente);
  b[0] = 0xFF; b[1] = 0xD8; b[2] = 0xFF; b[3] = 0xE0;
  return { texto: 'data:image/jpeg;base64,' + b.toString('base64'), bytes: b };
};

const pastas = [];
const servidores = [];
process.on('exit', () => {
  servidores.forEach((s) => { try { s.kill(); } catch (e) { /* já saiu */ } });
  pastas.forEach((p) => fs.rmSync(p, { recursive: true, force: true }));
});

async function ligar(porta, trava) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'plainus-imgmestre-'));
  pastas.push(pasta);
  const s = spawn(process.execPath, [path.join(__dirname, '..', '..', 'server.js')], {
    env: Object.assign({}, process.env, { PORT: String(porta), DATA_DIR: pasta, PLAINUS_ESPERA_GRAVAR: '0', PLAINUS_PASTA_COPIAS: 'desligado', PLAINUS_TRAVA_IMAGENS: trava ? '1' : '0', PLAINUS_MAPA_EM_LADRILHOS: '0' }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  servidores.push(s);
  let fala = '';
  s.stdout.on('data', (d) => { fala += d; });
  s.stderr.on('data', (d) => { fala += d; });
  for (let i = 0; i < 80 && !fala.includes('no ar'); i++) await espera(100);
  const SITE = 'http://127.0.0.1:' + porta;
  const post = (rota, corpo, cabecalhos) => comPrazo(fetch(SITE + '/api/' + rota, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, cabecalhos || {}), body: JSON.stringify(corpo) })
    .then(async (r) => ({ status: r.status, cookies: r.headers.getSetCookie(), corpo: await r.json().catch(() => null) })), 5000, 'POST ' + rota);
  const get = (rota, cookie) => comPrazo(fetch(SITE + '/' + rota, { headers: cookie ? { Cookie: cookie } : {} })
    .then(async (r) => ({ status: r.status, bytes: Buffer.from(await r.arrayBuffer()) })), 5000, 'GET ' + rota);
  return { SITE, pasta, post, get, no: fala.includes('no ar') };
}

/* A campanha que o Mestre vê, pelo socket (o mesmo caminho da tela). */
async function campanhaDoMestre(SITE, id, chave) {
  const s = io(SITE, { transports: ['websocket'], forceNew: true, reconnection: false });
  const pacotes = [];
  s.on('mesa', (p) => pacotes.push(p));
  await comPrazo(new Promise((r) => s.on('connect', r)), 5000, 'conectar');
  const r = await comPrazo(new Promise((ok) => s.emit('entrar', { campanhaId: id, papel: 'mestre', chave }, ok)), 5000, 'entrar');
  for (let i = 0; i < 50 && !pacotes.length; i++) await espera(100);
  s.disconnect();
  return r && r.ok && pacotes.length ? pacotes[pacotes.length - 1].estado : null;
}

/* "rl_img_c…=valor" do Set-Cookie, e os atributos dele. */
const lerCookie = (linhas, id) => {
  const linha = (linhas || []).find((l) => l.startsWith('rl_img_' + id + '='));
  if (!linha) return null;
  return { par: linha.split(';')[0], linha };
};

(async function () {
  /* ================= com a tranca ligada ================= */
  const A = await ligar(3987, true);
  ok(A.no, 'o servidor liga (tranca ligada)');

  const mapa = jpeg(40000, 7);
  const retrato = jpeg(6000, 9);
  const base = estadoVazio();
  base.campanha.nome = 'Mapas trancados'; base.mestre.nome = 'Thiago';
  base.cenas.push({ id: 's1', nome: 'Cripta', colunas: 8, linhas: 5, paredes: [], tokens: [], imagem: mapa.texto });
  base.cenaAtual = 's1';
  base.herois.push({ id: 'h1', nome: 'Lyra', ficha: { foto: retrato.texto } });
  const criada = await A.post('campanhas', { estado: base });
  const { id, codigo, chave } = criada.corpo;
  ok(criada.status === 200 && id && chave, 'a campanha com um mapa e um retrato');

  const estado = await campanhaDoMestre(A.SITE, id, chave);
  const enderecoMapa = estado && estado.cenas[0].imagem;
  const enderecoRetrato = estado && estado.herois[0].ficha.foto;
  ok(/^img\/[0-9a-f]{64}\.jpg$/.test(enderecoMapa) && /^img\/[0-9a-f]{64}\.jpg$/.test(enderecoRetrato), 'o Mestre recebe os endereços do mapa e do retrato');

  /* ---- sem cookie ---- */
  const semCookie = await A.get(enderecoMapa);
  ok(semCookie.status === 404 && !semCookie.bytes.includes(mapa.bytes.subarray(0, 64)), 'o MAPA sem cookie: 404 (a mesma resposta de imagem que não existe), nenhum byte dele');
  ok((await A.get('img/' + 'f'.repeat(64) + '.jpg')).status === 404, '…igual a uma imagem que não existe');
  const r1 = await A.get(enderecoRetrato);
  ok(r1.status === 200 && r1.bytes.equals(retrato.bytes), 'o RETRATO sem cookie: entregue como sempre (a tranca é dos mapas)');

  /* ---- o cookie: só para a chave do Mestre ---- */
  const ana = (await A.post('entrar', { codigo, nome: 'Ana' })).corpo;
  const pelaAna = await A.post('imagens/mestre', { campanhaId: id, chave: ana.chave });
  ok(pelaAna.status === 403 && !lerCookie(pelaAna.cookies, id), 'a chave da Ana pedindo o cookie dos mapas: 403, sem cookie');
  const inventada = await A.post('imagens/mestre', { campanhaId: id, chave: 'chave-inventada' });
  const outraCampanha = await A.post('imagens/mestre', { campanhaId: 'c0000000000000000', chave });
  ok(inventada.status === 403 && outraCampanha.status === 403 && !lerCookie(inventada.cookies, id), 'chave inventada, ou a chave certa noutra campanha: 403');

  const doMestre = await A.post('imagens/mestre', { campanhaId: id, chave });
  const c = lerCookie(doMestre.cookies, id);
  ok(doMestre.status === 200 && !!c, 'a chave do Mestre: o cookie rl_img_' + id);
  ok(c && /;\s*HttpOnly/i.test(c.linha) && /;\s*SameSite=Strict/i.test(c.linha) && /;\s*Path=\/img(;|$)/i.test(c.linha) && !/;\s*Secure/i.test(c.linha), '…HttpOnly, SameSite=Strict, Path=/img, sem Secure por http: ' + (c && c.linha.replace(/=[^;]+/, '=…')));
  const pelaHttps = await A.post('imagens/mestre', { campanhaId: id, chave }, { 'X-Forwarded-Proto': 'https' });
  ok(/;\s*Secure/i.test((lerCookie(pelaHttps.cookies, id) || {}).linha || ''), '…e com Secure quando a página veio por https (o túnel)');
  ok(!JSON.stringify(doMestre.corpo).includes(c ? c.par.split('=')[1] : '---'), 'o valor do cookie não aparece no corpo da resposta (só no Set-Cookie)');

  const comCookie = await A.get(enderecoMapa, c && c.par);
  ok(comCookie.status === 200 && comCookie.bytes.equals(mapa.bytes), 'o MAPA com o cookie do Mestre: entregue, byte a byte');

  /* ---- cookies que não abrem ---- */
  const [nome, valor] = c.par.split('=');
  const [expira, assinatura] = valor.split('.');
  const trocaUm = (s) => s.slice(0, -1) + (s.slice(-1) === '0' ? '1' : '0');
  ok((await A.get(enderecoMapa, nome + '=' + expira + '.' + trocaUm(assinatura))).status === 404, 'assinatura adulterada (um caractere): 404');
  ok((await A.get(enderecoMapa, nome + '=' + (Number(expira) + 86400000) + '.' + assinatura)).status === 404, 'validade esticada sem assinar de novo: 404');
  /* A validade, de verdade: o teste assina com o próprio segredo do
     servidor (ele lê a pasta de dados). Bem assinado e no prazo, abre;
     bem assinado e vencido, não. */
  {
    const crypto = require('crypto');
    const segredoHex = fs.readFileSync(path.join(A.pasta, 'segredo-imagens'), 'utf8').trim();
    const { resumoDaChave } = require('../../servidor/armazem.js');
    const assinar = (exp) => crypto.createHmac('sha256', Buffer.from(segredoHex, 'hex')).update('img|' + id + '|' + exp + '|' + resumoDaChave(chave)).digest('hex');
    const noPrazo = Date.now() + 60000, vencido = Date.now() - 1000;
    ok((await A.get(enderecoMapa, nome + '=' + noPrazo + '.' + assinar(noPrazo))).status === 200, 'controle: um cookie assinado com o segredo, no prazo, abre');
    ok((await A.get(enderecoMapa, nome + '=' + vencido + '.' + assinar(vencido))).status === 404, 'bem assinado, mas vencido: 404');
  }
  ok((await A.get(enderecoMapa, 'rl_img_c1111111111111111=' + valor)).status === 404, 'o mesmo valor sob o nome de outra campanha: 404');
  ok((await A.get(enderecoMapa, nome + '=lixo')).status === 404, 'cookie em formato errado: 404');

  /* Outra campanha, com outro Mestre: o cookie DELE não abre o mapa desta. */
  const base2 = estadoVazio(); base2.campanha.nome = 'Outra mesa'; base2.mestre.nome = 'Bia';
  const outra = (await A.post('campanhas', { estado: base2 })).corpo;
  const c2 = lerCookie((await A.post('imagens/mestre', { campanhaId: outra.id, chave: outra.chave })).cookies, outra.id);
  ok(!!c2 && (await A.get(enderecoMapa, c2.par)).status === 404, 'o cookie do Mestre de OUTRA campanha não abre este mapa');

  /* ---- os cartões ---- */
  const cartoes = await A.post('cartoes', { mesas: [
    { campanhaId: id, papel: 'mestre', chave },
    { campanhaId: id, papel: 'jogador', jogadorId: ana.jogadorId, chave: ana.chave }
  ] });
  ok(cartoes.corpo.cartoes[0].fundo === enderecoMapa && !!lerCookie(cartoes.cookies, id), 'cartão do Mestre: o fundo (o mapa) e o cookie que o abre');
  ok(cartoes.corpo.cartoes[1].fundo === null && !JSON.stringify(cartoes.corpo.cartoes[1]).includes(enderecoMapa.slice(4, 68)), 'cartão da Ana: sem fundo, e o resumo do mapa não aparece');
  const soAna = await A.post('cartoes', { mesas: [{ campanhaId: id, papel: 'jogador', jogadorId: ana.jogadorId, chave: ana.chave }] });
  ok(!lerCookie(soAna.cookies, id) && !(soAna.cookies || []).length, 'pedindo só o cartão dela, a Ana não ganha cookie nenhum');

  /* ---- a chave do Mestre que saiu leva o cookie junto ----
     O Mestre põe senha, entra noutro "computador" (chave nova) e, de lá,
     tira os outros: a chave antiga sai — e o cookie assinado com ela. */
  ok((await A.post('senha', { campanhaId: id, chave, senha: 'senha-bem-longa-1' })).status === 200, 'o Mestre define a senha');
  const outroPc = await A.post('mestre', { codigo, senha: 'senha-bem-longa-1' });
  const chaveNova = outroPc.corpo && outroPc.corpo.chave;
  ok(!!chaveNova && chaveNova !== chave, 'entrar como Mestre noutro computador: chave nova');
  ok((await A.get(enderecoMapa, c.par)).status === 200, 'enquanto as duas chaves valem, o cookie antigo ainda abre');
  ok((await A.post('sair-dos-outros', { campanhaId: id, chave: chaveNova })).status === 200, '"Sair dos outros computadores" com a chave nova');
  ok((await A.get(enderecoMapa, c.par)).status === 404, 'a chave antiga saiu: o cookie dela não abre mais o mapa');
  const c3 = lerCookie((await A.post('imagens/mestre', { campanhaId: id, chave: chaveNova })).cookies, id);
  ok(!!c3 && (await A.get(enderecoMapa, c3.par)).status === 200 && (await A.post('imagens/mestre', { campanhaId: id, chave })).status === 403, 'a chave nova ganha cookie que abre; a antiga já não ganha');

  /* ---- o segredo ---- */
  const segredo = fs.readFileSync(path.join(A.pasta, 'segredo-imagens'), 'utf8');
  ok(/^[0-9a-f]{64}$/.test(segredo.trim()), 'o segredo das assinaturas mora em data/segredo-imagens (32 bytes)');
  ok(!segredo.trim() || !JSON.stringify(cartoes.corpo).includes(segredo.trim()), '…e não sai em resposta nenhuma');

  /* ---- o resto do /img continua fechado como antes ---- */
  ok((await A.get('img/..%2Fsegredo-imagens')).status === 404 && (await A.get('img/segredo-imagens')).status === 404, '/img não entrega o segredo nem sai da pasta');

  /* ================= sem a tranca (o padrão até a 6.3) ================= */
  const B = await ligar(3986, false);
  ok(B.no, 'o servidor liga (tranca desligada)');
  const criadaB = (await B.post('campanhas', { estado: base })).corpo;
  const estadoB = await campanhaDoMestre(B.SITE, criadaB.id, criadaB.chave);
  const mapaB = await B.get(estadoB.cenas[0].imagem);
  ok(mapaB.status === 200 && mapaB.bytes.equals(mapa.bytes), 'tranca desligada: o mapa sai sem cookie, como antes');

  console.log(falhas ? '\n' + falhas + ' FALHAS' : '\nOs mapas trancados: certo.');
  process.exit(falhas ? 1 : 0);
})().catch((erro) => { console.log('FALHA ' + erro.message); process.exit(1); });
