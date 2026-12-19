'use strict';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', times: '×', deg: '°', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"' };

function decodeEntities(text) {
  return String(text).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code) => {
    if (code[0] === '#') {
      const number = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return number <= 0x10ffff ? String.fromCodePoint(number) : whole;
    }
    const value = ENTITIES[code.toLowerCase()];
    return value === undefined ? whole : value;
  });
}

// Product description HTML to plain text, one line per block, so that two list items never read as one sentence.
function htmlToText(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<\/?(p|div|li|ul|ol|br|h[1-6]|tr|table|section|article|dt|dd)\b[^>]*>/gi, '\n')
      .replace(/<\/(td|th)>/gi, ' ')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t ]+/g, ' ')
    .replace(/ ?\n[\n ]*/g, '\n')
    .trim();
}

const sentences = (text) => String(text)
  .split(/\n|(?<=[.!?;])\s+(?=[A-Z0-9"(])/)
  .map((part) => part.trim())
  .filter(Boolean);

const normalize = (text) => String(text)
  .toLowerCase()
  .replace(/[‘’]/g, "'")
  .replace(/[“”]/g, '"')
  .replace(/\s+/g, ' ')
  .trim();

const NEGATION = /\b(no|not|never|non|without|unlike|instead of|free (?:of|from))\b[\s-]*(?:\w+[\s-]+){0,2}$/i;

// True when the words just before `index` turn the match into its opposite ("no beeswax").
const isNegated = (text, index) => NEGATION.test(text.slice(Math.max(0, index - 30), index));

module.exports = { decodeEntities, htmlToText, sentences, normalize, isNegated };
