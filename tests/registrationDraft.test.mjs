// WEB-REG-DRAFT — اختبارات حفظ المسودة ومفتاح منع التكرار (clientSubmissionId).
// تشغيل: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DRAFT_KEY,
  PENDING_KEY,
  INITIAL_VALUES,
  sanitizeDraftValues,
  hasMeaningfulAnswers,
  loadDraft,
  readDraft,
  isDraftFresh,
  DRAFT_TTL_MS,
  saveDraft,
  clearDraft,
  isValidSubmissionId,
  createSubmissionId,
  semanticPayload,
  payloadFingerprint,
  loadPendingSubmission,
  savePendingSubmission,
  clearPendingSubmission,
  planSubmissionAttempt,
  pendingAfterResult,
} from '../src/lib/registrationDraft.js';
import { submitRegistration, parseRetryAfter, DEFAULT_RETRY_AFTER_SEC } from '../src/lib/registrationSubmit.js';

const STEP_COUNT = 6;

function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function brokenStorage() {
  return {
    getItem: () => { throw new Error('denied'); },
    setItem: () => { throw new Error('QuotaExceededError'); },
    removeItem: () => { throw new Error('denied'); },
  };
}

const answers = {
  ...INITIAL_VALUES,
  filter: 'regular',
  goal: 'master',
  priorExperience: 'self',
  track: 'live',
  trackTouched: true,
  scripts: ['naskh'],
  plan: 'quarterly',
  name: 'طالب تجريبي',
  email: 'student@example.test',
  phoneCode: '+966',
  phoneNumber: '501234567',
  nationality: 'SA',
  country: 'EG',
  birthYear: '1998',
  referralSource: 'youtube',
  priorSamples: [{ name: 'a.jpg', size: 1200, dataUrl: 'data:image/jpeg;base64,AAAA' }],
};

function payloadFor(values, { lang = 'ar', submittedAt = '2026-12-17T10:00:00.000Z', id } = {}) {
  const p = {
    name: values.name,
    email: values.email,
    phone: `${values.phoneCode}${values.phoneNumber}`,
    country: values.country,
    nationality: values.nationality,
    lang,
    scripts: values.scripts,
    plan: values.plan,
    website: '',
    meta: {
      priorSamples: values.priorSamples,
      countryCode: values.country,
      countryLabel: lang === 'ar' ? 'مصر' : 'Egypt',
      nationalityLabel: lang === 'ar' ? 'السعودية' : 'Saudi Arabia',
      submittedAt,
    },
  };
  if (id) {
    p.clientSubmissionId = id;
    p.meta.clientSubmissionId = id;
  }
  return p;
}

// ═════════════ المسودة ═════════════

test('المسودة تحفظ كل الإجابات الآمنة والخطوة، وتبقى بعد «إعادة التحميل»', () => {
  const s = memoryStorage();
  assert.equal(saveDraft(s, answers, 4), true);
  const d = loadDraft(s, STEP_COUNT);
  assert.equal(d.stepIdx, 4);
  assert.equal(d.samplesCount, 1);
  const { priorSamples, ...rest } = answers;
  const { priorSamples: restoredSamples, ...restoredRest } = d.values;
  assert.deepEqual(restoredRest, rest);
  assert.deepEqual(restoredSamples, []);
});

test('صور العيّنات لا تدخل التخزين المحلي أبدًا (لا dataUrl ولا أسماء)', () => {
  const s = memoryStorage();
  saveDraft(s, answers, 3);
  const raw = s.getItem(DRAFT_KEY);
  assert.ok(!raw.includes('data:image'));
  assert.ok(!raw.includes('a.jpg'));
  assert.deepEqual(JSON.parse(raw).values.priorSamples, []);
});

