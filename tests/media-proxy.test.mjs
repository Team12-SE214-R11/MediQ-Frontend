import assert from 'node:assert/strict'
import { createServer as createHttpServer } from 'node:http'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer, loadConfigFromFile } from 'vite'

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return `http://127.0.0.1:${server.address().port}`
}

async function close(server) {
  server.closeAllConnections()
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
}

test('proxy media của Vite giữ đúng tuyến và quyền truy cập như gateway', async (t) => {
  const received = []
  const upstream = (name) => createHttpServer((request, response) => {
    const item = {
      name,
      url: request.url,
      host: request.headers.host,
      authorization: request.headers.authorization ?? null,
    }
    received.push(item)
    response.writeHead(request.url.includes('/deleted/') ? 404 : 200, { 'content-type': 'application/json' })
    response.end(JSON.stringify(item))
  })
  const backend = upstream('backend')
  const storage = upstream('minio')
  t.after(() => close(backend))
  t.after(() => close(storage))
  const backendUrl = await listen(backend)
  const storageUrl = await listen(storage)
  const loaded = await loadConfigFromFile(
    { command: 'serve', mode: 'development' },
    fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
  )
  assert.ok(loaded)

  // Chỉ đổi cổng sang upstream tạm; giữ nguyên cách chọn tuyến, rewrite và xử lý header trong cấu hình thật.
  const targets = new Map([
    ['http://localhost:8080', backendUrl],
    ['http://localhost:9000', storageUrl],
  ])
  const proxy = Object.fromEntries(Object.entries(loaded.config.server.proxy).map(([path, options]) => {
    assert.ok(targets.has(options.target), `Upstream chưa được khai báo trong kiểm thử: ${path}`)
    return [path, { ...options, target: targets.get(options.target) }]
  }))
  const vite = await createViteServer({
    ...loaded.config,
    configFile: false,
    plugins: [],
    appType: 'custom',
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { ...loaded.config.server, proxy, middlewareMode: true, hmr: false, watch: null },
  })
  t.after(() => vite.close())
  const frontend = createHttpServer((request, response) => vite.middlewares(request, response, () => {
    response.writeHead(404)
    response.end()
  }))
  t.after(() => close(frontend))
  const frontendUrl = await listen(frontend)
  const headers = { authorization: 'Bearer synthetic-test-token' }

  await t.test('avatar đi tới bucket công khai, giữ query và bỏ Authorization', async () => {
    const response = await fetch(`${frontendUrl}/media/avatars/sample/thumbnail.jpg?v=2`, { headers })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      name: 'minio',
      url: '/mediq-public/avatars/sample/thumbnail.jpg?v=2',
      host: new URL(storageUrl).host,
      authorization: null,
    })
  })

  await t.test('ảnh nội dung qua backend giữ nguyên đường dẫn, token và lỗi kiểm tra nội dung', async () => {
    const response = await fetch(`${frontendUrl}/media/content/deleted/display.jpg`, { headers })
    assert.equal(response.status, 404)
    assert.deepEqual(await response.json(), {
      name: 'backend',
      url: '/media/content/deleted/display.jpg',
      host: new URL(backendUrl).host,
      authorization: headers.authorization,
    })
  })

  await t.test('REST API vẫn chuyển tới backend cùng token', async () => {
    const response = await fetch(`${frontendUrl}/api/v1/bookmarks?size=20`, { headers })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      name: 'backend',
      url: '/api/v1/bookmarks?size=20',
      host: new URL(backendUrl).host,
      authorization: headers.authorization,
    })
  })

  await t.test('đường dẫn media khác không chuyển thẳng tới bucket', async () => {
    const count = received.length
    const response = await fetch(`${frontendUrl}/media/private/evidence.jpg`, { headers })
    assert.equal(response.status, 404)
    assert.equal(received.length, count)
  })
})
