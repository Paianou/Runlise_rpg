/* A escolha da figura 3D (MESA3D.md, fase 7): o jogador escolhe a sua na
   ficha; o Mestre, a de cada monstro no bestiário; o painel do token
   ainda vence os dois. E o tamanho do SRD chega à figura. */
const { ACOES } = require('../../publico/acoes.js');
const { aplicarAcaoJogador, visaoDoJogador } = require('../../publico/visao.js');
const { CATALOGO_FIGURAS: C } = require('../../publico/figuras/catalogo.js');
const { estadoVazio, conferirCampanha } = require('../../publico/modelo.js');
let falhas = 0;
const ok = (c, t) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + t); if (!c) falhas++; };

/* ---- O bestiário: a figura de um monstro ---- */
const estado = estadoVazio();
ok(typeof estado.figurasMonstros === 'object', 'a campanha vazia já tem figurasMonstros');
ok(!ACOES.mudarFiguraMonstro(estado, { nome: 'Lobo', modelo: 'esqueleto-ladino' }).erro && estado.figurasMonstros.Lobo === 'esqueleto-ladino', 'monstro do livro: a figura vai para figurasMonstros, pelo nome');
ok(ACOES.mudarFiguraMonstro(estado, { nome: 'Lobo', modelo: 'dragao' }).erro === 'Essa figura não está no catálogo.', 'figura fora do catálogo: recusada');
ok(ACOES.mudarFiguraMonstro(estado, { nome: '__proto__', modelo: 'esqueleto' }).erro && Object.getPrototypeOf(estado.figurasMonstros) === Object.prototype, 'nome "__proto__": recusado');
ACOES.salvarItem(estado, { lista: 'monstrosMeus', item: { id: 'mm1', nome: 'Ogro da Ponte', tamanho: 'Grande', pv: 59 } });
ok(!ACOES.mudarFiguraMonstro(estado, { meuId: 'mm1', modelo: 'barbaro' }).erro && estado.monstrosMeus[0].figura === 'barbaro', 'monstro do Mestre: a figura vai na ficha dele');
ok(ACOES.mudarFiguraMonstro(estado, { meuId: 'mm9', modelo: 'barbaro' }).erro, 'monstro do Mestre que não existe: recusado');

/* ---- A decisão: token > ficha/bestiário > sugestão ---- */
ok(C.daMesa(estado, { nome: 'Lobo', tipo: 'inimigo' }).modelo === 'esqueleto-ladino', 'token "Lobo": a figura do bestiário');
ok(C.daMesa(estado, { nome: 'Lobo 3', tipo: 'inimigo' }).modelo === 'esqueleto-ladino', '…e "Lobo 3" (o terceiro do combate) também');
ok(C.daMesa(estado, { nome: 'Lobo', tipo: 'inimigo', modelo: 'esqueleto-mago' }).modelo === 'esqueleto-mago', 'o painel do token vence o bestiário');
const ogro = C.daMesa(estado, { nome: 'Ogro da Ponte 2', tipo: 'inimigo' });
ok(ogro.modelo === 'barbaro' && ogro.tamanho === 'grande', 'monstro do Mestre: a figura e o tamanho da ficha (Grande → 2 × 2)');
ok(C.daMesa(estado, { nome: 'Cultista', tipo: 'inimigo' }).modelo === 'esqueleto-mago', 'sem escolha: a sugestão pelo nome');
ACOES.mudarFiguraMonstro(estado, { nome: 'Lobo', modelo: null });
ok(!('Lobo' in estado.figurasMonstros) && C.daMesa(estado, { nome: 'Lobo', tipo: 'inimigo' }).modelo === 'esqueleto', 'modelo null: volta à sugestão');

/* ---- Os seis tamanhos do SRD ---- */
ok(['Miúdo', 'Pequeno', 'Médio', 'Grande', 'Enorme', 'Imenso'].map((t) => C.tamanhos[C.tamanhoDoLivro[t]].celulas).join() === '1,1,1,2,3,4', 'SRD, "Size Categories": Miúdo a Médio numa célula; Grande 2, Enorme 3, Imenso 4');

