/* Teste mobile/in-app da página de links.
   Uso: node tests/links-mobile.test.js [caminho/do/index.html]
   Regra: um único botão de app ("App Quiz Grátis").
     Android  -> instalar.html (página de instalação do APK)
     iPhone   -> mostra os passos da Tela de Início na própria página; "Abrir o app" leva ao quiz
     Computador -> quiz
   Sempre link https comum: nenhum intent:// / scheme, nenhuma navegação ou diálogo
   automático, nenhum selo sobreposto e os demais links intactos. */
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.resolve(process.argv[2] || path.join(ROOT, 'index.html'));
const QUIZ = 'https://portugues-em-questoes-site.vercel.app/quiz.html';
const INSTALAR = 'https://portugues-em-questoes-site.vercel.app/instalar.html';

const UA = {
  igAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A.240305.019; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.6367.82 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android (34/14; 420dpi; 1080x2400; Google/google; Pixel 8; shiba; shiba; pt_BR; 597306160)',
  igIOS: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.29.91 (iPhone15,2; iOS 17_5; pt_BR; pt; scale=3.00; 1179x2556; 598326520)',
};
const CENARIOS = [
  { nome: 'Instagram in-app Android', so: 'android', ctx: { ...devices['Pixel 7'], userAgent: UA.igAndroid } },
  { nome: 'Instagram in-app Android 360px', so: 'android', ctx: { ...devices['Pixel 7'], viewport: { width: 360, height: 740 }, userAgent: UA.igAndroid } },
  { nome: 'Instagram in-app iOS', so: 'ios', ctx: { ...devices['iPhone 14'], userAgent: UA.igIOS } },
  { nome: 'Chrome Android', so: 'android', ctx: devices['Pixel 7'] },
  { nome: 'Safari iOS', so: 'ios', ctx: devices['iPhone 14'] },
  { nome: 'Safari iOS 430px', so: 'ios', ctx: devices['iPhone 14 Pro Max'] },
  { nome: 'Computador (Chrome desktop)', so: 'pc', ctx: devices['Desktop Chrome'] },
];
// Demais links: devem continuar exatamente estes (https comuns).
const OUTROS = [
  'https://portugues-em-questoes-site.vercel.app/gratis.html',
  'https://pay.kiwify.com.br/Beender',
  'https://portugues-em-questoes-site.vercel.app/e-book.html',
  'https://pay.kiwify.com.br/JFRpmyz',
  'https://pay.kiwify.com.br/od69RjR',
  'https://portugues-em-questoes-site.vercel.app/',
  'https://www.youtube.com/@portugues.em.questoes',
  'https://www.instagram.com/portugues.em.questoes/',
  'https://www.tiktok.com/@portugues.em.questoes',
  'https://wa.me/5588992909975?text=Quero%20os%20materiais%20de%20Portugu%C3%AAs!',
];
const ehApp = h => h.startsWith(QUIZ) || h.startsWith(INSTALAR);

let falhas = 0, ok = 0;
function check(cond, msg) { if (cond) { ok++; console.log('  ✓ ' + msg); } else { falhas++; console.log('  ✗ ' + msg); } }
function utmOk(u, content, source = 'instagram', medium = 'link_bio') {
  return u.searchParams.get('utm_source') === source && u.searchParams.get('utm_medium') === medium && u.searchParams.get('utm_content') === content;
}

function servidor() {
  return new Promise(res => {
    const s = http.createServer((req, r) => {
      const p = req.url.split('?')[0];
      if (p === '/' || p === '/index.html') { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return r.end(fs.readFileSync(FILE)); }
      const f = path.join(ROOT, p);
      if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) { r.writeHead(200); return r.end(fs.readFileSync(f)); }
      r.writeHead(404); r.end();
    }).listen(0, '127.0.0.1', () => res(s));
  });
}

async function clicarENavegar(page, alvo, externos, prefixo) {
  const antes = externos.length;
  await Promise.all([page.waitForURL(u => u.href.startsWith(prefixo), { timeout: 5000 }), page.click(alvo)]);
  return { url: new URL(page.url()), reqs: externos.slice(antes) };
}

