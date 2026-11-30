/* A Névoa de Guerra, etapa 1: a regra (nevoa.js) e as ações do Mestre
   (acoes.js). Sem navegador: do jeito que o servidor roda. */
const Nevoa = require('../../publico/nevoa.js');
const { ACOES } = require('../../publico/acoes.js');
const { conferirCampanha, estadoVazio } = require('../../publico/modelo.js');
let falhas = 0;
const ok = (c, t) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + t); if (!c) falhas++; };
const celulas = (m) => { const l = []; for (let lin = 0; lin < m.linhas; lin++) for (let col = 0; col < m.colunas; col++) if (Nevoa.ligada(m, col, lin)) l.push(col + ',' + lin); return l.join(' '); };

/* ---------- a máscara e o texto ---------- */
const m = Nevoa.criar(60, 40, false);
ok(Nevoa.paraTexto(m).length === 400, 'a maior cena (60 × 40) cabe em 400 letras');
m.celulas[0] = 1; m.celulas[7] = 1; m.celulas[8] = 1; m.celulas[2399] = 1;
const volta = Nevoa.doTexto(Nevoa.paraTexto(m), 60, 40);
ok(Nevoa.quantas(volta) === 4 && volta.celulas[0] && volta.celulas[7] && volta.celulas[8] && volta.celulas[2399], 'ida e volta pelo texto: as mesmas 4 células');
for (const [c, l] of [[5, 5], [7, 3], [13, 11], [60, 40]]) {
  const x = Nevoa.criar(c, l, false);
  for (let i = 0; i < x.celulas.length; i++) x.celulas[i] = (i * 7 + 3) % 5 < 2 ? 1 : 0;
  ok(Nevoa.paraTexto(Nevoa.doTexto(Nevoa.paraTexto(x), c, l)) === Nevoa.paraTexto(x), 'ida e volta numa cena ' + c + ' × ' + l);
}
ok(Nevoa.quantas(Nevoa.doTexto('', 10, 10)) === 0, 'texto vazio: tudo escondido');
ok(Nevoa.quantas(Nevoa.doTexto('<script>', 10, 10)) === 0, 'texto estragado: tudo escondido (na dúvida, escondido)');
ok(Nevoa.quantas(Nevoa.doTexto('//8=', 10, 10)) === 16, 'texto curto: o que falta fica escondido');
ok(Nevoa.quantas(Nevoa.doTexto(Nevoa.paraTexto(Nevoa.criar(60, 40, true)), 5, 5)) === 25, 'texto comprido: o que sobra é ignorado');
ok(!Nevoa.textoValido('A'.repeat(401)) && !Nevoa.textoValido(42) && Nevoa.textoValido(''), 'texto válido: só base64 de até 400 letras');

/* ---------- as formas do pincel ---------- */
ok(celulas(Nevoa.forma(10, 10, { forma: 'quadrado', col: 5, lin: 5, tamanho: 1 })) === '5,5', 'pincel quadrado de 1: só a célula');
ok(Nevoa.quantas(Nevoa.forma(10, 10, { forma: 'quadrado', col: 5, lin: 5, tamanho: 3 })) === 9, 'pincel quadrado de 3: 9 células');
ok(Nevoa.quantas(Nevoa.forma(10, 10, { forma: 'redondo', col: 5, lin: 5, tamanho: 3 })) === 9 && Nevoa.quantas(Nevoa.forma(20, 20, { forma: 'redondo', col: 10, lin: 10, tamanho: 5 })) === 21, 'pincel redondo de 5: 21 células (sem os cantos)');
ok(Nevoa.quantas(Nevoa.forma(10, 10, { forma: 'quadrado', col: 0, lin: 0, tamanho: 3 })) === 4, 'pincel no canto: só o que cabe na cena');
ok(Nevoa.quantas(Nevoa.forma(30, 30, { forma: 'quadrado', col: 15, lin: 15, tamanho: 99 })) === 81, 'pincel de 99: vira 9 (o máximo)');
ok(Nevoa.quantas(Nevoa.forma(10, 10, { forma: 'retangulo', de: { col: 7, lin: 2 }, ate: { col: 3, lin: 4 } })) === 15, 'retângulo arrastado de trás para frente: 5 × 3');
ok(Nevoa.quantas(Nevoa.forma(10, 10, { forma: 'retangulo', de: { col: -5, lin: -5 }, ate: { col: 99, lin: 99 } })) === 100, 'retângulo maior que a cena: a cena toda, nada fora');
ok(celulas(Nevoa.forma(10, 10, { forma: 'circulo', col: 5, lin: 5, raio: 1 })) === '5,4 4,5 5,5 6,5 5,6', 'círculo de raio 1: uma cruz');
ok(Nevoa.quantas(Nevoa.forma(10, 10, null)) === 0 && Nevoa.quantas(Nevoa.forma(10, 10, { forma: 'quadrado', col: 'x', lin: {} })) === 1, 'forma estragada: não quebra');

