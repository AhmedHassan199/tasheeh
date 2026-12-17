/**
 * حفظ مسودة استمارة التسجيل ومفتاح منع التكرار (WEB-REG-DRAFT).
 *
 * - المسودة: الإجابات الآمنة والخطوة الحالية تبقى بعد إعادة التحميل أو الإغلاق
 *   حتى نجاح مؤكد أو تجاهل صريح من الطالب، وبحد أقصى 7 أيام من آخر حفظ
 *   (DRAFT_TTL_MS). المسودة الأقدم أو التي بلا طابع زمني (صيغة سابقة) تُحذف ولا تُستعاد.
 *   صور العيّنات لا تُحفظ إطلاقًا؛ يُحفظ عددها فقط لتنبيه الطالب بإعادة اختيارها.
 * - الحقول تُقرأ وتُكتب عبر قائمة بيضاء، فلا يدخل التخزين أي حقل غير متوقع
 *   (مثل مصيدة الروبوت website أو بيانات الصور).
 * - سجل الإرسال المعلّق: clientSubmissionId ثابت لكل طلب، مع بصمات الحمولات
 *   التي أُرسلت بنتيجة غير مؤكدة، حتى تُعاد المحاولة بالمفتاح نفسه بعد التحديث،
 *   ولا يتحوّل تعديل مقصود بعد نتيجة غير مؤكدة إلى تكرار صامت.
 *   السجل لا يحمل إجابات، فلا ينتهي بانتهاء المسودة؛ يبقى حتى نجاح مؤكد أو مسح صريح
 *   كي لا يضيع منع التكرار عند إعادة المحاولة.
 * - قفل التعارض (409): يُحفظ في السجل نفسه (locked) فيمنع أي إرسال آخر — ولو بعد التحديث —
 *   حتى يمسح الطالب الإجابات عن قصد. لا يوجد مسار يرسل مفتاحًا جديدًا تلقائيًا.
 *
 * الوحدة لا تلمس window مباشرة؛ التخزين يُمرَّر لها لتُختبر في Node.
 */

export const DRAFT_KEY = 'tasheeh_reg_draft_v2';
export const PENDING_KEY = 'tasheeh_reg_pending_submission_v1';

/** أقصى عدد بصمات غير مؤكدة نحتفظ بها لمفتاح واحد. */
const MAX_FINGERPRINTS = 5;
const MAX_STRING = 300;

/** مدة بقاء الإجابات المحفوظة على الجهاز منذ آخر حفظ: 7 أيام. */
export const DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** هامش لاختلاف ساعة الجهاز: طابع زمني في المستقبل أبعد من هذا يُعدّ غير صالح. */
const CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;
const MAX_REFERENCE = 64;

/** القيم الأولية للاستمارة — مصدر القائمة البيضاء للمسودة. */
export const INITIAL_VALUES = Object.freeze({
  filter: '',           // 'art' | 'regular'
  goal: '',             // hobby | intensive | scratch | master
  priorExperience: '',  // academic | self | scratch
  track: '',            // recorded | live | intensive | foundation
  trackTouched: false,
  scripts: [],          // single selected script id
  plan: '',             // monthly | bimonthly | quarterly | biannual | annual
  path: 'B',            // optional commitment level kept for API compatibility
  priorSamples: [],     // [{ name, size, dataUrl }] — لا يُحفظ في المسودة أبدًا
  name: '',
  email: '',
  phoneCode: '+20',
  phoneNumber: '',
  nationality: '',      // ISO2
  country: '',          // ISO2 residence country
  birthYear: '',
  referralSource: '',
});

const STRING_FIELDS = [
  'filter', 'goal', 'priorExperience', 'track', 'plan', 'path', 'name', 'email',
  'phoneCode', 'phoneNumber', 'nationality', 'country', 'birthYear', 'referralSource',
];

