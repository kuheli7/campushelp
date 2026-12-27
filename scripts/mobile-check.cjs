// Run against vite preview on port 4302. Use --before to keep a baseline.
// PowerShell: $env:NODE_PATH="K:/Christ Hackathon/Paytm build for india/demo-video/node_modules"
const { chromium } = require('playwright')
const path = require('node:path')
const assert = require('node:assert/strict')
const output = process.env.MOBILE_SHOTS || path.join(require('node:os').tmpdir(), 'campushelp-mobile-shots')
const baseline = process.argv.includes('--before')

function audit() {
  const issues = []
  const body = document.querySelector('.sheet-body')
  if (document.documentElement.scrollWidth > innerWidth || body.scrollWidth > body.clientWidth)
    issues.push('horizontal scroll')
  const tabs = document.querySelector('.tabbar').getBoundingClientRect()
  if (Math.abs(tabs.bottom - innerHeight) > 1) issues.push('tabs shifted')
  if (body.getBoundingClientRect().bottom > tabs.top + 1)
    issues.push('sheet under tabs')
  if (body.parentElement.getBoundingClientRect().top < document.querySelector('.phone-top').getBoundingClientRect().bottom)
    issues.push('sheet over controls')
  const submit = body.querySelector('.details + .row .primary')
  if (submit && submit.getBoundingClientRect().bottom > tabs.top + 1) issues.push('submit below fold')
  for (const el of document.querySelectorAll('button, summary, select, textarea, input:not([type=checkbox],[type=radio]), .check, .segments label, .toggles label, .map-place, .ask-line')) {
    const { width, height } = el.getBoundingClientRect()
    if (!width) continue
    const name = el.className || el.textContent.slice(0, 24)
    if (!el.matches('.ask-line') && (width < 44 || height < 44))
      issues.push(name + ' ' + Math.round(width) + '×' + Math.round(height))
    if (el.scrollWidth > el.clientWidth + 1) issues.push(name + ' clipped')
  }
  return issues
}