test('القائمة البيضاء: لا يُحفظ ولا يُستعاد حقل غير متوقع (مصيدة الروبوت website وغيرها)', () => {
  const s = memoryStorage();
  saveDraft(s, { ...answers, website: 'spam', password: 'x' }, 2);
  const raw = JSON.parse(s.getItem(DRAFT_KEY));
  assert.equal('website' in raw.values, false);
  assert.equal('password' in raw.values, false);

  s.setItem(DRAFT_KEY, JSON.stringify({ values: { name: 'x', website: 'bot', scripts: ['a', 'b', 7], trackTouched: 'yes' }, stepIdx: 99, savedAt: Date.now() }));
  const d = loadDraft(s, STEP_COUNT);
  assert.equal('website' in d.values, false);
  assert.deepEqual(d.values.scripts, ['a']);
  assert.equal(d.values.trackTouched, false);
  assert.equal(d.stepIdx, STEP_COUNT - 1);
});

test('مسودة تالفة لا تكسر الاستمارة وتُحذف؛ مسودة حديثة بلا samplesCount تُقرأ بقيم افتراضية', () => {
  const s = memoryStorage();
  s.setItem(DRAFT_KEY, '{not json');
  assert.equal(loadDraft(s, STEP_COUNT), null);
  assert.equal(s.getItem(DRAFT_KEY), null);
  s.setItem(DRAFT_KEY, JSON.stringify({ values: { name: 'حديث', priorSamples: [] }, stepIdx: 1, savedAt: Date.now() }));
  const d = loadDraft(s, STEP_COUNT);
  assert.equal(d.values.name, 'حديث');
  assert.equal(d.samplesCount, 0);
  assert.equal(d.values.phoneCode, '+20');
});

// ═════════════ انتهاء المسودة بعد 7 أيام ═════════════

const T0 = Date.parse('2026-12-17T10:00:00Z');

test('المسودة تبقى 7 أيام بالضبط من آخر حفظ ثم تنتهي وتُحذف ولا تعود', () => {
  const s = memoryStorage();
  saveDraft(s, answers, 4, T0);
  assert.equal(JSON.parse(s.getItem(DRAFT_KEY)).savedAt, T0);
  assert.equal(readDraft(s, STEP_COUNT, T0 + DRAFT_TTL_MS).draft.stepIdx, 4);
  const late = readDraft(s, STEP_COUNT, T0 + DRAFT_TTL_MS + 1);
  assert.deepEqual(late, { draft: null, expired: true });
  assert.equal(s.getItem(DRAFT_KEY), null, 'حُذفت من التخزين');
  assert.deepEqual(readDraft(s, STEP_COUNT, T0 + DRAFT_TTL_MS + 2), { draft: null, expired: false }, 'لا تعود في القراءة التالية');
});

test('الحفظ يجدد المدة: آخر تعديل هو المرجع', () => {
  const s = memoryStorage();
  saveDraft(s, answers, 1, T0);
  saveDraft(s, { ...answers, plan: 'annual' }, 2, T0 + 6 * 86400000);
  const d = loadDraft(s, STEP_COUNT, T0 + 12 * 86400000);
  assert.equal(d.values.plan, 'annual');
});

test('مسودة قديمة بلا طابع زمني (الصيغة السابقة) تُعدّ منتهية ولا تُبعث بطابع جديد', () => {
  const s = memoryStorage();
  s.setItem(DRAFT_KEY, JSON.stringify({ values: { ...answers, priorSamples: [] }, stepIdx: 3, samplesCount: 1 }));
  assert.deepEqual(readDraft(s, STEP_COUNT, T0), { draft: null, expired: true });
  assert.equal(s.getItem(DRAFT_KEY), null);
  for (const bad of ['2026-12-17', null, NaN, T0 + 3 * 86400000]) {
    s.setItem(DRAFT_KEY, JSON.stringify({ values: answers, stepIdx: 1, savedAt: bad }));
    assert.equal(readDraft(s, STEP_COUNT, T0).expired, true, `savedAt=${bad}`);
  }
  assert.equal(isDraftFresh(T0 + 3600000, T0), true, 'فرق ساعة بسيط مقبول');
});

