'use strict';

// Every rule is deliberately narrow: it reports two statements on the same product that cannot
// both be true, and shows both. It does not decide which one is right.

const { sentences, isNegated } = require('./text');

const clip = (text) => (text.length > 220 ? `${text.slice(0, 217)}...` : text);
const evidence = (field, text) => ({ field, text: clip(text) });

// All the places a product says something, one entry per sentence or option.
function statements(product) {
  const list = [{ field: 'title', text: product.title }];
  for (const text of sentences(product.description)) list.push({ field: 'description', text });
  for (const option of product.options) {
    for (const value of option.values) list.push({ field: 'option', text: `${option.name}: ${value}` });
  }
  return list.filter((item) => item.text);
}

// Words that show a sentence is about one part of the product, so two different statements can both be true.
const PARTS = /\b(lining|lined|shell|trim|fill|filling|padding|sleeves?|body|rib|ribbing|collar|cuffs?|upper|outsole|insole|midsole|sole|cover|insert|core|face|back|front|outer|inner|pockets?|panel|contrast|top|bottom|base|pile|backing|mesh|waistband|lid|handles?|straps?|frame|pocketing|interfacing|binding|piping|thread|stitching|label|drawcord|laces?|elastic|yoke|placket|facing|gusset|hood|legs?|seat|colou?rs?|heather|marl|melange|grey|gray)\b/i;

// ---- materials ---------------------------------------------------------------------------------

const FIBRES = {
  cotton: 'cotton', polyester: 'polyester', nylon: 'nylon', polyamide: 'nylon', elastane: 'elastane',
  spandex: 'elastane', lycra: 'elastane', viscose: 'viscose', rayon: 'viscose', modal: 'modal',
  lyocell: 'lyocell', tencel: 'lyocell', linen: 'linen', hemp: 'hemp', wool: 'wool', merino: 'wool',
  'merino wool': 'wool', lambswool: 'wool', cashmere: 'cashmere', silk: 'silk', acrylic: 'acrylic',
  bamboo: 'bamboo', leather: 'leather', alpaca: 'alpaca', mohair: 'mohair',
  polypropylene: 'polypropylene', ramie: 'ramie', jute: 'jute', yak: 'yak', metal: 'metal',
  metallic: 'metal', 'other fibres': 'other', 'other fibers': 'other',
};
const ADJECTIVES = 'organic|recycled|pure|combed|ring[- ]spun|supima|pima|egyptian|mulberry|extra[- ]fine|fine|french|virgin|genuine|long[- ]staple|bci|better|natural|lenzing|responsible|regenerative';
const FIBRE_NAMES = Object.keys(FIBRES).sort((a, b) => b.length - a.length).join('|');
const COMPOSITION = new RegExp(`(\\d{1,3}(?:\\.\\d+)?)\\s?%\\s?(?:(?:${ADJECTIVES})[\\s-]+){0,3}(${FIBRE_NAMES})\\b(?:[\\s/-]+(lyocell|viscose|modal|rayon|wool)\\b)?`, 'gi');
const unmarked = (text) => text.replace(/[™®©]/g, '');
const CONNECTOR = /^\s*(?:[,/+&|-]|and)?\s*(?:and\s+)?$/i;

// Splits a sentence into compositions: "60% cotton, 40% polyester" is one, "shell 100% nylon,
// lining 100% polyester" is two.
function compositions(text) {
  const groups = [];
  let end = 0;
  for (const match of text.matchAll(COMPOSITION)) {
    // "TENCEL Lyocell" and "bamboo viscose" are one fibre, named by the second word.
    const part = { percent: Number(match[1]), fibre: FIBRES[(match[3] || match[2]).toLowerCase()] };
    const last = groups[groups.length - 1];
    if (last && CONNECTOR.test(text.slice(end, match.index))) last.parts.push(part);
    else groups.push({ parts: [part], index: match.index });
    end = match.index + match[0].length;
  }
  return groups;
}

