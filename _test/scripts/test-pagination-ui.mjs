/**
 * 加载更多 UI 自测（真实 Chrome CDP）：项目列表首屏 20 条、追加、查询重置、无更多时隐藏按钮。
 * 运行：node _test/scripts/test-pagination-ui.mjs（需先 npm run build）
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const SERVER = path.join(ROOT, 'server')
const REAL_DB = path.join(SERVER, 'data/chantion.db')
const TEST_DB = path.join(SERVER, 'data/chantion-pagination-ui-test.db')
const SHOT_DIR = path.join(ROOT, '_test/screenshots/ui-verify')
const BASE = 'http://127.0.0.1:3141'
const CDP_PORT = 9237
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const USER_DIR = path.join(os.tmpdir(), 'chantion-pagination-cdp-' + Date.now())
const require = createRequire(path.join(SERVER, 'app.js'))
const Database = require('better-sqlite3')

let pass = 0, fail = 0
function check(name, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + name) }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  →  ' + detail : '')) }
}
const sleep = ms => new Promise(r => setTimeout(r, ms))

let ws, seq = 0
const pending = new Map()
function cdp(method, params) {
  return new Promise(function (resolve, reject) {
    const id = ++seq
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params: params || {} }))
  })
}
function onMessage(evt) {
  const msg = JSON.parse(typeof evt.data === 'string' ? evt.data : String(evt.data))
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id); pending.delete(msg.id)
    if (msg.error) p.reject(new Error(JSON.stringify(msg.error)))
    else p.resolve(msg.result)
  }
}
async function evaluate(expression) {
  const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' :: ' + expression)
  return r.result && r.result.value
}
async function connectCDP() {
  let target
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/list')).json()
      target = list.find(t => t.type === 'page')
      if (target) break
    } catch (e) {}
    await sleep(200)
  }
  if (!target) throw new Error('CDP target 未就绪')
  ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
  ws.onmessage = onMessage
  await cdp('Page.enable'); await cdp('Runtime.enable')
}

const COUNT_VISIBLE_ROWS = `(function(){
  var t=Array.from(document.querySelectorAll('.table-wrap')).find(function(e){
    return e.offsetParent!==null && e.querySelector('.project-name-link') });
  return t ? t.querySelectorAll('tbody tr .project-name-link').length : 0;
})()`
const LOAD_MORE_TEXT = `(function(){
  var b=Array.from(document.querySelectorAll('.load-more-bar')).find(function(e){return e.offsetParent!==null});
  return b ? b.innerText.trim() : '';
})()`
const CLICK_VISIBLE_BTN = label => `(function(){
  var b=Array.from(document.querySelectorAll('button')).find(function(x){
    return x.offsetParent!==null && x.textContent.trim()===${JSON.stringify(label)} });
  if(b) b.click(); return !!b;
})()`
async function waitUntil(expr, predicate, timeout = 8000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { if (predicate(await evaluate(expr))) return true } catch (e) {}
    await sleep(100)
  }
  return false
}

async function main() {
  ;[TEST_DB, TEST_DB + '-wal', TEST_DB + '-shm'].forEach(f => { try { fs.unlinkSync(f) } catch (e) {} })
  const src = new Database(REAL_DB, { readonly: true }); await src.backup(TEST_DB); src.close()
  const server = spawn(process.execPath, [path.join(SERVER, 'app.js')], {
    cwd: SERVER,
    env: Object.assign({}, process.env, { DB_PATH: TEST_DB, PORT: '3141', HOST: '127.0.0.1' }),
    stdio: ['ignore', 'pipe', 'pipe']
  })
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + USER_DIR,
    '--window-size=1440,900', 'about:blank'
  ], { stdio: ['ignore', 'pipe', 'pipe'] })

  try {
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(BASE + '/api/projects')).ok) break } catch (e) {}
      await sleep(100)
    }
    await connectCDP()
    await cdp('Page.navigate', { url: BASE + '/' })
    await waitUntil("document.readyState==='complete' && !!document.querySelector('.nav-item')", Boolean)
    await evaluate("(function(){var n=Array.from(document.querySelectorAll('.nav-item')).find(x=>x.textContent.indexOf('项目列表')>=0);if(n)n.click()})()")
    await waitUntil(COUNT_VISIBLE_ROWS, n => n > 0)

    const firstRows = await evaluate(COUNT_VISIBLE_ROWS)
    const firstText = await evaluate(LOAD_MORE_TEXT)
    check('首屏最多 20 条', firstRows <= 20 && firstRows > 0, String(firstRows))
    check('加载更多按钮可见且显示计数', /加载更多/.test(firstText) && /已显示 \d+ \/ 共 \d+ 条/.test(firstText), firstText)

    await evaluate(CLICK_VISIBLE_BTN('加载更多'))
    await waitUntil(COUNT_VISIBLE_ROWS, n => n > firstRows)
    const afterOne = await evaluate(COUNT_VISIBLE_ROWS)
    check('点击后追加到 40 条', afterOne === Math.min(40, 140), String(afterOne))

    await evaluate(CLICK_VISIBLE_BTN('加载更多'))
    await waitUntil(COUNT_VISIBLE_ROWS, n => n > afterOne)
    const afterTwo = await evaluate(COUNT_VISIBLE_ROWS)
    check('再次点击继续追加', afterTwo > afterOne, afterOne + ' -> ' + afterTwo)

    await evaluate(CLICK_VISIBLE_BTN('恢复'))
    await waitUntil(COUNT_VISIBLE_ROWS, n => n <= 20 && n > 0)
    const afterReset = await evaluate(COUNT_VISIBLE_ROWS)
    check('恢复条件后重置回 20 条', afterReset <= 20, String(afterReset))

    await evaluate(`(function(){
      var i=Array.from(document.querySelectorAll('input')).find(function(x){
        return x.offsetParent!==null && (x.placeholder||'').indexOf('输入名称关键字')>=0 });
      if(!i) return false;
      i.value='不存在的测试项目XYZ'; i.dispatchEvent(new Event('input',{bubbles:true}));`
      + `return true;})()`)
    await evaluate(CLICK_VISIBLE_BTN('查询'))
    await waitUntil(LOAD_MORE_TEXT, t => t === '')
    check('无更多数据时按钮隐藏', (await evaluate(LOAD_MORE_TEXT)) === '', await evaluate(LOAD_MORE_TEXT))

    await evaluate(CLICK_VISIBLE_BTN('恢复'))
    await waitUntil(LOAD_MORE_TEXT, t => /加载更多/.test(t))
    await evaluate("(function(){var c=document.querySelector('#content');if(c)c.scrollTop=c.scrollHeight})()")
    await sleep(250)
    fs.mkdirSync(SHOT_DIR, { recursive: true })
    const shot = await cdp('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(path.join(SHOT_DIR, 'pagination-project-list.png'), Buffer.from(shot.data, 'base64'))
    check('截图已保存', fs.existsSync(path.join(SHOT_DIR, 'pagination-project-list.png')))
  } finally {
    chrome.kill()
    server.kill()
  }
  console.log('\n分页 UI 自测：' + pass + ' 通过，' + fail + ' 失败')
  if (fail) process.exitCode = 1
}

main().catch(function (e) { console.error(e); process.exitCode = 1 })
