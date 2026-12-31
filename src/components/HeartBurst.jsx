import { motion } from 'framer-motion';

const PARTICLES = 8;

/** A little burst of dots around a heart button. Render it with a new `burstKey` each time. */
export default function HeartBurst({ burstKey, radius = 18 }) {
  if (!burstKey) return null;
  return (
    <span key={burstKey} className="pointer-events-none absolute inset-0" aria-hidden="true">
      <motion.span
        className="absolute inset-0 rounded-full border-2 border-rose-400"
        initial={{ scale: 0.6, opacity: 0.9 }}
        animate={{ scale: 1.9, opacity: 0 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
      />
      {Array.from({ length: PARTICLES }, (_, i) => {
        const angle = (i / PARTICLES) * Math.PI * 2;
        return (
          <motion.span
            key={i}
            className={`absolute left-1/2 top-1/2 -ml-[3px] -mt-[3px] h-1.5 w-1.5 rounded-full ${i % 2 ? 'bg-rose-300' : 'bg-rose-500'}`}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, opacity: 0, scale: 0.4 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
          />
        );
      })}
    </span>
  );
}
