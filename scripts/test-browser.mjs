import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.RADAR_PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({executablePath:process.env.RADAR_EDGE,headless:true});
const base = process.env.RADAR_PREVIEW || 'http://127.0.0.1:4173/';
const bad = [];
const context = await browser.newContext({viewport:{width:1440,height:1000}});
const page = await context.newPage();
const track = p => p.on('pageerror',error=>bad.push(error.message));
track(page);
const reports = new URL('../reports/',import.meta.url);
await mkdir(reports,{recursive:true});
const wait = (p,selector) => p.locator(selector).first().waitFor();
async function screenshot(p,name) {
  const {fileURLToPath}=await import('node:url');
  await p.screenshot({path:fileURLToPath(new URL(name,reports)),fullPage:true});
}
try {
  await page.goto(base);
  await wait(page,'.hero');
  assert.match(await page.locator('h1').innerText(),/Hamburger Mineralien/);
  assert.equal(await page.locator('html').getAttribute('lang'),'es');

  const restricted = await browser.newPage();
  track(restricted);
  const backgroundReads = [];
  await restricted.addInitScript(() => {
    Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Storage blocked','SecurityError');}});
  });
  await restricted.route(/\/(?:config\.json|data\/weekly\.json)(?:\?|$)/,async route=>{
    backgroundReads.push(route.request().url());
    await route.abort();
  });
  await restricted.goto(base);
  await wait(restricted,'.hero');
  await restricted.getByLabel('Idioma').selectOption('en');
  await restricted.getByRole('link',{name:'Open map',exact:false}).waitFor();
  assert.deepEqual(backgroundReads,[]);

  const broken = await browser.newPage();
  await broken.route(/\/i18n\.mjs(?:\?|$)/,route=>route.abort());
  await broken.goto(base);
  await broken.getByRole('button',{name:'Recargar el radar',exact:true}).waitFor();
  assert.match(await broken.locator('main').innerText(),/No se pudo iniciar el radar/);
  await page.getByLabel('Idioma').selectOption('en');
  await page.getByRole('link',{name:'Open map',exact:false}).waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  await page.reload();
  await page.getByRole('link',{name:'Open map',exact:false}).waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  await page.getByLabel('Language',{exact:true}).selectOption('de');
  await page.getByRole('link',{name:'Karte öffnen',exact:false}).waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'),'de');
  assert.equal(await page.locator('.hero img').evaluate(img=>img.complete&&img.naturalWidth>0),true);
  await screenshot(page,'desktop.png');
  await page.getByLabel('Sprache',{exact:true}).selectOption('es');
  assert.equal(await page.locator('html').getAttribute('lang'),'es');
  await page.getByRole('link',{name:'Excursiones y calendario'}).click();
  await page.locator('#query').fill('hamburg geologisch');
  assert.equal(await page.locator('#results article').count(),1);
  await page.getByRole('button',{name:'Ver ficha'}).click();
  assert.match(await page.locator('dialog').innerText(),/2027-06-27/);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog').isVisible(),false);
  for (const suffix of ['CSV','XLSX','JSON']) {
    const [download] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Exportar '+suffix}).click()]);
    assert.match(download.suggestedFilename(),new RegExp('radar-trips\\.'+suffix.toLowerCase()+'$'));
  }
  await page.getByRole('link',{name:'Mapa y yacimientos'}).first().click();
  await wait(page,'#map-results article');
  const count = await page.locator('#map-results article').count();
  await page.getByRole('checkbox',{name:'Museos y colecciones'}).uncheck();
  assert.equal(await page.locator('#map-results article').count(),count-2);
  await page.getByRole('checkbox',{name:'Museos y colecciones'}).check();
  await page.getByRole('button',{name:'Cargar OpenStreetMap'}).click();
  await wait(page,'.leaflet-marker-icon');
  await page.locator('.leaflet-tile-loaded').first().waitFor({timeout:20000});
  assert.equal(await page.locator('.leaflet-marker-icon').count(),count);
  assert.match(await page.locator('.leaflet-control-attribution').innerText(),/OpenStreetMap/);
  await page.locator('.leaflet-marker-icon[title="Liether Kalkgrube"]').click();
  await wait(page,'.leaflet-popup-content');
  await page.locator('.leaflet-popup-content').getByRole('button',{name:'Ver ficha'}).click();
  assert.match(await page.locator('dialog').innerText(),/53\.721772.*9\.676985/s);
  await page.keyboard.press('Escape');
  await screenshot(page,'map.png');
  await page.getByRole('link',{name:'Radar de personas'}).click();
  await wait(page,'.notice');
  assert.match(await page.locator('.notice').innerText(),/aún no está configurada/);
  await page.reload();
  await wait(page,'h1');
  assert.equal(await page.locator('html').getAttribute('lang'),'es');

  const mobile = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  track(mobile);
  await mobile.goto(base);
  await wait(mobile,'.hero');
  await screenshot(mobile,'mobile.png');
  assert.equal(await mobile.locator('body').evaluate(body=>body.scrollWidth<=innerWidth),true);
  await mobile.locator('#nav-toggle').click();
  await mobile.getByRole('link',{name:'Museos y colecciones',exact:true}).click();
  await wait(mobile,'#results article');
  assert.equal(await mobile.locator('#navigation').isVisible(),false);

  const tablet = await browser.newPage({viewport:{width:768,height:1024},hasTouch:true});
  track(tablet);
  await tablet.goto(base);
  await wait(tablet,'.hero');
  assert.equal(await tablet.locator('body').evaluate(body=>body.scrollWidth<=innerWidth),true);
  assert.equal(await tablet.locator('#navigation').isVisible(),true);
  await screenshot(tablet,'tablet.png');

  const privatePage = await browser.newPage();
  track(privatePage);
  const responses = { people:[{id:'p-001',profile:{title:'Cuenta de prueba',identity:'confirmed',city:'Hamburg'}}], contacts:[] };
  const secret = 'fixture-token';
  await privatePage.route(/\/config\.json(?:\?|$)/,route=>route.fulfill({json:{supabaseUrl:'https://demo.supabase.co',supabasePublishableKey:'sb_publishable_sample'}}));
  await privatePage.route('https://demo.supabase.co/**',async route=>{
    const req = route.request(), url = new URL(req.url());
    const headers = {'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type,prefer','access-control-allow-methods':'GET,POST,DELETE,OPTIONS'};
    if (req.method()==='OPTIONS') { await route.fulfill({status:204,headers}); return; }
    if (url.pathname==='/auth/v1/token') {
      await route.fulfill({headers,json:{access_token:secret,refresh_token:'fixture-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'fixture-owner'}}});return;
    }
    assert.equal(req.headers().authorization,'Bearer '+secret);
    if (url.pathname.endsWith('/logout')) await route.fulfill({headers,status:204});
    else if (url.pathname.endsWith('/radar_is_member')) await route.fulfill({headers,json:true});
    else if (url.pathname.endsWith('/candidates')) await route.fulfill({headers,json:responses.people});
    else if (req.method()==='GET') await route.fulfill({headers,json:responses.contacts});
    else if (req.method()==='POST') {
      responses.contacts=[req.postDataJSON()];
      await route.fulfill({headers,status:204});
    } else await route.fulfill({headers,status:204});
  });
  await privatePage.goto(base+'#people');
  await wait(privatePage,'#login');
  await privatePage.getByLabel('Idioma',{exact:true}).selectOption('de');
  await privatePage.locator('[name=email]').fill('fixture@example.org');
  await privatePage.locator('[name=password]').fill('Fixture-only-Password');
  await privatePage.locator('#login button').click();
  await wait(privatePage,'#results article');
  await privatePage.getByRole('button',{name:'Details',exact:true}).click();
  assert.match(await privatePage.locator('dialog').innerText(),/Teilnahme/);
  await privatePage.locator('dialog a[href="#contacts/p-001"]').click();
  await wait(privatePage,'#contact');
  await privatePage.locator('[name=notes]').fill('Reunión de prueba');
  await privatePage.locator('#contact .primary').click();
  await privatePage.locator('#save-status').getByText('Gespeichert').waitFor();
  assert.equal(responses.contacts[0].notes,'Reunión de prueba');
  assert.equal(responses.contacts[0].owner_id,'fixture-owner');
  await privatePage.reload();
  await wait(privatePage,'#login');
  assert.equal(await privatePage.locator('#contact').count(),0);
  assert.deepEqual(bad,[]);
  console.log('Edge / Chromium: escritorio, tableta, móvil, español, alemán, búsqueda, fichas, 3 exportaciones, mapa Leaflet/OSM y flujo privado simulado OK.');
} finally { await browser.close(); }
