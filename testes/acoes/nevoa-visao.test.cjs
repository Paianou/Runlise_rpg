/* A Névoa de Guerra, etapa 2: o que o JOGADOR recebe (visao.js).
   O que a névoa esconde não é enviado — nem token, nem parede, nem
   área do Mestre, nem linha da iniciativa, nem a resposta do servidor
   ao andar. */
const Nevoa = require('../../publico/nevoa.js');
const { ACOES } = require('../../publico/acoes.js');
const { visaoDoJogador, aplicarAcaoJogador } = require('../../publico/visao.js');
let falhas = 0;
const ok = (c, t) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + t); if (!c) falhas++; };

const estado = {
  campanha: { nome: 'Teste', sessao: 1 }, mestre: { nome: 'Thiago' },
  herois: [
    { id: 'h1', dono: 'ana', nome: 'Lyra', pv: 10, pvMax: 10, ficha: {} },
    { id: 'h2', dono: 'beto', nome: 'Bram', pv: 12, pvMax: 12, ficha: {} }
  ],
  cenas: [],
  combate: { ativo: true, rodada: 1, registro: [], combatentes: [
    { id: 'c1', nome: 'Orc', tipo: 'inimigo', pv: 15, pvMax: 15, iniciativa: 19, agiu: true },
    { id: 'c2', nome: 'Goblin Oculto', tipo: 'inimigo', pv: 7, pvMax: 7, iniciativa: 17, agiu: false },
    { id: 'c3', nome: 'Espectro Antigo', tipo: 'inimigo', pv: 22, pvMax: 22, iniciativa: 14, agiu: false },
    { id: 'c4', nome: 'Lobo Sem Lugar', tipo: 'inimigo', pv: 11, pvMax: 11, iniciativa: 12, agiu: false },
    { id: 'c5', nome: 'Ogro Grande', tipo: 'inimigo', pv: 59, pvMax: 59, iniciativa: 8, agiu: false },
    { id: 'c6', nome: 'Lyra', tipo: 'heroi', heroiId: 'h1', pv: 10, pvMax: 10, iniciativa: 10, agiu: false }
  ] }
};
const ana = { papel: 'jogador', jogadorId: 'ana', nome: 'Ana' };
const beto = { papel: 'jogador', jogadorId: 'beto', nome: 'Beto' };

const c = ACOES.salvarCena(estado, { nome: 'Cripta', colunas: 10, linhas: 8, contorno: true });
const cena = estado.cenas[0];
/* Um token ANTIGO, de antes do combatenteId: liga ao combatente pelo nome. */
cena.tokens.push({ id: 'tVelho', nome: 'Espectro Antigo', inicial: 'E', tipo: 'inimigo', col: 8, lin: 1 });
ACOES.trazerCombatentesAoMapa(estado, { cenaId: c.id });
ACOES.trazerGrupoAoMapa(estado, { cenaId: c.id });
const tok = (nome) => cena.tokens.find(t => t.nome === nome);
ok(tok('Orc').combatenteId === 'c1' && tok('Goblin Oculto').combatenteId === 'c2' && tok('Espectro Antigo').combatenteId === undefined, 'tokens novos guardam o id do combatente; o antigo, não (fica pelo nome)');
ok(cena.tokens.filter(t => t.nome === 'Espectro Antigo').length === 1, 'o token antigo pelo nome não foi duplicado');
ACOES.tirarToken(estado, { cenaId: c.id, id: tok('Lobo Sem Lugar').id });
const pos = (nome, col, lin) => { const t = tok(nome); t.col = col; t.lin = lin; };
pos('Lyra', 2, 2); pos('Bram', 7, 6); pos('Orc', 3, 2); pos('Goblin Oculto', 7, 5); pos('Ogro Grande', 4, 3);
tok('Ogro Grande').tamanho = 'grande';     /* ocupa (4..5, 3..4) */

/* Revelado: o retângulo (1,1)–(3,3) e uma célula do ogro, (4,3). */
const pincel = (f) => Nevoa.paraTexto(Nevoa.forma(cena.colunas, cena.linhas, f));
ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'revelar', celulas: pincel({ forma: 'retangulo', de: { col: 1, lin: 1 }, ate: { col: 3, lin: 3 } }) });
ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'revelar', celulas: pincel({ forma: 'quadrado', col: 4, lin: 3, tamanho: 1 }) });

/* Áreas: do Mestre na luz e no escuro; do Bram no escuro. */
ACOES.marcarArea(estado, { cenaId: c.id, x: 2.5, y: 2.5, raio: 3 });
const mestreNaLuz = cena.areas[0].id;
cena.areas.push({ id: 'aEscura', x: 8.5, y: 6.5, raio: 6, dono: 'mestre', nome: 'Mestre' });
aplicarAcaoJogador('marcarMinhaArea', estado, beto, { x: 7.5, y: 6.5, raio: 3 });

const v = visaoDoJogador(estado, 'ana');
const texto = JSON.stringify(v);

/* ---------- tokens ---------- */
const nomes = v.cena.tokens.map(t => t.nome).sort().join(',');
ok(nomes === 'Bram,Lyra,Ogro Grande,Orc', 'tokens: os heróis (até o Bram, no escuro), o Orc (na luz) e o Ogro (uma célula dele na luz) — ' + nomes);
for (const segredo of ['Goblin Oculto', 'Espectro Antigo']) {
  ok(texto.indexOf(segredo) === -1, '"' + segredo + '" não aparece em NADA do que a Ana recebe');
}
ok(!v.cena.tokens.some(t => t.combatenteId !== undefined), 'o combatenteId não vai para o jogador');