async function rodar(cen, base) {
  console.log(`\n▶ ${cen.nome}`);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...cen.ctx, locale: 'pt-BR' });
  const externos = [];
  // Sem rede externa: registra e devolve um stub para qualquer host remoto.
  await ctx.route(u => !u.href.startsWith(base), route => {
    externos.push(route.request().url());
    route.fulfill({ status: 200, contentType: 'text/html', body: '<title>stub</title>ok' });
  });
  const page = await ctx.newPage();
  const dialogos = [], navs = [], popups = [];
  page.on('dialog', d => { dialogos.push(d.type()); d.dismiss().catch(() => {}); });
  page.on('framenavigated', f => { if (f === page.mainFrame()) navs.push(f.url()); });
  page.on('popup', p => popups.push(p.url()));

  await page.goto(base + '/', { waitUntil: 'load' });
  await page.waitForTimeout(3000); // janela em que o script antigo disparava o intent

  // Nada automático, nada de deep link.
  const html = fs.readFileSync(FILE, 'utf8');
  check(!/intent:\/\//i.test(html), 'nenhum intent:// no HTML');
  const scripts = await page.$$eval('script', ss => ss.map(s => s.textContent).join('\n'));
  check(!/intent:|android-app:|location\.(href|replace|assign)\s*=?|window\.open\(/i.test(scripts), 'nenhum script redireciona, abre janela ou monta intent');
  const hrefs = await page.$$eval('a[href]', as => as.map(a => a.href));
  const ruins = hrefs.filter(h => !/^https:\/\//.test(h));
  check(ruins.length === 0, 'todos os links são https comuns' + (ruins.length ? ' → ' + ruins.join(', ') : ''));
  check(navs.length === 1 && page.url().startsWith(base), 'nenhuma navegação automática ao carregar');
  check(externos.length === 0, 'nenhuma requisição externa automática' + (externos.length ? ' → ' + externos.join(', ') : ''));
  check(dialogos.length === 0 && popups.length === 0, 'nenhum diálogo/popup automático');
  check(!/play store/i.test(await page.textContent('body')), 'nenhuma menção a "Play Store"');

  // Um único botão de app, sem duplicados.
  const appsVisiveis = await page.$$eval('a[href]', as => as.filter(a => a.offsetParent !== null || getComputedStyle(a).position === 'fixed').map(a => a.href));
  const caminhosApp = appsVisiveis.filter(ehApp);
  check(caminhosApp.length === 1, `um único botão de app visível (${caminhosApp.length})`);
  check(!(await page.locator('#abrir-app, #baixar-android, .android').count()), 'sem "Abrir app grátis" fixo e sem card "Baixar app Android"');
  const texto = await page.textContent('body');
  check(!/Abrir app grátis|Baixar app Android/.test(texto), 'textos dos botões duplicados não aparecem');
  for (const h of OUTROS) check(hrefs.includes(h), 'link mantido: ' + h);
  check(hrefs.filter(h => !ehApp(h)).length === OUTROS.length, `nenhum outro link novo (${hrefs.filter(h => !ehApp(h)).length} = ${OUTROS.length})`);

  // Selos/badges: nenhum; nada sobreposto, cortado ou vazando.
  check(!(await page.locator('.selo').count()), 'nenhum selo/badge nos cards');
  const layout = await page.$$eval('.card', cs => cs.filter(c => c.offsetParent !== null).map(c => {
    const r = c.getBoundingClientRect();
    const linhas = el => { if (!el) return []; const rg = document.createRange(); rg.selectNodeContents(el); return [...rg.getClientRects()].filter(x => x.width > 1); };
    const textos = [...c.querySelectorAll('.titulo, .desc')].filter(e => e.offsetParent !== null).flatMap(linhas);
    const blocos = ['.icone', '.seta'].map(s => c.querySelector(s)).filter(Boolean).map(e => e.getBoundingClientRect());
    const ov = (a, b) => !(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5);
    const sobre = textos.some(t => blocos.some(b => ov(t, b))) || (blocos.length === 2 && ov(blocos[0], blocos[1]));
    const dentro = [...textos, ...blocos].every(p => p.left >= r.left - 0.5 && p.right <= r.right + 0.5 && p.top >= r.top - 0.5 && p.bottom <= r.bottom + 0.5);
    return { t: (c.querySelector('.titulo') || c).textContent.trim().slice(0, 30), sobre, dentro };
  }));
  const ruimLayout = layout.filter(l => l.sobre || !l.dentro);
  check(ruimLayout.length === 0, `texto não encosta em ícone/seta e nada vaza do card (${layout.length} cards)` + (ruimLayout.length ? ' → ' + ruimLayout.map(l => l.t).join(' | ') : ''));
  const vw = await page.evaluate(() => innerWidth);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sem rolagem horizontal em ${vw}px`);

  // Botão do app: visível na primeira tela, grande, destino certo por sistema.
  const app = page.locator('#app');
  const vh = await page.evaluate(() => innerHeight);
  const bb = await app.boundingBox();
  check(bb && bb.y >= 0 && bb.y + bb.height <= vh, `botão do app inteiro na primeira tela (${Math.round(bb.y)}–${Math.round(bb.y + bb.height)} de ${vh}px)`);
  check(bb.height >= 72, `alvo de toque grande (${Math.round(bb.width)}×${Math.round(bb.height)}px)`);
  check(!(await app.getAttribute('target')), 'botão do app na mesma aba (sem target)');
  check((await app.locator('.titulo').textContent()).trim() === 'App Quiz Grátis', 'título "App Quiz Grátis"');
  const desc = (await app.locator('.desc:visible').allTextContents()).map(t => t.trim());
  const hrefApp = new URL(await app.getAttribute('href'));

  if (cen.so === 'android') {
    check(desc.length === 1 && desc[0] === 'Baixe o app para Android · 1,0 MB · Android 7.0+', 'apoio Android: ' + desc.join(' / '));
    check(hrefApp.origin + hrefApp.pathname === INSTALAR && utmOk(hrefApp, 'baixar_android'), 'destino Android → ' + hrefApp.href);
    const r = await clicarENavegar(page, '#app', externos, INSTALAR);
    check(r.reqs.length === 1 && r.reqs[0] === hrefApp.href, 'clique: uma requisição, direto em instalar.html com UTM');
  } else if (cen.so === 'ios') {
    check(desc.length === 1 && /iPhone/.test(desc[0]) && /Tela de Início/.test(desc[0]), 'apoio iPhone: ' + desc.join(' / '));
    check(!(await page.locator('#passos-ios').isVisible()), 'passos do iPhone fechados antes do clique');
    const antes = externos.length, urlAntes = page.url();
    await page.click('#app');
    await page.waitForTimeout(600);
    check(externos.length === antes && page.url() === urlAntes, 'clique: não sai da página nem baixa APK');
    check(await page.locator('#passos-ios').isVisible(), 'clique: mostra os passos da Tela de Início');
    check(/Adicionar à Tela de Início/.test(await page.textContent('#passos-ios')) && /Abrir no navegador externo/.test(await page.textContent('#passos-ios')), 'passos citam Safari/navegador externo e Adicionar à Tela de Início');
    check((await page.getAttribute('#app', 'aria-expanded')) === 'true', 'aria-expanded=true');
    const b2 = await page.locator('#abrir-ios').boundingBox();
    check(b2 && b2.y + b2.height <= vh && b2.height >= 44, `"Abrir o app" visível após o clique (${Math.round(b2.y)}–${Math.round(b2.y + b2.height)} de ${vh}px)`);
    const r = await clicarENavegar(page, '#abrir-ios', externos, QUIZ);
    check(r.reqs.length === 1 && r.url.origin + r.url.pathname === QUIZ && utmOk(r.url, 'card_quiz'), '"Abrir o app": uma requisição, direto ao quiz com UTM → ' + r.url.href);
  } else {
    check(desc.length === 1 && /2 questões sem cadastro/.test(desc[0]), 'apoio computador: ' + desc.join(' / '));
    check(hrefApp.origin + hrefApp.pathname === QUIZ && utmOk(hrefApp, 'card_quiz'), 'destino computador → ' + hrefApp.href);
    const r = await clicarENavegar(page, '#app', externos, QUIZ);
    check(r.reqs.length === 1 && r.reqs[0] === hrefApp.href, 'clique: uma requisição, direto ao quiz com UTM');
  }
  check(dialogos.length === 0 && popups.length === 0, 'nenhum diálogo/popup no clique');

  // Origem vinda de anúncio (utm_* na URL da lista) é repassada ao destino do app.
  await page.goto(base + '/?utm_source=meta_ads&utm_medium=paid&utm_campaign=teste', { waitUntil: 'load' });
  const alvo = cen.so === 'ios' ? '#abrir-ios' : '#app';
  const d2 = new URL(await page.getAttribute(alvo, 'href'));
  check(d2.searchParams.get('utm_source') === 'meta_ads' && d2.searchParams.get('utm_medium') === 'paid' && d2.searchParams.get('utm_campaign') === 'teste',
    'UTM de entrada (anúncio) repassada: ' + d2.origin + d2.pathname + d2.search);

  await browser.close();
}

(async () => {
  console.log('Arquivo testado: ' + FILE);
  const srv = await servidor();
  const base = 'http://127.0.0.1:' + srv.address().port;
  for (const cen of CENARIOS) {
    try { await rodar(cen, base); } catch (e) { falhas++; console.log('  ✗ erro: ' + e.message.split('\n')[0]); }
  }
  srv.close();
  console.log(`\nResultado: ${ok} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
})();
