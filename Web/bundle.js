// Decimal arithmetic uses integers so common amounts such as 0.1 + 0.2 stay exact.
const TEN = 10n;

function decimal(value) {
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

function decimalString(value) {
  const { n, scale } = normalize(value);
  if (scale === 0) return n.toString();
  const negative = n < 0n;
  const digits = (negative ? -n : n).toString().padStart(scale + 1, '0');
  const result = `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
  return negative ? `-${result}` : result;
}

function calculate(left, operator, right, divisionDigits = 4) {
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

function sumValues(values) {
  let sum = { n: 0n, scale: 0 };
  for (const value of values) {
    const [a, b, scale] = align(sum, decimal(value));
    sum = normalize({ n: a + b, scale });
  }
  return decimalString(sum);
}

function formatNumber(value, grouping = false) {
  const [whole, fractional] = String(value).split('.');
  const formatted = grouping ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : whole;
  return fractional === undefined ? formatted : `${formatted}.${fractional}`;
}

function appendExpressionOperator(expression, operator) {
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
function numberToChinese(value) {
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

function evaluateExpression(expression, divisionDigits = 4) {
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

function squareRoot(value, digits = 4) {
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

function parseSpokenMathSegment(rawText) {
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

function splitSpokenMathStream(rawText) {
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


const STORAGE_KEY = 'liushui-calculator-v1';
const $ = id => document.getElementById(id);
const defaults = {
  rows: [], archives: [], trash: [], customColors: [],
  settings: {
    sound: false, voice: 'mandarin', haptic: false, grouping: false, date: false, unit: false,
    theme: 'samsung', keyboard: 'classic', fontSize: 'normal', precision: 4, samsungPrecision: 10,
    voiceInputKey: '0', voiceInputMode: 'continuous', voiceAutoEval: true, voiceSpeakResult: true,
    voicePauseMs: 1300, voiceToolbarMic: true,
    historyTapAction: 'paste-formula', historyPasteMode: 'smart', historyTapAlsoCopy: true,
    rulerCalibration: 1, rulerSide: 'left', rulerDual: false, rulerTopEdge: false
  }
};

function readState() {
  try {
    const parsed = JSON.parse(window.__nativeInitialState || localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      rows: Array.isArray(parsed.rows) ? parsed.rows : [],
      archives: Array.isArray(parsed.archives) ? parsed.archives : [],
      trash: Array.isArray(parsed.trash) ? parsed.trash : [],
      customColors: [...new Set((Array.isArray(parsed.customColors) ? parsed.customColors : []).map(normalizeHexColor).filter(Boolean))],
      currentEntry: parsed.currentEntry && typeof parsed.currentEntry === 'object' ? parsed.currentEntry : null,
      currentSamsung: typeof parsed.currentSamsung === 'string' ? parsed.currentSamsung : '',
      samsungCompleted: !!parsed.samsungCompleted,
      settings: { ...defaults.settings, ...parsed.settings }
    };
  } catch { return structuredClone(defaults); }
}

let state = readState();
let entry = state.currentEntry || { left: '', op: '', right: '', completed: false };
let samsungExpression = state.currentSamsung || '';
let samsungCompleted = !!state.samsungCompleted;
if (!samsungExpression && (entry.left || entry.op || entry.right)) {
  samsungExpression = `${entry.left || '0'}${entry.op}${entry.right}`;
  samsungCompleted = !!entry.completed;
}
let samsungCursor = samsungExpression.length;
function clampSamsungCursor() {
  samsungCursor = Math.max(0, Math.min(samsungCursor, samsungExpression.length));
}
function setSamsungExpression(value, cursor = value.length) {
  samsungExpression = value;
  samsungCursor = Math.max(0, Math.min(cursor, samsungExpression.length));
}
let samsungHistory = false;
let collapsed = false;
let selectedId = null;
let audioContext;
let toastTimer;
let nativeThemeSent;
let previousVoice = 'mandarin';
let persistTimer;
let renderedRowCount = -1;
let renderedTheme = '';
let renderedHistoryMode = false;
let pendingFocusRowId = null;
const voiceState = {
  active: false,
  starting: false,
  mode: 'continuous',
  holdTriggered: false,
  count: 0,
  sessionId: 0,
  committedInSession: 0,
  lastPending: null,
  lastTranscript: '',
  silenceTimer: null,
  webRecognition: null
};
const appearance = window.matchMedia?.('(prefers-color-scheme: dark)');
const themePresets = {
  samsung: { name: '三星经典（跟随系统）', accent: '#21ba72', deep: '#078c5b', dark: '#138d7b', soft: '#e5f7ec', canvas: '#f6f6f6' },
  'samsung-dark': { name: '三星墨黑', accent: '#1ab79c', deep: '#11957f', dark: '#138d7b', soft: '#dff6f0', canvas: '#f6f6f6' },
  mint: { name: '清晨薄荷', accent: '#38c6a2', deep: '#138d76', dark: '#1ba889', soft: '#dcf7ee', canvas: '#f2f9f6' },
  blue: { name: '冰川蓝', accent: '#4a9fe8', deep: '#2776bc', dark: '#286eaa', soft: '#e0f0fc', canvas: '#f2f7fc' },
  orange: { name: '落日橙', accent: '#eaa34a', deep: '#be7627', dark: '#a76720', soft: '#fdf0dd', canvas: '#fcf7f0' },
  pink: { name: '樱花粉', accent: '#dd7da4', deep: '#b64f7a', dark: '#a94872', soft: '#fbe7ef', canvas: '#fbf5f7' },
  violet: { name: '极光紫', accent: '#a280df', deep: '#7654b8', dark: '#7050ad', soft: '#efe8fc', canvas: '#f8f5fc' },
  graphite: { name: '石墨灰', accent: '#677d92', deep: '#445d73', dark: '#60788d', soft: '#e7edf2', canvas: '#f3f5f7' },
  ember: { name: '暮光橙', accent: '#f2a23b', deep: '#c37720', dark: '#b76f1e', soft: '#fff0d8', canvas: '#faf5ed' }
};
const conversionGroups = [
  { id: 'length', label: '长度', units: [['mm', '毫米', .001], ['cm', '厘米', .01], ['m', '米', 1], ['km', '千米', 1000], ['in', '英寸', .0254], ['ft', '英尺', .3048], ['yd', '码', .9144], ['mi', '英里', 1609.344]] },
  { id: 'mass', label: '重量', units: [['mg', '毫克', .000001], ['g', '克', .001], ['kg', '千克', 1], ['t', '吨', 1000], ['oz', '盎司', .028349523125], ['lb', '磅', .45359237]] },
  { id: 'area', label: '面积', units: [['cm²', '平方厘米', .0001], ['m²', '平方米', 1], ['km²', '平方千米', 1000000], ['ft²', '平方英尺', .09290304], ['acre', '英亩', 4046.8564224]] },
  { id: 'volume', label: '体积', units: [['ml', '毫升', .001], ['L', '升', 1], ['m³', '立方米', 1000], ['fl oz', '美制液盎司', .0295735295625], ['gal', '美制加仑', 3.785411784]] },
  { id: 'temperature', label: '温度', units: [['°C', '摄氏度', 1], ['°F', '华氏度', 1], ['K', '开尔文', 1]] },
  { id: 'speed', label: '速度', units: [['m/s', '米/秒', 1], ['km/h', '千米/小时', 1/3.6], ['mph', '英里/小时', .44704], ['kn', '节', .514444444444]] },
  { id: 'time', label: '时间', units: [['s', '秒', 1], ['min', '分钟', 60], ['h', '小时', 3600], ['d', '天', 86400]] },
  { id: 'data', label: '数据', units: [['B', '字节', 1], ['KB', '千字节', 1000], ['MB', '兆字节', 1000000], ['GB', '吉字节', 1000000000], ['TB', '太字节', 1000000000000]] }
];
let converterState = { category: 'length', from: 'cm', to: 'in', input: '0', rawResult: '0' };

function persist() {
  clearTimeout(persistTimer);
  persistTimer = undefined;
  const serialized = JSON.stringify({ ...state, currentEntry: entry, currentSamsung: samsungExpression, samsungCompleted });
  let saved = false;
  try { localStorage.setItem(STORAGE_KEY, serialized); saved = true; } catch { /* native storage remains available */ }
  if (window.webkit?.messageHandlers?.saveState) {
    window.webkit.messageHandlers.saveState.postMessage(serialized);
    saved = true;
  }
  if (!saved) toast('存储空间不足，请先复制记录备份');
}

function persistSoon() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(persist, 140);
}

function freshId() { return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`; }
function displayNumber(value) { return formatNumber(value, state.settings.grouping); }
function samsungExpressionText(value) { return String(value).replace(/\d+(?:\.\d+)?/g, part => formatNumber(part, state.settings.grouping)); }
function samsungDigits() { return state.settings.samsungPrecision; }
function isSamsungTheme() { return !!themePresets[state.settings.theme]; }
function advancedTheme() { return isSamsungTheme(); }
function formattedResult(value) { return formatNumber(value, state.settings.grouping); }
function unitSuffix() { return state.settings.unit ? '(万)' : ''; }
function lastResult() { return [...state.rows].reverse().find(row => row.type === 'calc' || row.type === 'sum')?.result || ''; }

function groupedRows(rows) {
  const groups = [];
  for (const row of rows) {
    const previous = groups.at(-1);
    if (row.type === 'note' && previous && previous.row.type !== 'note') {
      previous.rows.push(row);
      previous.notes.push(row.text);
    } else {
      groups.push({ row, rows: [row], notes: row.note ? [row.note] : [] });
    }
  }
  return groups;
}

function groupForId(rows, id) {
  return groupedRows(rows).find(group => group.rows.some(row => row.id === id));
}

function rowMarker(row) {
  const marker = row.marker || {};
  if (marker.kind === 'color') return { color: marker.value };
  if (marker.kind === 'emoji' || marker.kind === 'image') return { sticker: { kind: marker.kind, value: marker.value } };
  return marker;
}

function renderRows() {
  const ledger = $('ledger');
  const atBottom = ledger.scrollHeight - ledger.scrollTop - ledger.clientHeight < 80;
  const previousScrollTop = ledger.scrollTop;
  const forceLatest = renderedRowCount < 0 || state.rows.length > renderedRowCount || renderedTheme !== state.settings.theme || (samsungHistory && !renderedHistoryMode);
  ledger.replaceChildren();
  for (const group of groupedRows(state.rows)) {
    const { row } = group;
    const item = document.createElement('div');
    item.className = `ledger-row ${row.type === 'note' ? 'note' : ''} ${group.rows.some(part => part.id === selectedId) ? 'selected' : ''}`;
    item.dataset.id = row.id;
    const marker = rowMarker(row);
    if (typeof marker.color === 'string' && /^#[0-9a-f]{6}$/i.test(marker.color)) {
      const red = parseInt(marker.color.slice(1, 3), 16);
      const green = parseInt(marker.color.slice(3, 5), 16);
      const blue = parseInt(marker.color.slice(5, 7), 16);
      item.classList.add('marked-color');
      item.style.backgroundColor = `rgba(${red}, ${green}, ${blue}, .25)`;
    }
    const main = document.createElement('span');
    main.className = 'row-main';
    const samsung = isSamsungTheme();
    const inline = samsung && !samsungHistory;
    if (samsung && samsungHistory && row.type !== 'note') {
      const expressionLength = samsungExpressionText(row.expression).length;
      const resultLength = formattedResult(row.result).length;
      if (expressionLength > 21) item.classList.add('long-expression');
      if (expressionLength > 32) item.classList.add('very-long-expression');
      if (resultLength > 16) item.classList.add('long-result');
      if (resultLength > 25) item.classList.add('very-long-result');
    }
    if (row.type === 'note') main.textContent = row.text;
    else if (inline) main.textContent = `${samsungExpressionText(row.expression)}=${formattedResult(row.result)}${unitSuffix()}`;
    else if (samsung) main.textContent = samsungExpressionText(row.expression);
    else main.textContent = `${row.expression}=${displayNumber(row.result)}${unitSuffix()}`;
    const line = document.createElement('div');
    line.className = 'row-line';
    if (marker.sticker?.kind === 'emoji' && typeof marker.sticker.value === 'string') {
      const badge = document.createElement('span');
      badge.className = 'row-marker emoji-marker';
      badge.textContent = marker.sticker.value.slice(0, 8);
      badge.setAttribute('aria-label', `标记 ${badge.textContent}`);
      line.append(badge);
    } else if (marker.sticker?.kind === 'image' && /^data:image\/(?:jpeg|png|webp);base64,/.test(marker.sticker.value || '')) {
      const badge = document.createElement('img');
      badge.className = 'row-marker image-marker';
      badge.src = marker.sticker.value;
      badge.alt = '图片标记';
      line.append(badge);
    }
    if (group.notes.length) {
      const note = document.createElement('span');
      note.className = 'row-note';
      note.textContent = group.notes.join(' · ');
      note.setAttribute('role', 'button');
      note.tabIndex = 0;
      note.setAttribute('aria-label', '查看备注');
      note.addEventListener('click', event => { event.stopPropagation(); showNoteDetails(row.id); });
      note.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); showNoteDetails(row.id); }
      });
      line.append(note);
    }
    line.append(main);
    item.append(line);
    if (samsung && samsungHistory && row.type !== 'note') {
      const result = document.createElement('span');
      result.className = 'row-result';
      result.textContent = `=${formattedResult(row.result)}${unitSuffix()}`;
      item.append(result);
    }
    if (state.settings.date) {
      const date = document.createElement('span');
      date.className = 'row-date';
      date.textContent = new Date(row.at).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
      item.append(date);
    }
    let longTimer;
    let longOpened = false;
    let downX = 0;
    let downY = 0;
    item.addEventListener('pointerdown', event => {
      longOpened = false;
      downX = event.clientX;
      downY = event.clientY;
      longTimer = setTimeout(() => {
        longOpened = true;
        window.getSelection?.()?.removeAllRanges?.();
        selectedId = row.id;
        renderRows();
        openRowActions(row.id);
      }, 450);
    });
    item.addEventListener('pointermove', event => {
      if (longTimer && (Math.abs(event.clientX - downX) > 10 || Math.abs(event.clientY - downY) > 10)) {
        clearTimeout(longTimer);
        longTimer = null;
      }
    });
    for (const eventName of ['pointerup', 'pointercancel', 'pointerleave']) item.addEventListener(eventName, () => { clearTimeout(longTimer); longTimer = null; });
    item.addEventListener('click', () => {
      if (longOpened) return;
      if (isSamsungTheme()) {
        if (row.type === 'note') {
          showNoteDetails(row.id);
        } else {
          handleHistoryRowTap(row, group);
        }
      } else {
        selectedId = row.id;
        renderRows();
      }
    });
    item.addEventListener('contextmenu', event => { event.preventDefault(); clearTimeout(longTimer); selectedId = row.id; renderRows(); openRowActions(row.id); });
    ledger.append(item);
  }
  renderedRowCount = state.rows.length;
  renderedTheme = state.settings.theme;
  renderedHistoryMode = samsungHistory;
  const focusId = pendingFocusRowId;
  pendingFocusRowId = null;
  requestAnimationFrame(() => {
    if (focusId) {
      const focusRow = Array.from(ledger.children).find(item => item.dataset.id === focusId);
      focusRow?.scrollIntoView({ block: 'nearest' });
    } else if (forceLatest || atBottom) ledger.scrollTop = ledger.scrollHeight;
    else ledger.scrollTop = previousScrollTop;
  });
}

