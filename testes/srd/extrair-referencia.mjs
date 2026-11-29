/* ===================================================================
   testes/srd/extrair-referencia.mjs — o recorte do SRD que o site usa

   COMO USAR (na pasta minha-mesa):
     node testes/srd/extrair-referencia.mjs <pasta-do-5e-database>

   O banco inteiro (5e-bits/5e-database) tem dezenas de MB e fica fora
   do repositório. Para o npm test conferir as regras sem ele, este
   script grava em testes/srd/referencia.json só o que o site tem: as
   magias, os monstros, as armas e armaduras do glossário, as perícias,
   condições, classes e as tabelas por nível. Ao pôr uma magia ou um
   monstro novo no site, ponha no glossário e rode este script de novo.

   O conteúdo é do SRD 5.1 (CC-BY-4.0, Wizards of the Coast), no formato
   do 5e-database (MIT) — ver a atribuição dentro do arquivo gerado.
   =================================================================== */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as G from './glossario.mjs';

const pasta = process.argv[2];
if (!pasta) { console.log('uso: node testes/srd/extrair-referencia.mjs <pasta-do-5e-database>'); process.exit(1); }
const ler = (idioma, nome) => JSON.parse(readFileSync(path.join(pasta, 'src', '2014', idioma, '5e-SRD-' + nome + '.json'), 'utf8'));
const so = (lista, nomes) => lista.filter((x) => nomes.includes(x.name));

const niveis = ler('en', 'Levels').filter((x) => !x.subclass).map((x) => ({ class: { index: x.class.index, name: x.class.name }, level: x.level, prof_bonus: x.prof_bonus, spellcasting: x.spellcasting }));
const regras = JSON.stringify(ler('en', 'Rules')) + JSON.stringify(ler('en', 'Rule-Sections'));
const referencia = {
  atribuicao: 'This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC, licensed under CC-BY-4.0. Data format: 5e-bits/5e-database (MIT).',
  en: {
    Spells: so(ler('en', 'Spells'), Object.values(G.MAGIAS)),
    Monsters: so(ler('en', 'Monsters'), Object.values(G.MONSTROS)),
    Equipment: so(ler('en', 'Equipment'), Object.values(G.ARMAS).concat(Object.values(G.ARMADURAS))),
    Skills: ler('en', 'Skills'), Conditions: ler('en', 'Conditions'), Classes: ler('en', 'Classes').map((c) => ({ index: c.index, name: c.name, hit_die: c.hit_die })),
    Levels: niveis,
    /* Só o que a auditoria procura nas regras: se há compra de pontos. */
    Rules: [{ temCompraDePontos: /27 points|point.buy/i.test(regras), temConjuntoPadrao: /15, 14, 13, 12, 10, 8/.test(regras) }], 'Rule-Sections': []
  },
  'pt-BR': { Skills: ler('pt-BR', 'Skills'), Conditions: ler('pt-BR', 'Conditions') }
};
const saida = path.join(path.dirname(fileURLToPath(import.meta.url)), 'referencia.json');
writeFileSync(saida, JSON.stringify(referencia));
console.log('referencia.json: ' + Math.round(readFileSync(saida).length / 1024) + ' KB');
