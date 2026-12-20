import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'dreamshift')

test('memory --dir <dir> list --json treats --dir value as option argument, not subcommand', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'td-cli-opts-'))
  try {
    const home = path.join(root, 'home')
    const memDir = path.join(root, 'mem')
    fs.mkdirSync(home, { recursive: true })
    fs.mkdirSync(memDir, { recursive: true })
    const env = {
      ...process.env,
      HOME: home,
      TASKDESK_KIT_HOME: path.join(home, '.config', 'taskdesk'),
      TASKDESK_KIT_SECRETS: 'file',
    }
    const r = spawnSync(process.execPath, [BIN, 'memory', '--dir', memDir, 'list', '--json'], {
      env,
      encoding: 'utf8',
      input: '',
    })
    assert.equal(r.status, 0, r.stderr)
    const parsed = JSON.parse(r.stdout)
    assert.equal(parsed.dir, memDir)
    assert.deepEqual(parsed.notes, [])
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('memory get|forget|restore <name> take the note name as an argument; none at all says how to give it', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'td-cli-memname-'))
  try {
    const home = path.join(root, 'home')
    const memDir = path.join(root, 'mem')
    fs.mkdirSync(home, { recursive: true })
    fs.mkdirSync(memDir, { recursive: true })
    const env = { ...process.env, HOME: home, TASKDESK_KIT_HOME: path.join(home, '.config', 'taskdesk'), TASKDESK_KIT_SECRETS: 'file' }
    const memory = (args, input = '') => spawnSync(process.execPath, [BIN, 'memory', '--dir', memDir, ...args], { env, encoding: 'utf8', input })

    const note = { name: 'tado', type: 'user', description: 'Tado thermostat', body: 'The living room is zone 2.' }
    assert.equal(memory(['save', '--json'], JSON.stringify(note)).status, 0)

    const got = memory(['get', 'tado', '--json'])
    assert.equal(got.status, 0, got.stderr)
    assert.equal(JSON.parse(got.stdout).description, 'Tado thermostat')

    const fromStdin = memory(['get', 'other', '--json'], JSON.stringify({ name: 'tado' }))
    assert.equal(JSON.parse(fromStdin.stdout).name, 'tado', 'a name on stdin wins over the argument')

    assert.equal(memory(['forget', 'tado', '--json']).status, 0)
    assert.equal(memory(['get', 'tado', '--json']).stdout.trim(), 'null')
    assert.equal(memory(['restore', 'tado', '--json']).status, 0)
    assert.equal(JSON.parse(memory(['get', 'tado', '--json']).stdout).name, 'tado')

    const none = memory(['get'])
    assert.equal(none.status, 1)
    assert.match(none.stderr, /^memory get needs the note's name: taskdesk memory get <name>/)
    assert.doesNotMatch(none.stderr, /Cannot read properties/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('every value-taking opt(--flag) in bin/taskdesk is excluded from positional()', () => {
  const src = fs.readFileSync(BIN, 'utf8')
  const opts = [...new Set([...src.matchAll(/opt\('--([a-z0-9-]+)'\)/g)].map(m => m[1]))]
  const rxMatch = src.match(/const positional = .*\^--\(([^)]+)\)\$/)
  assert.ok(rxMatch, 'positional() exclusion regex not found')
  const excluded = new Set(rxMatch[1].split('|'))
  const missing = opts.filter(o => !excluded.has(o))
  assert.deepEqual(missing, [], `opt() flags missing from positional(): ${missing.join(', ')}`)
})

test('an option takes its value after = too (--dir=<dir>), as after a space', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'td-cli-opts-eq-'))
  try {
    const home = path.join(root, 'home')
    const memDir = path.join(root, 'mem')
    fs.mkdirSync(home, { recursive: true })
    fs.mkdirSync(memDir, { recursive: true })
    const env = { ...process.env, HOME: home, USERPROFILE: home, TASKDESK_KIT_HOME: path.join(home, '.config', 'taskdesk'), TASKDESK_KIT_SECRETS: 'file' }
    const r = spawnSync(process.execPath, [BIN, 'memory', `--dir=${memDir}`, 'list', '--json'], { env, encoding: 'utf8', input: '' })
    assert.equal(r.status, 0, r.stderr)
    assert.equal(JSON.parse(r.stdout).dir, memDir)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
