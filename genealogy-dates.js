(function (root) {
  'use strict';

  const months = Object.freeze({
    JAN: 'janeiro', FEB: 'fevereiro', MAR: 'março', APR: 'abril',
    MAY: 'maio', JUN: 'junho', JUL: 'julho', AUG: 'agosto',
    SEP: 'setembro', OCT: 'outubro', NOV: 'novembro', DEC: 'dezembro'
  });

  function formatQualifiedDate(value) {
    const raw = String(value ?? '').trim();
    const match = raw.match(/^(ABT|BEF|AFT)\\s+(.+)$/i);
    if (!match) return '';

    const qualifier = match[1].toUpperCase();
    const sourceDate = match[2].trim();
    const parsed = sourceDate.match(/^(?:(\\d{1,2})\\s+)?(?:(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\\s+)?(\\d{3,4})$/i);
    let date = sourceDate;

    if (parsed) {
      const [, day, month, year] = parsed;
      date = (day ? Number(day) + ' de ' : '')
        + (month ? months[month.toUpperCase()] + ' de ' : '')
        + year;
    }

    const prefix = qualifier === 'ABT' ? 'c.'
      : qualifier === 'BEF' ? 'antes de'
      : 'depois de';
    return prefix + ' ' + date;
  }

  function forEvent(person, event) {
    if (!person) return '';
    const birth = event === 'birth';
    const year = birth ? person.birthYear : person.deathYear;
    if (year !== null && year !== undefined) return String(year);
    return formatQualifiedDate(birth ? person.birthDate : person.deathDate);
  }

  function line(person) {
    return (forEvent(person, 'birth') || '?') + ' — '
      + (forEvent(person, 'death') || '?');
  }

  const api = Object.freeze({ formatQualifiedDate, forEvent, line });
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.GenealogyDates = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
