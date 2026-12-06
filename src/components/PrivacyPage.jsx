import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Mail, MessageCircle, ArrowLeft, ArrowRight } from 'lucide-react';

const EMAIL = 'tasheeh.online@gmail.com';
const WHATSAPP = '201013727568';

const CONTENT = {
  ar: {
    eyebrow: 'أكاديمية تصحيح',
    title: 'سياسة الخصوصية',
    updated: 'آخر تحديث: ديسمبر ٢٠٢٦',
    intro: 'خصوصيتك مهمة عندنا. الصفحة دي بتوضح إيه البيانات اللي بنجمعها، وبنستخدمها في إيه، ومين يقدر يشوفها.',
    sections: [
      {
        title: 'البيانات اللي بنجمعها',
        body: 'الاسم، البريد الإلكتروني، رقم الواتساب، بيانات التسجيل والدراسة (الكورس والمواعيد)، وبيانات المدفوعات: المبلغ وتاريخ الدفع ووسيلة الدفع.',
      },
      {
        title: 'بنستخدمها في إيه',
        body: 'الاستخدام الداخلي لأكاديمية تصحيح فقط: تسجيل الطالب، تنظيم الدراسة والمتابعة، متابعة المدفوعات، والتواصل معاك بخصوص دراستك.',
      },
      {
        title: 'المشاركة مع الآخرين',
        body: 'مفيش بيع ولا مشاركة لبياناتك مع أي طرف تالت لأي غرض، إلا في حالة طلب قانوني ملزم.',
      },
      {
        title: 'المدفوعات',
        body: 'بنحتفظ بالمبلغ وتاريخ الدفع ووسيلة الدفع فقط. مش بنحتفظ بأرقام كروت ولا ببيانات دخول حساباتك البنكية.',
      },
      {
        title: 'الأمان',
        body: 'البيانات محفوظة على سيرفرات الأكاديمية، والوصول ليها مقصور على الإدارة المخوّلة.',
      },
      {
        title: 'حقوقك',
        body: 'تقدر تطلب تعديل بياناتك أو حذفها في أي وقت، بالتواصل معانا على البيانات اللي تحت.',
      },
    ],
    contactTitle: 'للتواصل',
    contactBody: 'لأي سؤال عن بياناتك أو طلب تعديل أو حذف:',
    emailLabel: 'البريد الإلكتروني',
    whatsappLabel: 'واتساب',
    back: 'رجوع للصفحة الرئيسية',
    docTitle: 'سياسة الخصوصية · أكاديمية تصحيح',
  },
  en: {
    eyebrow: 'Tasheeh Academy',
    title: 'Privacy Policy',
    updated: 'Last updated: December 2026',
    intro: 'Your privacy matters to us. This page explains what data we collect, what we use it for, and who can see it.',
    sections: [
      {
        title: 'Data we collect',
        body: 'Name, email address, WhatsApp number, enrollment and study details (course and schedule), and payment details: amount, payment date and payment method.',
      },
      {
        title: 'What we use it for',
        body: 'Internal use by Tasheeh Academy only: student enrollment, running and following up on studies, tracking payments, and contacting you about your study.',
      },
      {
        title: 'Sharing',
        body: 'We do not sell or share your data with any third party for any purpose, except where legally required.',
      },
      {
        title: 'Payments',
        body: 'We keep only the amount, payment date and payment method. We never store card numbers or your bank login details.',
      },
      {
        title: 'Security',
        body: 'Data is stored on the academy servers, and access is limited to authorized administration.',
      },
      {
        title: 'Your rights',
        body: 'You can ask us to correct or delete your data at any time using the contact details below.',
      },
    ],
    contactTitle: 'Contact',
    contactBody: 'For any question about your data, or to request a correction or deletion:',
    emailLabel: 'Email',
    whatsappLabel: 'WhatsApp',
    back: 'Back to home',
    docTitle: 'Privacy Policy · Tasheeh Academy',
  },
};

export function PrivacyPage() {
  const { i18n } = useTranslation();
  const isAr = (i18n?.language || 'ar').startsWith('ar');
  const c = isAr ? CONTENT.ar : CONTENT.en;
  const Arrow = isAr ? ArrowLeft : ArrowRight;

  useEffect(() => {
    const previous = document.title;
    document.title = c.docTitle;
    return () => { document.title = previous; };
  }, [c.docTitle]);

  return (
    <div className="relative overflow-hidden bg-paper-texture pt-24 sm:pt-28">
      <div className="relative mx-auto max-w-4xl px-5 pb-20 sm:px-8 sm:pb-24">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="text-center"
        >
          <span className="eyebrow">{c.eyebrow}</span>
          <h1 className="section-title mt-5 text-balance">{c.title}</h1>
          <p className="mt-4 text-sm font-bold text-ink-600/70 dark:text-ink-300/70">{c.updated}</p>
        </motion.div>

        <p className="mt-9 text-lg leading-relaxed text-ink-700/85 dark:text-ink-200/85">{c.intro}</p>

        <div className="mt-10 space-y-4">
          {c.sections.map((s, i) => (
            <motion.section
              key={s.title}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.5, delay: i * 0.04 }}
              className="rounded-3xl border border-ink-900/10 bg-white/60 p-6 shadow-soft backdrop-blur-sm dark:border-ink-100/10 dark:bg-ink-900/40 sm:p-7"
            >
              <h2 className="text-lg font-extrabold text-ink-900 dark:text-ink-50">{s.title}</h2>
              <p className="mt-3 leading-relaxed text-ink-700/85 dark:text-ink-200/80">{s.body}</p>
            </motion.section>
          ))}
        </div>

        <section className="mt-8 rounded-3xl border border-flame-500/25 bg-flame-50/60 p-6 shadow-soft dark:border-flame-500/25 dark:bg-flame-950/30 sm:p-7">
          <h2 className="text-lg font-extrabold text-ink-900 dark:text-ink-50">{c.contactTitle}</h2>
          <p className="mt-3 leading-relaxed text-ink-700/85 dark:text-ink-200/80">{c.contactBody}</p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <a
              href={`mailto:${EMAIL}`}
              className="inline-flex min-h-[2.75rem] items-center justify-center gap-2 rounded-2xl bg-ink-900 px-5 py-3 text-sm font-bold text-ink-50 transition-transform hover:-translate-y-0.5 dark:bg-ink-100 dark:text-ink-900"
            >
              <Mail size={18} />
              <span dir="ltr">{EMAIL}</span>
            </a>
            <a
              href={`https://wa.me/${WHATSAPP}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[2.75rem] items-center justify-center gap-2 rounded-2xl bg-flame-500 px-5 py-3 text-sm font-bold text-white transition-transform hover:-translate-y-0.5"
            >
              <MessageCircle size={18} />
              <span dir="ltr">+20 101 372 7568</span>
            </a>
          </div>
        </section>

        <a href="/" className="mt-10 inline-flex items-center gap-2 text-sm font-extrabold text-flame-600 hover:text-flame-500 dark:text-flame-400">
          <Arrow size={16} />
          {c.back}
        </a>
      </div>
    </div>
  );
}
