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
| 7 | Escolha da figura (ficha, bestiário) | O jogador escolhe a sua; o Mestre, as dos monstros | **feito** (2026-11-30) |
| 8 | Luz, sombras, celular, "reduzir movimento" | Acabamento e testes em roteiro | **feito** (2026-11-30) |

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
- (Resolvido na fase 8: a falha "de vez em quando" do roteiro 28 era o
  sorteio de iniciativa — às vezes a vez era da própria jogadora, e o
  cartão diz "Sua vez". O teste agora compara com a vez do servidor.)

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

## Notas da fase 7 (escolher a figura)

- Quem decide a figura de um token, em ordem (`CATALOGO_FIGURAS.daMesa`,
  a MESMA função no servidor e na tela do Mestre): o painel do token →
  a ficha do herói (`heroi.figura`) ou o bestiário (`monstrosMeus[].figura`;
  `figurasMonstros[nome]` para os do livro) → a sugestão pela classe/nome.
  "Lobo 2" acha o Lobo do bestiário (o número do `nomeLivre`).
- Ação nova do Mestre `mudarFiguraMonstro` (a mesma regra da foto). A do
  jogador vai no `salvarHeroi`, conferida contra o catálogo ('' = pela
  classe, e apaga a escolha antiga).
- Tamanhos: os seis do SRD 5.1 ("Size Categories"; Imenso = 4 × 4). O do
  livro entra no token quando o monstro entra no combate
  (`token.tamanhoDoLivro`), à parte do `token.tamanho` (a escolha à mão do
  painel) — assim "Do bestiário" volta ao Grande. Halfling e gnomo são
  Pequenos (SRD, raças).
- Testes: `testes/acoes/figuras.test.cjs` e o roteiro 55 (`55-escolher-figura`;
  era o 39 no main, renumerado na integração com a Névoa).
- Para a fase 8: na tela do jogador, o "Enquadrar" deixa a mesa pequena no
  quadro (folga demais). → resolvido na fase 8.

## Notas da fase 8 (acabamento)

- Enquadrar: a aba do jogador montava o 3D com a caixa ainda fora da
  página (largura 0) e a câmera ia longe demais. Agora o enquadrar espera
  a caixa ter tamanho (`medida`, `enquadrarPendente`, ResizeObserver).
- Celular: botões "Girar à esquerda/direita" na barra do 3D (só com uma
  figura selecionada que quem olha pode mexer; servem também ao teclado);
  a barra quebra em linhas; a legenda fala de dedos, não de botão direito
  (`pointer: coarse`); sombra a 1024 em tela de toque.
- "Reduzir movimento": a câmera sem inércia, e vale na hora se a pessoa
  mudar a preferência com a página aberta.
- Luz: paredes em grafite mais claro que o tampo (antes sumiam), céu mais
  forte (os lados das paredes não ficam pretos), exposição 1,12. Os nomes
  das figuras têm tamanho fixo na tela, apoiados acima da cabeça.
- Roteiro 56 (`56-mesa-3d-acabamento`; era o 40 no main): computador e
  celular emulado com toque.

## O plano das 8 fases está completo. O que vem depois

Paredes, régua e marcadores dentro do 3D (hoje: no 2D); visão e névoa no
servidor; portas e objetos; mais figuras (monstros não humanoides —
Quaternius); a Oficina de Miniaturas.

(Integração com o branch da Névoa, 2026-12-03: a névoa no servidor veio
a seguir — as seções abaixo. A câmera do jogador começa de cima (etapa A)
e o "Enquadrar" da fase 8 continua no botão.)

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
| 3 | Desenho 2D (`planta.js`) | **feito** (2026-12-01) |
| 4 | Ferramenta Névoa do Mestre (`mapas.js`) | **feito** (2026-12-01) |
| 5 | Névoa no 3D (`mesa3d.js`) | **feito** (2026-12-01) |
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

Notas da etapa 3 (o desenho 2D, `planta.js`):

- `Planta.desenharNevoa(cena)`: UM `<path>` com as células não
  exploradas, por cima da imagem, da grade e da luz; por baixo das
  paredes, áreas e tokens. A imagem não é tocada. Só desenha quando a
  tela pede (`Planta.desenhar(cena, { nevoa: 'jogador' })`, a aba Mesa
  do jogador); a miniatura da Visão Geral do Mestre não pede.
