/* O NOME da área do Mestre (MESA3D.md, etapa C): opcional, só texto,
   sem letras de controle, até 30; vazio é "Mestre". Continua UMA área
   do Mestre por cena. O jogador não escolhe nome (a dele é a do herói),
   e a área do Mestre na névoa — com nome e tudo — não chega a ele. */
const { ACOES } = require('../../publico/acoes.js');
const { visaoDoJogador, aplicarAcaoJogador, ACOES_JOGADOR } = require('../../publico/visao.js');
const Nevoa = require('../../publico/nevoa.js');
let falhas = 0;
const ok = (c, t) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + t); if (!c) falhas++; };

const estado = {
  campanha: { nome: 'Teste', sessao: 1 }, mestre: { nome: 'Thiago' },
  herois: [{ id: 'h1', dono: 'ana', nome: 'Lyra Ventoleve', pv: 10, pvMax: 10, ficha: {} }],
  cenas: [], combate: { ativo: false, rodada: 1, combatentes: [], registro: [] }
};
const ana = { papel: 'jogador', jogadorId: 'ana', nome: 'Ana' };
const c = ACOES.salvarCena(estado, { nome: 'Salão', colunas: 12, linhas: 8 });
const cena = estado.cenas[0];
const area = () => cena.areas.find((a) => a.dono === 'mestre');

ok(!ACOES.marcarArea(estado, { cenaId: c.id, x: 3, y: 4, raio: 6 }).erro && area().nome === 'Mestre', 'sem nome: "Mestre", como sempre foi');
ok(!ACOES.marcarArea(estado, { cenaId: c.id, x: 3, y: 4, raio: 6, nome: '  Bola de Fogo  ' }).erro && area().nome === 'Bola de Fogo', 'com nome: "Bola de Fogo" (sem os espaços das pontas)');
ok(cena.areas.filter((a) => a.dono === 'mestre').length === 1, 'continua UMA área do Mestre por cena (marcar de novo muda a dele)');
ACOES.marcarArea(estado, { cenaId: c.id, x: 3, y: 4, raio: 6, nome: 'x'.repeat(80) });
ok(area().nome === 'x'.repeat(30), 'nome longo: cortado em 30');
ACOES.marcarArea(estado, { cenaId: c.id, x: 3, y: 4, raio: 6, nome: 'Né\u0000voa\u001b\u007f' });
ok(area().nome === 'Névoa', 'letras de controle saem');
for (const estranho of [42, { a: 1 }, ['Bola'], null, true, '   ']) {
  ACOES.marcarArea(estado, { cenaId: c.id, x: 3, y: 4, raio: 6, nome: estranho });
  ok(area().nome === 'Mestre', 'nome que não é texto (ou vazio): "Mestre" — ' + JSON.stringify(estranho));
}
ok(ACOES.marcarArea(estado, { cenaId: c.id, x: 3, y: 4, raio: 99, nome: 'Grande' }).erro === 'O raio vai de 1,5 a 36 m.', 'o raio continua conferido (99 m: recusado)');
ok(ACOES.marcarArea(estado, { cenaId: c.id, x: 'a', y: 4, raio: 6 }).erro === 'Escolha o centro da área no mapa.', 'o centro continua conferido');

/* O jogador: nome não vem dele. */
ok(!aplicarAcaoJogador('marcarMinhaArea', estado, ana, { x: 8, y: 4, raio: 3, nome: 'Bola de Fogo' }).erro, 'a Ana marca a dela, tentando mandar um nome');
ok(cena.areas.find((a) => a.dono === 'j:ana').nome === 'Lyra Ventoleve', '…a área leva o nome do herói, não o mandado');
ok(typeof ACOES_JOGADOR === 'object' && 'marcarMinhaArea' in ACOES_JOGADOR && !('marcarArea' in ACOES_JOGADOR) && !('tirarArea' in ACOES_JOGADOR) && !('limparAreas' in ACOES_JOGADOR), 'marcarArea, tirarArea e limparAreas (as do Mestre) não são ações de jogador');
ok(aplicarAcaoJogador('marcarArea', estado, ana, { cenaId: c.id, x: 1, y: 1, raio: 3, nome: 'Hack' }).erro && !cena.areas.some((a) => a.nome === 'Hack'), 'a Ana pedindo marcarArea pelo canal de jogador: recusado, nada gravado');

/* A névoa: a área do Mestre com nome, no escuro, não vai. */
ACOES.marcarArea(estado, { cenaId: c.id, x: 10, y: 3, raio: 3, nome: 'Armadilha Secreta' });
const pincel = (f) => Nevoa.paraTexto(Nevoa.forma(12, 8, f));
ACOES.revelarTudo(estado, { cenaId: c.id });
ACOES.pintarNevoa(estado, { cenaId: c.id, modo: 'esconder', celulas: pincel({ forma: 'retangulo', de: { col: 8, lin: 0 }, ate: { col: 11, lin: 7 } }) });
let v = visaoDoJogador(estado, 'ana');
ok(JSON.stringify(v).indexOf('Armadilha') === -1 && v.cena.areas.length === 1 && v.cena.areas[0].minha, 'na névoa: nem a área nem o nome chegam à Ana (só a dela)');
ACOES.revelarTudo(estado, { cenaId: c.id });
v = visaoDoJogador(estado, 'ana');
ok(v.cena.areas.some((a) => a.nome === 'Armadilha Secreta' && !a.minha && a.dono === undefined), 'revelada: chega com o nome, sem o dono');

console.log(falhas ? falhas + ' FALHAS' : '\nO nome da área do Mestre certo no Node.');
process.exit(falhas ? 1 : 0);