/** يعيد نسخة نظيفة من القيم: الحقول المعروفة فقط وبأنواعها الصحيحة، بلا صور. */
export function sanitizeDraftValues(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = { ...INITIAL_VALUES, scripts: [], priorSamples: [] };
  for (const key of STRING_FIELDS) {
    const v = src[key];
    if (typeof v === 'string') out[key] = v.slice(0, MAX_STRING);
  }
  if (typeof src.trackTouched === 'boolean') out.trackTouched = src.trackTouched;
  if (Array.isArray(src.scripts)) {
    out.scripts = src.scripts.filter((s) => typeof s === 'string' && s.length <= 60).slice(0, 1);
  }
  if (!out.phoneCode) out.phoneCode = INITIAL_VALUES.phoneCode;
  if (!out.path) out.path = INITIAL_VALUES.path;
  return out;
}

/** هل فيها إجابة فعلية تستحق الحفظ والتنبيه؟ (القيم الافتراضية وحدها لا تُعدّ) */
export function hasMeaningfulAnswers(values, stepIdx = 0) {
  if (stepIdx > 0) return true;
  const v = sanitizeDraftValues(values);
  if (v.scripts.length) return true;
  if (Array.isArray(values?.priorSamples) && values.priorSamples.length) return true;
  return STRING_FIELDS.some((k) => v[k] !== INITIAL_VALUES[k]);
}

function clampStep(stepIdx, stepCount) {
  return Number.isInteger(stepIdx) ? Math.max(0, Math.min(stepCount - 1, stepIdx)) : 0;
}

function removeQuietly(storage, key) {
  try {
    storage?.removeItem(key);
  } catch {
    // ignore
  }
}

/** هل الطابع الزمني صالح وضمن مدة البقاء؟ */
export function isDraftFresh(savedAt, now = Date.now()) {
  return Number.isFinite(savedAt)
    && savedAt <= now + CLOCK_SKEW_MS
    && now - savedAt <= DRAFT_TTL_MS;
}

/**
 * يقرأ المسودة ويحذف المنتهية أو التالفة من التخزين حتى لا تعود لاحقًا.
 *  - expired: وُجدت إجابات محفوظة لكنها أقدم من 7 أيام أو بلا طابع زمني (صيغة سابقة).
 *  - purge: false يؤجل الحذف للمستدعي (الواجهة تحذفها في أول حفظ تلقائي لأن القيم فارغة)،
 *    فلا يضيع تنبيه الانتهاء عند استدعاء مزدوج في وضع React الصارم.
 * @returns {{ draft: { values: object, stepIdx: number, samplesCount: number, savedAt: number } | null, expired: boolean }}
 */
export function readDraft(storage, stepCount, now = Date.now(), { purge = true } = {}) {
  let raw;
  try {
    raw = storage?.getItem(DRAFT_KEY);
  } catch {
    return { draft: null, expired: false };
  }
  if (!raw) return { draft: null, expired: false };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== 'object') {
    if (purge) removeQuietly(storage, DRAFT_KEY);
    return { draft: null, expired: false };
  }
  if (!isDraftFresh(parsed.savedAt, now)) {
    if (purge) removeQuietly(storage, DRAFT_KEY);
    return { draft: null, expired: true };
  }
  const samplesCount = Number.isInteger(parsed.samplesCount)
    ? Math.max(0, Math.min(6, parsed.samplesCount))
    : 0;
  return {
    draft: {
      values: sanitizeDraftValues(parsed.values),
      stepIdx: clampStep(parsed.stepIdx, stepCount),
      samplesCount,
      savedAt: parsed.savedAt,
    },
    expired: false,
  };
}

/**
 * يقرأ المسودة الصالحة فقط. يُرجع null عند غيابها أو تلفها أو انتهاء مدتها.
 * @returns {{ values: object, stepIdx: number, samplesCount: number, savedAt: number } | null}
 */
export function loadDraft(storage, stepCount, now = Date.now()) {
  return readDraft(storage, stepCount, now).draft;
}

/**
 * يحفظ المسودة (بلا صور). إن لم تكن فيها إجابة فعلية تُحذف بدل حفظها.
 * @returns {boolean} false إن تعذّر الحفظ (وضع خاص، امتلاء التخزين...)
 */