- Sem frestas: células escondidas vizinhas viram um retângulo só (tiras
  por linha, unidas entre linhas iguais), cada pedaço passa 0,5 unidade
  (de 40) para cada lado; opaco, sem desfoque, `crispEdges`.
- Na dúvida, escondido: só `cena.nevoa === null` (o servidor dizendo
  "desligada") deixa sem névoa. Campo ausente, texto estragado ou grande
  demais, `nevoa.js` não carregado: a grade inteira coberta.
- Tudo em unidades do viewBox: zoom, largura e proporção escalam a
  névoa com o mapa. Tempo real: a visão nova redesenha a aba (como já
  era). `pointer-events: none`: andar e marcar área continuam iguais.
- É só visual: a imagem inteira ainda chega ao navegador até a etapa 6
  (desde a 6.4, o jogador recebe só os ladrilhos do que foi explorado).
- Roteiro `40-nevoa-2d`: confere cada célula pela geometria
  (`isPointInFill`, centro e cantos) e pelos pixels (a planta, com uma
  imagem vermelha, desenhada num canvas no tamanho de tela de agora; com
  um controle sem a névoa, para a conferência não ficar cega). A cópia
  usada nos pixels embute a foto (um SVG desenhado como imagem não busca
  arquivos de fora) e tira o que fica POR CIMA da névoa, cuja ordem o
  roteiro confere à parte.

Notas da etapa 4 (a ferramenta do Mestre, `mapas.js`):

- Ferramenta **Névoa** na barra de Mapas. Painel: Revelar/Esconder, pincel
  de 1 a 9 células, quadrado ou redondo, Revelar tudo, Esconder tudo (os
  dois com "Desfazer", pela mesma `pintarNevoa`), Ligar/Desligar.
- Uma pincelada (clique ou arrasto) é UMA ação `pintarNevoa` ao soltar,
  com a máscara das células tocadas; durante o arrasto só a tela do
  Mestre muda (a prévia). Um arrasto rápido não deixa buraco: as células
  entre um `pointermove` e outro entram pelo caminho.
- A camada do Mestre é o mesmo path do `planta.js`, translúcida e
  cinza-azulada (o preto sumiria num chão escuro), sem pegar clique:
  Mover, Medir, Área, Marcar e Parede funcionam iguais com a névoa.
- Nada mudou no servidor nem no filtro: as quatro ações só passam pelo
  canal `acao` (Mestre); nenhuma está nas ações de jogador.
- No 3D, a névoa se pinta no 2D (o painel avisa); a do 3D é a etapa 5.
- Roteiro `41-nevoa-mestre`: o Mestre pinta com o mouse de verdade e
  duas jogadoras conferem em tempo real; recarregar; tudo/nada com
  Desfazer; jogadoras tentando as ações pelo socket (recusadas).
- Observação (não mudada aqui): numa cena SEM imagem, para o jogador, a
  célula revelada e a escondida têm quase a mesma cor (o chão é escuro
  como a névoa) — só a grade e as paredes mostram o que foi explorado.

Notas da etapa 5 (a névoa na mesa 3D do jogador, `mesa3d.js`):

- Os MESMOS dados do 2D: `cena.nevoa.exploradas` da visão, decodificado
  pelo `nevoa.js` (`Mesa3D.celulasDaNevoa`). Nada guardado à parte; só
  quando a tela pede (`opcoes.nevoa`, a aba Mesa do jogador). A mesa 3D
  do Mestre não pede: ele vê tudo.
- BLOCOS, e não um plano: cada pedaço (as mesmas tiras unidas do 2D) vai
  de um fio abaixo da folha a 0,03 acima dela. Um plano fino deixaria ver,
  com a câmera rente, a célula escondida por baixo da borda; o bloco tem
  lateral. Um InstancedMesh para todos (como as paredes).
- MeshBasicMaterial, opaco, sem tone mapping, sem sombra recebida nem
  projetada: luz e sombra não mostram nada do que está embaixo.
- A MARGEM da imagem calibrada (fora da grade) fica coberta enquanto
  houver célula escondida — ela é mapa, e o 2D nunca a mostra.
- Na dúvida, escondido: só `cena.nevoa === null` deixa sem névoa.
- Figuras e paredes ficam por cima (como no 2D). Selecionar e arrastar
  usam o grupo das figuras e o plano da mesa: a névoa não entra.
