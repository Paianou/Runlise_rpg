/* O COOKIE DOS MAPAS no navegador do Mestre (MESA3D.md, etapa 6.1).

   Ao entrar na mesa, a tela do Mestre pede o cookie (conexao.js →
   POST /api/imagens/mestre) ANTES de entrar no socket — a campanha, com
   os endereços dos mapas, só chega depois. O roteiro confere, pelo
   protocolo do navegador (Network.getAllCookies), que o cookie existe,
   é HttpOnly, SameSite=Strict, Path=/img, e que o JavaScript da página
   não o enxerga. A tranca do /img em si é conferida no Node
   (testes/servidor/imagens-mestre.test.cjs), com ela ligada. */

await ir('index.html');
await js(`document.getElementById('nome').value='Helena'; document.getElementById('campanha').value='Cookie dos mapas'`);
await clicarENavegar(`document.getElementById('btnCriar').click()`);
await js(`const b=()=>document.getElementById('btnAvancar').click(); b(); document.getElementById('premissa').value='p'; document.getElementById('cenario').value='c'; b(); b(); b(); b();`);
await clicarENavegar(`document.getElementById('btnAvancar').click()`);
const id = await js(`Sessao.ler().campanhaId`);
ok(/^c[0-9a-f]{16}$/.test(id), 'o Mestre está na mesa nova (' + id + ')');

/* O cookie, visto pelo protocolo (o JavaScript da página não o vê). */
const cookieDoMapa = async () => {
  for (let i = 0; i < 50; i++) {
    const r = await cmd('Network.getAllCookies');
    const c = ((r.result && r.result.cookies) || []).find((x) => x.name === 'rl_img_' + id);
    if (c) return c;
    await espera(100);
  }
  return null;
};
await cmd('Network.enable');
const c = await cookieDoMapa();
ok(!!c, 'o navegador do Mestre recebeu o cookie rl_img_' + id);
ok(c && c.httpOnly === true && c.sameSite === 'Strict' && c.path === '/img', '…HttpOnly, SameSite=Strict, Path=/img');
ok(c && c.expires * 1000 > Date.now() + 29 * 24 * 3600 * 1000, '…válido por 30 dias');
ok(await js(`document.cookie.indexOf('rl_img_') === -1`), 'o JavaScript da página não enxerga o cookie (document.cookie)');

/* Recarregar a página: o cookie é renovado, e a mesa abre normalmente. */
await cmd('Network.clearBrowserCookies');
ok(!(await cmd('Network.getAllCookies')).result.cookies.some((x) => x.name.startsWith('rl_img_')), 'sem cookie (apagado pelo protocolo)');
await ir('mestre.html');
ok(!!(await cookieDoMapa()), 'ao abrir o painel de novo, o cookie volta (pedido ao entrar na mesa)');
ok(await aguardar(`typeof Estado!=='undefined' && Estado.campanha.nome==='Cookie dos mapas' && Conexao.entrou === true`), 'e a mesa abre normalmente, depois do cookie');

console.log('\nERROS DE JS:', erros.length ? erros : 'nenhum');
ws.close(); edge.kill(); process.exit(0);
