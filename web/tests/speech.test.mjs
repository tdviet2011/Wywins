import test from 'node:test';
import assert from 'node:assert/strict';
import { speechChunks, speechTextAt } from '../src/lib/speech.ts';

test('long narration keeps every word in order across bounded speech chunks', () => {
  const text = 'Đọc rõ lời giảng. Tiếp theo, kiểm tra dữ liệu và đối chiếu nguồn. '.repeat(35).trim();
  const chunks = speechChunks(text);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length > 0 && chunk.length <= 200));
  assert.equal(chunks.join(' ').replace(/\s+/g, ' '), text);
});

test('speech chunks handle empty scripts and long passages without punctuation', () => {
  assert.deepEqual(speechChunks('  \n '), []);
  const text = 'dữ liệu '.repeat(90).trim();
  const chunks = speechChunks(text);
  assert.ok(chunks.every((chunk) => chunk.length <= 200 && !/^liệu/.test(chunk)));
  assert.equal(chunks.join(' '), text);
  assert.equal(speechChunks('a'.repeat(450)).join(''), 'a'.repeat(450));
});

test('browser narration resumes at the sentence near the timeline', () => {
  const text = 'Đầu tiên, thu thập dữ liệu. Tiếp theo, chuẩn hóa định dạng.';
  assert.equal(speechTextAt(text, 0), text);
  assert.equal(speechTextAt(text, .75), 'Tiếp theo, chuẩn hóa định dạng.');
});

test('browser narration stays on whole words during long unpunctuated passages', () => {
  const beginning = 'dữ liệu '.repeat(30);
  const text = beginning + 'kiểm tra dữ liệu';
  assert.equal(speechTextAt(text, (beginning.length + 2) / text.length), 'kiểm tra dữ liệu');
});