test('purge:false يؤجل الحذف (للاستدعاء المزدوج في الوضع الصارم) ويبقي تنبيه الانتهاء', () => {
  const s = memoryStorage();
  saveDraft(s, answers, 2, T0);
  const later = T0 + DRAFT_TTL_MS + 1;
  assert.equal(readDraft(s, STEP_COUNT, later, { purge: false }).expired, true);
  assert.equal(readDraft(s, STEP_COUNT, later, { purge: false }).expired, true);
  assert.ok(s.getItem(DRAFT_KEY));
  // أول حفظ تلقائي بقيم فارغة يزيلها
  saveDraft(s, sanitizeDraftValues(INITIAL_VALUES), 0, later);
  assert.equal(s.getItem(DRAFT_KEY), null);
});

test('انتهاء المسودة لا يُسقط مفتاح محاولة غير مؤكدة ولا قفل 409', () => {
  const s = memoryStorage();
  saveDraft(s, answers, 5, T0);
  savePendingSubmission(s, { id: ID_X, lang: 'ar', fingerprints: ['0123456789abcdef'] });
  assert.equal(readDraft(s, STEP_COUNT, T0 + DRAFT_TTL_MS + 1).expired, true);
  assert.equal(loadPendingSubmission(s).id, ID_X);
  const plan = planSubmissionAttempt(loadPendingSubmission(s), '0123456789abcdef');
  assert.equal(plan.id, ID_X);
});

test('القيم الافتراضية وحدها لا تُحفظ (لا تنبيه استعادة لاستمارة فارغة)', () => {
  const s = memoryStorage();
  saveDraft(s, answers, 2);
  assert.ok(s.getItem(DRAFT_KEY));
  assert.equal(hasMeaningfulAnswers(INITIAL_VALUES, 0), false);
  saveDraft(s, sanitizeDraftValues(INITIAL_VALUES), 0);
  assert.equal(s.getItem(DRAFT_KEY), null);
});

test('تعذّر التخزين يُبلَّغ (false) بدل الفقد الصامت، ولا يرمي استثناءً', () => {
  assert.equal(saveDraft(brokenStorage(), answers, 1), false);
  assert.equal(saveDraft(null, answers, 1), false);
  assert.equal(loadDraft(brokenStorage(), STEP_COUNT), null);
  assert.doesNotThrow(() => clearDraft(brokenStorage()));
  assert.equal(savePendingSubmission(brokenStorage(), { id: createSubmissionId(), fingerprints: ['0123456789abcdef'] }), false);
});

test('المسح الصريح يزيل المسودة وسجل المحاولة المعلّقة', () => {
  const s = memoryStorage();
  saveDraft(s, answers, 5);
  savePendingSubmission(s, { id: createSubmissionId(), lang: 'ar', fingerprints: ['0123456789abcdef'] });
  clearDraft(s);
  clearPendingSubmission(s);
  assert.equal(s.getItem(DRAFT_KEY), null);
  assert.equal(s.getItem(PENDING_KEY), null);
});

const ID_X = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

// ═════════════ المفتاح والبصمة ═════════════

test('createSubmissionId: UUID v4 أو 32 hex دائمًا، حتى بلا Web Crypto', () => {
  const a = createSubmissionId();
  assert.ok(isValidSubmissionId(a), a);
  assert.notEqual(a, createSubmissionId());
  const hex = createSubmissionId({ getRandomValues: (arr) => arr.fill(171) });
  assert.equal(hex, 'ab'.repeat(16));
  assert.ok(isValidSubmissionId(hex));
  assert.ok(isValidSubmissionId(createSubmissionId(null)));
  assert.ok(isValidSubmissionId(createSubmissionId({ randomUUID: () => 'not-a-uuid', getRandomValues: (a2) => a2.fill(1) })));
  assert.equal(isValidSubmissionId('abc'), false);
  assert.equal(isValidSubmissionId('123e4567-e89b-12d3-a456-426614174000'), false); // v1 ليس v4
});

