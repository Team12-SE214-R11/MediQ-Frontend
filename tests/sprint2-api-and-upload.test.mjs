import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import axios, { AxiosError } from 'axios'

// Run: node --experimental-vm-modules --test tests/sprint2-api-and-upload.test.mjs
const apiClientSource = stripTypeScriptTypes(await readFile(new URL('../src/lib/api-client.ts', import.meta.url), 'utf8'))
const utilsSource = stripTypeScriptTypes(await readFile(new URL('../src/lib/utils.ts', import.meta.url), 'utf8'))
const uploadHookSource = stripTypeScriptTypes(await readFile(new URL('../src/hooks/useUploadImage.ts', import.meta.url), 'utf8'))

class MockFormData {
  get [Symbol.toStringTag]() {
    return 'FormData'
  }

  constructor() {
    this.entries = []
  }

  append(name, value) {
    this.entries.push([name, value])
  }

  getAll(name) {
    return this.entries.filter(([k]) => k === name).map(([, v]) => v)
  }
}

async function createHarness(transport) {
  const state = {
    accessToken: 'token-1',
    currentRole: 'NORMAL_USER',
    currentUser: { id: 'user-1' },
    isAuthenticated: true,
    setAccessToken(token, role) {
      this.accessToken = token
      if (role) this.currentRole = role
      this.isAuthenticated = Boolean(token)
    },
    clearSession() {
      this.accessToken = null
      this.currentRole = null
      this.currentUser = null
      this.isAuthenticated = false
    },
  }
  const requests = []
  const context = createContext({ Uint8Array, FormData: MockFormData })

  const utilsModule = new SourceTextModule(utilsSource, { context })
  await utilsModule.link(() => {
    throw new Error('Unexpected import in utils.ts')
  })
  await utilsModule.evaluate()

  const apiDeps = {
    axios: {
      default: {
        create(options) {
          const instance = axios.create(options)
          instance.defaults.adapter = async (config) => {
            requests.push(config)
            return transport(config)
          }
          return instance
        },
      },
      AxiosError,
    },
    '../store/auth': { useAuthStore: { getState: () => state } },
    '../mock/store': { clearRemoteSession: () => {} },
  }

  const apiModule = new SourceTextModule(apiClientSource, {
    context,
    initializeImportMeta(meta) {
      meta.env = {}
    },
  })
  await apiModule.link((specifier) => {
    const exports = apiDeps[specifier]
    assert.ok(exports, `Unexpected import in api-client.ts: ${specifier}`)
    return new SyntheticModule(
      Object.keys(exports),
      function () {
        for (const [k, v] of Object.entries(exports)) this.setExport(k, v)
      },
      { context },
    )
  })
  await apiModule.evaluate()

  const hookDeps = {
    '@tanstack/react-query': { useMutation: (opts) => opts },
    '../api/client': {
      apiClient: apiModule.namespace.apiClient,
      HttpApiError: apiModule.namespace.HttpApiError,
    },
    '../lib/utils': utilsModule.namespace,
  }
  const uploadHookModule = new SourceTextModule(uploadHookSource, { context })
  await uploadHookModule.link((specifier) => {
    const exports = hookDeps[specifier]
    assert.ok(exports, `Unexpected import in useUploadImage.ts: ${specifier}`)
    return new SyntheticModule(
      Object.keys(exports),
      function () {
        for (const [k, v] of Object.entries(exports)) this.setExport(k, v)
      },
      { context },
    )
  })
  await uploadHookModule.evaluate()

  return {
    api: apiModule.namespace.apiClient,
    HttpApiError: apiModule.namespace.HttpApiError,
    utils: utilsModule.namespace,
    uploadHook: uploadHookModule.namespace,
    state,
    requests,
  }
}

function okResponse(config, data, status = 200) {
  return { config, status, statusText: String(status), headers: {}, data }
}

function errorResponse(config, status, body) {
  throw new AxiosError(
    body.message || `HTTP ${status}`,
    AxiosError.ERR_BAD_REQUEST,
    config,
    undefined,
    okResponse(config, body, status),
  )
}