function appendCaret(container) {
  const caret = document.createElement('span');
  caret.className = 'entry-caret';
  container.append(caret);
  return caret;
}

function renderSamsungExpressionTokens(content, text, cursor) {
  const grouping = !!state.settings.grouping;
  let i = 0;
  let caretEl = null;
  while (i < text.length) {
    const rest = text.slice(i);
    const numMatch = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(rest);
    if (numMatch) {
      const token = numMatch[0];
      const dotIndex = token.indexOf('.');
      const intLen = dotIndex === -1 ? token.length : dotIndex;
      for (let j = 0; j < token.length; j += 1) {
        const pos = i + j;
        if (cursor !== null && pos === cursor) caretEl = appendCaret(content);
        if (grouping && j > 0 && j < intLen && (intLen - j) % 3 === 0) {
          const sep = document.createElement('span');
          sep.className = 'expr-sep';
          sep.dataset.pos = String(pos);
          sep.textContent = ',';
          content.append(sep);
        }
        const span = document.createElement('span');
        span.className = 'expr-char';
        span.dataset.pos = String(pos);
        span.textContent = token[j];
        content.append(span);
      }
      i += token.length;
    } else {
      const ch = text[i];
      if (cursor !== null && i === cursor) caretEl = appendCaret(content);
      const span = document.createElement('span');
      span.className = /[+−×÷%]/.test(ch) ? 'expr-char operator' : 'expr-char';
      span.dataset.pos = String(i);
      span.textContent = ch;
      content.append(span);
      i += 1;
    }
  }
  if (cursor !== null && cursor >= text.length) caretEl = appendCaret(content);
  return caretEl;
}

function computeSamsungPreview(rawExpr) {
  if (!rawExpr) return '';
  let candidate = String(rawExpr).replace(/[+−×÷.(]+$/, '');
  if (!candidate || !/[\d)%]$/.test(candidate)) return '';
  if (!/[+−×÷%]/.test(candidate) || /^[−-]\d+(?:\.\d*)?$/.test(candidate)) return '';
  const openCount = [...candidate].filter(ch => ch === '(').length;
  const closeCount = [...candidate].filter(ch => ch === ')').length;
  if (openCount > closeCount) candidate += ')'.repeat(openCount - closeCount);
  try {
    return `${formattedResult(evaluateExpression(candidate, samsungDigits()))}${unitSuffix()}`;
  } catch {
    return '';
  }
}

function renderEntry(preserveScroll = false) {
  const samsung = advancedTheme();
  let text = samsung ? samsungExpression : entry.left || '0';
  if (!samsung && entry.op) text = `${entry.left || '0'}${entry.op}${entry.right}`;
  else if (!samsung && entry.left) text = displayNumber(entry.left);
  const content = $('entryText');
  let caretEl = null;
  if (samsung) {
    clampSamsungCursor();
    content.replaceChildren();
    if (samsungCompleted) {
      const normalizedText = text.startsWith('-') ? `−${text.slice(1)}` : text;
      renderSamsungExpressionTokens(content, normalizedText, null);
      const suffix = unitSuffix();
      if (suffix) {
        const unitSpan = document.createElement('span');
        unitSpan.className = 'expr-unit';
        unitSpan.textContent = suffix;
        content.append(unitSpan);
      }
    } else {
      caretEl = renderSamsungExpressionTokens(content, text, samsungCursor);
    }
    const preview = samsungCompleted ? '' : computeSamsungPreview(samsungExpression);
    $('samsungPreview').textContent = preview;
    $('samsungPreview').hidden = !preview;
  } else {
    content.textContent = text;
    $('samsungPreview').hidden = true;
  }
  const displayLen = samsung ? samsungExpressionText(text).length : text.length;
  $('entry').classList.toggle('empty', samsung && !text);
  $('entry').classList.toggle('completed', samsung && samsungCompleted);
  $('entry').classList.toggle('long-entry', samsung && displayLen > 12 && displayLen <= 17);
  $('entry').classList.toggle('very-long-entry', samsung && displayLen > 17 && displayLen <= 23);
  $('entry').classList.toggle('ultra-long-entry', samsung && displayLen > 23);
  if (!preserveScroll) {
    requestAnimationFrame(() => {
      if (caretEl && samsungCursor < samsungExpression.length) {
        caretEl.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      } else {
        $('entry').scrollLeft = $('entry').scrollWidth;
      }
    });
  }
}

function render() {
  const samsung = isSamsungTheme();
  const ember = false;
  const samsungDark = samsung && (state.settings.theme === 'samsung-dark' || !!appearance?.matches);
  $('app').classList.toggle('samsung', samsung);
  $('app').classList.toggle('samsung-dark', samsungDark);
  $('app').classList.toggle('ember', ember);
  $('app').classList.toggle('history-view', samsung && samsungHistory);
  renderRows(); renderEntry();
  $('samsungToolbar').hidden = !samsung;
  $('samsungKeyboard').hidden = !samsung || samsungHistory;
  $('samsungHistoryPanel').hidden = !samsung || !samsungHistory;
  $('emberKeyboard').hidden = !ember;
  $('emberTabbar').hidden = !ember;
  $('emberMenu').hidden = !ember;
  $('emberSpeaker').textContent = state.settings.voice === 'none' ? '◖×' : '◖)))';
  $('samsungHistoryToggle').setAttribute('aria-label', samsungHistory ? '返回计算器' : '历史记录');
  if (nativeThemeSent !== state.settings.theme && window.webkit?.messageHandlers?.themeChanged) {
    window.webkit.messageHandlers.themeChanged.postMessage(state.settings.theme);
    nativeThemeSent = state.settings.theme;
  }
  $('app').classList.toggle('collapsed', collapsed);
  $('keyboard').hidden = collapsed;
  $('archiveBar').hidden = !collapsed;
  $('collapseButton').setAttribute('aria-label', collapsed ? '展开键盘' : '收起键盘');
  const preset = themePresets[state.settings.theme] || themePresets.samsung;
  document.documentElement.style.setProperty('--accent', preset.accent);
  document.documentElement.style.setProperty('--theme-accent', preset.accent);
  document.documentElement.style.setProperty('--theme-deep', preset.deep);
  document.documentElement.style.setProperty('--theme-dark-accent', preset.dark);
  document.documentElement.style.setProperty('--theme-soft', preset.soft);
  document.documentElement.style.setProperty('--theme-canvas', preset.canvas);
  $('settings').classList.toggle('samsung-settings', samsung);
  $('settings').classList.toggle('samsung-dark-settings', samsungDark);
  $('sheet').classList.toggle('samsung-sheet', samsung);
  $('sheet').classList.toggle('samsung-dark-sheet', samsungDark);
  $('soundPage').classList.toggle('samsung-sound-page', samsung);
  $('soundPage').classList.toggle('samsung-dark-sound-page', samsungDark);
  $('converter').classList.toggle('samsung-dark-converter', samsungDark);
  $('rulerPage').classList.toggle('samsung-dark-ruler', samsungDark);
  document.body.classList.toggle('samsung-dark-body', samsungDark);
  document.documentElement.style.setProperty('--font-multiplier', { small: .85, normal: 1, large: 1.18 }[state.settings.fontSize] || 1);
  $('keyboard').classList.toggle('compact', state.settings.keyboard === 'compact');
  $('samsungKeyboard').classList.toggle('compact', state.settings.keyboard === 'compact');
  $('emberKeyboard').classList.toggle('compact', state.settings.keyboard === 'compact');
  $('hapticSetting').checked = !!state.settings.haptic;
  $('groupingSetting').checked = !!state.settings.grouping;
  $('dateSetting').checked = !!state.settings.date;
  $('unitSetting').checked = !!state.settings.unit;
  $('voiceAutoEvalSetting').checked = state.settings.voiceAutoEval !== false;
  $('voiceSpeakResultSetting').checked = state.settings.voiceSpeakResult !== false;
  $('voiceToolbarMicSetting').checked = state.settings.voiceToolbarMic !== false;
  $('historyTapAlsoCopySetting').checked = state.settings.historyTapAlsoCopy !== false;
  $('samsungVoiceToggle').hidden = state.settings.voiceToolbarMic === false;
  $('samsungVoiceToggle').classList.toggle('active', voiceState.active);
  $('themeValue').textContent = `${preset.name} ›`;
  $('voiceValue').textContent = { none: '无', default: '默认语音', mandarin: '普通话物理计算器', male: '普通话男声', female: '普通话女声', click: '点击声' }[state.settings.voice] + ' ›';
  $('keyboardValue').textContent = state.settings.keyboard === 'compact' ? '紧凑 ›' : '经典 ›';
  $('fontSizeValue').textContent = { small: '小', normal: '标准', large: '大' }[state.settings.fontSize] + ' ›';
  $('precisionValue').textContent = `${advancedTheme() ? samsungDigits() : state.settings.precision} 位 ›`;
  const keyLabels = { '0': '长按 0', '()': '长按 ()', '%': '长按 %', '.': '长按小数点', back: '长按退格', none: '关闭' };
  const modeLabels = { continuous: '连续连算', hold: '按住说话', single: '单次识别' };
  const pauseLabels = { 900: '0.9 秒（快）', 1300: '1.3 秒（标准）', 2000: '2.0 秒（慢）' };
  const tapActionLabels = { 'paste-formula': '粘贴整个算式', 'paste-result': '粘贴计算结果', 'copy-formula': '仅复制算式', 'open-menu': '弹出操作菜单' };
  const pasteModeLabels = { smart: '智能衔接', replace: '替换输入框', append: '追加到光标处' };
  $('voiceInputKeyValue').textContent = `${keyLabels[state.settings.voiceInputKey] || '长按 0'} ›`;
  $('voiceInputModeValue').textContent = `${modeLabels[state.settings.voiceInputMode] || '连续连算'} ›`;
  $('voicePauseMsValue').textContent = `${pauseLabels[state.settings.voicePauseMs] || `${(state.settings.voicePauseMs / 1000).toFixed(1)} 秒`} ›`;
  $('historyTapActionValue').textContent = `${tapActionLabels[state.settings.historyTapAction] || '粘贴整个算式'} ›`;
  $('historyPasteModeValue').textContent = `${pasteModeLabels[state.settings.historyPasteMode] || '智能衔接'} ›`;
  const triggerHint = state.settings.voiceInputKey && state.settings.voiceInputKey !== 'none'
    ? `，${keyLabels[state.settings.voiceInputKey] || `长按 ${state.settings.voiceInputKey}`}可开启语音输入`
    : '';
  $('settingsNote').textContent = `长按 C 可切换声音${triggerHint}。记录只保存在这台设备上。`;
  document.querySelectorAll('#samsungKeyboard [data-samsung-key]').forEach(button => {
    const isTrigger = state.settings.voiceInputKey !== 'none' && button.dataset.samsungKey === state.settings.voiceInputKey;
    button.classList.toggle('voice-trigger-key', isTrigger);
    button.classList.toggle('is-listening', isTrigger && voiceState.active);
  });
  document.querySelectorAll('[data-voice]').forEach(button => { button.querySelector('span').textContent = button.dataset.voice === state.settings.voice ? '✓' : ''; });
}