function percentTotal(product) {
  const found = [];
  for (const { field, text } of statements(product)) {
    if (/\b(at least|up to|minimum|more than|over)\b/i.test(text)) continue;
    const plain = unmarked(text);
    const groups = compositions(plain);
    // A percentage of something unknown means the list may be complete and only look short.
    const understood = groups.reduce((sum, group) => sum + group.parts.length, 0);
    if ((plain.match(/%/g) || []).length > understood) continue;
    // One list can be split by words in between, so a sentence that reaches 100 overall is fine.
    const whole = groups.flatMap((group) => group.parts).reduce((sum, part) => sum + part.percent, 0);
    if (Math.abs(whole - 100) <= 0.5) continue;
    for (const group of groups) {
      if (group.parts.length < 2) continue;
      const total = group.parts.reduce((sum, part) => sum + part.percent, 0);
      if (Math.abs(total - 100) <= 0.5) continue;
      found.push({
        rule: 'percent-total',
        severity: total > 100 ? 'error' : 'check',
        message: `Composition adds up to ${Number(total.toFixed(2))}%, not 100%.`,
        evidence: [evidence(field, text)],
      });
    }
  }
  return found;
}

// Only a claim in the title is compared. Two sentences in a description often describe two parts
// of the product ("100% cotton pocketing"), which is not a contradiction.
function materialConflict(product) {
  const claim = compositions(unmarked(product.title)).find((g) => g.parts.length === 1 && g.parts[0].percent === 100);
  if (!claim) return [];
  const { fibre } = claim.parts[0];
  for (const { field, text } of statements(product)) {
    if (field === 'title' || PARTS.test(text) || /\bor\b/i.test(text)) continue;
    const plain = unmarked(text);
    for (const group of compositions(plain)) {
      if (isNegated(plain, group.index)) continue;
      const other = group.parts.find((part) => part.fibre !== fibre);
      if (!other || (group.parts.length === 1 && other.percent !== 100)) continue;
      return [{
        rule: 'material-conflict',
        severity: 'error',
        message: group.parts.length === 1
          ? `Title says 100% ${fibre}, the ${field} says 100% ${other.fibre}.`
          : `Title says 100% ${fibre}, the ${field} lists a blend with ${other.fibre}.`,
        evidence: [evidence('title', product.title), evidence(field, text)],
      }];
    }
  }
  return [];
}

// ---- title material against an imitation in the text -------------------------------------------

const REAL = ['leather', 'suede', 'silk', 'cashmere', 'wool', 'fur', 'linen', 'wood', 'wooden', 'marble'];
const FAKE_BEFORE = 'faux|vegan|imitation|synthetic|artificial|fake|pu|bonded|pvc';

function imitation(product) {
  const found = [];
  const all = statements(product);
  for (const material of REAL) {
    const inTitle = new RegExp(`(?<!(?:${FAKE_BEFORE})[\\s-])\\b${material}\\b(?![\\s-]*(?:look|effect|tone|toned|plated|colou?r|colou?red|feel|like|finish|free|print|grain|screen))`, 'i');
    if (!inTitle.test(product.title)) continue;
    const base = material === 'wooden' ? 'wood(?:en)?' : material;
    const fake = new RegExp(`\\b(?:${FAKE_BEFORE})[\\s-]+${base}\\b`, 'i');
    const softer = new RegExp(`\\b${base}[\\s-]+(?:look|effect|tone|toned|plated|feel|like|colou?red)\\b`, 'i');
    for (const { field, text } of all) {
      if (field === 'title' || PARTS.test(text)) continue;
      const strong = fake.exec(text);
      const match = strong || softer.exec(text);
      if (!match || isNegated(text, match.index)) continue;
      found.push({
        rule: 'imitation-material',
        severity: strong ? 'error' : 'check',
        message: `Title says "${material}", the ${field} says "${match[0]}".`,
        evidence: [evidence('title', product.title), evidence(field, text)],
      });
      break;
    }
  }
  return found;
}

