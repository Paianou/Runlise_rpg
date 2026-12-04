/* ===================================================================
   servidor/acesso-imagens.js — quem pode baixar o MAPA de uma cena

   O PROBLEMA (etapa 6 do MESA3D.md)
   As imagens moram em data/imagens/<resumo>.jpg e saem por GET /img/…
   (servidor/imagens.js). O nome é o resumo do conteúdo: ninguém o
   adivinha — mas quem o recebeu uma vez (a visão do jogador o cita) o
   tem para sempre, e baixava o mapa inteiro, névoa ou não.

   A TRANCA
   A imagem de uma CENA só sai para o Mestre daquela campanha. Ele prova
   quem é com um cookie que o servidor assina:

     nome    rl_img_<campanhaId>          (um por campanha)
     valor   <expira>.<assinatura>        expira: milissegundos (30 dias)
     assinatura = HMAC-SHA256(segredo, "img|campanha|expira|chave do Mestre")

   - o segredo mora em data/segredo-imagens (gerado uma vez, só o
     servidor lê): sem ele, ninguém fabrica um cookie;
   - "chave do Mestre" é o RESUMO de uma das chaves de Mestre que a
     campanha aceita agora (acessos.mestres): trocar a chave do Mestre
     (Zona de perigo, trazer para a conta) invalida os cookies antigos;
   - HttpOnly (script nenhum lê), SameSite=Strict (outro site não o
     usa), Path=/img (só vai nos pedidos de imagem), Secure quando a
     página veio por https (o túnel).

   Os RETRATOS (heróis, monstros) continuam como sempre — a tranca é dos
   mapas. Uma imagem usada como mapa E como retrato conta como mapa.

   QUEM RECEBE O COOKIE
   O navegador do Mestre, ao entrar na mesa (POST /api/imagens/mestre,
   com a chave) e ao listar "Suas mesas" (/api/cartoes, com a chave de
   cada mesa). O jogador nunca: ele recebe o mapa em ladrilhos.

   LIGADA OU NÃO (decisão de 2026-12-01; atualizada na etapa 6.4)
   A tranca anda junto com o mapa em ladrilhos (server.js): LIGADA no
   padrão, porque o jogador recebe o mapa em ladrilhos e não precisa do
   /img. PLAINUS_MAPA_EM_LADRILHOS=0 desliga as duas coisas de volta;
   PLAINUS_TRAVA_IMAGENS=1 liga a tranca mesmo assim. Conferido no
   navegador, com ataques, no roteiro 46 (etapa 6.5).
   =================================================================== */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { resumoDaChave } = require('./armazem.js');

const DURACAO = 30 * 24 * 60 * 60 * 1000;          /* 30 dias */
const PREFIXO = 'rl_img_';
const ID_CAMPANHA = /^c[0-9a-f]{16}$/;
const VALOR = /^(\d{10,16})\.([0-9a-f]{64})$/;
const NOME_IMAGEM = /^([0-9a-f]{64})\.jpg$/;

