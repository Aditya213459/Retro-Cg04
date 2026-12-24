import { C, read, ok } from './config.js'
import menuData from './menu.js'
import list from './images.json'
import { tr, lang, local, switchLang } from './translations.js'
import { ist, opened, slots, clock, wa, estimate, calendar } from './logic.js'
import { go, init, locking, refresh, goFrame, motionOff, updateMotion } from './experience.js'
const $ = (q, el = document) => el.querySelector(q),
  $$ = (q, el = document) => [...el.querySelectorAll(q)]
const photos = Object.fromEntries(list.map((o) => [o.id, o]))
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (k) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[k],
  )
const strip = (s) => s.replace(/<br>/g, ' ').replace(/<[^>]+>/g, '')
const name = C.name.value,
  previewMenu=C.menuPreview&&!read('siteURL')&&!C.commissioned,
  showPrices=previewMenu||read('menuPrices'),
  menu = previewMenu||read('menu') ? menuData : [],
  reviews = C.reviews.filter((x) => x.approved === true && x.quote)
const label = (button, text) => {
  button.title = text
  button.setAttribute('aria-label', text)
}
const price = (d) => (showPrices && d.price != null ? '₹' + d.price : tr('askPrice'))
const photoName = (s) => local(s.alt) || s.id
const missing = import.meta.env.DEV ? 'photo needed' : ''
$('.bulbs').innerHTML = [0, 1]
  .map(
    (j) =>
      '<div>' +
      Array.from(
        { length: 21 },
        (_, i) =>
          '<i style="--sag:' +
          Math.sqrt(Math.max(0, 1 - ((i - 10) / 10) ** 2)) * 7 +
          'vw;--n:' +
          i +
          '"></i>',
      ).join('') +
      '</div>',
  )
  .join('')
