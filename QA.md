# RESTRO GC04 review notes

## Checks completed

| Area | What was checked |
| --- | --- |
| Responsive layout | Chromium frames at 360 × 780, 768 × 1024 and 1440 × 900. Every visible section was visited in both directions. No page overflow was detected. The terrace remained pinned during a resize from 1440 to 768. |
| O intro | The photograph showed through the counter. The normal run reached 104× in about 4.35 s including loading. The simulated reduced-motion run stayed at 1× and took about 2.14 s. With font promises delayed by 8.5 s, progress held at 33% and the 6 s limit triggered the dive. The total was about 8.6 s. This was a delay simulation, not a network benchmark. |
| Controls | Checked skip, Escape, replay, session return, content lock and unlock, the opening menu and the actual terrace link. Confirmed that the viewer opens with Enter, advances and zooms. Checked food and all filters, mobile photo controls, and English to Hindi and back. |
| Enquiries | Without an approved WhatsApp number, both forms produce copyable drafts. The browser test checked the tentative calendar data for 19:00 IST, equivalent to 13:30 UTC. No enquiry was sent. |
| Automated tests | Eight checks cover image variants, configuration gates, language keys, IST opening times, calendar formatting, WhatsApp URL encoding, price bounds, and the brand and rendering path. Run npm test. |
| Production assets | Vite reports 70.02 kB of gzipped JavaScript. The earlier full build totalled about 257 kB across its chunks. This comparison covers JavaScript only. No WebGL, Three.js, canvas water loop, tracking scripts or runtime font services. |
| Images | Ten supplied sources fill 26 of 56 planned slots through reuse. The standalone HTML embeds the local fonts and WebPs. The venue photographs are soft at larger sizes. See PHOTO-REPORT.md. |
| Privacy | The preview keeps the concept credit. Search crawling is blocked by robots.txt pending a confirmed siteURL. Use access controls for confidential drafts. |

## Checks for the owner and release device

- [ ] Try touch scrolling and orientation changes on a physical Android phone in Chrome and an iPhone in Safari. Check tilt permission and audio on HTTPS.
- [ ] Profile frame times and Lighthouse mobile on the final deployment with the new photographs. No device FPS, Lighthouse score or WCAG certification is claimed.
- [ ] Review both languages with a screen reader and at 200% zoom. Check photo contrast when changing the covers.
- [ ] Verify the place link on a phone and confirm the listed address. The visit panel uses a venue photograph. It does not imply an exact map position.
- [ ] Once the owner supplies the menu, test categories, Veg only, saved dishes, prices and phone drafts with approved data. Check real delivery with permission. Import the tentative calendar into the intended calendar app.
- [ ] Confirm the final URL and check the generated canonical, structured data, social preview, sitemap and robots settings.
