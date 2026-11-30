import { memo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { mathParts } from '@/lib/math';
import '@/styles/math.css';

/** Render equations locally. Invalid formulas remain readable text instead of breaking the quiz. */
export const MathText = memo(function MathText({ text, className = '' }: { text: string; className?: string }) {
  return <span className={`math-text ${className}`}>{mathParts(text).map((part, i) => {
    if (!part.math) return part.text;
    try {
      const html = katex.renderToString(part.text, {
        displayMode: part.display, output: 'htmlAndMathml', throwOnError: true,
        trust: false, strict: 'ignore', maxExpand: 200, maxSize: 20,
      });
      return <span key={i} className={`math-fragment${part.display ? ' math-display' : ''}`} dangerouslySetInnerHTML={{ __html: html }} />;
    } catch {
      return <span key={i}>{part.source ?? part.text}</span>;
    }
  })}</span>;
});