test('البصمة تتجاهل الطابع الزمني والمفتاح واللغة والتسميات المشتقة وتراعي محتوى الصورة', () => {
  const base = payloadFingerprint(payloadFor(answers));
  assert.equal(payloadFingerprint(payloadFor(answers, { submittedAt: '2027-01-01T00:00:00Z' })), base);
  assert.equal(payloadFingerprint(payloadFor(answers, { id: createSubmissionId() })), base);
  assert.equal(payloadFingerprint(payloadFor(answers, { lang: 'en' })), base);
  const reselected = { ...answers, priorSamples: [{ name: 'a.jpg', size: 1200, dataUrl: 'data:image/jpeg;base64,BBBB' }] };
  const changed = payloadFingerprint(payloadFor(reselected));
  assert.notEqual(changed, base);
  const pending = { id: createSubmissionId(), lang: 'ar', fingerprints: [base] };
  assert.equal(planSubmissionAttempt(pending, changed).action, 'needsConfirm');
  assert.equal(planSubmissionAttempt(pending, changed, { confirmedChange: true }).id, pending.id);
  assert.equal(payloadFingerprint(payloadFor(structuredClone(answers))), base);
  assert.match(base, /^[0-9a-f]{16}$/);
  assert.equal('submittedAt' in semanticPayload(payloadFor(answers)).meta, false);
});

test('البصمة تتغير مع أي تعديل دلالي (البريد، الخطة، الصور المختارة)', () => {
  const base = payloadFingerprint(payloadFor(answers));
  assert.notEqual(payloadFingerprint(payloadFor({ ...answers, email: 'other@example.test' })), base);
  assert.notEqual(payloadFingerprint(payloadFor({ ...answers, plan: 'annual' })), base);
  assert.notEqual(payloadFingerprint(payloadFor({ ...answers, priorSamples: [{ name: 'b.jpg', size: 900, dataUrl: 'x' }] })), base);
});

test('البصمة مستقلة عن ترتيب المفاتيح', () => {
  const p = payloadFor(answers);
  const reordered = Object.fromEntries(Object.entries(p).reverse());
  assert.equal(payloadFingerprint(reordered), payloadFingerprint(p));
});

// ═════════════ خطة المحاولة ═════════════

const fpA = payloadFingerprint(payloadFor(answers));
const fpB = payloadFingerprint(payloadFor({ ...answers, plan: 'annual' }));
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

test('لا سجل معلّق → مفتاح جديد صالح', () => {
  const a = planSubmissionAttempt(null, fpA);
  assert.equal(a.action, 'send');
  assert.equal(a.reused, false);
  assert.ok(isValidSubmissionId(a.id));
});

test('نتيجة غير مؤكدة ثم الإجابات نفسها (حتى بعد التحديث) → المفتاح نفسه بصمت', () => {
  const s = memoryStorage();
  const first = planSubmissionAttempt(null, fpA, { newId: () => ID });
  const after = pendingAfterResult({ ...first, lang: 'ar' }, fpA, { ok: false, reason: 'timeout', uncertain: true });
  savePendingSubmission(s, after);
  // «إعادة تحميل»: قراءة من التخزين من جديد
  const reloaded = loadPendingSubmission(s);
  assert.deepEqual(reloaded, { id: ID, lang: 'ar', fingerprints: [fpA], locked: false, referenceCode: '' });
  const retry = planSubmissionAttempt(reloaded, fpA);
  assert.equal(retry.action, 'send');
  assert.equal(retry.id, ID);
  assert.equal(retry.lang, 'ar');
});

test('تعديل مقصود بعد نتيجة غير مؤكدة → تأكيد صريح أولًا، ثم المفتاح نفسه (ليرد الخادم 409 لا تكرار)', () => {
  const pending = { id: ID, lang: 'ar', fingerprints: [fpA] };
  const ask = planSubmissionAttempt(pending, fpB);
  assert.equal(ask.action, 'needsConfirm');
  const confirmed = planSubmissionAttempt(pending, fpB, { confirmedChange: true });
  assert.equal(confirmed.action, 'send');
  assert.equal(confirmed.id, ID);
});

