import type { Metadata } from 'next';
import { draftMode } from 'next/headers';
import { notFound } from 'next/navigation';
import Image from 'next/image';
import {
  Check, CalendarDays, Quote,
  Camera, User, Users, Baby, MapPin, Shirt, Globe, Wand2, GraduationCap,
} from 'lucide-react';
import type { LucideProps } from 'lucide-react';
import {
  getAllServiceSlugs,
  offeredGroups,
  pickLocale,
  pickLocaleOpt,
} from '@/src/lib/services';
import { getLiveService } from '@/src/lib/live-services';
import { previewService } from '@/src/lib/studio/services';
import type {
  Localized,
  ResolvedAudience,
  ResolvedFAQ,
  ResolvedPackageGroup,
  ServiceData,
} from '@/src/lib/services';
import {
  formatDelivery,
  formatPhotoCount,
  formatPhotoCountShort,
  packageDuration,
} from '@/src/lib/service-format';
import { getDictionary } from '@/src/lib/i18n/dictionaries';
import { isLocale, defaultLocale, type Locale } from '@/src/lib/i18n/config';
import { ogImages } from '@/src/lib/og-card';
import { alternatesFor, cityName, ogLocale, titleInCity, SITE_URL } from '@/src/lib/seo';
import { getMixedAlbumPhotos, getPhotosByPaths, getPlacements, getPortfolioPhotos } from '@/src/lib/albums';
import { HERO_STACK_COUNT, RAIL_COUNT, servicePlace } from '@/src/lib/placements';
import type { AlbumPhoto, PortfolioPhoto } from '@/src/lib/albums';
import { bunnyUrl } from '@/src/lib/bunny-url';
import {
  blurStyle,
  downloadSrc,
  fallbackSrc,
  fallbackSrcUpTo,
  hasLadder,
  srcSet,
  srcSetUpTo,
} from '@/src/lib/ladder';
import FAQList from './FAQList';
import ServiceEventBlock from './ServiceEventBlock';
import ServicePackages from './ServicePackages';
import ServiceNotice from './ServiceNotice';
import ServiceHero from './ServiceHero';
import ServiceHeroStack from './ServiceHeroStack';
import PreviewBar from './PreviewBar';
import type { HeroFrame, HeroImage } from './ServiceHeroStack';
import {
  AudienceOnly,
  AudienceProvider,
  AudienceText,
  AudienceToggle,
} from './ServiceAudience';
import { OnTab, Samples, ServiceTabsProvider, TabSwitch } from './ServiceTabs';
import StickyHeader from '@/src/components/common/StickyHeader';
import { accentText } from './accent';

/** Photos in the Samples tab, at most. An album's own page has the rest. */
const SAMPLES_MAX = 60;

/** The horizontal examples rail under the packages. */
const RAIL_SIZES = '(max-width: 768px) 45vw, 224px';

const iconMap: Record<string, React.ComponentType<LucideProps>> = {
  Camera, User, Users, Baby, MapPin, Shirt, Globe, Wand2, CalendarDays, GraduationCap,
};

export function generateStaticParams() {
  return getAllServiceSlugs().map((slug) => ({ slug }));
}

/**
 * The service this page shows: as published, with the Studio's content laid
 * over the code (see live-services.ts). None when it is turned off.
 *
 * In preview (draft mode, from the Studio's Preview button) and signed in to
 * the Studio: the draft, shown even when the service is off.
 */
async function serviceFor(slug: string): Promise<{ service: ServiceData; preview: boolean } | null> {
  if ((await draftMode()).isEnabled) {
    const draft = await previewService(slug);
    if (draft) return { service: draft, preview: true };
  }
  const live = await getLiveService(slug);
  return live && !live.off ? { service: live, preview: false } : null;
}

