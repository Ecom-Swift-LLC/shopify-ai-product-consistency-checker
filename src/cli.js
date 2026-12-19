'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { loadCsv, loadStore } = require('./load');
const { RULES, checkProduct } = require('./rules');
const { DEFAULT_MODEL, worthChecking, reviewProduct } = require('./ai');
const { toMarkdown, toCsvReport, toJson, countByRule } = require('./report');

const HELP = `Find Shopify product pages that contradict themselves. Read only.

Usage:
  spcc <products.csv>                 check a Shopify product CSV export
  spcc --store https://your-store.com check a public storefront

Options:
  --out <file>        report to write: .md, .csv or .json (default consistency-report.md)
  --max <n>           most products to read (default 1000)
  --ignore <a,b>      checks to skip: ${Object.keys(RULES).join(', ')}
  --ai                also ask Claude for contradictions the rules cannot see
  --max-products <n>  most products to send to Claude (default 25)
  --model <id>        Claude model (default ${DEFAULT_MODEL})
  --no-fallback       do not use the fallback model if a request is declined
  --fail              exit with code 1 when anything is found
  -h, --help          show this help`;

const OPTIONS = {
  store: { type: 'string' },
  out: { type: 'string' },
  max: { type: 'string' },
  ignore: { type: 'string' },
  ai: { type: 'boolean' },
  'max-products': { type: 'string' },
  model: { type: 'string' },
  'no-fallback': { type: 'boolean' },
  fail: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
};

function positive(value, name, fallback) {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw new Error(`--${name} needs a whole number above 0.`);
  return number;
}

const defaultClient = () => {
  const Anthropic = require('@anthropic-ai/sdk').default;
  return new Anthropic();
};

async function run(argv, { log = console.log, createClient = defaultClient, fetch: get } = {}) {
  const { values, positionals } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true });
  if (values.help || (positionals.length === 0 && !values.store)) {
    log(HELP);
    return values.help ? 0 : 2;
  }
  if (positionals.length + (values.store ? 1 : 0) !== 1) throw new Error('Give one CSV file or one --store, not both.');

  const out = values.out || 'consistency-report.md';
  const format = path.extname(out).toLowerCase();
  if (!['.md', '.csv', '.json'].includes(format)) throw new Error('--out must end in .md, .csv or .json.');
  if (positionals[0] && path.resolve(out) === path.resolve(positionals[0])) throw new Error('--out would overwrite the product file.');

  const ignore = (values.ignore || '').split(',').map((s) => s.trim()).filter(Boolean);
  const unknown = ignore.filter((name) => !RULES[name]);
  if (unknown.length > 0) throw new Error(`Unknown check: ${unknown.join(', ')}.`);
  const max = positive(values.max, 'max', 1000);
  const maxProducts = positive(values['max-products'], 'max-products', 25);

  const source = values.store || path.basename(positionals[0]);
  const products = values.store
    ? await loadStore(values.store, { max, fetch: get })
    : loadCsv(fs.readFileSync(positionals[0], 'utf8')).slice(0, max);
  if (products.length === 0) throw new Error('No products found, so nothing was checked.');

  const results = products.map((product) => ({ product, findings: checkProduct(product, { ignore }) }));
  log(`Checked ${products.length} product(s) with ${Object.keys(RULES).length - ignore.length} rule(s).`);

  let failures = 0;
  if (values.ai) {
    const eligible = results.filter((r) => worthChecking(r.product));
    const picked = eligible.slice(0, maxProducts);
    log(`Sending ${picked.length} of ${eligible.length} product(s) to Claude.`);
    const client = createClient();
    let dropped = 0;
    for (const result of picked) {
      try {
        const answer = await reviewProduct(client, result.product, { model: values.model, fallback: !values['no-fallback'] });
        result.findings.push(...answer.found);
        dropped += answer.dropped;
      } catch (error) {
        failures += 1;
        log(`  ${result.product.handle}: ${error.message}`);
        // A missing or bad key fails the same way for every product.
        if (error.status === 401 || error.status === 403 || /apiKey|authentication/i.test(error.message)) {
          throw new Error(`Claude is not available: ${error.message}`);
        }
      }
    }
    if (dropped > 0) log(`Removed ${dropped} answer(s) whose quotes were not in the listing.`);
  }

  const meta = { source, checked: products.length };
  const text = format === '.csv' ? toCsvReport(results) : format === '.json' ? toJson(results, meta) : toMarkdown(results, meta);
  fs.writeFileSync(out, text);

  const total = results.reduce((sum, r) => sum + r.findings.length, 0);
  log(`Found ${total} contradiction(s) on ${results.filter((r) => r.findings.length).length} product(s).`);
  for (const [rule, count] of countByRule(results)) log(`  ${rule}: ${count}`);
  log(`Wrote ${out}`);

  if (failures > 0) {
    log(`${failures} product(s) could not be checked by Claude.`);
    return 2;
  }
  return values.fail && total > 0 ? 1 : 0;
}

module.exports = { run };