async function walk(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true })
  const cdp = await page.context().newCDPSession(page)
  const errors = new Set()
  page.on('pageerror', error => { console.error(error); errors.add(error.message) })
  const button = name => page.getByRole('button', { name, exact: typeof name === 'string' })
  const tap = name => button(name).tap()
  const sheet = page.locator('.sheet')
  const handle = page.locator('.handle')
  const center = locator => locator.evaluate(el => el.scrollIntoView({ block: 'center' }))
  const shot = async (step, delay = 500) => {
    await page.waitForTimeout(delay)
    const name = (baseline ? 'before-' : '') + width + '-' + step
    await page.screenshot({ path: path.join(output, name + '.png'), timeout: 60000 })
    const issues = await page.evaluate(audit)
    console.log(name, issues.filter(issue => !errors.has(issue)).slice(0, 8).join(', '))
    issues.forEach(issue => errors.add(issue))
  }
  async function drag(distance, expected) {
    const box = await handle.boundingBox()
    const point = i => ({ x: width / 2, y: box.y + box.height / 2 + distance * i / 8 })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0)] })
    for (let i = 1; i <= 8; i++)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(i)] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await shot('drag-' + expected)
    const fraction = (await sheet.boundingBox()).height / height
    assert.ok(Math.abs(fraction - { high: .9, middle: .6, low: .2 }[expected]) < .05, expected)
  }
  await page.goto('http://127.0.0.1:4302/mobile.html', { waitUntil: 'commit' })
  await button('Carry my bag to class').waitFor({ timeout: 60000 })
  await tap('Pause')
  await page.locator('.map-place').first().waitFor({ state: 'attached', timeout: 60000 })
  await page.locator('.map-note').waitFor({ state: 'hidden', timeout: 60000 })
  await shot('ask', 1400)
  await drag(baseline ? -240 : -65, 'high')
  await drag(540, 'low')
  await drag(baseline ? -265 : -65, 'middle')
  await page.waitForTimeout(750)
  for (const [label, step] of [['I’m hurt', 'hurt'], ['Explain a topic to me', 'topic'], ['Find notes', 'find-notes'], ['Carry my bag to class', 'bag']]) {
    await tap(label)
    await page.locator('.details').waitFor()
    if (step === 'hurt') await page.locator('.safety').waitFor()
    await shot(step)
    await handle.tap()
    await shot(step + '-full')
    if (step === 'find-notes') {
      await tap('Search notes')
      await shot('notes-search')
      await tap('Ask')
    } else if (step !== 'bag') {
      await page.locator('#need').fill('')
      await handle.tap()
      await page.waitForTimeout(450)
    }
  }
  await tap('Find someone')
  await shot('search')
  await button(/can’t come/).waitFor()
  await shot('match')
  await handle.tap()
  await shot('match-full')
  await page.locator('summary').tap()
  await shot('reasons')
  await page.locator('summary').tap()
  await tap(/can’t come/)
  await page.locator('.notice').waitFor()
  await shot('recovery')
  if (process.argv.includes('--ask-only')) {
    if (errors.size && !baseline) process.exitCode = 1
    return page.close()
  }
  await tap('Restart the day')
  await tap('Help')
  await shot('help')
  await tap('Start helping')
  await tap('Pause')
  await shot('offer')
  await handle.tap()
  await shot('offer-full')
  // An injury goes to whoever can arrive first, so Dev's first offer may be the next ordinary request.
  if (!(await page.getByRole('button', { name: /I’ll help/ }).count())) {
    await tap('Skip to the next request')
    await shot('next-offer')
  }
  await tap(/I’ll help/)
  await shot('accepted')
  await tap('Fast forward')
  if (await page.getByRole('button', { name: 'Play', exact: true }).count()) await tap('Play')
  await page.locator('.record').waitFor({ timeout: 60000 })
  await tap('Pause')
  await shot('record')
  await tap('Notes')
  await shot('notes')
  await page.locator('input[type=search]').fill('')
  await tap(/Which SQL join/)
  await center(page.locator('.note-body'))
  await shot('preview')
  await tap(/Read it all/)
  await center(page.locator('.note-body'))
  await shot('bought')
  await tap('Share your own notes')
  await shot('share')
  await page.getByLabel('Title').fill('My revision notes')
  await page.locator('textarea').fill('Practise with a small example.')
  await page.locator('.check').tap()
  await shot('share-ready')
  await tap('Share notes')
  await button(/My revision notes/).waitFor()
  await shot('shared')
  await tap('Campus')
  await shot('campus')
  await page.locator('.map-place').filter({ hasText: 'Main Hall' }).tap()
  await page.locator('.place').waitFor()
  await shot('map-place', 1200)
  await tap('Back to the whole campus')
  await page.locator('.chips button').first().tap()
  await shot('place', 1200)
  await tap('Back to the whole campus')
  await center(page.locator('.check').first())
  await shot('paths')
  await tap('Proof')
  await shot('puzzle')
  for (const row of await page.locator('.picks').all()) {
    const pick = row.locator('button:not(.is-busy)').first()
    if (await pick.count()) await pick.tap()
  }
  await center(page.locator('.verdict'))
  await shot('picks')
  await tap('Compare with CampusHelp')
  await shot('verdict')
  await center(button('Run the comparison'))
  await tap('Run the comparison')
  await shot('replay', 100)
  await page.getByText('30 of 30 simulated days completed.').waitFor({ timeout: 120000 })
  await center(page.locator('.metric').first())
  await shot('results')
  await center(page.locator('.metric').last())
  await shot('metrics')
  await page.locator('.sheet-foot').scrollIntoViewIfNeeded()
  await shot('end')
  await page.close()
  if (errors.size && !baseline) process.exitCode = 1
}

async function main() {
  const browser = await chromium.launch({ channel: 'chromium' })
  try {
    await walk(browser, 390, 844)
    await walk(browser, 360, 780)
  } finally {
    await browser.close()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
