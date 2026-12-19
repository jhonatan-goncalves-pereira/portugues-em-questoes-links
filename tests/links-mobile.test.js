/* Teste mobile/in-app da página de links.
   Uso: node tests/links-mobile.test.js [caminho/do/index.html]
   Garante: nenhum intent:// / scheme customizado, nenhum redirecionamento ou
   diálogo automático, "Abrir app grátis" indo direto ao quiz https com UTM,
   "Baixar app Android" indo a instalar.html (escondido no iPhone) e a primeira tela preservada. */
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.resolve(process.argv[2] || path.join(ROOT, 'index.html'));
const QUIZ = 'https://portugues-em-questoes-site.vercel.app/quiz.html';
const UTM_PADRAO = { utm_source: 'instagram', utm_medium: 'link_bio' };
const INSTALAR = 'https://portugues-em-questoes-site.vercel.app/instalar.html';

const UA = {
  igAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A.240305.019; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.6367.82 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android (34/14; 420dpi; 1080x2400; Google/google; Pixel 8; shiba; shiba; pt_BR; 597306160)',
  igIOS: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.29.91 (iPhone15,2; iOS 17_5; pt_BR; pt; scale=3.00; 1179x2556; 598326520)',
};
const CENARIOS = [
  { nome: 'Instagram in-app Android', ios: false, ctx: { ...devices['Pixel 7'], userAgent: UA.igAndroid } },
  { nome: 'Instagram in-app iOS', ios: true, ctx: { ...devices['iPhone 14'], userAgent: UA.igIOS } },
  { nome: 'Chrome Android', ios: false, ctx: devices['Pixel 7'] },
  { nome: 'Chrome Android tela pequena', ios: false, ctx: devices['Galaxy S9+'] },
  { nome: 'Safari iOS', ios: true, ctx: devices['iPhone 14'] },
  { nome: 'Safari iOS tela pequena', ios: true, ctx: devices['iPhone SE'] },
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

let falhas = 0, ok = 0;
function check(cond, msg) { if (cond) { ok++; console.log('  ✓ ' + msg); } else { falhas++; console.log('  ✗ ' + msg); } }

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

async function rodar(browserType, cen, base) {
  console.log(`\n▶ ${cen.nome}`);
  const browser = await browserType.launch();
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

  const html = fs.readFileSync(FILE, 'utf8');
  check(!/intent:\/\//i.test(html), 'nenhum intent:// no HTML');
  const scripts = await page.$$eval('script', ss => ss.map(s => s.textContent).join('\n'));
  check(!/intent:|android-app:|location\.(href|replace|assign)\s*=?|window\.open\(/i.test(scripts), 'nenhum script redireciona, abre janela ou monta intent');
  const hrefs = await page.$$eval('a[href]', as => as.map(a => a.href));
  const ruins = hrefs.filter(h => !/^https:\/\//.test(h));
  check(ruins.length === 0, 'todos os links são https comuns' + (ruins.length ? ' → ' + ruins.join(', ') : ''));
  check(navs.length === 1 && page.url().startsWith(base), 'nenhuma navegação automática ao carregar' + (navs.length > 1 ? ' → ' + navs.slice(1).join(', ') : ''));
  check(externos.length === 0, 'nenhuma requisição externa automática' + (externos.length ? ' → ' + externos.join(', ') : ''));
  check(dialogos.length === 0 && popups.length === 0, 'nenhum diálogo/popup automático');
  check(!(await page.locator('text=Abrindo no app instalado').count()), 'sem faixa "Abrindo no app instalado"');

  check(!/play store/i.test(html) && !/play store/i.test(await page.textContent('body')), 'nenhuma menção a "Play Store" na página');
  for (const h of OUTROS) check(hrefs.includes(h), 'link mantido: ' + h);

  // Botões do quiz apontam para o quiz https com UTM padrão.
  for (const sel of ['#abrir-app', 'a.card.destaque']) {
    const u = new URL(await page.getAttribute(sel, 'href'));
    check(u.origin + u.pathname === QUIZ && u.searchParams.get('utm_source') === UTM_PADRAO.utm_source && u.searchParams.get('utm_medium') === UTM_PADRAO.utm_medium,
      `${sel} → ${u.href}`);
    check(!(await page.getAttribute(sel, 'target')), `${sel} abre na mesma aba (sem target)`);
  }
  check(/Abrir app grátis/.test(await page.textContent('#abrir-app')), 'botão fixo diz "Abrir app grátis"');

  // Primeira tela: botão fixo inteiro na tela e card do quiz começando acima dele.
  const vh = await page.evaluate(() => innerHeight);
  const fixo = await page.locator('#abrir-app').boundingBox();
  const quiz = await page.locator('a.card.destaque').boundingBox();
  check(fixo && fixo.y >= 0 && fixo.y + fixo.height <= vh, `"Abrir app grátis" inteiro na primeira tela (${Math.round(fixo.y)}–${Math.round(fixo.y + fixo.height)} de ${vh}px)`);
  // O card Android/dica iPhone não pode mover o fixo nem o quiz (medido com e sem eles).
  const semNovo = await page.evaluate(() => {
    const els = [document.getElementById('baixar-android'), document.getElementById('dica-ios')];
    const antes = els.map(e => e.style.cssText); els.forEach(e => { e.style.cssText = 'display:none!important'; });
    const r = { q: document.querySelector('a.card.destaque').getBoundingClientRect().top, f: document.getElementById('abrir-app').getBoundingClientRect().top };
    els.forEach((e, i) => { e.style.cssText = antes[i]; }); return r;
  });
  check(Math.abs(semNovo.q - quiz.y) < 1 && Math.abs(semNovo.f - fixo.y) < 1, `botão novo não desloca quiz nem botão fixo (quiz ${Math.round(quiz.y)}px, igual sem ele)`);
  if (vh >= 600) check(quiz.y + 60 <= fixo.y, `card do quiz aparece na primeira tela (topo ${Math.round(quiz.y)}px)`);
  check(hrefs.length === OUTROS.length + 3, `total de links = ${OUTROS.length} antigos + 2 do quiz + 1 Android (${hrefs.length})`);

  const android = page.locator('#baixar-android');
  const dica = page.locator('#dica-ios');
  const ua = new URL(await android.getAttribute('href'));
  check(ua.origin + ua.pathname === INSTALAR && ua.searchParams.get('utm_source') === 'instagram' && ua.searchParams.get('utm_medium') === 'link_bio' && ua.searchParams.get('utm_content') === 'baixar_android',
    'botão Android → ' + ua.href);
  check(!(await android.getAttribute('target')), 'botão Android na mesma aba (sem target)');
  if (cen.ios) {
    check(!(await android.isVisible()), 'iPhone: botão de APK escondido');
    check(await dica.isVisible(), 'iPhone: dica "Adicionar à Tela de Início" visível');
  } else {
    check(await android.isVisible() && !(await dica.isVisible()), 'Android: botão visível e sem dica de iPhone');
    const bb = await android.boundingBox();
    check(bb.height >= 72 && bb.width >= 0.8 * cen.ctx.viewport.width, `Android: alvo de toque grande (${Math.round(bb.width)}×${Math.round(bb.height)}px)`);
    check((await android.locator('.titulo').textContent()).trim() === 'Baixar app Android' && (await android.locator('.desc').textContent()).trim() === '1,0 MB · Android 7.0+', 'Android: copy "Baixar app Android · 1,0 MB · Android 7.0+"');
    const a0 = externos.length;
    await Promise.all([page.waitForURL(u => u.href.startsWith(INSTALAR), { timeout: 5000 }), android.click()]);
    check(externos.length - a0 === 1 && externos[a0] === ua.href && page.url() === ua.href, 'clique em "Baixar app Android": uma requisição, direto em instalar.html com UTM');
    check(dialogos.length === 0 && popups.length === 0, 'nenhum diálogo/popup no clique Android');
    await page.goto(base + '/', { waitUntil: 'load' });
  }

  // Clique real no botão fixo: navega direto para o quiz, sem diálogo/interstitial.
  const antes = externos.length;
  await Promise.all([page.waitForURL(u => u.href.startsWith(QUIZ), { timeout: 5000 }), page.click('#abrir-app')]);
  const destino = new URL(page.url());
  check(destino.origin + destino.pathname === QUIZ, 'clique em "Abrir app grátis" chega em ' + destino.href);
  check(destino.searchParams.get('utm_source') === 'instagram' && destino.searchParams.get('utm_medium') === 'link_bio', 'UTM preservada no destino');
  check(externos.length - antes === 1 && externos[antes].startsWith(QUIZ), 'uma única requisição, direto ao quiz (sem página intermediária)');
  check(dialogos.length === 0 && popups.length === 0, 'nenhum diálogo/popup no clique');

  // Origem vinda de anúncio (utm_* na URL da lista) é repassada ao quiz.
  await page.goto(base + '/?utm_source=meta_ads&utm_medium=paid&utm_campaign=teste', { waitUntil: 'load' });
  await Promise.all([page.waitForURL(u => u.href.startsWith(QUIZ), { timeout: 5000 }), page.click('a.card.destaque')]);
  const d2 = new URL(page.url());
  check(d2.searchParams.get('utm_source') === 'meta_ads' && d2.searchParams.get('utm_medium') === 'paid' && d2.searchParams.get('utm_campaign') === 'teste',
    'UTM de entrada (anúncio) repassada: ' + d2.search);
  const ua2 = new URL(await page.goBack().then(() => page.getAttribute('#baixar-android', 'href')));
  check(ua2.searchParams.get('utm_source') === 'meta_ads' && ua2.searchParams.get('utm_campaign') === 'teste' && ua2.searchParams.get('utm_content') === 'baixar_android',
    'UTM de entrada repassada ao botão Android: ' + ua2.search);

  await browser.close();
}

(async () => {
  console.log('Arquivo testado: ' + FILE);
  const srv = await servidor();
  const base = 'http://127.0.0.1:' + srv.address().port;
  for (const cen of CENARIOS) {
    try { await rodar(chromium, cen, base); } catch (e) { falhas++; console.log('  ✗ erro: ' + e.message.split('\n')[0]); }
  }
  srv.close();
  console.log(`\nResultado: ${ok} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
})();