/** CSS object-position for the cover's focus point. */
function focusOf(service: ServiceData): string | undefined {
  const f = service.coverFocus;
  return f && (f.x !== 50 || f.y !== 50) ? `${f.x}% ${f.y}%` : undefined;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; locale: string }>;
}): Promise<Metadata> {
  const { slug, locale } = await params;
  const found = await serviceFor(slug);
  if (!found) return { title: 'Service not found' };
  const { service } = found;

  // Metadata is part of the page. A Russian search result with an English
  // title is the same bug as an English heading, except it happens before
  // anyone has arrived.
  const title = pickLocale(service.title, locale);
  const tagline = pickLocale(service.tagline, locale);
  const description = pickLocale(service.description, locale);

  // AND THE CITY GOES IN THE TITLE. These pages shipped as "Портретная съёмка
  // · saycheeeeeze" — the one line a search result is built from, on a site
  // whose whole ranking problem is "фотограф в Ташкенте", and it did not say
  // Ташкент. Everything routed through PAGE_COPY in seo.ts already carries the
  // city; the service pages were localised for language in an earlier pass and
  // never for place.
  //
  // The root layout appends " · saycheeeeeze", so the longest of these lands
  // around fifty characters — inside the sixty Google shows before it cuts,
  // and the keyword is at the front where a cut cannot reach it.
  const titleWithCity = titleInCity(title, locale as Locale);

  // The shared link's picture: the cover and the first picks, drawn by /og at
  // the size and weight the apps want. (It was the cover's full JPEG, several
  // megabytes, which WhatsApp does not show.)
  const images = await ogImages(`service/${slug}`, titleWithCity);

  return {
    title: titleWithCity,
    description,
    alternates: alternatesFor(locale as Locale, `/services/${slug}`),
    // What a student actually types. The root layout carries the site-wide
    // terms; these are this service's, in all three languages — the student
    // searches in English, their parent in Russian, plenty of both in Uzbek.
    ...(service.keywords?.length ? { keywords: service.keywords } : {}),
    openGraph: {
      title: `${titleWithCity} · saycheeeeeze`,
      description: tagline,
      type: 'article',
      url: `${SITE_URL}/${locale}/services/${slug}`,
      siteName: 'saycheeeeeze',
      locale: ogLocale(locale as Locale),
      ...(images ? { images } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: `${titleWithCity} · saycheeeeeze`,
      description: tagline,
      ...(images ? { images: images.map((i) => i.url) } : {}),
    },
  };
}

/**
 * The widest rung the audience band may load.
 *
 * That band is roughly 80px tall, the photograph inside it never rises above
 * 0.9 opacity, and a gradient runs over the whole thing. 720 is the top of
 * GRID_WIDTHS — "never displayed above ~720 CSS px" — which is exactly this
 * band's case, and it keeps the file in the tens of kilobytes instead of
 * letting a retina desktop pull the 2048 rung for decoration.
 */
const AUDIENCE_BACKDROP_MAX = 720;

/**
 * Caps for the stack hero.
 *
 * The ground is full-bleed but sits at 55% opacity under two gradients and a
 * fan of photographs, so the 2048 rung buys nothing a 1440 one does not — and
 * it is the LCP image, where those bytes are the most expensive on the page.
 * The frames are 96px on a phone and 152px on a laptop; 480 covers both at 2x
 * with a rung to spare.
 */
const HERO_GROUND_MAX = 1440;
const HERO_FRAME_MAX = 480;

/**
 * A photo row → the plain strings a presentational component needs.
 *
 * `undefined` for a photograph with no ladder row, and every caller treats that
 * as "render no image". Never bunnyUrl(): the Optimizer is off on the pull
 * zone, so a fallback URL serves the untouched source — which for this library
 * means a PNG in the tens of megabytes, at the top of the page.
 */
function ladderSources(photo: AlbumPhoto | undefined, maxWidth: number): HeroImage | undefined {
  if (!photo || !hasLadder(photo.ladder)) return undefined;
  return {
    avif: srcSetUpTo(photo.ladder, 'avif', maxWidth),
    webp: srcSetUpTo(photo.ladder, 'webp', maxWidth),
    fallback: fallbackSrcUpTo(photo.ladder, maxWidth),
    thumbhash: photo.thumbhash,
  };
}

/**
 * The photographs shown under "Best picks", in order of preference:
 *
 *   0. the Studio       — "Add to..." on a photo, in the order they were
 *                         added (photo_placements). Once that table exists
 *                         it replaces galleryPaths: taking every photo off a
 *                         page's list gives it the automatic choice below,
 *                         not the old list back.
 *   1. galleryPaths     — curated frame by frame, order preserved; only
 *                         before the placements migration
 *   2. galleryCategory  — everything from one Bunny folder
 *   3. an even spread of the portfolio
 *
 * Examples either argue for the service they sit under or against it; there is
 * no neutral, which is why an even spread of the whole portfolio is the last
 * resort rather than the default — it once put an espresso machine on the
 * graduation page.
 *
 * Hidden photos are skipped. `hidden` means a category excluded from the
 * portfolio in portfolio-exclude.json, and showing them here would override
 * that decision.
 *
 * The fallback is a placeholder, not a destination: a service still on it is a
 * service whose page has nothing of its own to show, which is worth noticing.
 */
async function pickExamples(
  service: ServiceData,
  pool: PortfolioPhoto[],
  count: number,
  cover: AlbumPhoto | undefined,
  /** Chosen in the Studio; null before the placements migration. */
  placed: AlbumPhoto[] | null,
): Promise<AlbumPhoto[]> {
  if (placed && placed.length > 0) return placed.slice(0, count);

  if (!placed && service.galleryPaths?.length) {
    const byPath = await getPhotosByPaths(service.galleryPaths);
    // Keep the author's order, and drop any path that no longer resolves rather
    // than rendering a hole.
    const picked = service.galleryPaths
      .map((path) => byPath[path])
      .filter(Boolean);
    if (picked.length > 0) return picked.slice(0, count);
  }

  const visible = pool.filter((p) => !p.hidden);

  if (service.galleryCategory) {
    const scoped = visible.filter((p) => p.category === service.galleryCategory);
    if (scoped.length > 0) return spread(scoped, count);
  }

  if (visible.length > 0) return spread(visible, count);
  return cover ? [cover] : [];
}

/** Up to `count` items, evenly spaced, so a long list is sampled not truncated. */
function spread<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  const step = items.length / count;
  return Array.from({ length: count }, (_, i) => items[Math.floor(i * step)]);
}