/* ---------- as ações do Mestre ---------- */
const estado = { cenas: [], combate: { combatentes: [] } };
const c = ACOES.salvarCena(estado, { nome: 'Cripta', colunas: 10, linhas: 8 });
const cena = estado.cenas[0];
ok(cena.nevoa && cena.nevoa.ativa === true && Nevoa.quantas(Nevoa.exploracao(cena)) === 0, 'cena nova: névoa ligada, tudo escondido');

const pincel = (f) => Nevoa.paraTexto(Nevoa.forma(cena.colunas, cena.linhas, f));
ok(ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'revelar', celulas: pincel({ forma: 'quadrado', col: 2, lin: 2, tamanho: 3 }) }).celulas === 9, 'revelar com o pincel de 3: 9 células');
ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'revelar', celulas: pincel({ forma: 'retangulo', de: { col: 6, lin: 0 }, ate: { col: 7, lin: 1 } }) });
ok(Nevoa.quantas(Nevoa.exploracao(cena)) === 13, 'outra pincelada SOMA à exploração (9 + 4)');
ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'esconder', celulas: pincel({ forma: 'quadrado', col: 2, lin: 2, tamanho: 1 }) });
const e = Nevoa.exploracao(cena);
ok(Nevoa.quantas(e) === 12 && !Nevoa.ligada(e, 2, 2) && Nevoa.ligada(e, 1, 1), 'esconder de novo só a célula do meio: o resto continua revelado');

ok(ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'apagar', celulas: pincel({ forma: 'quadrado', col: 1, lin: 1 }) }).erro, 'modo inventado: recusado');
ok(ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'revelar', celulas: 'A'.repeat(500) }).erro, 'pincelada grande demais: recusada');
ok(ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'revelar', celulas: { a: 1 } }).erro, 'pincelada que não é texto: recusada');
ok(ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'revelar', celulas: '' }).erro, 'pincelada vazia: recusada');
ok(ACOES.pintarNevoa(estado, { cenaId: 'outra', modo: 'revelar', celulas: pincel({ forma: 'quadrado', col: 1, lin: 1 }) }).erro, 'cena que não existe: recusada');
ok(Nevoa.quantas(Nevoa.exploracao(cena)) === 12, '…e nada mudou com os recusados');

ok(!ACOES.revelarTudo(estado, { cenaId: c.id }).erro && Nevoa.quantas(Nevoa.exploracao(cena)) === 80, 'revelar tudo: 80 de 80');
ok(!ACOES.esconderTudo(estado, { cenaId: c.id }).erro && Nevoa.quantas(Nevoa.exploracao(cena)) === 0, 'limpar a exploração: 0 de 80');

/* ligar e desligar */
ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'revelar', celulas: pincel({ forma: 'quadrado', col: 4, lin: 4, tamanho: 2 }) });
ACOES.ligarNevoa(estado, { cenaId: c.id, ativa: false });
ok(cena.nevoa.ativa === false && Nevoa.exploracao(cena) === null && Nevoa.estadoDaVisao(cena) === null, 'desligar: a cena fica sem névoa');
ok(ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'revelar', celulas: pincel({ forma: 'quadrado', col: 1, lin: 1 }) }).erro && ACOES.revelarTudo(estado, { cenaId: c.id }).erro, 'desligada: pintar e revelar tudo são recusados');
ACOES.ligarNevoa(estado, { cenaId: c.id, ativa: true });
ok(Nevoa.quantas(Nevoa.exploracao(cena)) === 4, 'ligar de novo: a exploração de antes volta (4 células)');

/* cena antiga, sem névoa */
const antiga = { id: 'cenaantiga', nome: 'Taverna', colunas: 6, linhas: 6, paredes: [], tokens: [], marcadores: [], areas: [] };
estado.cenas.push(antiga);
ok(Nevoa.estadoDaVisao(antiga) === null && !ACOES.ligarNevoa(estado, { cenaId: 'cenaantiga', ativa: false }).erro && antiga.nevoa === undefined, 'cena antiga: continua sem névoa (desligar não cria nada)');
ACOES.ligarNevoa(estado, { cenaId: 'cenaantiga', ativa: true });
ok(antiga.nevoa.ativa && Nevoa.quantas(Nevoa.exploracao(antiga)) === 0, 'cena antiga: o Mestre liga, e ela começa toda escondida');

/* as duas camadas */
const v = Nevoa.estadoDaVisao(cena);
ok(v && Nevoa.quantas(v.explorada) === 4 && Nevoa.quantas(v.visivel) === 4, 'modo manual: a visão atual é a exploração');

