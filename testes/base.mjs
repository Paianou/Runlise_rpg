/* ===================================================================
   testes/base.mjs — o que todo roteiro do navegador usa

   Não roda sozinho: o testes/rodar.mjs cola esta base na frente de cada
   roteiro (testes/roteiros/*.mjs) e roda o resultado. Por isso os
   roteiros usam js(), ir(), ok(), novaAba()... sem importar nada.

   Como funciona: abre o Edge "headless" (sem janela) e conversa com ele
   pelo Chrome DevTools Protocol (CDP) — o mesmo canal do F12. Por ali
   dá para rodar JavaScript na página, navegar, tirar foto da tela,
   simular mouse e teclado de verdade e abrir uma segunda aba (a do
   jogador, com a própria sessão).

   O SERVIDOR DE CADA ROTEIRO
   Cada roteiro liga o próprio server.js numa porta de teste, com uma
   pasta de campanhas só dele (testes/saida/<roteiro>/dados) — nenhum
   roteiro vê as campanhas do outro, nem as suas de verdade (data/).
   Com PLAINUS_ROTAS_DE_TESTE=1, o servidor ganha as rotas de
   testes/rotas-de-teste.cjs, que a página usa pelo objeto T:
     await T.gravado()      a campanha como o SERVIDOR a tem (depois de
                            as ações a caminho chegarem)
     await T.salvar()       o Mestre: o Estado desta tela vira o oficial
                            (para montar situações sem dezenas de cliques)
     await T.trocar(e, id)  troca a campanha inteira por e
     await T.dados('maximo') todo dado do SERVIDOR cai na face mais alta
                            (T.dados() volta ao normal)

   O executor passa por variáveis de ambiente:
     PLAINUS_RAIZ       a pasta do site (a raiz do repositório)
     PLAINUS_SAIDA      onde vão fotos, downloads e o perfil do navegador
                        (testes/saida, ignorada pelo Git)
     PLAINUS_NAVEGADOR  o executável (Edge ou Chrome), achado sozinho
   =================================================================== */