test('بعد 409: السجل مقفل، ولا مسار يرسل مفتاحًا جديدًا (ولا خيار forceNew)', () => {
  const newId = () => { throw new Error('لا يجوز توليد مفتاح جديد مع وجود سجل'); };
  const locked = pendingAfterResult({ id: ID, lang: 'ar', fingerprints: [fpA] }, fpB,
    { ok: false, reason: 'conflict', uncertain: false, referenceCode: 'REQ-77' });
  assert.deepEqual(locked, { id: ID, lang: 'ar', fingerprints: [fpA, fpB], locked: true, referenceCode: 'REQ-77' });
  for (const fp of [fpA, fpB, payloadFingerprint(payloadFor({ ...answers, email: 'x@example.test' }))]) {
    for (const opts of [{}, { confirmedChange: true }, { forceNew: true }]) {
      const plan = planSubmissionAttempt(locked, fp, { ...opts, newId });
      assert.equal(plan.action, 'locked', JSON.stringify(opts));
      assert.equal(plan.id, ID);
      assert.equal(plan.referenceCode, 'REQ-77');
    }
  }
});

test('قفل 409 يبقى بعد «إعادة التحميل»، والمسح الصريح وحده يسمح بمفتاح جديد', () => {
  const s = memoryStorage();
  savePendingSubmission(s, pendingAfterResult({ id: ID, lang: 'en', fingerprints: [] }, fpA,
    { ok: false, reason: 'conflict', referenceCode: '' }));
  const reloaded = loadPendingSubmission(s);
  assert.equal(reloaded.locked, true);
  assert.equal(planSubmissionAttempt(reloaded, fpA).action, 'locked');
  // سجل قديم بلا locked يبقى غير مقفل (توافق)
  s.setItem(PENDING_KEY, JSON.stringify({ id: ID, lang: 'ar', fingerprints: [fpA] }));
  assert.equal(loadPendingSubmission(s).locked, false);
  clearPendingSubmission(s);
  const fresh = planSubmissionAttempt(loadPendingSubmission(s), fpA, { newId: () => 'ab'.repeat(16) });
  assert.equal(fresh.id, 'ab'.repeat(16));
});

test('رقم الطلب في القفل يُقصّ ويُنظّف ولا يكسر القراءة', () => {
  const s = memoryStorage();
  savePendingSubmission(s, { id: ID, fingerprints: [fpA], locked: true, referenceCode: `  ${'R'.repeat(200)} ` });
  assert.equal(loadPendingSubmission(s).referenceCode.length, 64);
  s.setItem(PENDING_KEY, JSON.stringify({ id: ID, fingerprints: [fpA], locked: true, referenceCode: { x: 1 } }));
  assert.equal(loadPendingSubmission(s).referenceCode, '');
});

test('pendingAfterResult: نجاح يمسح، غير مؤكد و409 يُبقيان، الفشل المؤكد لا يمحو محاولة سابقة غير مؤكدة', () => {
  const fresh = { id: ID, lang: 'ar', fingerprints: [] };
  assert.equal(pendingAfterResult(fresh, fpA, { ok: true }), null);
  assert.deepEqual(pendingAfterResult(fresh, fpA, { ok: false, uncertain: true }).fingerprints, [fpA]);
  assert.deepEqual(pendingAfterResult(fresh, fpA, { ok: false, reason: 'conflict', uncertain: false }).fingerprints, [fpA]);
  assert.equal(pendingAfterResult(fresh, fpA, { ok: false, reason: 'conflict', uncertain: false }).locked, true);
  assert.equal(pendingAfterResult(fresh, fpA, { ok: false, reason: 'validation', uncertain: false }), null);

  const carried = { id: ID, lang: 'ar', fingerprints: [fpA] };
  assert.deepEqual(pendingAfterResult(carried, fpB, { ok: false, reason: 'validation', uncertain: false }).fingerprints, [fpA]);
  for (const reason of ['closed', 'rate_limited', 'rejected', 'not_configured']) {
    const kept = pendingAfterResult(carried, fpA, { ok: false, reason, uncertain: false });
    assert.equal(kept.id, ID, reason);
    assert.deepEqual(kept.fingerprints, [fpA], reason);
    assert.equal(kept.locked, false, reason);
  }
  assert.deepEqual(pendingAfterResult(carried, fpB, { ok: false, reason: 'network', uncertain: true }).fingerprints, [fpA, fpB]);
  assert.equal(pendingAfterResult(carried, fpB, { ok: true }), null);
});

