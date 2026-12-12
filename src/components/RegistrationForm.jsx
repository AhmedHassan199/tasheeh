import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight, ArrowLeft, Check, Loader2, User, Mail,
  Globe, Sparkles, Mic, Video, Zap, Sprout, AlertTriangle,
  Heart, Award, BookOpen, Pen, Palette, Flag, Share2,
  Lightbulb, Upload, X, Calendar, ChevronDown, Clock, Hash,
} from 'lucide-react';
import { ARAB_COUNTRIES, REST_COUNTRIES, findCountry } from '../data/countries.js';
import {
  FUNNEL_GOALS,
  PRIOR_EXPERIENCE_LEVELS,
  REFERRAL_SOURCES,
  REGISTRATION_PLANS,
  recommendTrackFor,
  resolveActiveTracks,
  visibleScriptsFor,
} from '../lib/registrationRules.js';
import { Ornament } from './Ornament.jsx';
import { RichText } from './RichText.jsx';
import { PhoneField, normalizePhoneE164, toLatinDigits } from './PhoneField.jsx';
import { api, apiEnabled } from '../lib/api.js';
import { useApiData } from '../hooks/useApiData.js';

const LEGACY_ENDPOINT = import.meta.env.VITE_REGISTRATION_ENDPOINT || '';
const DRAFT_KEY = 'tasheeh_reg_draft_v2';
const STEPS = ['profile', 'scripts', 'trackPlan', 'samples', 'info', 'review'];

const TRACK_ICONS = {
  recorded: Mic,
  live: Video,
  intensive: Zap,
  foundation: Sprout,
};

const GOAL_ICONS = {
  hobby: Heart,
  intensive: Zap,
  scratch: Sprout,
  master: Award,
};

const EXP_ICONS = {
  academic: BookOpen,
  self: Palette,
  scratch: Sprout,
};

const computeAge = (birthYear) => {
  const y = parseInt(toLatinDigits(birthYear), 10);
  if (!y) return null;
  const age = new Date().getFullYear() - y;
  return age > 0 && age < 130 ? age : null;
};

const initialValues = {
  filter: '',           // 'art' | 'regular' — no hardcoded default
  goal: '',             // hobby | intensive | scratch | master
  priorExperience: '',  // academic | self | scratch
  track: '',            // recorded | live | intensive | foundation (from active API tracks)
  trackTouched: false,
  scripts: [],          // single selected script id
  plan: '',             // monthly | bimonthly | quarterly | biannual | annual
  path: 'B',            // optional commitment level kept for API compatibility
  priorSamples: [],     // [{ name, size, dataUrl }]
  name: '',
  email: '',
  phoneCode: '+20',
  phoneNumber: '',
  nationality: '',      // ISO2
  country: '',          // ISO2 residence country
  birthYear: '',
  referralSource: '',   // facebook | instagram | youtube | tiktok | friend | google | other
};

function loadDraft() {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      values: { ...initialValues, ...(parsed.values || {}) },
      stepIdx: Number.isInteger(parsed.stepIdx)
        ? Math.max(0, Math.min(STEPS.length - 1, parsed.stepIdx))
        : 0,
    };
  } catch {
    return null;
  }
}

function saveDraft(values, stepIdx) {
  try {
    // لا نحفظ روابط أو بيانات صور النماذج في التخزين المحلي (ج05-12)
    const sanitized = { ...values, priorSamples: [] };
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ values: sanitized, stepIdx }));
  } catch {
    // Ignore storage failures in restricted browsers
  }
}

function clearDraft() {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
}

/**
 * Compress an uploaded image client-side so thumbnail previews and API
 * payloads remain responsive across mobile connections.
 */
async function compressImageFile(file) {
  const rawDataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('read-failed'));
    reader.readAsDataURL(file);
  });

  if (typeof rawDataUrl !== 'string' || !rawDataUrl.startsWith('data:image/')) {
    return { name: file.name, size: file.size, dataUrl: rawDataUrl };
  }

  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('img-decode-failed'));
      el.src = rawDataUrl;
    });

    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 800) * scale));
    const height = Math.max(1, Math.round((img.height || 800) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { name: file.name, size: file.size, dataUrl: rawDataUrl };

    ctx.drawImage(img, 0, 0, width, height);
    const compressedUrl = canvas.toDataURL('image/jpeg', 0.78);
    return {
      name: file.name,
      size: Math.round((compressedUrl.length * 3) / 4),
      dataUrl: compressedUrl.length < rawDataUrl.length ? compressedUrl : rawDataUrl,
    };
  } catch {
    return { name: file.name, size: file.size, dataUrl: rawDataUrl };
  }
}

