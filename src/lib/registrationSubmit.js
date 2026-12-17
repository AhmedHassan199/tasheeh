/**
 * إرسال استمارة التسجيل بسياسة fail-closed (WEB-REG-FIX).
 *
 * لا يُعدّ الطلب ناجحًا إلا إذا ردّت الوجهة باستجابة 2xx وجسم JSON صريح فيه ok === true.
 * أي شيء آخر (شبكة، مهلة، 4xx/5xx، صفحة HTML، JSON بلا ok) فشل يُعاد للواجهة
 * حتى تبقى بيانات الطالب ومسودته كما هي.
 *
 * الوحدة لا تقرأ import.meta.env؛ الإعداد يُمرَّر لها، لتُختبَر مباشرة في Node.
 */

/** مهلة النداء الواحد — العيّنات المصوّرة قد تكون كبيرة على اتصال جوّال بطيء. */
export const SUBMIT_TIMEOUT_MS = 60000;

/** انتظار افتراضي بعد 429 حين لا يرسل الخادم Retry-After، وحدّ أعلى معقول له. */
export const DEFAULT_RETRY_AFTER_SEC = 60;
const MAX_RETRY_AFTER_SEC = 3600;

/** أقصى عدد رسائل تحقق من الخادم تُعرض للطالب. */
const MAX_FIELD_MESSAGES = 5;

/**
 * مفتاح الإرسال (clientSubmissionId) — UUID v4 أو 32 hex، مُعرَّف في registrationDraft.js
 * ويُعاد تصديره هنا للتوافق مع المستوردين السابقين.
 */
export { createSubmissionId } from './registrationDraft.js';

function failure(reason, { uncertain = false, status = null, messages = [], referenceCode = '', retryAfterSec = 0 } = {}) {
  const out = { ok: false, reason, uncertain, status, messages };
  if (referenceCode) out.referenceCode = referenceCode;
  if (retryAfterSec) out.retryAfterSec = retryAfterSec;
  return out;
}

/**
 * مدة الانتظار المطلوبة بالثواني من ترويسة Retry-After (ثوانٍ أو تاريخ HTTP).
 * غيابها أو عدم صلاحيتها → DEFAULT_RETRY_AFTER_SEC. لا تُقصَّر المهلة أبدًا عن طلب الخادم
 * إلا بالحد الأعلى MAX_RETRY_AFTER_SEC حتى لا تتعطل الاستمارة لساعات بسبب ترويسة خاطئة.
 */
export function parseRetryAfter(value, now = Date.now()) {
  const raw = typeof value === 'string' ? value.trim() : '';
  let sec = NaN;
  if (/^\d+$/.test(raw)) sec = Number(raw);
  else if (raw) {
    const at = Date.parse(raw);
    if (Number.isFinite(at)) sec = Math.ceil((at - now) / 1000);
  }
  if (!Number.isFinite(sec) || sec <= 0) return DEFAULT_RETRY_AFTER_SEC;
  return Math.min(MAX_RETRY_AFTER_SEC, Math.max(1, sec));
}

function readHeader(res, name) {
  try {
    return typeof res?.headers?.get === 'function' ? res.headers.get(name) : null;
  } catch {
    return null;
  }
}

function readReferenceCode(json) {
  const code = json && typeof json === 'object' ? (json.reference_code ?? json.data?.reference_code ?? '') : '';
  return typeof code === 'string' ? code : String(code);
}

function collectFieldMessages(json) {
  const errors = json && typeof json === 'object' ? json.errors : null;
  if (!errors || typeof errors !== 'object') return [];
  const out = [];
  for (const value of Object.values(errors)) {
    const list = Array.isArray(value) ? value : [value];
    for (const msg of list) {
      if (typeof msg === 'string' && msg.trim() && !out.includes(msg.trim())) out.push(msg.trim());
      if (out.length >= MAX_FIELD_MESSAGES) return out;
    }
  }
  return out;
}