test('سجل معلّق تالف أو بمفتاح بصيغة غير صالحة يُتجاهل', () => {
  const s = memoryStorage();
  s.setItem(PENDING_KEY, JSON.stringify({ id: 'abc', fingerprints: [fpA] }));
  assert.equal(loadPendingSubmission(s), null);
  s.setItem(PENDING_KEY, JSON.stringify({ id: ID, fingerprints: ['<script>'] }));
  assert.equal(loadPendingSubmission(s), null);
  s.setItem(PENDING_KEY, '{bad');
  assert.equal(loadPendingSubmission(s), null);
});

// ═════════════ تكامل مع الإرسال ═════════════

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

test('تكامل: انقطاع ثم «تحديث» ثم إعادة الإجابات نفسها → المفتاح نفسه في الجذر وmeta، والطابع الزمني وحده يختلف', async () => {
  const s = memoryStorage();
  const bodies = [];
  let n = 0;
  const fetchImpl = async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    n += 1;
    if (n === 1) throw new TypeError('offline');
    return jsonResponse(201, { ok: true, reference_code: 'REQ-1' });
  };

  async function attemptOnce(submittedAt) {
    const prior = loadPendingSubmission(s);
    const lang = prior?.lang || 'ar';
    const payload = payloadFor(answers, { lang, submittedAt });
    const fp = payloadFingerprint(payload);
    const plan = planSubmissionAttempt(prior, fp);
    assert.equal(plan.action, 'send');
    payload.clientSubmissionId = plan.id;
    payload.meta.clientSubmissionId = plan.id;
    savePendingSubmission(s, { id: plan.id, lang, fingerprints: [...new Set([...plan.fingerprints, fp])] });
    const r = await submitRegistration(payload, { apiBase: 'https://admin.example.test/api', fetchImpl });
    savePendingSubmission(s, pendingAfterResult({ ...plan, lang }, fp, r));
    return r;
  }

  const r1 = await attemptOnce('2026-12-17T10:00:00Z');
  assert.equal(r1.uncertain, true);
  assert.ok(s.getItem(PENDING_KEY), 'المفتاح محفوظ بعد النتيجة غير المؤكدة');
  const r2 = await attemptOnce('2026-12-17T10:05:00Z');
  assert.equal(r2.ok, true);
  assert.equal(s.getItem(PENDING_KEY), null, 'النجاح المؤكد يمسح السجل');

  assert.equal(bodies[0].clientSubmissionId, bodies[1].clientSubmissionId);
  assert.equal(bodies[0].meta.clientSubmissionId, bodies[0].clientSubmissionId);
  assert.ok(isValidSubmissionId(bodies[0].clientSubmissionId));
  assert.notEqual(bodies[0].meta.submittedAt, bodies[1].meta.submittedAt);
  const strip = (b) => { const c = structuredClone(b); delete c.meta.submittedAt; return c; };
  assert.deepEqual(strip(bodies[0]), strip(bodies[1]));
});

// ═════════════ سيناريوهات QA: 409 بعد تغيّر بايتات الصور، و403/429 بعد استجابة ضائعة ═════════════

