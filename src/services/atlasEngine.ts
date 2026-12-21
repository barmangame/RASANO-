import type {CrowdLexiconEntry, Language} from '../types/rasano';

export type AtlasCategory =
  | 'math'
  | 'finance'
  | 'loan'
  | 'split'
  | 'stats'
  | 'unit'
  | 'currency'
  | 'calendar';

export interface AtlasResult {
  matched: boolean;
  category: AtlasCategory;
  title: string;
  primaryValue: string;
  numericValue?: number;
  details: string[];
  formattedReply: string;
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalizeDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const pIdx = PERSIAN_DIGITS.indexOf(ch);
    if (pIdx >= 0) {
      out += String(pIdx);
      continue;
    }
    const aIdx = ARABIC_DIGITS.indexOf(ch);
    if (aIdx >= 0) {
      out += String(aIdx);
      continue;
    }
    if (ch === '٫') {
      out += '.';
    } else if (ch === '×') {
      out += '*';
    } else if (ch === '÷') {
      out += '/';
    } else if (ch === '−' || ch === '–') {
      out += '-';
    } else if (ch === '٪') {
      out += '%';
    } else if (ch === '،' || ch === '٬') {
      out += ',';
    } else {
      out += ch;
    }
  }
  return out;
}

export function formatNum(n: number, lang: Language = 'fa'): string {
  if (!Number.isFinite(n)) return String(n);
  const rounded = Math.abs(n - Math.round(n)) < 1e-9 ? Math.round(n) : Number(n.toFixed(6));
  return new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US', {
    maximumFractionDigits: 6,
  }).format(rounded);
}

export function formatNumEn(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const rounded = Math.abs(n - Math.round(n)) < 1e-9 ? Math.round(n) : Number(n.toFixed(6));
  return new Intl.NumberFormat('en-US', {maximumFractionDigits: 6}).format(rounded);
}

/**
 * Expands Persian & English number multipliers like "500 هزار" -> "500000", "2.5 میلیون" -> "2500000", "500k" -> "500000"
 */
function expandScaledNumbers(text: string): string {
  let s = text;
  // Remove thousand separators inside digits like 480,000 -> 480000 (only when 3 digits follow comma)
  s = s.replace(/(\d),(?=\d{3}(?!\d))/g, '$1');

  const multipliers: [RegExp, number][] = [
    [/(\d+(?:\.\d+)?)\s*(?:میلیارد|billion|b)(?![a-zA-Z0-9²³/\u0600-\u06ff])/gi, 1e9],
    [/(\d+(?:\.\d+)?)\s*(?:میلیون|million|m)(?![a-zA-Z0-9²³/\u0600-\u06ff])/gi, 1e6],
    [/(\d+(?:\.\d+)?)\s*(?:هزار|thousand|k)(?![a-zA-Z0-9²³/\u0600-\u06ff])/gi, 1e3],
  ];

  for (const [regex, factor] of multipliers) {
    s = s.replace(regex, (_, numStr) => String(parseFloat(numStr) * factor));
  }
  return s;
}

// ============================================================================
// 1. Recursive-Descent Scientific Math Parser (No eval)
// ============================================================================

type Token =
  | {type: 'num'; value: number}
  | {type: 'op'; value: string}
  | {type: 'id'; value: string}
  | {type: 'lparen'}
  | {type: 'rparen'}
  | {type: 'comma'};

function tokenizeMath(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  const s = expr.replace(/\s+/g, '');
  if (!s) return null;

  while (i < s.length) {
    const ch = s[i];
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      let dotCount = 0;
      while (i < s.length && ((s[i] >= '0' && s[i] <= '9') || s[i] === '.')) {
        if (s[i] === '.') dotCount++;
        if (dotCount > 1) return null;
        numStr += s[i++];
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) return null;
      tokens.push({type: 'num', value: val});
      continue;
    }

    if (ch === '(') {
      tokens.push({type: 'lparen'});
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({type: 'rparen'});
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({type: 'comma'});
      i++;
      continue;
    }
    if ('+-*/^!%'.includes(ch)) {
      tokens.push({type: 'op', value: ch});
      i++;
      continue;
    }
    if (ch === 'π') {
      tokens.push({type: 'num', value: Math.PI});
      i++;
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let id = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        id += s[i++];
      }
      const lower = id.toLowerCase();
      if (lower === 'pi') {
        tokens.push({type: 'num', value: Math.PI});
      } else if (lower === 'tau') {
        tokens.push({type: 'num', value: Math.PI * 2});
      } else if (lower === 'e') {
        tokens.push({type: 'num', value: Math.E});
      } else {
        tokens.push({type: 'id', value: lower});
      }
      continue;
    }

    // Unsupported character for pure math expression
    return null;
  }

  // Insert implicit multiplication: 2(3), (2)(3), 3pi, 2sqrt(9)
  const out: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const cur = tokens[idx];
    const prev = out[out.length - 1];
    if (prev) {
      const prevEndsValue =
        prev.type === 'num' ||
        prev.type === 'rparen' ||
        (prev.type === 'op' && (prev.value === '%' || prev.value === '!'));
      const curStartsFactor = cur.type === 'lparen' || cur.type === 'num' || cur.type === 'id';
      if (prevEndsValue && curStartsFactor) {
        out.push({type: 'op', value: '*'});
      }
    }
    out.push(cur);
  }
  return out;
}

