'use strict';

const { parseCsv } = require('./csv');
const { htmlToText, decodeEntities } = require('./text');

const USER_AGENT = 'shopify-ai-product-consistency-checker (+https://github.com/Ecom-Swift-LLC/shopify-ai-product-consistency-checker)';

const clean = (value) => String(value === null || value === undefined ? '' : value).trim();
const tagList = (tags) => (Array.isArray(tags) ? tags : clean(tags).split(',')).map(clean).filter(Boolean);
// Shopify gives a product without options one option called "Title" with the value "Default Title".
const realOptions = (options) => options.filter((o) => !(o.name === 'Title' && o.values.every((v) => v === 'Default Title')));

function fromStorefront(item, origin) {
  return {
    handle: clean(item.handle),
    title: decodeEntities(clean(item.title)),
    description: htmlToText(item.body_html),
    type: clean(item.product_type),
    vendor: clean(item.vendor),
    tags: tagList(item.tags),
    options: realOptions((item.options || []).map((o) => ({ name: clean(o.name), values: (o.values || []).map(clean) }))),
    url: `${origin}/products/${encodeURIComponent(clean(item.handle))}`,
  };
}

function storeOrigin(input) {
  const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  return url.origin;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getPage(url, { fetch: get, sleep }) {
  for (let attempt = 0; ; attempt += 1) {
    const response = await get(url, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: AbortSignal.timeout(30000),
    });
    if (response.status !== 429 || attempt >= 3) return response;
    const seconds = Number(response.headers.get('retry-after')) || 2 ** attempt;
    await sleep(Math.min(seconds, 30) * 1000);
  }
}

// Reads the public /products.json of a storefront. No token, read only.
async function loadStore(input, { max = 1000, fetch: get = fetch, sleep = wait } = {}) {
  const origin = storeOrigin(input);
  const products = [];
  for (let page = 1; products.length < max; page += 1) {
    const response = await getPage(`${origin}/products.json?limit=250&page=${page}`, { fetch: get, sleep });
    let items;
    try {
      items = response.ok ? (await response.json()).products : undefined;
    } catch {
      items = undefined;
    }
    if (!Array.isArray(items)) {
      throw new Error(`${origin} did not return its product list (HTTP ${response.status}). It may be password protected, not a Shopify storefront, or block /products.json. Use a product CSV export instead.`);
    }
    products.push(...items.map((item) => fromStorefront(item, origin)));
    if (items.length < 250) break;
  }
  return products.slice(0, max);
}

// Shopify has used two sets of column names; both are accepted.
const COLUMNS = {
  handle: ['url handle', 'handle'],
  title: ['title'],
  description: ['description', 'body (html)', 'body html'],
  vendor: ['vendor'],
  type: ['type'],
  tags: ['tags'],
};

function loadCsv(text) {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new Error('The CSV file is empty.');
  const index = new Map(header.map((name, i) => [name.trim().toLowerCase(), i]));
  const column = (names) => names.map((name) => index.get(name)).find((i) => i !== undefined);
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([key, names]) => [key, column(names)]));
  if (at.handle === undefined || at.title === undefined) {
    throw new Error('This does not look like a Shopify product CSV: it needs "Title" and "URL handle" (or "Handle") columns.');
  }
  const products = new Map();
  for (const row of rows) {
    const read = (i) => (i === undefined ? '' : clean(row[i]));
    const handle = read(at.handle);
    if (!handle) continue;
    let product = products.get(handle);
    if (!product) {
      product = { handle, title: '', description: '', type: '', vendor: '', tags: [], options: [], url: '' };
      products.set(handle, product);
    }
    if (read(at.title)) {
      product.title = read(at.title);
      product.description = htmlToText(read(at.description));
      product.type = read(at.type);
      product.vendor = read(at.vendor);
      product.tags = tagList(read(at.tags));
    }
    for (let n = 1; n <= 3; n += 1) {
      const name = read(index.get(`option${n} name`));
      const value = read(index.get(`option${n} value`));
      // Names are only filled in on a product's first row, values on every variant row.
      if (name) product.options[n - 1] = { name, values: [] };
      const option = product.options[n - 1];
      if (option && value && !option.values.includes(value)) option.values.push(value);
    }
  }
  return [...products.values()].map((p) => ({ ...p, options: realOptions(p.options.filter(Boolean)) }));
}

module.exports = { loadStore, loadCsv, storeOrigin };
