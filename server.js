/* ===================================================================
   server.js — o servidor da mesa

   Entrega o site (a lista branca, logo abaixo), guarda as campanhas
   (servidor/armazem.js, na pasta data/), responde às perguntas da
   entrada (servidor/api.js) e mantém a mesa em tempo real
   (servidor/mesa.js).

   COMO RODAR
     npm install     uma vez (baixa o Express e o Socket.IO)
     npm start       liga o servidor
     abra http://localhost:3000

   A campanha mora aqui: o servidor tem a cópia oficial, confere cada
   ação (só o Mestre mexe na campanha; cada jogador, só no que é dele),
   grava no disco e espalha para a mesa — a cada um, só o que ele vê.


   SÓ ENTREGA O QUE É DO SITE (uma lista branca)
   Os arquivos que o navegador baixa moram em publico/. Todo o resto
   do repositório NÃO pode sair daqui: este server.js, o package.json,
   a pasta .git (o histórico inteiro), os testes, o servidor/ e a pasta
   data/ com as campanhas. Por isso o servidor só olha dentro de
   publico/, e mesmo ali entrega só:
     - as páginas .html, os .js e o .css
     - a pasta publico/vendor/ (o Three.js)
   e responde 404 para todo o resto. Os endereços não mostram a pasta:
   publico/mestre.html é entregue como /mestre.html.


   ONDE ELE ESCUTA
   Por padrão, só no próprio computador (127.0.0.1): ninguém da rede
   de casa, nem da internet, alcança — só você e o túnel do Cloudflare,
   que roda nesta mesma máquina. HOST=0.0.0.0 abre para a rede local.
   A porta vem de PORT (as hospedagens costumam definir), ou 3000.
   =================================================================== */

const path = require('path');
const fs = require('fs');
const http = require('http');

/* O ARQUIVO .env — os segredos DESTE computador
   Linhas NOME=valor, lidas antes de tudo. Ele está no .gitignore: o que
   mora nele (a senha do servidor) nunca vai para o GitHub. Uma variável
   que já veio do sistema (ou dos testes) vale mais que a do arquivo.
   Sem arquivo, tudo segue como sempre. */
