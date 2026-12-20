"use client";

// The gallery's sidebar on a computer (from 1024px), 2026-12-20, at Marshall's
// request: "just like your sidebar", meaning Claude's. It sits on the right of
// the photographs and starts where they start, under the header and, in a
// client gallery, under the filter. It holds everything the bar over the
// photographs holds (Share, Download all, Select, Slideshow, the layout), the
// sets, the selection once there is one, and "Ask for a change". It follows the
// page down (sticky), as tall as the window.
//
// A phone and a tablet keep the bar; this is hidden below 1024px, and the bar
// is hidden from there up (AlbumView).
//
// Like Claude's, it folds into a narrow strip of icons (the button at its top
// right) and remembers that in this browser. Folded, the floating selection
// bar comes back, since the strip has no room for the selection.
//
// Rows: an icon and a word, 36px, the open one filled. Section names in plain
// muted words, no capitals. Black like the page since 2026-12-20 (it had the
// Studio's dark wine sidebar colour on the first day), with a thin edge.

import type { ComponentType, ReactNode } from "react";
import {
  CheckSquare,
  Download,
  Layers,
  MessageCircleQuestion,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Share2,
  X,
} from "lucide-react";
import type { GridLayout } from "@/src/components/common/PhotoGrid";
import type { GallerySet } from "@/src/lib/gallery-sets";

export interface SidebarLayout {
  value: GridLayout;
  name: string;
  Icon: ComponentType<{ className?: string }>;
}

type Tx = (key: string, fallback: string) => string;

interface Props {
  tx: Tx;
  title: string;
  /** "42 photos", under the title. */
  countLine: string;
  open: boolean;
  onToggle: () => void;

  onShare: () => void;
  downloadEnabled: boolean;
  /** "Download all", or the running count while a download is under way. */
  downloadLabel: string;
  downloadBusy: boolean;
  onDownloadAll: () => void;
  selectionMode: boolean;
  onToggleSelection: () => void;
  onSlideshow: () => void;

  layouts: SidebarLayout[];
  layout: GridLayout;
  onLayout: (next: GridLayout) => void;

  sets: GallerySet[];
  setCounts: number[];
  activeSet: number;
  onChooseSet: (index: number) => void;

  selectedCount: number;
  allSelected: boolean;
  onShareSelected: () => void;
  onDownloadSelected: () => void;
  onAskSelected: () => void;
  onSelectAll: () => void;
  onClearSelection: () => void;

  onAsk: () => void;
}

const ROW =
  "flex min-h-9 w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] font-medium leading-snug transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50";
const ROW_IDLE = "text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-foreground";
const ROW_ON = "bg-sidebar-accent text-sidebar-foreground";
const ICON = "h-4 w-4 shrink-0";

function Row({
  icon,
  children,
  onClick,
  on = false,
  pressed,
  current,
  disabled,
  trailing,
}: {
  icon?: ReactNode;
  children: ReactNode;
  onClick: () => void;
  on?: boolean;
  /** For a switch (Select, a layout): aria-pressed. */
  pressed?: boolean;
  /** For the open set: aria-current. */
  current?: boolean;
  disabled?: boolean;
  trailing?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-current={current ? "true" : undefined}
      className={`${ROW} ${on ? ROW_ON : ROW_IDLE}`}
    >
      {icon}
      {/* A long set name wraps; nothing is cut short. */}
      <span className="min-w-0 flex-1 break-words">{children}</span>
      {trailing}
    </button>
  );
}

function Section({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 pt-4">
      <p className="px-2.5 pb-1 text-[12px] font-medium text-muted-foreground">{name}</p>
      {children}
    </div>
  );
}

/** A square icon button for the folded strip; its name is its tooltip. */
function Strip({
  label,
  onClick,
  on = false,
  pressed,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  on?: boolean;
  pressed?: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={`grid size-9 shrink-0 place-items-center rounded-lg transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 ${
        on ? ROW_ON : ROW_IDLE
      }`}
    >
      {children}
    </button>
  );
}

