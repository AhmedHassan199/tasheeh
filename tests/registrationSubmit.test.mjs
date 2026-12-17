// WEB-REG-FIX — اختبارات إرسال الاستمارة بسياسة fail-closed.
// تشغيل: npm test  (node --test، بلا أي اعتماد إضافي ولا شبكة حقيقية)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  submitRegistration,
  submitAndSettle,
  failureMessageKey,
  createSubmissionId,
} from '../src/lib/registrationSubmit.js';
import { registrationTargetError, assertRegistrationTarget } from '../scripts/registration-target.mjs';

const API = 'https://admin.example.test/api';
const LEGACY = 'https://script.example.test/exec';
const payload = { name: 'طالب تجريبي', email: 'test@example.test', meta: { clientSubmissionId: 'abc' } };

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new SyntaxError('no json');
      return body;
    },
  };
}

function mockFetch(responder) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return responder(url, init);
  };
  fn.calls = calls;
  return fn;
}

// يحاكي سلوك الواجهة: المسودة تُمسح والحالة done فقط في onSuccess.
async function simulateForm(fetchImpl, config = { apiBase: API }) {
  const state = { draftCleared: false, status: 'submitting', failure: null };
  await submitAndSettle(payload, { ...config, fetchImpl }, {
    onSuccess: () => { state.draftCleared = true; state.status = 'done'; },
    onFailure: (r) => { state.failure = r; state.status = 'error'; },
  });
  return state;
}

test('201 + ok:true → نجاح ورقم مرجعي، والمسودة تُمسح', async () => {
  const f = mockFetch(() => jsonResponse(201, { ok: true, lead_id: 7, reference_code: 'REQ-2026-0007' }));
  const r = await submitRegistration(payload, { apiBase: API, fetchImpl: f });
  assert.deepEqual(r, { ok: true, referenceCode: 'REQ-2026-0007' });
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].url, `${API}/leads`);
  assert.equal(f.calls[0].init.method, 'POST');
  assert.equal(f.calls[0].init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(f.calls[0].init.body), payload);

  const s = await simulateForm(f);
  assert.equal(s.status, 'done');
  assert.equal(s.draftCleared, true);
});

test('200 مع ok:true بلا رقم مرجعي (مثل مصيدة الروبوت) → نجاح برقم فارغ', async () => {
  const f = mockFetch(() => jsonResponse(201, { ok: true, message: 'x' }));
  assert.deepEqual(await submitRegistration(payload, { apiBase: API, fetchImpl: f }), { ok: true, referenceCode: '' });
});

for (const [label, responder, reason, uncertain] of [
  ['422 تحقق', () => jsonResponse(422, { message: 'invalid', errors: { phone: ['صيغة الهاتف غير صالحة'], country: ['دولة غير معتمدة'] } }), 'validation', false],
  ['403 تسجيل متوقف', () => jsonResponse(403, { ok: false, message: 'متوقف' }), 'closed', false],
  ['429 حدّ المحاولات', () => jsonResponse(429, undefined), 'rate_limited', false],
  ['500 خطأ خادم', () => jsonResponse(500, { message: 'Server Error' }), 'server', true],
  ['502 صفحة HTML', () => jsonResponse(502, undefined), 'server', true],
  ['404 مسار خاطئ', () => jsonResponse(404, undefined), 'server', false],
  ['خطأ شبكة', () => { throw new TypeError('Failed to fetch'); }, 'network', true],
  ['200 بصفحة HTML (بروكسي خاطئ)', () => jsonResponse(200, undefined), 'invalid_response', true],
  ['200 بجسم JSON بلا ok', () => jsonResponse(200, { data: {} }), 'invalid_response', true],
  ['200 بجسم ok:false', () => jsonResponse(200, { ok: false, error: 'x' }), 'rejected', false],
]) {
  test(`${label} → فشل (${reason}) والمسودة باقية ولا شاشة نجاح`, async () => {
    const f = mockFetch(responder);
    const r = await submitRegistration(payload, { apiBase: API, fetchImpl: f });
    assert.equal(r.ok, false);
    assert.equal(r.reason, reason);
    assert.equal(r.uncertain, uncertain);

    const s = await simulateForm(mockFetch(responder));
    assert.equal(s.status, 'error');
    assert.equal(s.draftCleared, false);
  });
}