function image(slot, lazy = true) {
  const s = photos[slot]
  if (!s?.files.length) return ''
  const file = s.files.at(-1)
  if (window.localPhotos)
    return `<img src="${window.localPhotos[file.url]}" alt="${esc(local(s.alt))}" draggable="false" ${lazy ? 'loading="lazy"' : ''}>`
  return `<img alt="${esc(local(s.alt))}" src="${file.url}" width="${file.w}" height="${file.h}" srcset="${s.files.map((x) => x.url + ' ' + x.w + 'w').join(',')}" sizes="(max-width:700px) 78vw, 48vw" ${lazy ? 'loading="lazy"' : 'fetchpriority="high"'} draggable="false">`
}
function fill(el, id, lazy = true) {
  if (el.dataset.slot === id && el.dataset.lang === String(lang)) return
  el.dataset.slot = id
  el.dataset.lang = lang
  el.innerHTML = image(id, lazy)
  if (!el.innerHTML) el.dataset.missing = missing
  else delete el.dataset.missing
}
let hero = 0
function showHero(i) {
  hero = (i + 3) % 3
  $$('#cover figure').forEach((el, j) => {
    if (!el.children.length || el.dataset.lang !== String(lang)) {
      fill(el, 'hero-' + (j + 1), j !== hero)
      if ($('img', el)) $('img', el).sizes = '100vw'
    }
    el.classList.toggle('active', j === hero)
    el.setAttribute('aria-hidden', j !== hero)
  })
  $('#slideNo').textContent = '0' + (hero + 1)
  $('.slides b').style.setProperty('--progress', (100 * (hero + 1)) / 3 + '%')
}
$('#prevHero').onclick = () => showHero(hero - 1)
$('#nextHero').onclick = () => showHero(hero + 1)
swipe($('#cover'), (n) => showHero(hero + n))
function visit() {
  const h = read('diningHours'),
    state = opened(h),
    day = h?.[ist().day],
    ev = read('eventHours')
  $('#status').textContent = state == null ? '' : tr(state ? 'open' : 'closed')
  const fmt = (h) => h.map(clock).join(' – ') + ' IST'
  $('#hours').innerHTML = [
    day ? tr('hours') + ' · ' + fmt(day) : !h ? tr('unknown') : '',
    ev ? tr('slots') + ' · ' + fmt(ev) : '',
    read('valet') ? tr('valet') : '',
  ]
    .filter(Boolean)
    .join('<br>')
}
function translate() {
  document.documentElement.lang = lang ? 'hi' : 'en'
  $$('[data-t]').forEach((el) => (el.innerHTML = tr(el.dataset.t)))
  $('[data-lang]').textContent = lang ? 'EN' : 'हिंदी'
  label($('.burger'), tr('menu'))
  label($('.cue'), tr('scroll'))
  label($('[data-sound]'), tr('sound'))
  label($('.close'), tr('close'))
  label($('#prevHero'), tr('prev'))
  label($('#nextHero'), tr('next'))
  $$('[data-step]').forEach((b) => label(b, tr(+b.dataset.step < 0 ? 'prev' : 'next')))
  label($('#backFrame'), tr('prev'))
  label($('#forwardFrame'), tr('next'))
  label($('#flight'), tr('spaces'))
  $('#types').innerHTML = C.events.value.map((x) => '<span>' + esc(local(x)) + '</span>').join('')
  $('address').textContent = local(C.address.value)
  $('#landmark').textContent = local(C.landmark.value)
  $('#contacts').innerHTML = ['phone', 'email', 'instagram']
    .filter(read)
    .map(
      (k) =>
        `<a href="${k === 'phone' ? 'tel:' : k === 'email' ? 'mailto:' : ''}${esc(read(k))}" data-track="${k}">${k === 'instagram' ? 'Instagram' : esc(read(k))}</a>`,
    )
    .join('')
  $('#words').hidden = !reviews.length
  if (reviews.length > 1) $('#words').style.minHeight = 100 + 55 * (reviews.length - 1) + 'svh'
  $('[data-t=credit]').hidden = C.commissioned
  $$('[data-photo]').forEach((el) => fill(el, el.dataset.photo))
  visit()
  showHero(hero)
  updateMotion()
  filters()
  plateDeck.build()
  galleryDeck.build()
  renderScene('spaces', frame / 5)
  renderScene('lawn', 1)
  if (reviews.length) renderScene('words', 0)
  refresh()
}
$('[data-lang]').onclick = () => {
  switchLang()
  translate()
  window.dispatchEvent(new Event('resize'))
}
setInterval(visit, 60000)
let notifyTimer
function toast(msg) {
  clearTimeout(notifyTimer)
  $('#toast').textContent = msg
  notifyTimer = setTimeout(() => ($('#toast').textContent = ''), 4300)
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const input = document.createElement('textarea')
    input.value = text
    ;($('dialog[open]') || document.body).append(input)
    input.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {}
    input.remove()
    return ok
  }
}
$('#copy').onclick = async () => {
  if (await copyText(local(C.address.value))) toast(tr('copied'))
  else window.getSelection().selectAllChildren($('address'))
}
// No network analytics. Connect only after consent.
// window.gtag?.('event', action)
// window.fbq?.('trackCustom', action)
function track(action) {
  window.dispatchEvent(new CustomEvent('restro:click', { detail: { action } }))
}
function send(message) {
  const url = wa(read('whatsapp'), message)
  if (url) {
    track('WhatsApp')
    window.open(url, '_blank', 'noopener,noreferrer')
    return true
  }
  return false
}
function contact(k) {
  if (k === 'whatsapp') {
    if (!send(tr('hello') + ' ' + tr('table'))) toast(tr('offline'))
    return
  }
  if (!read(k)) {
    toast(tr(k === 'maps' ? 'missingMaps' : 'pending'))
    return
  }
  track(k === 'phone' ? 'Call' : 'Directions')
  if (k === 'phone') location.href = 'tel:' + read(k)
  else window.open(read(k), '_blank', 'noopener,noreferrer')
}
const panel = $('#panel'),
  content = $('#content')
