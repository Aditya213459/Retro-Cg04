import { defineConfig } from 'vite'
import { C, read } from './config.js'
import fs from 'node:fs'
import { clock } from './logic.js'
const base = read('siteURL')?.replace(/\/?$/, '/') || ''
const og = JSON.parse(fs.readFileSync('images.json'))
  .find((x) => x.id === 'og-image')
  .files.at(-1)
const shared = {
  name: C.name.value,
  address: { '@type': 'PostalAddress', streetAddress: C.address.value[0], addressCountry: 'IN' },
  telephone: read('phone') || undefined,
  sameAs: [read('instagram')].filter(Boolean),
  url: base || undefined,
  hasMap: read('maps') || undefined,
}
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const spec = (h, i) =>
  h
    ? {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: days[i],
        opens: clock(h[0]),
        closes: clock(h[1] % 1440),
      }
    : null
const json = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Restaurant',
      ...shared,
      openingHoursSpecification: read('diningHours')?.map(spec).filter(Boolean),
    },
    {
      '@type': 'EventVenue',
      ...shared,
      maximumAttendeeCapacity: read('capacity') || undefined,
      openingHoursSpecification: read('eventHours')
        ? days.map((_, i) => spec(read('eventHours'), i))
        : undefined,
    },
  ],
}
export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'venue-metadata',
      transformIndexHtml(html) {
        return html
          .replace(
            '<!--SEO-->',
            '<script type="application/ld+json">' +
              JSON.stringify(json).replaceAll('<', '\\u003c') +
              '</script>' +
              (base
                ? '<link rel="canonical" href="' + base + '"><meta property="og:url" content="' + base + '">'
                : '') +
              (base && og ? '<meta property="og:image" content="' + base + og.url + '">' : ''),
          )
          .replaceAll('%%address%%', C.address.value[0])
          .replaceAll('%%since%%', read('since') ? ' in ' + read('since') : '')
          .replaceAll('%%name%%', C.name.value)
      },
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'robots.txt',
          source: base
            ? 'User-agent: *\nAllow: /\nSitemap: ' + base + 'sitemap.xml\n'
            : 'User-agent: *\nDisallow: /\n',
        })
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source:
            '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
            (base ? '<url><loc>' + base + '</loc></url>' : '') +
            '</urlset>',
        })
      },
    },
  ],
})
