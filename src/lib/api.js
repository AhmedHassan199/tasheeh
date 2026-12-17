/**
 * طبقة الاتصال بـ Tasheeh System API.
 *
 * - الـ BASE URL يأتى من متغيّر بيئة Vite VITE_API_BASE.
 *   مثال: VITE_API_BASE=https://admin.tasheeh.com/api
 *   لو غير معرَّف → API معطّل، والموقع يستخدم البيانات المحلية الافتراضية.
 *
 * - كل دالة ترجع وعدًا بـ data أو null لو الـ API غير متوفّر/فشل.
 *   هكذا الموقع لا ينكسر إذا تعطّل الـ admin؛ يعمل بالبيانات الافتراضية.
 */

import { submitRegistration } from './registrationSubmit.js';

const API_BASE = import.meta.env.VITE_API_BASE || '';

/** عنوان الـ API المهيأ (فارغ إن لم يُضبط). */
export const apiBaseUrl = () => API_BASE;

/** هل الـ API مُهيَّأ؟ */
export const apiEnabled = () => !!API_BASE;

/**
 * نداء GET بسيط — يرجع البيانات أو null عند الفشل.
 * يطبع التحذير فى الـ console للمساعدة فى التشخيص دون كسر الموقع.
 */
async function getJson(path, { signal } = {}) {
  if (!API_BASE) return null;
  try {
    const res = await fetch(`${API_BASE}${path}`, { signal, headers: { Accept: 'application/json' } });
    if (!res.ok) {
      console.warn(`[api] ${path} → ${res.status}`);
      return null;
    }
    const payload = await res.json();
    if (payload && typeof payload === 'object' && 'ok' in payload) {
      return payload.ok ? (payload.data ?? payload) : null;
    }
    return payload;
  } catch (e) {
    if (e.name === 'AbortError') return null;
    console.warn(`[api] ${path} →`, e.message);
    return null;
  }
}

export const api = {
  teachers:     (opts) => getJson('/teachers',      opts),
  teacher:      (slug, opts) => getJson(`/teachers/${slug}`, opts),
  reviews:      (opts) => getJson('/reviews',       opts),
  beforeAfter:  (opts) => getJson('/before-after',  opts),
  siteContent:  (opts) => getJson('/site-content',  opts),
  scripts:      (opts) => getJson('/scripts',       opts),
  features:     (opts) => getJson('/features',      opts),
  services:     (opts) => getJson('/services',      opts),

  /**
   * إرسال طلب تسجيل جديد بسياسة fail-closed (WEB-REG-FIX).
   * يُرجع { ok: true, referenceCode } عند نجاح مؤكد فقط، وإلا { ok: false, reason, uncertain, ... }.
   */
  sendLead(payload, opts = {}) {
    return submitRegistration(payload, { ...opts, apiBase: API_BASE, legacyEndpoint: '' });
  },
};