function copyTextSilently(text) {
  if (!text) return;
  if (window.webkit?.messageHandlers?.copyText) {
    window.webkit.messageHandlers.copyText.postMessage(text);
    return;
  }
  navigator.clipboard?.writeText?.(text).catch(() => {});
}

function extractPasteableFormula(row) {
  const expr = String(row.expression || '').trim();
  if (row.type === 'calc' && expr && /^[0-9.+−×÷()%−\-\s]+$/.test(expr)) {
    return expr.replace(/\s+/g, '').replace(/-/g, '−');
  }
  return String(row.result ?? '').replace(/^-/, '−');
}

function pasteIntoSamsungInput(rawText, isFormula) {
  const normalized = String(rawText ?? '').replace(/^-/, '−');
  if (!normalized) return;
  const wasInHistory = samsungHistory;
  samsungHistory = false;
  selectedId = null;
  clampSamsungCursor();
  const mode = state.settings.historyPasteMode || 'smart';
  const shouldReplace = mode === 'replace' || (mode === 'smart' && (samsungCompleted || !samsungExpression));
  if (shouldReplace) {
    setSamsungExpression(normalized);
  } else {
    const before = samsungExpression.slice(0, samsungCursor);
    const after = samsungExpression.slice(samsungCursor);
    let chunk = normalized;
    const hasInnerOp = isFormula && /[+−×÷]/.test(chunk.slice(1));
    if (hasInnerOp && before && /[×÷]$/.test(before)) {
      chunk = `(${chunk})`;
    } else if (chunk.startsWith('−') && before && !/[($]/.test(before.slice(-1))) {
      chunk = `(${chunk})`;
    }
    if (/[)%]$/.test(before) && !chunk.startsWith('×')) {
      chunk = `×${chunk}`;
    }
    const next = before + chunk + after;
    setSamsungExpression(next, before.length + chunk.length);
  }
  samsungCompleted = false;
  persist();
  if (wasInHistory) render();
  else { renderRows(); renderEntry(); }
}

function handleHistoryRowTap(row, group) {
  const action = state.settings.historyTapAction || 'paste-formula';
  if (action === 'open-menu') {
    selectedId = row.id;
    renderRows();
    openRowActions(row.id);
    return;
  }
  feedback();
  if (action === 'copy-formula') {
    const full = rowText(group);
    copyText(full);
    return;
  }
  const alsoCopy = state.settings.historyTapAlsoCopy !== false;
  if (action === 'paste-result' && row.result !== undefined) {
    pasteIntoSamsungInput(row.result, false);
    if (alsoCopy) copyTextSilently(String(row.result));
    toast(alsoCopy ? `已粘贴并复制 ${formatNumber(String(row.result), state.settings.grouping)}` : `已粘贴 ${formatNumber(String(row.result), state.settings.grouping)}`);
    return;
  }
  // Default: paste entire formula into input (and copy if enabled)
  const formula = extractPasteableFormula(row);
  if (!formula) return;
  pasteIntoSamsungInput(formula, true);
  if (alsoCopy) copyTextSilently(formula);
  toast(alsoCopy ? `已粘贴并复制算式 ${samsungExpressionText(formula)}` : `已粘贴算式 ${samsungExpressionText(formula)}`);
}

function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2200);
}

function feedback() {
  if (state.settings.haptic) {
    if (window.webkit?.messageHandlers?.haptic) window.webkit.messageHandlers.haptic.postMessage('light');
    else navigator.vibrate?.(10);
  }
  if (state.settings.sound || state.settings.voice === 'click') {
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = 'sine'; oscillator.frequency.value = 620;
      gain.gain.setValueAtTime(.025, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + .045);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start(); oscillator.stop(audioContext.currentTime + .05);
    } catch { /* sound is optional */ }
  }
}

function speak(text) {
  if (['none', 'click'].includes(state.settings.voice) || !text) return;
  const mode = state.settings.voice;
  if (window.webkit?.messageHandlers?.speakText) {
    window.webkit.messageHandlers.speakText.postMessage({ text, mode });
    return;
  }
  if ('speechSynthesis' in window) {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = mode === 'male' ? .88 : mode === 'female' ? 1.08 : mode === 'mandarin' ? 1.18 : 1;
    utterance.pitch = mode === 'male' ? .72 : mode === 'female' ? 1.25 : 1;
    const chineseVoices = speechSynthesis.getVoices().filter(voice => voice.lang.toLowerCase().startsWith('zh'));
    if (mode === 'female' && chineseVoices.length > 1) utterance.voice = chineseVoices.at(-1);
    else if (chineseVoices.length) utterance.voice = chineseVoices[0];
    speechSynthesis.cancel(); speechSynthesis.speak(utterance);
  }
}

function speakKey(key) {
  const names = { '.': '点', '+': '加', '−': '减', '×': '乘以', '÷': '除以', '%': '百分比', 'C': '清除', 'back': '退位', '(': '左括号', ')': '右括号', '()': '括号', sign: '正负切换' };
  if (key !== '=') speak(/^[0-9]$/.test(key) ? '零一二三四五六七八九'[Number(key)] : names[key]);
}

function speakResult(result) {
  if (result) speak(`等于${numberToChinese(result)}`);
}

function appendDigit(key) {
  if (entry.completed) entry = { left: '', op: '', right: '', completed: false };
  const side = entry.op ? 'right' : 'left';
  let value = entry[side];
  if (key === '.') {
    if (value.includes('.')) return;
    value = value ? `${value}.` : '0.';
  } else {
    if (value.replace(/\D/g, '').length >= 64) { toast('最多输入 64 位数字'); return; }
    value = value === '0' ? key : value + key;
  }
  entry[side] = value;
}

function pushCalculation() {
  if (!entry.op || !entry.right || entry.right.endsWith('.')) return;
  const operator = entry.op === '−' ? '-' : entry.op;
  try {
    const result = calculate(entry.left || '0', operator, entry.right, state.settings.precision);
    const expression = `${entry.left || '0'}${entry.op}${entry.right}`;
    state.rows.push({ id: freshId(), type: 'calc', expression, result, at: Date.now() });
    entry = { left: result, op: '', right: '', completed: true };
    selectedId = null;
    persist();
  } catch (error) { toast(error.message); }
}

function pressKey(key) {
  feedback(); speakKey(key);
  if (/^[0-9.]$/.test(key)) appendDigit(key);
  else if (key === 'C') entry = { left: '', op: '', right: '', completed: false };
  else if (key === 'back') {
    if (entry.completed) entry.completed = false;
    else if (entry.op && entry.right) entry.right = entry.right.slice(0, -1);
    else if (entry.op) entry.op = '';
    else entry.left = entry.left.slice(0, -1);
  } else if (['+', '−', '×', '÷'].includes(key)) {
    if (entry.op && entry.right) pushCalculation();
    if (!entry.left) entry.left = lastResult() || '0';
    entry.op = key; entry.completed = false;
  } else if (key === '=') { pushCalculation(); if (entry.completed) speakResult(entry.left); }
  persist(); render();
}

function pressSamsungKey(key) {
  feedback(); speakKey(key);
  const wasInHistory = samsungHistory;
  const oldRowCount = state.rows.length;
  if (samsungHistory) samsungHistory = false;
  clampSamsungCursor();
  const insertAtCursor = text => {
    samsungExpression = samsungExpression.slice(0, samsungCursor) + text + samsungExpression.slice(samsungCursor);
    samsungCursor += text.length;
  };
  if (key === 'C') { setSamsungExpression('', 0); samsungCompleted = false; }
  else if (key === 'back') {
    if (samsungCompleted) {
      setSamsungExpression(samsungExpression.slice(0, -1));
      samsungCompleted = false;
    } else if (samsungCursor > 0) {
      samsungExpression = samsungExpression.slice(0, samsungCursor - 1) + samsungExpression.slice(samsungCursor);
      samsungCursor -= 1;
      samsungCompleted = false;
    }
  } else if (/^[0-9.]$/.test(key)) {
    if (samsungCompleted) setSamsungExpression('', 0);
    samsungCompleted = false;
    if (samsungExpression.replace(/\D/g, '').length >= 64) { toast('最多输入 64 位数字'); return; }
    const before = samsungExpression.slice(0, samsungCursor);
    const after = samsungExpression.slice(samsungCursor);
    const leftSeg = before.split(/[+−×÷()%]/).pop() || '';
    const rightSeg = after.split(/[+−×÷()%]/)[0] || '';
    if (key === '.' && (leftSeg.includes('.') || rightSeg.includes('.'))) return;
    if (key !== '.' && leftSeg === '0' && !rightSeg) {
      samsungExpression = before.slice(0, -1) + key + after;
    } else {
      let chunk = '';
      if (/[)%]$/.test(before)) chunk += '×';
      if (key === '.' && !leftSeg) chunk += '0';
      chunk += key;
      insertAtCursor(chunk);
    }
  } else if (key === '()' || key === '(' || key === ')') {
    if (samsungCompleted) setSamsungExpression('', 0);
    const before = samsungExpression.slice(0, samsungCursor);
    const open = [...before].filter(char => char === '(').length;
    const close = [...before].filter(char => char === ')').length;
    const previous = before.slice(-1);
    const shouldClose = key === ')' || (key === '()' && open > close && /[\d)%]/.test(previous));
    if (shouldClose) {
      if (open > close && /[\d)%]/.test(previous)) insertAtCursor(')');
    } else {
      insertAtCursor(/[\d)%]/.test(previous) ? '×(' : '(');
    }
    samsungCompleted = false;
  } else if (key === 'sign') {
    if (samsungCompleted && /^-?\d/.test(samsungExpression)) {
      const next = calculate('0', '-', samsungExpression, samsungDigits());
      setSamsungExpression(next);
      samsungCompleted = true;
    } else {
      const before = samsungExpression.slice(0, samsungCursor);
      const after = samsungExpression.slice(samsungCursor);
      const wrappedNegative = /\(−(\d+(?:\.\d*)?)\)$/.exec(before);
      const match = /\d+(?:\.\d*)?$/.exec(before);
      if (wrappedNegative) {
        const replaced = before.slice(0, wrappedNegative.index) + wrappedNegative[1];
        samsungExpression = replaced + after;
        samsungCursor = replaced.length;
      } else if (match) {
        const start = match.index;
        const replaced = `${before.slice(0, start)}(−${match[0]})`;
        samsungExpression = replaced + after;
        samsungCursor = replaced.length;
      }
    }
  } else if (key === '%') {
    const before = samsungExpression.slice(0, samsungCursor);
    if (/[\d)]$/.test(before)) insertAtCursor('%');
    samsungCompleted = false;
  } else if (['+', '−', '×', '÷'].includes(key)) {
    if (samsungCompleted || samsungCursor === samsungExpression.length) {
      setSamsungExpression(appendExpressionOperator(samsungExpression, key));
    } else {
      const before = samsungExpression.slice(0, samsungCursor);
      const after = samsungExpression.slice(samsungCursor);
      const ops = /^[+−×÷]$/;
      if (ops.test(before.slice(-1))) {
        samsungExpression = before.slice(0, -1) + key + after;
      } else if (ops.test(after.slice(0, 1))) {
        samsungExpression = before + key + after.slice(1);
        samsungCursor += 1;
      } else if (/[\d)%]$/.test(before)) {
        insertAtCursor(key);
      } else if (key === '−' && (!before || /[(+−×÷]$/.test(before))) {
        insertAtCursor(key);
      }
    }
    samsungCompleted = false;
  } else if (key === '=') {
    try {
      const result = evaluateExpression(samsungExpression, samsungDigits());
      state.rows.push({ id: freshId(), type: 'calc', expression: samsungExpression, result, at: Date.now() });
      setSamsungExpression(result);
      samsungCompleted = true;
      selectedId = null;
      speakResult(result);
    } catch (error) { toast(error.message); }
  }
  if (state.rows.length !== oldRowCount || wasInHistory) persist();
  else persistSoon();
  if (wasInHistory || state.rows.length !== oldRowCount) render();
  else renderEntry();
}

function pressSamsungRoot() {
  try {
    const original = samsungExpression || lastResult() || '0';
    const value = evaluateExpression(original, samsungDigits());
    const result = squareRoot(value, samsungDigits());
    state.rows.push({ id: freshId(), type: 'calc', expression: `√(${original})`, result, at: Date.now() });
    setSamsungExpression(result); samsungCompleted = true; selectedId = null;
    speakResult(result);
    persist(); render();
  } catch (error) { toast(error.message); }
}