// "Gold ring" commonly means the colour, so only a title that rules out plating is compared.
const SOLID = [
  { title: /\bsterling silver\b/i, plated: /\bsilver[\s-]plated\b/i },
  { title: /\bsolid silver\b/i, plated: /\bsilver[\s-]plated\b/i },
  { title: /\bsolid (?:\d{1,2}\s?k(?:t|arat)? )?gold\b/i, plated: /\b(?:gold[\s-]plated|gold[\s-]filled|gold vermeil)\b/i },
];

function platedMetal(product) {
  for (const { title, plated } of SOLID) {
    const claim = title.exec(product.title);
    if (!claim) continue;
    for (const { field, text } of statements(product)) {
      // "gold plated sterling silver" and "available in gold plated" describe something else.
      if (field !== 'description' || /\b(also|available|or|version|over)\b/i.test(text) || PARTS.test(text)) continue;
      const match = plated.exec(text);
      if (!match || isNegated(text, match.index)) continue;
      return [{
        rule: 'plated-metal',
        severity: 'error',
        message: `Title says "${claim[0]}", the description says "${match[0]}".`,
        evidence: [evidence('title', product.title), evidence(field, text)],
      }];
    }
  }
  return [];
}

// ---- pack counts -------------------------------------------------------------------------------

const PACK = /\b(?:pack|set|box|bundle)\s+of\s+(\d{1,4})\b|\b(\d{1,4})[\s-]?(?:pack|pk|pcs|pieces?)\b/gi;
const packCounts = (text) => [...String(text).matchAll(PACK)].map((m) => Number(m[1] || m[2]));

function packCount(product) {
  const wanted = packCounts(product.title);
  if (wanted.length === 0) return [];
  const offered = new Set(product.options.flatMap((o) => o.values).flatMap(packCounts));
  if (offered.size > 1) return [];
  const others = statements(product).filter((s) => s.field !== 'title')
    .map((s) => ({ ...s, counts: packCounts(s.text) }))
    .filter((s) => s.counts.length > 0);
  if (others.length === 0 || others.some((s) => s.counts.some((n) => wanted.includes(n)))) return [];
  return [{
    rule: 'pack-count',
    severity: 'error',
    message: `Title says ${wanted[0]}, the ${others[0].field} says ${others[0].counts[0]}.`,
    evidence: [evidence('title', product.title), evidence(others[0].field, others[0].text)],
  }];
}

// ---- volume and weight -------------------------------------------------------------------------

const UNITS = {
  ml: { volume: 1 }, cl: { volume: 10 }, l: { volume: 1000 }, litre: { volume: 1000 }, liter: { volume: 1000 },
  floz: { volume: 29.5735 }, oz: { volume: 29.5735, weight: 28.3495 },
  g: { weight: 1 }, gram: { weight: 1 }, kg: { weight: 1000 }, lb: { weight: 453.592 },
};
const AMOUNT = '(\\d{1,3}(?:,\\d{3})+|\\d+(?:[.,]\\d+)?)';
const MEASURE = new RegExp(`(?:(\\d{1,3})\\s?[x×]\\s?)?${AMOUNT}[\\s-]?(fl\\.?\\s?oz|[mM][lL]|cl|[lL](?!b)|litres?|liters?|oz|kg|grams?|g|lbs?)(?![\\w/])`, 'g');
const NOT_THE_PRODUCT = /\b(shipping|shipped|package|packaged|gross|max|maximum|up to|supports?|load|per|serving|add|use|weighs? less|under|over|about|approximately|yields?|makes|produces|brews)\b[^.]{0,20}$/i;

const toNumber = (text) => Number(/^\d{1,3}(,\d{3})+$/.test(text) ? text.replace(/,/g, '') : text.replace(',', '.'));

