import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'

// Run: node --experimental-vm-modules --test tests/sprint2-social-and-search.test.mjs
const utilsSource = stripTypeScriptTypes(await readFile(new URL('../src/lib/utils.ts', import.meta.url), 'utf8'))
const diffSource = stripTypeScriptTypes(await readFile(new URL('../src/features/posts/revision-diff.ts', import.meta.url), 'utf8'))
const tagsHookSource = stripTypeScriptTypes(await readFile(new URL('../src/hooks/useTags.ts', import.meta.url), 'utf8'))
const socialHookSource = stripTypeScriptTypes(await readFile(new URL('../src/hooks/useSocialInteractions.ts', import.meta.url), 'utf8'))

async function loadHelpers() {
  const context = createContext({})

  const utilsModule = new SourceTextModule(utilsSource, { context })
  await utilsModule.link(() => {
    throw new Error('Unexpected import in utils.ts')
  })
  await utilsModule.evaluate()

  const diffModule = new SourceTextModule(diffSource, { context })
  await diffModule.link(() => {
    throw new Error('Unexpected import in revision-diff.ts')
  })
  await diffModule.evaluate()

  const stubDeps = {
    '@tanstack/react-query': {
      useInfiniteQuery: () => ({}),
      useMutation: () => ({}),
      useQuery: () => ({}),
      useQueryClient: () => ({}),
    },
    '../api/client': { apiClient: {} },
    '../components/ui': { toast: { success() {}, error() {}, info() {} } },
    '../lib/utils': utilsModule.namespace,
    './use-bookmarks': { useBookmarkMutation: () => ({}) },
  }

  const linkStub = (specifier) => {
    const exports = stubDeps[specifier]
    assert.ok(exports, `Unexpected import: ${specifier}`)
    return new SyntheticModule(
      Object.keys(exports),
      function () {
        for (const [k, v] of Object.entries(exports)) this.setExport(k, v)
      },
      { context },
    )
  }

  const tagsModule = new SourceTextModule(tagsHookSource, { context })
  await tagsModule.link(linkStub)
  await tagsModule.evaluate()

  const socialModule = new SourceTextModule(socialHookSource, { context })
  await socialModule.link(linkStub)
  await socialModule.evaluate()

  return {
    utils: utilsModule.namespace,
    diff: diffModule.namespace,
    tags: tagsModule.namespace,
    social: socialModule.namespace,
  }
}

const plain = (value) => JSON.parse(JSON.stringify(value))

test('computeNextVote calculates UPVOTE, DOWNVOTE, toggle-off NONE, and cross-vote deltas accurately', async () => {
  const { social } = await loadHelpers()

  assert.deepStrictEqual(plain(social.computeNextVote('NONE', 10, 12, 2, 'UPVOTE')), {
    nextState: 'UPVOTE',
    score: 11,
    upvoteCount: 13,
    downvoteCount: 2,
  })
  assert.deepStrictEqual(plain(social.computeNextVote('UPVOTE', 11, 13, 2, 'UPVOTE')), {
    nextState: 'NONE',
    score: 10,
    upvoteCount: 12,
    downvoteCount: 2,
  })
  assert.deepStrictEqual(plain(social.computeNextVote('UPVOTE', 11, 13, 2, 'DOWNVOTE')), {
    nextState: 'DOWNVOTE',
    score: 9,
    upvoteCount: 12,
    downvoteCount: 3,
  })
  assert.deepStrictEqual(plain(social.computeNextVote('DOWNVOTE', 9, 12, 3, 'UPVOTE')), {
    nextState: 'UPVOTE',
    score: 11,
    upvoteCount: 13,
    downvoteCount: 2,
  })
  assert.deepStrictEqual(plain(social.computeNextVote('DOWNVOTE', -1, 0, 1, 'DOWNVOTE')), {
    nextState: 'NONE',
    score: 0,
    upvoteCount: 0,
    downvoteCount: 0,
  })
})

test('dedupeById preserves first-seen order across overlapping cursor pages', async () => {
  const { tags } = await loadHelpers()
  const items = [
    { id: 'q-1', title: 'First' },
    { id: 'q-2', title: 'Second' },
    { id: 'q-1', title: 'Duplicate First' },
    { id: 'q-3', title: 'Third' },
  ]
  assert.deepStrictEqual(plain(tags.dedupeById(items)), [
    { id: 'q-1', title: 'First' },
    { id: 'q-2', title: 'Second' },
    { id: 'q-3', title: 'Third' },
  ])
})

test('diffLines and diffImagesById compare article revisions accurately', async () => {
  const { diff } = await loadHelpers()

  const lineDiff = diff.diffLines('Tiêu đề\nĐoạn 1\nKết luận', 'Tiêu đề\nĐoạn 1 cập nhật\nĐoạn 2\nKết luận')
  assert.deepStrictEqual(plain(lineDiff), [
    { kind: 'same', text: 'Tiêu đề' },
    { kind: 'del', text: 'Đoạn 1' },
    { kind: 'add', text: 'Đoạn 1 cập nhật' },
    { kind: 'add', text: 'Đoạn 2' },
    { kind: 'same', text: 'Kết luận' },
  ])

  const imageDiff = diff.diffImagesById(
    [{ imageId: 'img-1' }, { imageId: 'img-2' }],
    [{ imageId: 'img-2' }, { imageId: 'img-3' }, { imageId: 'img-4' }],
  )
  assert.deepStrictEqual(plain(imageDiff), { added: 2, removed: 1, kept: 1 })
})

test('formatDate and formatDateTime convert UTC ISO 8601 strings to GMT+7', async () => {
  const { utils } = await loadHelpers()

  // 2026-04-18T18:30:00Z + 7h = 2026-04-19 01:30 GMT+7
  assert.equal(utils.formatDate('2026-04-18T18:30:00Z'), '19/04/2026')
  assert.equal(utils.formatDateTime('2026-04-18T18:30:00Z'), '19/04/2026 01:30')

  // Midnight boundary in GMT+7 (17:00 UTC -> 00:00 GMT+7)
  assert.equal(utils.formatDateTime('2026-04-18T17:00:00Z'), '19/04/2026 00:00')
  assert.equal(utils.formatDate('invalid-date'), 'invalid-date')
})