function factorial(n: number): number {
  if (n < 0 || !Number.isInteger(n) || n > 170) return NaN;
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

export function evaluateMathExpression(rawExpr: string): number | null {
  const normalized = expandScaledNumbers(normalizeDigits(rawExpr));
  const tokens = tokenizeMath(normalized);
  if (!tokens || tokens.length === 0) return null;
  const safeTokens = tokens;

  // Must contain at least one operator, function, or paren to avoid matching plain numbers like "42"
  const hasMathStructure = safeTokens.some(
    (t) => t.type === 'op' || t.type === 'id' || t.type === 'lparen'
  );
  if (!hasMathStructure) return null;

  let pos = 0;
  const peek = () => safeTokens[pos];
  const consume = () => safeTokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek() as {type: 'op'; value: string}).value.match(/^[+-]$/)) {
      const op = (consume() as {type: 'op'; value: string}).value;
      const right = parseTerm();
      // Handle smart percentage inside additive expressions: e.g. 100 + 20% = 120
      const prevTok = safeTokens[pos - 1];
      const isRightPercent =
        prevTok?.type === 'op' && prevTok.value === '%';
      if (isRightPercent) {
        left = op === '+' ? left + left * right : left - left * right;
      } else {
        left = op === '+' ? left + right : left - right;
      }
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek()?.type === 'op' && (peek() as {type: 'op'; value: string}).value.match(/^[*/]$/)) {
      const op = (consume() as {type: 'op'; value: string}).value;
      const right = parsePower();
      left = op === '*' ? left * right : right === 0 ? NaN : left / right;
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.type === 'op' && (peek() as {type: 'op'; value: string}).value === '^') {
      consume();
      const exp = parsePower(); // right-associative
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op') {
      const v = (peek() as {type: 'op'; value: string}).value;
      if (v === '+') {
        consume();
        return parseUnary();
      }
      if (v === '-') {
        consume();
        return -parseUnary();
      }
    }
    return parsePostfix();
  }

  function parsePostfix(): number {
    let val = parsePrimary();
    while (peek()?.type === 'op') {
      const v = (peek() as {type: 'op'; value: string}).value;
      if (v === '!') {
        consume();
        val = factorial(val);
      } else if (v === '%') {
        consume();
        val = val / 100;
      } else {
        break;
      }
    }
    return val;
  }

  function parsePrimary(): number {
    const t = peek();
    if (!t) return NaN;

    if (t.type === 'num') {
      consume();
      return t.value;
    }

    if (t.type === 'lparen') {
      consume();
      const val = parseExpression();
      if (peek()?.type !== 'rparen') return NaN;
      consume();
      return val;
    }

    if (t.type === 'id') {
      const fn = (consume() as {type: 'id'; value: string}).value;
      if (peek()?.type !== 'lparen') return NaN;
      consume();
      const args: number[] = [];
      if (peek()?.type !== 'rparen') {
        args.push(parseExpression());
        while (peek()?.type === 'comma') {
          consume();
          args.push(parseExpression());
        }
      }
      if (peek()?.type !== 'rparen') return NaN;
      consume();

      const a = args[0];
      const b = args[1];
      switch (fn) {
        case 'sqrt':
          return a < 0 ? NaN : Math.sqrt(a);
        case 'sin':
          return Math.sin(a);
        case 'cos':
          return Math.cos(a);
        case 'tan':
          return Math.tan(a);
        case 'sind':
          return Math.sin((a * Math.PI) / 180);
        case 'cosd':
          return Math.cos((a * Math.PI) / 180);
        case 'tand':
          return Math.tan((a * Math.PI) / 180);
        case 'log':
          return a <= 0 ? NaN : Math.log10(a);
        case 'ln':
          return a <= 0 ? NaN : Math.log(a);
        case 'abs':
          return Math.abs(a);
        case 'round':
          return Math.round(a);
        case 'floor':
          return Math.floor(a);
        case 'ceil':
          return Math.ceil(a);
        case 'pow':
          return args.length >= 2 ? Math.pow(a, b) : NaN;
        case 'max':
          return args.length > 0 ? Math.max(...args) : NaN;
        case 'min':
          return args.length > 0 ? Math.min(...args) : NaN;
        case 'sum':
          return args.length > 0 ? args.reduce((acc, v) => acc + v, 0) : NaN;
        case 'avg':
        case 'mean':
          return args.length > 0 ? args.reduce((acc, v) => acc + v, 0) / args.length : NaN;
        default:
          return NaN;
      }
    }

    return NaN;
  }

  try {
    const res = parseExpression();
    if (pos !== tokens.length || !Number.isFinite(res)) return null;
    return res;
  } catch {
    return null;
  }
}

// ============================================================================
// 2. Currency (Toman <-> Rial) & Unit Conversions
// ============================================================================

function tryCurrencyConversion(raw: string, lang: Language): AtlasResult | null {
  const s = expandScaledNumbers(normalizeDigits(raw)).toLowerCase();

  const tomanToRial =
    /(\d+(?:\.\d+)?)\s*(?:تومان|toman|tm)\s*(?:به|to|in|->|=)\s*(?:ریال|rial|irr)/i.exec(s) ||
    /(?:تبدیل)?\s*(\d+(?:\.\d+)?)\s*(?:تومان|toman)\s*(?:چند\s*ریال|به\s*ریال)/i.exec(s);

  if (tomanToRial) {
    const val = parseFloat(tomanToRial[1]);
    const rial = val * 10;
    const primary = `${formatNum(rial, lang)} ${lang === 'fa' ? 'ریال' : 'Rial'}`;
    return {
      matched: true,
      category: 'currency',
      title: lang === 'fa' ? 'تبدیل تومان به ریال' : 'Toman to Rial',
      primaryValue: primary,
      numericValue: rial,
      details: [
        `${formatNum(val, lang)} ${lang === 'fa' ? 'تومان' : 'Toman'} × 10 = ${primary}`,
      ],
      formattedReply: primary,
    };
  }

  const rialToToman =
    /(\d+(?:\.\d+)?)\s*(?:ریال|rial|irr)\s*(?:به|to|in|->|=)\s*(?:تومان|toman|tm)/i.exec(s) ||
    /(?:تبدیل)?\s*(\d+(?:\.\d+)?)\s*(?:ریال|rial)\s*(?:چند\s*تومان|به\s*تومان)/i.exec(s);

  if (rialToToman) {
    const val = parseFloat(rialToToman[1]);
    const toman = val / 10;
    const primary = `${formatNum(toman, lang)} ${lang === 'fa' ? 'تومان' : 'Toman'}`;
    return {
      matched: true,
      category: 'currency',
      title: lang === 'fa' ? 'تبدیل ریال به تومان' : 'Rial to Toman',
      primaryValue: primary,
      numericValue: toman,
      details: [
        `${formatNum(val, lang)} ${lang === 'fa' ? 'ریال' : 'Rial'} ÷ 10 = ${primary}`,
      ],
      formattedReply: primary,
    };
  }

  return null;
}

interface UnitDef {
  group: 'length' | 'weight' | 'data' | 'time' | 'volume' | 'area' | 'speed' | 'energy' | 'pressure' | 'angle';
  factor: number; // relative to base unit (m, g, byte, second, liter, m2, m/s, joule, pascal, radian)
  labelFa: string;
  labelEn: string;
}

