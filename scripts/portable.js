// Optional offline pitch preview. Keep dist/ as the production build with split chunks.
import { build } from 'vite'
import fs from 'node:fs'
const result = await build({
  logLevel: 'error',
  build: { write: false, rollupOptions: { output: { inlineDynamicImports: true } } },
})
const code = result.output.find((o) => o.type === 'chunk').code
const style = result.output.find((o) => o.fileName.endsWith('.css')).source
let html = result.output.find((o) => o.fileName === 'index.html').source
function data(file, mime) {
  return 'data:' + mime + ';base64,' + fs.readFileSync('public/' + file).toString('base64')
}
const manifest = JSON.parse(fs.readFileSync('images.json'))
const assets = {}
for (const s of manifest) {
  const src = s.files.at(-1)?.url
  if (src && !assets[src]) assets[src] = data(src, 'image/webp')
}
const js = 'window.localPhotos=' + JSON.stringify(assets) + ';' + code
const css = style.replace(/\.\.\/(fonts\/[\w.-]+\.woff2)/g, (_, src) => data(src, 'font/woff2'))
html = html
  .replace(/<link [^>]*(?:woff2|stylesheet)[^>]*>/g, '')
  .replace(/<script type="module"[^>]*><\/script>/, '')
  .replace('</head>', () => '<style>' + css + '</style></head>')
  .replace(
    '</body>',
    () => '<script type="module">' + js.replaceAll('</script', '<\\/script') + '</script></body>',
  )
fs.writeFileSync('Restro-GC04-Preview.html', html)
