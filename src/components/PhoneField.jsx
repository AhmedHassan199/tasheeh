import { useTranslation } from 'react-i18next';
import { Phone } from 'lucide-react';
import { DIAL_CODES } from '../lib/dialCodes.js';

const EASTERN_TO_LATIN = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

export function toLatinDigits(str) {
  return String(str ?? '').replace(/[٠-٩۰-۹]/g, (d) => EASTERN_TO_LATIN[d] ?? d);
}

/**
 * Normalize phone number into clean E.164 format (`+201012345678`),
 * removing spaces/dashes, converting Arabic-Indic numerals, and stripping
 * any duplicate country code or redundant leading trunk `0` after the dial code.
 */
export function normalizePhoneE164(code, rawNumber) {
  const cleanCode = '+' + toLatinDigits(code).replace(/\D+/g, '');
  const codeDigits = cleanCode.slice(1);
  let digits = toLatinDigits(rawNumber).trim();

  if (digits.startsWith('+')) {
    const all = digits.replace(/\D+/g, '');
    if (codeDigits && all.startsWith(codeDigits)) {
      let local = all.slice(codeDigits.length).replace(/^0+/, '');
      return local ? `+${codeDigits}${local}` : '';
    }
    return all ? `+${all}` : '';
  }

  digits = digits.replace(/\D+/g, '');
  if (!digits) return '';

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (codeDigits && digits.startsWith(codeDigits) && digits.length > codeDigits.length + 5) {
    digits = digits.slice(codeDigits.length);
  }
  // Strip trunk leading 0 after dial code (e.g. +20 010... -> +2010...)
  digits = digits.replace(/^0+/, '');

  return digits ? `${cleanCode}${digits}` : '';
}

export function PhoneField({ code, number, onCodeChange, onNumberChange, error }) {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.language || 'ar').startsWith('ar');
  const labelFor = (c) => (isAr ? c.ar : c.en);
  const e164Preview = normalizePhoneE164(code, number);

  return (
    <label className="block sm:col-span-2">
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="block text-sm font-bold text-ink-700 dark:text-ink-200">
          {t('register.fields.phone')}
        </span>
        {e164Preview && (
          <span dir="ltr" className="text-[11px] font-bold tabular-nums text-ink-500 dark:text-ink-300">
            {e164Preview}
          </span>
        )}
      </div>
      <div
        className={`flex items-stretch gap-2 rounded-2xl border bg-paper/80 dark:bg-[#1E120A]/80 transition-colors overflow-hidden ${
          error ? 'border-flame-500/70' : 'border-ink-900/10 dark:border-ink-100/10 focus-within:border-flame-500'
        }`}
      >
        <select
          aria-label={t('register.fields.phoneCode')}
          value={code}
          onChange={(e) => onCodeChange(e.target.value)}
          className="appearance-none bg-paper/0 dark:bg-transparent py-3.5 ps-3 pe-2 text-sm font-bold text-ink-900 dark:text-ink-100 outline-none border-e border-ink-900/10 dark:border-ink-100/10"
          dir="ltr"
        >
          {DIAL_CODES.map((c) => (
            <option key={`${c.iso}-${c.dial}`} value={c.dial}>
              {c.flag} {c.dial} — {labelFor(c)}
            </option>
          ))}
        </select>
        <Phone className="self-center text-ink-500 shrink-0" size={18} />
        <input
          type="tel"
          dir="ltr"
          inputMode="tel"
          value={number}
          onChange={(e) => onNumberChange(toLatinDigits(e.target.value))}
          onBlur={() => {
            const normalized = normalizePhoneE164(code, number);
            const cleanCode = '+' + toLatinDigits(code).replace(/\D+/g, '');
            if (normalized && normalized.startsWith(cleanCode)) {
              onNumberChange(normalized.slice(cleanCode.length));
            }
          }}
          placeholder="1012345678"
          className="w-full bg-transparent py-3.5 px-4 outline-none text-center tabular-nums tracking-wider text-ink-900 dark:text-ink-100 placeholder:text-ink-500/60"
        />
      </div>
      {error && <span className="mt-1.5 inline-block text-xs text-flame-600">{error}</span>}
    </label>
  );
}