export const RegistrationForm = forwardRef(function RegistrationForm(_props, ref) {
  const { t, i18n } = useTranslation();
  const initialDraft = useMemo(() => loadDraft(), []);
  const [values, setValues] = useState(() => initialDraft?.values || initialValues);
  const [stepIdx, setStepIdx] = useState(() => initialDraft?.stepIdx || 0);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | submitting | done | error
  const [submissionMeta, setSubmissionMeta] = useState({ referenceCode: '' });

  const { data: scriptsPayload } = useApiData(api.scripts, null);
  const { data: servicesPayload } = useApiData(api.services, null);

  const activeTracks = useMemo(
    () => resolveActiveTracks(scriptsPayload, servicesPayload),
    [scriptsPayload, servicesPayload],
  );

  const recommendedTrack = useMemo(
    () => recommendTrackFor(values.filter, values.goal, values.priorExperience, activeTracks),
    [values.filter, values.goal, values.priorExperience, activeTracks],
  );

  const scriptCatalog = useMemo(
    () => visibleScriptsFor(values.track, scriptsPayload),
    [values.track, scriptsPayload],
  );

  // Sync draft automatically whenever form values or active step change, and clear on tab close
  useEffect(() => {
    if (status === 'done') return;
    saveDraft(values, stepIdx);
  }, [values, stepIdx, status]);

  useEffect(() => {
    const handleLeave = () => clearDraft();
    window.addEventListener('beforeunload', handleLeave);
    window.addEventListener('pagehide', handleLeave);
    return () => {
      window.removeEventListener('beforeunload', handleLeave);
      window.removeEventListener('pagehide', handleLeave);
    };
  }, []);

  // Keep selected track valid if admin deactivated a track dynamically
  useEffect(() => {
    if (!activeTracks.length) return;
    if (values.track && !activeTracks.some((tr) => tr.code === values.track)) {
      setValues((v) => ({ ...v, track: recommendedTrack || activeTracks[0].code, trackTouched: false }));
    } else if (!values.track && recommendedTrack && (values.filter || values.goal || values.priorExperience)) {
      setValues((v) => ({ ...v, track: recommendedTrack }));
    }
  }, [activeTracks, recommendedTrack, values.track, values.filter, values.goal, values.priorExperience]);

  // Clear selected script if admin disabled it in registration
  useEffect(() => {
    if (!values.scripts.length) return;
    const currentId = values.scripts[0];
    const match = scriptCatalog.find((s) => s.id === currentId);
    if (match && !match.selectable) {
      setValues((v) => ({ ...v, scripts: [] }));
    }
  }, [scriptCatalog, values.scripts]);

  const currentStep = STEPS[stepIdx] || 'profile';
  const totalSteps = STEPS.length;

  useImperativeHandle(ref, () => ({
    presetTeacher(_teacherId) {
      // لم يعد يوجد اختيار للمعلم في الاستمارة — تُدار عملية التوزيع من الإدارة.
      setStepIdx(0);
    },
    presetService(serviceId) {
      const exists = activeTracks.some((tr) => tr.code === serviceId);
      setValues((v) => ({
        ...v,
        track: exists ? serviceId : (recommendedTrack || v.track),
        trackTouched: exists,
      }));
      setStepIdx(0);
    },
  }));

  const update = (patch) => setValues((v) => {
    const next = { ...v, ...patch };
    if (('filter' in patch || 'goal' in patch || 'priorExperience' in patch) && !next.trackTouched) {
      next.track = recommendTrackFor(next.filter, next.goal, next.priorExperience, activeTracks);
    }
    return next;
  });

  const firstRenderRef = useRef(true);
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('register')?.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'start',
    });
  }, [stepIdx]);

  useEffect(() => {
    const onPop = (e) => {
      const target = e.state?.tasheehStep;
      if (typeof target === 'number' && target >= 0 && target < STEPS.length) {
        setErrors({});
        setStepIdx(target);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  function next() {
    const errs = validateStep(currentStep, values, t);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setStepIdx((i) => {
      const nextIdx = Math.min(STEPS.length - 1, i + 1);
      if (nextIdx !== i) {
        if (i === 0 && !window.history.state?.tasheehStep) {
          window.history.replaceState({ tasheehStep: 0 }, '');
        }
        window.history.pushState({ tasheehStep: nextIdx }, '');
      }
      return nextIdx;
    });
  }

  function back() {
    setErrors({});
    if (window.history.state?.tasheehStep > 0) {
      window.history.back();
      return;
    }
    setStepIdx((i) => Math.max(0, i - 1));
  }

  function reset() {
    clearDraft();
    setValues(initialValues);
    setStepIdx(0);
    setErrors({});
    setSubmissionMeta({ referenceCode: '' });
    setStatus('idle');
  }

  async function submit() {
    const errs = validateStep('info', values, t);
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setStatus('submitting');
    const residenceObj = findCountry(values.country);
    const nationalityObj = findCountry(values.nationality);
    const normalizedPhone = normalizePhoneE164(values.phoneCode, values.phoneNumber);
    const isAr = (i18n.language || 'ar').startsWith('ar');

    const countryName = residenceObj ? (isAr ? residenceObj.ar : residenceObj.en) : values.country;
    const nationalityName = nationalityObj ? (isAr ? nationalityObj.ar : nationalityObj.en) : values.nationality;

    const apiPayload = {
      name: values.name.trim(),
      email: values.email.trim(),
      phone: normalizedPhone || `${values.phoneCode}${toLatinDigits(values.phoneNumber).replace(/\D+/g, '')}`,
      country: values.country,
      nationality: values.nationality,
      referral_source: values.referralSource,
      prior_experience: values.priorExperience,
      lang: document.documentElement.lang || 'ar',
      filter: values.filter,
      goal: values.goal,
      track: values.track,
      path: values.path || 'B',
      scripts: values.scripts,
      plan: values.plan,
      website: '',
      age: computeAge(values.birthYear),
      meta: {
        priorExperience: values.priorExperience,
        priorSamples: values.priorSamples.map((s) => ({ name: s.name, size: s.size, dataUrl: s.dataUrl })),
        nationalityCode: values.nationality,
        nationalityLabel: nationalityName,
        countryCode: values.country,
        countryLabel: countryName,
        referralSource: values.referralSource,
        birthYear: values.birthYear,
        submittedAt: new Date().toISOString(),
      },
    };

    try {
      if (apiEnabled()) {
        const result = await api.sendLead(apiPayload);
        if (!result || !result.ok) throw new Error('lead-failed');
        setSubmissionMeta({
          referenceCode: result.reference_code || '',
        });
      } else if (LEGACY_ENDPOINT) {
        await fetch(LEGACY_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(apiPayload),
        });
        setSubmissionMeta({
          referenceCode: '',
        });
      } else {
        await new Promise((r) => setTimeout(r, 700));
        setSubmissionMeta({
          referenceCode: '',
        });
      }
      clearDraft();
      setStatus('done');
    } catch {
      setStatus('error');
    }
  }

  const isAr = (i18n.language || 'ar').startsWith('ar');

  return (
    <section id="register" className="relative overflow-hidden section-y bg-paper-texture scroll-mt-24">
      <div aria-hidden className="absolute inset-0 -z-10 bg-radial-flame opacity-60" />

      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.7 }}
            className="lg:col-span-5"
          >
            <span className="eyebrow">{t('register.eyebrow')}</span>
            <h2 className="section-title mt-6 text-balance">
              <RichText text={t('register.title')} />
            </h2>
            <Ornament className="mt-6 h-3 w-44 text-flame-500/70" />
            <p className="mt-6 text-lg leading-relaxed text-ink-700/85 dark:text-ink-200/85">
              {t('register.subtitle')}
            </p>

            <ul className="mt-8 space-y-3">
              {['diverse', 'plans', 'masters', 'community'].map((k) => (
                <li
                  key={k}
                  className="flex items-start gap-3 rounded-2xl border border-ink-900/10 dark:border-ink-100/10 bg-paper/70 dark:bg-[#150B07]/70 px-4 py-3"
                >
                  <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-flame-500 text-white">
                    <Check size={14} />
                  </span>
                  <span className="text-ink-800 dark:text-ink-100">{t(`register.perks.${k}`)}</span>
                </li>
              ))}
            </ul>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.7, delay: 0.1 }}
            className="lg:col-span-7"
          >
            <div className="relative rounded-3xl sm:rounded-[32px] border border-ink-900/10 dark:border-ink-100/10 bg-paper/90 dark:bg-[#150B07]/85 p-5 sm:p-7 lg:p-9 shadow-soft backdrop-blur-md">
              <AnimatePresence mode="wait">
                {status === 'done' ? (
                  <Success
                    key="success"
                    values={values}
                    activeTracks={activeTracks}
                    referenceCode={submissionMeta.referenceCode}
                    reset={reset}
                  />
                ) : (
                  <motion.div
                    key={`step-${currentStep}`}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.3 }}
                  >
                    <div className="flex items-center gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-flame-500 text-white text-sm font-extrabold shadow-flame">
                        {stepIdx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold tracking-[0.14em] uppercase text-ink-500 dark:text-ink-300">
                          {t('register.step')} {stepIdx + 1} {t('register.of')} {totalSteps}
                        </p>
                        <p className="text-sm sm:text-base font-extrabold text-flame-600 dark:text-flame-400 leading-tight truncate">
                          {t(`register.steps.${currentStep}`)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-ink-900/10 dark:bg-ink-100/10">
                      <motion.span
                        className="block h-full bg-flame-500"
                        animate={{ width: `${((stepIdx + 1) / totalSteps) * 100}%` }}
                        transition={{ duration: 0.4 }}
                      />
                    </div>

                    <div className="mt-6 sm:mt-7 min-h-[260px]">
                      {currentStep === 'profile' && (
                        <StepProfile
                          values={values}
                          update={update}
                          recommendedTrack={recommendedTrack}
                          activeTracks={activeTracks}
                        />
                      )}
                      {currentStep === 'scripts' && (
                        <StepScripts
                          values={values}
                          update={update}
                          scriptCatalog={scriptCatalog}
                          error={errors.scripts}
                        />
                      )}
                      {currentStep === 'trackPlan' && (
                        <StepTrackPlan
                          values={values}
                          update={update}
                          activeTracks={activeTracks}
                          recommendedTrack={recommendedTrack}
                        />
                      )}
                      {currentStep === 'samples' && (
                        <StepUploadSamples
                          values={values}
                          update={update}
                          error={errors.priorSamples}
                        />
                      )}
                      {currentStep === 'info' && (
                        <StepInfo values={values} update={update} errors={errors} />
                      )}
                      {currentStep === 'review' && (
                        <StepReview values={values} activeTracks={activeTracks} />
                      )}
                    </div>

                    {status === 'error' && (
                      <div className="mt-4 flex items-center gap-2 rounded-xl border border-flame-500/40 bg-flame-500/10 px-4 py-3 text-flame-700 dark:text-flame-300">
                        <AlertTriangle size={16} />
                        {t('register.errors.submitFailed')}
                      </div>
                    )}

                    <div className="mt-8 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={back}
                        disabled={stepIdx === 0}
                        className="btn-ghost disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <ArrowRight size={16} className="rtl:hidden rotate-180" />
                        <ArrowLeft size={16} className="hidden rtl:inline" />
                        {t('common.back')}
                      </button>

                      {currentStep === 'review' ? (
                        <button
                          type="button"
                          onClick={submit}
                          disabled={status === 'submitting'}
                          className="btn-flame disabled:opacity-70"
                        >
                          {status === 'submitting' ? (
                            <>
                              <Loader2 size={16} className="animate-spin" />
                              {t('common.submitting')}
                            </>
                          ) : (
                            <>
                              <Sparkles size={16} />
                              {t('common.submit')}
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={next}
                          disabled={!canAdvance(currentStep, values)}
                          className="btn-flame disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {t('common.next')}
                          <ArrowLeft size={16} className="rtl:hidden" />
                          <ArrowRight size={16} className="hidden rtl:inline rotate-180" />
                        </button>
                      )}
                    </div>

                    <p className="mt-5 text-center text-xs text-ink-600/80 dark:text-ink-300/80">
                      {isAr ? (
                        <>
                          بإرسالك للنموذج، فإنك توافق على{' '}
                          <a
                            href="/privacy"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-flame-600 dark:text-flame-400 underline underline-offset-4 hover:text-flame-500"
                          >
                            سياسة الخصوصية
                          </a>{' '}
                          الخاصة بأكاديمية تصحيح.
                        </>
                      ) : (
                        <>
                          By submitting, you agree to Tasheeh Academy&apos;s{' '}
                          <a
                            href="/privacy"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-flame-600 dark:text-flame-400 underline underline-offset-4 hover:text-flame-500"
                          >
                            Privacy Policy
                          </a>
                          .
                        </>
                      )}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
});

// ═════════════ validation helpers ═════════════
function canAdvance(step, v) {
  switch (step) {
    case 'profile':
      return !!v.filter && !!v.goal && !!v.priorExperience;
    case 'scripts':
      return v.scripts.length === 1;
    case 'trackPlan':
      return !!v.track && !!v.plan;
    case 'samples':
      return v.priorSamples.length > 0;
    case 'info':
      return !!(
        v.name &&
        v.email &&
        v.phoneNumber &&
        v.nationality &&
        v.country &&
        v.birthYear &&
        v.referralSource
      );
    case 'review':
      return true;
    default:
      return false;
  }
}

function validateStep(step, v, t) {
  const e = {};
  if (step === 'scripts' && v.scripts.length === 0) {
    e.scripts = t('register.errors.scriptsRequired');
  }
  if (step === 'samples' && v.priorSamples.length === 0) {
    e.priorSamples = t('register.errors.samplesRequired');
  }
  if (step === 'info') {
    if (!v.name || v.name.trim().length < 3) e.name = t('register.errors.name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((v.email || '').trim())) e.email = t('register.errors.email');
    const normalized = normalizePhoneE164(v.phoneCode, v.phoneNumber);
    if (!normalized || normalized.length < 8) e.phone = t('register.errors.phone');
    if (!v.nationality) e.nationality = t('register.errors.nationality');
    if (!v.country) e.country = t('register.errors.country');
    if (!v.birthYear) e.birth = t('register.errors.birth');
    if (!v.referralSource) e.referralSource = t('register.errors.referralSource');
  }
  return e;
}

// ═════════════ reusable UI primitives ═════════════
function ChoiceCard({ icon: Icon, title, desc, badge, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative w-full h-full rounded-2xl border p-4 sm:p-5 text-start transition-all hover:-translate-y-0.5 ${
        active
          ? 'border-flame-500 bg-flame-500/10 shadow-flame'
          : 'border-ink-900/10 dark:border-ink-100/10 bg-paper/70 dark:bg-[#1a0e08] hover:border-flame-500/40'
      }`}
    >
      {badge && (
        <span className="inline-block mb-2 rounded-full bg-flame-500 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
          {badge}
        </span>
      )}
      <span
        className={`grid h-10 w-10 place-items-center rounded-xl transition-colors ${
          active ? 'bg-flame-500 text-white' : 'bg-flame-500/10 text-flame-600 dark:text-flame-400 group-hover:bg-flame-500 group-hover:text-white'
        }`}
      >
        <Icon size={18} />
      </span>
      <p className="mt-3 text-base sm:text-lg font-extrabold text-ink-900 dark:text-ink-100">{title}</p>
      {desc && <p className="mt-1 text-xs sm:text-sm leading-relaxed text-ink-700/85 dark:text-ink-200/80">{desc}</p>}
    </button>
  );
}

function InfoBanner({ children, icon: Icon = Lightbulb }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="mt-4 flex items-start gap-3 rounded-2xl border border-flame-500/40 bg-flame-500/10 p-4"
    >
      <Icon className="mt-0.5 shrink-0 text-flame-600 dark:text-flame-400" size={18} />
      <div className="text-sm text-ink-700 dark:text-ink-200 leading-relaxed">{children}</div>
    </motion.div>
  );
}

// ═════════════ Step 1: الفلتر المبدئي + الهدف + الخبرة ═════════════
function StepProfile({ values, update, recommendedTrack, activeTracks }) {
  const { t } = useTranslation();
  const recommendedObj = activeTracks.find((tr) => tr.code === recommendedTrack);
  const recommendedLabel = recommendedObj?.title || (recommendedTrack ? t(`register.tracks.${recommendedTrack}.title`) : '');

  return (
    <div className="space-y-7">
      <div>
        <h3 className="text-xl sm:text-2xl font-extrabold text-ink-900 dark:text-ink-100">
          {t('register.steps.filter')}
        </h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <ChoiceCard
            icon={Pen}
            title={t('register.filters.regular.title')}
            desc={t('register.filters.regular.desc')}
            active={values.filter === 'regular'}
            onClick={() => update({ filter: 'regular', scripts: [], trackTouched: false })}
          />
          <ChoiceCard
            icon={Palette}
            title={t('register.filters.art.title')}
            desc={t('register.filters.art.desc')}
            active={values.filter === 'art'}
            onClick={() => update({ filter: 'art', scripts: [], trackTouched: false })}
          />
        </div>

        {values.filter === 'regular' && (
          <InfoBanner>
            <p className="font-extrabold text-flame-700 dark:text-flame-300 mb-1">
              {t('register.filterRedirect.title')}
            </p>
            <p>{t('register.filterRedirect.body')}</p>
          </InfoBanner>
        )}
      </div>

      <div>
        <h4 className="text-lg font-extrabold text-ink-900 dark:text-ink-100">
          {t('register.steps.goal')}
        </h4>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {FUNNEL_GOALS.map((id) => {
            const Icon = GOAL_ICONS[id] || Award;
            return (
              <ChoiceCard
                key={id}
                icon={Icon}
                title={t(`register.goals.${id}.title`)}
                desc={t(`register.goals.${id}.desc`)}
                active={values.goal === id}
                onClick={() => update({ goal: id, trackTouched: false })}
              />
            );
          })}
        </div>
      </div>

      <div>
        <h4 className="text-lg font-extrabold text-ink-900 dark:text-ink-100">
          {t('register.steps.priorExperience')}
        </h4>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {PRIOR_EXPERIENCE_LEVELS.map((id) => {
            const Icon = EXP_ICONS[id] || Sprout;
            return (
              <ChoiceCard
                key={id}
                icon={Icon}
                title={t(`register.priorExperience.${id}.title`)}
                desc={t(`register.priorExperience.${id}.desc`)}
                active={values.priorExperience === id}
                onClick={() => update({ priorExperience: id, trackTouched: false })}
              />
            );
          })}
        </div>
      </div>

      {values.filter && values.goal && values.priorExperience && recommendedLabel && (
        <InfoBanner icon={Sparkles}>
          <p className="font-bold text-ink-900 dark:text-ink-100">
            {t('register.recommendedTrackBanner', { track: recommendedLabel })}
          </p>
        </InfoBanner>
      )}
    </div>
  );
}

// ═════════════ Step 2: الخط المطلوب (تُدار إتاحته من لوحة الإدارة) ═════════════
function StepScripts({ values, update, scriptCatalog, error }) {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.language || 'ar').startsWith('ar');

  const pick = (id) => update({ scripts: [id] });

  return (
    <>
      <h3 className="text-2xl font-extrabold text-ink-900 dark:text-ink-100">{t('register.steps.scripts')}</h3>
      <p className="mt-2 text-sm text-ink-600/85 dark:text-ink-300/80">
        {t('register.scriptsHintSingle')}
      </p>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {scriptCatalog.map((s) => {
          const selected = values.scripts[0] === s.id;
          const label = (isAr ? s.name_ar : s.name_en) || t(`scripts.${s.id}`, s.id);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => pick(s.id)}
              disabled={!s.selectable}
              className={`relative flex items-center justify-between gap-2 rounded-2xl border px-4 py-4 text-start transition-all ${
                selected
                  ? 'border-flame-500 bg-flame-500/10 shadow-flame'
                  : !s.selectable
                    ? 'border-ink-900/5 dark:border-ink-100/5 bg-paper/40 dark:bg-[#150B07]/40 opacity-60 cursor-not-allowed'
                    : 'border-ink-900/10 dark:border-ink-100/10 bg-paper/70 dark:bg-[#1a0e08] hover:border-flame-500/40 hover:-translate-y-0.5'
              }`}
            >
              <div>
                <span className="block text-lg font-extrabold text-ink-900 dark:text-ink-100">
                  {label}
                </span>
                {!s.selectable && s.disabledReason && (
                  <span className="mt-0.5 block text-xs font-bold text-flame-600 dark:text-flame-400">
                    ({t(`register.ruleErrors.${s.disabledReason}`)})
                  </span>
                )}
              </div>
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full transition-colors ${selected ? 'bg-flame-500 text-white' : 'bg-ink-900/5 dark:bg-ink-100/10 text-ink-500'}`}>
                {selected && <Check size={14} />}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-flame-500/40 bg-flame-500/10 px-4 py-2.5 text-sm text-flame-700 dark:text-flame-300">
          <AlertTriangle size={14} />
          {error}
        </div>
      )}
    </>
  );
}

