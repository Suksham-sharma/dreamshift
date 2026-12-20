import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { until } from './testuntil.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-outageretry-'));
process.env.TASKDESK_DATA = path.join(dir, 'data');
process.env.HOME = dir;
process.env.TASKDESK_MOBILE = '0';
process.env.TASKDESK_CLAUDE = path.join(dir, 'no-claude');

let requests = 0;
const gateway = http.createServer((q, res) => {
  q.resume();
  q.on('end', () => {
    requests++;
    res.writeHead(503, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: 'Service Unavailable' } }));
  });
});
await new Promise<void>((r) => gateway.listen(0, '127.0.0.1', r));
after(() => {
  gateway.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

const store = await import('./store.ts');
const providers = await import('./providers.ts');
const { send, stop } = await import('./runner.ts');
const { noteItem } = await import('../shared/items/noteitem.ts');

const added = providers.addProvider({ kind: 'anthropic', name: 'Gateway', keyless: true, baseUrl: `http://127.0.0.1:${(gateway.address() as AddressInfo).port}`, models: ['mock'] });
providers.updateProvider(added.id, { loop: true });

test('an HTTP 503 is retried as an outage: the agent hears the provider was unavailable, the chat shows a retry, not a restart (#5742)', async () => {
  const { id } = store.createTask({ prompt: 'hello', cwd: dir, model: 'mock', provider: added.id });
  await send(id, 'hello', 'continue', 'person');
  const retry = () => store.getTask(id)?.wakeups?.due?.find((w) => w.reason === 'retry');
  await until('the retry after the outage is planned', () => retry());
  assert.ok(requests > 0, 'the turn reached the provider');

  const status = store.getEvents(id).filter((e) => e.kind === 'status').at(-1) as { text: string };
  assert.match(status.text, /^Gateway: HTTP 503\b.* Trying again in 30 s \(1\/3\)\.$/);

  const note = retry()!.note!;
  assert.equal(note, 'Gateway was unavailable. Check where you stopped and continue.');
  assert.doesNotMatch(note, /stopped unexpectedly|restarted/);

  const row = noteItem({ kind: 'user', by: 'system', text: note });
  assert.equal(row.labelKey, 'Retried {provider}.');
  assert.deepEqual(row.labelVars, { provider: 'Gateway' });
  assert.equal(row.tone, 'retry');

  stop(id);
});