function convertSamsung() {
  let source = samsungExpression || lastResult();
  if (source && !/^-?\d+(?:\.\d*)?$/.test(source)) {
    try { source = evaluateExpression(source, samsungDigits()); } catch { source = lastResult(); }
  }
  if (/^-?\d+(?:\.\d*)?$/.test(source)) converterState.input = source.replace(/\.$/, '') || '0';
  $('converter').hidden = false;
  renderConverter();
}

function conversionCategory() { return conversionGroups.find(group => group.id === converterState.category) || conversionGroups[0]; }

function fillConverterUnits() {
  for (const [element, selected] of [[$('converterFrom'), converterState.from], [$('converterTo'), converterState.to]]) {
    element.replaceChildren();
    for (const [id, label] of conversionCategory().units) {
      const option = document.createElement('option');
      option.value = id; option.textContent = `${label} (${id})`;
      element.append(option);
    }
    element.value = selected;
  }
}

function convertValue(value, from, to) {
  if (converterState.category === 'temperature') {
    const celsius = from === '°F' ? (value - 32) * 5 / 9 : from === 'K' ? value - 273.15 : value;
    return to === '°F' ? celsius * 9 / 5 + 32 : to === 'K' ? celsius + 273.15 : celsius;
  }
  const units = conversionCategory().units;
  return value * units.find(unit => unit[0] === from)[2] / units.find(unit => unit[0] === to)[2];
}

function renderConverter() {
  const categories = $('converterCategories');
  categories.replaceChildren();
  for (const group of conversionGroups) {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = group.label;
    button.className = group.id === converterState.category ? 'active' : '';
    button.addEventListener('click', () => {
      converterState.category = group.id;
      converterState.from = group.units[0][0];
      converterState.to = group.units[1][0];
      renderConverter();
    });
    categories.append(button);
  }
  categories.querySelector('.active')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  fillConverterUnits();
  $('converterInput').textContent = formatNumber(converterState.input, true);
  const value = Number(converterState.input);
  const result = convertValue(value, converterState.from, converterState.to);
  if (!Number.isFinite(result) || Math.abs(result) >= 1e21) {
    converterState.rawResult = '';
    $('converterOutput').textContent = '数值过大';
  } else {
    const places = result && Math.abs(result) < .000001 ? Math.min(12, Math.ceil(-Math.log10(Math.abs(result))) + 5) : 6;
    converterState.rawResult = result.toFixed(places).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    $('converterOutput').textContent = formatNumber(converterState.rawResult, true);
  }
}

function pressConverterKey(key) {
  let input = converterState.input;
  if (key === 'copy') { if (converterState.rawResult) copyText(converterState.rawResult); return; }
  if (key === 'clear') input = '0';
  else if (key === 'back') input = input.length <= 1 || input === '-0' ? '0' : input.slice(0, -1);
  else if (key === 'sign') input = input.startsWith('-') ? input.slice(1) : `-${input}`;
  else if (key === '.') { if (!input.includes('.')) input += '.'; }
  else if (input.replace(/\D/g, '').length < 15) input = input === '0' ? key.replace(/^0+/, '') || '0' : input === '-0' ? `-${key.replace(/^0+/, '') || '0'}` : input + key;
  converterState.input = input;
  renderConverter();
}

function closeSheet() { $('overlay').hidden = true; $('sheet').hidden = true; $('sheet').classList.remove('marker-picker', 'color-picker'); $('sheet').replaceChildren(); }
function showSheet(title, actions, input = null, body = null) {
  closeSheet();
  $('overlay').hidden = false;
  $('sheet').hidden = false;
  const titleNode = document.createElement('div');
  titleNode.className = 'sheet-title'; titleNode.textContent = title;
  $('sheet').append(titleNode);
  if (body !== null) {
    const message = document.createElement('div');
    message.className = 'sheet-message';
    message.textContent = body;
    $('sheet').append(message);
  }
  let field;
  if (input !== null) {
    field = document.createElement(input.multiline ? 'textarea' : 'input');
    if (!input.multiline) field.type = 'text';
    field.maxLength = input.multiline ? 500 : 80;
    if (input.multiline) field.rows = 4;
    field.placeholder = input.placeholder || '';
    field.value = input.value || '';
    $('sheet').append(field);
    setTimeout(() => field.focus(), 80);
  }
  for (const action of [...actions, { label: '取消', cancel: true }]) {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = action.label;
    if (action.danger) button.classList.add('danger');
    if (action.cancel) button.classList.add('cancel');
    button.addEventListener('click', () => {
      const value = field?.value.trim();
      closeSheet();
      if (!action.cancel) action.run?.(value);
    });
    $('sheet').append(button);
  }
}

function insertSum(id, sectionOnly) {
  const index = state.rows.findIndex(row => row.id === id);
  if (index < 0) return;
  const group = groupForId(state.rows, id);
  const afterGroup = state.rows.findIndex(row => row.id === group.rows.at(-1).id) + 1;
  let start = 0;
  if (sectionOnly) {
    for (let i = index - 1; i >= 0; i--) if (state.rows[i].type === 'sum' || state.rows[i].type === 'note') { start = i + 1; break; }
  }
  const values = state.rows.slice(start, index + 1).filter(row => row.type === 'calc').map(row => row.result);
  if (!values.length) { toast('这一段没有可求和的算式'); return; }
  const result = sumValues(values);
  state.rows.splice(afterGroup, 0, { id: freshId(), type: 'sum', expression: sectionOnly ? '分段合计' : '合计', result, at: Date.now() });
  persist(); render();
}

async function copyText(text) {
  if (window.webkit?.messageHandlers?.copyText) {
    window.webkit.messageHandlers.copyText.postMessage(text);
    toast('已复制');
    return;
  }
  try { await navigator.clipboard.writeText(text); toast('已复制'); }
  catch { toast('复制失败，请在 Safari 中重试'); }
}

function rowText(group) {
  const { row, notes } = group;
  return row.type === 'note' ? row.text : `${row.expression}=${row.result}${notes.length ? `  ${notes.join(' · ')}` : ''}`;
}

function rowsText(rows) { return groupedRows(rows).map(rowText).join('\n'); }

function showNoteDetails(id) {
  const group = groupForId(state.rows, id);
  if (!group?.notes.length) return;
  const fullText = group.notes.join('\n');
  showSheet('完整备注', [
    { label: '编辑备注', run: () => editNotes(id) },
    { label: '复制备注', run: () => copyText(fullText) }
  ], null, fullText);
}

function editNotes(id) {
  const group = groupForId(state.rows, id);
  if (!group) return;
  const sources = [
    ...(group.row.note ? [{ row: group.row, key: 'note' }] : []),
    ...group.rows.filter(row => row.type === 'note').map(row => ({ row, key: 'text' }))
  ];
  const edit = source => showSheet('编辑备注', [{ label: '保存修改', run: value => {
    if (value) source.row[source.key] = value;
    else if (source.key === 'note') delete source.row.note;
    else state.rows = state.rows.filter(row => row.id !== source.row.id);
    pendingFocusRowId = group.row.id;
    persist(); render(); toast(value ? '备注已修改' : '备注已删除');
  } }], { placeholder: '修改这条备注', value: source.row[source.key], multiline: true }, '留空后点“保存修改”会删除这条备注。');
  if (sources.length === 1) edit(sources[0]);
  else if (sources.length > 1) showSheet('选择要修改的备注', sources.map((source, index) => ({
    label: `${index + 1}. ${source.row[source.key].slice(0, 20)}`,
    run: () => edit(source)
  })));
}

const markerColors = [
  ['珊瑚红', '#ff6675'], ['蜜桃橙', '#ffad70'], ['柠檬黄', '#f4d958'], ['草木绿', '#a8df61'],
  ['薄荷绿', '#62d5af'], ['海洋蓝', '#78bdfa'], ['薰衣草', '#ba9af2'], ['樱花粉', '#f79dcd']
];

function normalizeHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
}

function rememberCustomColor(value) {
  const color = normalizeHexColor(value);
  if (!color || markerColors.some(([, preset]) => preset === color)) return;
  state.customColors = [color, ...state.customColors.filter(saved => saved !== color)];
}

function recoverUsedColors() {
  const existing = new Set(state.customColors);
  const rows = [...state.rows].reverse();
  for (const archive of state.archives) if (Array.isArray(archive.rows)) rows.push(...[...archive.rows].reverse());
  rows.push(...state.trash);
  for (const row of rows) {
    const color = normalizeHexColor(rowMarker(row).color);
    if (color && !existing.has(color) && !markerColors.some(([, preset]) => preset === color)) {
      state.customColors.push(color);
      existing.add(color);
    }
  }
}
recoverUsedColors();

