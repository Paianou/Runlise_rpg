# MESA3D.md — a mesa em 3D (plano e decisões)

O foco da Runlise desde 2026-11-10 (ver `CLAUDE.md`): o mapa em 3D
totalmente móvel, com zoom, e o catálogo de miniaturas. **Não há mais
ícone de personagem: há figuras em 3D**, como numa mesa de RPG de
verdade. Este arquivo guarda o plano, as decisões e o que já foi feito,
para uma sessão nova continuar de onde parou.


## A ideia, em uma frase

Uma cena é uma mesa física: a imagem do mapa é uma folha deitada sobre
um tampo de ardósia; a grade está **alinhada à imagem** (calibrada), não
esticada sobre ela; as paredes pintadas se erguem como blocos; as
figuras ficam em pé sobre bases, com sombra; a câmera é a cabeça de quem
olha a mesa (gira, inclina, aproxima, desliza). Tudo o que muda no jogo
chega a todos pelo mesmo tempo real de hoje.


## Decisões (2026-11-10, com o Thiago)

1. **A planta 2D de hoje vira só o plano B** (sem WebGL, celular fraco).
   Não é removida: é o que garante que ninguém fica sem jogar.
2. **Figuras de graça, que funcionem:** pacotes CC0 (KayKit, Quaternius —
   estilizados, "low poly" de qualidade). Modelos realistas esculpidos
   não existem de graça; o realismo da mesa vem da luz, das sombras, dos
   materiais e da escala. Um pacote pago pode entrar depois no mesmo
   catálogo. Download dos pacotes autorizado; só entra o que a licença
   dentro do download confirmar como CC0.
3. **Processamento da imagem de mapa:** calibração da grade por uma
   célula (dois cliques) + detecção automática do passo da grade +
   textura a 2048px. Detectar paredes a partir do desenho fica para
   depois.
4. **Visão e névoa** (o jogador só vê o que o personagem vê) são
   calculadas **no servidor** (`visao.js`): esconder só no 3D deixaria o
   monstro visível pelo F12.


## Arquitetura

### Dados (o que o servidor guarda — `modelo.js`, `acoes.js`, `visao.js`)

| Campo | Estado | O que é |
|---|---|---|
| `cena.grade` | novo | `{ x0, y0, celulaPx }`: onde a grade começa na imagem e quantos pixels tem uma célula. `colunas × linhas` passam a ser calculadas a partir disto quando há imagem |
| `cena.paredes` | existe | `[col, lin, largura, altura]` em células; erguidas em 3D com altura padrão (altura por parede: depois) |
| `token.modelo` | novo | id da figura no catálogo (`publico/figuras/catalogo.js`); o servidor só aceita ids da lista |
| `token.direcao` | novo | para onde a figura olha, 0–7 (passos de 45°); ação nova `virarFigura` |
| `token.tamanho` | novo | `pequeno` / `medio` / `grande` / `enorme` (SRD): base e escala |

O nome `tokens` fica **por dentro** (backups e campanhas atuais continuam
valendo); por fora, na interface, chama-se **figura**.

### Imagem de mapa (`servidor/imagens.js`, `publico/imagens.js`, `mapas.js`)

1. O Mestre envia a imagem; o servidor recomprime (JPEG, até 2048px no
   lado maior para o 3D — hoje 1600).
2. **Calibração:** o Mestre marca uma célula sobre a imagem (dois cantos)
   → `x0, y0, celulaPx`. Margens fora da grade continuam visíveis na
   folha; a grade cobre só a parte jogável.
3. **Detecção automática:** antes de pedir a calibração, o navegador
   tenta achar o passo da grade (autocorrelação das linhas escuras); se
   achar, propõe, e o Mestre confirma ou ajusta.
4. A cena guarda só a calibração; a imagem continua um arquivo
   `img/<resumo>.jpg`, baixado uma vez e guardado pelo navegador.

### Desenho (`publico/mesa3d.js`, Three.js r180 em módulos)

- **Three.js em módulos** (`publico/vendor/three/`): `three.module.min.js`
  + `three.core.min.js`, e os extras `GLTFLoader`, `OrbitControls`,
  `BufferGeometryUtils` com o `from 'three'` reescrito para o caminho
  local (a CSP não deixa import map inline). `global.js` pendura `THREE`
  no ar para o `dados3d.js`, que é script comum.
- **Câmera:** `OrbitControls` com limites (não passa por baixo da mesa;
  distância mínima e máxima; inclinação até 85°). Girar: botão esquerdo;
  deslizar: botão direito ou dois dedos; zoom: roda ou pinça. Botões "De
  cima" e "Enquadrar".
- **Mesa, folha e grade:** tampo de ardósia em volta; folha com a textura
  do mapa; grade por shader sobre a folha, alinhada pela calibração, com
  espessura constante em qualquer zoom.
- **Paredes:** um único `InstancedMesh` para todas as células de parede.
- **Luz:** hemisférica fria + direcional com sombras suaves (PCF) + a luz
  arcana azul; tone mapping ACES; cores sRGB. Materiais
  `MeshStandardMaterial`/`MeshPhysicalMaterial`.
