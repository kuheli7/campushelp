// PowerShell: $env:NODE_PATH="K:/Christ Hackathon/Paytm build for india/demo-video/node_modules"
// node scripts/measure-load.cjs [--profile]   (against vite preview on port 4301)
const { chromium } = require('playwright')

function observe() {
  const data = window.loadMetrics = { tasks: [] }
  const collect = entries => {
    for (const { startTime, duration } of entries) data.tasks.push([Math.round(startTime), duration])
  }
  const observer = new PerformanceObserver(list => collect(list.getEntries()))
  observer.observe({ type: 'longtask', buffered: true })
  window.finishMeasurement = () => {
    collect(observer.takeRecords())
    return data
  }
  // A transferred canvas draws in the worker, beyond the reach of the WebGL hooks below.
  new PerformanceObserver(list => {
    const entry = list.getEntriesByName('campus:first-frame')[0]
    if (entry) data.frame = Math.round(entry.startTime)
  }).observe({ type: 'mark', buffered: true })
  document.addEventListener('click', event => {
    if (event.isTrusted && event.target.closest('button')?.textContent.includes('Carry my bag to class')) {
      data.clicked = Math.round(performance.now())
    }
  }, true)

  // For the original main-thread renderer, ignore sky and shadow passes.
  // Insert a fence after the first on-screen render and poll without blocking.
  const proto = WebGL2RenderingContext.prototype
  const methods = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']
  const originals = new Map(methods.map(key => [key, proto[key]]))
  const offscreen = new WeakMap()
  const bind = proto.bindFramebuffer
  proto.bindFramebuffer = function (target, buffer) {
    if (target !== this.READ_FRAMEBUFFER) offscreen.set(this, !!buffer)
    return bind.call(this, target, buffer)
  }
  for (const [key, draw] of originals) {
    proto[key] = function (...args) {
      const result = draw.apply(this, args)
      if (!offscreen.get(this) && this.canvas.isConnected) {
        proto.bindFramebuffer = bind
        for (const [name, original] of originals) proto[name] = original
        queueMicrotask(() => {
          const fence = this.fenceSync(this.SYNC_GPU_COMMANDS_COMPLETE, 0)
          this.flush()
          function finish(gl) {
            if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
              setTimeout(finish, 16, gl)
              return
            }
            gl.deleteSync(fence)
            data.frame = Math.round(performance.now())
          }
          setTimeout(finish, 0, this)
        })
      }
      return result
    }
  }
}

async function measure(browser, path, width, height) {
  const page = await browser.newPage({ viewport: { width, height } })
  page.setDefaultTimeout(120000)
  page.on('pageerror', error => console.error(error))
  page.on('console', message => {
    if (message.type() === 'error') console.error(message.text())
  })
  try {
    const cdp = process.argv.includes('--profile') && await page.context().newCDPSession(page)
    if (cdp) {
      await cdp.send('Profiler.enable')
      await cdp.send('Profiler.start')
    }
    await page.addInitScript(observe)
    await page.goto('http://127.0.0.1:4301' + path, { waitUntil: 'commit' })
    const button = page.getByRole('button', { name: /Carry my bag to class/i })
    await button.click()
    await page.waitForFunction(() => document.querySelector('textarea')?.value.includes('crutches'))
    await page.waitForFunction(() => window.loadMetrics.frame || document.querySelector('.map-note')?.textContent.includes('can’t'))
    if (!await page.evaluate(() => window.loadMetrics.frame && window.loadMetrics.clicked)) {
      throw new Error('Missing click or WebGL frame on ' + path)
    }
    await page.waitForTimeout(5000)
    const { clicked, frame, tasks } = await page.evaluate(() => window.finishMeasurement())
    console.log(JSON.stringify({
      path, width, height, clickMs: clicked, firstFrameMs: frame,
      totalBlockingMs: tasks.reduce((sum, [, duration]) => sum + Math.max(0, duration - 50), 0),
      longestAfterClickMs: Math.max(0, ...tasks.filter(([start]) => start >= clicked).map(([, d]) => d)),
      longTasksStartAndDurationMs: tasks,
    }))
    if (cdp) {
      const { profile } = await cdp.send('Profiler.stop')
      const name = require('node:path').join(require('node:os').tmpdir(), 'campus-' + width + '.cpuprofile')
      require('node:fs').writeFileSync(name, JSON.stringify(profile))
      console.log(name)
    }
  } finally {
    await page.close()
  }
}

async function main() {
  const browser = await chromium.launch()
  try {
    await measure(browser, '/', 1440, 900)
    await measure(browser, '/mobile.html', 390, 844)
  } finally {
    await browser.close()
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