/* redimensionar: as células que continuam guardam o que eram */
ACOES.esconderTudo(estado, { cenaId: c.id });
ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'revelar', celulas: pincel({ forma: 'retangulo', de: { col: 0, lin: 0 }, ate: { col: 9, lin: 0 } }) });
ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'revelar', celulas: pincel({ forma: 'quadrado', col: 9, lin: 7 }) });
ACOES.salvarCena(estado, { id: c.id, nome: 'Cripta', colunas: 12, linhas: 9 });
let r = Nevoa.exploracao(cena);
ok(Nevoa.quantas(r) === 11 && Nevoa.ligada(r, 9, 0) && Nevoa.ligada(r, 9, 7) && !Nevoa.ligada(r, 10, 0) && !Nevoa.ligada(r, 11, 8), 'crescer a cena: as células antigas no mesmo lugar, as novas escondidas');
ACOES.salvarCena(estado, { id: c.id, nome: 'Cripta', colunas: 5, linhas: 5 });
r = Nevoa.exploracao(cena);
ok(Nevoa.quantas(r) === 5 && Nevoa.ligada(r, 4, 0), 'encolher: o que saiu da cena some, o resto fica');

/* o "Desfazer" de cena apagada traz a exploração junto */
const a = ACOES.apagarCena(estado, { id: c.id });
ok(!ACOES.devolverCena(estado, { item: JSON.parse(JSON.stringify(a.item)), posicao: a.posicao }).erro && Nevoa.quantas(Nevoa.exploracao(estado.cenas.find(x => x.id === c.id))) === 5, 'desfazer: a cena volta com a exploração');
const b = ACOES.apagarCena(estado, { id: c.id });
b.item.nevoa = { ativa: false, exploradas: 12 };
ACOES.devolverCena(estado, { item: b.item, posicao: b.posicao });
const devolvida = estado.cenas.find(x => x.id === c.id);
ok(devolvida.nevoa.ativa === true && Nevoa.quantas(Nevoa.exploracao(devolvida)) === 0, 'desfazer com névoa estragada: volta ligada e toda escondida');

/* backup / arquivo do disco (modelo.js, conferirCampanha) */
const deFora = (nevoa) => {
  const camp = estadoVazio(); camp.campanha.nome = 'Teste';
  camp.cenas = [{ id: 'c1', nome: 'X', colunas: 5, linhas: 5, paredes: [], tokens: [], marcadores: [], areas: [], nevoa: nevoa }];
  const limpo = conferirCampanha(JSON.parse(JSON.stringify(camp)));
  return typeof limpo === 'string' ? limpo : limpo.cenas[0];
};
ok(deFora({ ativa: true, exploradas: '//8=' }).nevoa.exploradas === '//8=', 'backup: a névoa válida passa como está');
ok(JSON.stringify(deFora({ ativa: false, exploradas: 'AAA=', lixo: 'x'.repeat(10) }).nevoa) === '{"ativa":false,"exploradas":"AAA="}', 'backup: só os dois campos (lista branca)');
ok(JSON.stringify(deFora('tudo').nevoa) === '{"ativa":true,"exploradas":""}', 'backup: névoa estragada vira ligada e toda escondida');
ok(JSON.stringify(deFora({ exploradas: 'A'.repeat(401) }).nevoa) === '{"ativa":true,"exploradas":""}', 'backup: texto grande demais vira tudo escondido');
const semNevoa = estadoVazio(); semNevoa.campanha.nome = 'Teste';
semNevoa.cenas = [{ id: 'c1', nome: 'X', colunas: 5, linhas: 5, paredes: [], tokens: [], marcadores: [], areas: [] }];
ok(conferirCampanha(semNevoa).cenas[0].nevoa === undefined, 'backup antigo, sem névoa: continua sem');

/* ---------- o campo de visão (para o futuro; não ligado a nada) ---------- */
const sala = { colunas: 9, linhas: 5, paredes: [[4, 0, 1, 4]] };  /* uma parede em pé na coluna 4, com passagem embaixo (linha 4) */
const vis = Nevoa.campoDeVisao(9, 5, { col: 1, lin: 1 }, 20, Nevoa.paredes(sala));
ok(Nevoa.ligada(vis, 3, 1) && Nevoa.ligada(vis, 4, 1), 'visão: vê até a parede, e a parede em si');
ok(!Nevoa.ligada(vis, 6, 1) && !Nevoa.ligada(vis, 8, 0), 'visão: atrás da parede, não');
ok(Nevoa.ligada(Nevoa.campoDeVisao(9, 5, { col: 1, lin: 4 }, 20, Nevoa.paredes(sala)), 8, 4) && !Nevoa.ligada(vis, 5, 4), 'visão: pela passagem de baixo, só quem está alinhado com ela');
const curta = Nevoa.campoDeVisao(9, 5, { col: 1, lin: 1 }, 1, null);
ok(Nevoa.quantas(curta) === 5, 'visão: o alcance limita (raio 1 = a cruz)');
ok(Nevoa.quantas(Nevoa.campoDeVisao(9, 5, { col: 99, lin: 1 }, 5, null)) === 0, 'visão: origem fora da cena não vê nada');

console.log(falhas ? '\n' + falhas + ' FALHA(S)' : '\nTudo certo.');
process.exitCode = falhas ? 1 : 0;