/** تصنيف استجابة غير ناجحة من الخادم. */
function classifyHttpFailure(status, json, res) {
  if (status === 422 || status === 400) {
    return failure('validation', { status, messages: collectFieldMessages(json) });
  }
  // 409: المفتاح نفسه وصل سابقًا بحمولة مختلفة — الطلب الأول مسجَّل، فلا تكرار ولا نجاح لهذه الإجابات.
  if (status === 409) {
    return failure('conflict', { status, messages: collectFieldMessages(json), referenceCode: readReferenceCode(json) });
  }
  // 429/403 رفض مؤكد لهذه المحاولة، لكن الواجهة تُبقي مفتاح أي محاولة سابقة غير مؤكدة (pendingAfterResult).
  if (status === 429) {
    return failure('rate_limited', { status, retryAfterSec: parseRetryAfter(readHeader(res, 'Retry-After')) });
  }
  if (status === 403) return failure('closed', { status });
  // 5xx أو غيره: قد يكون الطلب سُجّل قبل وقوع الخطأ، فالنتيجة غير مؤكدة.
  return failure('server', { status, uncertain: status >= 500 });
}

async function postJson(url, payload, { fetchImpl, timeoutMs, headers }) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  let timedOut = false;
  const timer = controller
    ? setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs)
    : null;

  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller ? controller.signal : undefined,
    });
  } catch {
    if (timer) clearTimeout(timer);
    // انقطاع أو مهلة: لا نعرف هل وصل الطلب للخادم أم لا.
    return { transportFailure: failure(timedOut ? 'timeout' : 'network', { uncertain: true }) };
  }

  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (timer) clearTimeout(timer);
  return { res, json };
}

/**
 * يرسل الطلب إلى الوجهة المهيأة:
 *   1) apiBase  → POST {apiBase}/leads (منصة النظام — العقد: 201 + { ok: true, reference_code }).
 *   2) legacyEndpoint → Google Apps Script (العقد: { ok: true }).
 *   3) لا وجهة → فشل not_configured (لا نجاح وهمي إطلاقًا).
 *
 * @returns {Promise<{ok: true, referenceCode: string} | {ok: false, reason: string, uncertain: boolean, status: number|null, messages: string[]}>}
 */
export async function submitRegistration(payload, {
  apiBase = '',
  legacyEndpoint = '',
  fetchImpl = globalThis.fetch,
  timeoutMs = SUBMIT_TIMEOUT_MS,
} = {}) {
  let url;
  let headers;
  if (apiBase) {
    url = `${apiBase}/leads`;
    headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  } else if (legacyEndpoint) {
    url = legacyEndpoint;
    // text/plain يبقي الطلب «بسيطًا» فلا يحتاج Apps Script إلى preflight.
    headers = { 'Content-Type': 'text/plain;charset=utf-8' };
  } else {
    return failure('not_configured');
  }

  if (typeof fetchImpl !== 'function') return failure('network', { uncertain: false });

  const { res, json, transportFailure } = await postJson(url, payload, { fetchImpl, timeoutMs, headers });
  if (transportFailure) return transportFailure;

  if (!res.ok) return classifyHttpFailure(res.status, json, res);

  // 2xx بلا JSON صريح ok === true (صفحة HTML من بروكسي خاطئ مثلًا) لا يُعدّ نجاحًا.
  if (!json || typeof json !== 'object' || json.ok !== true) {
    if (json && typeof json === 'object' && json.ok === false) {
      return failure('rejected', { status: res.status, messages: collectFieldMessages(json) });
    }
    return failure('invalid_response', { status: res.status, uncertain: true });
  }

  return { ok: true, referenceCode: readReferenceCode(json) };
}

/**
 * يرسل ثم يستدعي onSuccess عند النجاح الحقيقي فقط، وإلا onFailure.
 * الواجهة تمسح المسودة وتعرض شاشة النجاح داخل onSuccess وحدها.
 */
export async function submitAndSettle(payload, config, { onSuccess, onFailure }) {
  let result;
  try {
    result = await submitRegistration(payload, config);
  } catch {
    result = failure('network', { uncertain: true });
  }
  if (result && result.ok === true) onSuccess(result);
  else onFailure(result);
  return result;
}

/** مفتاح رسالة الخطأ في i18n لكل سبب فشل. */
export function failureMessageKey(result) {
  switch (result?.reason) {
    case 'not_configured': return 'register.errors.submitNotConfigured';
    case 'validation': return 'register.errors.submitValidation';
    case 'rate_limited': return 'register.errors.submitRateLimited';
    case 'closed': return 'register.errors.submitClosed';
    case 'network': return 'register.errors.submitNetwork';
    case 'conflict': return 'register.errors.submitConflict';
    default:
      return result?.uncertain ? 'register.errors.submitUncertain' : 'register.errors.submitFailed';
  }
}