// ═════════════ Step 3: المسار المتاح ومدة الاشتراك ═════════════
function StepTrackPlan({ values, update, activeTracks, recommendedTrack }) {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.language || 'ar').startsWith('ar');

  return (
    <div className="space-y-7">
      <div>
        <h3 className="text-2xl font-extrabold text-ink-900 dark:text-ink-100">
          {t('register.steps.track')}
        </h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {activeTracks.map((tr) => {
            const Icon = TRACK_ICONS[tr.code] || Sparkles;
            const title = (isAr ? tr.title : tr.title_en) || t(`register.tracks.${tr.code}.title`, tr.code);
            const desc = tr.summary || t(`register.tracks.${tr.code}.desc`, '');
            const isRecommended = recommendedTrack === tr.code;
            return (
              <ChoiceCard
                key={tr.code}
                icon={Icon}
                title={title}
                desc={desc}
                badge={isRecommended ? t('register.recommendedBadge') : ''}
                active={values.track === tr.code}
                onClick={() => update({ track: tr.code, trackTouched: true })}
              />
            );
          })}
        </div>
      </div>

      <div>
        <h4 className="text-xl font-extrabold text-ink-900 dark:text-ink-100">
          {t('register.steps.plan')}
        </h4>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-700 dark:text-ink-200">
          {t('register.plan.question')}
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {REGISTRATION_PLANS.map((p) => {
            const active = values.plan === p.id;
            const badge = t(`register.plan.options.${p.id}.badge`, '');
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => update({ plan: p.id })}
                className={`relative rounded-2xl border p-4 sm:p-5 text-start transition-all hover:-translate-y-0.5 ${
                  active
                    ? 'border-flame-500 bg-flame-500/10 shadow-flame'
                    : 'border-ink-900/10 dark:border-ink-100/10 bg-paper/70 dark:bg-[#1a0e08] hover:border-flame-500/40'
                }`}
              >
                {badge && (
                  <span className="absolute -top-2.5 end-4 rounded-full bg-flame-500 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                    {badge}
                  </span>
                )}
                <p className="text-lg font-extrabold text-ink-900 dark:text-ink-100">
                  {t(`register.plan.options.${p.id}.title`)}
                </p>
                <p className="mt-1 text-sm font-bold text-ink-700/85 dark:text-ink-200/80">
                  {t(`register.plan.durations.${p.id}`)} · {p.sessions} {t('register.plan.sessionsUnit')}
                </p>
                <p className="mt-1.5 text-xs font-bold text-flame-600 dark:text-flame-400">
                  {t(`register.plan.options.${p.id}.value`)}
                </p>
              </button>
            );
          })}
        </div>

        <InfoBanner>
          <p>{t('register.plan.priceNote')}</p>
        </InfoBanner>
      </div>
    </div>
  );
}