function hsvToHex(hue, saturation, brightness) {
  const chroma = brightness * saturation;
  const second = chroma * (1 - Math.abs((hue / 60) % 2 - 1));
  const base = brightness - chroma;
  const parts = hue < 60 ? [chroma, second, 0] : hue < 120 ? [second, chroma, 0] : hue < 180 ? [0, chroma, second] : hue < 240 ? [0, second, chroma] : hue < 300 ? [second, 0, chroma] : [chroma, 0, second];
  return `#${parts.map(part => Math.round((part + base) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function hexToHsv(hex) {
  const channels = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
  const [red, green, blue] = channels;
  const max = Math.max(...channels), min = Math.min(...channels), spread = max - min;
  let hue = 0;
  if (spread) {
    if (max === red) hue = 60 * (((green - blue) / spread) % 6);
    else if (max === green) hue = 60 * ((blue - red) / spread + 2);
    else hue = 60 * ((red - green) / spread + 4);
  }
  return { hue: (hue + 360) % 360, saturation: max ? spread / max : 0, brightness: max };
}

function saveRowMarker(id, marker) {
  const row = groupForId(state.rows, id)?.row;
  if (!row) return;
  if (marker) {
    if (marker.color) rememberCustomColor(marker.color);
    const next = { ...rowMarker(row), ...marker };
    if (!next.color) delete next.color;
    if (!next.sticker) delete next.sticker;
    if (Object.keys(next).length) row.marker = next;
    else delete row.marker;
  } else delete row.marker;
  selectedId = null;
  pendingFocusRowId = row.id;
  persist();
  render();
  closeSheet();
  toast(marker ? '标注已保存' : '已清除标注');
}

function showCustomColorPicker(id, initial) {
  closeSheet();
  const sheet = $('sheet');
  sheet.classList.add('color-picker');
  $('overlay').hidden = false;
  sheet.hidden = false;
  const title = document.createElement('div');
  title.className = 'sheet-title'; title.textContent = '自选颜色';
  sheet.append(title);
  let { hue, saturation, brightness } = hexToHsv(initial);
  let current = initial;
  const palette = document.createElement('div');
  palette.className = 'color-palette';
  palette.setAttribute('aria-label', '拖动选择颜色');
  const cursor = document.createElement('span');
  cursor.className = 'color-palette-cursor';
  palette.append(cursor);
  sheet.append(palette);
  const hueSlider = document.createElement('input');
  hueSlider.className = 'color-hue';
  hueSlider.type = 'range'; hueSlider.min = '0'; hueSlider.max = '359'; hueSlider.value = String(Math.round(hue));
  hueSlider.setAttribute('aria-label', '色相');
  sheet.append(hueSlider);
  const details = document.createElement('div');
  details.className = 'color-details';
  const preview = document.createElement('span');
  preview.className = 'color-preview';
  const hexInput = document.createElement('input');
  hexInput.type = 'text'; hexInput.maxLength = 7; hexInput.value = current;
  hexInput.setAttribute('aria-label', '十六进制颜色');
  details.append(preview, hexInput);
  sheet.append(details);
  const update = () => {
    palette.style.backgroundColor = `hsl(${hue}, 100%, 50%)`;
    cursor.style.left = `${saturation * 100}%`;
    cursor.style.top = `${(1 - brightness) * 100}%`;
    preview.style.backgroundColor = current;
    hexInput.value = current;
  };
  const pick = event => {
    const rect = palette.getBoundingClientRect();
    saturation = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    brightness = 1 - Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    current = hsvToHex(hue, saturation, brightness);
    update();
  };
  palette.addEventListener('pointerdown', event => { palette.setPointerCapture(event.pointerId); pick(event); });
  palette.addEventListener('pointermove', event => { if (event.buttons) pick(event); });
  hueSlider.addEventListener('input', () => { hue = Number(hueSlider.value); current = hsvToHex(hue, saturation, brightness); update(); });
  hexInput.addEventListener('change', () => {
    const value = hexInput.value.trim();
    if (!/^#[0-9a-f]{6}$/i.test(value)) { toast('请输入 #RRGGBB 格式'); update(); return; }
    current = value.toLowerCase();
    ({ hue, saturation, brightness } = hexToHsv(current));
    hueSlider.value = String(Math.round(hue));
    update();
  });
  const apply = document.createElement('button');
  apply.type = 'button'; apply.textContent = '使用此颜色';
  apply.addEventListener('click', () => {
    const value = hexInput.value.trim();
    if (!/^#[0-9a-f]{6}$/i.test(value)) { toast('请输入 #RRGGBB 格式'); return; }
    saveRowMarker(id, { color: value.toLowerCase() });
  });
  const back = document.createElement('button');
  back.type = 'button'; back.className = 'cancel'; back.textContent = '返回颜色标注';
  back.addEventListener('click', () => showMarkerPicker(id));
  sheet.append(apply, back);
  update();
}

function showMarkerPicker(id) {
  const row = groupForId(state.rows, id)?.row;
  if (!row) return;
  const current = rowMarker(row);
  closeSheet();
  const sheet = $('sheet');
  sheet.classList.add('marker-picker');
  $('overlay').hidden = false;
  sheet.hidden = false;
  const title = document.createElement('div');
  title.className = 'sheet-title';
  title.textContent = '颜色标注';
  sheet.append(title);
  const caption = document.createElement('p');
  caption.className = 'marker-caption';
  caption.textContent = '半透明颜色可与表情或图片同时使用';
  sheet.append(caption);
  const colors = document.createElement('div');
  colors.className = 'marker-swatches';
  for (const [name, value] of markerColors) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'marker-swatch';
    button.style.backgroundColor = value;
    button.setAttribute('aria-label', name);
    button.title = name;
    if (current.color === value) button.classList.add('current');
    button.addEventListener('click', () => saveRowMarker(id, { color: value }));
    colors.append(button);
  }
  sheet.append(colors);
  if (state.customColors.length) {
    const savedCaption = document.createElement('p');
    savedCaption.className = 'marker-caption marker-subtitle';
    savedCaption.textContent = '我的颜色 · 点选后可重复使用';
    sheet.append(savedCaption);
    const savedColors = document.createElement('div');
    savedColors.className = 'marker-saved-colors';
    for (const value of state.customColors) {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', `使用我的颜色 ${value}`);
      if (current.color?.toLowerCase() === value) button.classList.add('current');
      const swatch = document.createElement('span');
      swatch.className = 'marker-saved-swatch';
      swatch.style.backgroundColor = value;
      const code = document.createElement('span');
      code.textContent = value.toUpperCase();
      button.append(swatch, code);
      button.addEventListener('click', () => saveRowMarker(id, { color: value }));
      savedColors.append(button);
    }
    sheet.append(savedColors);
  }
  const custom = document.createElement('div');
  custom.className = 'marker-custom';
  const colorLabel = document.createElement('span');
  colorLabel.textContent = '自选颜色';
  const openPalette = document.createElement('button');
  openPalette.type = 'button';
  openPalette.textContent = '打开调色盘 ›';
  openPalette.addEventListener('click', () => showCustomColorPicker(id, current.color || '#ff6675'));
  custom.append(colorLabel, openPalette);
  sheet.append(custom);
  const emojiCaption = document.createElement('p');
  emojiCaption.className = 'marker-caption marker-subtitle';
  emojiCaption.textContent = '或者用表情标记';
  sheet.append(emojiCaption);
  const emojis = document.createElement('div');
  emojis.className = 'marker-emojis';
  for (const value of ['📌', '💰', '🛒', '🏠', '🎁', '📅', '⭐', '⚠️']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = value;
    button.setAttribute('aria-label', `使用${value}标记`);
    if (current.sticker?.kind === 'emoji' && current.sticker.value === value) button.classList.add('current');
    button.addEventListener('click', () => saveRowMarker(id, { sticker: { kind: 'emoji', value } }));
    emojis.append(button);
  }
  sheet.append(emojis);
  const photoLabel = document.createElement('label');
  photoLabel.className = 'marker-photo';
  photoLabel.textContent = '从图片取色或使用图片标记';
  const photoInput = document.createElement('input');
  photoInput.type = 'file';
  photoInput.accept = 'image/*';
  photoInput.setAttribute('aria-label', '选择用于取色或标记的图片');
  photoLabel.append(photoInput);
  sheet.append(photoLabel);
  photoInput.addEventListener('change', async () => {
    const file = photoInput.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 10_000_000) { toast('请选择小于 10 MB 的图片'); return; }
    try {
      let bitmap;
      try { bitmap = await createImageBitmap(file); }
      catch {
        const url = URL.createObjectURL(file);
        try {
          bitmap = await new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = reject;
            image.src = url;
          });
        } finally { URL.revokeObjectURL(url); }
      }
      const canvas = document.createElement('canvas');
      canvas.width = 96; canvas.height = 96;
      const context = canvas.getContext('2d');
      const side = Math.min(bitmap.width, bitmap.height);
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, 96, 96);
      context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 96, 96);
      bitmap.close?.();
      const pixels = context.getImageData(0, 0, 96, 96).data;
      const totals = [0, 0, 0];
      for (let i = 0; i < pixels.length; i += 16) {
        totals[0] += pixels[i]; totals[1] += pixels[i + 1]; totals[2] += pixels[i + 2];
      }
      const count = pixels.length / 16;
      const pickedColor = `#${totals.map(total => Math.round(total / count).toString(16).padStart(2, '0')).join('')}`;
      const imageData = canvas.toDataURL('image/jpeg', .72);
      showSheet('使用这张图片', [
        { label: '提取颜色作半透明底色', run: () => saveRowMarker(id, { color: pickedColor }) },
        { label: '图片作小标记', run: () => saveRowMarker(id, { sticker: { kind: 'image', value: imageData } }) }
      ], null, '可用图片的平均颜色标注整行，也可把缩小的图片放在算式旁边。');
    } catch { toast('图片读取失败，请换一张重试'); }
  });
  if (current.color) {
    const clearColor = document.createElement('button');
    clearColor.type = 'button'; clearColor.className = 'marker-clear'; clearColor.textContent = '清除底色';
    clearColor.addEventListener('click', () => saveRowMarker(id, { color: null }));
    sheet.append(clearColor);
  }
  if (current.sticker) {
    const clearSticker = document.createElement('button');
    clearSticker.type = 'button'; clearSticker.className = 'marker-clear'; clearSticker.textContent = '清除表情／图片';
    clearSticker.addEventListener('click', () => saveRowMarker(id, { sticker: null }));
    sheet.append(clearSticker);
  }
  if (current.color || current.sticker) {
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'marker-clear';
    clear.textContent = '清除全部标注';
    clear.addEventListener('click', () => saveRowMarker(id, null));
    sheet.append(clear);
  }
  const cancel = document.createElement('button');
  cancel.type = 'button'; cancel.className = 'cancel'; cancel.textContent = '取消';
  cancel.addEventListener('click', closeSheet);
  sheet.append(cancel);
}

function openRowActions(id) {
  const row = state.rows.find(item => item.id === id);
  if (!row) return;
  showSheet('这条记录', [
    ...(groupForId(state.rows, id)?.notes.length ? [{ label: '查看备注', run: () => showNoteDetails(id) }] : []),
    ...(groupForId(state.rows, id)?.notes.length ? [{ label: '编辑备注', run: () => editNotes(id) }] : []),
    { label: '插入备注', run: () => showSheet('写备注', [{ label: '保存备注', run: text => {
      if (!text) return;
      const group = groupForId(state.rows, id);
      if (!group) return;
      const index = state.rows.findIndex(item => item.id === group.rows.at(-1).id);
      state.rows.splice(index + 1, 0, { id: freshId(), type: 'note', text, at: Date.now() });
      pendingFocusRowId = group.row.id;
      persist(); render();
    } }], { placeholder: '输入备注', multiline: true }) },
    { label: '颜色标注', run: () => showMarkerPicker(id) },
    { label: '分段求和', run: () => insertSum(id, true) },
    { label: '求和', run: () => insertSum(id, false) },
    ...(row.result !== undefined ? [{ label: '复制答案', run: () => copyText(row.result) }] : []),
    { label: '复制该行', run: () => copyText(rowText(groupForId(state.rows, id))) },
    { label: '复制全部', run: () => copyText(rowsText(state.rows)) },
    { label: '删除该行', danger: true, run: () => {
      const group = groupForId(state.rows, id);
      if (!group) return;
      state.trash.unshift(...rowsForTrash(group.rows));
      const ids = new Set(group.rows.map(part => part.id));
      state.rows = state.rows.filter(item => !ids.has(item.id));
      selectedId = null; persist(); render();
    } },
    { label: '清空', danger: true, run: confirmClear }
  ]);
}

function rowsForTrash(rows) {
  const deletedAt = Date.now();
  const deletedBatchId = freshId();
  return rows.map((row, deletedOrder) => ({ ...structuredClone(row), deletedAt, deletedBatchId, deletedOrder }));
}

function restoredTrashRow(row) {
  const restored = structuredClone(row);
  delete restored.deletedAt;
  delete restored.deletedBatchId;
  delete restored.deletedOrder;
  delete restored.deletedGroupId;
  return restored;
}

function recentTrashBatch() {
  const first = state.trash[0];
  if (!first) return [];
  if (first.deletedBatchId) return state.trash.filter(row => row.deletedBatchId === first.deletedBatchId);
  if (first.deletedGroupId) return state.trash.filter(row => row.deletedGroupId === first.deletedGroupId && row.deletedAt === first.deletedAt);
  // Older versions stamped each row in a cleared ledger separately, sometimes
  // crossing a millisecond boundary. Those rows remain adjacent in the trash.
  const batch = [];
  for (const row of state.trash) {
    if (row.deletedBatchId || row.deletedGroupId || Math.abs((row.deletedAt ?? 0) - (first.deletedAt ?? 0)) > 1000) break;
    batch.push(row);
  }
  return batch;
}

function confirmClear() {
  if (!state.rows.length) { toast('当前没有记录'); return; }
  showSheet('清除历史记录？可在回收站恢复', [{ label: '清除历史记录', danger: true, run: () => { state.trash.unshift(...rowsForTrash(state.rows)); state.rows = []; entry = { left: '', op: '', right: '', completed: false }; setSamsungExpression('', 0); samsungCompleted = false; samsungHistory = false; selectedId = null; persist(); render(); toast('已清空'); } }]);
}

function saveArchive() {
  if (!state.rows.length) { toast('先计算几笔再存档'); return; }
  showSheet('存档当前流水', [{ label: '保存', run: title => { state.archives.unshift({ id: freshId(), title: title || `流水 ${new Date().toLocaleString('zh-CN')}`, rows: structuredClone(state.rows), at: Date.now() }); persist(); toast('已存档'); } }], { placeholder: '存档名称（可留空）' });
}

function listArchives() {
  if (!state.archives.length) { toast('还没有存档'); return; }
  showSheet('存档', state.archives.map(archive => ({ label: `${archive.title} · ${archive.rows.length} 行`, run: () => showSheet(archive.title, [
    { label: '打开存档', run: () => {
      if (state.rows.length && JSON.stringify(state.rows) !== JSON.stringify(archive.rows)) {
        state.archives.unshift({ id: freshId(), title: `自动备份 ${new Date().toLocaleString('zh-CN')}`, rows: structuredClone(state.rows), at: Date.now() });
      }
      state.rows = structuredClone(archive.rows);
      selectedId = null; collapsed = false; samsungHistory = false; entry = { left: '', op: '', right: '', completed: false }; setSamsungExpression('', 0); samsungCompleted = false;
      $('settings').hidden = true; persist(); render();
    } },
    { label: '复制内容', run: () => copyText(rowsText(archive.rows)) },
    { label: '删除存档', danger: true, run: () => showSheet('确定删除这个存档？', [{ label: '删除存档', danger: true, run: () => { state.archives = state.archives.filter(item => item.id !== archive.id); persist(); toast('已删除存档'); } }]) }
  ]) })));
}

function listTrash() {
  if (!state.trash.length) { toast('回收站是空的'); return; }
  showSheet('回收站', [
    { label: '恢复最近删除的记录', run: () => {
      const batch = recentTrashBatch();
      const batchRows = new Set(batch);
      state.trash = state.trash.filter(row => !batchRows.has(row));
      state.rows.push(...batch.sort((a, b) => (a.deletedOrder ?? 0) - (b.deletedOrder ?? 0)).map(restoredTrashRow));
      persist(); render(); toast(`已恢复 ${batch.length} 条记录`);
    } },
    { label: `恢复全部 ${state.trash.length} 行`, run: () => {
      const restored = [...state.trash].sort((a, b) => (a.deletedAt ?? 0) - (b.deletedAt ?? 0) || (a.deletedOrder ?? 0) - (b.deletedOrder ?? 0));
      state.rows.push(...restored.map(restoredTrashRow));
      state.trash = [];
      persist(); render(); toast(`已恢复 ${restored.length} 条记录`);
    } },
    { label: '永久清空回收站', danger: true, run: () => confirmPurgeTrash(1) }
  ]);
}

function confirmPurgeTrash(step) {
  if (!state.trash.length) { toast('回收站是空的'); return; }
  showSheet(`永久清空回收站 · 第 ${step}/3 次确认`, [{
    label: step === 3 ? '确认永久删除' : '继续确认',
    danger: true,
    run: () => {
      if (step < 3) confirmPurgeTrash(step + 1);
      else { state.trash = []; persist(); toast('回收站已永久清空'); }
    }
  }], null, `${state.trash.length} 条记录及其备注、颜色和标记将无法恢复。`);
}