- Roteiro `42-nevoa-3d`: lê os pixels do próprio WebGL (um quadro
  desenhado na hora, `readPixels`) e lança raios (`Raycaster`) — de
  cima, de longe, rente de frente e de lado, de perto, depois de uma
  roda de mouse e de um deslize de verdade, em tela estreita e larga.
  Pixel vermelho só conta como vazamento se o raio do centro DO PIXEL
  chega à folha numa célula escondida (rente à mesa, um pixel cobre um
  pedaço grande da folha). Com um controle sem a névoa (as duas
  conferências acham o mapa).

Notas da etapa 6 (6.1 a 6.5 feitas; a chave LIGADA desde a 6.4; a 6.5 validou a segurança no navegador):

- 6.1 `servidor/acesso-imagens.js`: o MAPA de uma cena só sai de /img
  para o Mestre, com o cookie `rl_img_<campanha>` (HMAC com o segredo de
  `data/segredo-imagens`, ligado à chave de Mestre usada; HttpOnly,
  SameSite=Strict, Path=/img, Secure por https). O painel do Mestre pede
  o cookie ANTES de entrar na mesa (conexao.js). Cartões de "Suas mesas":
  fundo só para o Mestre. Retratos: como antes.
- 6.2 `servidor/ladrilhos.js` + `ladrilhos-trabalho.js` (worker, jpeg-js):
  blocos de até 4×4 células (~256 px), o pixel escondido pintado de preto
  ANTES de codificar; cache por imagem|calibração|bloco|máscara; tetos de
  dimensões (8192 px, 16 MP), de memória e de pedido.
- 6.3 `servidor/mesa.js`: `mapa:plano` e `mapa:ladrilhos` (só jogador),
  tudo reconferido a cada pedido (chave, cena em jogo, imagem, plano,
  exploração de agora); versão e marcas OPACAS (HMAC); erros genéricos.
  A visão do jogador sai sem `imagem`; `mapa` é uma marca OPACA (HMAC,
  16 letras) que muda com a imagem, a calibração ou o tamanho da cena
  (`false` sem imagem).
- 6.4 `publico/ladrilhos.js`: o navegador do jogador monta o mapa num
  `<canvas>` do tamanho da imagem, que sobrevive aos redesenhos da aba.
  O 2D (`planta.js`, `opcoes.mapa`) põe o canvas num `<foreignObject>` no
  quadro da imagem; o 3D (`mesa3d.js`, `opcoes.mapa`) usa o MESMO canvas
  numa `CanvasTexture`. Atualização: a cada visão, o que deixou de estar
  explorado é pintado de preto NA HORA (a mesma conta de pixel→célula do
  servidor); depois, o plano é pedido de novo e só os blocos cuja marca
  mudou vêm (um pedido por vez; o que mudar no meio pede outra rodada).
  O 3D sobe a MESMA textura de novo (`needsUpdate`); textura nova só
  quando o tamanho do canvas muda. Marca do mapa diferente (cena,
  imagem, calibração): o canvas antigo é descartado (largura 0) e a
  textura velha liberada. Reconexão: socket novo → nova rodada. Falha:
  o mapa fica escuro e a aba diz "tentando de novo" — SEM plano B, nada
  pede a imagem ao /img (`ladrilhos.js` nem conhece o endereço).
- 6.4, no servidor: os JPEGs de uma resposta vão JUNTOS, num Buffer só
  (`dados`, cada ladrilho com início e tamanho). O Socket.IO do navegador
  recusa mensagem com mais de 10 anexos binários (socket.io-parser,
  `maxAttachments`) e derruba a conexão ("parse error") — achado no
  roteiro 45 com a imagem grande. O limite NÃO foi afrouxado.
- UMA chave, `PLAINUS_MAPA_EM_LADRILHOS`, liga junto a visão sem
  endereço, a tranca do /img e o `no-cache` dos mapas. LIGADA no padrão
  desde a 6.4; `=0` desliga tudo de volta (diagnóstico; o teste
  `imagens-mestre`, da 6.1, usa `=0` para testar a tranca sozinha).
