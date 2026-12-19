'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { checkProduct } = require('../src/rules');
const { htmlToText } = require('../src/text');

const product = (title, description = '', extra = {}) => ({
  handle: 'x', title, description: htmlToText(description), type: '', vendor: '', tags: [], options: [], url: '', ...extra,
});
const rules = (...args) => checkProduct(product(...args)).map((f) => f.rule);
const colour = (...values) => ({ options: [{ name: 'Color', values }] });

test('compositions must add up to 100', () => {
  assert.deepStrictEqual(rules('Socks', '75% cotton, 25% nylon, 5% elastane'), ['percent-total']);
  assert.strictEqual(checkProduct(product('Socks', '60% cotton, 30% polyester'))[0].severity, 'check');
  assert.deepStrictEqual(rules('Tee', '95% organic cotton and 5% elastane'), []);
  assert.deepStrictEqual(rules('Coat', 'Shell 100% nylon, lining 100% polyester'), []);
  assert.deepStrictEqual(rules('Tee', 'At least 50% cotton and 20% recycled polyester'), []);
  assert.deepStrictEqual(rules('Sale', 'Now 20% off and 10% back'), []);
  // Found on real stores: trademark signs, two-word fibres and fibres the rule does not know.
  assert.deepStrictEqual(rules('Tee', '62% Cotton, 33% TENCEL™ Lyocell, 5% Elastane'), []);
  assert.deepStrictEqual(rules('Tee', '70% bamboo viscose, 30% organic cotton'), []);
  assert.deepStrictEqual(rules('Dress', '41% Rayon 27% Polyester 19% Nylon 13% Lurex'), []);
  assert.deepStrictEqual(rules('Blazer', '86% wool, 11% polyester, 2% cotton/rayon, and 1% acrylic.'), []);
  assert.deepStrictEqual(rules('Sweater', '65% Responsible Wool Standard (RWS) extrafine merino wool, 30% recycled nylon, 5% alpaca.'), []);
});

test('100% claims that cannot both be true', () => {
  assert.deepStrictEqual(rules('100% Cotton Tee', '60% cotton, 40% polyester'), ['material-conflict']);
  assert.deepStrictEqual(rules('100% Linen Shirt', 'Made of 100% cotton.'), ['material-conflict']);
  assert.deepStrictEqual(rules('100% Cotton Tee', 'Made of 100% organic cotton.'), []);
  assert.deepStrictEqual(rules('100% Cotton Tee', 'This is not 100% polyester.'), []);
  assert.deepStrictEqual(rules('100% Cotton Tee', 'Heather grey: 90% cotton, 10% viscose.'), []);
  assert.deepStrictEqual(rules('Tee', 'Choose 100% cotton or 100% linen.'), []);
  // Found on real stores: a part of the garment is not a second claim about the whole.
  assert.deepStrictEqual(rules('Hemp Short', '100% hemp. 100% cotton map pocketing.'), []);
  assert.deepStrictEqual(rules('100% Hemp Short', '100% cotton map pocketing.'), []);
});

test('title names a material that the text calls imitation', () => {
  assert.deepStrictEqual(rules('Leather Wallet', 'Made from PU leather.'), ['imitation-material']);
  assert.deepStrictEqual(rules('Gold Necklace', 'Gold plated brass chain.'), []);
  assert.deepStrictEqual(rules('Sterling Silver Ring', 'Silver plated brass.'), ['plated-metal']);
  assert.deepStrictEqual(rules('Solid 14k Gold Band', 'Gold vermeil finish.'), ['plated-metal']);
  assert.deepStrictEqual(rules('Sterling Silver Ring', 'Also available silver plated.'), []);
  assert.deepStrictEqual(rules('Vegan Leather Wallet', 'Made from vegan leather.'), []);
  assert.deepStrictEqual(rules('Faux Leather Wallet', 'Soft faux leather.'), []);
  assert.deepStrictEqual(rules('Leather Wallet', 'Unlike faux leather, it ages well.'), []);
  assert.deepStrictEqual(rules('Leather Boot', 'Synthetic leather lining.'), []);
});

test('pack counts', () => {
  assert.deepStrictEqual(rules('Jars Set of 6', 'This set of 4 jars.'), ['pack-count']);
  assert.deepStrictEqual(rules('Socks 3-Pack', 'Three pairs. 3 pack of crew socks.'), []);
  assert.deepStrictEqual(rules('Socks 3 Pack', 'Also sold as a 6 pack.', { options: [{ name: 'Size', values: ['3 pack', '6 pack'] }] }), []);
  assert.deepStrictEqual(rules('1000 Piece Puzzle', 'A 1000-piece puzzle.'), []);
});

test('volume and weight', () => {
  assert.deepStrictEqual(rules('Mug 350ml', 'Holds 250ml.'), ['size-mismatch']);
  assert.deepStrictEqual(rules('Bottle 1L', 'A 1000 ml bottle.'), []);
  assert.deepStrictEqual(rules('Bottle 12oz', 'Capacity 355 ml.'), []);
  assert.deepStrictEqual(rules('Coffee 1kg', 'Ships as 1,000 g of beans.'), []);
  assert.deepStrictEqual(rules('Shampoo 2 x 250ml', '500ml in total.'), []);
  assert.deepStrictEqual(rules('Protein 900g', '30g per serving, 24 g protein per scoop.'), []);
  assert.deepStrictEqual(rules('Tee 180g', '180g/m2 jersey. Shipping weight 250g.'), []);
  assert.deepStrictEqual(rules('5G Router', 'Weighs 400 g.'), []);
  assert.deepStrictEqual(rules('Cold Brewer 24oz', 'Makes 16oz of concentrate.'), []);
});

test('colour in the title against the colour option', () => {
  assert.deepStrictEqual(rules('Blue Mug', '', colour('White')), ['colour-option']);
  assert.deepStrictEqual(rules('Blue Mug', '', colour('Navy', 'White')), []);
  assert.deepStrictEqual(rules('Blue Mug', '', colour('Midnight')), []);
  assert.deepStrictEqual(rules('Green Tea Tin', '', colour('White')), []);
});

test('care instructions', () => {
  assert.deepStrictEqual(rules('Mug', 'Dishwasher safe. Hand wash only.'), ['care-conflict']);
  assert.deepStrictEqual(rules('Tee', 'Machine washable. Dry clean only.'), ['care-conflict']);
  assert.deepStrictEqual(rules('Bag', 'Waterproof. Not waterproof under pressure.'), ['care-conflict']);
  assert.deepStrictEqual(rules('Cushion', 'Cover is machine washable. Insert is hand wash only.'), []);
  assert.deepStrictEqual(rules('Mug', 'Not dishwasher safe. Hand wash only.'), []);
});

test('vegan claims', () => {
  assert.deepStrictEqual(rules('Vegan Balm', 'Made with beeswax.'), ['vegan-claim']);
  assert.deepStrictEqual(rules('Balm', 'Made with beeswax.', { tags: ['Vegan'] }), ['vegan-claim']);
  assert.deepStrictEqual(rules('Vegan Balm', 'No beeswax or lanolin.'), []);
  assert.deepStrictEqual(rules('Balm', 'Not vegan: contains beeswax.'), []);
});

test('--ignore skips a check', () => {
  assert.deepStrictEqual(checkProduct(product('Vegan Balm', 'Made with beeswax.'), { ignore: ['vegan-claim'] }), []);
});

test('html becomes one line per block', () => {
  assert.strictEqual(htmlToText('<ul><li>100&percnt; &amp; more</li><li>Two</li></ul><script>x()</script>'), '100&percnt; & more\nTwo');
});
