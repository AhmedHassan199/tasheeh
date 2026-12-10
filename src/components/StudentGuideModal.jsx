import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { BookOpen, ExternalLink, Sparkles, X } from 'lucide-react';
import { Ornament } from './Ornament.jsx';
import { STUDENT_GUIDE_URL } from '../data/teachers.js';
import { useModalHistory } from '../hooks/useModalHistory.js';

export function StudentGuideModal({ open, onClose }) {
  const { t } = useTranslation();
  useModalHistory(open, onClose);

  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const sections = t('guideModal.sections', { returnObjects: true, defaultValue: [] });

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={t('guideModal.title')}
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6"
        >
          <div className="absolute inset-0 bg-ink-900/75 backdrop-blur-md" />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-[71] w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-3xl border border-flame-500/20 bg-paper dark:bg-[#120A05] p-6 sm:p-8 shadow-ink"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="absolute end-5 top-5 grid h-10 w-10 place-items-center rounded-full border border-ink-900/10 dark:border-ink-100/15 text-ink-700 dark:text-ink-200 hover:bg-flame-500 hover:text-white hover:border-transparent transition-colors"
            >
              <X size={18} />
            </button>

            <span className="eyebrow">
              <BookOpen size={14} />
              {t('guideModal.badge')}
            </span>
            <h3 className="mt-4 text-2xl sm:text-3xl font-extrabold text-ink-900 dark:text-ink-100">
              {t('guideModal.title')}
            </h3>
            <Ornament className="mt-4 h-3 w-44 text-flame-500/70" />
            <p className="mt-4 text-base leading-relaxed text-ink-700 dark:text-ink-200">
              {t('guideModal.subtitle')}
            </p>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {Array.isArray(sections) && sections.map((sec, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-ink-900/10 dark:border-ink-100/10 bg-paper/70 dark:bg-[#1a0e08] p-5"
                >
                  <div className="flex items-center gap-2 text-flame-600 dark:text-flame-400">
                    <Sparkles size={15} />
                    <h4 className="font-extrabold text-base text-ink-900 dark:text-ink-100">
                      {sec.title}
                    </h4>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-ink-700/90 dark:text-ink-200/85">
                    {sec.body}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-ink-900/10 dark:border-ink-100/10 pt-5">
              <a
                href={STUDENT_GUIDE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-ghost text-sm"
              >
                <ExternalLink size={16} />
                {t('guideModal.openPdf')}
              </a>
              <button type="button" onClick={onClose} className="btn-flame text-sm">
                {t('common.close')}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