- Roteiro `45-mapa-em-ladrilhos-jogador`: pixels do canvas célula por
  célula (cor de cada célula; escondida = preta NO canvas), revelar e
  esconder sem recarregar (preto no mesmo instante em que a visão chega),
  3D pelos pixels do WebGL, Mestre com a imagem original no 2D e no 3D,
  troca de cena e de calibração, reconexão, cena antiga (imagem embutida,
  sem névoa, sem calibração), imagem grande (2048×1536), Network sem
  nenhum pedido de mapa, quedas de conexão, memória da placa.
- ACHADO FORA DO ESCOPO (não mudado): cada FIGURA recriada na mesa 3D
  deixa 2 texturas na placa de vídeo (uma é a do esqueleto,
  `skeleton.boneTexture`, que o `descartar` não libera). Acontece igual
  com a chave desligada, desde antes da etapa 6. A textura dos ladrilhos
  não acumula (o roteiro 45 confere).
- O CACHE ANTIGO (limitação aceita em 2026-12-02 — decisão A: não
  aplicar `Clear-Site-Data`): os mapas que os
  jogadores baixaram ANTES (cache de 1 ano, "immutable") continuam no
  disco do navegador deles. Não há limpeza DIRECIONADA: nenhum navegador
  deixa o servidor apagar um endereço do cache, e recarregar cada
  endereço exigiria mandar os endereços ao jogador. `Clear-Site-Data:
  "cache"` apagaria o cache HTTP do site INTEIRO naquele navegador
  (scripts, Three.js, figuras, retratos e mapas — sem tocar cookies nem
  dados locais), também o do Mestre se for o mesmo navegador, e só vale
  por https ou localhost (na rede de casa, por http, é ignorado). Não
  foi aplicado. Daqui em diante, com a chave ligada, o mapa sai com
  "private, no-cache": cada uso passa pela tranca de novo.
- 6.5, VALIDAÇÃO DE SEGURANÇA (roteiro `46-seguranca-da-nevoa`, 2026-12-02).
  A jogadora fica num contexto ISOLADO do navegador (cookies, cache e
  armazenamento só dela, como outro computador): numa aba comum ela
  levaria o cookie de Mestre e um ataque ao /img não provaria nada. Uma
  escuta do protocolo grava a rede dela (HTTP com respostas, cada quadro
  do WebSocket, console). O mapa de teste tem CORES-SEGREDO (tesouro
  vermelho nunca revelado, margem amarela, magenta revelado e escondido);
  achar uma delas no canvas, na tela 3D ou nos JPEGs que passaram pela
  rede (decodificados com o jpeg-js) é vazamento; um controle final
  revela tudo e confere que os detectores as acham. Conferido: nenhum
  pedido ao /img; nenhuma resposta com sha256 de um mapa; nenhum resumo,
  endereço ou data:image em pedidos, respostas, quadros, console,
  armazenamento, cookies, página e visão; 31 pedidos adulterados pelo
  socket dela e um script (socket.io-client) sem entrar, com chave
  errada, como Mestre, na mesa vizinha: tudo recusado, sem dado; pedido
  antigo repetido depois de mudar exploração (vem a de agora), cena
  (recusado) e calibração ("mudou"); 34 variações de endereço ao /img e
  cookie forjado: 404; cartão, backup e acessos com a chave dela: sem
  mapa; escondido com ela desconectada some ao reconectar; acesso
  revogado: desconectada na hora, a chave antiga não volta; mensagens de
  erro genéricas; o servidor não quebra.
- 6.5, achado do teste (não é falha): os blocos de índice NEGATIVO
  existem no plano (a margem antes da célula 0,0, com calibração); pedidos
  com a cena não toda explorada, vêm vazios (0 bytes).
- 6.5, observações (não mudadas): (a) ao receber `fora`, a aba esconde o
  painel mas o canvas dos ladrilhos fica na memória até fechar a aba — só
  com o que ela já podia ver; (b) a jogadora sabe o tamanho da imagem, a
  calibração e QUAIS blocos têm algo explorado (o plano) — nada do
  conteúdo; (c) o cache antigo (decisão A, acima).

## A mesa 3D do jogador, etapa A: a câmera (2026-12-02)

Decisão (com o Thiago): a câmera do JOGADOR começa de cima, como o
mapa 2D, e depois gira e inclina livre; a do Mestre não muda.

