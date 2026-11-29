/* ===================================================================
   testes/srd/auditar.mjs — confere as regras da mesa contra o SRD 5.1

   COMO USAR (na pasta minha-mesa):
     node testes/srd/auditar.mjs                 contra testes/srd/referencia.json
     node testes/srd/auditar.mjs <5e-database>   contra o banco inteiro
   O banco é um clone de github.com/5e-bits/5e-database (fica FORA do
   repositório). A referencia.json é o recorte dele que o site usa
   (testes/srd/extrair-referencia.mjs a gera) — é ela que o npm test usa,
   pelo testes/acoes/srd.test.cjs. Gera testes/saida/srd/auditoria.md.

   DOIS TIPOS DE APONTAMENTO
     divergência   o site diz uma coisa e o SRD outra: o teste FALHA
     nota          decidido ou para ler (a compra de pontos, que não é
                   do SRD; o texto de cada condição): o teste passa

   NÃO MUDA NADA. Só lê o regras.js, o dados.js e o ficha.js da mesa e
   compara com os dados do SRD (src/2014/en, regras de 2014), item por
   item: magias, monstros, armas, armaduras, perícias, condições, classes
   e as fórmulas da ficha. Cada linha do relatório diz o que o site tem,
   o que o SRD tem, e onde.

   AS MEDIDAS: o SRD está em pés e libras; o site, em metros e quilos,
   com a convenção das edições em português (5 pés = 1,5 m; 1 libra =
   0,5 kg). A conferência converte e compara os números.
   =================================================================== */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as G from './glossario.mjs';

const pasta = process.argv[2] && !/srd\.test/.test(process.argv[1]) ? process.argv[2] : null;
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
/* Do banco inteiro, ou do recorte (referencia.json). */
const REFERENCIA = pasta ? null : JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'referencia.json'), 'utf8'));
const SRD = (nome) => REFERENCIA ? REFERENCIA.en[nome] : JSON.parse(readFileSync(path.join(pasta, 'src', '2014', 'en', '5e-SRD-' + nome + '.json'), 'utf8'));
const SRD_PT = (nome) => REFERENCIA ? REFERENCIA['pt-BR'][nome] : JSON.parse(readFileSync(path.join(pasta, 'src', '2014', 'pt-BR', '5e-SRD-' + nome + '.json'), 'utf8'));

/* ---- carrega os arquivos da mesa (scripts de navegador) num escopo só ---- */
function carregar(arquivos, nomes, extra) {
  const codigo = arquivos.map((f) => readFileSync(path.join(RAIZ, 'publico', f), 'utf8')).join('\n;\n');
  return new Function((extra || '') + codigo + '\n;return {' + nomes.join(',') + '};')();
}
const R = carregar(['regras.js'], ['MAGIAS', 'BESTIARIO', 'ARMAS', 'ARMADURAS', 'PERICIAS', 'CUSTO_COMPRA', 'PONTOS_COMPRA', 'CONJUNTO_PADRAO', 'DADO_POR_CLASSE', 'modificador']);
const condicoesFonte = readFileSync(path.join(RAIZ, 'publico', 'dados.js'), 'utf8');
const CONDICOES = new Function(condicoesFonte.slice(condicoesFonte.indexOf('const CONDICOES'), condicoesFonte.indexOf('/* Peças soltas')) + ';return CONDICOES;')();
/* semAcento já vem do regras.js; Layout.dado só é usado ao rolar. */
const F = carregar(['regras.js', 'ficha.js'], ['Ficha'], 'const Layout = { dado: () => 1 };\n');
const Ficha = F.Ficha;

const relatorio = [];
const secao = (titulo) => relatorio.push('', '## ' + titulo, '');
export const divergencias = [];
export const notas = [];
const achado = (onde, texto) => { relatorio.push('- **' + onde + '** — ' + texto); divergencias.push(onde + ' — ' + texto); total++; };
const nota = (onde, texto) => { relatorio.push('- _(nota)_ **' + onde + '** — ' + texto); notas.push(onde + ' — ' + texto); };
let total = 0;

/* ERROS DO 5e-database, conferidos no PDF oficial do SRD 5.1
   (media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1.pdf). Nesses
   casos vale o PDF, e a auditoria usa o valor dele. */
