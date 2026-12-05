import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { localRpc } from './fixtures/local-rpc.mjs';

test('RPC target accepts only local HTTP without credentials', () => {
  assert.equal(localRpc('http://127.0.0.1:18547'), 'http://127.0.0.1:18547/');
  assert.equal(localRpc('http://localhost:18547'), 'http://localhost:18547/');
  for (const value of ['https://localhost:18547', 'http://example.invalid:18547', 'http://user:pass@127.0.0.1:18547', 'file:///tmp/test']) {
    assert.throws(() => localRpc(value));
  }
});

test('occupied RPC port fails without contacting the existing listener', async () => {
  let requests = 0;
  const server = http.createServer((request, response) => {
    requests++;
    request.resume();
    response.writeHead(200, {'content-type': 'application/json'});
    response.end(JSON.stringify({jsonrpc:'2.0', id:1, result:'0x7a69'}));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const child = spawn('bash', ['test/run.sh'], {
      env: {...process.env, REAL_ORACLE_TEST_PORT:String(server.address().port)},
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk.toString(); });
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, 15000);
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', resolve);
    }).finally(() => clearTimeout(timeout));
    assert.equal(timedOut, false, 'port collision must fail promptly');
    assert.ok(Number.isInteger(code) && code !== 0, 'port collision must fail');
    assert.match(stderr, /EADDRINUSE|address already in use/i);
    assert.equal(requests, 0, 'another listener must never receive test RPC requests');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('V2 test rejects a wrong chain before requesting accounts or sending transactions', async () => {
  const methods = [];
  const server = http.createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    const payload = JSON.parse(body);
    const reply = item => {
      methods.push(item.method);
      return item.method === 'eth_chainId'
        ? {jsonrpc:'2.0', id:item.id, result:'0x1'}
        : {jsonrpc:'2.0', id:item.id, error:{code:-32601, message:'Synthetic method denied'}};
    };
    response.writeHead(200, {'content-type':'application/json'});
    response.end(JSON.stringify(Array.isArray(payload) ? payload.map(reply) : reply(payload)));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const child = spawn(process.execPath, ['test/oracle.mjs'], {
      env: {...process.env, REAL_ORACLE_TEST_RPC:`http://127.0.0.1:${server.address().port}`},
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk.toString(); });
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, 30000);
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', resolve);
    }).finally(() => clearTimeout(timeout));
    assert.equal(timedOut, false);
    assert.ok(Number.isInteger(code) && code !== 0);
    assert.match(stderr, /tests must run on the isolated local chain/);
    assert.ok(methods.length > 0);
    assert.deepEqual([...new Set(methods)], ['eth_chainId']);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