test('422 يعرض رسائل الحقول من الخادم (حد أقصى 5 بلا تكرار)', async () => {
  const errors = { a: ['م1', 'م1'], b: ['م2'], c: 'م3', d: ['م4', 'م5', 'م6'], e: [42] };
  const f = mockFetch(() => jsonResponse(422, { errors }));
  const r = await submitRegistration(payload, { apiBase: API, fetchImpl: f });
  assert.deepEqual(r.messages, ['م1', 'م2', 'م3', 'م4', 'م5']);
});

test('غياب الوجهتين → not_configured بلا أي نداء شبكة ولا نجاح وهمي', async () => {
  const f = mockFetch(() => jsonResponse(201, { ok: true }));
  const r = await submitRegistration(payload, { apiBase: '', legacyEndpoint: '', fetchImpl: f });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'not_configured');
  assert.equal(f.calls.length, 0);
  const s = await simulateForm(f, { apiBase: '', legacyEndpoint: '' });
  assert.equal(s.status, 'error');
  assert.equal(s.draftCleared, false);
});

test('المهلة → timeout غير مؤكد، والنداء يُلغى', async () => {
  let aborted = false;
  const f = mockFetch((_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => { aborted = true; reject(new Error('AbortError')); });
  }));
  const r = await submitRegistration(payload, { apiBase: API, fetchImpl: f, timeoutMs: 20 });
  assert.equal(r.reason, 'timeout');
  assert.equal(r.uncertain, true);
  assert.equal(aborted, true);
});

test('Apps Script: يُستخدم فقط عند غياب API، ويُشترط ok:true', async () => {
  const okF = mockFetch(() => jsonResponse(200, { ok: true }));
  const r1 = await submitRegistration(payload, { apiBase: '', legacyEndpoint: LEGACY, fetchImpl: okF });
  assert.deepEqual(r1, { ok: true, referenceCode: '' });
  assert.equal(okF.calls[0].url, LEGACY);
  assert.equal(okF.calls[0].init.headers['Content-Type'], 'text/plain;charset=utf-8');

  // الخلل القديم: لم يكن يُفحص res.ok في هذا الفرع.
  const r2 = await submitRegistration(payload, { legacyEndpoint: LEGACY, fetchImpl: mockFetch(() => jsonResponse(500, undefined)) });
  assert.equal(r2.ok, false);
  const r3 = await submitRegistration(payload, { legacyEndpoint: LEGACY, fetchImpl: mockFetch(() => jsonResponse(200, { ok: false, error: 'boom' })) });
  assert.equal(r3.reason, 'rejected');

  const both = mockFetch(() => jsonResponse(201, { ok: true, reference_code: 'R' }));
  await submitRegistration(payload, { apiBase: API, legacyEndpoint: LEGACY, fetchImpl: both });
  assert.equal(both.calls.length, 1);
  assert.equal(both.calls[0].url, `${API}/leads`);
});

test('خطأ غير متوقع داخل الإرسال لا يتحول إلى نجاح', async () => {
  const state = { done: false, failed: false };
  await submitAndSettle(payload, { apiBase: API, fetchImpl: 'not-a-function' }, {
    onSuccess: () => { state.done = true; },
    onFailure: () => { state.failed = true; },
  });
  assert.deepEqual(state, { done: false, failed: true });
});

test('إعادة المحاولة بعد فشل تُرسل نفس clientSubmissionId ثم تنجح', async () => {
  let n = 0;
  const f = mockFetch(() => (++n === 1 ? Promise.reject(new TypeError('offline')) : jsonResponse(201, { ok: true, reference_code: 'R1' })));
  const first = await submitRegistration(payload, { apiBase: API, fetchImpl: f });
  assert.equal(first.ok, false);
  const second = await submitRegistration(payload, { apiBase: API, fetchImpl: f });
  assert.equal(second.ok, true);
  const ids = f.calls.map((c) => JSON.parse(c.init.body).meta.clientSubmissionId);
  assert.deepEqual(ids, ['abc', 'abc']);
});

test('409 (المفتاح نفسه بحمولة مختلفة) → conflict صريح غير «غير مؤكد»، والمسودة باقية', async () => {
  const f = mockFetch(() => jsonResponse(409, {
    ok: false,
    message: 'clientSubmissionId already used with a different payload',
    reference_code: 'REQ-2026-0042',
  }));
  const r = await submitRegistration(payload, { apiBase: API, fetchImpl: f });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'conflict');
  assert.equal(r.status, 409);
  assert.equal(r.uncertain, false);
  assert.equal(r.referenceCode, 'REQ-2026-0042');
  assert.equal(failureMessageKey(r), 'register.errors.submitConflict');
  const s = await simulateForm(f);
  assert.equal(s.status, 'error');
  assert.equal(s.draftCleared, false);
});