- `Mesa3D.mostrar(..., { inicio: 'deCima' })`: só a aba do jogador
  (`jogador-mesa.js`) passa. Começa de cima ao abrir a mesa, ao reabrir
  depois do 2D e a cada cena nova; uma visão nova na mesma cena não puxa
  a câmera. Sem a opção (o Mestre), tudo como antes: "Enquadrar" na
  cena nova, e o 2D e a volta deixam a câmera onde estava.
- Limites de sempre, iguais para os dois: até 85° (nunca por baixo da
  mesa), distância de 1,2 até 4 × o maior lado, alvo preso ao tampo.
- ACHADO (corrigido só no caminho do jogador): a aba do jogador monta o
  quadro ANTES de pô-lo na página — a caixa sem largura dava a proporção
  errada, e a mesa abria na distância máxima (lá longe). Agora a vista de
  cima se refaz na primeira medida de verdade (`deCimaPendente`, em
  `ajustarTamanho`). E `comecarDeCima` gasta o "embalo" do amortecimento
  antes: a vista nova não herda um giro que ainda estava acabando.
- Visto, não mudado: o navegador avisa "ResizeObserver loop completed…"
  (12 vezes no roteiro, na página da jogadora; 0 na do Mestre). É do
  `ajustarTamanho` de antes (a altura da mesa muda dentro do aviso de
  tamanho); acontece igual sem a etapa A. Não é exceção nem
  console.error.
- Roteiro `48-camera-3d-do-jogador` (mouse de verdade; "reduzir
  movimento" ligado para os gestos — sem janela, o embalo levaria
  segundos; o embalo tem teste próprio).

## Requisito futuro: o editor híbrido de mapas 3D (registrado em 2026-12-03)

Ainda NÃO é para fazer — é o rumo, para nenhuma etapa da mesa 3D
fechar esse caminho. O Mestre poderá:

- pintar TERRENOS (grama, areia, pedra, neve, água);
- colocar MODELOS 3D (casas, árvores, muros, pedras, móveis), e
  movê-los, girá-los e redimensioná-los;
- criar OBJETOS INTERATIVOS (portas, casas, baús);
- LIGAR CENAS (entrar numa casa leva ao interior; transições entre
  ambientes).

Cuidados até lá (decisão do Thiago):

- Não criar o editor agora nem mexer na estrutura sem necessidade.
- Os terrenos pintáveis serão um dado PRÓPRIO, separado de
  `cena.areas` (as áreas de magia de hoje) — não misturar.
- O mapa 2D continua valendo: o que o editor criar precisa ter como
  aparecer (ou ser ignorado sem quebrar) na planta 2D e no plano B.
- Névoa, ladrilhos e filtros de segurança continuam inteiros: terreno,
  objeto e ligação entre cenas passam pelo `visao.js` como tudo o
  mais (o que está na névoa não sai do servidor; a cena ligada não
  revela a outra antes da hora).
- No `mesa3d.js`, cada coisa nova entra como uma camada própria
  (como paredes e névoa já são), montada a partir dos dados da cena.

## A mesa 3D do jogador, etapa B: as áreas (2026-12-03)

- `Mesa3D.mostrar(..., { areas })` + `montarAreas`: o MESMO desenho do
  2D (`planta.js`, `desenharAreas`), deitado na mesa — casas acesas em
  azul (`casasDaArea`, 22% a minha, 12% as outras), círculo leve (5%),
  traço cheio na minha e tracejado (7/5) nas outras, o centro e a
  etiqueta "Nome · raio m" (um letreiro, estilo da pílula do 2D).
- Quem passa a lista: o jogador, `cena.areas` da VISÃO (o servidor já
  tirou as do Mestre com o centro na névoa; "minha" já vem); o Mestre,
  as da cena com `minha = dono === 'mestre'`. O desenho não lê `dono`.
- UMA camada (`grupo 'areas'`), refeita só quando a chave das áreas
  muda: a mesa, a folha, a névoa e as figuras ficam. Por cima da névoa,
  como no 2D. Recortada na borda da grade (planos de recorte; o
  `localClippingEnabled` só vale para quem tem planos). Sem sombra, sem
  luz, fora do raio do ponteiro.
- Separado do futuro editor: as áreas são a marcação de magia de hoje;
  terrenos pintáveis serão outro dado e outra camada.
