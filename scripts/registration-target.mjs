/**
 * WEB-REG-FIX: يتحقق أن بناء الإنتاج يحمل وجهة إرسال صالحة لاستمارة التسجيل.
 * يكفي أحد المتغيرين: VITE_API_BASE (منصة النظام) أو VITE_REGISTRATION_ENDPOINT (Apps Script).
 */
export function registrationTargetError(env = {}) {
  const apiBase = String(env.VITE_API_BASE || '').trim();
  const legacy = String(env.VITE_REGISTRATION_ENDPOINT || '').trim();
  if (!apiBase && !legacy) {
    return 'WEB-REG-FIX: لا توجد وجهة إرسال لاستمارة التسجيل في بناء الإنتاج. '
      + 'اضبط VITE_API_BASE أو VITE_REGISTRATION_ENDPOINT في .env.production.';
  }
  for (const [name, value] of [['VITE_API_BASE', apiBase], ['VITE_REGISTRATION_ENDPOINT', legacy]]) {
    if (value && !/^https:\/\//i.test(value)) {
      return `WEB-REG-FIX: ${name} في بناء الإنتاج يجب أن يبدأ بـ https://`;
    }
  }
  return null;
}

export function assertRegistrationTarget(env) {
  const error = registrationTargetError(env);
  if (error) throw new Error(error);
}