import { spawn } from 'node:child_process';
import { writeFileSync, appendFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';

const AQUI = process.env.PLAINUS_SAIDA;
const MESA = process.env.PLAINUS_RAIZ.split(path.sep).join('/').replace(/\/?$/, '/');
const PERFIL = path.join(AQUI, 'perfil');
const DADOS = path.join(AQUI, 'dados');
rmSync(PERFIL, { recursive: true, force: true });
rmSync(DADOS, { recursive: true, force: true });
mkdirSync(path.join(AQUI, 'fotos'), { recursive: true });

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---- o servidor deste roteiro ---- */
const PORTA_TESTE = Number(process.env.PLAINUS_PORTA_TESTE) || 3999;
const SITE = 'http://127.0.0.1:' + PORTA_TESTE + '/';
const url = (f) => SITE + f;
/* O duplo clique (file://), para os roteiros que conferem a página sem servidor. */
const urlArquivo = (f) => 'file:///' + MESA + 'publico/' + f;
/* ligarServidor() de novo depois de servidor.kill(): o roteiro 21 derruba
   e religa o servidor, para ver os painéis reconectarem. */
let servidor = null;
let falaDoServidor = '';
async function ligarServidor() {
  falaDoServidor = '';
  servidor = spawn(process.execPath, [path.join(MESA, 'server.js')], {
    /* PLAINUS_SENHA_SERVIDOR sempre definida (vazia = ausente): ela não
       abre mais nada, mas assim o servidor de teste não lê a do .env de
       verdade. O roteiro 24 a põe em process.env e religa, para conferir
       que ela não abre mesmo. */
    env: Object.assign({}, process.env, { PORT: String(PORTA_TESTE), HOST: '127.0.0.1', DATA_DIR: DADOS, PLAINUS_ESPERA_GRAVAR: '0', PLAINUS_ROTAS_DE_TESTE: '1', PLAINUS_SENHA_SERVIDOR: process.env.PLAINUS_SENHA_SERVIDOR || '', PLAINUS_PASTA_COPIAS: 'desligado' }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  servidor.stdout.on('data', (d) => { falaDoServidor += d; });
  servidor.stderr.on('data', (d) => { falaDoServidor += d; });
  for (let i = 0; i < 60 && !falaDoServidor.includes('no ar'); i++) await espera(100);
  if (!falaDoServidor.includes('no ar')) {
    console.log('FALHA o servidor de teste não ligou (a porta ' + PORTA_TESTE + ' está ocupada?): ' + falaDoServidor.slice(0, 300));
    process.exit(1);
  }
}
/* Termine como terminar — até quebrando no meio —, o servidor de teste
   é desligado. Sem isto, ele segura a porta e o próximo roteiro
   conversa com um servidor velho. */
process.on('exit', () => { try { servidor && servidor.kill(); } catch (erro) { /* já tinha saído */ } });
await ligarServidor();

/* O objeto T, posto em toda página antes dos scripts dela (ver o topo). */
const AJUDANTE = `window.T = {
  pedir: function (rota, corpo) { return fetch('/teste/' + rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }).then(function (r) { return r.json(); }); },
  id: function (id) { return id || Sessao.ler().campanhaId; },
  calma: async function () {
    for (let i = 0; i < 200; i++) {
      if (typeof Conexao === 'undefined' || (!Conexao.fila.length && !Conexao.pendentes)) return true;
      await new Promise(function (r) { setTimeout(r, 50); });
    }
    return false;
  },
  gravado: async function (id) { await T.calma(); return T.pedir('ler', { campanhaId: T.id(id) }); },
  trocar: async function (estado, id) { await T.calma(); return T.pedir('trocar', { campanhaId: T.id(id), estado: estado }); },
  salvar: function () { return T.trocar(JSON.parse(JSON.stringify(Estado))); },
  dados: function (modo) { return T.pedir('dados', { modo: modo || null }); }
};`;

/* A página está pronta quando a mesa chegou do servidor (sem o "Abrindo
   a mesa…") e a entrada terminou de pedir os cartões. */
const PRONTA = `document.readyState==='complete' && !document.querySelector('.carregando-mesa') && !window.plainusCarregando`;

/* Uma foto de tela que demore mais que isto é pulada: numa aba em
   segundo plano, o navegador às vezes nunca responde, e o roteiro
   travaria inteiro por causa de uma foto. */
const LIMITE_FOTO = 15000;
const comLimite = (promessa) => Promise.race([promessa, new Promise((r) => setTimeout(() => r(null), LIMITE_FOTO))]);

const edge = spawn(process.env.PLAINUS_NAVEGADOR, [
  '--headless=new', '--remote-debugging-port=9333', '--user-data-dir=' + PERFIL,
  '--window-size=1440,1000', '--no-first-run', 'about:blank'
], { stdio: 'ignore' });

let alvo;
for (let i = 0; i < 40 && !alvo; i++) {
  await espera(250);
  try {
    const lista = await (await fetch('http://127.0.0.1:9333/json')).json();
    alvo = lista.find((t) => t.type === 'page');
  } catch (e) { /* ainda subindo */ }
}
const ws = new WebSocket(alvo.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));

let seq = 0;
const pend = new Map();
const erros = [];
let carregou = null;
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') erros.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') erros.push('console: ' + JSON.stringify(d.params.args.map((a) => a.value)));
  if (d.method === 'Page.loadEventFired' && carregou) { carregou(); carregou = null; }
  if (d.method === 'Page.javascriptDialogOpening') cmd('Page.handleJavaScriptDialog', { accept: true });
});
function cmd(method, params = {}) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((r) => pend.set(id, r));
}
/* Uma expressão com await (T.gravado, T.salvar) roda dentro de uma
   função async — uma só expressão devolve o valor; várias (com ;) não. */