- Limites: marcar área NO 3D ainda não existe (jogador: etapa C; o
  Mestre marca no 2D, como antes). A etiqueta é um letreiro (sempre de
  frente, aparece por cima das figuras, como os nomes delas).
- Roteiro `49-areas-na-mesa-3d` (57): posições, raios, casas, cheia ×
  tracejada, pixels do WebGL, atualização sem recriar, área escondida
  (visão, cena 3D, 2D e pixels), revelar e esconder, apagar, troca de
  cena, a mesa do Mestre, o 2D de sempre, console. Controle: sem o
  desenho das áreas, o roteiro falha.

## A mesa 3D, etapa C: o Mestre marca áreas na mesa 3D (2026-12-03)

Decisão (com o Thiago): a área do Mestre ganha NOME OPCIONAL (até 30
letras, sem letras de controle; vazio ou não texto = "Mestre"), no 3D e
no 2D, pela mesma ação `marcarArea`. Continua UMA área do Mestre por
cena; a do jogador continua com o nome do herói (ele não escolhe).

- `mesa3d.js`, `opcoes.apontar` (genérico — serve ao futuro editor):
  com ele, o botão esquerdo DENTRO da grade aponta pontos da mesa
  (raycasting no plano da mesa; numa figura, o centro dela) em vez de
  girar a câmera ou pegar figura. Roda e botão direito seguem com a
  câmera; fora da grade, o gesto é da câmera. Soltar, cancelar, perder o
  ponteiro ou `mostrar` sem `apontar` terminam o gesto e devolvem a
  câmera (`terminarApontar`).
- `mapas.js`: com a ferramenta Área no 3D, clique = centro (meia em meia
  casa), arrastar = raio (1,5 em 1,5 m; a conta do 2D). Soltar deixa a
  PRÉVIA (`previa3D`, só na tela do Mestre — nada sai antes de
  Confirmar). Painel: raio, nome, Confirmar/Cancelar (Enter no nome
  confirma; Esc, trocar de ferramenta, de vista ou de cena desistem),
  "Editar a minha" (a área gravada vira a prévia) e o × de sempre. O 2D
  continua gravando ao soltar, agora com o nome do campo.