// ═════════════ Step 4: نماذج من كتاباتك (إجبارية مع ضغط تلقائي ومعاينة واضحة) ═════════════
function StepUploadSamples({ values, update, error }) {
  const { t } = useTranslation();
  const [compressing, setCompressing] = useState(false);

  const onFiles = async (fileList) => {
    const arr = Array.from(fileList || []).filter((f) => f.type.startsWith('image/')).slice(0, 6);
    if (!arr.length) return;
    setCompressing(true);
    try {
      const added = await Promise.all(arr.map(compressImageFile));
      update({ priorSamples: [...values.priorSamples, ...added].slice(0, 6) });
    } finally {
      setCompressing(false);
    }
  };

  const removeAt = (i) => update({
    priorSamples: values.priorSamples.filter((_, k) => k !== i),
  });

  return (
    <>
      <h3 className="text-2xl font-extrabold text-ink-900 dark:text-ink-100">{t('register.steps.uploadSamples')}</h3>
      <p className="mt-3 text-base leading-relaxed text-ink-700 dark:text-ink-200">
        {t('register.uploadSamples.question')}
      </p>

      {values.priorExperience === 'scratch' && (
        <InfoBanner icon={Sprout}>
          <p>{t('register.uploadSamples.beginnerNote')}</p>
        </InfoBanner>
      )}

      <label className="mt-5 block">
        <input
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => {
            onFiles(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />
        <div className="flex items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-flame-500/40 bg-flame-500/5 py-9 px-5 cursor-pointer hover:bg-flame-500/10 transition-colors text-center">
          {compressing ? (
            <Loader2 className="animate-spin text-flame-600 dark:text-flame-400" size={22} />
          ) : (
            <Upload className="text-flame-600 dark:text-flame-400" size={22} />
          )}
          <span className="font-extrabold text-flame-700 dark:text-flame-300">
            {compressing ? t('register.uploadSamples.processing') : t('register.uploadSamples.cta')}
          </span>
        </div>
      </label>
      <p className="mt-2 text-xs text-ink-600/80 dark:text-ink-300/70">
        {t('register.uploadSamples.hint')}
      </p>

      <InfoBanner icon={Sparkles}>
        <p>{t('register.uploadSamples.promise')}</p>
      </InfoBanner>

      {values.priorSamples.length > 0 && (
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {values.priorSamples.map((s, i) => (
            <div key={`${s.name}-${i}`} className="relative group rounded-xl overflow-hidden border border-ink-900/10 dark:border-ink-100/10 bg-paper">
              <img src={s.dataUrl} alt={s.name} className="aspect-square w-full object-cover" />
              <button
                type="button"
                onClick={() => removeAt(i)}
                aria-label={t('common.close')}
                className="absolute top-1.5 end-1.5 grid h-7 w-7 place-items-center rounded-full bg-ink-900/85 text-white opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-flame-500/40 bg-flame-500/10 px-4 py-2.5 text-sm text-flame-700 dark:text-flame-300">
          <AlertTriangle size={14} />
          {error}
        </div>
      )}
    </>
  );
}

// ═════════════ Step 5: بياناتك الشخصية ═════════════
function StepInfo({ values, update, errors }) {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.language || 'ar').startsWith('ar');

  const years = useMemo(() => {
    const arr = [];
    for (let y = new Date().getFullYear(); y >= 1950; y--) arr.push(y);
    return arr;
  }, []);

  return (
    <>
      <h3 className="text-2xl font-extrabold text-ink-900 dark:text-ink-100">{t('register.steps.info')}</h3>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field icon={User} label={t('register.fields.name')} value={values.name} onChange={(v) => update({ name: v })} error={errors.name} />
        <Field icon={Mail} label={t('register.fields.email')} type="email" dir="ltr" value={values.email} onChange={(v) => update({ email: v })} error={errors.email} />

        <PhoneField
          code={values.phoneCode}
          number={values.phoneNumber}
          onCodeChange={(c) => update({ phoneCode: c })}
          onNumberChange={(n) => update({ phoneNumber: n })}
          error={errors.phone}
        />

        <CountrySelectField
          icon={Flag}
          label={t('register.fields.nationality')}
          placeholder={t('register.fields.nationalityPlaceholder')}
          value={values.nationality}
          onChange={(v) => update({ nationality: v })}
          error={errors.nationality}
          isAr={isAr}
          t={t}
        />

        <CountrySelectField
          icon={Globe}
          label={t('register.fields.residenceCountry')}
          placeholder={t('register.fields.countryPlaceholder')}
          value={values.country}
          onChange={(v) => update({ country: v })}
          error={errors.country}
          isAr={isAr}
          t={t}
        />

        <div>
          <label className="block text-sm font-bold text-ink-700 dark:text-ink-200 mb-2">
            {t('register.fields.birthYear')}
          </label>
          <div
            className={`rounded-2xl border bg-paper/80 dark:bg-[#1E120A]/80 px-3 py-1 transition-colors ${
              errors.birth ? 'border-flame-500/70' : 'border-ink-900/10 dark:border-ink-100/10 focus-within:border-flame-500'
            }`}
          >
            <DateSelect
              icon={Calendar}
              ariaLabel={t('register.fields.birthYear')}
              value={values.birthYear}
              onChange={(v) => update({ birthYear: toLatinDigits(v) })}
              options={years}
              placeholder={t('register.fields.yearPlaceholder')}
            />
          </div>
          {errors.birth && <span className="mt-1.5 inline-block text-xs text-flame-600">{errors.birth}</span>}
        </div>

        <div>
          <label className="block text-sm font-bold text-ink-700 dark:text-ink-200 mb-2">
            {t('register.fields.referralSource')}
          </label>
          <div
            className={`group flex items-center gap-3 rounded-2xl border bg-paper/80 dark:bg-[#1E120A]/80 px-4 transition-colors ${
              errors.referralSource ? 'border-flame-500/70' : 'border-ink-900/10 dark:border-ink-100/10 focus-within:border-flame-500'
            }`}
          >
            <Share2 className="text-ink-500 group-focus-within:text-flame-500 transition-colors shrink-0" size={18} />
            <select
              value={values.referralSource}
              onChange={(e) => update({ referralSource: e.target.value })}
              className="w-full bg-transparent py-3.5 outline-none text-ink-900 dark:text-ink-100 appearance-none"
            >
              <option value="" disabled>{t('register.fields.referralPlaceholder')}</option>
              {REFERRAL_SOURCES.map((src) => (
                <option key={src} value={src}>{t(`register.referralSources.${src}`)}</option>
              ))}
            </select>
            <ChevronDown size={16} className="text-ink-500 shrink-0" />
          </div>
          {errors.referralSource && <span className="mt-1.5 inline-block text-xs text-flame-600">{errors.referralSource}</span>}
        </div>
      </div>
    </>
  );
}

function CountrySelectField({ icon: Icon, label, placeholder, value, onChange, error, isAr, t }) {
  return (
    <label className="block">
      <span className="block text-sm font-bold text-ink-700 dark:text-ink-200 mb-2">{label}</span>
      <div
        className={`group flex items-center gap-3 rounded-2xl border bg-paper/80 dark:bg-[#1E120A]/80 px-4 transition-colors ${
          error ? 'border-flame-500/70' : 'border-ink-900/10 dark:border-ink-100/10 focus-within:border-flame-500'
        }`}
      >
        <Icon className="text-ink-500 group-focus-within:text-flame-500 transition-colors shrink-0" size={18} />
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-transparent py-3.5 outline-none text-ink-900 dark:text-ink-100 appearance-none"
        >
          <option value="" disabled>{placeholder}</option>
          <optgroup label={t('register.fields.arabCountries')}>
            {ARAB_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{isAr ? c.ar : c.en}</option>
            ))}
          </optgroup>
          <optgroup label={t('register.fields.restCountries')}>
            {REST_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{isAr ? c.ar : c.en}</option>
            ))}
          </optgroup>
        </select>
        <ChevronDown size={16} className="text-ink-500 shrink-0" />
      </div>
      {error && <span className="mt-1.5 inline-block text-xs text-flame-600">{error}</span>}
    </label>
  );
}

