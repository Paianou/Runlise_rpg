/* ===================================================================
   testes/srd/glossario.mjs — o nome de cada coisa, português → SRD

   POR QUE EXISTE
   O SRD 5.1 oficial está em inglês. O site está em português. Para
   conferir "Bola de Fogo" contra o livro, a auditoria precisa saber
   que ela é "Fireball" — e para o site não chamar a mesma coisa de dois
   jeitos, este é o lugar de cada termo.

   De onde vêm os termos em português:
     - perícias, condições, tipos de dano, escolas de magia, atributos:
       a tradução pt-BR do próprio 5e-database (src/2014/pt-BR);
     - o resto: os nomes que o site já usa (regras.js), conferidos um a
       um contra o original em inglês.
   Onde o site usa um termo diferente do pt-BR do 5e-database (ex.:
   "ígneo" × "Fogo"), a auditoria aponta — a escolha é de quem decide o
   glossário, não do script.
   =================================================================== */

export const MAGIAS = {
  'Raio de Fogo': 'Fire Bolt', 'Toque Gélido': 'Chill Touch', 'Orientação': 'Guidance', 'Luz': 'Light',
  'Prestidigitação': 'Prestidigitation', 'Mísseis Mágicos': 'Magic Missile', 'Escudo Arcano': 'Shield',
  'Curar Ferimentos': 'Cure Wounds', 'Palavra Curativa': 'Healing Word', 'Bênção': 'Bless', 'Sono': 'Sleep',
  'Enfeitiçar Pessoa': 'Charm Person', 'Detectar Magia': 'Detect Magic', 'Invisibilidade': 'Invisibility',
  'Imobilizar Pessoa': 'Hold Person', 'Raio Ardente': 'Scorching Ray', 'Passo Nebuloso': 'Misty Step',
  'Restauração Menor': 'Lesser Restoration', 'Bola de Fogo': 'Fireball', 'Contramágica': 'Counterspell',
  'Relâmpago': 'Lightning Bolt', 'Voo': 'Fly', 'Reviver': 'Revivify', 'Parede de Fogo': 'Wall of Fire',
  'Polimorfia': 'Polymorph', 'Nuvem Mortal': 'Cloudkill', 'Erguer Mortos': 'Raise Dead'
};

export const MONSTROS = {
  'Rato Gigante': 'Giant Rat', 'Bandido': 'Bandit', 'Cultista': 'Cultist', 'Esqueleto': 'Skeleton',
  'Zumbi': 'Zombie', 'Lobo': 'Wolf', 'Orc': 'Orc', 'Carniçal': 'Ghoul', 'Aranha Gigante': 'Giant Spider',
  'Armadura Animada': 'Animated Armor', 'Espectro': 'Specter', 'Ogro': 'Ogre', 'Aparição': 'Wraith',
  'Troll': 'Troll', 'Elemental da Terra': 'Earth Elemental', 'Dragão Branco Jovem': 'Young White Dragon',
  'Golem de Pedra': 'Stone Golem'
};

export const ARMAS = {
  'Adaga': 'Dagger', 'Espada Curta': 'Shortsword', 'Espada Longa': 'Longsword', 'Machado de Batalha': 'Battleaxe',
  'Maça': 'Mace', 'Arco Curto': 'Shortbow', 'Arco Longo': 'Longbow', 'Besta Leve': 'Crossbow, light',
  'Rapieira': 'Rapier', 'Cajado': 'Quarterstaff'
};

export const ARMADURAS = {
  'Acolchoada': 'Padded Armor', 'Couro': 'Leather Armor', 'Couro Batido': 'Studded Leather Armor',
  'Camisão de Malha': 'Chain Shirt', 'Peitoral': 'Breastplate', 'Meia Armadura': 'Half Plate Armor',
  'Cota de Malha': 'Chain Mail', 'Placas': 'Plate Armor', 'Escudo': 'Shield'
};

