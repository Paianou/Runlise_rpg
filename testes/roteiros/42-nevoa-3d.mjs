/* A NÉVOA DE GUERRA NA MESA 3D DO JOGADOR (MESA3D.md, etapa 5).

   A névoa fica LIGADA o roteiro inteiro: é o assunto dele. A cena tem
   uma imagem VERMELHA com a grade CALIBRADA (a folha passa da grade: a
   margem do mapa existe no 3D). Qualquer vermelho onde a jogadora não
   explorou é vazamento.

   COMO SE CONFERE: os pixels do próprio WebGL. A página desenha um
   quadro (renderer.render) e, no mesmo instante, lê a cor (readPixels)
   de pontos da folha projetados pela câmera de agora — de cima, de
   longe, rente à mesa, de perto e depois de uma roda de mouse de
   verdade. Um CONTROLE esconde a névoa por um quadro: a mesma leitura
   tem de achar o vermelho, senão ela estaria cega.

   Toda espera tem prazo (aguardar: 8 s; a imagem e as figuras: 10 s). */

/* ---- Mestre, Ana (Lyra) ---- */
await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Teste Névoa 3D'`);
await clicarENavegar(`document.getElementById('btnCriar').click()`);
await js(`const b=()=>document.getElementById('btnAvancar').click(); b(); document.getElementById('premissa').value='p'; document.getElementById('cenario').value='c'; b(); b(); b(); b();`);
await clicarENavegar(`document.getElementById('btnAvancar').click()`);
const codigo = await js(`Estado.campanha.codigo`);

const ana = await novaAba();
await ana.ir('index.html');
await ana.js(`document.getElementById('nome').value='Ana'; document.getElementById('codigo').value=${JSON.stringify(codigo)};`);
await ana.navegarPor(`document.getElementById('btnEntrar').click()`);
await ana.js(digita('#f-nome', 'Lyra') + digita('#f-raca', 'Elfa') + digita('#f-classe', 'Maga'));
await ana.js(`document.querySelector('[data-acao="salvar-ficha"]').click()`); await espera(500);
await ana.js(`(async()=>{for(let i=0;i<20&&!document.querySelector('.tour-pular');i++)await new Promise(r=>setTimeout(r,100));const b=document.querySelector('.tour-pular');if(b)b.click();})()`); await espera(300);
await ana.js(`try { localStorage.setItem('plainus:mapa-3d', '0'); } catch (e) {} if (window.MesaJogador) MesaJogador.em3D = false;`);

/* ---- a cena: 12×8, imagem vermelha calibrada, uma parede, inimigo e aliado ---- */
await cmd('Page.bringToFront');
await ir('mapas.html');
await js(`document.querySelector('[data-acao="nova-cena"]').click()`);
await js(`document.getElementById('cenaNome').value='Cripta 3D'; document.getElementById('cenaColunas').value='12'; document.getElementById('cenaLinhas').value='8'; document.getElementById('cenaLinhas').dispatchEvent(new Event('input')); document.getElementById('cenaContorno').checked=false; document.getElementById('salvarCena').click()`);
await espera(300);
await js(`document.querySelector('[data-acao="trazer-grupo"]').click()`); await espera(400);
/* Calibração: a imagem tem 13,33 × 10 células e começa em (-1,33, -1):
   margem à esquerda, em cima e embaixo da grade. */