function open(kind) {
  $('.close').innerHTML = kind === 'nav' ? '<i></i>' : '×'
  panel.classList.toggle('full', ['nav', 'viewer'].includes(kind))
  panel.dataset.kind = kind
  if (kind === 'nav') nav()
  if (kind === 'food') food()
  if (kind === 'table' || kind === 'event') {
    track(kind === 'table' ? 'Reserve' : 'Event')
    form(kind)
  }
  if (kind === 'viewer') viewer()
  if (!panel.open) panel.showModal()
  $('.burger').setAttribute('aria-expanded', kind === 'nav')
  panel.classList.remove('closing')
  panel.scrollTop = 0
  locking()
  $('.close').focus({ preventScroll: true })
}
let closing
function closePanel(action) {
  if (!panel.open || panel.classList.contains('closing')) return
  const done = () => {
    panel.close()
    panel.classList.remove('closing')
    locking()
    if (action) requestAnimationFrame(action)
  }
  if (motionOff()) return done()
  panel.classList.add('closing')
  $('.burger').setAttribute('aria-expanded', 'false')
  closing = setTimeout(done, panel.dataset.kind === 'nav' ? 360 : 165)
}
$('.close').onclick = () => closePanel()
panel.addEventListener('cancel', (e) => {
  e.preventDefault()
  closePanel()
})
panel.addEventListener('close', () => {
  clearTimeout(closing)
  $('.burger').setAttribute('aria-expanded', 'false')
  content.replaceChildren()
  locking()
})
panel.addEventListener('click', (e) => {
  if (e.target === panel) closePanel()
})
document.addEventListener('click', (e) => {
  const b = e.target.closest('button,a')
  if (!b) return
  if (b.dataset.open) open(b.dataset.open)
  if (b.dataset.contact) contact(b.dataset.contact)
  if (b.dataset.track) track(b.dataset.track === 'phone' ? 'Call' : b.dataset.track)
  if (b.hash?.startsWith('#') && b.origin === location.origin) {
    e.preventDefault()
    const id = b.hash.slice(1)
    if (panel.open) closePanel(() => go(id))
    else go(id)
  }
})
const title = (k) => '<h2 id="panelTitle">' + tr(k) + '</h2>'
function nav() {
  const links = [
    'home',
    'story',
    'spaces',
    'plates',
    'lawn',
    'gallery',
    ...(reviews.length ? ['words'] : []),
    'visit',
  ]
  const scenes = [
    'hero-1',
    'space-4',
    'space-3',
    'dish-1',
    'lawn-1',
    'approach-1',
    ...(reviews.length ? ['hero-2'] : []),
    'approach-6',
  ]
  content.innerHTML =
    '<div class="navText">' +
    title('menu') +
    '<nav>' +
    links
      .map(
        (k, i) =>
          '<a class="navLink" style="--i:' +
          i +
          '" href="#' +
          k +
          '"><small>0' +
          (i + 1) +
          '</small>' +
          strip(tr(k === 'plates' ? 'dinnerNav' : k)) +
          '</a>',
      )
      .join('') +
    '</nav><div class="actions"><button class="gold" data-open="table">' +
    tr('table') +
    '</button><button data-open="food" class="under">' +
    tr('viewMenu') +
    '</button></div><button data-pause-nav class="text">' +
    tr(motionOff() ? 'resume' : 'pause') +
    '</button></div><div class="navPic" aria-hidden="true">' +
    scenes
      .map((s, i) => '<figure class="' + (i === 0 ? 'active' : '') + '">' + image(s) + '</figure>')
      .join('') +
    '<p>RESTRO GC04<br>' +
    tr('place') +
    '</p></div>'
  $$('.navLink').forEach((a, i) => {
    a.onpointerenter = a.onfocus = () =>
      $$('.navPic figure').forEach((f, j) => f.classList.toggle('active', i === j))
  })
  $('[data-pause-nav]').onclick = (e) => {
    $('[data-pause]').click()
    e.target.textContent = tr(motionOff() ? 'resume' : 'pause')
  }
}
let hearts = new Set()
try {
  hearts = new Set(JSON.parse(localStorage.getItem('restro-table') || '[]'))
} catch {}
function food(){
 if(!menu.length){content.innerHTML=title('menuTitle')+'<p>'+tr('emptyMenu')+'</p>';return}
 const t=(en,hi)=>lang?hi:en
 const pages=[...new Set(menu.map(d=>local(d.category)))]
 let page=0,saved=false
 content.innerHTML=`<div class="bookHead"><small>RESTRO GC04</small>${title('menuTitle')}
 <div class="selectors"><input type="search" placeholder="${tr('search')}" aria-label="${tr('search')}"><label><input type="checkbox"> ${tr('vegOnly')}</label></div>
 <div class="turn"><button id="prevPage" aria-label="${tr('prev')}">←</button><select aria-label="${t('Section','भाग')}">${pages.map((p,i)=>'<option value="'+i+'">'+(i+1)+'  /  '+esc(p)+'</option>').join('')}</select><button id="nextPage" aria-label="${tr('next')}">→</button></div></div>
 <div id="leaf"><div id="results"></div></div>
 <div class="bill"><button id="saved"></button><button class="gold" data-open="table">${tr('table')}</button></div>`
 const query=$('input[type=search]',content),veg=$('input[type=checkbox]',content),pick=$('select',content),leaf=$('#leaf'),results=$('#results'),ticket=$('#saved')
 function draw(turn=0){
 const q=query.value.trim().toLowerCase()
 const chosen=menu.filter(d=>hearts.has(d.id))
 const unknown=chosen.some(d=>d.price==null||!showPrices)
 const sum=chosen.reduce((n,d)=>n+(showPrices?d.price||0:0),0)
 ticket.innerHTML=(saved?'← '+t('Browse','मेन्यू'):'♡ '+tr('saved'))+' ('+chosen.length+')'+(chosen.length?'<small>'+(sum?'₹'+sum.toLocaleString('en-IN'):'')+(unknown?(sum?' + ':'')+tr('askPrice'):'')+'</small>':'')
 ticket.setAttribute('aria-pressed',saved)
 const items=menu.filter(d=>(!saved||hearts.has(d.id))&&(!veg.checked||d.veg)&&(!q?saved||local(d.category)===pages[page]:q.split(/\s+/).every(w=>[...d.name,...d.description,...d.category].join(' ').toLowerCase().includes(w))))
 pick.value=page
 $('.turn').hidden=saved||!!q
 let last=''
 results.innerHTML=(saved?'<p>'+t('One of each saved dish. Ask the restaurant to confirm prices.','हर पसंद की एक प्लेट। दाम रेस्तराँ से पक्के करें।')+'</p>':'')+ (items.map(d=>{
 const cat=local(d.category),on=hearts.has(d.id)
 const heading=last===cat?'':'<h3>'+esc(cat)+'</h3>'
 last=cat
 return heading+'<div class="lineItem"><div>'+esc(local(d.name))+'<small>'+esc(local(d.description))+'</small></div><span>'+price(d)+'</span><button data-heart="'+d.id+'" aria-pressed="'+on+'" aria-label="'+esc(tr(on?'remove':'save')+' · '+local(d.name))+'">'+(on?'♥':'♡')+'</button></div>'
 }).join('')||'<p>'+(saved&&!chosen.length?t('Tap a heart to keep a dish here.','पसंद का व्यंजन जोड़ने के लिए दिल दबाएँ।'):tr('none'))+'</p>')+'<p class="fine">'+t('Prices from the printed menu. Please confirm before ordering.','छपे मेन्यू के दाम हैं। ऑर्डर से पहले पुष्टि करें।')+'</p>'
 if(turn){leaf.scrollTop=0;if(!motionOff()&&results.animate)results.animate([{transform:'perspective(800px) rotateY('+turn*14+'deg)',opacity:.35},{transform:'none',opacity:1}],{duration:290,easing:'ease-out'})}
 }
 results.onclick=e=>{
 const b=e.target.closest('[data-heart]');if(!b)return
 const id=b.dataset.heart
 hearts.has(id)?hearts.delete(id):hearts.add(id)
 try{localStorage.setItem('restro-table',JSON.stringify([...hearts]))}catch{}
 draw();($('[data-heart="'+id+'"]')||ticket).focus({preventScroll:true})
 }
 function step(n){page=(page+n+pages.length)%pages.length;draw(n)}
 $('#prevPage').onclick=()=>step(-1);$('#nextPage').onclick=()=>step(1)
 pick.onchange=()=>{page=+pick.value;draw(1)}
 query.oninput=()=>{leaf.scrollTop=0;draw()}
 veg.onchange=()=>draw(1)
 ticket.onclick=()=>{saved=!saved;query.value='';veg.checked=false;draw(saved?1:-1)}
 let x,y
 leaf.ontouchstart=e=>{x=e.touches[0].clientX;y=e.touches[0].clientY}
 leaf.ontouchend=e=>{const a=e.changedTouches[0],dx=a.clientX-x;if(!$('.turn').hidden&&Math.abs(dx)>60&&Math.abs(dx)>Math.abs(a.clientY-y)*2)step(dx<0?1:-1)}
 draw(1)
}
function form(kind) {
  const event = kind === 'event',
    hours = read(event ? 'eventHours' : 'diningHours')
  const field = (key, attrs = 'type="text"', optional = false) =>
    `<label>${tr(key)}<input name="${key}" ${attrs} ${optional ? '' : 'required'}></label>`
  const select = (key, opts) =>
    `<label>${tr(key)}<select name="${key}" required>${opts.map(([k, v]) => '<option value="' + esc(k) + '">' + esc(v) + '</option>').join('')}</select></label>`
  const count = field(
    'guests',
    'type="number" min="1" step="1" value="' +
      (event ? '' : '2') +
      '" ' +
      (event && read('capacity') ? 'max="' + read('capacity') + '"' : ''),
  )
  const rules = [
    ok('lateMusic') && !read('lateMusic') ? 'late' : '',
    ok('overnight') && !read('overnight') ? 'night' : '',
    read('havan') ? 'havan' : '',
  ].filter(Boolean)
  const vegOptions = [
    ['veg', tr('veg')],
    ...(read('allowNonVeg') === false ? [] : [['nonVeg', tr('nonVeg')]]),
  ]
  const first = event
    ? select(
        'type',
        C.events.value.map((x) => [local(x), local(x)]),
      ) + select('meal', vegOptions)
    : field('name', 'autocomplete="name" maxlength="90" pattern=".*\\S.*"') +
      field('phone', 'type="tel" autocomplete="tel" maxlength="20" pattern="[+]?[0-9 ]{7,19}"')
  const time = hours ? select('time', [['', tr('dateFirst')]]) : event ? '' : field('time', 'type="time"')
  content.innerHTML =
    title(kind) +
    '<p>' +
    tr('tentative') +
    '</p><form>' +
    first +
    field('date', 'type="date" min="' + ist().date + '"') +
    time +
    count +
    field(event ? 'services' : 'occasion', 'maxlength="140" placeholder="' + tr('optional') + '"', true) +
    '<label class="wide">' +
    tr('notes') +
    '<textarea name="notes" rows="2" maxlength="600"></textarea></label>' +
    (event && !hours ? '<p>' + tr('datePending') + '</p>' : '') +
    (event && rules.length ? '<p>' + tr('rules') + ' · ' + rules.map(tr).join(' · ') + '</p>' : '') +
    '<div class="wide" id="estimate" aria-live="polite"></div><button class="gold" type="submit">' +
    tr('send') +
    '</button>' +
    (!event ? '<button type="button" class="outline" id="ics">' + tr('ics') + '</button>' : '') +
    '<div class="wide" id="response" role="status"></div></form>'
  const f = $('form'),
    el = f.elements
  function update() {
    if (el.time) el.time.setCustomValidity('')
    if (hours) {
      const h = event ? hours : hours[new Date(el.date.value + 'T12:00:00Z').getUTCDay()]
      const opts = slots(el.date.value, h)
      const old = el.time.value
      el.time.innerHTML =
        '<option value="">' +
        tr(!el.date.value ? 'dateFirst' : opts.length ? 'choose' : 'noSlots') +
        '</option>' +
        opts.map((o) => '<option>' + o + '</option>').join('')
      if (opts.includes(old)) el.time.value = old
    }
    if (event) {
      const k = el.meal.value
      const cost = estimate(Number(el.guests.value), read(k), read(k + 'Max'))
      $('#estimate').textContent = cost && el.guests.validity.valid ? cost + ' · ' + tr('price') : ''
    }
    $('#response').replaceChildren()
  }
  f.oninput = update
  update()
  function valid() {
    el.date.min = ist().date
    if (el.phone) el.phone.setCustomValidity(el.phone.value.replace(/\D/g, '').length < 7 ? tr('phone') : '')
    if (el.time)
      el.time.setCustomValidity(
        el.time.value && +new Date(el.date.value + 'T' + el.time.value + ':00+05:30') <= Date.now()
          ? tr('timeError')
          : '',
      )
    return f.reportValidity()
  }
  if (!event) {
    el.phone.addEventListener('input', () => el.phone.setCustomValidity(''))
    $('#ics').onclick = () => {
      if (!valid()) return
      const file = calendar(el.date.value, el.time.value, tr('temp') + ' · ' + name, local(C.address.value))
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([file], { type: 'text/calendar;charset=utf-8' }))
      a.download = 'Restro-GC04.ics'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 3000)
    }
  }
  f.onsubmit = (e) => {
    e.preventDefault()
    if (!valid()) return
    const saved = menu.filter((d) => hearts.has(d.id)).map((d) => local(d.category)+' · '+local(d.name))
    const lines = [
      tr('hello') + ' ' + tr(kind),
      ...Array.from(new FormData(f))
        .filter(([, v]) => v.trim())
        .map(([k, v]) => tr(k) + ' · ' + (k === 'meal' ? tr(v) : v.trim())),
    ]
    if (!event && saved.length) lines.push(tr('saved') + ' · ' + saved.join(', '))
    const message = lines.join('\n')
    if (!send(message)) draft($('#response'), message)
  }
}
function draft(el, msg) {
  el.innerHTML =
    '<p>' + tr('offline') + '</p><button type="button" class="outline">' + tr('draft') + '</button>'
  $('button', el).onclick = async (e) => {
    if (await copyText(msg)) e.target.textContent = tr('done')
    else {
      const a = document.createElement('textarea')
      a.value = msg
      el.append(a)
      a.select()
    }
  }
  el.scrollIntoView({ block: 'nearest' })
}
function swipe(el, step, tap) {
  let x,
    y,
    drag = false
  el.onpointerdown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    x = e.clientX
    y = e.clientY
    drag = true
    el.setPointerCapture(e.pointerId)
  }
  el.onpointercancel = () => (drag = false)
  el.onpointerup = (e) => {
    if (!drag) return
    drag = false
    const dx = e.clientX - x,
      dy = e.clientY - y
    if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1)
    else if (Math.hypot(dx, dy) < 9) tap?.(e)
  }
}
function deck(el, ring) {
  const obj = {
    i: 0,
    items: [],
    step(n) {
      if (!obj.items.length) return
      obj.fraction = 0
      obj.i = (obj.i + n + obj.items.length) % obj.items.length
      obj.paint()
    },
    build() {
      obj.items = ring
        ? list.filter((s) => s.id.startsWith('dish-') && s.files.length)
        : list.filter(
            (s) =>
              s.id.startsWith('gallery-') &&
              s.files.length &&
              (category === 'all' || category === s.category),
          )
      if (ring) {
        $('#plates').style.setProperty('--length', 100 + 45 * (obj.items.length - 1) + 'svh')
        el.tabIndex = obj.items.length > 1 ? 0 : -1
      }
      obj.i = Math.min(obj.i, Math.max(0, obj.items.length - 1))
      label(el, strip(tr(ring ? 'plates' : 'gallery')))
      el.innerHTML = obj.items.map(() => '<div class="tile"></div>').join('')
      if (!ring) {
        $('#prints').innerHTML = obj.items
          .map(
            (s, i) =>
              '<button data-print="' +
              i +
              '" aria-label="' +
              esc(photoName(s)) +
              '">' +
              image(s.id) +
              '</button>',
          )
          .join('')
        $$('[data-print]').forEach((btn, i) => {
          btn.onclick = () => {
            if (i === obj.i) open('viewer')
            else {
              obj.i = i
              obj.paint()
            }
          }
          const img = $('img', btn)
          if (img) img.sizes = '100px'
        })
      }
      obj.paint()
    },
    paint() {
      const n = obj.items.length
      $$('.tile', el).forEach((node, i) => {
        let d = (i - obj.i + n) % n
        if (d > n / 2) d -= n
        if (ring) d -= obj.fraction || 0
        const a = (d * 2 * Math.PI) / n
        node.setAttribute('aria-hidden', i !== obj.i)
        if (Math.abs(d) <= 2) fill(node, obj.items[i].id)
        node.style.opacity = ring
          ? Math.max(0, 1 - Math.abs(d) * 0.48)
          : Math.abs(d) > 2
            ? 0
            : d === 0
              ? 1
              : 0.72
        node.style.transform = ring
          ? `translate3d(${Math.sin(a) * 185}%,0,${(Math.cos(a) - 1) * 490}px) rotateY(${-a * 0.62}rad) scale(${1 - Math.min(1, Math.abs(d)) * 0.17})`
          : `translate3d(${d * 86}%,0,${-Math.abs(d) * 190}px) rotateY(${-d * 30}deg) scale(${d ? 0.91 : 1})`
      })
      const s = obj.items[obj.i]
      if (ring) {
        const d = menu.find((item) => item.photo === s?.id)
        $('#dishInfo').innerHTML = d
          ? '<strong>' + esc(local(d.name)) + '</strong>' + esc(local(d.description)) + ' · ' + price(d)
          : ''
        $('.dishArrows').hidden = n < 2
        $('#plates').classList.toggle('multi', n > 1)
      } else {
        $$('[data-print]').forEach((b, i) => b.setAttribute('aria-pressed', i === obj.i))
        $('#galleryCaption').textContent = s ? photoName(s) : tr('emptyGallery')
        $('#ask').disabled = !s
        $('#play').disabled = n < 2
        label($('#play'), tr(timer ? 'stop' : 'play'))
        if (panel.open && panel.dataset.kind === 'viewer') viewer()
      }
      $$('[data-step]', el.closest('section')).forEach((b) => (b.disabled = n < 2))
    },
  }
  $$('[data-step]', el.closest('section')).forEach((b) => (b.onclick = () => obj.step(+b.dataset.step)))
  el.onkeydown = (e) => {
    if (e.key.startsWith('Arrow')) {
      e.preventDefault()
      obj.step(['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : -1)
    }
    if (e.key === 'Enter' && !ring && obj.items.length) open('viewer')
  }
  swipe(el, obj.step, (e) => {
    if (!obj.items.length) return
    const front = $$('.tile', el)[obj.i].getBoundingClientRect()
    if (e.clientX < front.left) obj.step(-1)
    else if (e.clientX > front.right) obj.step(1)
    else if (!ring) open('viewer')
  })
  return obj
}
let category = 'all',
  timer
const plateDeck = deck($('#ring'), true),
  galleryDeck = deck($('#reel'), false)
function stop() {
  clearInterval(timer)
  timer = null
  $('#play').textContent = '▷'
  label($('#play'), tr('play'))
}
function filters() {
  $('#filters').innerHTML = ['all', 'food', 'lake', 'lawn', 'interiors', 'exterior']
    .filter(
      (k) =>
        k === 'all' || list.some((s) => s.id.startsWith('gallery-') && s.files.length && s.category === k),
    )
    .map(
      (k) =>
        `<button aria-pressed="${category === k}" data-filter="${k}">${tr(['food', 'lawn'].includes(k) ? k + 'Tab' : k)}</button>`,
    )
    .join('')
  $$('[data-filter]').forEach(
    (b) =>
      (b.onclick = () => {
        stop()
        category = b.dataset.filter
        galleryDeck.i = 0
        filters()
        galleryDeck.build()
        $('[data-filter="' + category + '"]').focus({ preventScroll: true })
      }),
  )
}
$('#play').onclick = () => {
  if (timer) {
    stop()
    return
  }
  timer = setInterval(() => {
    if (
      !panel.open &&
      !document.hidden &&
      $('#reel').getBoundingClientRect().top > 0 &&
      $('#reel').getBoundingClientRect().top < innerHeight
    )
      galleryDeck.step(1)
  }, 3500)
  $('#play').textContent = 'Ⅱ'
  label($('#play'), tr('stop'))
}
window.addEventListener('motionchange', stop)
function ask() {
  const s = galleryDeck.items[galleryDeck.i]
  const msg = [tr('hello'), tr('ask'), tr('photo') + ' · ' + s.id + ' · ' + photoName(s)].join('\n')
  if (!send(msg)) {
    if (!panel.open) open('viewer')
    draft($('#photoDraft'), msg)
  }
}
$('#ask').onclick = ask
function viewer() {
  stop()
  const s = galleryDeck.items[galleryDeck.i],
    focus = document.activeElement?.dataset?.v
  content.innerHTML = `<h2 id="panelTitle">${esc(photoName(s))}</h2><div class="viewer">${image(s.id, false)}</div><div class="actions"><button class="circle" data-v="prev" aria-label="${tr('prev')}">←</button><button data-v="zoom">${tr('zoom')} +</button><button data-v="ask">${tr('ask')}</button><button data-v="next" class="circle" aria-label="${tr('next')}">→</button></div><div id="photoDraft"></div>`
  const v = $('.viewer')
  $('img', v).sizes = '100vw'
  $('[data-v=prev]').onclick = () => galleryDeck.step(-1)
  $('[data-v=next]').onclick = () => galleryDeck.step(1)
  $('[data-v=ask]').onclick = ask
  $('[data-v=zoom]').onclick = (e) => {
    const zoom = v.classList.toggle('zoomed')
    e.currentTarget.textContent = tr('zoom') + (zoom ? ' −' : ' +')
    v.scrollLeft = (v.scrollWidth - v.clientWidth) / 2
    v.scrollTop = (v.scrollHeight - v.clientHeight) / 2
  }
  v.ondblclick = () => $('[data-v=zoom]').click()
  swipe(v, (n) => {
    if (!v.classList.contains('zoomed')) galleryDeck.step(n)
  })
  if (focus) $('[data-v=' + focus + ']')?.focus({ preventScroll: true })
}
panel.onkeydown = (e) => {
  if (panel.dataset.kind === 'viewer' && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault()
    galleryDeck.step(e.key === 'ArrowLeft' ? -1 : 1)
  }
}
// The six photographs sit on one perspective track. Scroll and buttons
// drive the same normalized position, so the frame never jumps on release.
const frames = ['space-1', 'hero-1', 'space-3', 'approach-1', 'hero-2', 'approach-6']
let frame = 0,
  lastFrame = -1
const flight = $('#flight')
flight.innerHTML = frames
  .map((id, i) => '<figure>' + image(id) + '<figcaption></figcaption></figure>')
  .join('')
const cards = $$('figure', flight)
function stepFrame(step) {
  goFrame(frame + step)
}
$('#backFrame').onclick = () => stepFrame(-1)
$('#forwardFrame').onclick = () => stepFrame(1)
flight.onkeydown = (e) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault()
    stepFrame(e.key === 'ArrowRight' ? 1 : -1)
  }
  if (e.key === 'Enter') openFrame(frame)
}
function openFrame(i) {
  stop()
  category = 'all'
  filters()
  galleryDeck.build()
  galleryDeck.i = galleryDeck.items.findIndex((s) => s.source === photos[frames[i]].source)
  if (galleryDeck.i < 0) {
    galleryDeck.i = 0
    galleryDeck.paint()
    return
  }
  galleryDeck.paint()
  open('viewer')
}
swipe(flight, stepFrame, (e) => {
  const b = cards[frame].getBoundingClientRect()
  if (e.clientX < b.left) stepFrame(-1)
  else if (e.clientX > b.right) stepFrame(1)
  else openFrame(frame)
})
function renderScene(k, p) {
  if (k === 'spaces') {
    frame = Math.round(p * 5)
    const f = motionOff() ? frame : p * 5
    cards.forEach((card, i) => {
      const d = i - f,
        abs = Math.abs(d)
      card.style.transform =
        'translate3d(' +
        d * 94 +
        '%,' +
        Math.min(1, abs) * (i % 2 ? 5 : -5) +
        '%,' +
        -145 * abs +
        'px) rotateY(' +
        -d * 15 +
        'deg) rotateZ(' +
        Math.max(-3, Math.min(3, d * 2)) +
        'deg)'
      card.style.opacity = Math.max(0, 1 - abs * 0.3)
      card.style.zIndex = 10 - Math.round(abs * 2)
      if (card.dataset.lang !== String(lang)) {
        card.dataset.lang = lang
        $('figcaption', card).textContent = tr('frames')[i]
        const pic = $('img', card)
        if (pic) pic.alt = local(photos[frames[i]].alt)
        else card.dataset.missing = missing
      }
    })
    $('.scrub i').style.transform = 'scaleX(' + (1 + 5 * p) / 6 + ')'
    if (lastFrame !== frame + lang * 10) {
      lastFrame = frame + lang * 10
      $('#spaceCount').textContent = '0' + (frame + 1) + ' / 06'
      $('#spaceName').textContent = tr('frames')[frame]
      $('#backFrame').disabled = !frame
      $('#forwardFrame').disabled = frame === 5
    }
  }
  if (
    k === 'plates' &&
    plateDeck.items.length > 1 &&
    $('#plates').offsetHeight > $('.dining').offsetHeight + 2
  ) {
    const f = p * (plateDeck.items.length - 1)
    plateDeck.i = Math.round(f)
    plateDeck.fraction = motionOff() ? 0 : f - plateDeck.i
    plateDeck.paint()
  }
  if (k === 'lawn') {
    $('.bulbs').style.setProperty('--swing', motionOff() ? '0deg' : Math.sin(p * 4) * 1.8 + 'deg')
    const count = read('capacity')
    $('#capacity').hidden = !count
    if (count)
      $('#capacity').innerHTML =
        tr('upTo') +
        ' <b>' +
        Math.round(count * (motionOff() ? 1 : p)).toLocaleString('en-IN') +
        '</b> ' +
        tr('guestLabel')
  }
  if (k === 'words' && reviews.length) {
    const r = reviews[Math.round(p * (reviews.length - 1))]
    $('blockquote').innerHTML = esc(r.quote) + '<small>' + esc(r.author) + '</small>'
  }
}
// Opt-in, non-musical WebAudio. Two filtered noise bands, no recording.
let audio
$('[data-sound]').onclick = async (e) => {
  const b = e.currentTarget
  try {
    if (!audio) {
      audio = new AudioContext()
      const buf = audio.createBuffer(1, audio.sampleRate * 6, audio.sampleRate),
        data = buf.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      for (const [frequency, gain] of [
        [340, 0.075],
        [1100, 0.018],
      ]) {
        const src = audio.createBufferSource(),
          filter = audio.createBiquadFilter(),
          level = audio.createGain()
        src.buffer = buf
        src.loop = true
        filter.type = 'lowpass'
        filter.frequency.value = frequency
        level.gain.value = gain
        src.connect(filter).connect(level).connect(audio.destination)
        src.start()
        const breeze = audio.createOscillator(),
          depth = audio.createGain()
        breeze.frequency.value = frequency === 340 ? 0.12 : 0.19
        depth.gain.value = gain * 0.6
        breeze.connect(depth).connect(level.gain)
        breeze.start()
      }
    }
    const enabled = !b.classList.contains('on')
    if (enabled) await audio.resume()
    else await audio.suspend()
    b.classList.toggle('on', enabled)
    b.setAttribute('aria-pressed', String(enabled))
  } catch {
    toast(tr('unavailable'))
  }
}
document.addEventListener('visibilitychange', () => {
  if (audio && $('[data-sound]').classList.contains('on')) document.hidden ? audio.suspend() : audio.resume()
})
translate()
init(renderScene)