/* ---------- iniciativa ---------- */
const ini = v.combate.combatentes.map(x => x.nome).join(',');
ok(ini === 'Orc,Lobo Sem Lugar,Ogro Grande,Lyra', 'iniciativa: some quem está na névoa; o Lobo (sem token) fica — ' + ini);
ok(!v.combate.combatentes.some(x => x.vez), 'é a vez do Goblin escondido: ninguém aparece com a vez');

/* ---------- paredes ---------- */
const paredes = Nevoa.paredes({ colunas: 10, linhas: 8, paredes: v.cena.paredes });
const vistas = []; for (let l = 0; l < 8; l++) for (let col = 0; col < 10; col++) if (Nevoa.ligada(paredes, col, l)) vistas.push(col + ',' + l);
ok(vistas.join(' ') === '0,0 1,0 2,0 3,0 4,0 0,1 0,2 0,3 0,4', 'paredes: só as que fecham a parte revelada — ' + vistas.join(' '));

/* ---------- áreas ---------- */
const areas = v.cena.areas.map(a => a.id);
ok(areas.includes(mestreNaLuz) && !areas.includes('aEscura'), 'áreas do Mestre: a da luz vai, a do escuro não');
ok(v.cena.areas.some(a => a.nome === 'Bram'), 'a área do Bram (party) vai, mesmo no escuro');

/* ---------- a névoa em si ---------- */
const exp = Nevoa.doTexto(v.cena.nevoa.exploradas, 10, 8);
ok(Nevoa.quantas(exp) === 10 && Nevoa.ligada(exp, 4, 3) && !Nevoa.ligada(exp, 5, 3), 'a visão leva a exploração (10 células)');
ok(Object.keys(v.cena.nevoa).join() === 'exploradas', 'da névoa, só a exploração (lista branca)');

/* ---------- andar ---------- */
const lyra = tok('Lyra');
const tentar = (col, lin) => aplicarAcaoJogador('moverMeuToken', estado, ana, { col: col, lin: lin }).erro;
estado.combate.ativo = false;
const NEGADO = 'Essa área ainda não foi revelada.';
ok(tentar(6, 6) === NEGADO, 'andar para o escuro vazio: "' + NEGADO + '"');
ok(tentar(9, 0) === NEGADO, 'andar para uma parede no escuro: a MESMA resposta (não conta que há parede)');
ok(tentar(7, 5) === NEGADO, 'andar para cima do Goblin escondido: a MESMA resposta (não conta que há alguém)');
ok(lyra.col === 2 && lyra.lin === 2, '…e a Lyra não saiu do lugar');
ok(tentar(3, 2) === 'Essa casa já está ocupada.', 'para cima do Orc, que ela vê: "ocupada", como sempre');
ok(tentar(0, 1) === NEGADO, 'para a parede da borda (aparece por ser vizinha, mas a célula não foi explorada): a recusa de sempre da névoa');
ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'revelar', celulas: pincel({ forma: 'quadrado', col: 0, lin: 2, tamanho: 1 }) });
ok(tentar(0, 2) === 'Ali tem parede.', 'para uma parede numa célula explorada: "Ali tem parede", como sempre');
ok(!tentar(1, 3) && lyra.col === 1 && lyra.lin === 3, 'para uma célula explorada e livre: anda');

/* ---------- o Mestre revela, e tudo aparece ---------- */
estado.combate.ativo = true;
ACOES.revelarTudo(estado, { cenaId: c.id });
const tudo = visaoDoJogador(estado, 'ana');
ok(tudo.cena.tokens.length === cena.tokens.length && tudo.combate.combatentes.length === 6, 'revelar tudo: todos os tokens e toda a iniciativa');
ok(tudo.combate.combatentes.find(x => x.vez).nome === 'Goblin Oculto', '…e a vez volta a aparecer (o Goblin)');
ok(Nevoa.quantas(Nevoa.paredes({ colunas: 10, linhas: 8, paredes: tudo.cena.paredes })) === Nevoa.quantas(Nevoa.paredes(cena)), '…e todas as paredes');

/* ---------- névoa desligada, ou cena antiga: como antes ---------- */
ACOES.esconderTudo(estado, { cenaId: c.id });
ACOES.ligarNevoa(estado, { cenaId: c.id, ativa: false });
const sem = visaoDoJogador(estado, 'ana');
ok(sem.cena.nevoa === null && sem.cena.tokens.length === cena.tokens.length && JSON.stringify(sem.cena.paredes) === JSON.stringify(cena.paredes), 'névoa desligada: tudo como antes da névoa');
estado.combate.ativo = false;
ok(!tentar(6, 6), 'névoa desligada: anda para qualquer lugar livre');

/* ---------- na dúvida, escondido ---------- */
ACOES.ligarNevoa(estado, { cenaId: c.id, ativa: true });
cena.nevoa.exploradas = '%%%estragado';
const estragada = visaoDoJogador(estado, 'ana');
ok(estragada.cena.tokens.every(t => t.tipo === 'heroi') && estragada.cena.paredes.length === 0, 'névoa estragada no disco: nenhum inimigo e nenhuma parede saem');

console.log(falhas ? '\n' + falhas + ' FALHA(S)' : '\nNévoa na visão do jogador: certo no Node.');
process.exitCode = falhas ? 1 : 0;