await js(`(async()=>{const cv=document.createElement('canvas'); cv.width=160; cv.height=120; const g=cv.getContext('2d'); g.fillStyle='#ff0000'; g.fillRect(0,0,160,120); const img=cv.toDataURL('image/jpeg',0.9); const e=await T.gravado(); const c=e.cenas[0]; c.imagem=img; c.grade={x0:0.1,y0:0.1,lado:0.075,proporcao:0.75}; c.paredes=[[6,2,1,1]]; c.tokens[0].col=3; c.tokens[0].lin=4; c.tokens.push({id:'tv1',nome:'Esqueleto',inicial:'E',tipo:'inimigo',col:9,lin:3},{id:'th2',nome:'Bram',inicial:'B',tipo:'heroi',col:10,lin:6}); await T.trocar(e);})()`);
await espera(600);
ok(await js(`Nevoa.ativa(Estado.cenas[0]) && Nevoa.quantas(Nevoa.exploracao(Estado.cenas[0])) === 0`), 'a cena nova nasce com a névoa ligada e toda escondida');
ok(await js(`(()=>{const q=quadroDaImagem(Estado.cenas[0]); return q.x < -1 && q.y < -0.9 && q.y + q.altura > 8.9;})()`), 'a imagem calibrada passa da grade (há margem no 3D)');

/* ---- ajudantes, na página da jogadora ---- */
/* ---- ajudantes, na página da jogadora ----
   Duas conferências, para cada ponto de cada célula (centro e quatro
   cantos, um pouco para dentro):
     PIXEL   desenha um quadro AGORA e lê a cor (readPixels). Pixel
             vermelho só é vazamento se o raio do CENTRO DESSE PIXEL
             chega primeiro à folha numa célula escondida — com a câmera
             rente, um pixel cobre um bom pedaço da mesa, e o vermelho
             dele pode ser a célula revelada da frente.
     RAIO    o raio da câmera até o ponto: se o ponto está escondido, a
             primeira coisa em que ele bate não pode ser a folha.
   E, de cima (estrito): escondido livre = o escuro da névoa; explorado
   livre = o vermelho do mapa. "Livre" = longe de figura (o modelo, o
   nome e a base invadem a vizinha) e de parede (a sombra dela). */