/* ---- Combate → mapa: o tamanho do livro chega ao token ---- */
estado.cenas = [{ id: 'c1', nome: 'Ponte', colunas: 6, linhas: 6, paredes: [], tokens: [], marcadores: [], areas: [] }];
estado.cenaAtual = 'c1';
ACOES.entrarNoCombate(estado, { molde: { nome: 'Ogro', ca: 11, pv: 59, tamanho: 'grande' } });
ACOES.entrarNoCombate(estado, { molde: { nome: 'Goblin', ca: 15, pv: 7, tamanho: 'gigantesco' } });
ok(estado.combate.combatentes.find((c) => c.nome === 'Ogro').tamanho === 'grande' && !('tamanho' in estado.combate.combatentes.find((c) => c.nome === 'Goblin')), 'entrar no combate: o tamanho do SRD fica; um tamanho inventado, não');
ACOES.trazerCombatentesAoMapa(estado, { cenaId: 'c1' });
const tokenOgro = estado.cenas[0].tokens.find((t) => t.nome === 'Ogro');
ok(tokenOgro.tamanhoDoLivro === 'grande' && !('tamanho' in tokenOgro) && tokenOgro.col <= 4 && tokenOgro.lin <= 4, 'o token do Ogro nasce Grande (do livro, à parte da escolha do painel) e inteiro dentro da cena');
ACOES.definirFigura(estado, { cenaId: 'c1', id: tokenOgro.id, tamanho: 'medio' });
ok(C.daMesa(estado, tokenOgro).tamanho === 'medio', 'o painel do token vence o livro (Médio)');
ok(!ACOES.definirFigura(estado, { cenaId: 'c1', id: tokenOgro.id, tamanho: null }).erro && !('tamanho' in tokenOgro) && C.daMesa(estado, tokenOgro).tamanho === 'grande', 'painel, "do bestiário": tira a escolha e o Ogro volta a ser Grande');
ACOES.moverToken(estado, { cenaId: 'c1', id: tokenOgro.id, col: 5, lin: 5 });
ok(tokenOgro.col === 4 && tokenOgro.lin === 4, 'mover o Ogro para o canto: ele para em (4, 4), ocupando 2 × 2 dentro da cena');

/* ---- O jogador: a figura na ficha ---- */
estado.herois = [];
const ana = { papel: 'jogador', jogadorId: 'j1', nome: 'Ana' };
const heroi = (figura, classe) => ({ heroi: { id: 'h1', nome: 'Lyra', classe: classe || 'Maga 1 (Elfa)', pvMax: 6, figura: figura, ficha: { figura: figura } } });
ok(!aplicarAcaoJogador('salvarHeroi', estado, ana, heroi('ladino')).erro && estado.herois[0].figura === 'ladino', 'jogadora escolhe "ladino" na ficha: o servidor guarda');
ok(!aplicarAcaoJogador('salvarHeroi', estado, ana, heroi('dragao')).erro && estado.herois[0].figura === '', 'um id fora do catálogo vira "" (a sugestão), não entra');
aplicarAcaoJogador('salvarHeroi', estado, ana, heroi('ladino'));
aplicarAcaoJogador('salvarHeroi', estado, ana, heroi(''));
ok(estado.herois[0].figura === '', 'voltar para "pela classe" apaga a escolha antiga (não fica a de antes)');
aplicarAcaoJogador('salvarHeroi', estado, ana, heroi('arqueiro', 'Ladina 3 (Halfling)'));
estado.cenas[0].tokens.push({ id: 'tl', nome: 'Lyra', inicial: 'L', tipo: 'heroi', col: 0, lin: 0, heroiId: 'h1' });
const lyra = C.daMesa(estado, estado.cenas[0].tokens.find((t) => t.id === 'tl'));
ok(lyra.modelo === 'arqueiro' && lyra.tamanho === 'pequeno', 'o token dela: a figura da ficha; halfling é Pequeno (SRD 5.1, Halfling > Size)');

/* ---- O que o jogador recebe: já decidido pelo servidor ---- */
const visao = visaoDoJogador(estado, 'j1');
const vistos = visao.cena.tokens;
ok(vistos.find((t) => t.nome === 'Lyra').modelo === 'arqueiro' && vistos.find((t) => t.nome === 'Ogro').modelo === 'esqueleto', 'a visão leva o modelo decidido de cada figura');
ok(vistos.find((t) => t.nome === 'Lyra').tamanho === 'pequeno', '…e o tamanho decidido');
ok(!JSON.stringify(visao).includes('figurasMonstros') && vistos.every((t) => t.heroiId === undefined), 'sem o bestiário do Mestre e sem heroiId na visão');

/* ---- Backup: a campanha conferida mantém as escolhas ---- */
estado.campanha.nome = 'Teste';
const limpo = conferirCampanha(JSON.parse(JSON.stringify(Object.assign(estado, { figurasMonstros: { Bandido: 'esqueleto-ladino' } }))));
ok(limpo.figurasMonstros.Bandido === 'esqueleto-ladino' && limpo.herois[0].figura === 'arqueiro', 'conferir a campanha (backup) mantém figurasMonstros e a figura do herói');

console.log(falhas ? falhas + ' FALHAS' : '\nEscolha das figuras certa no Node.');
process.exit(falhas ? 1 : 0);
