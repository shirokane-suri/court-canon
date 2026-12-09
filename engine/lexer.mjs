// SPDX-License-Identifier: Apache-2.0
/**
 * CourtCanon DSL (.canon v0.1) Lexer
 * Emits tokens with exact line/column spans for clear syntax diagnostics.
 */

export class CanonSyntaxError extends Error {
  constructor(message, line, col) {
    super(`Line ${line}, Col ${col}: ${message}`);
    this.name = 'CanonSyntaxError';
    this.line = line;
    this.col = col;
  }
}

export function tokenize(source) {
  const tokens = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const peek = (offset = 0) => source[i + offset] ?? '';
  const advance = () => {
    const ch = source[i++];
    if (ch === '\n') {
      line++;
      col = 1;
    } else {
      col++;
    }
    return ch;
  };

  while (i < source.length) {
    const ch = peek();

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      advance();
      continue;
    }

    // Comments: # ... or // ...
    if (ch === '#' || (ch === '/' && peek(1) === '/')) {
      while (i < source.length && peek() !== '\n') advance();
      continue;
    }

    const startLine = line;
    const startCol = col;

    // String literal "..."
    if (ch === '"') {
      advance();
      let val = '';
      while (i < source.length && peek() !== '"') {
        if (peek() === '\\') {
          advance();
          val += advance();
        } else {
          val += advance();
        }
      }
      if (peek() !== '"') {
        throw new CanonSyntaxError('Unterminated string literal', startLine, startCol);
      }
      advance();
      tokens.push({ type: 'STRING', value: val, line: startLine, col: startCol });
      continue;
    }

    // Multi-char operators
    const three = source.slice(i, i + 3);
    if (three === '<->') {
      advance(); advance(); advance();
      tokens.push({ type: 'SYM', value: '<->', line: startLine, col: startCol });
      continue;
    }
    const two = source.slice(i, i + 2);
    if (two === '->' || two === '=>' || two === '..' || two === '==' || two === '!=' || two === '&&' || two === '||') {
      advance(); advance();
      tokens.push({ type: 'SYM', value: two, line: startLine, col: startCol });
      continue;
    }

    // Single-char punctuation
    if ('{}[]():,@+-'.includes(ch)) {
      advance();
      tokens.push({ type: 'SYM', value: ch, line: startLine, col: startCol });
      continue;
    }

    // Number or TimeLit (e.g., 0.8s, 2.4, 3P, 2P)
    if (/[0-9]/.test(ch)) {
      let raw = '';
      while (i < source.length && /[0-9]/.test(peek())) raw += advance();
      if (peek() === '.' && /[0-9]/.test(peek(1))) {
        raw += advance();
        while (i < source.length && /[0-9]/.test(peek())) raw += advance();
      }
      if (peek() === 's' && !/[A-Za-z0-9_]/.test(peek(1))) {
        advance();
        tokens.push({ type: 'TIME', value: parseFloat(raw), raw: `${raw}s`, line: startLine, col: startCol });
        continue;
      }
      if (peek() === 'P' && !/[A-Za-z0-9_]/.test(peek(1))) {
        raw += advance();
        tokens.push({ type: 'IDENT', value: raw, line: startLine, col: startCol });
        continue;
      }
      tokens.push({ type: 'NUMBER', value: parseFloat(raw), raw, line: startLine, col: startCol });
      continue;
    }

    // Dot (member access)
    if (ch === '.') {
      advance();
      tokens.push({ type: 'SYM', value: '.', line: startLine, col: startCol });
      continue;
    }

    // Identifiers / Keywords
    if (/[A-Za-z_]/.test(ch)) {
      let ident = '';
      while (i < source.length && /[A-Za-z0-9_]/.test(peek())) ident += advance();
      tokens.push({ type: 'IDENT', value: ident, line: startLine, col: startCol });
      continue;
    }

    throw new CanonSyntaxError(`Unexpected character '${ch}'`, startLine, startCol);
  }

  tokens.push({ type: 'EOF', value: '', line, col });
  return tokens;
}