const AJUDA = `window.__n3d = {
  /* Só a cor de alguns pontos (x, z), num quadro desenhado agora. */
  px: (pontos) => {
    const M = Mesa3D; M.camera.updateMatrixWorld(); M.cena3d.updateMatrixWorld(true);
    M.renderer.render(M.cena3d, M.camera);
    const gl = M.renderer.getContext(); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const buf = new Uint8Array(4);
    return pontos.map(([x, z]) => {
      const s = M.camera.position.clone().set(x, 0, z).project(M.camera);
      if (Math.abs(s.x) > 0.98 || Math.abs(s.y) > 0.98 || s.z > 1) return null;
      gl.readPixels(Math.floor((s.x + 1) / 2 * w), Math.floor((s.y + 1) / 2 * h), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      return [buf[0], buf[1], buf[2]];
    });
  },
  vermelho: (c) => !!c && c[0] >= 35 && c[0] > 2 * c[1] && c[0] > 2 * c[2],
  escuro: (c) => !!c && Math.max(c[0], c[1], c[2]) < 45,
  conferir: async (estrito) => {
    const T3 = await import('./vendor/three/three.module.min.js');
    const M = Mesa3D, v = Conexao.visao.cena, N = __n3d;
    const m = v.nevoa ? Nevoa.doTexto(v.nevoa.exploradas, v.colunas, v.linhas).celulas : null;
    const algumaEscondida = !!m && m.some(x => x !== 1);
    const escondido = (x, z) => {
      if (!m) return false;
      if (x < 0 || z < 0 || x >= v.colunas || z >= v.linhas) return algumaEscondida;
      return m[Math.floor(z) * v.colunas + Math.floor(x)] !== 1;
    };
    const perto = (c, l, lista) => lista.some(([a, b]) => Math.abs(a - c) <= 1 && Math.abs(b - l) <= 1);
    const tokens = v.tokens.map(t => [t.col, t.lin]);
    const paredes = []; v.paredes.forEach(p => { for (let a = p[0]; a < p[0]+p[2]; a++) for (let b = p[1]; b < p[1]+p[3]; b++) paredes.push([a, b]); });

    /* Os pontos: de cada célula, e da margem. */
    const pontos = [];
    for (let l = 0; l < v.linhas; l++) for (let c = 0; c < v.colunas; c++) {
      [[.5, .5], [.12, .12], [.88, .12], [.12, .88], [.88, .88]].forEach(([dx, dz], i) => pontos.push({ c, l, i, x: c + dx, z: l + dz }));
    }
    [[-0.6, 4], [5, -0.5], [5, 8.5], [-0.6, -0.5]].forEach(([x, z], i) => pontos.push({ margem: true, i, x, z }));

    /* Um quadro, agora, e a cor de cada ponto. */
    M.camera.updateMatrixWorld(); M.cena3d.updateMatrixWorld(true);
    M.renderer.render(M.cena3d, M.camera);
    const gl = M.renderer.getContext(); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const buf = new Uint8Array(4);
    pontos.forEach(p => {
      const s = new T3.Vector3(p.x, 0, p.z).project(M.camera);
      if (Math.abs(s.x) > 0.98 || Math.abs(s.y) > 0.98 || s.z > 1) { p.cor = null; return; }
      p.X = Math.floor((s.x + 1) / 2 * w); p.Y = Math.floor((s.y + 1) / 2 * h);
      gl.readPixels(p.X, p.Y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      p.cor = [buf[0], buf[1], buf[2]];
    });

    /* A primeira coisa em que um raio bate. */
    const objetos = [M.folha, M.nevoa, M.paredes, M.tampo, ...M.grupoFiguras.children].filter(Boolean);
    const raio = new T3.Raycaster(); raio.camera = M.camera;   /* o letreiro (Sprite) das figuras pede a câmera */
    const primeiro = () => {
      const b = raio.intersectObjects(objetos, true)[0];
      if (!b) return null;
      let o = b.object, nome = 'figura';
      if (o === M.folha) nome = 'folha'; else if (o === M.nevoa) nome = 'nevoa'; else if (o === M.paredes) nome = 'parede'; else if (o === M.tampo) nome = 'tampo';
      return { nome, x: b.point.x, z: b.point.z };
    };

    const erros = []; const vistas = new Set(); const vistasEsc = new Set(); let margemVista = 0;
    pontos.forEach(p => {
      if (!p.cor) return;
      const esc = escondido(p.x, p.z);
      const onde = p.margem ? 'margem ' + p.i : '(' + p.c + ',' + p.l + ') ponto ' + p.i;
      if (p.margem) margemVista++; else { vistas.add(p.c + ',' + p.l); if (esc) vistasEsc.add(p.c + ',' + p.l); }
      /* RAIO até o ponto */
      if (esc) {
        const alvo = new T3.Vector3(p.x, 0, p.z);
        raio.set(M.camera.position.clone(), alvo.sub(M.camera.position).normalize());
        const b = primeiro();
        if (b && b.nome === 'folha' && escondido(b.x, b.z)) erros.push('raio chega à folha escondida em ' + onde);
      }
      /* PIXEL vermelho: o raio do centro do pixel */
      if (N.vermelho(p.cor)) {
        raio.setFromCamera(new T3.Vector2((p.X + 0.5) / w * 2 - 1, (p.Y + 0.5) / h * 2 - 1), M.camera);
        const b = primeiro();
        if (b && b.nome === 'folha' && escondido(b.x, b.z)) erros.push('pixel vermelho da folha escondida em ' + onde + ' ' + p.cor);
      }
      if (!estrito) return;
      /* De cima: as cores */
      if (p.margem) {
        if (!algumaEscondida && !N.vermelho(p.cor)) erros.push(onde + ': tudo revelado, sem o mapa ' + p.cor);
        if (algumaEscondida && !N.escuro(p.cor)) erros.push(onde + ': não está no escuro da névoa ' + p.cor);
        return;
      }
      const livre = !perto(p.c, p.l, tokens) && !perto(p.c, p.l, paredes);
      if (!livre) return;
      if (esc && !N.escuro(p.cor)) erros.push('escondida ' + onde + ' não está no escuro da névoa ' + p.cor);
      if (!esc && p.i === 0 && !N.vermelho(p.cor)) erros.push('explorada ' + onde + ' sem o mapa ' + p.cor);
    });
    return JSON.stringify({ erros: erros.slice(0, 6), total: erros.length, vistos: vistas.size, vistosEscondidos: vistasEsc.size, margemVista });
  },
  /* Câmeras: de cima, de longe, rente (de frente e de lado), de perto. */
  camera: (qual) => {
    const M = Mesa3D, cam = M.camera, alvo = M.controles.target;
    if (qual === 'cima') { M.deCima(); return; }
    if (qual === 'longe') { alvo.set(6, 0, 4); cam.position.set(6, 30, 4.03); }
    if (qual === 'rente') { alvo.set(6, 0, 4); cam.position.set(6, 1.0, 13); }
    if (qual === 'rente-lado') { alvo.set(6, 0, 4); cam.position.set(-6, 0.8, 4.5); }
    if (qual === 'perto') { alvo.set(4.5, 0, 4); cam.position.set(4.5, 2.2, 5.6); }
    cam.lookAt(alvo); M.controles.update();
  }
};`;
const conferir3D = async (estrito) => {
  await aguardar(`document.querySelector('canvas.mesa-3d').getBoundingClientRect().width > 100 && Mesa3D.camera.aspect > 1`, ana.js);
  /* Desde a etapa 6.4 o mapa chega em ladrilhos (ladrilhos.js): a
     conferência espera os da exploração de agora (até 10 s). */
  await aguardar(`!Conexao.visao.cena.mapa || (!!Ladrilhos.atual && Ladrilhos.atual.estado === 'pronto' && !Ladrilhos.atual.ocupado && Mesa3D.texturaMapa && Mesa3D.texturaMapa.image === Ladrilhos.atual.canvas)`, ana.js, 100);
  return JSON.parse(await ana.js(`(async()=>{ ${AJUDA} return await __n3d.conferir(${estrito}); })()`));
};
const camera = (qual) => ana.js(`(async()=>{ ${AJUDA} __n3d.camera(${JSON.stringify(qual)}); return true; })()`);
const vistas = async (rotulo, comLonge) => {
  await camera('cima');
  let r = await conferir3D(true);
  ok(r.erros.length === 0 && r.vistos >= 90, `${rotulo}, de cima: cada célula certa (${r.vistos} vistas, ${r.vistosEscondidos} escondidas) ` + r.erros.join('; '));
  if (comLonge) {
    await camera('longe');
    r = await conferir3D(true);
    ok(r.erros.length === 0 && r.margemVista >= 3, `${rotulo}, de longe: grade e margem certas (margem: ${r.margemVista} pontos vistos) ` + r.erros.join('; '));
  }
  for (const q of ['rente', 'rente-lado', 'perto']) {
    await camera(q);
    r = await conferir3D(false);
    ok(r.erros.length === 0 && r.vistos > 0, `${rotulo}, câmera ${q}: nada do mapa escondido aparece (${r.vistos} células vistas, ${r.vistosEscondidos} escondidas) ` + r.erros.join('; '));
  }
  await camera('cima');
};