function measures(text) {
  const found = [];
  for (const match of String(text).matchAll(MEASURE)) {
    if (/^\s*per\b/i.test(text.slice(match.index + match[0].length))) continue;
    if (NOT_THE_PRODUCT.test(text.slice(0, match.index))) continue;
    let unit = match[3].toLowerCase().replace(/[.\s]/g, '');
    if (unit === 'litres' || unit === 'liters' || unit === 'grams' || unit === 'lbs') unit = unit.slice(0, -1);
    const factors = UNITS[unit];
    if (!factors) continue;
    const single = toNumber(match[2]);
    const amounts = match[1] ? [single, single * Number(match[1])] : [single];
    const values = {};
    for (const [dimension, factor] of Object.entries(factors)) values[dimension] = amounts.map((n) => n * factor);
    found.push({ label: match[0].trim(), values });
  }
  return found;
}

const comparable = (a, b) => Object.keys(a.values).some((d) => b.values[d]);
const same = (a, b) => Object.keys(a.values).some(
  (d) => b.values[d] && a.values[d].some((x) => b.values[d].some((y) => Math.abs(x - y) <= 0.03 * Math.max(x, y))),
);

function measureMismatch(product) {
  const titled = measures(product.title);
  if (titled.length === 0) return [];
  const others = [];
  for (const s of statements(product)) {
    if (s.field === 'title') continue;
    for (const measure of measures(s.text)) {
      if (titled.some((t) => comparable(t, measure))) others.push({ ...s, measure });
    }
  }
  if (others.length === 0 || others.some((o) => titled.some((t) => same(t, o.measure)))) return [];
  return [{
    rule: 'size-mismatch',
    severity: 'check',
    message: `Title says ${titled[0].label}, the ${others[0].field} says ${others[0].measure.label}.`,
    evidence: [evidence('title', product.title), evidence(others[0].field, others[0].text)],
  }];
}

// ---- colour ------------------------------------------------------------------------------------

const FAMILIES = {
  black: ['black'], white: ['white', 'ivory'], red: ['red', 'burgundy', 'maroon', 'crimson', 'wine', 'scarlet'],
  blue: ['blue', 'navy', 'cobalt', 'indigo', 'teal', 'denim', 'turquoise', 'aqua'],
  green: ['green', 'olive', 'sage', 'khaki', 'emerald', 'mint', 'forest', 'teal'],
  pink: ['pink', 'blush', 'fuchsia', 'rose', 'magenta'], grey: ['grey', 'gray', 'charcoal', 'slate', 'silver', 'graphite'],
  brown: ['brown', 'tan', 'chocolate', 'camel', 'mocha', 'walnut', 'chestnut'], yellow: ['yellow', 'mustard', 'gold', 'lemon'],
  purple: ['purple', 'lilac', 'lavender', 'plum', 'violet', 'mauve'], orange: ['orange', 'rust', 'terracotta', 'coral', 'peach'],
  beige: ['beige', 'cream', 'ivory', 'natural', 'sand', 'stone', 'oatmeal', 'ecru', 'taupe'],
};
const TITLE_COLOURS = /\b(black|white|red|blue|green|pink|grey|gray|brown|yellow|purple|orange|navy|beige)\b/gi;
const NOT_A_COLOUR = /\b(black friday|white wine|red wine|green tea|black tea|white tea|rose gold|blue light|red light|black pepper|white chocolate|orange juice|green coffee|black seed)\b/gi;

const familiesOf = (text) => {
  const words = text.toLowerCase().split(/[^a-z]+/);
  return Object.keys(FAMILIES).filter((family) => FAMILIES[family].some((word) => words.includes(word)));
};

