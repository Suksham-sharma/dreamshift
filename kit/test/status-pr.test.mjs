import assert from 'node:assert/strict'
import { test } from 'node:test'
import { prNumber } from '../lib/status.mjs'

test('status add --pr takes 42 or #42 and refuses what is no PR number, never saving null (#6284)', () => {
  assert.equal(prNumber('42'), 42)
  assert.equal(prNumber('#42'), 42)
  for (const bad of ['#0', 'pr 42', 'https://github.com/acme/app/pull/43']) assert.throws(() => prNumber(bad), /--pr takes the PR's number/, bad)
})