/* ---- Jogadora: aba Mesa, 3D ---- */
await ana.frente();
await ana.js(`document.querySelector('.nav-jogador [data-aba="mesa"]').click()`); await espera(300);
ok(await aguardar(`!!window.Mesa3D && Mesa3D.disponivel() && !!document.querySelector('[data-acao="ver-3d-jogador"]')`, ana.js), 'jogadora: o botão "Ver em 3D"');
await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`!!document.querySelector('canvas.mesa-3d') && Mesa3D.figuras.size === 2 && [...Mesa3D.figuras.values()].every(f=>!!f.modelo) && !!(Mesa3D.materialFolha.map && Mesa3D.materialFolha.map.image)`, ana.js, 100), 'a mesa 3D montada: duas figuras com modelo e a imagem na folha');

/* 1. Tudo escondido */
ok(await ana.js(`Mesa3D.nevoaInfo.ligada && Mesa3D.nevoaInfo.escondidas === 96 && Mesa3D.nevoaInfo.margem === true && !!Mesa3D.nevoa`), 'tudo escondido: a névoa 3D cobre as 96 células e a margem');
ok(await ana.js(`(()=>{const n=Mesa3D.nevoa, m=n.material; return m.isMeshBasicMaterial && m.transparent===false && m.opacity===1 && m.toneMapped===false && n.castShadow===false && n.receiveShadow===false;})()`), 'a névoa 3D: opaca, sem luz (MeshBasic), sem sombra recebida nem projetada');
ok(await ana.js(`Mesa3D.nevoaInfo.blocos <= 8`), 'poucos blocos (as tiras se juntam): ' + await ana.js(`Mesa3D.nevoaInfo.blocos`));
ok(await ana.js(`/ainda não foi explorada/.test(document.querySelector('canvas.mesa-3d').getAttribute('aria-label'))`), 'o leitor de tela ouve que parte da cena não foi explorada');
await vistas('tudo escondido', true);