function criarAcessoImagens(pastaDados, armazem, opcoes) {
  opcoes = opcoes || {};
  const ligada = !!opcoes.ligada;

  /* O segredo: 32 bytes aleatórios, gerados uma vez e guardados. */
  const arquivoSegredo = path.join(pastaDados, 'segredo-imagens');
  let segredo;
  try { segredo = Buffer.from(fs.readFileSync(arquivoSegredo, 'utf8').trim(), 'hex'); } catch (erro) { segredo = null; }
  if (!segredo || segredo.length < 32) {
    segredo = crypto.randomBytes(32);
    fs.mkdirSync(pastaDados, { recursive: true });
    fs.writeFileSync(arquivoSegredo, segredo.toString('hex'), { mode: 0o600 });
  }

  function assinar(campanhaId, expira, resumoMestre) {
    return crypto.createHmac('sha256', segredo).update('img|' + campanhaId + '|' + expira + '|' + resumoMestre).digest('hex');
  }

  /* O pedido veio por https? Direto (req.secure) ou pelo túnel, que
     avisa no X-Forwarded-Proto. Só decide a marca Secure do cookie. */
  function seguro(pedido) {
    return !!(pedido.secure || String(pedido.get('x-forwarded-proto') || '').split(',')[0].trim() === 'https');
  }

  /* Entrega ao navegador o cookie do Mestre desta campanha, assinado com
     a chave que ele apresentou — que tem de abrir a campanha como Mestre
     agora (conferido aqui de novo, não só por quem chama). */
  function entregar(pedido, resposta, campanhaId, chave) {
    if (!ID_CAMPANHA.test(String(campanhaId)) || !armazem.conferirAcesso(campanhaId, 'mestre', null, chave)) return false;
    const resumo = resumoDaChave(chave);
    const expira = Date.now() + DURACAO;
    const valor = expira + '.' + assinar(campanhaId, expira, resumo);
    resposta.cookie(PREFIXO + campanhaId, valor, {
      httpOnly: true, sameSite: 'strict', path: '/img', maxAge: DURACAO, secure: seguro(pedido)
    });
    return true;
  }

  /* Os cookies do pedido, sem biblioteca: "a=1; b=2". */
  function cookies(pedido) {
    const lista = {};
    String(pedido.get('cookie') || '').split(';').forEach(function (parte) {
      const i = parte.indexOf('=');
      if (i > 0) lista[parte.slice(0, i).trim()] = parte.slice(i + 1).trim();
    });
    return lista;
  }

  /* Este pedido traz um cookie de Mestre válido para a campanha? */
  function ehMestre(pedido, campanhaId) {
    const achado = VALOR.exec(cookies(pedido)[PREFIXO + campanhaId] || '');
    if (!achado) return false;
    const expira = Number(achado[1]);
    if (!(expira > Date.now())) return false;
    const recebida = Buffer.from(achado[2], 'hex');
    return armazem.resumosDosMestres(campanhaId).some(function (resumo) {
      const certa = Buffer.from(assinar(campanhaId, achado[1], resumo), 'hex');
      return certa.length === recebida.length && crypto.timingSafeEqual(certa, recebida);
    });
  }

  /* GET /img/<nome>: pode sair? Retrato: sim. Mapa de cena: só para o
     Mestre de uma campanha que o usa como mapa. Com a tranca desligada,
     tudo como antes. */
  function podeBaixar(pedido, nome) {
    if (!ligada) return true;
    const achado = NOME_IMAGEM.exec(String(nome));
    if (!achado) return true;            /* não é imagem nossa: o server.js já responde 404 */
    const donas = armazem.campanhasComMapa(achado[1]);
    if (!donas.length) return true;      /* retrato */
    return donas.some(function (id) { return ehMestre(pedido, id); });
  }

  /* É a imagem de alguma cena? (nome "<resumo>.jpg") */
  function ehMapa(nome) {
    const achado = NOME_IMAGEM.exec(String(nome));
    return !!achado && armazem.campanhasComMapa(achado[1]).length > 0;
  }

  /* Uma marca OPACA (o pedido dos ladrilhos, servidor/mesa.js): a mesma
     entrada dá a mesma marca, e sem o segredo não se volta dela à
     entrada — o jogador recebe "versão do mapa" e "versão de cada bloco"
     sem receber o resumo da imagem. */
  function marca(texto, tamanho) {
    return crypto.createHmac('sha256', segredo).update('marca|' + texto).digest('hex').slice(0, tamanho || 24);
  }

  return { entregar: entregar, ehMestre: ehMestre, podeBaixar: podeBaixar, ehMapa: ehMapa, marca: marca, ligada: ligada };
}

module.exports = { criarAcessoImagens, PREFIXO_COOKIE: PREFIXO };