(function lerEnv() {
  let texto;
  try { texto = fs.readFileSync(path.join(__dirname, '.env'), 'utf8'); } catch (erro) { return; }
  texto.split(/\r?\n/).forEach(function (linha) {
    const achado = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(linha);
    if (!achado || linha.trim().startsWith('#')) return;
    const valor = achado[2].replace(/^(['"])(.*)\1$/, '$2');
    if (process.env[achado[1]] === undefined) process.env[achado[1]] = valor;
  });
})();

const express = require('express');
const { criarArmazem } = require('./servidor/armazem.js');
const { criarContas } = require('./servidor/contas.js');
const { criarApi } = require('./servidor/api.js');
const { ligarMesa } = require('./servidor/mesa.js');
const { criarCopias } = require('./servidor/copias.js');
const { criarAcessoImagens } = require('./servidor/acesso-imagens.js');
const { criarLadrilhos } = require('./servidor/ladrilhos.js');

const RAIZ = __dirname;
/* O que o navegador baixa: as páginas, os scripts, o estilo. */
const PUBLICO = path.join(RAIZ, 'publico');
const PORTA = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
/* Onde as campanhas ficam no disco. A pasta data/ está no .gitignore:
   campanha de verdade (com os segredos do Mestre) nunca sobe pro Git. */
const PASTA_DADOS = process.env.DATA_DIR || path.join(RAIZ, 'data');

const rotasDeTeste = process.env.PLAINUS_ROTAS_DE_TESTE === '1' && HOST === '127.0.0.1'
  ? require('./testes/rotas-de-teste.cjs') : null;


/* ---------- As campanhas (servidor/armazem.js) ---------- */
const armazem = criarArmazem(PASTA_DADOS, function (texto) { console.log(texto); });
const quantas = armazem.carregar();
/* O MAPA EM LADRILHOS (MESA3D.md, etapa 6) — UMA chave liga tudo junto:
     - a visão do jogador sai sem o endereço da imagem da cena;
     - /img só entrega o mapa ao Mestre (o cookie assinado);
     - o jogador pede o mapa em ladrilhos pelo socket (servidor/mesa.js).
   LIGADA no fluxo normal desde a subetapa 6.4 (o navegador do jogador
   monta o mapa com os ladrilhos: publico/ladrilhos.js).
   PLAINUS_MAPA_EM_LADRILHOS=0 desliga tudo de volta (só para
   diagnóstico e para os testes do modo antigo); com ela desligada,
   PLAINUS_TRAVA_IMAGENS=1 liga só a tranca do /img (o teste da 6.1). */
const MAPA_EM_LADRILHOS = process.env.PLAINUS_MAPA_EM_LADRILHOS !== '0';
const acessoImagens = criarAcessoImagens(PASTA_DADOS, armazem, { ligada: MAPA_EM_LADRILHOS || process.env.PLAINUS_TRAVA_IMAGENS === '1' });
const ladrilhos = criarLadrilhos({ arquivoDe: armazem.arquivoDeImagem, avisar: function (texto) { console.log(texto); } });
/* As contas de Mestre e os convites (servidor/contas.js). Se o arquivo
   existir e não der para ler, carregar() PARA o servidor de propósito:
   subir sem as contas e gravar por cima apagaria todas. */
const contas = criarContas(PASTA_DADOS, function (texto) { console.log(texto); });
let quantasContas;
try {
  quantasContas = contas.carregar();
} catch (erro) {
  console.error('\nO servidor NÃO subiu: ' + erro.message + '\n');
  process.exit(1);
}

/* ---------- As cópias de segurança (servidor/copias.js) ----------
   Uma por dia, da pasta de dados inteira. Por padrão em copias/, ao
   lado de data/; PLAINUS_PASTA_COPIAS (no .env) troca o lugar — uma
   pasta do OneDrive, por exemplo, leva a cópia para fora deste PC.
   Com DATA_DIR trocado (os testes), a pasta vem junto: "<dados>-copias".
   PLAINUS_PASTA_COPIAS=desligado não faz cópia nenhuma. */
const PASTA_COPIAS = process.env.PLAINUS_PASTA_COPIAS
  || (process.env.DATA_DIR ? PASTA_DADOS + '-copias' : path.join(RAIZ, 'copias'));
const copias = PASTA_COPIAS === 'desligado' ? null : criarCopias(PASTA_DADOS, PASTA_COPIAS, {
  log: function (texto) { console.log(texto); },
  /* A cópia lê o disco: o que esperava a gravação agrupada vai antes. */
  antes: function () { armazem.gravarPendentes(); }
});


/* ---------- A lista branca ---------- */

const EXTENSOES_DO_SITE = /\.(html|js|css)$/;

/* Lida uma vez, ao ligar: arquivo novo no site pede reiniciar o
   servidor (é o que acontece de qualquer jeito ao atualizar). */
const ARQUIVOS_DO_SITE = new Set(
  fs.readdirSync(PUBLICO, { withFileTypes: true })
    .filter(function (e) { return e.isFile() && EXTENSOES_DO_SITE.test(e.name); })
    .map(function (e) { return e.name; })
);
/* vendor/ (o Three.js) e figuras/ (as miniaturas da mesa em 3D). */
const PASTAS_DO_SITE = ['vendor', 'figuras'];


const app = express();

/* O Express se anuncia no cabeçalho "X-Powered-By". Não há por que
   contar a quem pergunta qual software está rodando aqui. */
app.disable('x-powered-by');

/* Cabeçalhos de segurança básicos, em toda resposta:
     nosniff          o navegador não "adivinha" que um .txt é script
     DENY             nenhum outro site põe a mesa dentro de um <iframe>
                      (proteção contra clique disfarçado)
     same-origin      o endereço da mesa (com o código de convite no #)
                      não vaza para sites de fora em links
     CSP              a segunda tranca contra XSS (veja abaixo) */

/* CONTENT-SECURITY-POLICY: de onde a página pode carregar cada coisa.
   As telas já não põem texto de usuário como HTML (criar() usa
   textContent). Esta é a segunda tranca: se um dia um descuido deixar
   passar um <script> ou um onclick="..." escrito por alguém, o
   navegador se recusa a rodá-lo — script só dos nossos arquivos.
   Importa porque a chave de Mestre mora no localStorage: um único
   script de fora a levaria.
     script-src 'self'   só os .js daqui (nada inline, nada de fora)
     style-src           o style.css e a folha das fontes do Google
     font-src            os arquivos das fontes (Marcellus e Inter)
     img-src             daqui, data: (as imagens em texto, o ícone da
                         aba) e blob: (a prévia de uma foto escolhida)
     connect-src 'self'  a conexão da mesa (WebSocket) e a /api
     object-src, base-uri  fechados: nada de plugin nem de <base>
     frame-ancestors     o mesmo que o X-Frame-Options, no jeito novo */
const POLITICA = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data: blob:",
  /* blob: — o GLTFLoader (as figuras em 3D) lê a textura de dentro do
     .glb por um endereço blob: criado pela própria página; sem isto a
     figura carrega branca. Um blob: só existe para quem o criou. */
  "connect-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'"
].join('; ');

app.use(function (pedido, resposta, seguir) {
  resposta.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': POLITICA
  });
  seguir();
});

