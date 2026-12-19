# shopify-ai-product-consistency-checker

Finds Shopify product pages that contradict themselves: a title that says 100% cotton over a description that says 60% cotton, a "Set of 6" that ships 4, a vegan balm made with beeswax. It reads a product CSV export or your public storefront and writes a report. Nothing in your store is changed.

We built this because product pages get copied from the last product and half edited. Each sentence looks fine on its own, so nobody notices until a customer does.

**Check the rest of the page too:** the free [store audit](https://audit.ecomswiftllc.com/?utm_source=github&utm_medium=repo&utm_campaign=shopify-ai-product-consistency-checker) covers SEO, speed, CRO and AI visibility in one pass.

## Example

Seven made-up products, no token and no API key:

```
$ spcc examples/products.csv --out report.md
Checked 7 product(s) with 9 rule(s).
Found 8 contradiction(s) on 6 product(s).
  material-conflict: 1
  size-mismatch: 1
  colour-option: 1
  care-conflict: 1
  imitation-material: 1
  pack-count: 1
  vegan-claim: 1
  percent-total: 1
Wrote report.md
```

Each finding shows both statements, so you can see which one is wrong:

```
## Glass Pantry Jars Set of 6

- error (pack-count): Title says 6, the description says 4.
  - title: "Glass Pantry Jars Set of 6"
  - description: "This set of 4 jars keeps dry food fresh."
```

The full file is [`examples/report.sample.md`](examples/report.sample.md).

## The checks

| Check | What it reports |
| --- | --- |
| `percent-total` | A fabric composition that does not add up to 100% |
| `material-conflict` | A 100% claim in the title against a blend or another fibre in the text |
| `imitation-material` | A title that says leather, silk, wood and so on, with text that says PU, faux, "effect" or "look" |
| `plated-metal` | Sterling or solid metal in the title, plated in the description |
| `pack-count` | A different number of pieces in the title and in the text |
| `size-mismatch` | A volume or weight in the title that the text and options never confirm (units are converted) |
| `colour-option` | A colour in the title that no colour option matches |
| `care-conflict` | "Dishwasher safe" and "hand wash only" on one product, and similar pairs |
| `vegan-claim` | Sold as vegan while naming wool, beeswax, silk or leather |

`error` means the two statements cannot both be true as written. `check` means it is likely but worth a look.

The rules are narrow on purpose. The material and care rules skip sentences about one part of a product (lining, pocketing, lid), the composition check says nothing when a list names a fibre it does not know, and the pack check says nothing when several pack sizes are sold. A short report you can trust is more useful than a long one you stop reading.

With `--ai`, Claude also reads each listing for contradictions no rule can spot, such as a "cordless" lamp that plugs into the wall. Every quote it returns is checked against the field it cites, and an answer whose words are not there is thrown away.

If the findings come from one template or one import, other parts of those pages are often off too. The [free store audit](https://audit.ecomswiftllc.com/?utm_source=github&utm_medium=repo&utm_campaign=shopify-ai-product-consistency-checker) is a quick way to check.

## Installation

Node.js 18.3 or newer.

```bash
npm install -g github:Ecom-Swift-LLC/shopify-ai-product-consistency-checker
```

For `--ai` only, give it Claude access. Either sign in once with the [Anthropic CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/overview):

```bash
ant auth login
```

or set an API key:

```bash
export ANTHROPIC_API_KEY=your-key
```

## Usage

```bash
# a product CSV export (Shopify admin, Products, Export)
spcc products_export.csv

# or a public storefront, no token needed
spcc --store https://your-store.com

# a spreadsheet to work through, and a failing exit code for CI
spcc products_export.csv --out findings.csv --fail

# add Claude, on the first 50 products
spcc products_export.csv --ai --max-products 50
```

| Option | What it does |
| --- | --- |
| `--out <file>` | `.md`, `.csv` or `.json` report (default `consistency-report.md`) |
| `--max <n>` | Most products to read (default 1000) |
| `--ignore <a,b>` | Checks to skip |
| `--ai` | Also ask Claude |
| `--max-products <n>` | Most products to send to Claude (default 25) |
| `--model <id>` | Claude model (default `claude-opus-5-5`) |
| `--no-fallback` | Do not use the fallback model if a request is declined |
| `--fail` | Exit with code 1 when anything is found |

With `--ai`, each product is one request, billed to your Anthropic account. The request holds that product's title, description, options, tags and type.

Exit code is `0` when the run finished, `1` with `--fail` when something was found, and `2` when the command fails or a product could not be checked by Claude.

## What it does NOT do

- It does not edit products. You fix what you agree with in the Shopify admin.
- It does not know which of two statements is true.
- An empty report does not mean the listings are correct. It means these checks found nothing.
- The rules read English. Other languages are mostly not covered.
- It does not look at images, image alt text, metafields, variant weights or theme content.
- It does not check claims against a label, a supplier sheet or the law.
- `--store` needs a storefront that serves `/products.json`. Password protected stores and some bot filters block it; use a CSV export then.

The `--ai` path is covered by tests that check the real SDK request, with canned answers rather than the live Claude API.

## FAQ

**Do I need an Admin API token?** No. A CSV export or the public storefront is enough.

**Does my data leave my computer?** Only with `--ai`, and only the fields listed under Usage. No customer data is read.

**Can I run it on a schedule?** Yes. `--fail` gives a non-zero exit code when there are findings.

**It flagged something that is fine.** Skip that check with `--ignore`, and please open an issue with the sentence so the rule can be fixed.

## Related Shopify tools

- [`shopify-ai-product-title-cleaner`](https://github.com/Ecom-Swift-LLC/shopify-ai-product-title-cleaner): tidy the titles once the facts are right.
- [`shopify-ai-product-description-writer`](https://github.com/EcomswiftLLC/shopify-ai-product-description-writer): rewrite thin descriptions from your product facts.
- [`shopify-ai-metafield-filler`](https://github.com/Ecom-Swift-LLC/shopify-ai-metafield-filler): put material and size in their own fields.
- [`shopify-product-csv-linter`](https://github.com/EcomswiftLLC/shopify-product-csv-linter): check the CSV file itself before you import it.

## Contributing

Issues and pull requests are welcome, especially false alarms with the sentence that caused them.

```bash
npm install
npm test
```

## Roadmap

- Read material and size metafields.
- Rules for power, battery and compatibility statements.
- More languages.

## License

MIT © Ecom Swift LLC

## Need help?

This project is maintained by **Ecom Swift LLC**, a Shopify Partner.

- 🛍️ Shopify Partner Directory: https://www.shopify.com/partners/directory/partner/waowy
- 💬 WhatsApp: https://wa.me/16312511767
- 🐞 Bugs and ideas: [open an issue](https://github.com/Ecom-Swift-LLC/shopify-ai-product-consistency-checker/issues)

---

Fixing what your product pages say? [Get a free store audit](https://audit.ecomswiftllc.com/?utm_source=github&utm_medium=repo&utm_campaign=shopify-ai-product-consistency-checker) (SEO, speed, CRO, AI visibility) or browse our other [free Shopify tools](https://www.ecomswiftllc.com/free-tools). We're **Ecom Swift LLC**, a Shopify Partner Agency: [www.ecomswiftllc.com](https://www.ecomswiftllc.com).