export default async function ServicePage({
  params,
}: {
  params: Promise<{ slug: string; locale: string }>;
}) {
  const { slug, locale } = await params;
  const found = await serviceFor(slug);
  if (!found) notFound();
  const { service, preview } = found;

  // Validated once. `locale` off the params is a string the router happens to
  // have matched; everything below that needs a real Locale — the dictionary,
  // the title, the alt text, the schema's city — takes this instead of casting
  // the raw param each time and disagreeing about the fallback.
  const loc: Locale = isLocale(locale) ? locale : defaultLocale;

  const dict = await getDictionary(loc);
  const s = dict.service;

  const Icon = iconMap[service.iconName] ?? Camera;

  // Whole photo records, not URL strings — as bunnyUrl() results this rail
  // was the last place still asking the Optimizer to resize eight full-size
  // originals per page. Services without matching albums fall back to the
  // service cover so the rail is never empty.
  const [albumPool, placements, sampleRows] = await Promise.all([
    getPortfolioPhotos(),
    getPlacements(),
    getMixedAlbumPhotos(service.sampleAlbums ?? [], SAMPLES_MAX),
  ]);
  // Only what the mosaic and the viewer read: every field here is sent to the browser.
  const samples = sampleRows.map(({ src, alt, width, height, ladder, thumbhash, fileName }) => ({ src, alt, width, height, ladder, thumbhash, fileName }));
  const hasSamples = samples.length > 0;

  // A storage path, so the hero goes through the same ladder as everything
  // else rather than being a 39 MB file in public/ resized on every cold
  // request. The audience band's backdrop rides along in the SAME query — two
  // paths is one round trip, and a second getPhotosByPaths() would be a second
  // cache entry for one extra row.
  const backdropPath = service.audience?.backdropPath;
  const groundPath = service.hero?.groundPath;
  // One query for every path this page resolves by hand. Duplicates are
  // harmless — `in` takes a set — and the graduation page deliberately reuses
  // the campus frame as both the hero ground and the audience band's texture.
  const photoRows = await getPhotosByPaths(
    [service.coverPath, backdropPath, groundPath].filter((p): p is string => Boolean(p)),
  );
  const cover = photoRows[service.coverPath];

  // The hero's fan takes the first three, and the rail asks for three more to
  // compensate rather than showing the same photographs twice on one page.
  // When the folder does not HAVE that many, the rail keeps its full eight and
  // the overlap is accepted: a five-photograph rail is a worse outcome than a
  // repeat, and this is precisely the case of a service whose folder is thin.
  const wantsStack = service.hero?.graphic === 'stack';
  const picks = await pickExamples(
    service,
    albumPool,
    wantsStack ? RAIL_COUNT + HERO_STACK_COUNT : RAIL_COUNT,
    cover,
    placements ? (placements[servicePlace(service.slug)] ?? []).map((p) => p.photo) : null,
  );
  const galleryPicks =
    wantsStack && picks.length > RAIL_COUNT ? picks.slice(HERO_STACK_COUNT) : picks.slice(0, RAIL_COUNT);

  const audienceBackdrop = ladderSources(
    backdropPath ? photoRows[backdropPath] : undefined,
    AUDIENCE_BACKDROP_MAX,
  );
  // Falls back to the cover when no ground is named — the cover is the one
  // photograph every service is guaranteed to have.
  const coverPosition = focusOf(service);
  const groundSources = ladderSources(
    photoRows[groundPath ?? service.coverPath],
    HERO_GROUND_MAX,
  );
  const heroGround = groundSources && coverPosition ? { ...groundSources, position: coverPosition } : groundSources;

  // packageGroups wins where both exist; a flat list is wrapped in one unnamed
  // group so the render path below is the same either way.
  const L = (value: Localized) => pickLocale(value, locale);

  // Every string the visitor reads, resolved once, here on the server where
  // `locale` already is. The client islands receive plain strings and never
  // learn about locales, which also keeps the dictionaries out of their
  // bundle. Miss one and /ru becomes a translated shell around an English
  // page — English FAQs, "1 hour" in the middle of a Russian price list.
  const title = L(service.title);
  const tagline = L(service.tagline);
  const description = L(service.description);

  /**
   * ALT TEXT, IN ONE LANGUAGE AT A TIME.
   *
   * The rail rendered `${title} example ${i + 1}` — "Портретная съёмка example
   * 1", a Russian page describing its own photographs half in English, on the
   * attribute Google Images reads. The hero was worse: bare `title`, so every
   * service cover on the site was alt-labelled with two or three words that
   * never said where any of it happened.
   *
   * Both now go through titleInCity(), which is where the city is declined
   * properly (`в Ташкенте`, `Toshkentda …`) rather than concatenated. That
   * makes the alt a real description of the photograph — what kind of session,
   * which city — which is also exactly the phrase someone types.
   *
   * These are generic by necessity: nothing in the database describes an
   * individual frame. If per-photo captions ever exist, this is the one place
   * to feed them in.
   */
  /**
   * WHAT THE RAIL IS CALLED.
   *
   * `galleryHeading` has been on ServiceData since the graduation page was
   * built, is set to 'references' there, and was read by NOBODY — this heading
   * was hardcoded to s.bestPicks, so the graduation rail has been labelled
   * "Лучшие работы" while the field that was meant to say otherwise sat in the
   * data doing nothing. The dictionary entries it wanted (service.references,
   * service.referencesSub) were written at the same time and have never
   * rendered either.
   *
   * The distinction is not cosmetic. "My best picks" claims the photographs
   * are mine and the best of them; "References" says they are the direction a
   * session can take. On a page whose rail is auto-sampled from a folder, the
   * second is often the only honest one.
   */
  const useReferences = service.galleryHeading === 'references';
  const railHeading = useReferences ? s.references : s.bestPicks;
  const railSub = useReferences ? s.referencesSub : s.bestPicksSub;

  const coverAlt = titleInCity(title, loc);
  const photoAlt = (n: number) =>
    s.photoAlt.replace('{title}', coverAlt).replace('{n}', String(n));

  // Down here rather than beside `picks` because the alt text needs the
  // resolved title, and an alt that says "Graduation Photography" on a Russian
  // page is the same bug as a heading that does.
  //
  // flatMap rather than map+filter: an empty array drops a photograph with no
  // ladder row outright. A hole in a three-card fan is a visible gap in the
  // composition, which a hole in an eight-card rail is not.
  const heroFrames: HeroFrame[] = wantsStack
    ? picks.slice(0, HERO_STACK_COUNT).flatMap((photo, i) => {
        const sources = ladderSources(photo, HERO_FRAME_MAX);
        return sources ? [{ ...sources, alt: `${title} — ${i + 1}` }] : [];
      })
    : [];
  const includes = service.includes.map(L);
  const howToPrepare = service.howToPrepare.map(L);
  const faqs: ResolvedFAQ[] = service.faqs.map((f) => ({
    question: L(f.question),
    answer: L(f.answer),
  }));
  const notice = service.notice
    ? { title: L(service.notice.title), body: L(service.notice.body) }
    : undefined;
  const proof = service.proof?.map((q) => ({
    // A name is not translated. It is their name.
    name: q.name,
    detail: pickLocaleOpt(q.detail, locale),
    quote: L(q.quote),
  }));
  // "moments" was printed raw in the photo hero's eyebrow — an English word in
  // every language, next to a heading the dictionary had already translated.
  const categoryLabel = dict.cat[service.category];
  const heroEyebrow = pickLocaleOpt(service.hero?.eyebrow, locale) ?? categoryLabel;

  // offeredGroups(), not service.packageGroups: a withdrawn group must not
  // appear as a tab on the page or as an Offer in the schema below. It still
  // resolves through findCatalogItem() so old bookings stay nameable — see
  // `retired` on ServicePackageGroup.
  const groupsOnOffer = offeredGroups(service);
  const packageGroups: ResolvedPackageGroup[] = (
    groupsOnOffer.length > 0
      ? groupsOnOffer
      // `packages` is optional now — a service with packageGroups has none —
        // so this fallback has to tolerate its absence rather than assume it.
      : [{ key: 'default', title: '', blurb: '', packages: service.packages ?? [] }]
  ).map((g) => ({
    ...g,
    // Hidden or deleted in the Studio: off the page, still bookable by id for
    // the bookings already made (see `retired` on ServicePackage).
    packages: g.packages.filter((p) => !p.retired),
  })).map((g) => ({
    key: g.key,
    title: L(g.title),
    blurb: L(g.blurb),
    // The length, the frame count and the turnaround are rendered from their
    // numbers rather than read from hand-written English — see service-format.
    packages: g.packages.map((pkg) => ({
      ...pkg,
      duration: packageDuration(pkg, locale),
      photos: formatPhotoCount(pkg.photos, locale),
      // The same count twice, long and short: the short one rides on every
      // collapsed row so the tiers can be compared, the long one stays in the
      // open panel. See formatPhotoCountShort.
      photosShort: formatPhotoCountShort(pkg.photos, locale),
      delivery: formatDelivery(pkg.delivery, locale),
      perks: pkg.perks?.map((perk) => L(perk)),
      note: pickLocaleOpt(pkg.note, locale),
      name: pickLocaleOpt(pkg.name, locale),
      description: pickLocaleOpt(pkg.description, locale),
    })),
  }));

  // An explicit loop rather than Object.entries().map(): entries types its
  // values as `unknown` here, and the annotation that fixes that conflicts
  // with its own signature.
  let audience: ResolvedAudience | undefined;
  if (service.audience) {
    const rawGroups = service.audience.groups;
    let groups: Record<string, { title?: string; blurb?: string }> | undefined;
    if (rawGroups) {
      groups = {};
      for (const key of Object.keys(rawGroups)) {
        const v = rawGroups[key];
        groups[key] = {
          title: pickLocaleOpt(v.title, locale),
          blurb: pickLocaleOpt(v.blurb, locale),
        };
      }
    }
    audience = {
      prompt: pickLocale(service.audience.prompt, locale),
      eyebrow: pickLocaleOpt(service.audience.eyebrow, locale),
      description: pickLocaleOpt(service.audience.description, locale),
      groups,
    };
  }

  // Built here rather than inline in the JSX because it is rendered through
  // one of two wrappers depending on whether this service has an audience
  // switch, and duplicating eight props across both arms of a ternary is how
  // the two copies start to disagree.
  const eventBlock = service.event ? (
    <ServiceEventBlock
      date={service.event.date || undefined}
      label={L(service.event.label)}
      venue={pickLocaleOpt(service.event.venue, locale)}
      note={pickLocaleOpt(service.event.note, locale)}
      capacity={service.event.capacity}
      booked={service.event.booked}
      accent={service.accentColor}
      labels={{
        daysToGo: s.eventDaysToGo,
        today: s.eventToday,
        passed: s.eventPassed,
        dateTba: s.eventDateTba,
        spotsLeft: s.eventSpotsLeft,
        fullyBooked: s.eventFullyBooked,
      }}
    />
  ) : null;

  // The FAQs are already written and on the page; the schema is the free
  // half. Without it, a page that answers "how much is a graduation photoshoot
  // in Tashkent" exactly is invisible to the result that asks it.
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: f.answer },
    })),
  };

  /**
   * THE PRICES, MACHINE-READABLE.
   *
   * The FAQ schema above has been carrying this page alone. It tells a search
   * engine the page answers questions; it says nothing about what is being
   * sold, by whom, where, or for how much — so a page that answers "сколько
   * стоит фотосессия в Ташкенте" with three exact numbers was invisible to the
   * search that asks it.
   *
   * `provider` is an @id reference, not a copy. businessSchema() in seo.ts
   * already publishes the full LocalBusiness under `${SITE_URL}/#business`;
   * pointing at that node joins these offers to it instead of declaring a
   * second, slightly different business on every service page.
   *
   * Every price on the page goes in, flattened across the groups, because
   * graduation sells two kinds of session under one URL. The `url` is the same
   * link the row's button uses — the tier is in the query string, so a result
   * that surfaces one price lands on the form already holding it.
   *
   * No Offer where there are no packages: a service priced on request has no
   * price, and inventing an `offers: []` is a worse signal than silence.
   */
  const offers = packageGroups.flatMap((g) =>
    g.packages.map((pkg) => ({
      '@type': 'Offer',
      name: [g.title, pkg.name ?? pkg.duration].filter(Boolean).join(' · '),
      price: String(pkg.priceUzs),
      priceCurrency: 'UZS',
      availability: 'https://schema.org/InStock',
      url:
        `${SITE_URL}/${loc}/book?service=${encodeURIComponent(slug)}` +
        `&category=${encodeURIComponent(service.category)}` +
        (pkg.id ? `&package=${encodeURIComponent(pkg.id)}` : ''),
    })),
  );

  const serviceSchema = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: titleInCity(title, loc),
    serviceType: title,
    description,
    url: `${SITE_URL}/${loc}/services/${slug}`,
    ...(cover && hasLadder(cover.ladder)
      ? { image: downloadSrc(cover.ladder) }
      : { image: bunnyUrl(service.coverPath) }),
    provider: { '@type': 'LocalBusiness', '@id': `${SITE_URL}/#business` },
    areaServed: { '@type': 'City', name: cityName(loc) },
    ...(offers.length > 0 ? { offers } : {}),
  };

  // One <script> holding an array, rather than two tags. Both are valid
  // JSON-LD and parsers read either; one tag is one place to look when a
  // Rich Results test disagrees with the page.
  // No FAQPage without questions: an empty one is a worse signal than none.
  const pageSchema = faqs.length > 0 ? [faqSchema, serviceSchema] : [serviceSchema];

  return (
    // Everything inside stays a server component: a client provider can take
    // server-rendered children as a prop. Only <AudienceText> and the islands
    // reading the context are client-side.
    <AudienceProvider>
    <ServiceTabsProvider tabs={hasSamples}>
    <div className="min-h-screen bg-background text-foreground relative overflow-x-clip">
      {/* eslint-disable-next-line react/no-danger */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }}
      />

      {wantsStack ? (
        // A place, the work, the title. See ServiceHeroStack.
        <ServiceHeroStack
          title={title}
          tagline={tagline}
          Icon={Icon}
          eyebrow={<AudienceText base={heroEyebrow} alt={audience?.eyebrow} />}
          accent={service.accentColor}
          ground={heroGround}
          frames={heroFrames}
        />
      ) : service.hero ? (
        // No photograph — see ServiceHero for why, and for when to drop it.
        <ServiceHero
          title={title}
          tagline={tagline}
          Icon={Icon}
          eyebrow={
            <AudienceText base={heroEyebrow} alt={audience?.eyebrow} />
          }
          accent={service.accentColor}
        />
      ) : (
        // Full-bleed cover photo melting into the page: no rounded card, no
        // seam, the image is the header. A JS comment rather than a JSX one
        // because a ternary branch holds one expression and {/* … */} is
        // itself an expression.
        <div
        // A hero has to say what this is and then get out of the way. At 44vh
        // it fills the top of the screen while leaving the first section
        // visible above the fold, which is what makes someone scroll; 62vh was
        // over half a phone screen before a single word appeared. Desktop
        // keeps more height because there's more of it to spend.
        className="relative w-full h-[44vh] min-h-70 max-h-95 sm:h-[52vh] sm:max-h-130"
        style={blurStyle(cover?.thumbhash)}
      >
        {cover && hasLadder(cover.ladder) ? (
          <picture>
            <source type="image/avif" sizes="100vw" srcSet={srcSet(cover.ladder, 'avif')} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={fallbackSrc(cover.ladder)}
              srcSet={srcSet(cover.ladder, 'webp')}
              sizes="100vw"
              alt={coverAlt}
              fetchPriority="high"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover"
              style={coverPosition ? { objectPosition: coverPosition } : undefined}
            />
          </picture>
        ) : (
          <Image
            src={bunnyUrl(service.coverPath)}
            alt={coverAlt}
            fill
            sizes="100vw"
            unoptimized
            className="object-cover"
            style={coverPosition ? { objectPosition: coverPosition } : undefined}
            priority
          />
        )}
        {/* Fade to the page ground — no colour. This used to run through the
            service's accent (13% at mid-height, 53% under the title) on its
            way to black: a red or blue cast across the lower half of the
            photograph. Photographs stay untinted, so it is now the page ground
            alone, cream or wine-black, and the title below is set in the
            theme's ink rather than white — by the time the text starts, the
            ground is most of what is behind it. */}
        <div
          aria-hidden
          className="absolute inset-0"
          style={{
            background: `linear-gradient(to bottom,
              transparent 0%,
              transparent 28%,
              color-mix(in oklab, var(--background) 45%, transparent) 46%,
              color-mix(in oklab, var(--background) 84%, transparent) 66%,
              var(--background) 88%)`,
          }}
        />

        {/* Title block sits at the bottom of the hero, Spotify-style */}
        {/* The icon tile moved ONTO the eyebrow line rather than sitting on
            its own row above it. Stacked, the tile, the category, the title and
            the tagline were four separate blocks of vertical rhythm inside a
            hero that is now shorter — the tile and the category are one thought
            ("moments · graduation"), so they read as one line. */}
        <div className="absolute inset-x-0 bottom-0 px-4 sm:px-8 pb-5 sm:pb-6">
          <div className="mb-2.5 flex items-center gap-2">
            <span
              className="flex h-7 w-7 items-center justify-center rounded-lg shadow-lg"
              style={{ background: service.accentColor }}
            >
              <Icon className="h-3.5 w-3.5 text-white" />
            </span>
            <span className="text-[11px] font-bold uppercase tracking-widest text-foreground/80">
              {categoryLabel}
            </span>
          </div>
          <h1 className="text-[30px] sm:text-6xl font-extrabold tracking-tighter leading-[0.95] max-w-3xl">
            {title}
          </h1>
          <p className="text-sm sm:text-base text-foreground/85 mt-2.5 max-w-xl">{tagline}</p>
        </div>
      </div>
      )}

      <StickyHeader title={title} fadeOver={320} backHref={`/${locale}`} />

      <main className="relative z-10 px-4 sm:px-8 pt-8 pb-32">

        {/* minmax(0,1fr), not 1fr: a grid track's automatic minimum is the
            min-content width of what's inside it, so one wide child (the photo
            rail) makes the first column refuse to shrink, pushes the 380px
            packages column past the right edge, and the page's overflow clip
            hides it entirely. minmax(0,…) plus min-w-0 lets the column shrink
            and keeps the sidebar on screen.

            THREE grid items on desktop, not two. The intro used to sit above
            this grid as a full-width block, which pushed the prices a whole
            screen down the right-hand side: on a laptop you landed on the page
            and the only thing in the right column was empty background. It is
            now the first row of the left column, so the packages start level
            with "Four years, one afternoon" — the offer and the reason to want
            it, side by side, both above the fold.

            Placement is explicit (col-start / row-start) rather than implicit
            flow, because the reading order differs by layout: desktop is
            two columns, phone is intro → prices → everything else, and `order`
            on the flex fallback keeps that. Getting the prices in front of a
            phone before the FAQ was the original decision and it survives. */}
        <div className="flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-x-10 lg:gap-y-0">

          <div className={`order-1 min-w-0 max-w-2xl lg:col-start-1 lg:row-start-1 ${hasSamples ? 'mb-9 sm:mb-10' : audience || eventBlock ? 'mb-5' : 'mb-12 sm:mb-14'}`}>
            <p className="text-sm text-foreground/70 leading-relaxed">
              <AudienceText base={description} alt={audience?.description} />
            </p>
            {/* About, the page as it always was, and Samples (2027-01-02). */}
            {hasSamples && (
              <div className="mt-6">
                <TabSwitch labels={{ group: s.tabs, about: s.tabAbout, samples: s.tabSamples }} />
              </div>
            )}
          </div>

          {(audience || eventBlock) && (
          <OnTab tab="about" className="order-2 mb-12 min-w-0 max-w-2xl sm:mb-14 lg:col-start-1 lg:row-start-2">
            {/* Directly under the description, before the offers: it changes how
                everything below reads, so it has to be answered before that,
                and it is the first question a WIUT student would want asked. */}
            {audience && (
              <div>
                <AudienceToggle
                  prompt={audience.prompt}
                  accent={service.accentColor}
                  backdrop={audienceBackdrop}
                />
              </div>
            )}

            {/* The ceremony is WIUT's, at a WIUT venue, on WIUT's schedule.
                To everyone else it is a paragraph about a university they do
                not attend sitting between them and the prices, so it waits
                behind the switch — and the padding lives INSIDE the collapsing
                wrapper, or a closed block would still hold a margin open and
                leave a gap under the toggle with nothing in it.

                A service with an event but no audience switch shows it
                outright; nothing to gate it on. */}
            {eventBlock &&
              (audience ? (
                <AudienceOnly>
                  <div className="pt-4">{eventBlock}</div>
                </AudienceOnly>
              ) : (
                <div>{eventBlock}</div>
              ))}
          </OnTab>
          )}

          {/* 40px between sections read as one continuous wall of text on a
              phone. At 64 the headings do the work headings are for — you can
              see where one idea stops and the next starts while scrolling past
              at speed. */}
          <OnTab tab="about" panel={hasSamples} className="space-y-16 sm:space-y-20 min-w-0 order-4 lg:col-start-1 lg:row-start-3">

            {/* THE ORDER OF THIS COLUMN IS THE ARGUMENT.

                It used to run: what's included, how to prepare, the work, the
                FAQ. A page whose job is to sell photographs showed photographs
                third, behind a list of features and a set of instructions —
                and "Как подготовиться" is not persuasion at all. Outfits,
                shoes and nap times are what you read AFTER deciding to book;
                in front of the decision they read as conditions attached to a
                thing you have not agreed to yet.

                Now: the work, then what you get, then proof, then the
                objections, and the homework last. The prices are not in this
                column — on desktop they sit beside it from the first line, on
                a phone they come directly after the intro — so nothing here
                stands between anyone and a price.

                This is the shared template, so it reorders all twelve service
                pages. That is intended: the argument is the same on each. */}
            <section>
              <div className="flex items-end justify-between mb-5">
                <div>
                  <h2 className="text-2xl font-extrabold tracking-tight">{railHeading}</h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    {railSub}
                  </p>
                </div>
              </div>

              <div className="-mx-4 sm:-mx-8 overflow-x-auto [&::-webkit-scrollbar]:hidden">
                <div className="flex gap-3 px-4 sm:px-8 pb-2 snap-x snap-mandatory scroll-px-4 sm:scroll-px-8">
                  {galleryPicks.map((pick, i) => (
                    <div
                      key={i}
                      className="relative overflow-hidden rounded-xl shrink-0 snap-start group
                                w-44 h-60
                                md:w-52 md:h-72
                                lg:w-56 lg:h-80"
                    >
                      {hasLadder(pick.ladder) ? (
                        <picture>
                          <source type="image/avif" sizes={RAIL_SIZES} srcSet={srcSet(pick.ladder, 'avif')} />
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={fallbackSrc(pick.ladder)}
                            srcSet={srcSet(pick.ladder, 'webp')}
                            sizes={RAIL_SIZES}
                            alt={photoAlt(i + 1)}
                            loading="lazy"
                            decoding="async"
                            className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105"
                          />
                        </picture>
                      ) : (
                        <Image
                          src={pick.src}
                          alt={photoAlt(i + 1)}
                          fill
                          sizes={RAIL_SIZES}
                          unoptimized
                          className="object-cover transition duration-500 group-hover:scale-105"
                        />
                      )}

                      <div className="absolute inset-0 bg-linear-to-t from-black/45 via-transparent to-transparent opacity-70" />
                      {/* There was an accent bar painted on every photograph
                          here, top left. Photographs carry no colour of the
                          brand's; it lives on the controls. */}
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section>
              <h2 className="text-2xl font-extrabold tracking-tight mb-4">{s.included}</h2>
              <ul className="space-y-3">
                {includes.map((item, i) => (
                  <li key={i} className="flex items-start gap-3 text-sm text-foreground/80">
                    <span
                      className="mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                      style={{ background: `${service.accentColor}33` }}
                    >
                      <Check className="w-3 h-3" style={{ color: accentText(service.accentColor) }} />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </section>

            {/* Absent, not empty. A "what clients say" heading over nothing
                is worse than no heading, and placeholder praise in a cohort
                where everyone knows everyone is worse than both. */}
            {proof && proof.length > 0 && (
              <section>
                <h2 className="text-2xl font-extrabold tracking-tight mb-4">{s.proofHeading}</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {proof.map((quote, i) => (
                    <figure key={i} className="rounded-2xl border border-border bg-foreground/3 p-5">
                      <Quote className="h-4 w-4" style={{ color: accentText(service.accentColor) }} />
                      <blockquote className="mt-3 text-sm leading-relaxed text-foreground/80">
                        {quote.quote}
                      </blockquote>
                      <figcaption className="mt-3 text-xs text-muted-foreground">
                        {quote.name}
                        {quote.detail ? ` · ${quote.detail}` : ''}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </section>
            )}

            <section>
              <h2 className="text-2xl font-extrabold tracking-tight mb-2">{s.faq}</h2>
              <FAQList faqs={faqs} accent={service.accentColor} />
            </section>

            <section>
              <h2 className="text-2xl font-extrabold tracking-tight mb-4">{s.prepare}</h2>
              <ul className="space-y-2">
                {howToPrepare.map((tip, i) => (
                  <li key={i} className="flex items-start gap-3 text-sm text-foreground/70">
                    <span
                      className="shrink-0 font-bold text-xs mt-0.5"
                      style={{ color: accentText(service.accentColor) }}
                    >
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    {tip}
                  </li>
                ))}
              </ul>
            </section>
          </OnTab>

          {/* Photos from real sessions, mixed from the albums ticked for this
              service in the Studio. Edge to edge on a phone, as in an album;
              beside the packages on a computer. */}
          {hasSamples && (
            <OnTab tab="samples" panel className="order-4 -mx-4 min-w-0 sm:mx-0 lg:col-start-1 lg:row-start-2 lg:row-span-2">
              <Samples photos={samples} title={title} more={{ label: s.samplesMore, href: `/${loc}/about#portfolio` }} />
            </OnTab>
          )}

          {/* Spans every row of the left column, and `self-stretch` overrides
              the container's items-start for this one item. Without it the
              grid item shrinks to its content — and a sticky element can only
              travel inside its containing block, so the sidebar would pin for
              its own height and then scroll away with the rest of the page.
              items-start still applies to the other two, which is what keeps
              the intro from stretching down the whole column. */}
          <OnTab tab="about" phoneOnly className="min-w-0 order-3 mb-16 sm:mb-20 lg:col-start-2 lg:row-start-1 lg:row-span-3 lg:mb-0 lg:self-stretch">
            <div className="lg:sticky lg:top-6 space-y-4">
              {/* The notice lives HERE, not inline under the description. It
                  explains why the prices look the way they do, so it belongs
                  beside the prices — where the question occurs to someone —
                  rather than as a caveat read before they have decided they
                  want the thing at all. */}
              <div className="mb-4 -mr-2 flex items-center justify-between gap-2">
                <h2 className="text-2xl font-extrabold tracking-tight">{s.packages}</h2>
                {notice && (
                  <ServiceNotice
                    title={notice.title}
                    body={notice.body}
                    accent={service.accentColor}
                    triggerLabel={notice.title}
                    closeLabel={s.close}
                  />
                )}
              </div>

              {/* Two products under one name — a gown session you schedule, and
                  coverage on the ceremony day. Kept on ONE page rather than two
                  URLs because a student deciding "do I want graduation photos"
                  does not yet know which they want; making them choose a door
                  before they can compare is the wrong question first.

                  The toggle and the compact rows live in ServicePackages —
                  five tall cards with their own buttons ran to nearly three
                  phone screens, which is not a price list anyone can compare. */}
              <ServicePackages
                groups={packageGroups}
                audienceGroups={audience?.groups}
                accentColor={service.accentColor}
                slug={service.slug}
                category={service.category}
                locale={locale}
                labels={{
                  mostPopular: s.mostPopular,
                  perPersonShort: s.perPersonShort,
                  bookShort: s.bookShort,
                  telegramShort: s.telegramShort,
                  privateGalleryTitle: s.privateGalleryTitle,
                  privateGalleryBody: s.privateGalleryBody,
                }}
              />

              <p className="text-center text-xs text-muted-foreground">
                {s.questions}
              </p>
            </div>
          </OnTab>
        </div>

      </main>
      {preview && (
        <PreviewBar
          label={s.previewBar}
          offNote={service.off ? s.previewOff : undefined}
          exitLabel={s.previewExit}
          exitHref={`/api/studio/preview?exit=1&slug=${encodeURIComponent(slug)}`}
        />
      )}
    </div>
    </ServiceTabsProvider>
    </AudienceProvider>
  );
}