- **Figuras:** cada `.glb` carregado uma vez e clonado. Base com anel azul
  (grupo) ou vermelho (inimigo) — as cores dos tokens de hoje. Nome
  flutuante que encara a câmera.
- **Interação:** raycast para selecionar; arrastar com encaixe na célula;
  ao soltar, a **mesma ação `moverToken`** de hoje, conferida pelo
  servidor. Girar com Q/E ou pelo anel de direção da figura selecionada.
- **Desempenho:** desenha **só quando algo muda** (câmera, estado,
  animação); `pixelRatio` no máximo 2; texturas até 2048.
- **Plano B:** sem WebGL, a planta 2D de hoje.

### Catálogo (`publico/figuras/catalogo.js` + `publico/figuras/*.glb`)

`{ id, nome, arquivo, categoria, tamanho, origem, licenca }`. Ligações
automáticas: classe da ficha → figura sugerida; nome do monstro do
bestiário → figura. Depois, a Oficina de Miniaturas (escolher, ajustar
cor e base, e um dia imagem → figura).


## As fases (um arquivo por vez)

| # | Arquivo | Entrega | Estado |
|---|---|---|---|
| 1 | `vendor/three/` + `dados3d.js` | Three.js em módulos; o d20 continua igual | **feito** (2026-11-10) |
| 2 | `mesa3d.js` (1ª versão) + "Ver em 3D" em Mapas | Mesa, folha, grade e paredes em 3D; câmera livre | **feito** (2026-11-11) |
| 3 | Calibração da grade (`grade.js`, `mapas.js`, `modelo.js`, `acoes.js`) | A grade bate com a imagem; detecção automática | **feito** (2026-11-11) |
| 4 | `figuras/` + `catalogo.js` | Os modelos, com a licença conferida | **feito** (2026-11-12): 9 figuras KayKit CC0, 230–370 KB cada |
| 5 | Figuras no `mesa3d.js` + `direcao`/`modelo`/`tamanho` nas ações | Figuras em pé, arrastar, girar, em tempo real | **feito** (2026-11-18), pelo Mestre |
| 6 | Jogador em 3D (`jogador-mesa.js`) | A própria figura, na vez dele | **feito** (2026-11-29) |
| 7 | Escolha da figura (ficha, bestiário) | O jogador escolhe a sua; o Mestre, as dos monstros | |
| 8 | Luz, sombras, celular, "reduzir movimento" | Acabamento e testes em roteiro | |

Depois: visão e névoa no servidor; portas e objetos; a Oficina com
imagem → figura (recorte 3D; IA depois); altura por parede; importar a
foto de qualquer arquivo para a Oficina.


## Pendências fora do 3D

- Landing: deploy na Vercel (precisa do link do Google Forms e do
  domínio `runlise.com`), prévia do link (Open Graph), privacidade,
  contato, 404, ícones do celular, cabeçalhos de segurança, perguntas
  frequentes. Tudo listado na conversa de 2026-11-04.

## Notas da fase 4 (figuras)

- Os pacotes originais (KayKit Adventurers e Skeletons, 270 MB) ficam
  FORA do repositório; `testes/figuras/montar-figuras.mjs <pasta>` gera
  os `.glb` de `publico/figuras/` (pose congelada, um equipamento, sem
  animação) com o `emagrecer-glb.mjs` (Node puro, sem dependências).
- A frente dos modelos KayKit é +Z. Na mesa (coluna = X, linha = Z), uma
  figura sem giro olha "para baixo" no mapa 2D.
- A CSP ganhou `connect-src blob:`: o GLTFLoader lê a textura de dentro
  do .glb por um blob: da própria página.
- Faltam monstros que não sejam humanoides (lobo, orc, aranha, ogro…):
  o Quaternius "Ultimate Monsters" (CC0) está num Google Drive, sem link
  direto; fica para quando houver download. Até lá, esses tokens usam a
  figura genérica da categoria.

## Notas da fase 5 (figuras na mesa)

- Ações novas: `definirFigura` (modelo do catálogo e tamanho) e
  `virarFigura` (direção 0–7). `moverToken` respeita o tamanho (uma
  figura grande não sai da cena). O servidor só aceita ids do catálogo.
- No navegador, o `acoes.js` carrega ANTES do `catalogo.js`: o catálogo é
  procurado na hora da ação (`catalogo()`), não numa constante.
- O jogador recebe `modelo`, `direcao` e `tamanho` dos tokens, mas não o
  `heroiId` (só sabe qual é o dele).
- O mesa3d.js monta um modelo por figura a partir do arquivo baixado uma
  vez: cada figura precisa do próprio esqueleto (o .glb é "skinned").
- Limitação conhecida: no 2D, uma figura grande ainda aparece numa célula
  só. O 3D ocupa 2 × 2 / 3 × 3.
- O roteiro 28 tem uma checagem que falha às vezes com a máquina ocupada
  (já documentado nele); sozinho, passa.

## Notas da fase 6 (o jogador em 3D)

