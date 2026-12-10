import { Flame, History, Mic, Settings, Shield, Smartphone } from 'lucide-react';
import { motion } from 'motion/react';
import type { NavTab } from '../types';

interface NavigationChromeProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  shieldArmed: boolean;
  onQuickTest: () => void;
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  mobileLabel: string;
  icon: typeof Shield;
}[] = [
  { id: 'shield', label: 'Shield', mobileLabel: 'Shield', icon: Shield },
  { id: 'simulator', label: 'Live Test', mobileLabel: 'Live', icon: Smartphone },
  { id: 'voice', label: 'Voice & AI', mobileLabel: 'Voice', icon: Mic },
  { id: 'log', label: 'Roast Log', mobileLabel: 'Log', icon: History },
  { id: 'settings', label: 'Settings', mobileLabel: 'Settings', icon: Settings },
];

export function DesktopTopBar({
  activeTab,
  onSelectTab,
  shieldArmed,
  onQuickTest,
}: NavigationChromeProps) {
  return (
    <header className="hidden md:flex sticky top-0 z-30 items-center justify-between gap-8 px-6 lg:px-10 h-16 bg-[#0A0B0E]/82 backdrop-blur-xl border-b border-white/[0.08]">
      <button
        type="button"
        onClick={() => onSelectTab('shield')}
        className="font-display text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D1C] rounded-md"
      >
        <Flame className="w-5 h-5 text-[#FF4D1C]" aria-hidden="true" />
        <span>SnapOut</span>
      </button>

      <nav aria-label="Primary" className="flex items-center gap-7">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D1C] rounded ${
                isActive ? 'text-white' : 'text-[#9BA1AE] hover:text-white'
              }`}
            >
              {item.label}
              {isActive && (
                <motion.span
                  layoutId="desktop-nav-indicator"
                  transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-[#FF4D1C] rounded-full"
                />
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center shrink-0">
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={{ duration: 0.12 }}
          onClick={onQuickTest}
          className="px-4 py-2 min-h-[40px] rounded-xl bg-[#FF4D1C] hover:bg-[#FF5E33] text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors shadow-[0_8px_20px_-8px_rgba(255,77,28,0.65)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {shieldArmed ? 'Test Live Lock' : 'Arm & Test'}
        </motion.button>
      </div>
    </header>
  );
}

export function MobileTopBar({
  activeTab,
  shieldArmed,
  onQuickTest,
}: Pick<NavigationChromeProps, 'activeTab' | 'shieldArmed' | 'onQuickTest'>) {
  const titleMap: Record<NavTab, string> = {
    shield: 'SnapOut',
    simulator: 'Live Scroll Test',
    voice: 'Voice & AI',
    log: 'Roast Log',
    settings: 'Settings',
  };

  return (
    <header className="md:hidden sticky top-0 z-30 safe-top safe-x bg-[#0A0B0E]/90 backdrop-blur-xl border-b border-white/[0.08]">
      <div className="flex items-center justify-between gap-3 px-4 h-[52px]">
        <div className="flex items-center gap-2 min-w-0">
          <Flame className="w-5 h-5 text-[#FF4D1C] shrink-0" aria-hidden="true" />
          <span className="font-display text-base font-bold tracking-tight text-white truncate">
            {titleMap[activeTab]}
          </span>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.95 }}
          onClick={onQuickTest}
          className="px-3.5 min-h-[38px] rounded-xl bg-[#FF4D1C] text-white text-xs font-semibold whitespace-nowrap shrink-0"
        >
          {activeTab === 'simulator'
            ? shieldArmed
              ? 'Shield Armed'
              : 'Shield Off'
            : 'Test Lock'}
        </motion.button>
      </div>
    </header>
  );
}

export function MobileBottomNav({
  activeTab,
  onSelectTab,
}: Pick<NavigationChromeProps, 'activeTab' | 'onSelectTab'>) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 safe-bottom safe-x bg-[#0E1015]/94 backdrop-blur-xl border-t border-white/[0.08]"
    >
      <div className="h-[60px] grid grid-cols-5 items-center px-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-h-[48px] gap-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D1C] rounded-lg ${
                isActive ? 'text-[#FF4D1C]' : 'text-[#8A91A0] hover:text-white'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="mobile-nav-indicator"
                  transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-0.5 bg-[#FF4D1C] rounded-full"
                />
              )}
              <Icon className="w-5 h-5" strokeWidth={isActive ? 2.4 : 1.8} aria-hidden="true" />
              <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                {item.mobileLabel}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
