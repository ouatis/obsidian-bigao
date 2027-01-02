import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectSegmenterLocale, diffWordsWithTokenizer, tokenizeWords } from './word_diff.ts';

test('Chinese segmentation highlights the changed word rather than the whole line', () => {
  const changes = diffWordsWithTokenizer('我喜欢蓝色', '我喜欢红色', (text) => tokenizeWords(text, true));
  assert.deepEqual(changes.filter((change) => change.added), [
    { value: '红色', added: true, removed: false },
  ]);
});

test('segmenter locale adapts to Japanese, Korean, Traditional/Simplified Chinese, and Latin', () => {
  assert.equal(detectSegmenterLocale('私は青い空が好きです', 'zh-cn'), 'ja');
  assert.equal(detectSegmenterLocale('나는 파란 하늘을 좋아한다', 'zh-cn'), 'ko');
  assert.equal(detectSegmenterLocale('我喜歡藍色', 'zh-tw'), 'zh-Hant');
  assert.equal(detectSegmenterLocale('我喜欢蓝色', 'zh-cn'), 'zh-Hans');
  assert.equal(detectSegmenterLocale('the bright moon', 'zh-cn'), 'en');
  assert.equal(tokenizeWords('私は青い空が好きです', true).join(''), '私は青い空が好きです');
});

test('whitespace-only changes are treated as equivalent', () => {
  const changes = diffWordsWithTokenizer('one word', 'one   word', (text) => tokenizeWords(text, false));
  assert.ok(changes.every((change) => !change.added && !change.removed));
});

test('fallback tokenization preserves source text when joined', () => {
  const source = `a\tb (c)\n中文`;
  assert.equal(tokenizeWords(source, false).join(''), source);
});

test('falls back cleanly to whole-line diff on very long single lines without stalling', () => {
  const left = Array.from({ length: 2000 }, (_, i) => `old${i}`).join(' ');
  const right = Array.from({ length: 2000 }, (_, i) => `new${i}`).join(' ');
  const started = performance.now();
  const changes = diffWordsWithTokenizer(left, right);
  const elapsed = performance.now() - started;
  assert.equal(changes.length, 2);
  assert.equal(changes[0].removed, true);
  assert.equal(changes[1].added, true);
  assert.ok(elapsed < 250, `Expected bounded word diff, took ${elapsed.toFixed(1)}ms`);
});
