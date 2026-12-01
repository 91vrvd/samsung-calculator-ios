// Decimal arithmetic uses integers so common amounts such as 0.1 + 0.2 stay exact.
const TEN = 10n;

export function decimal(value) {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(value).trim());
  if (!match) throw new Error('请输入有效数字');
  const fraction = match[3] || '';
  if (fraction.length > 12) throw new Error('最多输入 12 位小数');
  return normalize({
    n: BigInt((match[1] || '') + match[2] + fraction),
    scale: fraction.length
  });
}

function normalize(value) {
  let { n, scale } = value;
  while (scale > 0 && n % TEN === 0n) {
    n /= TEN;
    scale--;
  }
  return { n, scale };
}

function align(a, b) {
  const scale = Math.max(a.scale, b.scale);
  return [a.n * TEN ** BigInt(scale - a.scale), b.n * TEN ** BigInt(scale - b.scale), scale];
}

export function decimalString(value) {
  const { n, scale } = normalize(value);
  if (scale === 0) return n.toString();
  const negative = n < 0n;
  const digits = (negative ? -n : n).toString().padStart(scale + 1, '0');
  const result = `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
  return negative ? `-${result}` : result;
}

export function calculate(left, operator, right, divisionDigits = 4) {
  const a = decimal(left);
  const b = decimal(right);
  if (operator === '+' || operator === '-') {
    const [x, y, scale] = align(a, b);
    return decimalString({ n: operator === '+' ? x + y : x - y, scale });
  }
  if (operator === '×') return decimalString({ n: a.n * b.n, scale: a.scale + b.scale });
  if (operator === '÷') {
    if (b.n === 0n) throw new Error('不能除以 0');
    const digits = Math.max(0, Math.min(12, Number(divisionDigits)));
    const numerator = a.n * TEN ** BigInt(digits + b.scale);
    const denominator = b.n * TEN ** BigInt(a.scale);
    const quotient = numerator / denominator;
    const remainder = numerator % denominator;
    const sameSign = (numerator < 0n) === (denominator < 0n);
    const rounded = remainder !== 0n && (remainder < 0n ? -remainder : remainder) * 2n >= (denominator < 0n ? -denominator : denominator)
      ? quotient + (sameSign ? 1n : -1n)
      : quotient;
    return decimalString({ n: rounded, scale: digits });
  }
  throw new Error('不支持的运算符');
}

export function sumValues(values) {
  let sum = { n: 0n, scale: 0 };
  for (const value of values) {
    const [a, b, scale] = align(sum, decimal(value));
    sum = normalize({ n: a + b, scale });
  }
  return decimalString(sum);
}

export function formatNumber(value, grouping = false) {
  const [whole, fractional] = String(value).split('.');
  const formatted = grouping ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : whole;
  return fractional === undefined ? formatted : `${formatted}.${fractional}`;
}

export function appendExpressionOperator(expression, operator) {
  const current = String(expression);
  if (!['+', '−', '×', '÷'].includes(operator)) return current;
  if (!current) return operator === '−' ? '−' : '';
  const last = current.at(-1);
  if (last === '(') return operator === '−' ? `${current}−` : current;
  if (last === '−' && (current.length === 1 || /[+−×÷(]/.test(current.at(-2)))) {
    if (operator === '−') return current;
    if (current.length === 1 || current.at(-2) === '(') return current;
    return `${current.slice(0, -2)}${operator}`;
  }
  if (/[+−×÷]/.test(last)) {
    return operator === '−' ? `${current}−` : `${current.slice(0, -1)}${operator}`;
  }
  return `${current}${operator}`;
}

// Spell out the result before handing it to the system's Mandarin voice.
// This avoids a speech engine reading a long result digit by digit.
export function numberToChinese(value) {
  const raw = String(value).replaceAll(',', '').trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(raw)) throw new Error('请输入有效数字');
  const digitWords = '零一二三四五六七八九';
  const [wholeRaw, fraction] = raw.replace(/^-/, '').split('.');
  const whole = wholeRaw.replace(/^0+/, '') || '0';
  const units = ['', '万', '亿', '兆', '京', '垓', '秭', '穰', '沟', '涧', '正', '载'];
  const groupWords = group => {
    const padded = group.padStart(4, '0');
    let result = '';
    let skipped = false;
    for (let i = 0; i < 4; i++) {
      const digit = Number(padded[i]);
      if (!digit) { if (result) skipped = true; continue; }
      if (skipped) result += '零';
      result += digitWords[digit] + ['', '十', '百', '千'][3 - i];
      skipped = false;
    }
    return result;
  };
  let spoken = '';
  let previousIndex = -1;
  let previousNumber = 0;
  if (whole === '0') spoken = '零';
  else {
    for (let end = whole.length, index = 0; end > 0; end -= 4, index++) {
      const group = whole.slice(Math.max(0, end - 4), end);
      const number = Number(group);
      if (!number) continue;
      if (index >= units.length) return `${raw.startsWith('-') ? '负' : ''}${[...whole].map(d => digitWords[Number(d)]).join('')}${fraction ? `点${[...fraction].map(d => digitWords[Number(d)]).join('')}` : ''}`;
      const prefix = groupWords(group) + units[index];
      const gap = spoken && (index > previousIndex + 1 || previousNumber < 1000) ? '零' : '';
      spoken = prefix + gap + spoken;
      previousIndex = index;
      previousNumber = number;
    }
  }
  spoken = spoken.replace(/^一十/, '十');
  if (fraction) spoken += `点${[...fraction].map(d => digitWords[Number(d)]).join('')}`;
  return `${raw.startsWith('-') && spoken !== '零' ? '负' : ''}${spoken}`;
}

export function evaluateExpression(expression, divisionDigits = 4) {
  const source = String(expression).replace(/\s/g, '').replace(/−/g, '-');
  let position = 0;
  function primary() {
    if (source[position] === '-') {
      position++;
      const operand = primary();
      return { value: calculate('0', '-', operand.value, divisionDigits), percent: operand.percent };
    }
    let value;
    if (source[position] === '(') {
      position++;
      value = addition().value;
      if (source[position++] !== ')') throw new Error('括号没有配对');
    } else {
      const match = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(source.slice(position));
      if (!match) throw new Error('算式不完整');
      value = decimalString(decimal(match[0].startsWith('.') ? `0${match[0]}` : match[0].endsWith('.') ? match[0].slice(0, -1) : match[0]));
      position += match[0].length;
    }
    let percent = false;
    while (source[position] === '%') { position++; value = calculate(value, '÷', '100', divisionDigits); percent = true; }
    return { value, percent };
  }
  function multiplication() {
    let value = primary();
    while (source[position] === '×' || source[position] === '÷') {
      const operator = source[position++];
      value = { value: calculate(value.value, operator, primary().value, divisionDigits), percent: false };
    }
    return value;
  }
  function addition() {
    let value = multiplication();
    while (source[position] === '+' || source[position] === '-') {
      const operator = source[position++];
      const right = multiplication();
      const amount = right.percent ? calculate(value.value, '×', right.value, divisionDigits) : right.value;
      value = { value: calculate(value.value, operator, amount, divisionDigits), percent: false };
    }
    return value;
  }
  if (!source) throw new Error('请输入算式');
  const result = addition();
  if (position !== source.length) throw new Error('算式不完整');
  return result.value;
}

export function squareRoot(value, digits = 4) {
  const input = decimal(value);
  if (input.n < 0n) throw new Error('负数不能开平方');
  const places = Math.max(0, Math.min(12, Number(digits)));
  const exponent = 2 * places + 2 - input.scale;
  const target = exponent >= 0 ? input.n * TEN ** BigInt(exponent) : input.n / TEN ** BigInt(-exponent);
  if (target === 0n) return '0';
  let root = target;
  let next = (root + 1n) >> 1n;
  while (next < root) { root = next; next = (root + target / root) >> 1n; }
  const rounded = root / 10n + (root % 10n >= 5n ? 1n : 0n);
  return decimalString({ n: rounded, scale: places });
}

const CN_DIGITS = { '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '俩': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
const CN_SMALL_UNITS = { '十': 10, '百': 100, '千': 1000 };
const CN_BIG_UNITS = { '万': 10000, '亿': 100000000 };

function parseChineseInteger(text) {
  if (!text) return '';
  if (/^[零〇一二两俩三四五六七八九]+$/.test(text)) {
    return [...text].map(ch => String(CN_DIGITS[ch])).join('');
  }
  let total = 0;
  let section = 0;
  let number = 0;
  let hasDigit = false;
  let lastUnit = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch in CN_DIGITS) {
      number = CN_DIGITS[ch];
      hasDigit = true;
      if (i === text.length - 1 && lastUnit >= 100 && number > 0 && text[i - 1] !== '零' && text[i - 1] !== '〇') {
        section += number * (lastUnit / 10);
        number = 0;
        hasDigit = false;
      }
    } else if (ch in CN_SMALL_UNITS) {
      const unit = CN_SMALL_UNITS[ch];
      section += (hasDigit ? number : 1) * unit;
      number = 0;
      hasDigit = false;
      lastUnit = unit;
    } else if (ch in CN_BIG_UNITS) {
      const unit = CN_BIG_UNITS[ch];
      section += number;
      if (section === 0 && !hasDigit) section = 1;
      total += section * unit;
      section = 0;
      number = 0;
      hasDigit = false;
      lastUnit = unit;
    }
  }
  total += section + number;
  return String(total);
}

function replaceChineseNumbers(text) {
  let out = String(text);
  // Handle "百分之X" before general number conversion
  out = out.replace(/百分之([零〇一二两俩三四五六七八九十百千万亿\d]+(?:点[零〇一二两俩三四五六七八九\d]+|\.\d+)?)/g, (_, num) => {
    return `${replaceChineseNumbers(num)}%`;
  });
  // Handle mixed Arabic + Chinese big units like "1万2" or "3.5万"
  out = out.replace(/(\d+(?:\.\d+)?)万([零〇一二两俩三四五六七八九\d])?(?![零〇一二两俩三四五六七八九十百千])/g, (_, whole, tail) => {
    let val = Number(whole) * 10000;
    if (tail) val += (tail in CN_DIGITS ? CN_DIGITS[tail] : Number(tail)) * 1000;
    return String(val);
  });
  // Handle pure Chinese numbers with optional decimal part
  out = out.replace(/[零〇一二两俩三四五六七八九十百千万亿]+(?:点[零〇一二两俩三四五六七八九]+)?/g, match => {
    const [intPart, fracPart] = match.split('点');
    const intStr = parseChineseInteger(intPart);
    if (fracPart === undefined) return intStr;
    const fracStr = [...fracPart].map(ch => (ch in CN_DIGITS ? String(CN_DIGITS[ch]) : ch)).join('');
    return `${intStr}.${fracStr}`;
  });
  return out;
}

function normalizeSpokenMathChunk(raw) {
  let text = String(raw || '').trim();
  if (!text) return '';
  // Full-width to half-width
  text = text.replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
  text = text
    .replace(/＋/g, '+')
    .replace(/[－–—-]/g, '−')
    .replace(/[（]/g, '(')
    .replace(/[）]/g, ')')
    .replace(/[．]/g, '.')
    .replace(/[％]/g, '%');
  // Strip conversational fillers
  text = text.replace(/(?:帮我算一下|帮我算|算一下|计算一下|计算|请问|麻烦|嗯+|那个|就是|呃+)/g, ' ');
  // Convert Chinese numbers
  text = replaceChineseNumbers(text);
  // Decimal point between digits
  text = text.replace(/(\d)\s*点\s*(\d)/g, '$1.$2');
  // Spoken parentheses and operators
  text = text
    .replace(/(?:左括号|开括号|括号开)/g, '(')
    .replace(/(?:右括号|闭括号|括号闭|反括号)/g, ')')
    .replace(/(?:加上|加)/g, '+')
    .replace(/(?:减去|减)/g, '−')
    .replace(/(?:乘以|乘上|乘于|乘|[xX*×])/g, '×')
    .replace(/(?:除以|除于|除|[/÷])/g, '÷')
    .replace(/(?:负的|负)/g, '−')
    .replace(/(?:百分号|百分比)/g, '%');
  // Remove remaining non-math characters while keeping spaces for boundary detection
  text = text.replace(/[^0-9.+−×÷()%\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return text;
}

function finalizeExpressionCandidate(expr) {
  let cleaned = String(expr || '').replace(/\s+/g, '');
  cleaned = cleaned.replace(/^[+×÷%)]+/, '');
  cleaned = cleaned.replace(/[+−×÷.(]+$/, '');
  const openCount = [...cleaned].filter(ch => ch === '(').length;
  const closeCount = [...cleaned].filter(ch => ch === ')').length;
  if (openCount > closeCount) cleaned += ')'.repeat(openCount - closeCount);
  return cleaned;
}

export function parseSpokenMathSegment(rawText) {
  const raw = String(rawText || '').trim();
  if (!raw) return { expression: '', wantsEvaluate: false, hasOperator: false, valid: false, raw };
  const evalPattern = /(?:等于多少|等于几|是多少|得多少|等于|结果是?|算出来)[？?呢啊吧嘛呀\s]*$/;
  const wantsEvaluate = evalPattern.test(raw);
  const stripped = raw.replace(evalPattern, '').trim();
  const normalized = normalizeSpokenMathChunk(stripped);
  const expression = finalizeExpressionCandidate(normalized);
  const hasOperator = /[+−×÷%]/.test(expression) && !/^−\d+(?:\.\d+)?$/.test(expression);
  let valid = false;
  if (expression) {
    try {
      evaluateExpression(expression, 4);
      valid = true;
    } catch {
      valid = false;
    }
  }
  return { expression, wantsEvaluate, hasOperator, valid, raw };
}

function splitImplicitExpressions(normalizedChunk) {
  if (!normalizedChunk) return [];
  // Glue spaces around operators and parentheses so "68 + 3 38 ÷ 2" becomes "68+3 38÷2"
  const compactOps = normalizedChunk
    .replace(/\s*([+−×÷()])\s*/g, '$1')
    .replace(/\s*%\s*/g, '%')
    .replace(/\s*\.\s*/g, '.')
    .trim();
  if (!compactOps) return [];
  const parts = compactOps.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts;
  // Merge parts that do not form separate expressions, split when a space separates
  // a completed operator expression from a new expression starting with a number/negative
  const results = [];
  let current = parts[0];
  for (let i = 1; i < parts.length; i += 1) {
    const next = parts[i];
    const currentHasOp = /[+−×÷%]/.test(current) && /[\d)%]$/.test(current);
    const nextStartsExpr = /^(?:−|\()?\d/.test(next) && /[+−×÷%]/.test(next);
    if (currentHasOp && nextStartsExpr) {
      results.push(current);
      current = next;
    } else if (currentHasOp && /^(?:−|\()?\d/.test(next) && i + 1 < parts.length && /^[+−×÷]/.test(parts[i + 1])) {
      results.push(current);
      current = next;
    } else {
      current += next;
    }
  }
  if (current) results.push(current);
  return results;
}

export function splitSpokenMathStream(rawText) {
  const source = String(rawText || '').trim();
  if (!source) return { completed: [], pending: null };
  // Split by explicit separators and evaluation keywords while keeping delimiter info
  const tokenRegex = /(等于多少|等于几|是多少|得多少|等于|然后|下一个|下一题|下一条|还有|再算|再加一组|[，,。；;！？!?\n]+)/g;
  const pieces = [];
  let lastIndex = 0;
  let match;
  while ((match = tokenRegex.exec(source)) !== null) {
    const before = source.slice(lastIndex, match.index).trim();
    const sep = match[1];
    if (before) pieces.push({ text: before, closed: true, sep });
    lastIndex = tokenRegex.lastIndex;
  }
  const tail = source.slice(lastIndex).trim();
  if (tail) pieces.push({ text: tail, closed: false, sep: '' });

  const completed = [];
  let pending = null;

  for (let idx = 0; idx < pieces.length; idx += 1) {
    const piece = pieces[idx];
    const isLast = idx === pieces.length - 1;
    const normalized = normalizeSpokenMathChunk(piece.text);
    const subExprs = splitImplicitExpressions(normalized);
    for (let s = 0; s < subExprs.length; s += 1) {
      const exprText = subExprs[s];
      const isLastSub = isLast && s === subExprs.length - 1;
      const parsed = parseSpokenMathSegment(exprText);
      if (!parsed.expression) continue;
      const shouldCommit = !isLastSub || piece.closed;
      if (shouldCommit) {
        if (parsed.valid && parsed.hasOperator) {
          completed.push({ expression: parsed.expression, raw: piece.text });
        }
      } else {
        pending = { ...parsed, raw: piece.text };
      }
    }
  }

  return { completed, pending };
}
