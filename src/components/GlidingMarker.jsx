import { motion } from 'framer-motion';

// ease-out بلا تجاوز للهدف.
const GLIDE = { duration: 0.22, ease: [0.22, 1, 0.36, 1] };

/**
 * مؤشر الاختيار المنزلق بين عناصر مجموعة واحدة. يُعرض داخل العنصر المختار فقط.
 *
 * - `group`: معرّف فريد لكل مجموعة ظاهرة في الصفحة.
 * - `value`: القيمة المختارة؛ لا يُعاد القياس إلا عند تغيّرها.
 * - الحاوية: `isolate`، ومعها `layoutScroll` إن كانت تُمرَّر أفقيًا،
 *   و`layoutRoot` على أقرب أصل ثابت الموضع (`fixed`).
 * - الأزرار: `relative` دون z-index، والنص فوق المؤشر بـ `relative z-10`.
 */
export function GlidingMarker({ group, value, radius = 24, className = '' }) {
  return (
    <motion.span
      aria-hidden
      layoutId={group}
      layoutDependency={value}
      transition={GLIDE}
      // قيمة inline ليصحّح framer الحواف أثناء التمدد.
      style={{ borderRadius: radius }}
      className={`absolute z-[1] ${className}`}
    />
  );
}