test('409 بلا JSON → conflict بلا رقم مرجعي', async () => {
  const f = mockFetch(() => jsonResponse(409, undefined));
  const r = await submitRegistration(payload, { apiBase: API, fetchImpl: f });
  assert.equal(r.reason, 'conflict');
  assert.equal('referenceCode' in r, false);
});

test('clientSubmissionId في جذر الطلب يُرسل كما هو دون تعديل', async () => {
  const f = mockFetch(() => jsonResponse(201, { ok: true, reference_code: 'R' }));
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  await submitRegistration({ ...payload, clientSubmissionId: id, meta: { clientSubmissionId: id } }, { apiBase: API, fetchImpl: f });
  const sent = JSON.parse(f.calls[0].init.body);
  assert.equal(sent.clientSubmissionId, id);
  assert.equal(sent.meta.clientSubmissionId, id);
});

test('failureMessageKey يربط كل سبب برسالة', () => {
  assert.equal(failureMessageKey({ reason: 'not_configured' }), 'register.errors.submitNotConfigured');
  assert.equal(failureMessageKey({ reason: 'validation' }), 'register.errors.submitValidation');
  assert.equal(failureMessageKey({ reason: 'rate_limited' }), 'register.errors.submitRateLimited');
  assert.equal(failureMessageKey({ reason: 'closed' }), 'register.errors.submitClosed');
  assert.equal(failureMessageKey({ reason: 'network', uncertain: true }), 'register.errors.submitNetwork');
  assert.equal(failureMessageKey({ reason: 'timeout', uncertain: true }), 'register.errors.submitUncertain');
  assert.equal(failureMessageKey({ reason: 'server', uncertain: true }), 'register.errors.submitUncertain');
  assert.equal(failureMessageKey({ reason: 'server', uncertain: false }), 'register.errors.submitFailed');
  assert.equal(failureMessageKey(null), 'register.errors.submitFailed');
});

test('كل مفاتيح الرسائل موجودة في ar.json وen.json', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const lang of ['ar', 'en']) {
    const data = JSON.parse(await readFile(new URL(`../src/i18n/locales/${lang}.json`, import.meta.url), 'utf8'));
    // أُزيل خيار «طلب جديد منفصل» بعد 409، ولا يُعرض نصه في أي من اللغتين.
    assert.equal('sendAsNew' in data.register.draft, false, `${lang}: sendAsNew removed`);
    assert.doesNotMatch(data.register.errors.submitConflict, /new request|طلبًا جديدًا منفصلًا/);
    assert.match(data.register.draft.retryIn, /\{\{seconds\}\}/);
    for (const key of ['submitFailed', 'submitNotConfigured', 'submitNetwork', 'submitUncertain', 'submitValidation', 'submitRateLimited', 'submitClosed', 'submitConflict']) {
      assert.equal(typeof data.register.errors[key], 'string', `${lang}: ${key}`);
    }
    for (const key of ['restored', 'dismiss', 'reselectSamples', 'goToSamples', 'pendingUncertain', 'storageFailed',
      'privacyNote', 'discard', 'discardConfirm', 'discardYes', 'cancel', 'changedAfterUncertain', 'sendUpdated',
      'conflictReference', 'expired', 'pendingKept', 'retryIn', 'conflictLocked', 'conflictContact',
      'contactEmail', 'contactWhatsapp']) {
      assert.equal(typeof data.register.draft?.[key], 'string', `${lang}: draft.${key}`);
    }
  }
});

test('createSubmissionId عشوائي ولا يتكرر', () => {
  const a = createSubmissionId();
  const b = createSubmissionId();
  assert.ok(a && b && a !== b);
  assert.ok(createSubmissionId({ getRandomValues: (arr) => arr.fill(1) }).length === 32);
  assert.ok(/^([0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/.test(createSubmissionId(null)));
});

test('حارس البناء: يفشل عند غياب الوجهتين أو غياب https', () => {
  assert.match(registrationTargetError({}), /لا توجد وجهة/);
  assert.match(registrationTargetError({ VITE_API_BASE: '  ' }), /لا توجد وجهة/);
  assert.match(registrationTargetError({ VITE_API_BASE: 'http://x/api' }), /https/);
  assert.equal(registrationTargetError({ VITE_API_BASE: API }), null);
  assert.equal(registrationTargetError({ VITE_REGISTRATION_ENDPOINT: LEGACY }), null);
  assert.throws(() => assertRegistrationTarget({}));
});
