import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'

const context = createContext({})
const source = await readFile(new URL('../src/lib/admin-audit.ts', import.meta.url), 'utf8')
const module = new SourceTextModule(stripTypeScriptTypes(source), { context })
await module.link((specifier) => {
  assert.equal(specifier, '../api/admin')
  return new SyntheticModule(['AuditEntry'], function () { this.setExport('AuditEntry', {}) }, { context })
})
await module.evaluate()
const { filterAuditLogs, hasReversedAuditRange } = module.namespace
const entry = (id, createdAt, action = 'SUSPEND', targetType = 'ACCOUNT') => ({
  id, actorId: 'actor-1', actorUsername: 'moderator', action, targetType, targetId: 'target-1', createdAt, metadata: {},
})

test('audit filters use inclusive GMT+7 calendar days, exact action and target types, and deduplicate pages', () => {
  const rows = [
    entry('inside-start', '2026-12-13T17:00:00.000Z'),
    entry('inside-end', '2026-12-14T16:59:59.999Z'),
    entry('outside-end', '2026-12-14T17:00:00.000Z'),
    entry('other-action', '2026-12-14T08:00:00Z', 'UNSUSPEND'),
    entry('other-target', '2026-12-14T08:00:00Z', 'SUSPEND', 'USER_ACCOUNT'),
    entry('inside-start', '2026-12-13T17:00:00.000Z'),
  ]
  assert.deepEqual(filterAuditLogs(rows, { actor: 'moderator', action: 'SUSPEND', target: 'ACCOUNT', from: '2026-12-14', to: '2026-12-14' }).map((row) => row.id), ['inside-start', 'inside-end'])
  assert.deepEqual(filterAuditLogs(rows, { actor: '', action: 'SUSPEND', target: '', from: '', to: '' }).map((row) => row.id), ['inside-start', 'inside-end', 'outside-end', 'other-target'])
})

test('reversed dates are reported and cannot produce misleading results', () => {
  const filters = { actor: '', action: '', target: '', from: '2026-12-15', to: '2026-12-14' }
  assert.equal(hasReversedAuditRange(filters), true)
  assert.equal(filterAuditLogs([entry('one', '2026-12-14T08:00:00Z')], filters).length, 0)
})