function settingOptions(kind) {
  const options = {
    theme: Object.entries(themePresets).map(([value, preset]) => [preset.name, value]),
    keyboard: [['经典键盘', 'classic'], ['紧凑键盘', 'compact']],
    fontSize: [['小', 'small'], ['标准', 'normal'], ['大', 'large']],
    precision: [['0 位', 0], ['2 位', 2], ['4 位', 4], ['6 位', 6], ['8 位', 8], ['10 位', 10], ['12 位', 12]],
    voiceInputKey: [
      ['长按 0（推荐）', '0'],
      ['长按 () 括号键', '()'],
      ['长按 % 百分号', '%'],
      ['长按 . 小数点', '.'],
      ['长按 ⌫ 退格键', 'back'],
      ['关闭长按键盘触发', 'none']
    ],
    voiceInputMode: [
      ['连续连算（说完停顿自动算并继续听）', 'continuous'],
      ['按住说话（松手后立即计算一次）', 'hold'],
      ['单次识别（说完一句自动停止）', 'single']
    ],
    voicePauseMs: [
      ['0.9 秒（语速较快）', 900],
      ['1.3 秒（标准推荐）', 1300],
      ['2.0 秒（语速较慢）', 2000]
    ],
    historyTapAction: [
      ['粘贴整个算式（默认）', 'paste-formula'],
      ['粘贴计算结果', 'paste-result'],
      ['仅复制算式到剪贴板', 'copy-formula'],
      ['弹出操作菜单', 'open-menu']
    ],
    historyPasteMode: [
      ['智能衔接（空/算完替换，输入中追加）', 'smart'],
      ['始终替换整个输入框', 'replace'],
      ['始终追加到光标位置', 'append']
    ]
  }[kind];
  if (!options) return;
  const titles = {
    theme: '主题', keyboard: '键盘', fontSize: '字体大小', precision: '小数位数',
    voiceInputKey: '语音触发键', voiceInputMode: '语音输入模式', voicePauseMs: '停顿自动计算时长',
    historyTapAction: '点击历史记录行为', historyPasteMode: '粘贴填充方式'
  };
  showSheet('选择' + titles[kind], options.map(([label, value]) => ({ label, run: () => { const name = kind === 'precision' && advancedTheme() ? 'samsungPrecision' : kind; state.settings[name] = value; if (kind === 'theme') { collapsed = false; samsungHistory = false; } persist(); render(); } })));
}

function toggleSpeaker() {
  if (state.settings.voice === 'none') state.settings.voice = previousVoice;
  else { previousVoice = state.settings.voice; state.settings.voice = 'none'; }
  if (state.settings.voice === 'none') {
    window.webkit?.messageHandlers?.stopSpeech?.postMessage('stop');
    window.speechSynthesis?.cancel();
  }
  persist(); render(); toast(state.settings.voice === 'none' ? '已静音' : '声音已开启');
}

function showEmberMore() {
  showSheet('更多', [
    { label: '清空历史', danger: true, run: confirmClear },
    { label: state.settings.voice === 'none' ? '开启声音' : '静音', run: toggleSpeaker },
    { label: '选择声音', run: () => { $('soundPage').hidden = false; } },
    { label: '选择主题', run: () => settingOptions('theme') }
  ]);
}

function renderVoiceBar() {
  const bar = $('voiceBar');
  const active = voiceState.active || voiceState.starting;
  bar.hidden = !active;
  $('samsungVoiceToggle').classList.toggle('active', active);
  document.querySelectorAll('#samsungKeyboard [data-samsung-key]').forEach(button => {
    const isTrigger = state.settings.voiceInputKey !== 'none' && button.dataset.samsungKey === state.settings.voiceInputKey;
    button.classList.toggle('is-listening', isTrigger && active);
  });
  if (!active) return;
  const modeText = voiceState.starting
    ? '正在启动麦克风…'
    : voiceState.mode === 'continuous'
      ? '连续连算中'
      : voiceState.mode === 'hold'
        ? '按住说话 · 松手计算'
        : '语音输入中';
  $('voiceModeLabel').textContent = modeText;
  const badge = $('voiceCountBadge');
  badge.hidden = voiceState.count <= 0;
  badge.textContent = `已记 ${voiceState.count} 笔`;
  $('voiceTranscript').textContent = voiceState.lastTranscript || (voiceState.mode === 'continuous'
    ? '直接说算式，如“89 加 6”，停顿自动记入并继续听下一组'
    : '请说出算式，如“324 加 457 等于多少”');
  const preview = $('voiceExprPreview');
  const pending = voiceState.lastPending;
  if (pending?.expression) {
    let calcPreview = '';
    if (pending.valid && pending.hasOperator) {
      try { calcPreview = ` = ${formattedResult(evaluateExpression(pending.expression, samsungDigits()))}`; } catch { /* ignore */ }
    }
    preview.textContent = `${samsungExpressionText(pending.expression)}${calcPreview}`;
    preview.hidden = false;
  } else {
    preview.hidden = true;
  }
  const commitBtn = $('voiceCommitBtn');
  commitBtn.hidden = !(voiceState.mode === 'continuous' && pending?.valid && pending?.hasOperator);
  $('voiceStopBtn').textContent = voiceState.mode === 'continuous' ? '完成' : '停止';
}

function updateVoiceWave(level) {
  const wave = $('voiceWave');
  if (!wave) return;
  wave.classList.remove('idle');
  const bars = wave.querySelectorAll('i');
  const clamped = Math.max(0.08, Math.min(1, Number(level) || 0));
  const heights = [
    4 + Math.round(clamped * 9),
    5 + Math.round(clamped * 11),
    4 + Math.round(clamped * 8)
  ];
  bars.forEach((bar, i) => { bar.style.height = `${heights[i]}px`; });
}

function clearVoiceSilenceTimer() {
  if (voiceState.silenceTimer) {
    clearTimeout(voiceState.silenceTimer);
    voiceState.silenceTimer = null;
  }
}

function commitVoiceExpression(expression, { keepListening = true, silentReset = false } = {}) {
  if (!expression) return false;
  const autoEval = state.settings.voiceAutoEval !== false;
  if (!autoEval) {
    setSamsungExpression(expression);
    samsungCompleted = false;
    persistSoon();
    renderEntry();
    return true;
  }
  try {
    const result = evaluateExpression(expression, samsungDigits());
    state.rows.push({ id: freshId(), type: 'calc', expression, result, at: Date.now() });
    voiceState.count += 1;
    selectedId = null;
    if (keepListening && voiceState.mode === 'continuous') {
      setSamsungExpression('', 0);
      samsungCompleted = false;
    } else {
      setSamsungExpression(result);
      samsungCompleted = true;
    }
    if (window.webkit?.messageHandlers?.haptic) {
      window.webkit.messageHandlers.haptic.postMessage('light');
    } else {
      navigator.vibrate?.(12);
    }
    // Speak result aloud using user's selected calculator voice model (native echo gate prevents feedback loop)
    if (state.settings.voiceSpeakResult !== false) speakResult(result);
    persist();
    render();
    if (silentReset && window.webkit?.messageHandlers?.voiceResetSegment) {
      window.webkit.messageHandlers.voiceResetSegment.postMessage('reset');
    }
    return true;
  } catch (error) {
    toast(error.message || '算式无法计算');
    return false;
  }
}

function scheduleVoiceSilenceCommit() {
  clearVoiceSilenceTimer();
  if (!voiceState.active || voiceState.mode === 'hold') return;
  const pauseMs = Math.max(600, Number(state.settings.voicePauseMs) || 1300);
  voiceState.silenceTimer = setTimeout(() => {
    voiceState.silenceTimer = null;
    const pending = voiceState.lastPending;
    if (!voiceState.active || !pending) return;
    if (pending.valid && pending.hasOperator) {
      const expr = pending.expression;
      voiceState.lastPending = null;
      voiceState.lastTranscript = '';
      if (voiceState.mode === 'continuous') {
        voiceState.committedInSession = 0;
        commitVoiceExpression(expr, { keepListening: true, silentReset: true });
        renderVoiceBar();
      } else {
        commitVoiceExpression(expr, { keepListening: false, silentReset: false });
        stopVoiceInput(false);
      }
    } else if (pending.valid && pending.expression) {
      // Single number without operator: keep it in entry so user can continue speaking or edit
      setSamsungExpression(pending.expression);
      samsungCompleted = false;
      renderEntry();
      if (voiceState.mode === 'single') stopVoiceInput(false);
    }
  }, pauseMs);
}

function handleVoiceTranscript(text, isFinal, sessionId) {
  if (!voiceState.active) return;
  if (sessionId && sessionId !== voiceState.sessionId) {
    voiceState.sessionId = sessionId;
    voiceState.committedInSession = 0;
  }
  const cleanText = String(text || '').trim();
  voiceState.lastTranscript = cleanText;
  if (!cleanText) {
    voiceState.lastPending = null;
    renderVoiceBar();
    return;
  }
  const { completed, pending } = splitSpokenMathStream(cleanText);
  if (completed.length > voiceState.committedInSession) {
    const newlyCompleted = completed.slice(voiceState.committedInSession);
    voiceState.committedInSession = completed.length;
    for (const item of newlyCompleted) {
      commitVoiceExpression(item.expression, {
        keepListening: voiceState.mode === 'continuous',
        silentReset: false
      });
    }
    if (voiceState.mode === 'continuous' && !pending && window.webkit?.messageHandlers?.voiceResetSegment) {
      voiceState.committedInSession = 0;
      voiceState.lastTranscript = '';
      window.webkit.messageHandlers.voiceResetSegment.postMessage('reset');
    } else if (voiceState.mode !== 'continuous' && !pending) {
      voiceState.lastPending = null;
      stopVoiceInput(false);
      return;
    }
  }
  voiceState.lastPending = pending;
  if (pending?.expression) {
    setSamsungExpression(pending.expression);
    samsungCompleted = false;
    renderEntry();
  }
  renderVoiceBar();
  if (isFinal) {
    clearVoiceSilenceTimer();
    if (pending?.valid && pending?.hasOperator) {
      const expr = pending.expression;
      voiceState.lastPending = null;
      commitVoiceExpression(expr, {
        keepListening: voiceState.mode === 'continuous',
        silentReset: false
      });
    }
    voiceState.committedInSession = 0;
    voiceState.lastTranscript = '';
    renderVoiceBar();
  } else {
    scheduleVoiceSilenceCommit();
  }
}

function startVoiceInput(modeOverride = null) {
  if (voiceState.active || voiceState.starting) return;
  const mode = modeOverride || state.settings.voiceInputMode || 'continuous';
  if (samsungHistory) {
    samsungHistory = false;
    render();
  }
  clearVoiceSilenceTimer();
  voiceState.starting = true;
  voiceState.active = false;
  voiceState.mode = mode;
  voiceState.count = 0;
  voiceState.committedInSession = 0;
  voiceState.lastPending = null;
  voiceState.lastTranscript = '';
  $('voiceWave')?.classList.add('idle');
  renderVoiceBar();
  if (window.webkit?.messageHandlers?.haptic) {
    window.webkit.messageHandlers.haptic.postMessage('medium');
  } else {
    navigator.vibrate?.(18);
  }

  if (window.webkit?.messageHandlers?.voiceStart) {
    window.webkit.messageHandlers.voiceStart.postMessage({ mode });
    return;
  }

  // Fallback for browser testing via Web Speech API
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    voiceState.starting = false;
    renderVoiceBar();
    toast('请在 iPhone App 中使用原生语音输入');
    return;
  }
  try {
    const rec = new SpeechRec();
    rec.lang = 'zh-CN';
    rec.interimResults = true;
    rec.continuous = mode === 'continuous';
    voiceState.webRecognition = rec;
    rec.onstart = () => {
      voiceState.starting = false;
      voiceState.active = true;
      voiceState.sessionId += 1;
      voiceState.committedInSession = 0;
      renderVoiceBar();
    };
    rec.onresult = event => {
      let full = '';
      let anyFinal = false;
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        full += event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) anyFinal = true;
      }
      handleVoiceTranscript(full, anyFinal && mode !== 'continuous', voiceState.sessionId);
    };
    rec.onerror = () => {
      toast('语音识别未成功，请重试');
      stopVoiceInput(false);
    };
    rec.onend = () => {
      if (voiceState.active && voiceState.mode === 'continuous') {
        try { rec.start(); } catch { stopVoiceInput(false); }
      } else if (voiceState.active) {
        stopVoiceInput(true);
      }
    };
    rec.start();
  } catch {
    voiceState.starting = false;
    renderVoiceBar();
    toast('无法启动语音识别');
  }
}

