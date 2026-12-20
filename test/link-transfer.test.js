import test from 'node:test';
import assert from 'node:assert/strict';
import { linksToText, parseLinksText } from '../public/js/link-transfer.js';

const URL_A = 'https://www.vinted.fr/catalog?search_text=nike&order=newest';
const URL_B = 'https://www.vinted.fr/catalog?search_text=jordan&order=newest';

test('linksToText writes one link per line without blanks or duplicates', () => {
  assert.equal(linksToText([]), '');
  assert.equal(linksToText(['', '  ']), '');
  assert.equal(
    linksToText([URL_A, ` ${URL_B} `, URL_A, '', '  ']),
    `${URL_A}\n${URL_B}\n`,
  );
});

test('parseLinksText reads one link per line and ignores blanks and duplicates', () => {
  assert.deepEqual(parseLinksText(''), []);
  assert.deepEqual(parseLinksText('\uFEFF'), []);
  assert.deepEqual(
    parseLinksText(`\uFEFF${URL_A}\r\n\r\n  ${URL_B}  \n${URL_A}\n`),
    [URL_A, URL_B],
  );
  assert.equal(
    linksToText(parseLinksText(`${URL_B}\n${URL_A}`)),
    `${URL_B}\n${URL_A}\n`,
  );
});
