import test from 'node:test';
import assert from 'node:assert/strict';
import { readingSpans } from '../public/reading-spans.js';

function trail(text, word, locale) {
  const start = text.indexOf(word);
  const span = readingSpans(text, locale).find(item => item.wordStart === start);
  assert.ok(span, `No range found for ${word}`);
  return text.slice(span.start, span.end);
}

test('includes the entire hovered word, but no following word', () => {
  assert.equal(trail('All the interesting bits.', 'interesting'), 'All the interesting');
});
test('starts at the current sentence, not the paragraph', () => {
  assert.equal(trail('Read less. Know more about our world.', 'about'), 'Know more about');
});
test('supports inline boundaries and attached closing punctuation', () => {
  assert.equal(trail('Read less. Know more.', 'more'), 'Know more.');
  assert.equal(trail('He said “keep exploring.” Next sentence.', 'exploring'), 'He said “keep exploring.”');
});
test('decimal points do not start new sentences', () => {
  assert.equal(trail('Earth is 4.5 billion years old. It is home.', 'years'), 'Earth is 4.5 billion years');
});
test('handles Unicode text with UTF-16 offsets and words without spaces', () => {
  assert.equal(trail('A 🌍 worth exploring. More tomorrow.', 'exploring'), 'A 🌍 worth exploring.');
  const chinese = readingSpans('你好世界。学习新事物。', 'zh');
  assert.ok(chinese.some(span => span.start === 5));
  assert.ok(chinese.every(span => span.end > span.wordStart));
});
test('ignores leading whitespace, empty text and punctuation-only text', () => {
  assert.equal(trail('   A clear overview.', 'clear'), 'A clear');
  assert.deepEqual(readingSpans(''), []);
  assert.deepEqual(readingSpans(' ✳ / + '), []);
});
