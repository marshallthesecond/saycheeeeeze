import type { Metadata, Viewport } from "next";
import {
  IBM_Plex_Sans,
  IBM_Plex_Mono,
  Instrument_Serif,
  Playfair_Display,
  Sofia_Sans_Extra_Condensed,
  Unbounded,
} from "next/font/google";
import { ThemeProvider } from "@/src/components/theme-provider";
import { SITE_URL } from "@/src/lib/site-url";
import { DARK_ONLY } from "@/src/lib/theme";
import "./globals.css";

// Four fonts, site-wide, and a fifth only for pictures made for stories:
//   IBM Plex Sans    — body copy         (--font-sans)
//   Instrument Serif — display headings  (--font-serif)
//   IBM Plex Mono    — eyebrows / labels (--font-mono)
//   Unbounded        — the lines under Home's "Plan your shoot" and the name
//                      on a shared postcard (--font-accent)
//   Sofia Sans Extra Condensed: a cover's masthead and a poster's name in
//                      src/lib/stories (--font-tall). Not preloaded: a visitor
//                      who makes no story never downloads it.
//
// Instrument Serif has no Cyrillic, so every display headline in /ru was
// falling back to a system serif. The root layout doesn't receive the locale,
// so instead of detecting it the two faces are stacked in globals.css: the
// browser uses Instrument Serif for Latin and falls through to the Cyrillic
// face for Cyrillic glyphs. No JS, no flash, no per-locale branching. Prata
// and Cormorant are the other candidates if you want a different pairing.
const plexSans = IBM_Plex_Sans({
  // 700 is what the About hero headline renders at; without it the browser
  // synthesises a fake bold and the display type looks smeared.
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-sans",
  subsets: ["latin", "cyrillic"],
});

const plexMono = IBM_Plex_Mono({
  weight: ["400", "500"],
  variable: "--font-mono",
  subsets: ["latin", "cyrillic"],
});

const instrumentSerif = Instrument_Serif({
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-serif-latin",
  subsets: ["latin"],
});

// Cyrillic only, so its metrics only have to agree with Instrument Serif
// closely enough that RU headlines don't look heavier. Check one at 44px
// before swapping the family.
const cyrillicSerif = Playfair_Display({
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-serif-cyrillic",
  subsets: ["cyrillic"],
});

// Instead of the serif italic, which looked machine-made (Marshall,
// 2027-01-02). One family drawn for Latin and Cyrillic together, so Russian
// gets the same letters and not a stand-in. To try another: change the import
// and this call, the name stays --font-accent.
const accent = Unbounded({
  variable: "--font-accent",
  subsets: ["latin", "cyrillic"],
});

const tall = Sofia_Sans_Extra_Condensed({
  variable: "--font-tall",
  subsets: ["latin", "cyrillic"],
  preload: false,
});

// metadataBase resolves relative OG image paths to absolute URLs, which social
// platforms require — without it, shared links show no preview image.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    // Child pages set just their own name; this appends the brand.
    default: "saycheeeeeze · Photography in Tashkent",
    template: "%s · saycheeeeeze",
  },
  description:
    "Shamshod with a Camera — portrait, graduation and model-test photography in Tashkent. Book a session or browse the work.",
  applicationName: "saycheeeeeze",
  authors: [{ name: "saycheeeeeze" }],
  // Aimed at the work actually on offer, not weddings.
  keywords: [
    "photographer Tashkent", "portrait photographer Tashkent",
    "graduation photos Tashkent", "model test Tashkent",
    "фотограф Ташкент", "фотограф на выпускной Ташкент",
    "fotograf Toshkent", "bitiruv fotosessiya Toshkent",
  ],
  openGraph: {
    type: "website",
    siteName: "saycheeeeeze",
    // Follows defaultLocale: what a link preview announces itself as when
    // nothing more specific applies.
    locale: "ru_UZ",
    alternateLocale: ["en_US", "uz_UZ"],
    title: "saycheeeeeze · Photography in Tashkent",
    description: "Portraits, graduation and model tests in Tashkent.",
    // For the pages that say nothing of their own (src/app/og).
    images: [{ url: "/og/home.jpg", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: "saycheeeeeze · Photography in Tashkent",
    description: "Portraits, graduation and model tests in Tashkent.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

// viewportFit "cover" gives the site the full screen on notched phones and
// enables the env(safe-area-inset-*) values BottomNav needs to stay clear of
// the iOS home indicator.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5, // don't trap users who need to pinch-zoom
  viewportFit: "cover",
  // One per scheme, matching --background in globals.css (cream #F5ECE1 and
  // black #000000, wine-black #1E1517 until 2026-12-15). Must track those
  // tokens — a mismatch shows up as Android/Safari browser chrome in a
  // visibly different colour from the page.
  // Media queries are exact here because the site has no theme toggle: it
  // follows the system, which is precisely what these queries read.
  // While the site is dark only (src/lib/theme.ts) the bar is always the
  // dark one, whatever the device asks for.
  themeColor: DARK_ONLY
    ? "#000000"
    : [
        { media: "(prefers-color-scheme: light)", color: "#F5ECE1" },
        { media: "(prefers-color-scheme: dark)", color: "#000000" },
      ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      // Hardcoded because this layout sits ABOVE [locale] and never receives
      // it. "ru" is the default locale, so it is right for most visitors and
      // wrong for /en and /uz. The real fix is to make [locale]/layout.tsx the
      // root layout — Next allows a root layout under a dynamic segment — and
      // read the locale from params here.
      lang="ru"
      className={`${plexSans.variable} ${plexMono.variable} ${instrumentSerif.variable} ${cyrillicSerif.variable} ${accent.variable} ${tall.variable} antialiased`}
      // No "dark" class here: next-themes adds .dark or .light from the
      // system preference, in a script that runs before first paint, together
      // with style="color-scheme: …" so native controls and scrollbars match.
      // A hardcoded class would pin every visitor to dark and fight that
      // script. That script is also why the attributes differ from the server
      // render: React then finds an attribute the
      // server never rendered and logs a mismatch on every page load.
      //
      // suppressHydrationWarning is the documented fix and covers this
      // element's own attributes only; a real mismatch inside the tree is
      // still reported.
      suppressHydrationWarning
      // Tells Next the smooth scrolling in globals.css is deliberate.
      data-scroll-behavior="smooth"
    >
      <body className="bg-background">
        <ThemeProvider>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}