/* "/" é a tela de entrada. */
app.get('/', function (pedido, resposta) {
  resposta.sendFile(path.join(PUBLICO, 'index.html'));
});

/* Um arquivo de publico/: só se estiver na lista branca. */
app.get('/:arquivo', function (pedido, resposta, seguir) {
  if (!ARQUIVOS_DO_SITE.has(pedido.params.arquivo)) return seguir();
  resposta.sendFile(path.join(PUBLICO, pedido.params.arquivo));
});

/* As imagens das campanhas (servidor/imagens.js). O nome do arquivo é o
   resumo do conteúdo: o arquivo nunca muda, então o navegador pode
   guardá-lo para sempre ("immutable") — cada mapa é baixado uma vez.
   "private": só o navegador guarda, nenhum cache no meio do caminho. */
app.get('/img/:arquivo', function (pedido, resposta, seguir) {
  const arquivo = armazem.arquivoDeImagem(pedido.params.arquivo);
  if (!arquivo) return seguir();
  /* O MAPA de uma cena só sai para o Mestre (o cookie assinado,
     servidor/acesso-imagens.js). Quem não pode recebe o mesmo 404 de
     uma imagem que não existe: a resposta não conta que o mapa está ali. */
  if (!acessoImagens.podeBaixar(pedido, pedido.params.arquivo)) return seguir();
  /* Com a tranca ligada, o MAPA não fica "para sempre" no navegador: a
     cada uso o navegador pergunta de novo (If-None-Match → 304, barato),
     e a pergunta passa pela tranca acima — quem deixou de poder (a chave
     do Mestre saiu) recebe 404, e a cópia guardada não volta à tela.
     Retratos continuam guardados de vez. */
  const mapa = acessoImagens.ligada && acessoImagens.ehMapa(pedido.params.arquivo);
  resposta.sendFile(arquivo, { headers: { 'Cache-Control': mapa ? 'private, no-cache' : 'private, max-age=31536000, immutable' } }, function (erro) {
    if (erro && !resposta.headersSent) seguir();
  });
});

/* As pastas do site (vendor/). express.static já recusa "../" para
   sair da pasta e, com dotfiles: 'deny', arquivos escondidos. */
PASTAS_DO_SITE.forEach(function (pasta) {
  app.use('/' + pasta, express.static(path.join(PUBLICO, pasta), { dotfiles: 'deny', index: false }));
});

/* As perguntas da tela de entrada (criar, entrar, cartões, backup):
   servidor/api.js. */
/* A SENHA DO SERVIDOR (PLAINUS_SENHA_SERVIDOR) SAIU: pelo link, quem cria
   campanha é a conta de Mestre (servidor/contas.js). Um .env antigo que
   ainda a tenha só ganha um aviso ao ligar — ela não abre mais nada. */
const senhaServidorAntiga = !!process.env.PLAINUS_SENHA_SERVIDOR;

app.use('/api', criarApi(armazem, {
  contas: contas,
  acessoImagens: acessoImagens,
  semLimite: !!rotasDeTeste,
  mesa: function () { return mesa; }
}));

/* Os testes do navegador (testes/rodar.mjs) ligam o servidor com
   PLAINUS_ROTAS_DE_TESTE=1 e ganham duas rotas para ler e trocar uma
   campanha por inteiro. Sem essa variável — o npm start de sempre —
   elas não existem. E nunca fora do 127.0.0.1. */