- A aba Mesa do jogador tem "Ver em 3D" (mesma preferência do Mestre,
  `plainus:mapa-3d`). Ele arrasta SÓ a própria figura (`podeArrastar`), e
  no combate só na vez dele; gira com o botão direito (ação nova do
  jogador `virarMinhaFigura`, com a mesma regra de vez do andar).
- O modelo de cada figura é resolvido NO SERVIDOR (`visao.js`,
  `figuraDoToken`): o jogador não recebe o heroiId dos outros, então não
  teria como sugerir pela classe deles. A visão manda também `cena.grade`.
- Enquanto arrasta, `MesaJogador.arrastando` segura o redesenho da aba
  (`aoPegar`/`aoSoltar` do mesa3d.js).
- Roteiro `testes/roteiros/38-mesa-3d.mjs` cobre as fases 5 e 6 (Mestre e
  jogadora, arrastar de verdade com o mouse, vez no combate, recusa do
  servidor, 2D de volta).

## A Névoa de Guerra (plano e decisões, 2026-11-30)

Decisões com o Thiago:

- **A.** Toda cena nova nasce com a névoa ligada e tudo escondido. Cenas
  antigas ficam sem névoa até o Mestre ligar (`ligarNevoa`).
- **B.** Os jogadores sempre veem os heróis (o próprio e os aliados),
  mesmo na névoa. Inimigos e NPCs em célula escondida NÃO são enviados.
- **C.** A segurança só está completa quando a imagem original do mapa
  não chegar ao jogador: o mapa é cortado em **ladrilhos**, e o jogador
  só recebe os que tocam células exploradas. Etapa própria, obrigatória.
- Nenhum dado de inimigo escondido sai para o jogador: nem token, nem
  erro de servidor ("casa ocupada"), nem iniciativa, nem área.

A regra mora em `publico/nevoa.js` (roda nos dois lados, não desenha).
Duas camadas: **exploração** (salva em `cena.nevoa.exploradas`, um bit
por célula em base64, até 400 letras) e **visão atual** (calculada,
nunca salva; hoje, no modo manual, é a própria exploração). A visão
automática, tochas e luz entram como fontes novas em `estadoDaVisao()`,
usando `campoDeVisao()` (pronto e testado, ainda não ligado).
Na dúvida, escondido: névoa estragada vira ligada e toda escondida.

| # | Entrega | Estado |
|---|---|---|
| 1 | Regra (`nevoa.js`), ações `ligarNevoa`/`pintarNevoa`/`revelarTudo`/`esconderTudo`, redimensionar, Desfazer, backup | **feito** (2026-11-30) |
| 2 | Filtro no `visao.js` (tokens, paredes, áreas, iniciativa, erros) | **feito** (2026-12-01) |
| 3 | Desenho 2D (`planta.js`) | |
| 4 | Ferramenta Névoa do Mestre (`mapas.js`) | |
| 5 | Névoa no 3D (`mesa3d.js`) | |
| 6 | Ladrilhos do mapa (a imagem inteira não chega ao jogador) | |
| 7 | Roteiro com duas abas + notas finais | |

Notas da etapa 2 (o filtro do jogador, `visao.js`):

- Decisões (2026-11-30): inimigo com token na névoa **some da
  iniciativa** (na vez dele, ninguém aparece com a vez; inimigo em
  combate sem token no mapa continua aparecendo). O jogador **só anda em
  célula explorada**; na névoa a recusa é sempre "Essa área ainda não
  foi revelada", antes de olhar parede ou ocupante.
- O token de combatente guarda `combatenteId` (acoes.js, `colocarToken`);
  tokens antigos continuam ligados pelo nome.
- Paredes: vai a célula de parede explorada ou vizinha (8 lados) de uma
  explorada, em tiras por linha. Áreas do Mestre: só com o centro
  visível; as dos jogadores vão sempre.
- Cena nova nasce com névoa: os testes que não tratam de névoa a desligam
  (`ligarNevoa` false) e dizem por quê.
- Para a etapa 6 (ladrilhos): a imagem do mapa chega ao jogador por DOIS
  caminhos — `cena.imagem` na visão (visao.js) e o `fundo` do cartão de
  "Suas mesas" (servidor/api.js, `/api/cartoes`, que usa
  `imagemDaCena`). Os dois precisam ser fechados.
- Inferência que fica (não é dado enviado): na vez de um inimigo
  escondido, ninguém aparece com a vez — o jogador sabe que "alguém que
  ele não vê" está agindo, mas não quem, quantos nem onde. É o mesmo que
  numa mesa de verdade, quando o Mestre joga um turno sem dizer de quem.
- Testes (decisão de 2026-11-30): teste de funcionalidade GERAL desliga a
  névoa quando ela não faz parte do cenário, e diz por quê; teste DA
  névoa a mantém ligada e confere o comportamento real. Nenhuma regra de
  segurança é enfraquecida para um teste passar.
- A etapa 7 precisa de roteiros de navegador para: jogador tentando andar
  em região não explorada; jogador andando em região explorada; herói e
  aliados visíveis dentro da névoa; inimigo escondido não aparecendo para
  o jogador; névoa funcionando no 2D e no 3D.
