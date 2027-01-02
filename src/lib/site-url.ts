// The site's one address.
//
// The live site opens at www.saycheeeeeze.studio; the address without www
// forwards there. Until 2027-01-02 the canonical links, the sitemap and the
// structured data said the one without, so Google was told one address and
// then sent to the other. Whatever NEXT_PUBLIC_SITE_URL says, the bare domain
// is written as the www one here, and everything reads it from here.
//
// Client-safe: no imports. No trailing slash: addresses are made by joining.

const LIVE = "https://www.saycheeeeeze.studio";

function oneAddress(raw: string | undefined): string {
  const url = (raw ?? "").trim().replace(/\/+$/, "") || LIVE;
  return /^https?:\/\/(www\.)?saycheeeeeze\.studio$/i.test(url) ? LIVE : url;
}

export const SITE_URL = oneAddress(process.env.NEXT_PUBLIC_SITE_URL);