if (rotasDeTeste) rotasDeTeste.ligar(app, armazem, function () { return mesa; });

/* Todo o resto: não existe. */
app.use(function (pedido, resposta) {
  resposta.status(404).type('text').send('Não encontrado.');
});


/* ===================================================================
   O TEMPO REAL — servidor/mesa.js

   Cada painel aberto mantém uma conexão (Socket.IO, só WebSocket) com
   o servidor. Por ela entra quem tem a chave, e por ela passam as ações
   do Mestre e dos jogadores — conferidas, aplicadas na cópia oficial,
   gravadas, e espalhadas para a mesa (a cada um, só o que ele vê).
   =================================================================== */
const servidor = http.createServer(app);
const mesa = ligarMesa(servidor, armazem, function (texto) { console.log(texto); }, {
  ladrilhos: ladrilhos, acessoImagens: acessoImagens, mapaEmLadrilhos: MAPA_EM_LADRILHOS
});


/* A porta ocupada não é erro do servidor: quase sempre é OUTRO
   npm start ainda aberto (numa aba do terminal esquecida). Duas cópias
   não podem escutar a mesma porta. Diz o que fazer, em vez de um erro
   técnico. */
servidor.on('error', function (erro) {
  if (erro.code === 'EADDRINUSE') {
    console.error('A porta ' + PORTA + ' já está em uso — provavelmente o servidor já está rodando em outra janela do terminal.');
    console.error('Use aquele (abra http://localhost:' + PORTA + '), ou feche-o com Ctrl+C e rode npm start de novo.');
    process.exit(1);
  }
  throw erro;
});

servidor.listen(PORTA, HOST, function () {
  /* 127.0.0.1 e 0.0.0.0 abrem no navegador como "localhost". */
  const nome = HOST === '127.0.0.1' || HOST === '0.0.0.0' ? 'localhost' : HOST;
  console.log('Runlise no ar em http://' + nome + ':' + PORTA);
  console.log('Entregando ' + ARQUIVOS_DO_SITE.size + ' arquivos do site.');
  console.log(contas.temAdmin()
    ? 'Contas de Mestre: ' + quantasContas + '. Administração em /admin.html.'
    : 'Contas de Mestre: ainda sem administrador — crie a sua conta em http://localhost:' + PORTA + '/admin.html (só neste computador).');
  console.log(quantas + (quantas === 1 ? ' campanha guardada' : ' campanhas guardadas') + ' em ' + PASTA_DADOS + '. Ctrl+C para desligar.');
  if (copias) copias.ligar();
  else console.log('Cópias de segurança: desligadas (PLAINUS_PASTA_COPIAS=desligado).');
  if (senhaServidorAntiga) console.log('Aviso: PLAINUS_SENHA_SERVIDOR (no .env) não é mais usada — pelo link, o Mestre cria campanha com a conta dele. Pode apagar a linha.');
});

/* Desligar com calma: Ctrl+C (SIGINT) ou o sistema pedindo (SIGTERM).
   Antes de sair, grava o que ainda estava esperando a gravação agrupada
   — sem isto, a última mudança antes do Ctrl+C se perderia. */
function desligar() {
  armazem.gravarPendentes();
  console.log('Campanhas gravadas. Até a próxima sessão.');
  process.exit(0);
}
process.on('SIGINT', desligar);
process.on('SIGTERM', desligar);
/* No Windows, fechar a janela do terminal (no X) não é Ctrl+C: chega
   como SIGHUP, com alguns segundos para terminar. */
process.on('SIGHUP', desligar);

/* Um erro que ninguém tratou derruba o Node — e, sem isto, levaria
   junto o que ainda esperava a gravação agrupada. Grava o que der,
   conta o erro e sai (continuar rodando depois de um erro desses não é
   seguro: algo ficou pela metade). Quem reinicia é você, com npm start. */
process.on('uncaughtException', function (erro) {
  console.error('Erro inesperado no servidor:', erro);
  try { armazem.gravarPendentes(); } catch (e) { /* já estamos caindo */ }
  process.exit(1);
});

/* Para os testes (e o que mais precisar do servidor por dentro). */
module.exports = { armazem };
