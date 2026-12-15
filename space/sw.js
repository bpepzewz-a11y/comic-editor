'use strict'
// 构建时由 stamp.py 填入固定资源的 SRI 摘要，触发浏览器识别新版。
const signatures = {
  "index.html": "sha256-d0qKMK/YWl40HkTEs284gLkK5gQANR6/GupdDhperYk=",
  "editor.html": "sha256-ucTrD1NKm++zgHoPg1VqBcCtJsSefFjvwcyFgcZD4DI=",
  "reader.html": "sha256-c10UcnNFyQDrK5PVS4FbleEYleHOajAztP89Nkuo5d0=",
  "rescue.html": "sha256-poUfNNAJHIpfXq0Jr009WpXaF3g68F9HSNxwNwO+i8g=",
  "icon.png": "sha256-QpmKM06gxK4Rlw1p2xPA6NWfnrN9e+8KRp8O73f7yAI=",
  "app.webmanifest": "sha256-zYVmxhRWIqQ9VybQJKXcg3pZmcKusL1WYMNSEhfD540="
}
const base = self.registration.scope
const root = new URL(base)
const allowed = root.protocol === 'https:' && !['/','/comic-editor/','/comic-editor/reader/'].includes(root.pathname)
  && base === new URL('./',self.location.href).href
const names = ['index.html','editor.html','reader.html','rescue.html','icon.png','app.webmanifest']
const cacheKey = 'picture-space-static-v1:' + base
const url = name => base + name
const localRequest = name => new Request(url(name),{
  mode:'same-origin', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
  cache:'reload', integrity:signatures[name] || ''
})
let running
function prepare(){
  if (!allowed) return Promise.reject(Error('独立目录无效'))
  if (!running) running = (async()=>{
    const c = await caches.open(cacheKey)
    // addAll 以一批提交。任何一份失败或校验不符，都不会覆盖已缓存的旧版。
    await c.addAll(names.map(localRequest))
  })().finally(()=>{ running = null })
  return running
}
async function inventory(){
  const c = await caches.open(cacheKey)
  const items = await Promise.all(names.map(async n=>{
    const hit = await c.match(url(n),{ignoreVary:true})
    return [n, !!hit?.ok]
  }))
  return Object.fromEntries(items)
}
self.addEventListener('install',e=>e.waitUntil(prepare().then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e=>{
  if (!allowed || e.request.method !== 'GET') return
  const query = new URL(e.request.url)
  query.search = ''
  query.hash = ''
  const name = query.href === base ? 'index.html' : names.find(n=>query.href === url(n))
  if (!name) return
  // 仅替换用于取静态资源的键。页面地址保留参数，缓存键和补取请求都不含草稿标识。
  e.respondWith((async()=>{
    try {
      const c = await caches.open(cacheKey)
      const hit = await c.match(url(name),{ignoreVary:true})
      if (hit?.ok) return hit
    } catch {}
    return fetch(localRequest(name))
  })())
})
self.addEventListener('message',e=>{
  const port = e.ports[0]
  const action = e.data?.space
  if (!allowed || !port || !['inventory','repair'].includes(action)) return
  if (!e.source?.url?.startsWith(base)) return
  e.waitUntil((async()=>{
    try {
      if (action === 'repair') await prepare()
      port.postMessage({files:await inventory()})
    } catch { port.postMessage({failed:true}) }
  })())
})
