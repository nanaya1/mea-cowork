import { chromium } from '@playwright/test'
const url = 'file:///Users/nanaya/Documents/xuelangyun/cherry-studio-ent/MEA-Cowork-工业专家.html'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const sels = ['.taskpage.homePage','.homeHero h1','.homeComposer','.homeInput','.homeInput textarea','.homeComposerFoot','.homeRecommendations','.homeRecommendations h3','.homeRecSub','.homeRecommendations .link','.homeEngineerList','.homeRecommendList','.homeEngineer','.homeEngineerCopy','.homeUse','.homeRecommendCard','.homeRecommendCard .row','.homeRecommendCard p','.homeRecommendFoot']
const measure = (page) => page.evaluate((sels) => {
  const out = {}
  for (const sel of sels) {
    const el = document.querySelector(sel)
    if (!el) { out[sel] = null; continue }
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el)
    out[sel] = { h: +r.height.toFixed(1), w: +r.width.toFixed(1), pt: cs.paddingTop, pb: cs.paddingBottom, pl: cs.paddingLeft, pr: cs.paddingRight, mt: cs.marginTop, mb: cs.marginBottom, gap: cs.gap, fs: cs.fontSize, lh: cs.lineHeight, br: cs.borderRadius }
  }
  const q = (s) => document.querySelector(s)
  const gapBetween = (a, b) => q(a) && q(b) ? +(q(b).getBoundingClientRect().top - q(a).getBoundingClientRect().bottom).toFixed(1) : null
  out._gaps = {
    pagePt: getComputedStyle(q('.taskpage.homePage')).paddingTop, pageGap: getComputedStyle(q('.taskpage.homePage')).gap, pagePb: getComputedStyle(q('.taskpage.homePage')).paddingBottom,
    h1ToComposer: gapBetween('.homeHero h1', '.homeComposer'),
    composerToRecs: gapBetween('.homeComposer', '.homeRecommendations'),
    recsTopToH3: gapBetween('.homeRecommendations', '.homeRecommendations h3'),
    h3ToList: gapBetween('.homeRecommendations h3', '.homeEngineerList') ?? gapBetween('.homeRecommendations h3', '.homeRecommendList'),
    h3ToCards: gapBetween('.homeRecommendations h3', '.homeEngineer') ?? gapBetween('.homeRecommendations h3', '.homeRecommendCard'),
    cards: document.querySelectorAll('.homeEngineer, .homeRecommendCard').length,
    cardGap: (() => { const c = [...document.querySelectorAll('.homeEngineer, .homeRecommendCard')]; return c[1] ? +(c[1].getBoundingClientRect().left - c[0].getBoundingClientRect().right).toFixed(1) : null })(),
    recsBottom: q('.homeRecommendations') ? +q('.homeRecommendations').getBoundingClientRect().bottom.toFixed(1) : null,
    viewport: innerHeight, canvasClientH: q('.canvas')?.clientHeight, scrollable: q('.canvas')?.scrollHeight > q('.canvas')?.clientHeight
  }
  return out
}, sels)
const compact = (o) => Object.fromEntries(Object.entries(o).map(([k,v]) => [k, v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([,x]) => x !== null && x !== '0px' && x !== 0 && x !== 'normal' && x !== '0.0')) : v]))

async function recruitOne(page) {
  await page.click('[data-a="manageMine:e"]'); await page.waitForTimeout(300)
  await page.click('[data-a="manageMarket:e"]'); await page.waitForTimeout(300)
  const btn = page.locator('[data-a^="installX:"]').first()
  if (!(await btn.count())) { console.log('  (no installX button on market)'); return false }
  await btn.click(); await page.waitForTimeout(300)
  const confirm = page.locator('[data-a^="confirmInstall"], [data-a="installX"]').filter({ hasNotText: '招募' }).first()
  const c2 = page.locator('.dialog [data-a^="confirmInstall"], .shade [data-a^="confirmInstall"]').first()
  if (await c2.count()) { await c2.click(); await page.waitForTimeout(300) } else { console.log('  (no confirm button found)', await page.evaluate(()=>[...document.querySelectorAll('.dialog [data-a], .shade [data-a]')].map(e=>e.dataset.a).slice(0,10))) }
  const close = page.locator('.dialog [data-a="hide"], .dialog [data-a="close"], .dialog [data-a="done"], .shade [data-a="hide"]').first()
  if (await close.count()) { await close.click().catch(()=>{}); await page.waitForTimeout(200) }
  await page.click('[data-a="newtask"]'); await page.waitForTimeout(400)
  return true
}
async function removeOne(page) {
  const card = page.locator('.homeEngineer[data-a^="openX:"]').first()
  if (!(await card.count())) return false
  await card.click(); await page.waitForTimeout(300)
  const drop = page.locator('[data-a^="dropX:"]').first()
  if (await drop.count()) { await drop.click(); await page.waitForTimeout(200) }
  const confirm = page.locator('[data-a="confirm"], [data-a="confirmDrop"], .confirm [data-a]').first()
  if (await confirm.count()) { await confirm.click().catch(()=>{}); await page.waitForTimeout(300) }
  const close = page.locator('.dialog [data-a="hide"], .dialog [data-a="close"], .dialog [data-a="done"], .shade [data-a="hide"]').first()
  if (await close.count()) { await close.click().catch(()=>{}); await page.waitForTimeout(200) }
  return true
}

for (const vh of [900, 768]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: vh } })
  await page.goto(url); await page.waitForTimeout(600)
  const dump = async (label) => { const m = await measure(page); console.log(`\n===== ${vh}px high | ${label} | section=${await page.evaluate(()=>document.querySelector('.homeRecommendations')?.dataset.anchor)} =====`); console.log(JSON.stringify(compact(m))) }
  await dump('fresh')
  await page.screenshot({ path: `/tmp/mea-proto/fresh-${vh}.png` })
  for (let n = 2; n <= 3; n++) { if (!(await recruitOne(page))) break; await dump(`recruit → ${n}`); await page.screenshot({ path: `/tmp/mea-proto/common${n}-${vh}.png` }) }
  for (let n = 1; n <= 3; n++) { if (!(await removeOne(page))) break; const c = await page.evaluate(()=>document.querySelectorAll('.homeEngineer').length); if (c === 0) { await dump('all removed → recommended'); await page.screenshot({ path: `/tmp/mea-proto/rec-${vh}.png` }); break } else await dump(`removed → ${c}`) }
  await page.close()
}
await browser.close()