function DateSelect({ icon: Icon, value, onChange, options, placeholder, ariaLabel }) {
  return (
    <div className="flex items-center gap-2 rounded-xl px-2">
      {Icon && <Icon size={16} className="text-ink-500 shrink-0" />}
      <select
        aria-label={ariaLabel || placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-transparent py-3 outline-none text-ink-900 dark:text-ink-100 appearance-none text-center font-bold tabular-nums"
      >
        <option value="" disabled>{placeholder}</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>{opt}</option>
        ))}
      </select>
    </div>
  );
}

function Field({ icon: Icon, label, type = 'text', value, onChange, error, dir }) {
  return (
    <label className="block">
      <span className="block text-sm font-bold text-ink-700 dark:text-ink-200 mb-2">{label}</span>
      <div
        className={`group flex items-center gap-3 rounded-2xl border bg-paper/80 dark:bg-[#1E120A]/80 px-4 transition-colors ${
          error ? 'border-flame-500/70' : 'border-ink-900/10 dark:border-ink-100/10 focus-within:border-flame-500'
        }`}
      >
        <Icon className="text-ink-500 group-focus-within:text-flame-500 transition-colors shrink-0" size={18} />
        <input
          type={type}
          dir={dir}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-transparent py-3.5 outline-none text-ink-900 dark:text-ink-100 placeholder:text-ink-500/70"
        />
      </div>
      {error && <span className="mt-1.5 inline-block text-xs text-flame-600">{error}</span>}
    </label>
  );
}