const UNIT_ALIASES: Record<string, UnitDef> = {
  // Length (base: meter)
  mm: {group: 'length', factor: 0.001, labelFa: 'میلی‌متر', labelEn: 'mm'},
  'میلی متر': {group: 'length', factor: 0.001, labelFa: 'میلی‌متر', labelEn: 'mm'},
  'میلی‌متر': {group: 'length', factor: 0.001, labelFa: 'میلی‌متر', labelEn: 'mm'},
  cm: {group: 'length', factor: 0.01, labelFa: 'سانتی‌متر', labelEn: 'cm'},
  'سانتی متر': {group: 'length', factor: 0.01, labelFa: 'سانتی‌متر', labelEn: 'cm'},
  'سانتی‌متر': {group: 'length', factor: 0.01, labelFa: 'سانتی‌متر', labelEn: 'cm'},
  m: {group: 'length', factor: 1, labelFa: 'متر', labelEn: 'm'},
  meter: {group: 'length', factor: 1, labelFa: 'متر', labelEn: 'm'},
  meters: {group: 'length', factor: 1, labelFa: 'متر', labelEn: 'm'},
  'متر': {group: 'length', factor: 1, labelFa: 'متر', labelEn: 'm'},
  km: {group: 'length', factor: 1000, labelFa: 'کیلومتر', labelEn: 'km'},
  'کیلومتر': {group: 'length', factor: 1000, labelFa: 'کیلومتر', labelEn: 'km'},
  in: {group: 'length', factor: 0.0254, labelFa: 'اینچ', labelEn: 'inch'},
  inch: {group: 'length', factor: 0.0254, labelFa: 'اینچ', labelEn: 'inch'},
  'اینچ': {group: 'length', factor: 0.0254, labelFa: 'اینچ', labelEn: 'inch'},
  ft: {group: 'length', factor: 0.3048, labelFa: 'فوت', labelEn: 'ft'},
  foot: {group: 'length', factor: 0.3048, labelFa: 'فوت', labelEn: 'ft'},
  feet: {group: 'length', factor: 0.3048, labelFa: 'فوت', labelEn: 'ft'},
  'فوت': {group: 'length', factor: 0.3048, labelFa: 'فوت', labelEn: 'ft'},
  yd: {group: 'length', factor: 0.9144, labelFa: 'یارد', labelEn: 'yd'},
  'یارد': {group: 'length', factor: 0.9144, labelFa: 'یارد', labelEn: 'yd'},
  mi: {group: 'length', factor: 1609.344, labelFa: 'مایل', labelEn: 'mi'},
  mile: {group: 'length', factor: 1609.344, labelFa: 'مایل', labelEn: 'mi'},
  'مایل': {group: 'length', factor: 1609.344, labelFa: 'مایل', labelEn: 'mi'},

  // Weight (base: gram)
  mg: {group: 'weight', factor: 0.001, labelFa: 'میلی‌گرم', labelEn: 'mg'},
  'میلی گرم': {group: 'weight', factor: 0.001, labelFa: 'میلی‌گرم', labelEn: 'mg'},
  'میلی‌گرم': {group: 'weight', factor: 0.001, labelFa: 'میلی‌گرم', labelEn: 'mg'},
  g: {group: 'weight', factor: 1, labelFa: 'گرم', labelEn: 'g'},
  gram: {group: 'weight', factor: 1, labelFa: 'گرم', labelEn: 'g'},
  'گرم': {group: 'weight', factor: 1, labelFa: 'گرم', labelEn: 'g'},
  kg: {group: 'weight', factor: 1000, labelFa: 'کیلوگرم', labelEn: 'kg'},
  'کیلوگرم': {group: 'weight', factor: 1000, labelFa: 'کیلوگرم', labelEn: 'kg'},
  'کیلو': {group: 'weight', factor: 1000, labelFa: 'کیلوگرم', labelEn: 'kg'},
  ton: {group: 'weight', factor: 1_000_000, labelFa: 'تن', labelEn: 'ton'},
  'تن': {group: 'weight', factor: 1_000_000, labelFa: 'تن', labelEn: 'ton'},
  lb: {group: 'weight', factor: 453.59237, labelFa: 'پوند', labelEn: 'lb'},
  lbs: {group: 'weight', factor: 453.59237, labelFa: 'پوند', labelEn: 'lb'},
  'پوند': {group: 'weight', factor: 453.59237, labelFa: 'پوند', labelEn: 'lb'},
  oz: {group: 'weight', factor: 28.349523, labelFa: 'اونس', labelEn: 'oz'},
  'اونس': {group: 'weight', factor: 28.349523, labelFa: 'اونس', labelEn: 'oz'},

  // Data (base: Byte, 1024-step)
  b: {group: 'data', factor: 1, labelFa: 'بایت', labelEn: 'B'},
  byte: {group: 'data', factor: 1, labelFa: 'بایت', labelEn: 'B'},
  bytes: {group: 'data', factor: 1, labelFa: 'بایت', labelEn: 'B'},
  'بایت': {group: 'data', factor: 1, labelFa: 'بایت', labelEn: 'B'},
  kb: {group: 'data', factor: 1024, labelFa: 'کیلوبایت', labelEn: 'KB'},
  'کیلوبایت': {group: 'data', factor: 1024, labelFa: 'کیلوبایت', labelEn: 'KB'},
  mb: {group: 'data', factor: 1024 ** 2, labelFa: 'مگابایت', labelEn: 'MB'},
  'مگابایت': {group: 'data', factor: 1024 ** 2, labelFa: 'مگابایت', labelEn: 'MB'},
  gb: {group: 'data', factor: 1024 ** 3, labelFa: 'گیگابایت', labelEn: 'GB'},
  'گیگابایت': {group: 'data', factor: 1024 ** 3, labelFa: 'گیگابایت', labelEn: 'GB'},
  'گیگ': {group: 'data', factor: 1024 ** 3, labelFa: 'گیگابایت', labelEn: 'GB'},
  tb: {group: 'data', factor: 1024 ** 4, labelFa: 'ترابایت', labelEn: 'TB'},
  'ترابایت': {group: 'data', factor: 1024 ** 4, labelFa: 'ترابایت', labelEn: 'TB'},

  // Time (base: second)
  ms: {group: 'time', factor: 0.001, labelFa: 'میلی‌ثانیه', labelEn: 'ms'},
  s: {group: 'time', factor: 1, labelFa: 'ثانیه', labelEn: 's'},
  sec: {group: 'time', factor: 1, labelFa: 'ثانیه', labelEn: 's'},
  'ثانیه': {group: 'time', factor: 1, labelFa: 'ثانیه', labelEn: 's'},
  min: {group: 'time', factor: 60, labelFa: 'دقیقه', labelEn: 'min'},
  'دقیقه': {group: 'time', factor: 60, labelFa: 'دقیقه', labelEn: 'min'},
  h: {group: 'time', factor: 3600, labelFa: 'ساعت', labelEn: 'hr'},
  hr: {group: 'time', factor: 3600, labelFa: 'ساعت', labelEn: 'hr'},
  hour: {group: 'time', factor: 3600, labelFa: 'ساعت', labelEn: 'hr'},
  hours: {group: 'time', factor: 3600, labelFa: 'ساعت', labelEn: 'hr'},
  'ساعت': {group: 'time', factor: 3600, labelFa: 'ساعت', labelEn: 'hr'},
  day: {group: 'time', factor: 86400, labelFa: 'روز', labelEn: 'day'},
  days: {group: 'time', factor: 86400, labelFa: 'روز', labelEn: 'day'},
  'روز': {group: 'time', factor: 86400, labelFa: 'روز', labelEn: 'day'},
  week: {group: 'time', factor: 604800, labelFa: 'هفته', labelEn: 'week'},
  'هفته': {group: 'time', factor: 604800, labelFa: 'هفته', labelEn: 'week'},

  // Volume (base: liter)
  ml: {group: 'volume', factor: 0.001, labelFa: 'میلی‌لیتر', labelEn: 'ml'},
  'میلی لیتر': {group: 'volume', factor: 0.001, labelFa: 'میلی‌لیتر', labelEn: 'ml'},
  'میلی‌لیتر': {group: 'volume', factor: 0.001, labelFa: 'میلی‌لیتر', labelEn: 'ml'},
  l: {group: 'volume', factor: 1, labelFa: 'لیتر', labelEn: 'L'},
  liter: {group: 'volume', factor: 1, labelFa: 'لیتر', labelEn: 'L'},
  'لیتر': {group: 'volume', factor: 1, labelFa: 'لیتر', labelEn: 'L'},
  m3: {group: 'volume', factor: 1000, labelFa: 'مترمکعب', labelEn: 'm³'},
  'm³': {group: 'volume', factor: 1000, labelFa: 'مترمکعب', labelEn: 'm³'},
  'مترمکعب': {group: 'volume', factor: 1000, labelFa: 'مترمکعب', labelEn: 'm³'},
  'متر مکعب': {group: 'volume', factor: 1000, labelFa: 'مترمکعب', labelEn: 'm³'},
  gal: {group: 'volume', factor: 3.78541, labelFa: 'گالن', labelEn: 'gal'},
  gallon: {group: 'volume', factor: 3.78541, labelFa: 'گالن', labelEn: 'gal'},
  'گالن': {group: 'volume', factor: 3.78541, labelFa: 'گالن', labelEn: 'gal'},
  cup: {group: 'volume', factor: 0.236588, labelFa: 'پیمانه', labelEn: 'cup'},
  'پیمانه': {group: 'volume', factor: 0.236588, labelFa: 'پیمانه', labelEn: 'cup'},

  // Area (base: square meter)
  cm2: {group: 'area', factor: 0.0001, labelFa: 'سانتی‌مترمربع', labelEn: 'cm²'},
  'cm²': {group: 'area', factor: 0.0001, labelFa: 'سانتی‌مترمربع', labelEn: 'cm²'},
  'سانتی‌مترمربع': {group: 'area', factor: 0.0001, labelFa: 'سانتی‌مترمربع', labelEn: 'cm²'},
  'سانتی متر مربع': {group: 'area', factor: 0.0001, labelFa: 'سانتی‌مترمربع', labelEn: 'cm²'},
  m2: {group: 'area', factor: 1, labelFa: 'مترمربع', labelEn: 'm²'},
  'm²': {group: 'area', factor: 1, labelFa: 'مترمربع', labelEn: 'm²'},
  'مترمربع': {group: 'area', factor: 1, labelFa: 'مترمربع', labelEn: 'm²'},
  'متر مربع': {group: 'area', factor: 1, labelFa: 'مترمربع', labelEn: 'm²'},
  km2: {group: 'area', factor: 1_000_000, labelFa: 'کیلومترمربع', labelEn: 'km²'},
  'km²': {group: 'area', factor: 1_000_000, labelFa: 'کیلومترمربع', labelEn: 'km²'},
  'کیلومترمربع': {group: 'area', factor: 1_000_000, labelFa: 'کیلومترمربع', labelEn: 'km²'},
  'کیلومتر مربع': {group: 'area', factor: 1_000_000, labelFa: 'کیلومترمربع', labelEn: 'km²'},
  ha: {group: 'area', factor: 10_000, labelFa: 'هکتار', labelEn: 'ha'},
  hectare: {group: 'area', factor: 10_000, labelFa: 'هکتار', labelEn: 'ha'},
  'هکتار': {group: 'area', factor: 10_000, labelFa: 'هکتار', labelEn: 'ha'},
  sqft: {group: 'area', factor: 0.092903, labelFa: 'فوت‌مربع', labelEn: 'sq ft'},
  'sq ft': {group: 'area', factor: 0.092903, labelFa: 'فوت‌مربع', labelEn: 'sq ft'},
  'فوت‌مربع': {group: 'area', factor: 0.092903, labelFa: 'فوت‌مربع', labelEn: 'sq ft'},
  'فوت مربع': {group: 'area', factor: 0.092903, labelFa: 'فوت‌مربع', labelEn: 'sq ft'},
  acre: {group: 'area', factor: 4046.86, labelFa: 'جریب/ایکر', labelEn: 'acre'},
  'جریب': {group: 'area', factor: 4046.86, labelFa: 'جریب/ایکر', labelEn: 'acre'},
  'ایکر': {group: 'area', factor: 4046.86, labelFa: 'جریب/ایکر', labelEn: 'acre'},

  // Speed (base: m/s)
  'm/s': {group: 'speed', factor: 1, labelFa: 'متر بر ثانیه', labelEn: 'm/s'},
  'km/h': {group: 'speed', factor: 1 / 3.6, labelFa: 'کیلومتر بر ساعت', labelEn: 'km/h'},
  kmh: {group: 'speed', factor: 1 / 3.6, labelFa: 'کیلومتر بر ساعت', labelEn: 'km/h'},
  'کیلومتر بر ساعت': {group: 'speed', factor: 1 / 3.6, labelFa: 'کیلومتر بر ساعت', labelEn: 'km/h'},
  mph: {group: 'speed', factor: 0.44704, labelFa: 'مایل بر ساعت', labelEn: 'mph'},
  'مایل بر ساعت': {group: 'speed', factor: 0.44704, labelFa: 'مایل بر ساعت', labelEn: 'mph'},
  knot: {group: 'speed', factor: 0.514444, labelFa: 'نات دریایی', labelEn: 'knot'},
  knots: {group: 'speed', factor: 0.514444, labelFa: 'نات دریایی', labelEn: 'knot'},
  'نات': {group: 'speed', factor: 0.514444, labelFa: 'نات دریایی', labelEn: 'knot'},

  // Energy (base: joule)
  j: {group: 'energy', factor: 1, labelFa: 'ژول', labelEn: 'J'},
  joule: {group: 'energy', factor: 1, labelFa: 'ژول', labelEn: 'J'},
  'ژول': {group: 'energy', factor: 1, labelFa: 'ژول', labelEn: 'J'},
  kj: {group: 'energy', factor: 1000, labelFa: 'کیلوژول', labelEn: 'kJ'},
  'کیلوژول': {group: 'energy', factor: 1000, labelFa: 'کیلوژول', labelEn: 'kJ'},
  cal: {group: 'energy', factor: 4.184, labelFa: 'کالری', labelEn: 'cal'},
  'کالری': {group: 'energy', factor: 4.184, labelFa: 'کالری', labelEn: 'cal'},
  kcal: {group: 'energy', factor: 4184, labelFa: 'کیلوکالری', labelEn: 'kcal'},
  'کیلوکالری': {group: 'energy', factor: 4184, labelFa: 'کیلوکالری', labelEn: 'kcal'},
  wh: {group: 'energy', factor: 3600, labelFa: 'وات‌ساعت', labelEn: 'Wh'},
  kwh: {group: 'energy', factor: 3_600_000, labelFa: 'کیلووات‌ساعت', labelEn: 'kWh'},
  'کیلووات ساعت': {group: 'energy', factor: 3_600_000, labelFa: 'کیلووات‌ساعت', labelEn: 'kWh'},
  'کیلووات‌ساعت': {group: 'energy', factor: 3_600_000, labelFa: 'کیلووات‌ساعت', labelEn: 'kWh'},

  // Pressure (base: pascal)
  pa: {group: 'pressure', factor: 1, labelFa: 'پاسکال', labelEn: 'Pa'},
  kpa: {group: 'pressure', factor: 1000, labelFa: 'کیلوپاسکال', labelEn: 'kPa'},
  bar: {group: 'pressure', factor: 100_000, labelFa: 'بار', labelEn: 'bar'},
  'بار': {group: 'pressure', factor: 100_000, labelFa: 'بار', labelEn: 'bar'},
  atm: {group: 'pressure', factor: 101_325, labelFa: 'اتمسفر', labelEn: 'atm'},
  psi: {group: 'pressure', factor: 6894.757, labelFa: 'PSI', labelEn: 'psi'},

  // Angle (base: radian)
  rad: {group: 'angle', factor: 1, labelFa: 'رادیان', labelEn: 'rad'},
  'رادیان': {group: 'angle', factor: 1, labelFa: 'رادیان', labelEn: 'rad'},
  deg: {group: 'angle', factor: Math.PI / 180, labelFa: 'درجه', labelEn: 'deg'},
  'درجه زاویه': {group: 'angle', factor: Math.PI / 180, labelFa: 'درجه', labelEn: 'deg'},
};

