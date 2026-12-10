import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Mail, MessageCircle, ArrowLeft } from 'lucide-react';

const EMAIL = 'tasheeh.online@gmail.com';
const WHATSAPP = '201013727568';

const SECTIONS = [
  {
    title: '1. مقدمة ونطاق التطبيق',
    body: 'تُولي أكاديمية تصحيح أهميةً قصوى لخصوصية زوارها ومتدربيها، وتلتزم بحماية بياناتهم الشخصية وفق أعلى معايير الأمان والسرية. توضّح هذه السياسة آلية جمع المعلومات الشخصية ومعالجتها وحمايتها عند تصفحك للموقع الإلكتروني، أو إنشاء حساب، أو التسجيل في البرامج والدورات التدريبية المقدّمة عبر المنصة.',
  },
  {
    title: '2. البيانات التي نقوم بجمعها',
    body: 'لضمان تقديم تجربة تعليمية متكاملة وموثوقة، قد تقوم الأكاديمية بجمع الفئات التالية من البيانات:',
    items: [
      'بيانات الهوية والتواصل: الاسم الكامل، وعنوان البريد الإلكتروني، ورقم الهاتف، وأي بيانات أخرى تقدّمها طوعًا عند التسجيل أو التواصل معنا.',
      'البيانات الأكاديمية: سجل الاشتراكات والدورات المسجّلة، وبيانات الحضور والحصص، والملفات والتسجيلات المرئية المرتبطة بها.',
      'بيانات المعاملات المالية: المبلغ والتاريخ ووسيلة التحويل التي استُخدمت فعليًا (التحويل البنكي أو المحافظ الإلكترونية). ولا تحتفظ الأكاديمية بأرقام البطاقات البنكية على خوادمها.',
      'البيانات التقنية: عنوان بروتوكول الإنترنت (IP)، ونوع المتصفح ونظام التشغيل، وبيانات الجلسات لتحسين استقرار المنصة وأدائها.',
    ],
  },
  {
    title: '3. أغراض استخدام البيانات',
    body: 'تُستخدم البيانات التي نجمعها حصريًا للأغراض المشروعة التالية:',
    items: [
      'إنشاء الحسابات الشخصية وإدارتها، وتمكين المتدربين من الوصول إلى المحتوى التعليمي ومتابعة حصصهم.',
      'تطوير المناهج التدريبية وتحسين جودة الخدمات وتجربة الاستخدام داخل المنصة.',
      'إرسال الإشعارات الأكاديمية والإدارية المتعلقة بالدورات، والرد على الاستفسارات وطلبات الدعم الفني.',
      'حماية أمن المنصة ومنع أي محاولات اختراق أو استخدام غير مشروع، والامتثال للمتطلبات القانونية والتنظيمية.',
    ],
  },
  {
    title: '4. حماية البيانات وأمن المعلومات',
    body: 'تُطبّق أكاديمية تصحيح إجراءات تقنية وتنظيمية صارمة لحماية بيانات المستخدمين من الوصول غير المصرح به أو التعديل أو الإفصاح أو الفقدان، ويشمل ذلك استخدام بروتوكولات التشفير الحديثة وتقييد صلاحيات الاطلاع على البيانات ضمن نطاق فريق العمل المختص فقط.',
  },
  {
    title: '5. مشاركة البيانات مع أطراف ثالثة',
    body: 'تلتزم الأكاديمية بعدم بيع أو تأجير أو المتاجرة ببياناتك الشخصية لأي جهة خارجية تحت أي ظرف. ولا تتم مشاركة أي بيانات إلا في أضيق الحدود الضرورية مع مزودي الخدمات التقنية الموثوقين (كخدمات الاستضافة) لتشغيل المنصة بكفاءة، أو استجابةً لمتطلب قانوني أو قضائي ملزم.',
  },
  {
    title: '6. ملفات تعريف الارتباط (Cookies)',
    body: 'تستخدم المنصة ملفات تعريف الارتباط لتحسين سرعة التصفح، وحفظ تفضيلات تسجيل الدخول، وتحليل مؤشرات الأداء العام للموقع. يمكنك التحكم في إعدادات هذه الملفات أو تعطيلها في أي وقت من خلال إعدادات متصفحك، مع العلم أن تعطيلها قد يؤثر على عمل بعض خصائص المنصة.',
  },
  {
    title: '7. حقوق المستخدم',
    body: 'يكفل لك استخدام المنصة الحقوق التالية فيما يتعلق ببياناتك الشخصية:',
    items: [
      'طلب الاطلاع على بياناتك الشخصية المسجّلة لدينا أو الحصول على نسخة منها.',
      'طلب تصحيح أو تحديث أي بيانات غير دقيقة أو غير مكتملة.',
      'طلب حذف حسابك وبياناتك الشخصية من سجلاتنا، ما لم يكن الاحتفاظ بها مطلوبًا بموجب التزام نظامي أو تعاقدي قائم.',
    ],
  },
  {
    title: '8. التعديلات على سياسة الخصوصية والتواصل معنا',
    body: 'تحتفظ أكاديمية تصحيح بحق تحديث هذه السياسة أو تعديلها متى دعت الحاجة لمواكبة التطورات التقنية أو التنظيمية، ويُعد استمرارك في استخدام المنصة بعد نشر التحديثات موافقةً ضمنية عليها. لأي استفسارات أو طلبات تتعلق بالخصوصية، يُرجى التواصل معنا عبر قنوات الاتصال الرسمية المعتمدة في الموقع.',
  },
];