/* Sem a névoa por um quadro. Desde a etapa 6.4 o mapa chega em
   ladrilhos: o escondido já vem PRETO do servidor, então os PIXELS não
   acham vermelho nenhum — o dado não está no navegador. O RAIO, que é
   geometria, continua achando a folha (essa conferência não está cega).
   Que a leitura de pixels também não está cega, as células exploradas
   provam adiante: cada uma tem de mostrar o vermelho. */
{
  /* A malha sai da cena (e da lista do raio) por uma conferência, e volta. */
  const r = JSON.parse(await ana.js(`(async()=>{ ${AJUDA} const n = Mesa3D.nevoa; Mesa3D.cena3d.remove(n); Mesa3D.nevoa = null; let x; try { x = await __n3d.conferir(false); } finally { Mesa3D.nevoa = n; Mesa3D.cena3d.add(n); Mesa3D.pedirQuadro(); } return x; })()`));
  ok(r.total >= 300 && !r.erros.some(e => /pixel vermelho/.test(e)) && r.erros.some(e => /raio chega/.test(e)), `sem a camada de névoa: o raio chega à folha (não está cego), mas nenhum pixel do mapa escondido aparece — ele não chegou ao navegador (${r.total} pontos)`);
}

/* Heróis no escuro, inimigo fora */
ok(await ana.js(`(()=>{const n=[...Mesa3D.figuras.values()].map(f=>f.texto).sort().join(); return n==='Bram,Lyra' && [...Mesa3D.figuras.values()].every(f=>f.grupo.visible!==false);})()`), 'Lyra e Bram (aliado no escuro) estão na mesa 3D');
/* O nome de cada figura fica acima da cabeça, numa pílula escura (fase 8):
   de cima, ele cobre o centro da figura. A leitura é da FIGURA contra a
   névoa, então os nomes saem só durante a leitura e voltam logo depois —
   o limite de "escuro" é o mesmo. */
ok(await ana.js(`(async()=>{ ${AJUDA} Mesa3D.deCima(); const nomes=[]; Mesa3D.figuras.forEach(f=>f.grupo.traverse(o=>{ if (o.isSprite && o.name==='nome' && o.visible) { nomes.push(o); o.visible=false; } })); let c; try { c=__n3d.px([[10.5,6.5],[3.5,4.5]]); } finally { nomes.forEach(o=>{ o.visible=true; }); Mesa3D.pedirQuadro(); } return nomes.length===2 && !!c[0] && !__n3d.escuro(c[0]) && !!c[1] && !__n3d.escuro(c[1]); })()`), 'de cima, as duas figuras aparecem por cima da névoa (o pixel delas não é o escuro; os nomes fora da leitura)');
ok(await ana.js(`(()=>{const ids=[]; Mesa3D.cena3d.traverse(o=>{ if (o.userData && o.userData.tokenId) ids.push(o.userData.tokenId); }); return !ids.includes('tv1') && JSON.stringify(Conexao.visao).indexOf('Esqueleto')===-1;})()`), 'o Esqueleto escondido não chega nem existe na cena 3D');