function normalizeTempUnit(u: string): 'c' | 'f' | 'k' | null {
  const clean = u.trim().toLowerCase();
  if (['c', '°c', 'celsius', 'سانتی‌گراد', 'سانتی گراد', 'سلسیوس', 'درجه'].includes(clean)) return 'c';
  if (['f', '°f', 'fahrenheit', 'فارنهایت'].includes(clean)) return 'f';
  if (['k', 'kelvin', 'کلوین'].includes(clean)) return 'k';
  return null;
}

function tryUnitConversion(raw: string, lang: Language): AtlasResult | null {
  const s = normalizeDigits(raw)
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
    .trim();
  const m = /(-?\d+(?:\.\d+)?)\s*([a-zA-Z0-9°²³/\u0600-\u06ff\u200c ]+?)\s+(?:به|to|in|->|=)\s+([a-zA-Z0-9°²³/\u0600-\u06ff\u200c ]+)/i.exec(
    s
  );
  if (!m) return null;

  const val = parseFloat(m[1]);
  const fromRaw = m[2].trim().toLowerCase();
  const toRaw = m[3].trim().toLowerCase();

  // Check temperature first
  const tFrom = normalizeTempUnit(fromRaw);
  const tTo = normalizeTempUnit(toRaw);
  if (tFrom && tTo) {
    let celsius = val;
    if (tFrom === 'f') celsius = (val - 32) * (5 / 9);
    else if (tFrom === 'k') celsius = val - 273.15;

    let out = celsius;
    if (tTo === 'f') out = celsius * (9 / 5) + 32;
    else if (tTo === 'k') out = celsius + 273.15;

    const unitLabel = tTo === 'c' ? '°C' : tTo === 'f' ? '°F' : 'K';
    const primary = `${formatNum(out, lang)} ${unitLabel}`;
    return {
      matched: true,
      category: 'unit',
      title: lang === 'fa' ? 'تبدیل دما' : 'Temperature Conversion',
      primaryValue: primary,
      numericValue: out,
      details: [`${formatNum(val, lang)} ${tFrom.toUpperCase()} → ${primary}`],
      formattedReply: primary,
    };
  }

  const fromUnit = UNIT_ALIASES[fromRaw];
  const toUnit = UNIT_ALIASES[toRaw];
  if (!fromUnit || !toUnit || fromUnit.group !== toUnit.group) return null;

  const converted = (val * fromUnit.factor) / toUnit.factor;
  const fromLbl = lang === 'fa' ? fromUnit.labelFa : fromUnit.labelEn;
  const toLbl = lang === 'fa' ? toUnit.labelFa : toUnit.labelEn;
  const primary = `${formatNum(converted, lang)} ${toLbl}`;

  return {
    matched: true,
    category: 'unit',
    title: lang === 'fa' ? 'تبدیل واحد' : 'Unit Conversion',
    primaryValue: primary,
    numericValue: converted,
    details: [`${formatNum(val, lang)} ${fromLbl} = ${primary}`],
    formattedReply: primary,
  };
}