export function saveDraft(storage, values, stepIdx, now = Date.now()) {
  try {
    if (!storage) return false;
    if (!hasMeaningfulAnswers(values, stepIdx)) {
      storage.removeItem(DRAFT_KEY);
      return true;
    }
    const samplesCount = Array.isArray(values?.priorSamples) ? values.priorSamples.length : 0;
    storage.setItem(DRAFT_KEY, JSON.stringify({
      values: { ...sanitizeDraftValues(values), priorSamples: [] },
      stepIdx,
      samplesCount,
      savedAt: now,
    }));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(storage) {
  try {
    storage?.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
}

// ═════════════ مفتاح الإرسال (clientSubmissionId) ═════════════

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX_32 = /^[0-9a-f]{32}$/i;

/** صيغة المفتاح التي تقبلها المنصة: UUID v4 أو 32 خانة hex. */
export function isValidSubmissionId(id) {
  return typeof id === 'string' && (UUID_V4.test(id) || HEX_32.test(id));
}

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * مفتاح عشوائي بصيغة UUID v4 أو 32 hex، ولا يحمل أي بيانات شخصية.
 */
export function createSubmissionId(cryptoImpl = globalThis.crypto) {
  if (cryptoImpl && typeof cryptoImpl.randomUUID === 'function') {
    const id = cryptoImpl.randomUUID();
    if (isValidSubmissionId(id)) return id.toLowerCase();
  }
  if (cryptoImpl && typeof cryptoImpl.getRandomValues === 'function') {
    return toHex(cryptoImpl.getRandomValues(new Uint8Array(16)));
  }
  // متصفحات قديمة جدًا بلا Web Crypto: عشوائية أضعف لكن بالصيغة نفسها.
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return toHex(bytes);
}

// حقول تتغيّر بين المحاولات دون أن يتغيّر معنى الطلب، فلا تدخل في البصمة.
const VOLATILE_ROOT = new Set(['clientSubmissionId', 'website', 'lang']);
const VOLATILE_META = new Set(['clientSubmissionId', 'submittedAt', 'countryLabel', 'nationalityLabel', 'priorSamples']);

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
}

/** الحمولة الدلالية: بلا الطوابع الزمنية ولا المفتاح ولا التسميات المشتقة من لغة الواجهة. */
export function semanticPayload(payload) {
  const out = {};
  for (const [k, v] of Object.entries(payload || {})) {
    if (VOLATILE_ROOT.has(k)) continue;
    if (k === 'meta' && v && typeof v === 'object') {
      const meta = {};
      for (const [mk, mv] of Object.entries(v)) {
        if (!VOLATILE_META.has(mk)) meta[mk] = mv;
      }
      // نقارن محتوى العيّنة المرسَل أيضًا كما تفعل المنصة. لا تُحفظ سوى البصمة المحلية.
      if (Array.isArray(v.priorSamples) && v.priorSamples.length) {
        meta.priorSamples = v.priorSamples.map(({ name, size, dataUrl }) => ({ name, size, dataUrl }));
      }
      out.meta = meta;
    } else {
      out[k] = v;
    }
  }
  return out;
}

/** بصمة غير تشفيرية (cyrb53 مزدوجة) للمقارنة المحلية فقط؛ لا تُرسل للخادم. */
export function payloadFingerprint(payload) {
  const str = canonical(semanticPayload(payload));
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/**
 * سجل الإرسال المعلّق: { id, lang, fingerprints[], locked, referenceCode }.
 * وجوده يعني أن محاولة واحدة على الأقل بهذا المفتاح نتيجتها غير مؤكدة (أو قُطعت أثناء الإرسال)
 * أو أن الخادم ردّ 409 (locked) لأن المفتاح نفسه وصله سابقًا بإجابات مختلفة.
 * السجلات القديمة بلا locked تُقرأ كما هي (غير مقفلة).
 */
export function loadPendingSubmission(storage) {
  try {
    const raw = storage?.getItem(PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || !isValidSubmissionId(p.id)) return null;
    const fingerprints = Array.isArray(p.fingerprints)
      ? p.fingerprints.filter((f) => typeof f === 'string' && /^[0-9a-f]{16}$/.test(f)).slice(-MAX_FINGERPRINTS)
      : [];
    if (!fingerprints.length) return null;
    const lang = typeof p.lang === 'string' && /^[a-z]{2}$/.test(p.lang) ? p.lang : '';
    return {
      id: p.id.toLowerCase(),
      lang,
      fingerprints,
      locked: p.locked === true,
      referenceCode: cleanReference(p.referenceCode),
    };
  } catch {
    return null;
  }
}

function cleanReference(code) {
  return typeof code === 'string' ? code.trim().slice(0, MAX_REFERENCE) : '';
}

/** @returns {boolean} */
export function savePendingSubmission(storage, pending) {
  try {
    if (!storage) return false;
    if (!pending || !isValidSubmissionId(pending.id) || !pending.fingerprints?.length) {
      storage.removeItem(PENDING_KEY);
      return true;
    }
    storage.setItem(PENDING_KEY, JSON.stringify({
      id: pending.id,
      lang: pending.lang || '',
      fingerprints: pending.fingerprints.slice(-MAX_FINGERPRINTS),
      locked: pending.locked === true,
      referenceCode: cleanReference(pending.referenceCode),
    }));
    return true;
  } catch {
    return false;
  }
}

export function clearPendingSubmission(storage) {
  try {
    storage?.removeItem(PENDING_KEY);
  } catch {
    // ignore
  }
}

/**
 * يقرر مفتاح المحاولة التالية. لا يُولَّد مفتاح جديد إلا في غياب أي سجل معلّق.
 *  - لا سجل معلّق         → مفتاح جديد.
 *  - سجل مقفل (بعد 409)    → locked: لا إرسال إطلاقًا حتى المسح الصريح.
 *  - البصمة نفسها          → المفتاح نفسه بصمت (إعادة آمنة لنفس الطلب).
 *  - بصمة مختلفة بلا تأكيد → needsConfirm: الطالب عدّل بعد نتيجة غير مؤكدة.
 *  - بصمة مختلفة مع تأكيد → المفتاح نفسه، فإن كان الطلب الأول قد وصل
 *    تردّ المنصة 409 صريحة بدل إنشاء طلب مكرر.
 * (أُزيل خيار «طلب جديد منفصل» بعد 409؛ البداية الجديدة تمر بالمسح الصريح فقط.)
 */
export function planSubmissionAttempt(pending, fingerprint, {
  confirmedChange = false,
  newId = createSubmissionId,
} = {}) {
  if (!pending) {
    return { action: 'send', id: newId(), lang: '', fingerprints: [], reused: false };
  }
  const base = { id: pending.id, lang: pending.lang, fingerprints: pending.fingerprints, reused: true };
  if (pending.locked) return { action: 'locked', ...base, referenceCode: pending.referenceCode || '' };
  const known = pending.fingerprints.includes(fingerprint);
  if (!known && !confirmedChange) return { action: 'needsConfirm', ...base };
  return { action: 'send', ...base };
}

/**
 * سجل الإرسال المعلّق بعد معرفة النتيجة.
 *  - نجاح مؤكد → لا سجل.
 *  - 409 → سجل مقفل بالمفتاح نفسه (مع رقم الطلب إن وصل) يمنع أي إرسال آخر.
 *  - غير مؤكد → السجل مع بصمة هذه المحاولة.
 *  - فشل مؤكد (422/429/403...) → البصمات السابقة فقط بالمفتاح نفسه (أو لا سجل إن لم توجد)؛
 *    فرفضٌ بعد استجابة ضائعة لا يُسقط مفتاح المحاولة السابقة.
 */
export function pendingAfterResult(attempt, fingerprint, result) {
  if (result?.ok === true) return null;
  const prior = attempt.fingerprints || [];
  const withCurrent = prior.includes(fingerprint) ? prior : [...prior, fingerprint];
  if (result?.reason === 'conflict') {
    return {
      id: attempt.id,
      lang: attempt.lang,
      fingerprints: withCurrent.slice(-MAX_FINGERPRINTS),
      locked: true,
      referenceCode: cleanReference(result.referenceCode),
    };
  }
  const fingerprints = result?.uncertain ? withCurrent : prior;
  if (!fingerprints.length) return null;
  return { id: attempt.id, lang: attempt.lang, fingerprints: fingerprints.slice(-MAX_FINGERPRINTS), locked: false, referenceCode: '' };
}