function headerResponse(status, body, headers = {}) {
  const map = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return { ok: status >= 200 && status < 300, status, json: async () => body, headers: { get: (k) => map.get(k.toLowerCase()) ?? null } };
}

/** محاكاة دورة الواجهة: قراءة السجل، الخطة، حفظ قبل الإرسال، الإرسال، حفظ بعد النتيجة. */
function makeClient(s, fetchImpl) {
  const ids = [];
  return {
    ids,
    async attempt(values, { confirmedChange = false, submittedAt } = {}) {
      const prior = loadPendingSubmission(s);
      const lang = prior?.lang || 'ar';
      const payload = payloadFor(values, { lang, submittedAt });
      const fp = payloadFingerprint(payload);
      const plan = planSubmissionAttempt(prior, fp, { confirmedChange });
      if (plan.action !== 'send') return { action: plan.action, plan };
      payload.clientSubmissionId = plan.id;
      payload.meta.clientSubmissionId = plan.id;
      ids.push(plan.id);
      savePendingSubmission(s, { id: plan.id, lang, fingerprints: [...new Set([...plan.fingerprints, fp])] });
      const r = await submitRegistration(payload, { apiBase: 'https://admin.example.test/api', fetchImpl });
      savePendingSubmission(s, pendingAfterResult({ ...plan, lang }, fp, r));
      return { action: 'sent', result: r, plan };
    },
  };
}

test('QA: إعادة اختيار صورة ببايتات مختلفة (الاسم والحجم نفسهما) → المفتاح نفسه، 409 → قفل دائم بلا مفتاح جديد', async () => {
  const s = memoryStorage();
  const bodies = [];
  let n = 0;
  const fetchImpl = async (_u, init) => {
    bodies.push(JSON.parse(init.body));
    n += 1;
    if (n === 1) throw new TypeError('response lost');
    return jsonResponse(409, { ok: false, message: 'conflict', reference_code: 'REQ-9' });
  };
  const client = makeClient(s, fetchImpl);
  const r1 = await client.attempt(answers);
  assert.equal(r1.result.uncertain, true);
  // «تحديث» ثم إعادة اختيار الصورة: بايتات مختلفة بالاسم والحجم نفسيهما
  const reselected = { ...answers, priorSamples: [{ name: 'a.jpg', size: 1200, dataUrl: 'data:image/jpeg;base64,ZZZZ' }] };
  assert.equal((await client.attempt(reselected)).action, 'needsConfirm');
  assert.equal(bodies.length, 1);
  const r2 = await client.attempt(reselected, { confirmedChange: true });
  assert.equal(r2.result.reason, 'conflict');
  assert.equal(bodies[1].clientSubmissionId, bodies[0].clientSubmissionId, 'المفتاح نفسه');
  assert.equal(loadPendingSubmission(s).locked, true);
  assert.equal(loadPendingSubmission(s).referenceCode, 'REQ-9');
  // أي محاولة لاحقة — بالإجابات نفسها أو معدّلة، مؤكدة أو لا — لا ترسل شيئًا
  for (const v of [answers, reselected, { ...answers, plan: 'annual' }]) {
    for (const confirmedChange of [false, true]) {
      const r = await client.attempt(v, { confirmedChange });
      assert.equal(r.action, 'locked');
    }
  }
  assert.equal(bodies.length, 2, 'لا إرسال بعد القفل');
  assert.equal(new Set(client.ids).size, 1, 'لم يُولَّد مفتاح جديد قط');
});

