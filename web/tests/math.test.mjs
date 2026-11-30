import test from 'node:test';
import assert from 'node:assert/strict';
import { mathParts, hasMath } from '../src/lib/math.ts';

test('Vietnamese question keeps prose and renders inline variable separately', () => {
  const parts = mathParts('Tần số cắt $f_c$ được tính thế nào?');
  assert.equal(parts[0].text, 'Tần số cắt ');
  assert.equal(parts[1].text, 'f_c');
  assert.equal(parts[1].math, true);
  assert.equal(parts[2].text, ' được tính thế nào?');
});

test('legacy answer from the screenshot is treated as an entire equation', () => {
  const answer = String.raw`f_c = \frac{1}{2\pi RC}`;
  assert.deepEqual(mathParts(answer), [{ text: answer, math: true, display: false }]);
});

test('supports Word-style LaTeX delimiters, display fractions, powers and matrices', () => {
  const text = String.raw`A \(x^2\) B \[\frac{1}{2}\] C $$\begin{pmatrix}1&0\\0&1\end{pmatrix}$$`;
  const equations = mathParts(text).filter(p => p.math);
  assert.equal(equations.length, 3);
  assert.deepEqual(equations.map(p => p.display), [false, true, true]);
});

test('unmatched delimiters and ordinary currency stay as text', () => {
  for (const text of ['Giá $5 và $10', 'Giá $100', 'Chưa đóng $x^2', 'Tiền 100.000 đồng']) {
    assert.equal(hasMath(text), false);
    assert.equal(mathParts(text).map(p => p.text).join(''), text);
  }
});

test('escaped dollar does not start math and malformed math retains its original source', () => {
  assert.equal(hasMath(String.raw`Giá \$5`), false);
  const [part] = mathParts(String.raw`\(\frac{1}{\)`);
  assert.equal(part.source, String.raw`\(\frac{1}{\)`);
});
