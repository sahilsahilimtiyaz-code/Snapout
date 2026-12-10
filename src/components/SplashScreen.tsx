import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

interface SplashScreenProps {
  visible: boolean;
  onComplete: () => void;
}

const BOOT_STAGES = [
  'Arming Android Accessibility Shield',
  'Loading AI Roast & Voice Stack',
  'SnapOut Ready',
];

export function SplashScreen({ visible, onComplete }: SplashScreenProps) {
  const [stageIndex, setStageIndex] = useState(0);

  useEffect(() => {
    if (!visible) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      onComplete();
      return;
    }

    const t1 = window.setTimeout(() => setStageIndex(1), 420);
    const t2 = window.setTimeout(() => setStageIndex(2), 860);
    const t3 = window.setTimeout(() => onComplete(), 1280);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [visible, onComplete]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="snapout-splash"
          role="status"
          aria-label="Loading SnapOut"
          data-testid="snapout-splash"
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            scale: 1.03,
            filter: 'blur(8px)',
            transition: { duration: 0.42, ease: [0.16, 1, 0.3, 1] },
          }}
          className="fixed inset-0 z-50 bg-[#07080B] flex flex-col items-center justify-center px-6 select-none overflow-hidden"
        >
          {/* Subtle architectural warm ember aura behind emblem */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute w-[360px] h-[360px] rounded-full opacity-35 blur-3xl ember-breathe"
            style={{
              background:
                'radial-gradient(circle, rgba(255,77,28,0.34) 0%, rgba(255,122,48,0.10) 42%, rgba(7,8,11,0) 72%)',
            }}
          />

          <div className="relative flex flex-col items-center">
            {/* Machined Titanium Squircle + SnapOut Fire Emblem */}
            <motion.div
              initial={{ opacity: 0, scale: 0.86, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-24 h-24 rounded-[28px] bg-gradient-to-b from-[#1A1D26] to-[#0F1117] border border-white/[0.12] flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_22px_50px_-14px_rgba(255,77,28,0.35)]"
            >
              <svg
                viewBox="0 0 64 64"
                className="w-12 h-12"
                fill="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient
                    id="snapoutFlameOuter"
                    x1="32"
                    y1="6"
                    x2="32"
                    y2="58"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#FF8A3D" />
                    <stop offset="52%" stopColor="#FF4D1C" />
                    <stop offset="100%" stopColor="#D92D14" />
                  </linearGradient>
                  <linearGradient
                    id="snapoutFlameCore"
                    x1="32"
                    y1="26"
                    x2="32"
                    y2="54"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#FFF0C2" />
                    <stop offset="100%" stopColor="#FF9642" />
                  </linearGradient>
                </defs>
                <motion.path
                  d="M34.4 7.5C35.2 15.8 43.8 19.6 47.4 27.6C50.9 35.4 48.2 46.8 40.6 52.3C36.6 55.2 31.4 56.2 26.5 55C18.3 53 13 44.8 13.8 36.2C14.3 30.8 17.5 25.8 21.1 22.2C20.5 26.8 22.8 29.7 25.3 30.5C23.5 22.4 27.1 13.2 34.4 7.5Z"
                  fill="url(#snapoutFlameOuter)"
                  initial={{ scale: 0.92, opacity: 0.8 }}
                  animate={{ scale: [0.97, 1.03, 0.99], opacity: 1 }}
                  transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                  style={{ transformOrigin: '32px 36px' }}
                />
                <motion.path
                  d="M33.2 28.4C33.8 33.4 38.6 35.8 39.8 40.8C40.9 45.6 37.6 50.6 32.3 51.3C27.2 52 22.8 47.7 23.4 42.3C23.8 38.8 26.2 36.1 28.5 34.4C28.3 36.9 29.5 38.4 31 38.8C30.2 34.9 31.1 31.2 33.2 28.4Z"
                  fill="url(#snapoutFlameCore)"
                  initial={{ scale: 0.94 }}
                  animate={{ scale: [0.95, 1.05, 0.96] }}
                  transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }}
                  style={{ transformOrigin: '32px 42px' }}
                />
              </svg>
            </motion.div>

            {/* Brand Wordmark */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="mt-6 text-center"
            >
              <p className="font-display text-3xl font-extrabold tracking-[-0.03em] text-white">
                SnapOut
              </p>
              <p className="text-xs text-[#8E95A4] mt-1 tracking-tight">
                AI Anti-Doomscroll Guardian
              </p>
            </motion.div>

            {/* Modern SaaS Frosted Loading Bar directly below fire logo */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="mt-8 w-56 flex flex-col items-center gap-3"
            >
              <div className="relative w-full h-[3.5px] rounded-full bg-white/[0.08] overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 1.15, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: 'left center' }}
                  className="absolute inset-0 rounded-full bg-gradient-to-r from-[#FF4D1C] via-[#FF7A3D] to-[#FFB36B]"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/75 to-transparent saas-shimmer"
                />
              </div>

              <div className="h-4 overflow-hidden flex items-center justify-center">
                <AnimatePresence mode="wait">
                  <motion.p
                    key={stageIndex}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="text-[11px] font-medium text-[#9BA1AE] tracking-tight"
                  >
                    {BOOT_STAGES[stageIndex]}
                  </motion.p>
                </AnimatePresence>
              </div>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