test('uploadImage sends FormData to /images, strips JSON Content-Type, tracks progress, and retries after 401 refresh', async () => {
  let uploadAttempts = 0
  const client = await createHarness(async (config) => {
    if (config.url === '/auth/refresh') {
      return okResponse(config, { accessToken: 'token-2', role: 'NORMAL_USER' })
    }
    if (config.url === '/images') {
      uploadAttempts++
      assert.equal(config.method, 'post')
      assert.ok(config.data instanceof MockFormData)
      assert.equal(config.data.getAll('file').length, 1)
      assert.notEqual(config.headers['Content-Type'], 'application/json')
      config.onUploadProgress?.({ loaded: 50, total: 100 })
      if (uploadAttempts === 1) {
        errorResponse(config, 401, { code: 'TOKEN_EXPIRED', message: 'Expired' })
      }
      return okResponse(config, {
        imageId: 'img-1',
        status: 'PENDING',
        originalUrl: '/media/img-1.png',
        displayUrl: '/media/img-1-disp.png',
        thumbnailUrl: '/media/img-1-thumb.png',
      })
    }
    throw new Error(`Unexpected request URL: ${config.url}`)
  })

  const progress = []
  const file = { name: 'xray.png', type: 'image/png', size: 1024 }
  const result = await client.api.uploadImage(file, (pct) => progress.push(pct))

  assert.equal(uploadAttempts, 2)
  assert.equal(result.imageId, 'img-1')
  assert.equal(result.status, 'PENDING')
  assert.deepEqual(progress, [50, 50])
  assert.equal(client.state.accessToken, 'token-2')
})

test('validateImageUploadFile and mapImageUploadError enforce file rules and map backend codes', async () => {
  const client = await createHarness(async (config) => {
    errorResponse(config, 422, {
      code: 'TOO_MANY_PENDING_IMAGES',
      message: 'Exceeded 20 pending images',
    })
  })

  assert.equal(
    client.utils.validateImageUploadFile({ name: 'ok.webp', type: 'image/webp', size: 500_000 }),
    null,
  )
  assert.equal(
    client.utils.validateImageUploadFile({ name: 'doc.pdf', type: 'application/pdf', size: 1024 })?.code,
    'UNSUPPORTED_FILE_TYPE',
  )
  assert.equal(
    client.utils.validateImageUploadFile({ name: 'empty.png', type: 'image/png', size: 0 })?.code,
    'FILE_TOO_LARGE',
  )
  assert.equal(
    client.utils.validateImageUploadFile({ name: 'huge.jpg', type: 'image/jpeg', size: 10 * 1024 * 1024 + 1 })?.code,
    'FILE_TOO_LARGE',
  )

  await assert.rejects(
    client.api.uploadImage({ name: 'ok.png', type: 'image/png', size: 1024 }),
    (err) => {
      const mapped = client.uploadHook.mapImageUploadError(err)
      assert.equal(mapped.code, 'TOO_MANY_PENDING_IMAGES')
      assert.equal(mapped.message, 'Exceeded 20 pending images')
      return true
    },
  )

  const unsupportedMapped = client.uploadHook.mapImageUploadError(
    new client.HttpApiError(422, '', 'UNSUPPORTED_FILE_TYPE'),
  )
  assert.equal(unsupportedMapped.code, 'UNSUPPORTED_FILE_TYPE')
  assert.match(unsupportedMapped.message, /JPEG, PNG, WEBP/)
})