// ============================================================================
// 3. Group Expense Split (تقسیم دنگ)
// ============================================================================

function tryGroupSplit(raw: string, lang: Language): AtlasResult | null {
  const s = expandScaledNumbers(normalizeDigits(raw)).toLowerCase();
  const hasSplitKeyword = /(?:تقسیم|دنگ|split|divide|share)/i.test(s);
  const hasPeopleKeyword = /(?:نفر|شخص|people|person|persons|friends|members|بین|between|among|by)/i.test(s);
  if (!hasSplitKeyword || !hasPeopleKeyword) return null;

  const nums = s.match(/\d+(?:\.\d+)?/g)?.map(Number) || [];
  if (nums.length < 2) return null;

  const total = nums[0];
  const people = nums[1];
  if (people <= 0) return null;

  const perPerson = total / people;
  const hasToman = /تومان|toman/i.test(s);
  const hasRial = /ریال|rial/i.test(s);
  const unit = hasToman ? (lang === 'fa' ? 'تومان' : 'Toman') : hasRial ? (lang === 'fa' ? 'ریال' : 'Rial') : '';

  const primary = `${formatNum(perPerson, lang)}${unit ? ` ${unit}` : ''}`;
  const details = [
    lang === 'fa'
      ? `مبلغ کل: ${formatNum(total, lang)} ${unit} ÷ ${formatNum(people, lang)} نفر`
      : `Total: ${formatNum(total, lang)} ${unit} ÷ ${formatNum(people, lang)} people`,
    lang === 'fa' ? `سهم هر نفر: ${primary}` : `Each share: ${primary}`,
  ];

  return {
    matched: true,
    category: 'split',
    title: lang === 'fa' ? 'تقسیم دنگ گروهی' : 'Group Bill Split',
    primaryValue: primary,
    numericValue: perPerson,
    details,
    formattedReply: lang === 'fa' ? `سهم هر نفر: ${primary}` : `Per person: ${primary}`,
  };
}

// ============================================================================
// 4. Financial: Discount, Tax & Percentage
// ============================================================================

function tryFinanceCalculation(raw: string, lang: Language): AtlasResult | null {
  const s = expandScaledNumbers(normalizeDigits(raw)).toLowerCase();

  // Case A: "500000 with 20% discount and 9% tax" / "۵۰۰ هزار با ۲۰ درصد تخفیف و ۹ درصد مالیات"
  const hasFinanceWords = /(?:تخفیف|مالیات|ارزش افزوده|سود|discount|tax|vat|off)/i.test(s);
  if (hasFinanceWords) {
    // Find base amount (a number not immediately followed by % or درصد)
    const allMatches = [...s.matchAll(/(\d+(?:\.\d+)?)\s*(%|درصد)?/g)];
    let base: number | null = null;
    let discountPct = 0;
    let taxPct = 0;

    for (const match of allMatches) {
      const val = parseFloat(match[1]);
      const isPct = Boolean(match[2]);
      const idx = match.index ?? 0;
      const contextAfter = s.slice(idx, idx + match[0].length + 20);
      const contextBefore = s.slice(Math.max(0, idx - 18), idx);

      if (isPct) {
        if (/تخفیف|discount|off/i.test(contextAfter)) {
          discountPct += val;
        } else if (/مالیات|ارزش افزوده|tax|vat|سود|profit|interest/i.test(contextAfter)) {
          taxPct += val;
        } else if (/تخفیف|discount/i.test(contextBefore)) {
          discountPct += val;
        } else if (/مالیات|tax|vat|سود|profit/i.test(contextBefore)) {
          taxPct += val;
        }
      } else if (base === null) {
        base = val;
      }
    }

    if (base !== null && (discountPct > 0 || taxPct > 0)) {
      const discountAmt = base * (discountPct / 100);
      const afterDiscount = base - discountAmt;
      const taxAmt = afterDiscount * (taxPct / 100);
      const finalAmt = afterDiscount + taxAmt;

      const unit = /تومان|toman/i.test(s)
        ? lang === 'fa'
          ? 'تومان'
          : 'Toman'
        : /ریال|rial/i.test(s)
        ? lang === 'fa'
          ? 'ریال'
          : 'Rial'
        : '';

      const details: string[] = [
        lang === 'fa' ? `مبلغ پایه: ${formatNum(base, lang)} ${unit}` : `Base: ${formatNum(base, lang)} ${unit}`,
      ];
      if (discountPct > 0) {
        details.push(
          lang === 'fa'
            ? `تخفیف (${formatNum(discountPct, lang)}٪): -${formatNum(discountAmt, lang)} ← ${formatNum(afterDiscount, lang)}`
            : `Discount (${formatNum(discountPct, lang)}%): -${formatNum(discountAmt, lang)} → ${formatNum(afterDiscount, lang)}`
        );
      }
      if (taxPct > 0) {
        details.push(
          lang === 'fa'
            ? `مالیات (${formatNum(taxPct, lang)}٪): +${formatNum(taxAmt, lang)}`
            : `Tax (${formatNum(taxPct, lang)}%): +${formatNum(taxAmt, lang)}`
        );
      }

      const primary = `${formatNum(finalAmt, lang)}${unit ? ` ${unit}` : ''}`;
      return {
        matched: true,
        category: 'finance',
        title: lang === 'fa' ? 'محاسبه تخفیف و مالیات' : 'Discount & Tax Calculation',
        primaryValue: primary,
        numericValue: finalAmt,
        details,
        formattedReply: primary,
      };
    }
  }

  // Case B: "20% of 500000" / "۲۰ درصد ۵۰۰ هزار" / "۲۰ درصد از ۵۰۰ هزار"
  const pctOfMatch =
    /(\d+(?:\.\d+)?)\s*(?:%|درصد)\s*(?:از|of)\s*(\d+(?:\.\d+)?)/i.exec(s) ||
    /(\d+(?:\.\d+)?)\s*(?:%|درصد)\s+(\d+(?:\.\d+)?)/i.exec(s);
  if (pctOfMatch) {
    const pct = parseFloat(pctOfMatch[1]);
    const amount = parseFloat(pctOfMatch[2]);
    const res = (amount * pct) / 100;
    const primary = formatNum(res, lang);
    return {
      matched: true,
      category: 'finance',
      title: lang === 'fa' ? 'محاسبه درصد' : 'Percentage',
      primaryValue: primary,
      numericValue: res,
      details: [`${formatNum(pct, lang)}% × ${formatNum(amount, lang)} = ${primary}`],
      formattedReply: primary,
    };
  }

  return null;
}