/* ---- 2. Parcialmente revelado, em tempo real ---- */
await cmd('Page.bringToFront');
const sala = `Nevoa.paraTexto(Nevoa.forma(12, 8, { forma: 'retangulo', de: { col: 2, lin: 2 }, ate: { col: 6, lin: 6 } }))`;
ok(!(await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'revelar', celulas: ${sala} }).erro || ''`)), 'o Mestre revela a sala (colunas 2 a 6, linhas 2 a 6)');
await ana.frente();
ok(await aguardar(`Mesa3D.nevoaInfo.escondidas === 71`, ana.js), 'jogadora, sem recarregar: a névoa 3D muda para 71 escondidas (25 reveladas)');
await vistas('sala revelada', true);

/* Zoom de verdade: a roda do mouse sobre a mesa (OrbitControls), e um
   deslize com o botão direito. A névoa continua no lugar. */
{
  await camera('cima');
  const c = JSON.parse(await ana.js(`(()=>{const r=document.querySelector('canvas.mesa-3d').getBoundingClientRect(); return JSON.stringify({x:r.left+r.width*0.4, y:r.top+r.height*0.5});})()`));
  const antes = await ana.js(`Mesa3D.camera.position.distanceTo(Mesa3D.controles.target)`);
  for (let i = 0; i < 4; i++) await ana.cmd('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c.x, y: c.y, deltaX: 0, deltaY: -240 });
  await aguardar(`!Mesa3D.rodando`, ana.js);
  const depois = await ana.js(`Mesa3D.camera.position.distanceTo(Mesa3D.controles.target)`);
  const r = await conferir3D(false);
  ok(depois < antes - 0.5 && r.erros.length === 0 && r.vistos > 0, `roda do mouse (zoom ${antes.toFixed(1)} → ${depois.toFixed(1)}): nada do mapa escondido aparece (${r.vistos} vistas) ` + r.erros.join('; '));
  await ana.cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'right', buttons: 2, clickCount: 1 });
  await ana.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x + 120, y: c.y + 60, button: 'right', buttons: 2 });
  await ana.cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x + 120, y: c.y + 60, button: 'right', buttons: 0, clickCount: 1 });
  await aguardar(`!Mesa3D.rodando`, ana.js);
  const r2 = await conferir3D(false);
  ok(r2.erros.length === 0 && r2.vistos > 0, `deslizar a mesa (botão direito): nada do mapa escondido aparece (${r2.vistos} vistas) ` + r2.erros.join('; '));
  await camera('cima');
}

/* Tamanho da tela: estreita e larga. */
for (const w of [480, 1400]) {
  await ana.cmd('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 600 });
  await espera(500);
  await camera('cima');
  const r = await conferir3D(true);
  ok(r.erros.length === 0 && r.vistos >= 90, `tela de ${w}px: de cima, cada célula certa (${r.vistos} vistas) ` + r.erros.join('; '));
}
await ana.cmd('Emulation.clearDeviceMetricsOverride');
await espera(400);

/* ---- Seleção e movimento da própria figura, com a névoa ligada ---- */
const naTela = async (x, z) => JSON.parse(await ana.js(`(()=>{Mesa3D.camera.updateMatrixWorld(); const v=Mesa3D.camera.position.clone().set(${x},0.3,${z}); v.project(Mesa3D.camera); const c=document.querySelector('canvas.mesa-3d').getBoundingClientRect(); return JSON.stringify({x:c.left+(v.x+1)/2*c.width, y:c.top+(1-v.y)/2*c.height});})()`));
const arrastar = async (de, ate) => {
  await camera('cima');
  const a = await naTela(de[0] + 0.5, de[1] + 0.5), m = await naTela((de[0] + ate[0]) / 2 + 0.5, (de[1] + ate[1]) / 2 + 0.5), b = await naTela(ate[0] + 0.5, ate[1] + 0.5);
  const mouse = (type, p, buttons) => ana.cmd('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons, clickCount: 1 });
  await mouse('mouseMoved', a, 0); await mouse('mousePressed', a, 1); await mouse('mouseMoved', m, 1); await mouse('mouseMoved', b, 1); await mouse('mouseReleased', b, 0);
};
const lyraEm = (c, l) => `T.gravado().then(e=>{const t=e.cenas[0].tokens.find(x=>x.nome==='Lyra'); return t.col===${c} && t.lin===${l};})`;
await arrastar([3, 4], [4, 5]);
ok(await aguardar(lyraEm(4, 5), ana.js), 'a jogadora pega a Lyra e arrasta para (4, 5), explorada: anda');
await aguardar(`Mesa3D.figuras.size === 2 && !MesaJogador.arrastando`, ana.js);
await arrastar([4, 5], [9, 5]);
await espera(800);
ok(await ana.js(lyraEm(4, 5)), 'arrastar para (9, 5), no escuro: o servidor recusa');
ok(await aguardar(`(()=>{const f=[...Mesa3D.figuras.values()].find(f=>f.texto==='Lyra'); return Math.abs(f.grupo.position.x-4.5)<0.01 && Math.abs(f.grupo.position.z-5.5)<0.01;})()`, ana.js), '…e a figura volta para (4, 5)');

/* ---- 2D ↔ 3D: a mesma exploração ---- */
await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`(()=>{const g=document.querySelector('.mapa-jogador > svg:not([hidden]) .nevoa-planta'); return !!g && g.getAttribute('data-escondidas')==='71';})()`, ana.js), 'para o 2D: a planta com as mesmas 71 escondidas');
await ana.js(`document.querySelector('[data-acao="ver-3d-jogador"]').click()`);
ok(await aguardar(`!document.querySelector('canvas.mesa-3d').hidden && Mesa3D.nevoaInfo.escondidas === 71 && document.querySelector('.mapa-jogador > svg').hasAttribute('hidden')`, ana.js), 'de volta ao 3D: as mesmas 71');
await vistas('de volta ao 3D', false);

/* ---- 3. Tudo revelado ---- */
await cmd('Page.bringToFront');
await js(`Acoes.executar('revelarTudo', { cenaId: Estado.cenas[0].id })`);
await ana.frente();
ok(await aguardar(`Mesa3D.nevoaInfo.ligada && Mesa3D.nevoaInfo.escondidas === 0 && Mesa3D.nevoa === null`, ana.js), 'revelar tudo: nenhum bloco de névoa');
await camera('longe');
{
  const r = await conferir3D(true);
  ok(r.erros.length === 0 && r.margemVista >= 3, 'revelar tudo, de longe: o mapa inteiro, com a margem ' + r.erros.join('; '));
}
ok(await aguardar(`[...Mesa3D.figuras.values()].some(f=>f.texto==='Esqueleto')`, ana.js, 100), '…e o Esqueleto aparece na mesa');
await camera('cima');
await ana.foto('42-jogadora-tudo-revelado');

/* Esconder tudo de novo, e a foto do escuro com a sala. */
await cmd('Page.bringToFront');
await js(`Acoes.executar('esconderTudo', { cenaId: Estado.cenas[0].id })`);
await js(`Acoes.executar('pintarNevoa', { cenaId: Estado.cenas[0].id, modo: 'revelar', celulas: ${sala} })`);
await ana.frente();
ok(await aguardar(`Mesa3D.nevoaInfo.escondidas === 71 && ![...Mesa3D.figuras.values()].some(f=>f.texto==='Esqueleto')`, ana.js, 100), 'esconder tudo e revelar a sala: 71 escondidas, e o Esqueleto sai da mesa');
await vistas('escondido de novo', false);
await ana.js(`Mesa3D.enquadrar()`); await espera(300);
await ana.foto('42-jogadora-sala');

/* ---- Dados inválidos: na dúvida, escondido ---- */
const mascara = (mexe) => ana.js(`(()=>{ const c=JSON.parse(JSON.stringify(Conexao.visao.cena)); ${mexe}; const m=Mesa3D.celulasDaNevoa(c); return m === null ? 'sem névoa' : String([...m].filter(x=>x===1).length); })()`);
ok(await mascara(`delete c.nevoa`) === '0', 'campo da névoa ausente: nenhuma explorada (tudo coberto)');
ok(await mascara(`c.nevoa = { exploradas: '###' }`) === '0', 'texto estragado: tudo coberto');
ok(await mascara(`c.nevoa = { exploradas: 'A'.repeat(500) }`) === '0', 'texto grande demais: tudo coberto');
ok(await mascara(`c.nevoa = 'x'`) === '0', 'névoa que não é objeto: tudo coberto');
ok(await mascara(`c.nevoa = null`) === 'sem névoa', 'cena.nevoa === null (desligada): sem névoa');
ok(await ana.js(`(()=>{ const c=JSON.parse(JSON.stringify(Conexao.visao.cena)); c.nevoa={exploradas:Nevoa.paraTexto(Nevoa.criar(12,8,true))}; const semRegra=new Function('Nevoa','cena','return ('+Mesa3D.celulasDaNevoa.toString()+')(cena)'); const m=semRegra(undefined,c); const comRegra=Mesa3D.celulasDaNevoa(c); return [...m].every(x=>x===0) && [...comRegra].every(x=>x===1); })()`), 'nevoa.js ausente: tudo coberto (e, com ele, o mesmo dado revela tudo — não é falso positivo)');
/* De ponta a ponta: a mesa recebe uma cena com a névoa estragada. */
{
  const r = JSON.parse(await ana.js(`(async()=>{ ${AJUDA} const c=JSON.parse(JSON.stringify(Conexao.visao.cena)); c.nevoa={exploradas:'%%%'}; Mesa3D.atualizar(c, Mesa3D.opcoes); const info=Object.assign({}, Mesa3D.nevoaInfo); Mesa3D.deCima(); const cores=__n3d.px([[3.5,3.5],[4.5,2.5],[5.5,5.5]]); Mesa3D.atualizar(Conexao.visao.cena, Mesa3D.opcoes); return JSON.stringify({info, cores, depois: Mesa3D.nevoaInfo.escondidas}); })()`));
  ok(r.info.escondidas === 96 && r.info.margem === true && r.cores.every((c) => c && Math.max(...c) < 45) && r.depois === 71, 'a mesa com a névoa estragada: cobre tudo, até a sala que estava revelada (e volta ao certo depois)');
}

/* ---- A mesa 3D do Mestre não mudou: sem névoa ---- */
await cmd('Page.bringToFront');
await ir('mapas.html');
await aguardar(`!!window.Mesa3D && !!document.querySelector('[data-acao="ver-3d"]')`);
await js(`if (!Mapa.em3D) document.querySelector('[data-acao="ver-3d"]').click()`);
ok(await aguardar(`!!document.querySelector('canvas.mesa-3d') && Mesa3D.figuras.size === 3`, js, 100), 'Mestre: a mesa 3D dele, com as 3 figuras (inclusive o Esqueleto)');
ok(await js(`Mesa3D.nevoaInfo.ligada === false && Mesa3D.nevoa === null && !Mesa3D.cena3d.getObjectByName('nevoa')`), 'Mestre: nenhuma névoa na mesa 3D dele (ele vê tudo)');
await js(`document.querySelector('[data-acao="ver-3d"]').click()`); await espera(300);

await ana.fechar();
console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