export const CLASSES = {
  'Bárbaro': 'Barbarian', 'Bardo': 'Bard', 'Bruxo': 'Warlock', 'Clérigo': 'Cleric', 'Druida': 'Druid',
  'Feiticeiro': 'Sorcerer', 'Guerreiro': 'Fighter', 'Ladino': 'Rogue', 'Mago': 'Wizard', 'Monge': 'Monk',
  'Paladino': 'Paladin', 'Patrulheiro': 'Ranger'
};

export const ESCOLAS = {
  'Abjuração': 'abjuration', 'Adivinhação': 'divination', 'Conjuração': 'conjuration', 'Encantamento': 'enchantment',
  'Evocação': 'evocation', 'Ilusão': 'illusion', 'Necromancia': 'necromancy', 'Transmutação': 'transmutation'
};

export const ATRIBUTOS = { for: 'str', des: 'dex', con: 'con', int: 'int', sab: 'wis', car: 'cha' };

export const TAMANHOS = { 'Miúdo': 'Tiny', 'Pequeno': 'Small', 'Médio': 'Medium', 'Grande': 'Large', 'Enorme': 'Huge', 'Imenso': 'Gargantuan' };

export const TIPOS_DE_CRIATURA = {
  'Fera': 'beast', 'Humanoide': 'humanoid', 'Morto-vivo': 'undead', 'Gigante': 'giant', 'Monstruosidade': 'monstrosity',
  'Constructo': 'construct', 'Elemental': 'elemental', 'Dragão': 'dragon', 'Aberração': 'aberration', 'Celestial': 'celestial',
  'Corruptor': 'fiend', 'Fada': 'fey', 'Gosma': 'ooze', 'Planta': 'plant'
};

export const ALINHAMENTOS = {
  'leal e bom': 'lawful good', 'neutro e bom': 'neutral good', 'caótico e bom': 'chaotic good',
  'leal e neutro': 'lawful neutral', 'neutro': 'neutral', 'caótico e neutro': 'chaotic neutral',
  'leal e mau': 'lawful evil', 'neutro e mau': 'neutral evil', 'caótico e mau': 'chaotic evil',
  'não alinhado': 'unaligned', 'qualquer alinhamento': 'any alignment', 'qualquer alinhamento não leal': 'any non-lawful alignment',
  'qualquer alinhamento não bom': 'any non-good alignment',
  'qualquer não-leal': 'any non-lawful alignment', 'qualquer não-bom': 'any non-good alignment'
};

/* Os tipos de dano: o site escreve por extenso no texto ("dano ígneo"),
   o SRD em pt-BR diz "Fogo". Os dois sentidos valem na conferência. */
export const DANOS = {
  acid: ['ácido'], bludgeoning: ['concussão'], cold: ['frio', 'gélido'], fire: ['ígneo', 'fogo'], force: ['força', 'energia'],
  lightning: ['elétrico', 'relâmpago'], necrotic: ['necrótico'], piercing: ['perfurante'], poison: ['veneno', 'venenoso'],
  psychic: ['psíquico'], radiant: ['radiante'], slashing: ['cortante'], thunder: ['trovejante', 'trovão']
};

/* As propriedades de arma. */
export const PROPRIEDADES = {
  finesse: 'acuidade', light: 'leve', thrown: 'arremesso', versatile: 'versátil', ammunition: 'munição',
  heavy: 'pesada', 'two-handed': 'duas mãos', loading: 'recarga', reach: 'alcance', special: 'especial', monk: null
};

/* Moedas: gp → po, sp → pp, cp → pc, ep → pe, pp(platinum) → pl. */
export const MOEDAS = { gp: 'po', sp: 'pp', cp: 'pc', ep: 'pe', pp: 'pl' };

/* As conversões de medida, como nas edições em português: 5 pés =
   1,5 m (×0,3) e 1 libra = 0,5 kg. */
export const PES_EM_METROS = 0.3;
export const LIBRA_EM_KG = 0.5;