// ============================================================================
// 5. Descriptive Statistics (آمار عددی)
// ============================================================================

function tryStatistics(raw: string, lang: Language): AtlasResult | null {
  const s = expandScaledNumbers(normalizeDigits(raw)).toLowerCase();
  const statTrigger = /(?:آمار|میانگین|مجموع|میانه|کمترین|بیشترین|stats|stat|avg|average|mean|median|sum|min|max)/i;
  if (!statTrigger.test(s)) return null;

  const nums = s.match(/-?\d+(?:\.\d+)?/g)?.map(Number) || [];
  if (nums.length < 2) return null;

  const sorted = [...nums].sort((a, b) => a - b);
  const count = nums.length;
  const sum = nums.reduce((acc, v) => acc + v, 0);
  const mean = sum / count;
  const mid = Math.floor(count / 2);
  const median = count % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const minVal = sorted[0];
  const maxVal = sorted[count - 1];

  const wantsSum = /مجموع|sum/i.test(s) && !/آمار|stats/i.test(s);
  const wantsMedian = /میانه|median/i.test(s) && !/آمار|stats/i.test(s);
  const wantsMin = /کمترین|min/i.test(s) && !/آمار|stats/i.test(s);
  const wantsMax = /بیشترین|max/i.test(s) && !/آمار|stats/i.test(s);

  let primaryNum = mean;
  let primaryLabel = lang === 'fa' ? 'میانگین' : 'Mean';
  if (wantsSum) {
    primaryNum = sum;
    primaryLabel = lang === 'fa' ? 'مجموع' : 'Sum';
  } else if (wantsMedian) {
    primaryNum = median;
    primaryLabel = lang === 'fa' ? 'میانه' : 'Median';
  } else if (wantsMin) {
    primaryNum = minVal;
    primaryLabel = lang === 'fa' ? 'کمترین' : 'Min';
  } else if (wantsMax) {
    primaryNum = maxVal;
    primaryLabel = lang === 'fa' ? 'بیشترین' : 'Max';
  }

  const primary = `${primaryLabel}: ${formatNum(primaryNum, lang)}`;
  const details =
    lang === 'fa'
      ? [
          `تعداد: ${formatNum(count, lang)} · مجموع: ${formatNum(sum, lang)}`,
          `میانگین: ${formatNum(mean, lang)} · میانه: ${formatNum(median, lang)}`,
          `کمترین: ${formatNum(minVal, lang)} · بیشترین: ${formatNum(maxVal, lang)}`,
        ]
      : [
          `Count: ${formatNum(count, lang)} · Sum: ${formatNum(sum, lang)}`,
          `Mean: ${formatNum(mean, lang)} · Median: ${formatNum(median, lang)}`,
          `Min: ${formatNum(minVal, lang)} · Max: ${formatNum(maxVal, lang)}`,
        ];

  return {
    matched: true,
    category: 'stats',
    title: lang === 'fa' ? 'تحلیل آمار عددی' : 'Descriptive Statistics',
    primaryValue: primary,
    numericValue: primaryNum,
    details,
    formattedReply: details.join(' | '),
  };
}

// ============================================================================
// 6. Percentage Change & Quick Inline Sum
// ============================================================================

function tryPercentChange(raw: string, lang: Language): AtlasResult | null {
  const s = expandScaledNumbers(normalizeDigits(raw)).toLowerCase();
  const m =
    /(?:تغییر|رشد|کاهش|افزایش|change|diff)\s*(?:درصد)?\s*(?:از|from)?\s*(-?\d+(?:\.\d+)?)\s*(?:به|تا|to|->)\s*(-?\d+(?:\.\d+)?)/i.exec(
      s
    );
  if (!m) return null;

  const fromVal = parseFloat(m[1]);
  const toVal = parseFloat(m[2]);
  if (!Number.isFinite(fromVal) || fromVal === 0 || !Number.isFinite(toVal)) return null;

  const diff = toVal - fromVal;
  const pct = (diff / Math.abs(fromVal)) * 100;
  const sign = pct > 0 ? '+' : '';
  const primary = `${sign}${formatNum(pct, lang)}%`;
  const details = [
    lang === 'fa'
      ? `تغییر مقدار: ${formatNum(fromVal, lang)} ← ${formatNum(toVal, lang)} (${diff > 0 ? '+' : ''}${formatNum(diff, lang)})`
      : `Value change: ${formatNum(fromVal, lang)} → ${formatNum(toVal, lang)} (${diff > 0 ? '+' : ''}${formatNum(diff, lang)})`,
  ];

  return {
    matched: true,
    category: 'finance',
    title: lang === 'fa' ? 'درصد تغییر مقدار' : 'Percentage Change',
    primaryValue: primary,
    numericValue: pct,
    details,
    formattedReply: primary,
  };
}

function tryQuickSum(raw: string, lang: Language): AtlasResult | null {
  const s = expandScaledNumbers(normalizeDigits(raw)).toLowerCase();
  if (!/(?:^|\s)(?:جمع|مجموع|جمع بزن|total|sum)(?=$|[\s.,!?؟،:])/i.test(s)) return null;
  const nums = s.match(/-?\d+(?:\.\d+)?/g)?.map(Number) || [];
  if (nums.length < 2) return null;
  const total = nums.reduce((acc, v) => acc + v, 0);
  const unit = /تومان|toman/i.test(s)
    ? lang === 'fa' ? 'تومان' : 'Toman'
    : /ریال|rial/i.test(s)
    ? lang === 'fa' ? 'ریال' : 'Rial'
    : '';
  const primary = `${formatNum(total, lang)}${unit ? ` ${unit}` : ''}`;
  return {
    matched: true,
    category: 'stats',
    title: lang === 'fa' ? 'جمع دقیق مبالغ' : 'Exact Sum',
    primaryValue: primary,
    numericValue: total,
    details: [nums.map((n) => formatNum(n, lang)).join(' + ') + ` = ${primary}`],
    formattedReply: primary,
  };
}

// ============================================================================
// 7. Jalali <-> Gregorian Calendar & Date Difference (100% Exact Offline Math)
// ============================================================================

function gregorianToJalali(gy: number, gm: number, gd: number): [number, number, number] {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    355666 +
    365 * gy +
    Math.floor((gy2 + 3) / 4) -
    Math.floor((gy2 + 99) / 100) +
    Math.floor((gy2 + 399) / 400) +
    gd +
    gdm[gm - 1];
  let jy = -1595 + 33 * Math.floor(days / 12053);
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    jy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return [jy, jm, jd];
}

