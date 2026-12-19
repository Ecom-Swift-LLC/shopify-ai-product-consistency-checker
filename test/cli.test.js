'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Anthropic = require('@anthropic-ai/sdk').default;
const { run } = require('../src/cli');
const { loadCsv, loadStore, storeOrigin } = require('../src/load');
const { buildRequest, parseJsonResponse, verify } = require('../src/ai');
const { toCsvReport } = require('../src/report');

const example = path.join(__dirname, '..', 'examples', 'products.csv');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'spcc-'));
const quiet = { log() {} };

test('the example CSV gives the expected findings', async () => {
  const out = path.join(temp(), 'r.json');
  assert.strictEqual(await run([example, '--out', out], quiet), 0);
  const report = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.strictEqual(report.checked, 7);
  const found = Object.fromEntries(report.products.map((p) => [p.handle, p.findings.map((f) => f.rule).sort()]));
  assert.deepStrictEqual(found, {
    'classic-tee': ['material-conflict'],
    'blue-mug': ['care-conflict', 'colour-option', 'size-mismatch'],
    'travel-wallet': ['imitation-material'],
    'pantry-jars': ['pack-count'],
    balm: ['vegan-claim'],
    socks: ['percent-total'],
  });
  assert.strictEqual(await run([example, '--out', out, '--fail'], quiet), 1);
});

test('both sets of Shopify column names are read', () => {
  const [product] = loadCsv('Handle,Title,Body (HTML),Option1 Name,Option1 Value\nmug,Mug,<p>Hi</p>,Color,Red\nmug,,,,Blue\n');
  assert.strictEqual(product.description, 'Hi');
  assert.deepStrictEqual(product.options, [{ name: 'Color', values: ['Red', 'Blue'] }]);
  assert.throws(() => loadCsv('a,b\n1,2\n'), /does not look like/);
});

test('reads a storefront over HTTP, page by page', async () => {
  const seen = [];
  const item = (n) => ({ handle: `p${n}`, title: 'Jars Set of 6', body_html: '<p>Set of 4.</p>', tags: [], options: [{ name: 'Title', values: ['Default Title'] }] });
  const server = http.createServer((request, response) => {
    seen.push(request.url);
    const page = Number(new URL(request.url, 'http://x').searchParams.get('page'));
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ products: page === 1 ? Array.from({ length: 250 }, (_, i) => item(i)) : [item(250)] }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const out = path.join(temp(), 'r.csv');
  try {
    assert.strictEqual(await run(['--store', url, '--out', out], quiet), 0);
  } finally {
    server.close();
  }
  assert.strictEqual(seen.length, 2);
  const lines = fs.readFileSync(out, 'utf8').trim().split('\n');
  assert.strictEqual(lines.length, 252);
  assert.ok(lines[1].includes(`${url}/products/p0`));
});

test('a page that is not a product list is a clear error, and 429 is retried', async () => {
  await assert.rejects(
    loadStore('shop.example', { fetch: async () => new Response('<html>Password</html>', { status: 200 }) }),
    /did not return its product list/,
  );
  let calls = 0;
  const products = await loadStore('shop.example', {
    sleep: async () => {},
    fetch: async () => {
      calls += 1;
      return calls === 1
        ? new Response('', { status: 429, headers: { 'retry-after': '1' } })
        : new Response('{"products":[]}', { status: 200 });
    },
  });
  assert.deepStrictEqual(products, []);
  assert.strictEqual(calls, 2);
  assert.strictEqual(storeOrigin('shop.example/collections/all'), 'https://shop.example');
});

const listing = {
  handle: 'lamp', title: 'Cordless Desk Lamp', description: 'Plug the lamp into the wall with the fixed mains cable.',
  type: '', vendor: '', tags: [], options: [], url: '',
};
const answer = {
  contradictions: [
    { first_field: 'title', first_quote: 'Cordless', second_field: 'description', second_quote: 'fixed mains cable', why: 'A cordless lamp has no fixed cable.' },
    { first_field: 'title', first_quote: 'Waterproof', second_field: 'description', second_quote: 'wall', why: 'Invented.' },
  ],
};

// A real SDK client with a canned HTTP layer, so the request on the wire is what gets checked.
const fakeClient = (body, sent = [], status = 200) => new Anthropic({
  apiKey: 'test-key',
  maxRetries: 0,
  fetch: async (url, init) => {
    sent.push({ headers: new Headers(init.headers), body: JSON.parse(init.body) });
    const message = {
      id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', stop_sequence: null,
      content: [{ type: 'text', text: JSON.stringify(body) }], usage: { input_tokens: 1, output_tokens: 1 },
    };
    const error = { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } };
    return new Response(JSON.stringify(status === 200 ? message : error), { status, headers: { 'content-type': 'application/json' } });
  },
});

test('--ai sends structured output with the refusal fallback and drops unproven answers', async () => {
  const dir = temp();
  const csv = path.join(dir, 'p.csv');
  fs.writeFileSync(csv, `URL handle,Title,Description\nlamp,${listing.title},${listing.description}\n`);
  const out = path.join(dir, 'r.json');
  const sent = [];
  assert.strictEqual(await run([csv, '--ai', '--out', out], { log() {}, createClient: () => fakeClient(answer, sent) }), 0);
  assert.strictEqual(sent.length, 1);
  assert.ok(sent[0].headers.get('anthropic-beta').includes('server-side-fallback-2026-07-01'));
  assert.strictEqual(sent[0].body.fallbacks, 'default');
  assert.strictEqual(sent[0].body.model, 'claude-opus-5-5');
  assert.strictEqual(sent[0].body.output_config.format.type, 'json_schema');
  const [product] = JSON.parse(fs.readFileSync(out, 'utf8')).products;
  assert.strictEqual(product.findings.length, 1);
  assert.strictEqual(product.findings[0].rule, 'claude');
});

test('a bad key stops the run', async () => {
  const dir = temp();
  await assert.rejects(
    run([example, '--ai', '--out', path.join(dir, 'r.md')], { log() {}, createClient: () => fakeClient(answer, [], 401) }),
    /Claude is not available/,
  );
});

test('other models get no fallback, and bad responses raise readable errors', () => {
  assert.strictEqual(buildRequest(listing, { model: 'claude-haiku-5-5' }).fallbacks, undefined);
  assert.strictEqual(verify(answer.contradictions, listing).dropped, 1);
  assert.throws(() => parseJsonResponse({ stop_reason: 'refusal', stop_details: { category: 'cyber' } }), /declined.*cyber/);
  assert.throws(() => parseJsonResponse({ stop_reason: 'max_tokens' }), /cut off/);
  assert.throws(() => parseJsonResponse({ stop_reason: 'end_turn', content: [] }), /not valid JSON/);
});

test('CSV report cells cannot start a spreadsheet formula', () => {
  const text = toCsvReport([{
    product: { handle: 'x', title: '=HYPERLINK("a")', url: '' },
    findings: [{ rule: 'r', severity: 'check', message: '+1', evidence: [{ field: 'title', text: '@cmd' }] }],
  }]);
  assert.ok(text.includes(`"'=HYPERLINK(""a"")"`));
  assert.ok(text.includes("'+1") && text.includes("'@cmd"));
});

test('bad arguments', async () => {
  await assert.rejects(run([example, '--out', 'r.txt'], quiet), /must end in/);
  await assert.rejects(run([example, '--ignore', 'nope'], quiet), /Unknown check/);
  await assert.rejects(run([example, '--out', example], quiet), /overwrite/);
  await assert.rejects(run([example, '--store', 'a.example'], quiet), /not both/);
  assert.strictEqual(await run([], quiet), 2);
});
