type Token =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' }
  | { type: 'question' }
  | { type: 'colon' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        numStr += expr[i++];
      }
      const val = Number(numStr);
      if (Number.isNaN(val)) {
        throw new Error(`無效數字：${numStr}`);
      }
      tokens.push({ type: 'num', value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        id += expr[i++];
      }
      tokens.push({ type: 'ident', value: id });
      continue;
    }
    const two = expr.slice(i, i + 2);
    if (['>=', '<=', '==', '!=', '&&', '||'].includes(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if (['+', '-', '*', '/', '%', '>', '<', '!'].includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if (ch === '?') {
      tokens.push({ type: 'question' });
      i++;
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'colon' });
      i++;
      continue;
    }
    throw new Error(`不支援的符號：${ch}`);
  }
  return tokens;
}

export function evaluateFormulaExpression(
  expr: string,
  vars: Record<string, number>
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = expr.trim();
  if (!trimmed) {
    return { ok: false, error: '公式不可空白' };
  }

  try {
    const tokens = tokenize(trimmed);
    let pos = 0;

    const peek = (): Token | undefined => tokens[pos];
    const consume = (): Token => tokens[pos++];

    const parseTernary = (): number => {
      const cond = parseOr();
      const t = peek();
      if (t?.type === 'question') {
        consume();
        const whenTrue = parseTernary();
        const colon = peek();
        if (colon?.type !== 'colon') {
          throw new Error('三元運算缺少 ":"');
        }
        consume();
        const whenFalse = parseTernary();
        return cond !== 0 ? whenTrue : whenFalse;
      }
      return cond;
    };

    const parseOr = (): number => {
      let left = parseAnd();
      while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '||') {
        consume();
        const right = parseAnd();
        left = left !== 0 || right !== 0 ? 1 : 0;
      }
      return left;
    };

    const parseAnd = (): number => {
      let left = parseEquality();
      while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '&&') {
        consume();
        const right = parseEquality();
        left = left !== 0 && right !== 0 ? 1 : 0;
      }
      return left;
    };

    const parseEquality = (): number => {
      let left = parseRelational();
      while (
        peek()?.type === 'op' &&
        ['==', '!='].includes((peek() as { type: 'op'; value: string }).value)
      ) {
        const op = (consume() as { type: 'op'; value: string }).value;
        const right = parseRelational();
        left = op === '==' ? (Math.abs(left - right) < 1e-6 ? 1 : 0) : Math.abs(left - right) >= 1e-6 ? 1 : 0;
      }
      return left;
    };

    const parseRelational = (): number => {
      let left = parseAddSub();
      while (
        peek()?.type === 'op' &&
        ['>', '>=', '<', '<='].includes((peek() as { type: 'op'; value: string }).value)
      ) {
        const op = (consume() as { type: 'op'; value: string }).value;
        const right = parseAddSub();
        if (op === '>') left = left > right ? 1 : 0;
        else if (op === '>=') left = left >= right ? 1 : 0;
        else if (op === '<') left = left < right ? 1 : 0;
        else left = left <= right ? 1 : 0;
      }
      return left;
    };

    const parseAddSub = (): number => {
      let left = parseMulDiv();
      while (
        peek()?.type === 'op' &&
        ['+', '-'].includes((peek() as { type: 'op'; value: string }).value)
      ) {
        const op = (consume() as { type: 'op'; value: string }).value;
        const right = parseMulDiv();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };

    const parseMulDiv = (): number => {
      let left = parseUnary();
      while (
        peek()?.type === 'op' &&
        ['*', '/', '%'].includes((peek() as { type: 'op'; value: string }).value)
      ) {
        const op = (consume() as { type: 'op'; value: string }).value;
        const right = parseUnary();
        if (op === '*') left = left * right;
        else if (op === '/') {
          if (right === 0) throw new Error('除數不可為 0');
          left = left / right;
        } else {
          left = left % right;
        }
      }
      return left;
    };

    const parseUnary = (): number => {
      const t = peek();
      if (t?.type === 'op' && (t.value === '-' || t.value === '+' || t.value === '!')) {
        consume();
        const val = parseUnary();
        if (t.value === '-') return -val;
        if (t.value === '!') return val === 0 ? 1 : 0;
        return val;
      }
      return parsePrimary();
    };

    const parsePrimary = (): number => {
      const t = peek();
      if (!t) throw new Error('運算式未完成');

      if (t.type === 'num') {
        consume();
        return t.value;
      }

      if (t.type === 'ident') {
        consume();
        const name = t.value;
        // Function call
        if (peek()?.type === 'paren' && (peek() as { type: 'paren'; value: '(' | ')' }).value === '(') {
          consume();
          const args: number[] = [];
          if (!(peek()?.type === 'paren' && (peek() as { type: 'paren'; value: '(' | ')' }).value === ')')) {
            args.push(parseTernary());
            while (peek()?.type === 'comma') {
              consume();
              args.push(parseTernary());
            }
          }
          const close = peek();
          if (close?.type !== 'paren' || close.value !== ')') {
            throw new Error(`函式 ${name} 缺少右括號 ")"`);
          }
          consume();
          return callBuiltin(name, args);
        }

        if (name in vars) {
          return vars[name];
        }
        throw new Error(`未知變數：${name}`);
      }

      if (t.type === 'paren' && t.value === '(') {
        consume();
        const val = parseTernary();
        const close = peek();
        if (close?.type !== 'paren' || close.value !== ')') {
          throw new Error('缺少右括號 ")"');
        }
        consume();
        return val;
      }

      throw new Error('無效的運算式結構');
    };

    const result = parseTernary();
    if (pos < tokens.length) {
      throw new Error('運算式末尾有多餘字元');
    }
    if (!Number.isFinite(result)) {
      throw new Error('運算結果無效');
    }
    return { ok: true, value: Number(result.toFixed(2)) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : '公式語法錯誤',
    };
  }
}

function callBuiltin(name: string, args: number[]): number {
  switch (name.toLowerCase()) {
    case 'min':
      if (args.length < 1) throw new Error('min 至少需要 1 個參數');
      return Math.min(...args);
    case 'max':
      if (args.length < 1) throw new Error('max 至少需要 1 個參數');
      return Math.max(...args);
    case 'sum':
      if (args.length < 1) throw new Error('sum 至少需要 1 個參數');
      return args.reduce((acc, v) => acc + v, 0);
    case 'avg':
      if (args.length < 1) throw new Error('avg 至少需要 1 個參數');
      return args.reduce((acc, v) => acc + v, 0) / args.length;
    case 'abs':
      if (args.length !== 1) throw new Error('abs 需要 1 個參數');
      return Math.abs(args[0]);
    case 'round':
      if (args.length === 1) return Math.round(args[0]);
      if (args.length === 2) {
        const factor = Math.pow(10, args[1]);
        return Math.round(args[0] * factor) / factor;
      }
      throw new Error('round 需要 1 或 2 個參數');
    case 'clamp':
      if (args.length !== 3) throw new Error('clamp 需要 (x, min, max)');
      return Math.min(args[2], Math.max(args[1], args[0]));
    default:
      throw new Error(`不支援的函式：${name}`);
  }
}
