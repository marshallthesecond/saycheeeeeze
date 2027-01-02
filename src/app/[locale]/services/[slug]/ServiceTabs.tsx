'use client';

// The two tabs of a service page (Marshall, 2027-01-02): About, the page as it
// was, and Samples, photos from real sessions in the galleries' mosaic.
//
// The pieces sit in different places of the page's grid, so the open tab lives
// in a small context: TabSwitch is the button pair under the description,
// OnTab shows its children on one tab only. On a computer the packages stay
// beside both; on a phone they belong to About.
//
// The open tab is in the address (#samples), so a link can open the page on
// it, a reload keeps it, and switching the language does too. Read through
// useSyncExternalStore: the server renders About, the address is read straight
// after.

import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Images, Info } from 'lucide-react';
import Lightbox from '@/src/components/common/Lightbox';
import PhotoGrid, { type Photo } from '@/src/components/common/PhotoGrid';
import { countVisit } from '@/src/components/common/VisitCounter';
import { useT } from '@/src/lib/i18n/LanguageProvider';

export type ServiceTab = 'about' | 'samples';

const SAMPLES_HASH = '#samples';
const listeners = new Set<() => void>();

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  window.addEventListener('hashchange', notify);
  window.addEventListener('popstate', notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener('hashchange', notify);
    window.removeEventListener('popstate', notify);
  };
}

const readTab = (): ServiceTab => (window.location.hash === SAMPLES_HASH ? 'samples' : 'about');

function writeTab(tab: ServiceTab): void {
  const url = `${window.location.pathname}${window.location.search}${tab === 'samples' ? SAMPLES_HASH : ''}`;
  window.history.replaceState(window.history.state, '', url);
  listeners.forEach((notify) => notify());
}

const TabContext = createContext<{ tab: ServiceTab; choose: (tab: ServiceTab) => void }>({ tab: 'about', choose: () => {} });

/** `tabs` false: a service with no samples is the About tab and no switch. */
export function ServiceTabsProvider({ tabs, children }: { tabs: boolean; children: React.ReactNode }) {
  const inAddress = useSyncExternalStore(subscribe, readTab, (): ServiceTab => 'about');
  const tab = tabs ? inAddress : 'about';
  const choose = useCallback((next: ServiceTab) => {
    if (next === readTab()) return;
    if (next === 'samples') countVisit('samples');
    writeTab(next);
  }, []);
  const value = useMemo(() => ({ tab, choose }), [tab, choose]);
  return <TabContext.Provider value={value}>{children}</TabContext.Provider>;
}

export function TabSwitch({ labels }: { labels: { group: string; about: string; samples: string } }) {
  const { tab, choose } = useContext(TabContext);
  const items = [
    { key: 'about' as const, name: labels.about, Icon: Info },
    { key: 'samples' as const, name: labels.samples, Icon: Images },
  ];
  return (
    <div
      role="tablist"
      aria-label={labels.group}
      className="relative inline-grid h-10 grid-cols-2 rounded-full bg-[#2a2a2a]"
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const next = tab === 'about' ? 'samples' : 'about';
        choose(next);
        document.getElementById(`service-tab-${next}`)?.focus();
      }}
    >
      {/* The ring of light round the open one; it slides to the other. */}
      <span aria-hidden data-on={tab} className="sc-tab-ring">
        <span />
      </span>
      {items.map(({ key, name, Icon }) => (
        <button
          key={key}
          id={`service-tab-${key}`}
          type="button"
          role="tab"
          aria-selected={tab === key}
          aria-controls={`service-panel-${key}`}
          tabIndex={tab === key ? 0 : -1}
          onClick={() => choose(key)}
          className={`relative z-10 inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-[13.5px] font-bold tracking-[-0.01em] transition-colors focus-visible:rounded-full ${
            tab === key ? 'text-white' : 'text-white/70 hover:text-white'
          }`}
        >
          <Icon aria-hidden className="size-4" strokeWidth={2} />
          {name}
        </button>
      ))}
    </div>
  );
}

/**
 * Its children on one tab only. `phoneOnly`: hidden on the other tab on a
 * phone, and always there from 1024px (the packages).
 * `panel`: this is what the tab's button controls.
 */
export function OnTab({
  tab: mine,
  phoneOnly = false,
  panel = false,
  className = '',
  children,
}: {
  tab: ServiceTab;
  phoneOnly?: boolean;
  panel?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const { tab } = useContext(TabContext);
  const here = tab === mine;
  return (
    <div
      {...(panel ? { id: `service-panel-${mine}`, role: 'tabpanel', 'aria-labelledby': `service-tab-${mine}` } : {})}
      className={`${className} ${here ? '' : phoneOnly ? 'max-lg:hidden' : 'hidden'}`}
    >
      {children}
    </div>
  );
}

/** As many at a time as an album shows. */
const PAGE = 24;

/** The samples: the galleries' mosaic, each photo opening in the same viewer. */
export function Samples({ photos, title, more }: { photos: Photo[]; title: string; more: { label: string; href: string } }) {
  const { t } = useT();
  const { tab } = useContext(TabContext);
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const step = useCallback((by: number) => setOpen((i) => (i === null ? i : (i + by + photos.length) % photos.length)), [photos.length]);
  const share = useMemo(
    () => ({ title, linkOf: () => `${window.location.origin}${window.location.pathname}${SAMPLES_HASH}` }),
    [title],
  );
  // Nothing of it is made before it is asked for: most people read About.
  if (tab !== 'samples') return null;

  return (
    <>
      <PhotoGrid photos={photos.slice(0, shown)} gap={6} onPhotoClick={setOpen} />
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {shown < photos.length && (
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE)}
            className="btn-glass flex h-10 items-center whitespace-nowrap px-5 text-[13px] font-semibold"
          >
            {t('gallery.loadMore')}
          </button>
        )}
        <Link href={more.href} className="whitespace-nowrap px-2 py-2 text-[13px] font-semibold text-accent-warm underline-offset-4 hover:underline">
          {more.label}
        </Link>
      </div>
      {/* Into <body>: the page's main part is a layer of its own under the top
          bar, and the viewer would open beneath it. */}
      {open !== null &&
        photos[open] &&
        createPortal(
          <Lightbox photos={photos} index={open} onClose={close} onPrev={() => step(-1)} onNext={() => step(1)} share={share} />,
          document.body,
        )}
    </>
  );
}
