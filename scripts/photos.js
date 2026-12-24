import fs from 'node:fs/promises'
import sharp from 'sharp'
import { createHash } from 'node:crypto'
const manifest = JSON.parse(await fs.readFile('images.json', 'utf8'))
const report = [
  '# Photo audit',
  '',
  'All dimensions are native pixels. Reused sources are listed for every slot.',
  '',
]
await fs.mkdir('public/images', { recursive: true })
const cache = new Map()
for (const s of manifest) {
  s.files = []
  if (!s.source) {
    report.push('- **Missing** ' + s.id + ' · ' + s.required.join(' × ') + ' · ' + s.role)
    continue
  }
  if (!s.alt.every(Boolean)) throw Error('Supply both alt texts for ' + s.id)
  const bytes = await fs.readFile('originals/' + s.source)
  const social = s.id === 'og-image'
  const key = createHash('sha256')
    .update(bytes)
    .update(String(s.original) + social)
    .digest('hex')
    .slice(0, 12)
  if (!cache.has(key)) {
    const { width, height } = await sharp(bytes)
      .rotate()
      .toBuffer({ resolveWithObject: true })
      .then((x) => x.info)
    const edge = Math.max(width, height),
      files = []
    for (const size of social ? [1200] : [...new Set([240, 720, 1100, 2048].map((x) => Math.min(x, edge)))]) {
      const file = 'images/' + key + '-' + size + '.webp'
      let img = sharp(bytes)
        .rotate()
        .resize(size, social ? 630 : size, { fit: social ? 'cover' : 'inside', withoutEnlargement: true })
      if (!s.original)
        img = img.linear([1.035, 1.018, 0.984], [-1, -1, -1]).sharpen({ sigma: 1.1, m1: 0.45, m2: 1.15 })
      const meta = await img.webp({ quality: edge < 500 ? 92 : 84 }).toFile('public/' + file)
      files.push({ url: file, w: meta.width, h: meta.height })
    }
    cache.set(key, { width, height, files })
  }
  const { width, height, files } = cache.get(key)
  s.files = files
  report.push(
    '- ' +
      (width < s.required[0] || height < s.required[1] ? '**Replace low-res** ' : 'Ready ') +
      s.id +
      ' · ' +
      s.source +
      ' · ' +
      width +
      ' × ' +
      height +
      ' → requested ' +
      s.required.join(' × '),
  )
}
await fs.writeFile('images.json', JSON.stringify(manifest, null, 2) + '\n')
await fs.writeFile('PHOTO-REPORT.md', report.join('\n') + '\n')