- Etiqueta (`Planta.rotuloDaArea`, usada no 2D e no 3D): o nome INTEIRO,
  cortado em 20 letras com "…" (antes: só a primeira palavra — "Bola de
  Fogo" viraria "Bola"). Vale também para o nome dos heróis nas áreas.
- Segurança: nada mudou no filtro (`visao.js`) nem nas ações de jogador;
  `marcarArea`/`tirarArea`/`limparAreas` continuam só do Mestre.
- Testes: `testes/acoes/area-nome-do-mestre.test.cjs` (a regra do nome) e
  o roteiro `50-area-na-mesa-3d-do-mestre` (mouse de verdade, câmera de
  cima e girada/inclinada, prévia, confirmar, editar, apagar, 2D ↔ 3D,
  figuras, cancelamentos, permissões, área na névoa). Controle: sem a
  ferramenta, o roteiro falha.
- Ainda não: o JOGADOR marcar a área dele na mesa 3D (hoje, só no 2D).

### Etapa D — o limite de textura da placa (feita)

- Diagnóstico: o mapa enviado pelo site tem até 1600 px, mas o servidor
  não confere o tamanho de uma imagem que chega por outro caminho (por
  exemplo, um backup importado), e os ladrilhos aceitam até 8192 px.
  Numa placa de 4096 (ou 2048), o Three.js reduzia o canvas de novo A
  CADA envio (cada lote de ladrilhos), com um aviso no console a cada
  vez. O cache de texturas do Mestre crescia sem limite.
- `mesa3d.js`:
  - `limiteDeTextura()`: o lado máximo que a placa aceita, lido na hora
    (`renderer.capabilities.maxTextureSize`).
  - `reduzirParaCaber(fonte, copia)`: o que cabe vai como está (sem
    cópia, sem perda). O que não cabe vira UMA cópia reduzida (proporção
    mantida, suavização "high"), reaproveitada.
  - Ladrilhos: a cópia (`copiaMapa`) nasce com a textura e é refeita em
    `mapaMudou` a partir do canvas, que já traz a névoa: o escondido
    continua PRETO na cópia. Sai em `largarLadrilhos`. O 2D continua com
    o canvas inteiro.
  - A imagem do Mestre passa pela mesma redução. O cache (`texturas`)
    guarda no máximo duas, e a mais antiga vai embora (`dispose`) se não
    estiver em uso.
  - `texturaInfo` mostra o tipo, o limite, o tamanho de origem, o
    tamanho enviado, se foi reduzida e quantos envios houve. Serve aos
    testes e ao diagnóstico.
- Nada mudou na névoa, nos ladrilhos (servidor e `ladrilhos.js`), no
  filtro da visão, no `/img` ou no `boneTexture`.
- Achado, sem mexer: o worker dos ladrilhos (jpeg-js, teto de 160 MB)
  não decodifica imagens muito além de ~8 MP, embora `PADRAO` diga
  16 MP. Um 4800×3200 nunca vira ladrilhos, e o jogador fica sem o mapa
  (no escuro, sem vazar). Isso fica para uma decisão futura.
- Teste: o roteiro `51-limite-de-textura` simula placas de 2048, 4096 e
  8192, com mapas de 480×320, 3000×2000 e 4800×1600. Confere revelar e
  esconder, a troca de cena, a troca de imagem, o 2D, o Mestre, a
  memória estável, a área na névoa e o console sem o aviso "resized".

### Etapa E — a sessão com o Mestre e dois jogadores (validação)

- Nada mudou no código do site. Esta etapa só testa e mede.
- `52-sessao-com-dois-jogadores`: a Helena, a Ana e o Bruno ao mesmo
  tempo, cada jogador num contexto isolado do navegador, com a rede
  escutada. Duas cenas com cores-segredo (vermelho na Masmorra, amarelo
  na Floresta).
  - Confere:
    - o Mestre alternando 2D e 3D;
    - os jogadores no 2D e no 3D;
    - cada um movendo a sua figura;
    - ações de Mestre pelo canal de jogador, recusadas;
    - mudanças simultâneas que convergem;
    - áreas criadas, editadas, levadas à névoa e de volta (2D = 3D);
    - revelar e esconder;
    - queda e volta do socket;
    - F5;
    - troca de cena (canvas novo, nada da cena anterior);
    - a câmera preservada;
    - de cima, livre, "Enquadrar" e "De cima";
    - o console;
    - a rede: nenhum /img, nenhum mapa original, nenhum nome escondido,
      ladrilhos JPEG sem cor-segredo.
  - Controles positivos: o magenta revelado aparece, o vermelho aparece
    quando tudo é revelado e a área sai da névoa e chega.
  - Regra lembrada pelo teste: herói da party aparece para a party
    mesmo na névoa (`visao.js`), mas inimigo não.
- `53-desempenho-da-mesa`: MEDE, nesta máquina, com dois jogadores e
  placas de 2048, 4096 e 8192:
  - tempo até os ladrilhos ficarem prontos;
  - latência de revelar;
  - envios de textura;
  - custo da cópia reduzida;
  - `render()`.
  As medidas ficam em `testes/saida/53-desempenho-da-mesa/medidas.json`.
  Não é FPS.

#### O limite de 8 MP dos ladrilhos (investigado, NÃO mudado)

- Causa: o worker decodifica com `jpeg-js` e `maxMemoryUsageInMB: 160`
  (`servidor/ladrilhos.js`, `memoriaDecodificarMB`). O jpeg-js
  CONTABILIZA, por pixel:
  - os blocos Int32 de 256 B a cada 64 px, por componente;
  - mais uma linha de 1 B por componente;
  - mais a saída intermediária (3 B);
  - mais a imagem final (3 B).
- Em JPEG 4:4:4 isso dá cerca de 21 B/px, e 160 MB levam a ~8,0 MP.
- Em JPEG 4:2:0 (o que o navegador gera) dá cerca de 13,5 B/px, e o
  teto fica em ~12,4 MP.
- O teto declarado (`megapixels: 16`) é conferido pelo CABEÇALHO antes,
  então um mapa entre o teto real e 16 MP passa na conferência e falha
  no worker.
- A falha é segura: o jogador fica no escuro e o cliente tenta de novo
  depois. Nada vaza (roteiro 53, mapa "gigante" de 4800×3200).
- Para cumprir 16 MP de verdade, seriam ~340 MB contabilizados (4:4:4)
  ou ~220 MB (4:2:0). Medido no Node, um decode de 16 MP soma ~300 MB
  de RSS, por ~1 s de CPU.
- O worker ainda guarda até 96 MB de imagens decodificadas.
- Aumentar sem saber a memória do servidor de produção é arriscado, por
  isso não foi mudado.
- Proposta (decidir depois):
  - A, recomendada: conferir o custo REAL pelo cabeçalho (tamanho e
    subamostragem) e recusar logo, com aviso claro ao Mestre; documentar
    o teto real.
  - B: subir `memoriaDecodificarMB` para ~352 e pôr `resourceLimits` no
    worker, só com servidor de 1 GB ou mais.
  - C: outro decodificador (dependência nova, pede autorização).
- Hoje, pelo site, o mapa sai com no máximo 1600 px (2,6 MP): o
  problema só aparece com imagem que chega por outro caminho (backup
  importado).

### Etapa F — o limite de JPEG dos ladrilhos (proposta A, feita)

- `servidor/custo-jpeg.js` (novo) lê o cabeçalho INTEIRO do JPEG e
  calcula os bytes que o jpeg-js 0.4.4 CONTA para decodificar. É a
  mesma conta de `lib/decoder.js`:
  - tabelas: DQT dá 256 bytes por tabela; DHT dá 16 + a soma dos
    comprimentos;
  - por componente, os blocos: `(ceil(H/8/maxV)·v) × (ceil(W/8/maxH)·h)
    × 256`;
  - por componente, as linhas: `(ceil(ceil(W/8)·h/maxH)·8) ×
    ceil(ceil(H/8)·v/maxV) × 8`;
  - mais `W·H·3` (a saída) e `W·H·componentes` (o getData).
- Conferido byte a byte: decodificar com o teto igual ao custo passa, e
  com 1 byte a menos falha. Vale para 4:4:4 e para os 4:2:0 reais do
  navegador.
- O custo depende da subamostragem: ~21 B/px em 4:4:4, ~13,5 em 4:2:0,
  ~9 em tons de cinza.
- Teto seguro: 90% dos 160 MB do jpeg-js, ou seja, 144 MB. O teto do
  jpeg-js NÃO mudou. Na prática:
  - 4:2:0: até ~11,1 MP (por exemplo 4722×2361);
  - 4:4:4: até ~7,2 MP;
  - tons de cinza: o limite continua sendo os 16 MP.
- Conservador: só passa o que o jpeg-js decodifica e cuja conta é
  certa. A lista do que passa está no comentário do arquivo. O resto
  (truncado, sem EOI, dois quadros, 12 bits, aritmético, sem perdas,
  marcador desconhecido, segmento mentindo o tamanho) é recusado como
  `mapaIlegivel`.
- `servidor/ladrilhos.js`: o plano recusa com `codigo:
  'mapaGrandeDemais'` ou `'mapaIlegivel'`.
  - A resposta fica guardada: o arquivo não é lido de novo.
  - Nada vai ao worker.
  - Novo `avaliar(resumo)`, com os detalhes para o Mestre.
- `servidor/ladrilhos-trabalho.js` é a segunda barreira: confere de novo
  antes de `jpeg.decode` e conta as `recusadas`. As estatísticas também
  vão nas respostas de erro.
- `servidor/mesa.js`:
  - o jogador recebe `{ erro: 'O mapa desta cena não pode ser mostrado.
    Avise o Mestre.', codigo: 'mapaIncompativel' }`, sem nada da imagem;
  - novo `mapa:conferir`, só do Mestre, com a chave valendo e só para as
    cenas dele.
- `publico/ladrilhos.js`: o estado `'incompativel'` não marca nova
  tentativa nem pede de novo quando a névoa muda. Só pede de novo com
  outra conexão ou outro mapa.
- `publico/mapas.js` e `mapas.html`: aviso embaixo do nome da cena. Ele
  traz tamanho, MP, subamostragem e a sugestão do maior tamanho que
  cabe, ou "troque a imagem", se o arquivo é ilegível.
- Testes:
  - `testes/servidor/custo-jpeg.test.cjs`;
  - o roteiro `54-limite-de-jpeg-dos-ladrilhos`;
  - o roteiro 53 passou a esperar o estado `'incompativel'` para o mapa
    de 15,4 MP. Antes esperava `'erro'`, que era o comportamento
    corrigido aqui.
