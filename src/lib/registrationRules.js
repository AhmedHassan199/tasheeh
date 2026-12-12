// Single source of truth for script availability, dynamic tracks, and
// recommendation logic in the 6-step registration funnel.

export const SCRIPTS = [
  { id: 'naskh',   active: true,  availableInRegistration: true,  exclusive: false },
  { id: 'thuluth', active: true,  availableInRegistration: true,  exclusive: false },
  { id: 'diwani',  active: true,  availableInRegistration: true,  exclusive: false },
  { id: 'jali',    active: true,  availableInRegistration: false, exclusive: true  },
  { id: 'ruqaa',   active: false, availableInRegistration: false, exclusive: false },
];

export const DEFAULT_TRACKS = [
  { code: 'recorded', active: true },
  { code: 'live', active: true },
];

export const FUNNEL_GOALS = ['hobby', 'intensive', 'scratch', 'master'];
export const PRIOR_EXPERIENCE_LEVELS = ['academic', 'self', 'scratch'];
export const REFERRAL_SOURCES = ['facebook', 'instagram', 'youtube', 'tiktok', 'friend', 'google', 'other'];

export const REGISTRATION_PLANS = [
  { id: 'monthly',   months: 1,  sessions: 4  },
  { id: 'bimonthly', months: 2,  sessions: 8  },
  { id: 'quarterly', months: 3,  sessions: 12 },
  { id: 'biannual',  months: 6,  sessions: 24 },
  { id: 'annual',    months: 12, sessions: 48 },
];

const VALID_COMBOS = [
  ['naskh', 'thuluth'].sort().join('|'),
  ['diwani', 'ruqaa'].sort().join('|'),
];

const FOUNDATION_SCRIPTS = ['naskh', 'ruqaa'];

/**
 * Normalize script metadata coming from `/api/scripts` (or fallback defaults).
 * When admin explicitly enables/disables `available_in_registration`, honor it.
 */
export function normalizeScriptsList(apiPayload) {
  const apiScripts = Array.isArray(apiPayload)
    ? apiPayload
    : Array.isArray(apiPayload?.scripts)
      ? apiPayload.scripts
      : null;

  if (!apiScripts || !apiScripts.length) {
    return SCRIPTS;
  }

  return apiScripts.map((row) => {
    const id = row.code || row.id;
    const base = SCRIPTS.find((s) => s.id === id) || {};
    const active = row.active !== undefined ? !!row.active : (base.active ?? true);
    const availableInRegistration = row.available_in_registration !== undefined
      ? !!row.available_in_registration
      : (base.availableInRegistration ?? active);

    return {
      id,
      name_ar: row.name_ar || null,
      name_en: row.name_en || null,
      active,
      availableInRegistration,
      exclusive: !!(row.exclusive ?? base.exclusive),
    };
  });
}

/**
 * Resolve active track codes from `/api/scripts` + `/api/services`.
 * Any track deactivated by admin disappears automatically from Step 3.
 */
export function resolveActiveTracks(scriptsPayload, servicesPayload) {
  const fromScripts = Array.isArray(scriptsPayload?.tracks) ? scriptsPayload.tracks : [];
  const fromServices = Array.isArray(servicesPayload) ? servicesPayload : [];
  const source = fromScripts.length ? fromScripts : fromServices;

  if (!source.length) return DEFAULT_TRACKS;

  const seen = new Set();
  const normalized = [];
  source.forEach((item) => {
    const code = item.code || item.id;
    if (!code || seen.has(code)) return;
    if (item.active === false) return;
    seen.add(code);
    normalized.push({
      code,
      title: item.title || item.name_ar || null,
      title_en: item.name_en || null,
      summary: item.summary || item.tagline || null,
      active: true,
    });
  });

  return normalized;
}

/**
 * Recommend the best matching active track given Step 1 (filter, goal, experience).
 */
export function recommendTrackFor(filter, goal, priorExperience, activeTracks = DEFAULT_TRACKS) {
  const codes = activeTracks.map((tr) => tr.code);
  const pickIfAvailable = (...candidates) => candidates.find((c) => codes.includes(c)) || codes[0] || '';

  if (goal === 'intensive') {
    return pickIfAvailable('intensive', 'recorded', 'live');
  }
  if (filter === 'regular' || goal === 'scratch' || priorExperience === 'scratch') {
    return pickIfAvailable('foundation', 'recorded', 'live');
  }
  if (goal === 'master') {
    return pickIfAvailable('live', 'recorded');
  }
  return pickIfAvailable('recorded', 'live');
}

export function visibleScriptsFor(track = null, apiPayload = null) {
  const catalog = normalizeScriptsList(apiPayload);
  return catalog.map((s) => {
    const isEnabledByAdmin = s.active && s.availableInRegistration;
    if (track === 'foundation' && !FOUNDATION_SCRIPTS.includes(s.id)) {
      return { ...s, selectable: false, disabledReason: 'foundation-not-supported' };
    }
    if (!isEnabledByAdmin) {
      return {
        ...s,
        selectable: false,
        disabledReason: s.id === 'ruqaa' ? 'ruqaa-soon' : 'not-in-registration',
      };
    }
    return { ...s, selectable: true, disabledReason: null };
  });
}

export function canAddScript(selected, candidate, track = null) {
  if (track === 'foundation') {
    if (!FOUNDATION_SCRIPTS.includes(candidate)) {
      return { ok: false, reason: 'foundation-not-supported' };
    }
    if (selected.length >= 1 && !selected.includes(candidate)) {
      return { ok: false, reason: 'foundation-single-only' };
    }
    return { ok: true };
  }

  const script = SCRIPTS.find((s) => s.id === candidate);
  if (!script) return { ok: false, reason: 'invalid-combination' };
  if (!script.active) return { ok: false, reason: 'ruqaa-soon' };
  if (selected.includes(candidate)) return { ok: true };
  if (selected.length >= 2) return { ok: false, reason: 'max-two-scripts' };
  if (script.exclusive && selected.length > 0) return { ok: false, reason: 'jali-must-be-solo' };
  if (selected.some((id) => SCRIPTS.find((s) => s.id === id)?.exclusive)) {
    return { ok: false, reason: 'jali-locked' };
  }
  if (selected.length === 1) {
    const combo = [...selected, candidate].sort().join('|');
    if (!VALID_COMBOS.includes(combo)) {
      return { ok: false, reason: 'invalid-combination' };
    }
  }
  return { ok: true };
}

export function teachersForScripts(teachers, selectedScripts) {
  if (!selectedScripts.length) return teachers;
  return teachers.filter((t) => selectedScripts.every((s) => t.scripts.includes(s)));
}