function jalaliToGregorian(jy: number, jm: number, jd: number): [number, number, number] {
  const jy1 = jy + 1595;
  let days =
    -355668 +
    365 * jy1 +
    Math.floor(jy1 / 33) * 8 +
    Math.floor(((jy1 % 33) + 3) / 4) +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const salA = [0, 31, (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0;
  for (gm = 1; gm <= 12 && gd > salA[gm]; gm++) {
    gd -= salA[gm];
  }
  return [gy, gm, gd];
}

const JALALI_MONTHS_FA = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];
const WEEKDAYS_FA = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه'];
const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function parseDateTokenToUtc(y: number, m: number, d: number): Date | null {
  if (y >= 1200 && y <= 1600) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const [gy, gm, gd] = jalaliToGregorian(y, m, d);
    return new Date(Date.UTC(gy, gm - 1, gd));
  }
  if (y >= 1800 && y <= 2300) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return new Date(Date.UTC(y, m - 1, d));
  }
  return null;
}

function tryCalendarConversion(raw: string, lang: Language): AtlasResult | null {
  const s = normalizeDigits(raw).trim();

  // Today's date shortcut
  if (/^(?:تاریخ امروز|امروز چندمه|today\s*date|today)$/i.test(s)) {
    const now = new Date();
    const [jy, jm, jd] = gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
    const wdFa = WEEKDAYS_FA[now.getDay()];
    const wdEn = WEEKDAYS_EN[now.getDay()];
    const jalaliStr = `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
    const gregStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const primary = lang === 'fa' ? `${wdFa} ${jd} ${JALALI_MONTHS_FA[jm - 1]} ${jy}` : `${wdEn}, ${gregStr}`;
    return {
      matched: true,
      category: 'calendar',
      title: lang === 'fa' ? 'تقویم امروز (شمسی و میلادی)' : "Today's Date (Shamsi & Gregorian)",
      primaryValue: primary,
      details: [
        lang === 'fa' ? `شمسی: ${jalaliStr} · میلادی: ${gregStr}` : `Shamsi: ${jalaliStr} · Gregorian: ${gregStr}`,
      ],
      formattedReply: `${primary} (${jalaliStr} | ${gregStr})`,
    };
  }

  // Shab-e Yalda (30 Azar) countdown & date helper
  if (/^(?:چند\s*روز\s*تا\s*)?(?:شب\s*)?(?:یلدا|چله|yalda|shab[- ]?e[- ]?yalda|days?\s*(?:to|until)\s*yalda)$/i.test(s)) {
    const now = new Date();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const [jy, jm, jd] = gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
    const targetJalaliYear = jm < 9 || (jm === 9 && jd <= 30) ? jy : jy + 1;
    const [gy, gm, gd] = jalaliToGregorian(targetJalaliYear, 9, 30);
    const yaldaUtc = Date.UTC(gy, gm - 1, gd);
    const daysLeft = Math.round((yaldaUtc - todayUtc) / 86_400_000);
    const yaldaGregStr = `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
    const isTonight = jm === 9 && jd === 30;
    const primary = isTonight
      ? lang === 'fa'
        ? `🍉 امشب شب یلداست! (۳۰ آذر ${targetJalaliYear})`
        : `🍉 Tonight is Yalda Night! (30 Azar ${targetJalaliYear})`
      : lang === 'fa'
      ? `🍉 ${formatNum(daysLeft, lang)} روز تا شب یلدا (۳۰ آذر ${targetJalaliYear})`
      : `🍉 ${formatNum(daysLeft, lang)} days until Yalda Night (30 Azar ${targetJalaliYear})`;
    return {
      matched: true,
      category: 'calendar',
      title: lang === 'fa' ? 'تقویم و شمارش معکوس شب یلدا' : 'Yalda Night Countdown',
      primaryValue: primary,
      numericValue: daysLeft,
      details: [
        lang === 'fa'
          ? `تاریخ میلادی معادل: ${yaldaGregStr} · بلندترین شب سال`
          : `Gregorian date: ${yaldaGregStr} · Longest night of the year`,
      ],
      formattedReply: primary,
    };
  }

  // Date difference: "فاصله 1404/01/01 تا 1404/12/29" or "diff 2026-01-01 to 2026-12-31"
  const dateMatches = [...s.matchAll(/\b(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/g)];
  if (dateMatches.length >= 2 && /(?:فاصله|اختلاف|تا|بین|diff|between|to|until)/i.test(s)) {
    const d1 = parseDateTokenToUtc(+dateMatches[0][1], +dateMatches[0][2], +dateMatches[0][3]);
    const d2 = parseDateTokenToUtc(+dateMatches[1][1], +dateMatches[1][2], +dateMatches[1][3]);
    if (d1 && d2) {
      const diffDays = Math.round(Math.abs(d2.getTime() - d1.getTime()) / 86_400_000);
      const weeks = Math.floor(diffDays / 7);
      const remDays = diffDays % 7;
      const primary = lang === 'fa' ? `${formatNum(diffDays, lang)} روز` : `${formatNum(diffDays, lang)} days`;
      return {
        matched: true,
        category: 'calendar',
        title: lang === 'fa' ? 'محاسبه فاصله دو تاریخ' : 'Date Difference',
        primaryValue: primary,
        numericValue: diffDays,
        details: [
          lang === 'fa'
            ? `معادل ${formatNum(weeks, lang)} هفته و ${formatNum(remDays, lang)} روز`
            : `${formatNum(weeks, lang)} weeks and ${formatNum(remDays, lang)} days`,
        ],
        formattedReply: primary,
      };
    }
  }

  // Single date conversion: "1405/01/15 به میلادی" or "2026-03-21"
  if (dateMatches.length === 1 && (/(?:تاریخ|تبدیل|شمسی|میلادی|date|shamsi|jalali|gregorian|to|به)/i.test(s) || /^\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}$/.test(s))) {
    const y = +dateMatches[0][1];
    const m = +dateMatches[0][2];
    const d = +dateMatches[0][3];
    if (y >= 1200 && y <= 1600 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const [gy, gm, gd] = jalaliToGregorian(y, m, d);
      const utc = new Date(Date.UTC(gy, gm - 1, gd));
      const wd = lang === 'fa' ? WEEKDAYS_FA[utc.getUTCDay()] : WEEKDAYS_EN[utc.getUTCDay()];
      const gregStr = `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
      return {
        matched: true,
        category: 'calendar',
        title: lang === 'fa' ? 'تبدیل شمسی به میلادی' : 'Jalali to Gregorian',
        primaryValue: gregStr,
        details: [`${wd} · ${y}/${m}/${d} (${JALALI_MONTHS_FA[m - 1]})`],
        formattedReply: `${gregStr} (${wd})`,
      };
    }
    if (y >= 1800 && y <= 2300 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const [jy, jm, jd] = gregorianToJalali(y, m, d);
      const utc = new Date(Date.UTC(y, m - 1, d));
      const wd = lang === 'fa' ? WEEKDAYS_FA[utc.getUTCDay()] : WEEKDAYS_EN[utc.getUTCDay()];
      const jStr = `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
      return {
        matched: true,
        category: 'calendar',
        title: lang === 'fa' ? 'تبدیل میلادی به شمسی' : 'Gregorian to Jalali',
        primaryValue: lang === 'fa' ? `${jd} ${JALALI_MONTHS_FA[jm - 1]} ${jy}` : jStr,
        details: [`${wd} · ${jStr}`],
        formattedReply: `${jStr} (${wd})`,
      };
    }
  }

  return null;
}

// ============================================================================
// 8. Loan Installment & Profit Margin Calculators
// ============================================================================