function stopVoiceInput(commitPending = true) {
  clearVoiceSilenceTimer();
  const pending = voiceState.lastPending;
  const wasActive = voiceState.active || voiceState.starting;
  const count = voiceState.count;
  voiceState.active = false;
  voiceState.starting = false;
  voiceState.holdTriggered = false;
  voiceState.lastPending = null;
  voiceState.lastTranscript = '';
  voiceState.committedInSession = 0;

  if (window.webkit?.messageHandlers?.voiceStop) {
    window.webkit.messageHandlers.voiceStop.postMessage('stop');
  }
  if (voiceState.webRecognition) {
    try { voiceState.webRecognition.onend = null; voiceState.webRecognition.stop(); } catch { /* ignore */ }
    voiceState.webRecognition = null;
  }
  if (commitPending && pending?.valid && pending?.hasOperator) {
    commitVoiceExpression(pending.expression, { keepListening: false, silentReset: false });
  } else if (wasActive && count > 0) {
    toast(`语音连算完成，共记录 ${count} 笔`);
  }
  renderVoiceBar();
}

window.__onNativeVoiceEvent = function onNativeVoiceEvent(event) {
  if (!event || typeof event !== 'object') return;
  if (event.type === 'state') {
    if (event.state === 'starting') {
      voiceState.starting = true;
      renderVoiceBar();
    } else if (event.state === 'listening') {
      voiceState.starting = false;
      voiceState.active = true;
      voiceState.sessionId = Number(event.sessionId) || (voiceState.sessionId + 1);
      voiceState.committedInSession = 0;
      renderVoiceBar();
    } else if (event.state === 'stopped') {
      clearVoiceSilenceTimer();
      const pending = voiceState.lastPending;
      const shouldCommit = voiceState.active && pending?.valid && pending?.hasOperator;
      const count = voiceState.count;
      const wasActive = voiceState.active;
      voiceState.active = false;
      voiceState.starting = false;
      voiceState.holdTriggered = false;
      voiceState.lastPending = null;
      voiceState.lastTranscript = '';
      if (shouldCommit) {
        commitVoiceExpression(pending.expression, { keepListening: false, silentReset: false });
      } else if (wasActive && count > 0) {
        toast(`语音连算完成，共记录 ${count} 笔`);
      }
      renderVoiceBar();
    }
  } else if (event.type === 'restarted') {
    voiceState.sessionId = Number(event.sessionId) || (voiceState.sessionId + 1);
    voiceState.committedInSession = 0;
    voiceState.lastPending = null;
    voiceState.lastTranscript = '';
    renderVoiceBar();
  } else if (event.type === 'partial') {
    handleVoiceTranscript(event.text, false, Number(event.sessionId) || voiceState.sessionId);
  } else if (event.type === 'final') {
    handleVoiceTranscript(event.text, true, Number(event.sessionId) || voiceState.sessionId);
  } else if (event.type === 'level') {
    updateVoiceWave(event.value);
  } else if (event.type === 'error') {
    toast(event.message || '语音识别出错');
  }
};

$('keyboard').addEventListener('click', event => { const key = event.target.closest('[data-key]')?.dataset.key; if (key) pressKey(key); });
let clearLongTimer;
let ignoreClearClickUntil = 0;
let voiceLongTimer;
let ignoreVoiceKeyClickUntil = 0;
let ignoredVoiceKeyName = '';
const samsungKeyboard = $('samsungKeyboard');
samsungKeyboard.addEventListener('pointerdown', event => {
  const button = event.target.closest('[data-samsung-key]');
  if (!button) return;
  const key = button.dataset.samsungKey;
  button.classList.add('is-pressed');
  if (key === 'C') {
    clearTimeout(clearLongTimer);
    clearLongTimer = setTimeout(() => {
      ignoreClearClickUntil = Date.now() + 700;
      toggleSpeaker();
      button.classList.add('long-pressed');
    }, 520);
  }
  if (state.settings.voiceInputKey !== 'none' && key === state.settings.voiceInputKey) {
    clearTimeout(voiceLongTimer);
    voiceLongTimer = setTimeout(() => {
      ignoreVoiceKeyClickUntil = Date.now() + 800;
      ignoredVoiceKeyName = key;
      button.classList.add('long-pressed');
      if (voiceState.active || voiceState.starting) {
        stopVoiceInput(true);
      } else {
        voiceState.holdTriggered = state.settings.voiceInputMode === 'hold';
        startVoiceInput(state.settings.voiceInputMode);
      }
    }, 420);
  }
});
for (const name of ['pointerup', 'pointercancel', 'pointerleave']) samsungKeyboard.addEventListener(name, event => {
  clearTimeout(clearLongTimer);
  clearTimeout(voiceLongTimer);
  if (voiceState.holdTriggered && (name === 'pointerup' || name === 'pointercancel')) {
    voiceState.holdTriggered = false;
    setTimeout(() => stopVoiceInput(true), 220);
  }
  const button = event.target.closest('[data-samsung-key]');
  if (button) setTimeout(() => button.classList.remove('is-pressed', 'long-pressed'), 45);
});
samsungKeyboard.addEventListener('click', event => {
  const key = event.target.closest('[data-samsung-key]')?.dataset.samsungKey;
  if (!key) return;
  if (key === 'C' && Date.now() < ignoreClearClickUntil) { ignoreClearClickUntil = 0; return; }
  if (key === ignoredVoiceKeyName && Date.now() < ignoreVoiceKeyClickUntil) { ignoreVoiceKeyClickUntil = 0; ignoredVoiceKeyName = ''; return; }
  pressSamsungKey(key);
});
for (const keyboard of [$('keyboard'), samsungKeyboard, $('samsungHistoryPanel'), $('emberKeyboard'), $('converterKeyboard')]) {
  keyboard.addEventListener('contextmenu', event => event.preventDefault());
  keyboard.addEventListener('selectstart', event => event.preventDefault());
}
$('samsungHistoryPanel').addEventListener('click', event => { const key = event.target.closest('[data-samsung-key]')?.dataset.samsungKey; if (key) pressSamsungKey(key); });
$('emberKeyboard').addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.samsungKey) pressSamsungKey(button.dataset.samsungKey);
  else if (button.dataset.emberAction === 'speaker') toggleSpeaker();
  else if (button.dataset.emberAction === 'copy') copyText(samsungExpression || lastResult());
});
$('emberMenu').addEventListener('click', showEmberMore);
$('emberTabbar').addEventListener('click', event => {
  const tab = event.target.closest('[data-ember-tab]')?.dataset.emberTab;
  if (tab === 'settings') { $('settings').hidden = false; render(); }
  else if (tab === 'more') showEmberMore();
});
$('samsungHistoryToggle').addEventListener('click', () => { samsungHistory = !samsungHistory; render(); });
$('samsungClearHistory').addEventListener('click', confirmClear);
$('samsungRoot').addEventListener('click', pressSamsungRoot);
$('samsungConvert').addEventListener('click', convertSamsung);
$('converterBack').addEventListener('click', () => { $('converter').hidden = true; });
$('converterFrom').addEventListener('change', event => { converterState.from = event.target.value; renderConverter(); });
$('converterTo').addEventListener('change', event => { converterState.to = event.target.value; renderConverter(); });
$('converterSwap').addEventListener('click', () => { [converterState.from, converterState.to] = [converterState.to, converterState.from]; renderConverter(); });
$('converterOutput').addEventListener('click', () => { if (converterState.rawResult) copyText(converterState.rawResult); });
$('converterKeyboard').addEventListener('click', event => { const key = event.target.closest('[data-converter-key]')?.dataset.converterKey; if (key) pressConverterKey(key); });
const rulerState = {
  mmA: 50,
  mmB: 10,
  dragging: null
};

function getNativeScreenMetrics() {
  const m = window.__nativeScreenMetrics;
  if (m && Number(m.pointsPerMM) > 1) return m;
  return { model: 'Web', ppi: 460, scale: window.devicePixelRatio || 3, nativeScale: window.devicePixelRatio || 3, pointsPerMM: 460 / 3 / 25.4 };
}

function getRulerPxPerMM() {
  const base = getNativeScreenMetrics().pointsPerMM;
  const cal = Number(state.settings.rulerCalibration) || 1;
  return base * Math.max(0.85, Math.min(1.15, cal));
}

function getRulerOriginY() {
  if (state.settings.rulerTopEdge) return 0;
  const topInset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-top')) || 0;
  return Math.max(58, topInset + 16);
}