// ═════════════ Step 6: المراجعة ═════════════
function StepReview({ values, activeTracks }) {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.language || 'ar').startsWith('ar');
  const residenceCountry = findCountry(values.country);
  const nationalityCountry = findCountry(values.nationality);
  const trackObj = activeTracks.find((tr) => tr.code === values.track);
  const trackLabel = (isAr ? trackObj?.title : trackObj?.title_en) || (values.track ? t(`register.tracks.${values.track}.title`) : '—');
  const normalizedPhone = normalizePhoneE164(values.phoneCode, values.phoneNumber);

  const rows = [
    values.filter && { label: t('register.summary.filter'), value: t(`register.filters.${values.filter}.title`) },
    values.goal && { label: t('register.summary.goal'), value: t(`register.goals.${values.goal}.title`) },
    values.priorExperience && { label: t('register.summary.priorExperience'), value: t(`register.priorExperience.${values.priorExperience}.title`) },
    { label: t('register.summary.scripts'), value: values.scripts.map((s) => t(`scripts.${s}`)).join(' + ') || '—' },
    values.track && { label: t('register.summary.track'), value: trackLabel },
    values.plan && {
      label: t('register.summary.plan'),
      value: `${t(`register.plan.options.${values.plan}.title`)} (${t(`register.plan.durations.${values.plan}`)})`,
    },
    { label: t('register.summary.samplesCount'), value: String(values.priorSamples.length) },
    nationalityCountry && { label: t('register.fields.nationality'), value: isAr ? nationalityCountry.ar : nationalityCountry.en },
    residenceCountry && { label: t('register.fields.residenceCountry'), value: isAr ? residenceCountry.ar : residenceCountry.en },
    values.birthYear && { label: t('register.fields.birthYear'), value: String(values.birthYear) },
    values.referralSource && { label: t('register.fields.referralSource'), value: t(`register.referralSources.${values.referralSource}`) },
  ].filter(Boolean);

  return (
    <>
      <h3 className="text-2xl font-extrabold text-ink-900 dark:text-ink-100">{t('register.steps.review')}</h3>
      <ul className="mt-6 divide-y divide-ink-900/10 dark:divide-ink-100/10 rounded-2xl border border-ink-900/10 dark:border-ink-100/10 bg-paper/70 dark:bg-[#1a0e08]">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center justify-between gap-3 px-5 py-3.5">
            <span className="text-sm font-bold text-ink-600 dark:text-ink-300">{r.label}</span>
            <span className="text-sm font-extrabold text-ink-900 dark:text-ink-100 text-end">{r.value}</span>
          </li>
        ))}
        <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
          <span className="text-sm font-bold text-ink-600 dark:text-ink-300">{values.name}</span>
          <span className="text-sm font-bold text-ink-700 dark:text-ink-200 tabular-nums" dir="ltr">
            {values.email} · {normalizedPhone || `${values.phoneCode}${values.phoneNumber}`}
          </span>
        </li>
      </ul>
    </>
  );
}