function comAwait(expr) {
  if (!/\bawait\b/.test(expr) || /^\s*\(async/.test(expr)) return expr;
  const limpa = expr.trim().replace(/;$/, '');
  return limpa.includes(';') ? '(async()=>{' + limpa + '})()' : '(async()=>(' + limpa + '))()';
}
async function js(expr) {
  const r = await cmd('Runtime.evaluate', { expression: comAwait(expr), returnByValue: true, awaitPromise: true });
  if (!r.result) throw await comDiagnostico(new Error(expr + ' => o navegador respondeu com erro: ' + JSON.stringify(r.error)), js, 'principal');
  if (r.result.exceptionDetails) throw await comDiagnostico(new Error(expr + ' => ' + r.result.exceptionDetails.exception?.description), js, 'principal');
  return r.result.result.value;
}
/* Uma navegação que não acontece (o botão não levou a lugar nenhum)
   vira uma FALHA com o endereço, em vez de travar o roteiro inteiro. */
const LIMITE_NAVEGAR = 15000;
const comPrazo = (promessa, onde) => {
  let relogio;
  const prazo = new Promise((r) => { relogio = setTimeout(() => { console.log('FALHA a página não trocou em ' + LIMITE_NAVEGAR / 1000 + 's: ' + onde); acompanhar(diagnosticar('a página não trocou em ' + LIMITE_NAVEGAR / 1000 + ' s: ' + onde)); r(); }, LIMITE_NAVEGAR); });
  return Promise.race([promessa, prazo]).finally(() => clearTimeout(relogio));
};
async function esperarPronta(rodar) {
  /* A mesma consulta de sempre (PRONTA), que agora diz também se a página
     pronta é a tela de acesso restrito ou de recusa (2) — sem pedido a mais. */
  quieto += 1;
  try {
    for (let i = 0; i < 100; i++) {
      let v = 0;
      try { v = await rodar(PRONTA_OU_RECUSA); } catch (erro) { /* página trocando */ }
      if (v) {
        if (v === 2) acompanhar(diagnosticar('a página ficou pronta mostrando a tela de acesso restrito ou de recusa (registro, não falha: alguns roteiros esperam por ela)', rodar));
        return;
      }
      await espera(100);
    }
  } finally { quieto -= 1; }
  await diagnosticar('a espera pela página pronta esgotou (100 tentativas, uns 10 s); a condição que não se cumpriu: ' + PRONTA, rodar);
}
async function ir(f) {
  const p = new Promise((r) => { carregou = r; });
  await cmd('Page.navigate', { url: /^(file|http)/.test(f) ? f : url(f) });
  await p; await esperarPronta(js); await espera(300);
}
async function clicarENavegar(expr) {
  const p = new Promise((r) => { carregou = r; });
  await js(expr);
  await comPrazo(p, expr.slice(0, 120)); await esperarPronta(js); await espera(300);
}
async function foto(nome) {
  const r = await comLimite(cmd('Page.captureScreenshot', { format: 'png' }));
  if (r) writeFileSync(path.join(AQUI, 'fotos', nome + '.png'), Buffer.from(r.result.data, 'base64'));
}
/* ---- Diagnóstico das falhas (etapa I) ----
   Quando algo sai do esperado — a espera pela página pronta esgota, a
   página pronta é a tela de acesso restrito ou de recusa, uma navegação
   não acontece, uma verificação falha, ou um comando na página dá erro —
   o executor anota o estado de CADA aba aberta em
   testes/saida/<roteiro>/diagnostico.log (acrescentando, nunca apagando):
   endereço, título, carregamento, o texto visível, a tela de restrito, a
   conexão com a mesa, o motivo e o momento. Só LÊ a página; não muda
   nenhuma verificação nem espera. A coleta é protegida: se ela falhar
   (página travada, aba fechada), anota isso e segue — a falha original
   aparece igual, e o roteiro não muda de resultado por causa dela. */
const ARQUIVO_DIAGNOSTICO = path.join(AQUI, 'diagnostico.log');
const INICIO_ROTEIRO = Date.now();
const LIMITE_DIAGNOSTICO = 3000;
const abasAbertas = [];
const diagnosticosPendentes = new Set();
let quieto = 0;   /* > 0: dentro de esperas que já toleram erro (página trocando) ou do próprio diagnóstico */
const PRONTA_OU_RECUSA = '((' + PRONTA + ') ? (document.querySelector(\'.tela-restrita\') ? 2 : 1) : 0)';
const LER_PAGINA = '(() => { const t = (f) => { try { return f(); } catch (e) { return \'erro ao ler: \' + e.message; } }; return JSON.stringify({'
  + ' endereco: t(() => location.href), titulo: t(() => document.title), carregamento: t(() => document.readyState), visibilidade: t(() => document.visibilityState),'
  + ' pronta: t(() => !!(' + PRONTA + ')), abrindoAMesa: t(() => !!document.querySelector(\'.carregando-mesa\')), plainusCarregando: t(() => !!window.plainusCarregando),'
  + ' telaRestrita: t(() => { const r = document.querySelector(\'.tela-restrita\'); return r ? r.innerText.slice(0, 600) : null; }),'
  + ' appOculto: t(() => { const a = document.getElementById(\'app\'); return a ? a.hidden : \'sem #app\'; }),'
  + ' conexao: t(() => typeof Conexao === \'undefined\' ? \'sem Conexao\' : { estado: Conexao.estado, entrou: Conexao.entrou, pendentes: Conexao.pendentes, fila: Conexao.fila && Conexao.fila.length, ligado: !!(Conexao.socket && Conexao.socket.connected) }),'
  + ' textoVisivel: t(() => (document.body ? document.body.innerText : \'(sem body)\').slice(0, 3000)) }); })()';
const acompanhar = (promessa) => { diagnosticosPendentes.add(promessa); promessa.finally(() => diagnosticosPendentes.delete(promessa)); return promessa; };
async function diagnosticar(motivo, quem, nomeDaAba) {
  try {
    const agora = new Date();
    const alvos = quem ? [{ nome: nomeDaAba || (quem === js ? 'principal' : 'aba do roteiro'), js: quem }] : [{ nome: 'principal', js }].concat(abasAbertas);
    const linhas = ['', '=== ' + agora.toISOString() + ' (+' + ((agora - INICIO_ROTEIRO) / 1000).toFixed(1) + ' s desde o início de ' + path.basename(AQUI) + ')', 'motivo: ' + motivo];
    quieto += 1;
    try {
      for (const a of alvos) {
        let lido;
        try { lido = await Promise.race([a.js(LER_PAGINA), espera(LIMITE_DIAGNOSTICO).then(() => 'a página não respondeu em ' + LIMITE_DIAGNOSTICO / 1000 + ' s')]); }
        catch (erro) { lido = 'não deu para ler a página: ' + String(erro && erro.message).slice(-300); }
        linhas.push(a.nome + ': ' + lido);
      }
    } finally { quieto -= 1; }
    appendFileSync(ARQUIVO_DIAGNOSTICO, linhas.join('\n') + '\n');
    console.log('DIAGNÓSTICO anotado em ' + path.join(path.basename(AQUI), 'diagnostico.log') + ' — ' + String(motivo).slice(0, 160));
  } catch (erro) {
    try { console.log('DIAGNÓSTICO não pôde ser anotado: ' + (erro && erro.message)); } catch (e) { /* nada a fazer */ }
  }
}
/* Um erro de comando na página: anota (fora das esperas que já toleram erro) e devolve o MESMO erro. */
async function comDiagnostico(erro, quem, nome) {
  if (!quieto) await diagnosticar('um comando na página deu erro: ' + String(erro.message).slice(-400), quem, nome);
  return erro;
}
/* O fim do roteiro (process.exit) espera os diagnósticos ainda a caminho — no máximo 5 s. */
const sairDoProcesso = process.exit.bind(process);
process.exit = (codigo) => {
  if (!diagnosticosPendentes.size) return sairDoProcesso(codigo);
  Promise.race([Promise.allSettled([...diagnosticosPendentes]), espera(5000)]).finally(() => sairDoProcesso(codigo));
};

/* Espera até a expressão dar verdadeiro na página (de `quem`: js, ou aba.js) — em vez de um tempo fixo, que pode ser pouco. */
const aguardar = async (expr, quem, limite) => { quieto += 1; try { for (let i = 0; i < (limite || 80); i++) { try { if (await (quem || js)(expr)) return true; } catch (erro) { /* página trocando */ } await espera(100); } return false; } finally { quieto -= 1; } };
const ok = (cond, txt) => { console.log((cond ? 'OK   ' : 'FALHA') + ' ' + txt); if (!cond) acompanhar(diagnosticar('a verificação falhou: ' + txt)); };

await cmd('Page.enable'); await cmd('Runtime.enable');
await cmd('Page.addScriptToEvaluateOnNewDocument', { source: AJUDANTE });
/* CADA PÁGINA SE COMPORTA COMO SE ESTIVESSE COM O FOCO — como duas
   pessoas em dois computadores. Sem isto, no Edge sem janela, a página
   que não está "na frente" fica escondida (document.hidden) sozinha uns
   segundos depois de aberta, mesmo com Page.bringToFront: escondida, ela
   não desenha (requestAnimationFrame) nem mede (ResizeObserver) — e a
   mesa 3D da jogadora nascia com 1 px de largura (roteiro 38). Medido:
   com isto, as duas páginas ficam visíveis o tempo todo. */
await cmd('Emulation.setFocusEmulationEnabled', { enabled: true });

/* ---- uma segunda aba de verdade, com a própria sessão ---- */
async function novaAba() {
  const alvo = await (await fetch('http://127.0.0.1:9333/json/new?about:blank', { method: 'PUT' })).json();
  const s = new WebSocket(alvo.webSocketDebuggerUrl);
  await new Promise((r) => s.addEventListener('open', r));
  let n = 5000; const p = new Map(); let pronto = null;
  s.addEventListener('message', (m) => {
    const d = JSON.parse(m.data);
    if (d.id && p.has(d.id)) { p.get(d.id)(d); p.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') erros.push('aba 2: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === 'Page.loadEventFired' && pronto) { pronto(); pronto = null; }
  });
  const c = (method, params = {}) => { const id = ++n; s.send(JSON.stringify({ id, method, params })); return new Promise((r) => p.set(id, r)); };
  await c('Page.enable'); await c('Runtime.enable');
  await c('Page.addScriptToEvaluateOnNewDocument', { source: AJUDANTE });
  await c('Emulation.setFocusEmulationEnabled', { enabled: true });   /* ver acima, na página principal */
  const nomeDaAba = 'aba ' + (abasAbertas.length + 2);
  const aba = {
    js: async (e) => { const r = await c('Runtime.evaluate', { expression: comAwait(e), returnByValue: true, awaitPromise: true }); if (!r.result) throw await comDiagnostico(new Error(e + ' => o navegador respondeu com erro: ' + JSON.stringify(r.error)), aba.js, nomeDaAba); if (r.result.exceptionDetails) throw await comDiagnostico(new Error(e + ' => ' + r.result.exceptionDetails.exception?.description), aba.js, nomeDaAba); return r.result.result.value; },
    ir: async (f) => { const w = new Promise((r) => { pronto = r; }); await c('Page.navigate', { url: /^(file|http)/.test(f) ? f : url(f) }); await w; await esperarPronta(aba.js); await espera(300); },
    navegarPor: async (e) => { const w = new Promise((r) => { pronto = r; }); await aba.js(e); await comPrazo(w, e.slice(0, 120)); await esperarPronta(aba.js); await espera(300); },
    foto: async (nome) => { const r = await comLimite(c('Page.captureScreenshot', { format: 'png' })); if (r) writeFileSync(path.join(AQUI, 'fotos', nome + '.png'), Buffer.from(r.result.data, 'base64')); },
    tamanho: async (w, alt) => { await c('Emulation.setDeviceMetricsOverride', { width: w, height: alt || 900, deviceScaleFactor: 1, mobile: w < 600 }); await espera(300); },
    frente: async () => { await c('Page.bringToFront'); },
    emular: async (f) => { await c('Emulation.setEmulatedMedia', { features: f }); },
    /* O protocolo da aba, cru: mouse e teclado "de verdade" (Input.*). */
    cmd: c,
    fechar: async () => { const i = abasAbertas.indexOf(registro); if (i >= 0) abasAbertas.splice(i, 1); s.close(); await fetch('http://127.0.0.1:9333/json/close/' + alvo.id).catch(() => {}); }
  };
  const registro = { nome: nomeDaAba, js: aba.js };
  abasAbertas.push(registro);   /* o diagnóstico lê esta aba também */
  return aba;
}
const digita = (sel, valor) => `(()=>{const e=document.querySelector(${JSON.stringify(sel)}); e.value=${JSON.stringify(String(valor))}; e.dispatchEvent(new Event('input',{bubbles:true})); })();`;