export function PrivacyPage() {
  const { i18n } = useTranslation();
  const isAr = (i18n?.language || 'ar').startsWith('ar');
  const docTitle = isAr
    ? 'سياسة الخصوصية · أكاديمية تصحيح'
    : 'Privacy Policy · Tasheeh Academy';

  useEffect(() => {
    const previous = document.title;
    document.title = docTitle;
    return () => { document.title = previous; };
  }, [docTitle]);

  return (
    <div className="relative overflow-hidden bg-paper-texture pt-24 sm:pt-28">
      <div className="relative mx-auto max-w-4xl px-5 pb-20 sm:px-8 sm:pb-24">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="text-center"
        >
          <span className="eyebrow">أكاديمية تصحيح</span>
          <h1 className="section-title mt-5 text-balance">سياسة الخصوصية</h1>
          <p className="mt-4 text-sm font-bold text-ink-600/70 dark:text-ink-300/70">آخر تحديث: ديسمبر 2026</p>
        </motion.div>

        <div className="mt-10 space-y-4">
          {SECTIONS.map((s, i) => (
            <motion.section
              key={s.title}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.5, delay: Math.min(i, 4) * 0.04 }}
              className="rounded-3xl border border-ink-900/10 bg-white/60 p-6 shadow-soft backdrop-blur-sm dark:border-ink-100/10 dark:bg-ink-900/40 sm:p-7"
            >
              <h2 className="text-lg font-extrabold text-ink-900 dark:text-ink-50">{s.title}</h2>
              {s.body && (
                <p className="mt-3 leading-relaxed text-ink-700/85 dark:text-ink-200/80">{s.body}</p>
              )}
              {s.items && (
                <ul className="mt-4 space-y-2.5">
                  {s.items.map((item) => (
                    <li key={item} className="flex gap-2.5 leading-relaxed text-ink-700/85 dark:text-ink-200/80">
                      <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-flame-500" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </motion.section>
          ))}
        </div>

        <section className="mt-8 rounded-3xl border border-flame-500/25 bg-flame-50/60 p-6 shadow-soft dark:border-flame-500/25 dark:bg-flame-950/30 sm:p-7">
          <h2 className="text-lg font-extrabold text-ink-900 dark:text-ink-50">للتواصل</h2>
          <p className="mt-3 leading-relaxed text-ink-700/85 dark:text-ink-200/80">
            لأي استفسار أو طلب يتعلق ببياناتك بالتعديل أو الحذف:
          </p>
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
          <ArrowLeft size={16} />
          العودة إلى الصفحة الرئيسية
        </a>
      </div>
    </div>
  );
}
