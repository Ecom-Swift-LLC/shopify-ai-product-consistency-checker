'use strict';

const { toCsv } = require('./csv');

const oneLine = (text) => String(text).replace(/\s+/g, ' ').trim();
const md = (text) => oneLine(text).replace(/[\\`*_[\]<>|]/g, '\\$&');

// Spreadsheets run cells that start with these characters as formulas. Product text is not trusted.
const safeCell = (text) => (/^[=+\-@]/.test(text) ? `'${text}` : text);

function countByRule(results) {
  const counts = new Map();
  for (const { findings } of results) {
    for (const finding of findings) counts.set(finding.rule, (counts.get(finding.rule) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

const errorsIn = (result) => result.findings.filter((f) => f.severity === 'error').length;
// Products with certain contradictions first.
const ordered = (results) => results
  .filter((r) => r.findings.length > 0)
  .sort((a, b) => errorsIn(b) - errorsIn(a) || b.findings.length - a.findings.length || a.product.handle.localeCompare(b.product.handle));

function toMarkdown(results, { source, checked }) {
  const flagged = ordered(results);
  const lines = [
    '# Product consistency report',
    '',
    `Source: ${md(source)}. Products checked: ${checked}. Products with findings: ${flagged.length}.`,
    '',
  ];
  if (flagged.length === 0) {
    lines.push('No contradictions found by the checks that ran. That is not proof the listings are correct.', '');
    return lines.join('\n');
  }
  lines.push('| Check | Findings |', '| --- | ---: |');
  for (const [rule, count] of countByRule(results)) lines.push(`| ${rule} | ${count} |`);
  lines.push('');
  for (const { product, findings } of flagged) {
    lines.push(`## ${md(product.title || product.handle)}`, '');
    lines.push(product.url ? product.url : `Handle: \`${oneLine(product.handle).replace(/`/g, '')}\``, '');
    for (const finding of findings) {
      lines.push(`- **${finding.severity}** (${finding.rule}): ${md(finding.message)}`);
      for (const item of finding.evidence) lines.push(`  - ${item.field}: "${md(item.text)}"`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function toCsvReport(results) {
  const rows = [['handle', 'title', 'severity', 'check', 'message', 'field_1', 'text_1', 'field_2', 'text_2', 'url']];
  for (const { product, findings } of ordered(results)) {
    for (const finding of findings) {
      const [first, second = { field: '', text: '' }] = finding.evidence;
      rows.push([
        product.handle, product.title, finding.severity, finding.rule, finding.message,
        first.field, first.text, second.field, second.text, product.url,
      ].map((value) => safeCell(oneLine(value))));
    }
  }
  return toCsv(rows);
}

function toJson(results, { source, checked }) {
  return `${JSON.stringify({
    source,
    checked,
    products: ordered(results).map(({ product, findings }) => ({ handle: product.handle, title: product.title, url: product.url, findings })),
  }, null, 2)}\n`;
}

module.exports = { toMarkdown, toCsvReport, toJson, countByRule };