// ═════════════ Success Screen (#7.8) ═════════════
function Success({ values, activeTracks, referenceCode, reset }) {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.language || 'ar').startsWith('ar');
  const trackObj = activeTracks.find((tr) => tr.code === values.track);
  const trackName = (isAr ? trackObj?.title : trackObj?.title_en) || (values.track ? t(`register.tracks.${values.track}.title`) : null);
  const scriptNames = values.scripts.map((s) => t(`scripts.${s}`)).join(' + ');

  const rows = [
    trackName && { label: t('register.summary.track'), value: trackName },
    scriptNames && { label: t('register.summary.scripts'), value: scriptNames },
    values.plan && {
      label: t('register.summary.plan'),
      value: `${t(`register.plan.options.${values.plan}.title`)} (${t(`register.plan.durations.${values.plan}`)})`,
    },
    { label: t('register.summary.teacher'), value: t('register.fields.teacherAuto') },
  ].filter(Boolean);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.45 }}
      className="py-4"
    >
      <div className="text-center">
        <motion.span
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 200, delay: 0.15 }}
          className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-flame-500 text-white shadow-flame"
        >
          <Check size={36} />
        </motion.span>
        <h3 className="mt-6 text-3xl font-extrabold text-ink-900 dark:text-ink-100">
          {t('register.successTitle')}
        </h3>
        <p className="mt-3 mx-auto max-w-md leading-relaxed text-ink-700 dark:text-ink-200">
          {t('register.successBody', { name: values.name })}
        </p>

        {referenceCode && (
          <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-flame-500/40 bg-flame-500/10 px-4 py-2 text-sm font-extrabold text-flame-700 dark:text-flame-300">
            <Hash size={15} />
            <span>{t('register.success.referenceCode')}:</span>
            <span dir="ltr" className="tabular-nums font-black">{referenceCode}</span>
          </div>
        )}
      </div>

      <div className="mt-7 rounded-2xl border border-flame-500/30 bg-flame-500/5 p-5">
        <p className="text-[11px] font-bold tracking-[0.14em] uppercase text-flame-600 dark:text-flame-400">
          {t('register.success.recommendationLabel')}
        </p>
        <ul className="mt-3 divide-y divide-ink-900/10 dark:divide-ink-100/10">
          {rows.map((r) => (
            <li key={r.label} className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-sm font-bold text-ink-600 dark:text-ink-300">{r.label}</span>
              <span className="text-sm font-extrabold text-ink-900 dark:text-ink-100 text-end">{r.value}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4 flex items-start gap-3 rounded-2xl border border-ink-900/10 dark:border-ink-100/10 bg-paper/70 dark:bg-[#1a0e08] p-5">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-flame-500 text-white">
          <Clock size={17} />
        </span>
        <div>
          <p className="font-extrabold text-ink-900 dark:text-ink-100">
            {t('register.success.nextTitle')}
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-700 dark:text-ink-200">
            {t('register.success.nextBody', { email: values.email })}
          </p>
        </div>
      </div>

      <div className="mt-7 text-center">
        <button type="button" onClick={reset} className="btn-ghost">
          {t('register.anotherSubmission')}
        </button>
      </div>
    </motion.div>
  );
}