test('QA: تعديل مؤكد بعد استجابة ضائعة → 409 → قفل؛ المسح الصريح وحده يبدأ طلبًا جديدًا', async () => {
  const s = memoryStorage();
  let n = 0;
  const fetchImpl = async () => {
    n += 1;
    if (n === 1) throw new TypeError('lost');
    if (n === 2) return jsonResponse(409, { ok: false });
    return jsonResponse(201, { ok: true, reference_code: 'REQ-NEW' });
  };
  const client = makeClient(s, fetchImpl);
  await client.attempt(answers);
  const changed = { ...answers, plan: 'annual' };
  assert.equal((await client.attempt(changed)).action, 'needsConfirm');
  assert.equal((await client.attempt(changed, { confirmedChange: true })).result.reason, 'conflict');
  assert.equal((await client.attempt(changed, { confirmedChange: true })).action, 'locked');
  clearDraft(s);
  clearPendingSubmission(s);
  const fresh = await client.attempt(changed);
  assert.equal(fresh.result.ok, true);
  assert.notEqual(client.ids[2], client.ids[0]);
});

test('QA: استجابة ضائعة ثم 403 → يبقى المفتاح المعلّق، والإعادة اللاحقة بالمفتاح نفسه', async () => {
  const s = memoryStorage();
  const bodies = [];
  const replies = [
    () => { throw new TypeError('lost'); },
    () => jsonResponse(403, { ok: false, message: 'closed' }),
    () => jsonResponse(200, { ok: true, reference_code: 'REQ-1' }),
  ];
  const fetchImpl = async (_u, init) => { bodies.push(JSON.parse(init.body)); return replies[bodies.length - 1](); };
  const client = makeClient(s, fetchImpl);
  await client.attempt(answers);
  const r2 = await client.attempt(answers);
  assert.equal(r2.result.reason, 'closed');
  assert.equal(loadPendingSubmission(s).id, bodies[0].clientSubmissionId, 'المفتاح لم يضع بعد 403');
  const r3 = await client.attempt(answers);
  assert.equal(r3.result.ok, true);
  assert.equal(new Set(bodies.map((b) => b.clientSubmissionId)).size, 1);
  assert.equal(loadPendingSubmission(s), null);
});

test('QA: استجابة ضائعة ثم 429 مع Retry-After → يبقى المفتاح وتُعاد مهلة الخادم دون إعادة تلقائية', async () => {
  const s = memoryStorage();
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) throw new TypeError('lost');
    return headerResponse(429, { message: 'Too Many Attempts.' }, { 'Retry-After': '120' });
  };
  const client = makeClient(s, fetchImpl);
  await client.attempt(answers);
  const id = loadPendingSubmission(s).id;
  const r = await client.attempt(answers);
  assert.equal(r.result.reason, 'rate_limited');
  assert.equal(r.result.retryAfterSec, 120);
  assert.equal(calls, 2, 'لا إعادة تلقائية');
  assert.equal(loadPendingSubmission(s).id, id);
  // تعديل مؤكد ثم 429 أيضًا: المفتاح نفسه يبقى (البصمة المرفوضة وحدها لا تُضاف)
  const r3 = await client.attempt({ ...answers, plan: 'annual' }, { confirmedChange: true });
  assert.equal(r3.result.reason, 'rate_limited');
  assert.equal(loadPendingSubmission(s).id, id);
  assert.deepEqual(loadPendingSubmission(s).fingerprints, [payloadFingerprint(payloadFor(answers))]);
});

test('parseRetryAfter: ثوانٍ أو تاريخ HTTP، وافتراضي دقيقة، وحدّ أعلى ساعة', () => {
  const now = Date.parse('2026-12-17T10:00:00Z');
  assert.equal(parseRetryAfter('30', now), 30);
  assert.equal(parseRetryAfter(null, now), DEFAULT_RETRY_AFTER_SEC);
  assert.equal(parseRetryAfter('abc', now), DEFAULT_RETRY_AFTER_SEC);
  assert.equal(parseRetryAfter('0', now), DEFAULT_RETRY_AFTER_SEC);
  assert.equal(parseRetryAfter('99999', now), 3600);
  assert.equal(parseRetryAfter('Thu, 17 Dec 2026 10:01:30 GMT', now), 90);
  assert.equal(parseRetryAfter('Thu, 17 Dec 2026 09:00:00 GMT', now), DEFAULT_RETRY_AFTER_SEC);
});