function formatRulerNumber(value, digits) {
  return Number(value).toFixed(digits).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

function currentRulerMeasuredMM() {
  return state.settings.rulerDual ? Math.abs(rulerState.mmA - rulerState.mmB) : Math.max(0, rulerState.mmA);
}

function renderRuler() {
  const page = $('rulerPage');
  if (page.hidden) return;
  const dark = page.classList.contains('samsung-dark-ruler');
  const side = state.settings.rulerSide || 'left';
  const dual = !!state.settings.rulerDual;
  const topEdge = !!state.settings.rulerTopEdge;
  page.classList.toggle('side-right', side === 'right');
  page.classList.toggle('side-both', side === 'both');

  const width = page.clientWidth || window.innerWidth;
  const height = page.clientHeight || window.innerHeight;
  const pxPerMM = getRulerPxPerMM();
  const originY = getRulerOriginY();
  const maxMM = Math.max(10, (height - originY) / pxPerMM);

  rulerState.mmA = Math.max(0, Math.min(maxMM, rulerState.mmA));
  rulerState.mmB = Math.max(0, Math.min(maxMM, rulerState.mmB));

  const canvas = $('rulerCanvas');
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const majorColor = dark ? '#eef2f6' : '#1f2328';
  const midColor = dark ? '#b0b8c4' : '#4a5058';
  const minorColor = dark ? '#67707c' : '#8a919b';

  const drawMetricSide = onRight => {
    const totalMM = Math.ceil((height - originY) / pxPerMM);
    ctx.textBaseline = 'middle';
    ctx.textAlign = onRight ? 'right' : 'left';
    for (let mm = 0; mm <= totalMM; mm += 1) {
      const y = originY + mm * pxPerMM;
      if (y < 0 || y > height) continue;
      const isCm = mm % 10 === 0;
      const isHalf = !isCm && mm % 5 === 0;
      const tickLen = isCm ? 38 : isHalf ? 26 : 15;
      ctx.beginPath();
      ctx.strokeStyle = isCm ? majorColor : isHalf ? midColor : minorColor;
      ctx.lineWidth = isCm ? 1.6 : isHalf ? 1.2 : 0.9;
      const xStart = onRight ? width : 0;
      const xEnd = onRight ? width - tickLen : tickLen;
      ctx.moveTo(xStart, y);
      ctx.lineTo(xEnd, y);
      ctx.stroke();
      if (isCm) {
        const cm = mm / 10;
        ctx.fillStyle = majorColor;
        ctx.font = '600 15px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        const label = cm === 0 ? '0 cm' : String(cm);
        ctx.fillText(label, onRight ? width - tickLen - 7 : tickLen + 7, y + (cm === 0 && originY < 10 ? 9 : 0));
      }
    }
  };

  const drawImperialRight = () => {
    const pxPerSixteenth = (25.4 / 16) * pxPerMM;
    const totalSteps = Math.ceil((height - originY) / pxPerSixteenth);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    for (let step = 0; step <= totalSteps; step += 1) {
      const y = originY + step * pxPerSixteenth;
      if (y < 0 || y > height) continue;
      const isInch = step % 16 === 0;
      const isHalf = !isInch && step % 8 === 0;
      const isQuarter = !isInch && !isHalf && step % 4 === 0;
      const tickLen = isInch ? 34 : isHalf ? 24 : isQuarter ? 18 : 11;
      ctx.beginPath();
      ctx.strokeStyle = isInch ? majorColor : isHalf ? midColor : minorColor;
      ctx.lineWidth = isInch ? 1.5 : isHalf ? 1.15 : 0.85;
      ctx.moveTo(width, y);
      ctx.lineTo(width - tickLen, y);
      ctx.stroke();
      if (isInch) {
        const inch = step / 16;
        ctx.fillStyle = midColor;
        ctx.font = '600 13px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.fillText(inch === 0 ? '0 in' : `${inch}"`, width - tickLen - 6, y + (inch === 0 && originY < 10 ? 9 : 0));
      }
    }
  };

  if (side === 'right') {
    drawMetricSide(true);
  } else if (side === 'both') {
    drawMetricSide(false);
    drawImperialRight();
  } else {
    drawMetricSide(false);
  }

  const zeroLine = $('rulerZeroLine');
  zeroLine.style.top = `${originY}px`;
  zeroLine.hidden = topEdge;

  const yA = originY + rulerState.mmA * pxPerMM;
  const yB = originY + rulerState.mmB * pxPerMM;
  $('rulerCursorA').style.top = `${yA}px`;
  $('rulerCursorB').hidden = !dual;
  if (dual) $('rulerCursorB').style.top = `${yB}px`;

  const band = $('rulerRangeBand');
  band.hidden = false;
  const topY = dual ? Math.min(yA, yB) : originY;
  const bottomY = dual ? Math.max(yA, yB) : yA;
  band.style.top = `${topY}px`;
  band.style.height = `${Math.max(0, bottomY - topY)}px`;

  const measuredMM = currentRulerMeasuredMM();
  const measuredCM = measuredMM / 10;
  const measuredIN = measuredMM / 25.4;
  $('rulerCmValue').textContent = `${measuredCM.toFixed(2)} cm`;
  $('rulerSubValue').textContent = `${measuredMM.toFixed(1)} mm · ${measuredIN.toFixed(2)} in`;

  const metrics = getNativeScreenMetrics();
  const cal = Number(state.settings.rulerCalibration) || 1;
  $('rulerSpecBadge').textContent = Math.abs(cal - 1) < 0.001
    ? `${Math.round(metrics.ppi)} PPI · 国际 1:1`
    : `已校准 ×${cal.toFixed(3)}`;
  $('rulerSideToggle').textContent = { left: '左侧 cm', right: '右侧 cm', both: '左 cm / 右 in' }[side] || '左侧 cm';
  $('rulerModeToggle').textContent = dual ? '双线区间' : '单线测量';
  $('rulerOriginToggle').textContent = topEdge ? '物理顶边 0' : '避让顶部 0';
}

function openRuler() {
  if (voiceState.active || voiceState.starting) stopVoiceInput(false);
  $('rulerPage').hidden = false;
  $('rulerPage').classList.toggle('samsung-dark-ruler', isSamsungTheme() && (state.settings.theme === 'samsung-dark' || !!appearance?.matches));
  requestAnimationFrame(renderRuler);
}

function openRulerCalibration() {
  closeSheet();
  const sheet = $('sheet');
  $('overlay').hidden = false;
  sheet.hidden = false;
  const title = document.createElement('div');
  title.className = 'sheet-title';
  title.textContent = '国际标准尺子校准';
  sheet.append(title);

  const box = document.createElement('div');
  box.className = 'ruler-calib-box';
  const desc = document.createElement('div');
  desc.className = 'ruler-calib-meta';
  desc.textContent = '把标准银行卡或身份证的窄边（国际 ISO 标准 53.98 mm）横贴在下方色块上对比：';
  const preview = document.createElement('div');
  preview.className = 'ruler-calib-preview';
  preview.textContent = '标准卡片宽 53.98 mm';
  const slider = document.createElement('input');
  slider.className = 'ruler-calib-slider';
  slider.type = 'range';
  slider.min = '0.90';
  slider.max = '1.10';
  slider.step = '0.002';
  slider.value = String(Number(state.settings.rulerCalibration) || 1);
  const meta = document.createElement('div');
  meta.className = 'ruler-calib-meta';

  const base = getNativeScreenMetrics().pointsPerMM;
  const updatePreview = () => {
    const val = Number(slider.value) || 1;
    const widthPx = 53.98 * base * val;
    preview.style.width = `${widthPx.toFixed(1)}px`;
    meta.textContent = `当前比例 ×${val.toFixed(3)}（1 cm = ${(10 * base * val).toFixed(2)} pt）`;
  };
  slider.addEventListener('input', updatePreview);
  updatePreview();

  box.append(desc, preview, slider, meta);
  sheet.append(box);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.textContent = '保存校准';
  saveBtn.addEventListener('click', () => {
    state.settings.rulerCalibration = Number(slider.value) || 1;
    persist();
    closeSheet();
    renderRuler();
    toast('尺子校准已保存');
  });
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.textContent = '恢复出厂 1:1 国际标准';
  resetBtn.addEventListener('click', () => {
    state.settings.rulerCalibration = 1;
    persist();
    closeSheet();
    renderRuler();
    toast('已恢复 1:1 国际标准');
  });
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'cancel';
  cancelBtn.textContent = '取消';
  cancelBtn.addEventListener('click', closeSheet);
  sheet.append(saveBtn, resetBtn, cancelBtn);
}

function updateRulerFromClientY(clientY) {
  const rect = $('rulerPage').getBoundingClientRect();
  const y = clientY - rect.top;
  const originY = getRulerOriginY();
  const pxPerMM = getRulerPxPerMM();
  const maxMM = Math.max(10, (rect.height - originY) / pxPerMM);
  const mm = Math.max(0, Math.min(maxMM, (y - originY) / pxPerMM));
  if (rulerState.dragging === 'b') rulerState.mmB = mm;
  else rulerState.mmA = mm;
  renderRuler();
}

$('rulerPage').addEventListener('pointerdown', event => {
  if (event.target.closest('.ruler-hud')) return;
  const cursorEl = event.target.closest('[data-cursor]');
  if (cursorEl) {
    rulerState.dragging = cursorEl.dataset.cursor;
  } else if (state.settings.rulerDual) {
    const rect = $('rulerPage').getBoundingClientRect();
    const mm = (event.clientY - rect.top - getRulerOriginY()) / getRulerPxPerMM();
    rulerState.dragging = Math.abs(mm - rulerState.mmB) < Math.abs(mm - rulerState.mmA) ? 'b' : 'a';
  } else {
    rulerState.dragging = 'a';
  }
  $('rulerPage').setPointerCapture?.(event.pointerId);
  updateRulerFromClientY(event.clientY);
});
$('rulerPage').addEventListener('pointermove', event => {
  if (!rulerState.dragging) return;
  updateRulerFromClientY(event.clientY);
});
for (const name of ['pointerup', 'pointercancel']) {
  $('rulerPage').addEventListener(name, () => { rulerState.dragging = null; });
}

$('samsungRuler').addEventListener('click', openRuler);
$('rulerBack').addEventListener('click', () => { $('rulerPage').hidden = true; });
$('rulerCopyMm').addEventListener('click', () => copyText(`${formatRulerNumber(currentRulerMeasuredMM(), 1)}`));
$('rulerCopyCm').addEventListener('click', () => copyText(`${formatRulerNumber(currentRulerMeasuredMM() / 10, 2)}`));
$('rulerInsertCalc').addEventListener('click', () => {
  const cmStr = formatRulerNumber(currentRulerMeasuredMM() / 10, 2);
  $('rulerPage').hidden = true;
  pasteIntoSamsungInput(cmStr, false);
  toast(`已带入 ${cmStr} cm`);
});
$('rulerSideToggle').addEventListener('click', () => {
  const order = ['left', 'right', 'both'];
  const idx = order.indexOf(state.settings.rulerSide || 'left');
  state.settings.rulerSide = order[(idx + 1) % order.length];
  persist();
  renderRuler();
});
$('rulerModeToggle').addEventListener('click', () => {
  state.settings.rulerDual = !state.settings.rulerDual;
  if (state.settings.rulerDual && Math.abs(rulerState.mmA - rulerState.mmB) < 5) {
    rulerState.mmB = Math.max(0, rulerState.mmA - 30);
  }
  persist();
  renderRuler();
});
$('rulerOriginToggle').addEventListener('click', () => {
  state.settings.rulerTopEdge = !state.settings.rulerTopEdge;
  persist();
  renderRuler();
});
$('rulerCalibrateBtn').addEventListener('click', openRulerCalibration);
window.addEventListener('resize', () => { if (!$('rulerPage').hidden) renderRuler(); });

$('samsungVoiceToggle').addEventListener('click', () => {
  if (voiceState.active || voiceState.starting) stopVoiceInput(true);
  else startVoiceInput(state.settings.voiceInputMode === 'hold' ? 'continuous' : state.settings.voiceInputMode);
});
$('voiceCommitBtn').addEventListener('click', () => {
  clearVoiceSilenceTimer();
  const pending = voiceState.lastPending;
  if (pending?.valid && pending?.hasOperator) {
    const expr = pending.expression;
    voiceState.lastPending = null;
    voiceState.lastTranscript = '';
    voiceState.committedInSession = 0;
    commitVoiceExpression(expr, { keepListening: voiceState.mode === 'continuous', silentReset: true });
    renderVoiceBar();
  }
});
$('voiceStopBtn').addEventListener('click', () => stopVoiceInput(true));
$('samsungSettings').addEventListener('click', () => { if (voiceState.active || voiceState.starting) stopVoiceInput(false); $('settings').hidden = false; render(); });
$('collapseButton').addEventListener('click', () => { collapsed = !collapsed; render(); });
$('settingsButton').addEventListener('click', () => { $('settings').hidden = false; render(); });
$('settingsBack').addEventListener('click', () => { $('settings').hidden = true; });
$('soundBack').addEventListener('click', () => { $('soundPage').hidden = true; });
$('soundPage').addEventListener('click', event => {
  const button = event.target.closest('[data-voice]');
  if (!button) return;
  state.settings.voice = button.dataset.voice;
  if (!['none', 'click'].includes(state.settings.voice)) previousVoice = state.settings.voice;
  state.settings.sound = false;
  persist(); render();
  if (!['none', 'click'].includes(state.settings.voice)) speak('一二三等于六');
  else if (state.settings.voice === 'click') feedback();
});
$('overlay').addEventListener('click', closeSheet);
$('archiveButton').addEventListener('click', saveArchive);
$('clearButton').addEventListener('click', confirmClear);
for (const [id, name] of [['hapticSetting', 'haptic'], ['groupingSetting', 'grouping'], ['dateSetting', 'date'], ['unitSetting', 'unit'], ['voiceAutoEvalSetting', 'voiceAutoEval'], ['voiceSpeakResultSetting', 'voiceSpeakResult'], ['voiceToolbarMicSetting', 'voiceToolbarMic'], ['historyTapAlsoCopySetting', 'historyTapAlsoCopy']]) {
  $(id).addEventListener('change', event => { state.settings[name] = event.target.checked; persist(); render(); });
}
document.querySelectorAll('[data-setting]').forEach(button => button.addEventListener('click', () => {
  const kind = button.dataset.setting;
  if (kind === 'archive') listArchives();
  else if (kind === 'trash') listTrash();
  else if (kind === 'voice') $('soundPage').hidden = false;
  else settingOptions(kind);
}));
document.addEventListener('keydown', event => {
  if (!$('rulerPage').hidden) {
    if (event.key === 'Escape') { $('rulerPage').hidden = true; }
    return;
  }
  if (!$('converter').hidden) {
    if (event.key === 'Escape') { $('converter').hidden = true; return; }
    const key = event.key === 'Backspace' ? 'back' : event.key;
    if (/^[0-9.]$/.test(key) || key === 'back') { event.preventDefault(); pressConverterKey(key); }
    return;
  }
  if (!$('settings').hidden || !$('sheet').hidden || !$('soundPage').hidden) { if (event.key === 'Escape') { closeSheet(); $('soundPage').hidden = true; $('settings').hidden = true; } return; }
  const key = event.key === '*' ? '×' : event.key === '/' ? '÷' : event.key === '-' ? '−' : event.key === 'Enter' ? '=' : event.key === 'Backspace' ? 'back' : event.key === 'Escape' ? 'C' : event.key;
  if (/^[0-9.]$/.test(key) || ['+', '−', '×', '÷', '=', 'back', 'C', '%', '(', ')'].includes(key)) {
    event.preventDefault();
    if (advancedTheme()) pressSamsungKey(isSamsungTheme() && (key === '(' || key === ')') ? '()' : key);
    else pressKey(key);
  }
});

document.addEventListener('contextmenu', event => {
  if (event.target.closest('input, textarea, .sheet-message')) return;
  event.preventDefault();
});
document.addEventListener('selectstart', event => {
  if (event.target.closest('input, textarea, .sheet-message')) return;
  event.preventDefault();
});
function moveSamsungCursorToClientX(x) {
  if (!advancedTheme()) return;
  if (samsungCompleted) {
    samsungCompleted = false;
    if (samsungExpression.startsWith('-')) {
      samsungExpression = `−${samsungExpression.slice(1)}`;
    }
  }
  const chars = Array.from($('entryText').querySelectorAll('.expr-char'));
  if (!chars.length) {
    samsungCursor = 0;
    renderEntry(true);
    return;
  }
  let nextCursor = samsungExpression.length;
  for (const el of chars) {
    const rect = el.getBoundingClientRect();
    const pos = Number(el.dataset.pos);
    if (x < rect.left + rect.width / 2) {
      nextCursor = pos;
      break;
    }
    nextCursor = pos + 1;
  }
  samsungCursor = Math.max(0, Math.min(nextCursor, samsungExpression.length));
  renderEntry(true);
}

let draggingEntryCursor = false;
$('entry').addEventListener('pointerdown', event => {
  if (!advancedTheme()) return;
  if ($('entry').scrollWidth <= $('entry').clientWidth + 4) {
    draggingEntryCursor = true;
    moveSamsungCursorToClientX(event.clientX);
  }
});
$('entry').addEventListener('pointermove', event => {
  if (draggingEntryCursor && event.buttons) moveSamsungCursorToClientX(event.clientX);
});
for (const name of ['pointerup', 'pointercancel', 'pointerleave']) {
  $('entry').addEventListener(name, () => { draggingEntryCursor = false; });
}
$('entry').addEventListener('click', event => {
  moveSamsungCursorToClientX(event.clientX);
});

appearance?.addEventListener?.('change', () => render());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (voiceState.active || voiceState.starting) stopVoiceInput(false);
    if (persistTimer) persist();
  }
});
render();
if (location.protocol === 'https:' && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