const CORRECOES_DA_FONTE = {
  'Revivify': { escola: 'necromancy' }      /* PDF p. 174: "3rd-level necromancy" */
};

const pesParaMetros = (texto) => { const n = /(\d+)\s*feet|(\d+)\s*ft/.exec(String(texto)); return n ? Number(n[1] || n[2]) * G.PES_EM_METROS : null; };
const numeros = (texto) => (String(texto).replace(/(\d),(\d)/g, '$1.$2').match(/\d+(\.\d+)?/g) || []).map(Number);
const perto = (a, b) => Math.abs(a - b) < 0.051;
const dados = (texto) => (String(texto).match(/\d+d\d+(\s*[+−-]\s*\d+)?/g) || []).map((d) => d.replace(/\s+/g, '').replace('−', '-'));


/* =================================================================== MAGIAS */
secao('Magias');
const MAGIAS_SRD = SRD('Spells');
const TEMPOS = { '1 action': 'ação', '1 bonus action': 'ação bônus', '1 reaction': 'reação', '1 minute': '1 minuto', '10 minutes': '10 minutos', '1 hour': '1 hora' };
for (const m of R.MAGIAS) {
  const ingles = G.MAGIAS[m.nome];
  const s = ingles && MAGIAS_SRD.find((x) => x.name === ingles);
  if (!s) { achado(m.nome, 'não está no glossário ou não existe no SRD 5.1'); continue; }
  if (m.nivel !== s.level) achado(m.nome, 'nível ' + m.nivel + ' no site; ' + s.level + ' no SRD');
  const escolaSrd = (CORRECOES_DA_FONTE[s.name] && CORRECOES_DA_FONTE[s.name].escola) || s.school.index;
  if (G.ESCOLAS[m.escola] !== escolaSrd) achado(m.nome, 'escola "' + m.escola + '" no site; ' + escolaSrd + ' no SRD');
  const tempo = TEMPOS[s.casting_time];
  if (tempo && !String(m.tempo).toLowerCase().startsWith(tempo)) achado(m.nome, 'tempo de conjuração "' + m.tempo + '" no site; "' + s.casting_time + '" no SRD');
  if (s.ritual && !m.ritual && !/ritual/i.test(m.tempo + m.texto)) achado(m.nome, 'é RITUAL no SRD; o site não diz');
  /* alcance */
  const alcanceSrd = s.range;
  if (/^Self/.test(alcanceSrd)) { if (!/pessoal/i.test(m.alcance)) achado(m.nome, 'alcance "' + m.alcance + '"; no SRD é "' + alcanceSrd + '" (pessoal)'); }
  else if (alcanceSrd === 'Touch') { if (!/toque/i.test(m.alcance)) achado(m.nome, 'alcance "' + m.alcance + '"; no SRD é toque'); }
  else { const metros = pesParaMetros(alcanceSrd); if (metros !== null && !numeros(m.alcance).some((n) => perto(n, metros))) achado(m.nome, 'alcance "' + m.alcance + '"; no SRD ' + alcanceSrd + ' = ' + String(metros).replace('.', ',') + ' m'); }
  if (/^Self \(/.test(alcanceSrd)) { const metros = pesParaMetros(alcanceSrd); if (metros !== null && !numeros(m.alcance + ' ' + m.texto).some((n) => perto(n, metros))) achado(m.nome, 'a área "' + alcanceSrd + '" (' + String(metros).replace('.', ',') + ' m) não aparece'); }
  /* componentes */
  const comp = (m.componentes.match(/\b[VSM]\b/g) || []).sort().join(',');
  if (comp !== s.components.slice().sort().join(',')) achado(m.nome, 'componentes ' + comp + ' no site; ' + s.components.join(', ') + ' no SRD');
  if (s.material && !/\(/.test(m.componentes)) achado(m.nome, 'o componente material do SRD ("' + s.material + '") não está descrito');
  /* duração e concentração */
  const concSite = /concentra/i.test(m.duracao);
  if (concSite !== !!s.concentration) achado(m.nome, 'concentração: ' + (concSite ? 'sim' : 'não') + ' no site; ' + (s.concentration ? 'sim' : 'não') + ' no SRD ("' + s.duration + '")');
  const durN = numeros(s.duration), durSite = numeros(m.duracao);
  if (durN.length && !durN.every((n) => durSite.includes(n))) achado(m.nome, 'duração "' + m.duracao + '"; no SRD "' + s.duration + '"');
  /* classes */
  const classesSrd = s.classes.map((c) => c.name).sort();
  const classesSite = (m.classes || []).map((c) => G.CLASSES[c] || c).sort();
  const faltam = classesSrd.filter((c) => !classesSite.includes(c)), sobram = classesSite.filter((c) => !classesSrd.includes(c));
  if (faltam.length || sobram.length) achado(m.nome, 'classes: ' + (faltam.length ? 'faltam ' + faltam.join(', ') : '') + (faltam.length && sobram.length ? '; ' : '') + (sobram.length ? 'sobram ' + sobram.join(', ') + ' (não estão na lista do SRD)' : ''));
  /* dano / cura no nível base */
  const base = s.damage && (s.damage.damage_at_slot_level ? s.damage.damage_at_slot_level[String(s.level)] : s.damage.damage_at_character_level && s.damage.damage_at_character_level['1']);
  if (base && !dados(m.texto).some((d) => d.replace(/\+MOD/i, '') === base.replace(/\s+/g, '').replace(/\+MOD/i, ''))) achado(m.nome, 'o dano base do SRD (' + base + ') não aparece no texto');
  if (s.damage && s.damage.damage_type) { const nomes = G.DANOS[s.damage.damage_type.index] || []; if (!nomes.some((n) => m.texto.toLowerCase().includes(n))) achado(m.nome, 'o tipo de dano do SRD (' + s.damage.damage_type.name + ') não aparece no texto'); }
  const cura = s.heal_at_slot_level && s.heal_at_slot_level[String(s.level)];
  if (cura && !dados(m.texto).includes(cura.replace(/\s+/g, '').replace(/\+MOD/i, ''))) achado(m.nome, 'a cura do SRD (' + cura + ') não aparece no texto');
  if (s.dc && !new RegExp(Object.entries({ str: 'força', dex: 'destreza', con: 'constituição', int: 'inteligência', wis: 'sabedoria', cha: 'carisma' }).find(([k]) => k === s.dc.dc_type.index)[1], 'i').test(m.texto)) achado(m.nome, 'a salvaguarda do SRD (' + s.dc.dc_type.name + ') não aparece no texto');
  if (s.higher_level && s.higher_level.length && !m.superior) achado(m.nome, 'o SRD tem "Em níveis superiores"; o site não');
  if (s.area_of_effect) { const metros = s.area_of_effect.size * G.PES_EM_METROS; if (!numeros(m.texto + ' ' + m.alcance).some((n) => perto(n, metros))) achado(m.nome, 'a área do SRD (' + s.area_of_effect.type + ' de ' + s.area_of_effect.size + ' pés = ' + String(metros).replace('.', ',') + ' m) não aparece'); }
}
relatorio.push('', '_O site tem ' + R.MAGIAS.length + ' das ' + MAGIAS_SRD.length + ' magias do SRD._');


/* =================================================================== MONSTROS */
secao('Monstros');
const MONSTROS_SRD = SRD('Monsters');
const nd = (texto) => { const [a, b] = String(texto).split('/'); return b ? Number(a) / Number(b) : Number(a); };
for (const m of R.BESTIARIO) {
  const ingles = G.MONSTROS[m.nome];
  const s = ingles && MONSTROS_SRD.find((x) => x.name === ingles);
  if (!s) { achado(m.nome, 'não está no glossário ou não existe no SRD 5.1'); continue; }
  if (G.TAMANHOS[m.tamanho] !== s.size) achado(m.nome, 'tamanho ' + m.tamanho + '; ' + s.size + ' no SRD');
  if (G.TIPOS_DE_CRIATURA[m.tipo] !== s.type) achado(m.nome, 'tipo ' + m.tipo + '; ' + s.type + ' no SRD');
  if (G.ALINHAMENTOS[m.alinhamento] !== s.alignment) achado(m.nome, 'alinhamento "' + m.alinhamento + '"; "' + s.alignment + '" no SRD');
  if (m.ca !== s.armor_class[0].value) achado(m.nome, 'CA ' + m.ca + '; ' + s.armor_class[0].value + ' no SRD');
  if (m.pv !== s.hit_points) achado(m.nome, 'PV ' + m.pv + '; ' + s.hit_points + ' no SRD');
  if (String(m.dadosVida).replace(/\s+/g, '') !== String(s.hit_points_roll).replace(/\s+/g, '')) achado(m.nome, 'dados de vida ' + m.dadosVida + '; ' + s.hit_points_roll + ' no SRD');
  for (const [chave, ing] of Object.entries(G.ATRIBUTOS)) {
    const nomeIng = { str: 'strength', dex: 'dexterity', con: 'constitution', int: 'intelligence', wis: 'wisdom', cha: 'charisma' }[ing];
    if (m.atributos[chave] !== s[nomeIng]) achado(m.nome, chave.toUpperCase() + ' ' + m.atributos[chave] + '; ' + s[nomeIng] + ' no SRD');
  }
  if (Math.abs(nd(m.nd) - s.challenge_rating) > 1e-9) achado(m.nome, 'ND ' + m.nd + '; ' + s.challenge_rating + ' no SRD');
  if (m.xp !== s.xp) achado(m.nome, 'XP ' + m.xp + '; ' + s.xp + ' no SRD');
  for (const [modo, valor] of Object.entries(s.speed)) {
    if (modo === 'hover') continue;
    const metros = pesParaMetros(valor);
    if (metros !== null && !numeros(m.deslocamento).some((n) => perto(n, metros))) achado(m.nome, 'deslocamento "' + m.deslocamento + '"; no SRD ' + modo + ' ' + valor + ' (' + String(metros).replace('.', ',') + ' m)');
  }
  const pp = s.senses.passive_perception;
  if (pp !== undefined && !numeros(m.sentidos).includes(pp)) achado(m.nome, 'Percepção passiva: o SRD diz ' + pp + '; o site "' + m.sentidos + '"');
  for (const sentido of ['darkvision', 'blindsight', 'tremorsense', 'truesight']) {
    if (s.senses[sentido]) { const metros = pesParaMetros(s.senses[sentido]); if (!numeros(m.sentidos).some((n) => perto(n, metros))) achado(m.nome, sentido + ' ' + s.senses[sentido] + ' (' + String(metros).replace('.', ',') + ' m) no SRD; o site "' + m.sentidos + '"'); }
  }
  /* salvaguardas e perícias */
  for (const p of s.proficiencies || []) {
    const n = p.proficiency.name;
    const alvo = /^Saving Throw/.test(n) ? (m.salvaguardas || '') : (m.pericias || '');
    if (!numeros(alvo).includes(p.value)) achado(m.nome, n + ' +' + p.value + ' no SRD; o site "' + alvo + '"');
  }
  /* resistências e imunidades: só a contagem, o texto é traduzido */
  /* Conta os TIPOS de dano: o SRD junta "bludgeoning, piercing, and
     slashing from nonmagical weapons" numa entrada só, o site separa. */
  const conta = (lista) => (lista || []).join(', ').split(/,| and /).filter((x) => x.trim()).length;
  const contaSite = (t) => (t ? String(t).split(/[,;]| e /).filter((x) => x.trim()).length : 0);
  const textoSrd = JSON.stringify([s.damage_resistances, s.damage_immunities]);
  const textoSite = String(m.resistencias || '') + ' ' + String(m.imunidades || '');
  if (/silvered/.test(textoSrd) && !/prata|pratead/i.test(textoSite)) achado(m.nome, 'o SRD exige arma PRATEADA para ignorar a resistência (que não sejam prateadas); o site não diz');
  if (/adamantine/.test(textoSrd) && !/adamantin/i.test(textoSite)) achado(m.nome, 'o SRD fala de adamantina; o site não');
  if (conta(s.damage_vulnerabilities) !== contaSite(m.vulnerabilidades)) achado(m.nome, 'vulnerabilidades: SRD ' + JSON.stringify(s.damage_vulnerabilities) + '; site "' + (m.vulnerabilidades || '') + '"');
  if (conta(s.damage_immunities) !== contaSite(m.imunidades)) achado(m.nome, 'imunidades a dano: SRD ' + JSON.stringify(s.damage_immunities) + '; site "' + (m.imunidades || '') + '"');
  if (conta(s.damage_resistances) !== contaSite(m.resistencias)) achado(m.nome, 'resistências: SRD ' + JSON.stringify(s.damage_resistances) + '; site "' + (m.resistencias || '') + '"');
  if (conta(s.condition_immunities) !== contaSite(m.imunidadesCondicao)) achado(m.nome, 'imunidades a condição: SRD ' + JSON.stringify((s.condition_immunities || []).map((c) => c.name)) + '; site "' + (m.imunidadesCondicao || '') + '"');
  /* traços e ações: quantos, e os números de cada ataque */
  if ((s.special_abilities || []).length !== (m.tracos || []).length) achado(m.nome, 'traços: ' + (m.tracos || []).length + ' no site; ' + (s.special_abilities || []).length + ' no SRD (' + (s.special_abilities || []).map((a) => a.name).join(', ') + ')');
  if ((s.actions || []).length !== (m.acoes || []).length) achado(m.nome, 'ações: ' + (m.acoes || []).length + ' no site; ' + (s.actions || []).length + ' no SRD (' + (s.actions || []).map((a) => a.name).join(', ') + ')');
  const textoAcoes = (m.acoes || []).map((a) => a.texto).join(' | ');
  for (const a of s.actions || []) {
    if (a.attack_bonus !== undefined && !new RegExp('\\+' + a.attack_bonus + '\\b').test(textoAcoes)) achado(m.nome, 'ação "' + a.name + '": +' + a.attack_bonus + ' para acertar no SRD, que não aparece no site');
    for (const d of a.damage || []) {
      const dado = d.damage_dice && d.damage_dice.replace(/\s+/g, '');
      if (dado && !dados(textoAcoes).includes(dado)) achado(m.nome, 'ação "' + a.name + '": dano ' + d.damage_dice + ' no SRD, que não aparece no site');
    }
  }
  if ((s.legendary_actions || []).length && !(m.lendarias || []).length) achado(m.nome, 'o SRD tem ' + s.legendary_actions.length + ' ações lendárias; o site nenhuma');
  if ((s.reactions || []).length && !(m.reacoes || []).length) achado(m.nome, 'o SRD tem reação (' + s.reactions.map((r) => r.name).join(', ') + '); o site não');
}
relatorio.push('', '_O site tem ' + R.BESTIARIO.length + ' dos ' + MONSTROS_SRD.length + ' monstros do SRD._');


/* =================================================================== ARMAS E ARMADURAS */
secao('Armas');
const EQUIP = SRD('Equipment');
const custo = (c) => c.quantity + ' ' + G.MOEDAS[c.unit];
for (const a of R.ARMAS) {
  const s = EQUIP.find((x) => x.name === G.ARMAS[a.nome]);
  if (!s) { achado(a.nome, 'não está no glossário ou não existe no SRD'); continue; }
  if (a.dano !== s.damage.damage_dice) achado(a.nome, 'dano ' + a.dano + '; ' + s.damage.damage_dice + ' no SRD');
  if (!(G.DANOS[s.damage.damage_type.index] || []).includes(String(a.tipoDano).toLowerCase())) achado(a.nome, 'tipo de dano ' + a.tipoDano + '; ' + s.damage.damage_type.name + ' no SRD');
  if (!perto(a.peso, s.weight * G.LIBRA_EM_KG)) achado(a.nome, 'peso ' + a.peso + ' kg; ' + s.weight + ' lb = ' + s.weight * G.LIBRA_EM_KG + ' kg no SRD');
  if (a.valor !== custo(s.cost)) achado(a.nome, 'valor ' + a.valor + '; ' + custo(s.cost) + ' no SRD');
  const props = String(a.propriedades).toLowerCase();
  for (const p of s.properties || []) {
    const pt = G.PROPRIEDADES[p.index];
    if (pt && !props.includes(pt)) achado(a.nome, 'falta a propriedade ' + p.name + ' (' + pt + ')');
  }
  if (s.two_handed_damage && !props.includes(s.two_handed_damage.damage_dice)) achado(a.nome, 'versátil: ' + s.two_handed_damage.damage_dice + ' no SRD');
  const alcance = s.throw_range || (s.weapon_range === 'Ranged' ? s.range : null);
  if (alcance) {
    const normal = alcance.normal * G.PES_EM_METROS, longo = alcance.long * G.PES_EM_METROS;
    if (!numeros(props).some((n) => perto(n, normal)) || !numeros(props).some((n) => perto(n, longo))) achado(a.nome, 'alcance ' + alcance.normal + '/' + alcance.long + ' pés (' + String(normal).replace('.', ',') + '/' + String(longo).replace('.', ',') + ' m) no SRD; o site "' + a.propriedades + '"');
  }
}
secao('Armaduras');
for (const a of R.ARMADURAS) {
  const s = EQUIP.find((x) => x.name === G.ARMADURAS[a.nome]);
  if (!s) { achado(a.nome, 'não está no glossário ou não existe no SRD'); continue; }
  const ca = s.armor_class;
  const esperado = a.nome === 'Escudo' ? '+' + ca.base : ca.base + (ca.dex_bonus ? ' + Des' + (ca.max_bonus ? ' (máx ' + ca.max_bonus + ')' : '') : '');
  if (a.ca !== esperado) achado(a.nome, 'CA "' + a.ca + '"; "' + esperado + '" no SRD');
  if (!perto(a.peso, s.weight * G.LIBRA_EM_KG)) achado(a.nome, 'peso ' + a.peso + ' kg; ' + s.weight + ' lb = ' + s.weight * G.LIBRA_EM_KG + ' kg no SRD');
  if (a.valor !== custo(s.cost)) achado(a.nome, 'valor ' + a.valor + '; ' + custo(s.cost) + ' no SRD');
  const props = String(a.propriedades).toLowerCase();
  if (s.stealth_disadvantage !== props.includes('desvantagem em furtividade')) achado(a.nome, 'desvantagem em Furtividade: ' + (s.stealth_disadvantage ? 'sim' : 'não') + ' no SRD');
  if (s.str_minimum && !props.includes('força ' + s.str_minimum)) achado(a.nome, 'exige Força ' + s.str_minimum + ' no SRD');
  if (s.armor_category && s.armor_category !== 'Shield' && !props.includes({ Light: 'leve', Medium: 'média', Heavy: 'pesada' }[s.armor_category])) achado(a.nome, 'categoria ' + s.armor_category + ' no SRD');
}


/* =================================================================== PERÍCIAS, CONDIÇÕES, CLASSES */
secao('Perícias');
const PERICIAS_PT = SRD_PT('Skills'), PERICIAS_EN = SRD('Skills');
for (const p of PERICIAS_EN) {
  const pt = PERICIAS_PT.find((x) => x.index === p.index).name;
  const site = R.PERICIAS.find((x) => x[0] === pt);
  const atributo = Object.entries(G.ATRIBUTOS).find(([, v]) => v === p.ability_score.index)[0];
  if (!site) achado(pt, 'não está na lista do site');
  else if (site[1] !== atributo) achado(pt, 'atributo ' + site[1] + '; ' + atributo + ' no SRD');
}
secao('Condições');
const CONDICOES_PT = SRD_PT('Conditions'), CONDICOES_EN = SRD('Conditions');
for (const c of CONDICOES_EN) {
  const pt = CONDICOES_PT.find((x) => x.index === c.index).name;
  if (!CONDICOES[pt]) achado(pt, 'não está na lista do site (dados.js, CONDICOES)');
  else nota(pt, 'texto do site, para ler junto do SRD (' + c.desc.length + ' itens no SRD): "' + CONDICOES[pt].replace(/<[^>]+>/g, '') + '"');
}
secao('Classes: dado de vida');
for (const c of SRD('Classes')) {
  const pt = Object.entries(G.CLASSES).find(([, v]) => v === c.name)[0];
  if (R.DADO_POR_CLASSE[pt] !== c.hit_die) achado(pt, 'd' + R.DADO_POR_CLASSE[pt] + '; d' + c.hit_die + ' no SRD');
}


/* =================================================================== FÓRMULAS DA FICHA */
secao('Fórmulas da ficha');
const NIVEIS = SRD('Levels');
const ficha = (extra) => Object.assign({ nivel: 1, base: { for: 10, des: 10, con: 10, int: 10, sab: 10, car: 10 }, bonus: {}, salvaguardas: [], pericias: [], moedas: {}, itens: [] }, extra);
/* proficiência */
for (let n = 1; n <= 20; n++) {
  const s = NIVEIS.find((x) => x.class.index === 'fighter' && x.level === n && !x.subclass);
  if (Ficha.proficiencia(ficha({ nivel: n })) !== s.prof_bonus) achado('Proficiência', 'nível ' + n + ': +' + Ficha.proficiencia(ficha({ nivel: n })) + '; +' + s.prof_bonus + ' no SRD');
}
/* modificador */
for (let v = 1; v <= 30; v++) if (R.modificador(v) !== Math.floor((v - 10) / 2)) achado('Modificador', 'valor ' + v + ': ' + R.modificador(v));
/* PV: nível 1 = dado + CON; depois, média (metade + 1) + CON */
for (const [pt, dado] of Object.entries(R.DADO_POR_CLASSE)) {
  const f = ficha({ nivel: 5, dadoVida: dado, base: { for: 10, des: 10, con: 14, int: 10, sab: 10, car: 10 } });
  const esperado = dado + 2 + 4 * (dado / 2 + 1 + 2);
  if (Ficha.pvMedio(f) !== esperado) achado('PV (' + pt + ')', 'nível 5, CON 14: ' + Ficha.pvMedio(f) + '; ' + esperado + ' pela regra do SRD');
}
/* CA das armaduras */
const cas = [['Couro', 16, 14], ['Camisão de Malha', 18, 15], ['Placas', 16, 18], [null, 14, 12]];
for (const [armadura, des, esperado] of cas) {
  const f = ficha({ armadura: armadura || '', base: { for: 10, des: des, con: 10, int: 10, sab: 10, car: 10 } });
  if (Ficha.ca(f) !== esperado) achado('CA', (armadura || 'sem armadura') + ', DES ' + des + ': ' + Ficha.ca(f) + '; ' + esperado + ' pela regra');
}
/* magia */
{
  const f = ficha({ nivel: 5, atributoMagia: 'int', base: { for: 10, des: 10, con: 10, int: 18, sab: 10, car: 10 } });
  if (Ficha.cdMagia(f) !== 8 + 3 + 4) achado('CD de magia', Ficha.cdMagia(f) + '; 15 (8 + prof 3 + INT 4)');
  if (Ficha.ataqueMagia(f) !== 3 + 4) achado('Ataque de magia', Ficha.ataqueMagia(f) + '; +7');
}
/* magias preparadas: SRD — mago/clérigo/druida: mod + nível NA CLASSE; paladino: mod + METADE do nível de paladino */
{
  const paladino = ficha({ classe: 'Paladino', nivel: 5, atributoMagia: 'car', base: { for: 10, des: 10, con: 10, int: 10, sab: 10, car: 16 } });
  const esperado = Math.max(1, 3 + Math.floor(5 / 2));
  if (Ficha.limitePreparadas(paladino) !== esperado) achado('Magias preparadas', 'paladino nível 5, CAR 16: ' + Ficha.limitePreparadas(paladino) + '; ' + esperado + ' no SRD (CAR + metade do nível de paladino)');
  const multi = ficha({ classe: 'Mago', nivel: 3, classe2: 'Guerreiro', nivel2: 2, atributoMagia: 'int', base: { for: 10, des: 10, con: 10, int: 16, sab: 10, car: 10 } });
  if (Ficha.limitePreparadas(multi) !== 3 + 3) achado('Magias preparadas', 'mago 3 / guerreiro 2, INT 16: ' + Ficha.limitePreparadas(multi) + '; 6 no SRD (só o nível de MAGO conta)');
}
/* carga e moedas: 15 × FOR libras; 50 moedas = 1 libra — com 1 lb = 0,5 kg */
{
  const f = ficha({ base: { for: 14, des: 10, con: 10, int: 10, sab: 10, car: 10 }, moedas: { po: 100 } });
  if (!perto(Ficha.cargaMaxima(f), 14 * 15 * G.LIBRA_EM_KG)) achado('Carga', Ficha.cargaMaxima(f) + ' kg; ' + 14 * 15 * G.LIBRA_EM_KG + ' kg');
  if (!perto(Ficha.pesoMoedas(f), 100 / 50 * G.LIBRA_EM_KG)) achado('Peso das moedas', '100 moedas = ' + Ficha.pesoMoedas(f).toFixed(2) + ' kg; ' + (100 / 50 * G.LIBRA_EM_KG) + ' kg com a mesma conversão das armas e da carga (1 lb = 0,5 kg)');
}
/* compra de pontos e conjunto padrão: não estão no SRD 5.1 */
const regrasTexto = JSON.stringify(SRD('Rules')) + JSON.stringify(SRD('Rule-Sections'));
const flags = (SRD('Rules')[0] || {});
if (flags.temCompraDePontos !== undefined && (flags.temCompraDePontos || flags.temConjuntoPadrao)) achado('Regras', 'o SRD passou a ter compra de pontos ou conjunto padrão: rever a nota');
/* Decidido com o Thiago em 2026-11-29: ficam (mecânica, sem texto
   copiado) — anotado no regras.js. Por isso é nota, não divergência. */
if (!/27 points|point.buy/i.test(regrasTexto)) nota('Compra de pontos (27 pontos)', 'não está no SRD 5.1 (é do Livro do Jogador, cap. 1); fica, por decisão.');
if (!/15, 14, 13, 12, 10, 8/.test(regrasTexto)) nota('Conjunto padrão (15, 14, 13, 12, 10, 8)', 'não está no SRD 5.1 (Livro do Jogador, cap. 1); fica, por decisão.');
/* espaços de magia: a tabela do site (Ficha.espacosPelaTabela) contra
   a de cada classe no SRD, nível 1 a 20 */
for (const [pt, ing] of Object.entries(G.CLASSES)) {
  for (let n = 1; n <= 20; n++) {
    const s = NIVEIS.find((x) => x.class.name === ing && x.level === n && !x.subclass);
    const sc = s && s.spellcasting;
    const esperado = {};
    if (sc) for (let k = 1; k <= 9; k++) if (sc['spell_slots_level_' + k]) esperado[k] = sc['spell_slots_level_' + k];
    const site = Ficha.espacosPelaTabela(ficha({ classe: pt, nivel: n }));
    const igual = JSON.stringify(Object.keys(esperado).sort().map((k) => [k, esperado[k]])) === JSON.stringify(Object.keys(site).sort().map((k) => [k, site[k]]));
    if (!igual) achado('Espaços de magia (' + pt + ' ' + n + ')', 'site ' + JSON.stringify(site) + '; SRD ' + JSON.stringify(esperado));
  }
}
/* multiclasse (SRD, "Multiclass Spellcaster"): mago 3 + paladino 4 = conjurador 5 */
{
  const site = Ficha.espacosPelaTabela(ficha({ classe: 'Mago', nivel: 3, classe2: 'Paladino', nivel2: 4 }));
  if (JSON.stringify(site) !== JSON.stringify({ 1: 4, 2: 3, 3: 2 })) achado('Espaços de magia (multiclasse)', 'mago 3 / paladino 4: ' + JSON.stringify(site) + '; o SRD dá a linha do conjurador de nível 5 (4, 3, 2)');
}


/* =================================================================== o relatório */
const saida = path.join(RAIZ, 'testes', 'saida', 'srd');
mkdirSync(saida, { recursive: true });
writeFileSync(path.join(saida, 'auditoria.md'), ['# Auditoria das regras contra o SRD 5.1', '', 'Gerada por `testes/srd/auditar.mjs` em ' + new Date().toISOString().slice(0, 10) + '. ' + total + ' divergências, ' + notas.length + ' notas.'].concat(relatorio).join('\n') + '\n');
if (/auditar\.mjs$/.test(process.argv[1] || '')) console.log(total + ' divergências, ' + notas.length + ' notas → testes/saida/srd/auditoria.md');