function colourOption(product) {
  const option = product.options.find((o) => /^\s*colou?r\s*$/i.test(o.name));
  if (!option || option.values.length === 0) return [];
  const named = [...product.title.replace(NOT_A_COLOUR, ' ').matchAll(TITLE_COLOURS)].map((m) => m[1]);
  if (named.length === 0) return [];
  const offered = option.values.map(familiesOf);
  // A value such as "Midnight" could be any colour, so the rule only speaks when it knows them all.
  if (offered.some((families) => families.length === 0)) return [];
  const have = new Set(offered.flat());
  if (named.some((word) => familiesOf(word).some((family) => have.has(family)))) return [];
  return [{
    rule: 'colour-option',
    severity: 'check',
    message: `Title says ${named[0]}, no ${option.name} option matches.`,
    evidence: [evidence('title', product.title), evidence('option', `${option.name}: ${option.values.join(', ')}`)],
  }];
}

// ---- care and claims ---------------------------------------------------------------------------

const CARE = [
  { label: 'machine washable', yes: /\bmachine[\s-]washable\b/i, no: /\b(hand[\s-]wash(?:ing)? only|dry[\s-]clean(?:ing)? only|do not machine[\s-]wash)\b/i },
  { label: 'dishwasher safe', yes: /\bdishwasher[\s-]safe\b/i, no: /\b(hand[\s-]wash(?:ing)? only|do not (?:use in |put in )?(?:the )?dishwasher)\b/i },
  { label: 'microwave safe', yes: /\bmicrowave[\s-]safe\b/i, no: /\bdo not (?:use in (?:the )?)?microwave\b/i },
  { label: 'waterproof', yes: /\bwaterproof\b/i, no: /\bwater[\s-]resistant only\b/i },
];

function careConflict(product) {
  const found = [];
  const all = statements(product).filter((s) => !PARTS.test(s.text));
  for (const { label, yes, no } of CARE) {
    let claim;
    let denial;
    for (const s of all) {
      const positive = yes.exec(s.text);
      if (positive && !/\b(not|non)\b[\s-]*$/i.test(s.text.slice(0, positive.index))) claim = claim || s;
      else if (positive) denial = denial || s;
      if (no.test(s.text)) denial = denial || s;
    }
    if (!claim || !denial) continue;
    found.push({
      rule: 'care-conflict',
      severity: 'error',
      message: `Says ${label} and also says it is not.`,
      evidence: [evidence(claim.field, claim.text), evidence(denial.field, denial.text)],
    });
  }
  return found;
}

const ANIMAL = /\b(genuine leather|real leather|full[\s-]grain leather|top[\s-]grain leather|merino|lambswool|beeswax|lanolin|cashmere|mulberry silk|goose down|duck down|mohair|alpaca wool|100% (?:wool|silk|leather))\b/i;

function claimConflict(product) {
  const all = statements(product);
  const tagged = product.tags.find((tag) => /\bvegan\b/i.test(tag));
  const claim = all.find((s) => {
    const match = /\bvegan\b/i.exec(s.text);
    return match && !isNegated(s.text, match.index);
  }) || (tagged && { field: 'tags', text: tagged });
  if (!claim) return [];
  for (const s of all) {
    const match = ANIMAL.exec(s.text);
    if (!match || isNegated(s.text, match.index) || /\b(faux|imitation|synthetic|vegan)\b/i.test(s.text)) continue;
    return [{
      rule: 'vegan-claim',
      severity: 'error',
      message: `Sold as vegan, but the ${s.field} names ${match[0].toLowerCase()}.`,
      evidence: [evidence(claim.field, claim.text), evidence(s.field, s.text)],
    }];
  }
  return [];
}

const RULES = {
  'percent-total': percentTotal,
  'material-conflict': materialConflict,
  'imitation-material': imitation,
  'plated-metal': platedMetal,
  'pack-count': packCount,
  'size-mismatch': measureMismatch,
  'colour-option': colourOption,
  'care-conflict': careConflict,
  'vegan-claim': claimConflict,
};

function checkProduct(product, { ignore = [] } = {}) {
  return Object.entries(RULES)
    .filter(([name]) => !ignore.includes(name))
    .flatMap(([, rule]) => rule(product));
}

module.exports = { RULES, checkProduct, compositions, measures, packCounts };