test('Sprint 2 OpenAPI endpoints hit expected routes, payloads, and verification multipart fields', async () => {
  const client = await createHarness(async (config) => {
    if (config.url === '/verification-requests' || config.url === '/verification-requests/resubmissions' || config.url === '/verification-requests/updates') {
      assert.ok(config.data instanceof MockFormData)
      return okResponse(config, { id: 'vr-1', status: 'PENDING', submittedAt: '2026-04-18T10:00:00Z' })
    }
    return okResponse(config, { ok: true })
  })

  await client.api.listQuestions({ tagId: 'tag-1', size: 10 })
  await client.api.createQuestion({ title: 'Q title', content: 'Q body', tagIds: ['tag-1'], imageIds: ['img-1'] })
  await client.api.editQuestion('q/1', { title: 'Q edit', content: 'Q body 2', tagIds: ['tag-1'], imageIds: [] })
  await client.api.listArticles({ size: 6 })
  await client.api.createArticle({ title: 'A title', content: 'A body', tagIds: ['tag-1'], imageIds: [] })
  await client.api.listTags({ q: 'tim', page: 1, size: 20 })
  await client.api.getContentsByTag('tag-1', { contentType: 'ALL', size: 20 })
  await client.api.listRevisions({ targetType: 'ARTICLE', targetId: 'a-1', page: 1, size: 10 })
  await client.api.listRootComments({ targetType: 'QUESTION', targetId: 'q-1', size: 20 })
  await client.api.listCommentReplies('c-1', { size: 20 })
  await client.api.replyToComment('c-1', { content: 'Reply', imageIds: [] })
  await client.api.voteArticle('a-1', 'UPVOTE')
  await client.api.voteComment('c-1', 'DOWNVOTE')
  await client.api.toggleBookmark({ targetType: 'ARTICLE', targetId: 'a-1', bookmarked: true })
  await client.api.globalSearch({ q: 'sot xuat huyet', type: 'ALL', page: 1, size: 20 })
  await client.api.submitVerification({
    licenseNumber: ' 001234/BYT ',
    specialty: ' Tim mạch ',
    professionalTitle: ' Bác sĩ CKI ',
    workplace: ' Bệnh viện Chợ Rẫy ',
    practiceStartYear: 2018,
    consentAccepted: true,
    certificateFiles: [{ name: 'c1.png' }, { name: 'c2.jpg' }],
  })
  await client.api.resubmitVerification({
    licenseNumber: '001234/BYT',
    specialty: 'Tim mạch',
    professionalTitle: 'Bác sĩ CKI',
    workplace: 'BV CR',
    practiceStartYear: 2018,
    consentAccepted: true,
    certificateFiles: [{ name: 'c3.png' }],
  })
  await client.api.updateVerification({
    licenseNumber: '001234/BYT',
    specialty: 'Tim mạch',
    professionalTitle: 'Bác sĩ CKII',
    workplace: 'BV CR',
    practiceStartYear: 2018,
    consentAccepted: true,
    certificateFiles: [{ name: 'c4.png' }],
  })
  await client.api.getVerificationStatus()
  await client.api.getVerificationHistory({ page: 1, size: 10 })
  await client.api.getDoctorProfile('doc-1')

  const calls = client.requests.map((r) => `${r.method.toUpperCase()} ${r.url}`)
  assert.deepEqual(calls, [
    'GET /questions',
    'POST /questions',
    'PUT /questions/q%2F1',
    'GET /articles',
    'POST /articles',
    'GET /tags',
    'GET /tags/tag-1/contents',
    'GET /revisions',
    'GET /comments',
    'GET /comments/c-1/replies',
    'POST /comments/c-1/replies',
    'PUT /articles/a-1/vote',
    'PUT /comments/c-1/vote',
    'PUT /bookmarks',
    'GET /search',
    'POST /verification-requests',
    'POST /verification-requests/resubmissions',
    'POST /verification-requests/updates',
    'GET /verification-requests/status',
    'GET /verification-requests/history',
    'GET /doctors/doc-1',
  ])

  const submitReq = client.requests[15]
  assert.deepEqual(submitReq.data.getAll('licenseNumber'), ['001234/BYT'])
  assert.deepEqual(submitReq.data.getAll('practiceStartYear'), ['2018'])
  assert.deepEqual(submitReq.data.getAll('consentAccepted'), ['true'])
  assert.equal(submitReq.data.getAll('certificateFiles').length, 2)
})