export default function GallerySidebar(p: Props) {
  const { tx } = p;
  const toolsName = tx("gallery.tools", "Gallery tools");
  const askName = tx("gallery.askChange", "Ask for a change");
  const hideName = tx("gallery.hideSidebar", "Hide sidebar");
  const showName = tx("gallery.showSidebar", "Show sidebar");

  // Under the fixed top bar (2.5rem and the notch) with 0.75rem of air, and
  // down to 0.75rem above the window's foot.
  const place =
    "sticky top-[calc(2.5rem+env(safe-area-inset-top)+0.75rem)] mt-3 hidden h-[calc(100dvh-2.5rem-env(safe-area-inset-top)-1.5rem)] shrink-0 flex-col rounded-2xl bg-background text-sidebar-foreground ring-1 ring-sidebar-border lg:flex";

  if (!p.open) {
    return (
      <aside aria-label={toolsName} data-sidebar="folded" className={`${place} w-14 items-center gap-1 py-2`}>
        <Strip label={showName} onClick={p.onToggle}>
          <PanelRightOpen className={ICON} />
        </Strip>
        <span aria-hidden className="my-1 h-px w-6 bg-sidebar-border" />
        {p.downloadEnabled && (
          <Strip label={p.downloadLabel} onClick={p.onDownloadAll} disabled={p.downloadBusy}>
            <span className="grid size-6 place-items-center rounded-full bg-primary text-primary-foreground">
              <Download className="h-3.5 w-3.5" />
            </span>
          </Strip>
        )}
        <Strip label={tx("gallery.share", "Share")} onClick={p.onShare}>
          <Share2 className={ICON} />
        </Strip>
        <Strip
          label={tx("gallery.select", "Select")}
          onClick={p.onToggleSelection}
          on={p.selectionMode}
          pressed={p.selectionMode}
        >
          <CheckSquare className={ICON} />
        </Strip>
        <Strip label={tx("gallery.slideshow", "Slideshow")} onClick={p.onSlideshow}>
          <Play className={ICON} />
        </Strip>
        {p.sets.length > 0 && (
          // The sets need their names: this opens the sidebar on them.
          <Strip label={tx("gallery.sets", "Sets")} onClick={p.onToggle}>
            <Layers className={ICON} />
          </Strip>
        )}
        <span aria-hidden className="my-1 h-px w-6 bg-sidebar-border" />
        {p.layouts.map(({ value, name, Icon }) => (
          <Strip
            key={value}
            label={name}
            onClick={() => p.onLayout(value)}
            on={p.layout === value}
            pressed={p.layout === value}
          >
            <Icon className={ICON} />
          </Strip>
        ))}
        <div className="mt-auto">
          <Strip label={askName} onClick={p.onAsk}>
            <MessageCircleQuestion className={ICON} />
          </Strip>
        </div>
      </aside>
    );
  }

  return (
    <aside aria-label={toolsName} data-sidebar="open" className={`${place} w-[300px]`}>
      {/* The gallery's name and the fold button, as Claude's has its name
          and its own. */}
      <div className="flex shrink-0 items-start justify-between gap-2 px-3 pb-1 pt-3">
        <div className="min-w-0 px-1 pt-0.5">
          <p className="break-words text-[14px] font-semibold leading-snug">{p.title}</p>
          <p className="text-[12px] text-muted-foreground">{p.countLine}</p>
        </div>
        <Strip label={hideName} onClick={p.onToggle}>
          <PanelRightClose className={ICON} />
        </Strip>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex flex-col gap-0.5 pt-2">
          {p.downloadEnabled && (
            // The first row, as Claude's "New chat": a red disc for its icon.
            <Row
              onClick={p.onDownloadAll}
              disabled={p.downloadBusy}
              icon={
                <span className="-ml-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
                  <Download className="h-3.5 w-3.5" />
                </span>
              }
            >
              <span className={p.downloadBusy ? "tabular-nums" : ""}>{p.downloadLabel}</span>
            </Row>
          )}
          <Row icon={<Share2 className={ICON} />} onClick={p.onShare}>
            {tx("gallery.share", "Share")}
          </Row>
          <Row
            icon={<CheckSquare className={ICON} />}
            onClick={p.onToggleSelection}
            on={p.selectionMode}
            pressed={p.selectionMode}
          >
            {tx("gallery.select", "Select")}
          </Row>
          <Row icon={<Play className={ICON} />} onClick={p.onSlideshow}>
            {tx("gallery.slideshow", "Slideshow")}
          </Row>
        </div>

        {p.selectedCount > 0 && (
          <Section name={tx("gallery.selectedCount", "{n} selected").replace("{n}", String(p.selectedCount))}>
            <Row icon={<Share2 className={ICON} />} onClick={p.onShareSelected}>
              {tx("gallery.share", "Share")}
            </Row>
            {p.downloadEnabled && (
              <Row icon={<Download className={ICON} />} onClick={p.onDownloadSelected} disabled={p.downloadBusy}>
                {p.downloadBusy ? p.downloadLabel : tx("gallery.download", "Download")}
              </Row>
            )}
            <Row icon={<MessageCircleQuestion className={ICON} />} onClick={p.onAskSelected}>
              {tx("gallery.ask", "Ask")}
            </Row>
            <Row icon={<CheckSquare className={ICON} />} onClick={p.allSelected ? p.onClearSelection : p.onSelectAll}>
              {p.allSelected ? tx("gallery.none", "None") : tx("gallery.all", "All")}
            </Row>
            <Row icon={<X className={ICON} />} onClick={p.onClearSelection}>
              {tx("gallery.clear", "Clear selection")}
            </Row>
          </Section>
        )}

        {p.sets.length > 0 && (
          <Section name={tx("gallery.sets", "Sets")}>
            {p.sets.map((s, i) => (
              <Row
                key={s.id}
                onClick={() => p.onChooseSet(i)}
                on={i === p.activeSet}
                current={i === p.activeSet}
                trailing={
                  <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{p.setCounts[i]}</span>
                }
              >
                {s.label}
              </Row>
            ))}
          </Section>
        )}

        <Section name={tx("gallery.layout", "Layout")}>
          {p.layouts.map(({ value, name, Icon }) => (
            <Row
              key={value}
              icon={<Icon className={ICON} />}
              onClick={() => p.onLayout(value)}
              on={p.layout === value}
              pressed={p.layout === value}
            >
              {name}
            </Row>
          ))}
        </Section>
      </div>

      {/* At the foot, where Claude's has the account: the way to reach him. */}
      <div className="shrink-0 border-t border-sidebar-border p-2">
        <Row icon={<MessageCircleQuestion className={ICON} />} onClick={p.onAsk}>
          {askName}
        </Row>
      </div>
    </aside>
  );
}