function tryLoanCalculation(raw: string, lang: Language): AtlasResult | null {
  const s = expandScaledNumbers(normalizeDigits(raw)).toLowerCase();
  if (!/(?:وام|قسط|اقساط|loan|installment|mortgage)/i.test(s)) return null;

  const principalMatch = /(\d+(?:\.\d+)?)/.exec(s);
  const monthsMatch = /(\d+(?:\.\d+)?)\s*(?:ماه|ماهه|month|months|mo)/i.exec(s);
  const rateMatch = /(\d+(?:\.\d+)?)\s*(?:%|درصد)/i.exec(s);
  if (!principalMatch || !monthsMatch) return null;

  const principal = parseFloat(principalMatch[1]);
  const months = Math.round(parseFloat(monthsMatch[1]));
  const annualRate = rateMatch ? parseFloat(rateMatch[1]) : 18;
  if (principal <= 0 || months <= 0 || months > 600 || annualRate < 0) return null;

  const monthlyRate = annualRate / 100 / 12;
  const installment =
    monthlyRate === 0
      ? principal / months
      : (principal * monthlyRate * Math.pow(1 + monthlyRate, months)) /
        (Math.pow(1 + monthlyRate, months) - 1);
  const totalPay = installment * months;
  const totalInterest = totalPay - principal;

  const unit = /ریال|rial/i.test(s) ? (lang === 'fa' ? 'ریال' : 'Rial') : lang === 'fa' ? 'تومان' : 'Toman';
  const primary = `${formatNum(Math.round(installment), lang)} ${unit}`;

  return {
    matched: true,
    category: 'loan',
    title: lang === 'fa' ? 'محاسبه دقیق اقساط وام' : 'Loan Installment Calculator',
    primaryValue: primary,
    numericValue: installment,
    details:
      lang === 'fa'
        ? [
            `مدت: ${formatNum(months, lang)} ماه · نرخ سالانه: ${formatNum(annualRate, lang)}٪`,
            `بازپرداخت کل: ${formatNum(Math.round(totalPay), lang)} ${unit}`,
            `کل سود: ${formatNum(Math.round(totalInterest), lang)} ${unit}`,
          ]
        : [
            `Term: ${months} months · APR: ${annualRate}%`,
            `Total repayment: ${formatNum(Math.round(totalPay), lang)} ${unit}`,
            `Total interest: ${formatNum(Math.round(totalInterest), lang)} ${unit}`,
          ],
    formattedReply: `${primary} (${months}m @ ${annualRate}%)`,
  };
}

function tryMarginCalculation(raw: string, lang: Language): AtlasResult | null {
  const s = expandScaledNumbers(normalizeDigits(raw)).toLowerCase();
  if (!/(?:حاشیه سود|خرید.*فروش|margin|markup)/i.test(s)) return null;
  const nums = s.match(/\d+(?:\.\d+)?/g)?.map(Number) || [];
  if (nums.length < 2) return null;
  const cost = nums[0];
  const price = nums[1];
  if (cost <= 0 || price <= 0) return null;

  const profit = price - cost;
  const marginPct = (profit / price) * 100;
  const markupPct = (profit / cost) * 100;
  const primary = `${formatNum(marginPct, lang)}% (${profit >= 0 ? '+' : ''}${formatNum(profit, lang)})`;

  return {
    matched: true,
    category: 'finance',
    title: lang === 'fa' ? 'محاسبه حاشیه سود' : 'Profit Margin & Markup',
    primaryValue: primary,
    numericValue: marginPct,
    details: [
      lang === 'fa'
        ? `سود خالص: ${formatNum(profit, lang)} · مارک‌آپ روی خرید: ${formatNum(markupPct, lang)}٪`
        : `Net profit: ${formatNum(profit, lang)} · Markup on cost: ${formatNum(markupPct, lang)}%`,
    ],
    formattedReply: primary,
  };
}

// ============================================================================
// Unified Evaluator
// ============================================================================

export function evaluateAtlas(input: string, lang: Language = 'fa'): AtlasResult | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Strip optional leading prefix like "=" or "atlas "
  const cleaned = trimmed.replace(/^(?:=|atlas\s+|اطلس\s+)/i, '').trim();
  if (!cleaned) return null;

  return (
    tryCalendarConversion(cleaned, lang) ||
    tryLoanCalculation(cleaned, lang) ||
    tryMarginCalculation(cleaned, lang) ||
    tryCurrencyConversion(cleaned, lang) ||
    tryUnitConversion(cleaned, lang) ||
    tryGroupSplit(cleaned, lang) ||
    tryPercentChange(cleaned, lang) ||
    tryFinanceCalculation(cleaned, lang) ||
    tryQuickSum(cleaned, lang) ||
    tryStatistics(cleaned, lang) ||
    (() => {
      const val = evaluateMathExpression(cleaned);
      if (val === null) return null;
      const primary = formatNum(val, lang);
      return {
        matched: true,
        category: 'math' as const,
        title: lang === 'fa' ? 'محاسبه علمی و ریاضی' : 'Scientific Math',
        primaryValue: primary,
        numericValue: val,
        details: [`${normalizeDigits(cleaned)} = ${formatNumEn(val)}`],
        formattedReply: primary,
      };
    })()
  );
}

/**
 * Generates contextual quick reply chips offline using incoming message + crowd_lexicon weights.
 */
export function getQuickReplySuggestions(
  lastIncomingText: string | undefined,
  lexicon: CrowdLexiconEntry[],
  lang: Language
): string[] {
  const suggestions = new Set<string>();
  const text = (lastIncomingText || '').toLowerCase();

  if (text) {
    const atlasMatch = evaluateAtlas(lastIncomingText || '', lang);
    if (atlasMatch) {
      suggestions.add(
        lang === 'fa'
          ? `نتیجه محاسبه: ${atlasMatch.primaryValue}`
          : `Result: ${atlasMatch.primaryValue}`
      );
    }

    if (/[؟?]/.test(text)) {
      if (lang === 'fa') {
        suggestions.add('بله، حتماً');
        suggestions.add('الان بررسی می‌کنم');
      } else {
        suggestions.add('Yes, sure');
        suggestions.add('Checking right now');
      }
    } else if (/یلدا|yalda|چله|هندوانه|انار/i.test(text)) {
      if (lang === 'fa') {
        suggestions.add('🍉 یلدای شما هم مبارک!');
        suggestions.add('🕯️ کنار هم شاد و سلامت باشید');
      } else {
        suggestions.add('🍉 Happy Yalda Night to you too!');
        suggestions.add('🕯️ Wishing you a warm Yalda!');
      }
    } else if (/سلام|hello|hi|درود/i.test(text)) {
      if (lang === 'fa') {
        suggestions.add('سلام! وقت بخیر');
        suggestions.add('درود، در خدمتم');
      } else {
        suggestions.add('Hi there!');
        suggestions.add('Hello, received!');
      }
    }
  }

  // Incorporate top crowd_lexicon words
  const sortedLex = [...lexicon].sort((a, b) => b.weight - a.weight);
  for (const entry of sortedLex) {
    if (suggestions.size >= 5) break;
    if (entry.word.trim().length > 1) {
      suggestions.add(entry.word.trim());
    }
  }

  if (suggestions.size === 0) {
    if (lang === 'fa') {
      suggestions.add('باشه، ممنون');
      suggestions.add('دریافت شد');
    } else {
      suggestions.add('Got it, thanks');
      suggestions.add('Sounds good');
    }
  }

  return Array.from(suggestions).slice(0, 3);
}
