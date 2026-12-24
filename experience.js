import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import lettering from './lettering.json'
import { tr } from './translations.js'
gsap.registerPlugin(ScrollTrigger)
ScrollTrigger.config({ ignoreMobileResize: true })
const $ = (q) => document.querySelector(q)
const clamp = (v) => Math.min(1, Math.max(0, v))
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
const intro = $('#intro'),
  site = $('#site'),
  portal = $('#portal')
let playing = false,
  paused = reduce.matches,
  timeline,
  deadline,
  ready = false
const target = { x: 0, y: 0 }
const lenis = new Lenis({
  duration: 1.05,
  smoothWheel: !paused,
  syncTouch: false,
  anchors: false,
  autoRaf: false,
  prevent: (node) => !!node.closest?.('dialog'),
})
lenis.on('scroll', ScrollTrigger.update)
gsap.ticker.add((time) => lenis.raf(time * 1000))
export function locking() {
  if (playing || $('dialog[open]')) lenis.stop()
  else lenis.start()
}
export function go(id, immediate = false) {
  const el = document.getElementById(id)
  if (!el) return
  lenis.scrollTo(el, {
    immediate: immediate || paused,
    force: true,
    onComplete() {
      el.tabIndex = -1
      el.focus({ preventScroll: true })
    },
  })
}
export const motionOff = () => paused
let ratio = 0,
  scale = 1,
  ripple = 0
// The counter is a contour of the original O path. Even-odd fill subtracts
// that exact contour from the opaque backdrop. Transform vector coordinates,
// never a screen-sized bitmap, even at the end of the dive.
function drawPortal() {
  const { w, h, word, cx, cy, hole } = lettering
  const W = innerWidth,
    H = innerHeight,
    s = Math.min((W * 0.77) / w, (H * 0.26) / h),
    x = W / 2 - (w * s) / 2,
    y = H * 0.46 - (h * s) / 2
  const ox = x + s * cx,
    oy = y + s * cy
  portal.setAttribute('viewBox', '0 0 ' + W + ' ' + H)
  portal.innerHTML = `<defs><clipPath id="loaded"><rect x="-10" y="-10" height="800" width="${(w + 20) * ratio}"/></clipPath></defs>
 <g id="dive"><g transform="translate(${x} ${y}) scale(${s})">
 <path d="M-50000 -50000H50000V50000H-50000Z ${hole}" fill-rule="evenodd" fill="#191d18"/>
 <path d="${word}" fill-rule="nonzero" fill="#4b493c" stroke="#f8d38d" stroke-width="2"/>
 <path d="${word}" fill-rule="nonzero" clip-path="url(#loaded)" fill="#f8d38d"/>
 <circle id="ripple" cx="${cx}" cy="${cy}" fill="none" stroke="#f8d38d" stroke-width="3"/>
 </g></g>`
  function update() {
    $('#dive').setAttribute('transform', `translate(${ox} ${oy}) scale(${scale}) translate(${-ox} ${-oy})`)
    $('#ripple').setAttribute('r', 320 + 540 * ripple)
    $('#ripple').style.opacity = (1 - ripple) * 0.7
    $('#loaded rect').setAttribute('width', (w + 20) * ratio)
  }
  portal.update = update
  update()
}
function progress(value) {
  ratio = Math.max(ratio, value)
  $('output').textContent = Math.floor(100 * ratio) + '%'
  portal.update?.()
}
function finish() {
  if (!playing) return
  playing = false
  timeline?.kill()
  gsap.set('#cover', { scale: 1 })
  clearTimeout(deadline)

  intro.hidden = true
  site.inert = false
  document.documentElement.classList.remove('lock')
  locking()
  try {
    sessionStorage.setItem('gc04-intro', 'seen')
  } catch {}
  document.documentElement.classList.add('arrived')
  gsap.set('.rise', { clearProps: 'opacity,transform' })
  if (!paused)
    gsap.from('.rise', {
      y: 30,
      opacity: 0,
      stagger: 0.1,
      duration: 0.85,
      ease: 'power3.out',
      overwrite: true,
    })
  $('#home').tabIndex = -1
  $('#home').focus({ preventScroll: true })
}
function dive() {
  if (!playing) return
  const state = { k: 1 }
  timeline = gsap.timeline({ onComplete: finish })
  if (paused) {
    gsap.set('.rise', { opacity: 1 })
    timeline.to(intro, { opacity: 0, duration: 0.32 })
    return
  }
  timeline
    .fromTo('#cover', { scale: 1 }, { scale: 1.055, duration: 1.45, ease: 'power3.inOut' }, 0.15)
    .to('#cover', { scale: 1, duration: 0.94, ease: 'power2.out' }, 1.6)
    .to('#loadInfo', { opacity: 0, duration: 0.32 }, 0)
    .to(
      state,
      {
        k: 104,
        duration: 2.4,
        ease: 'power4.inOut',
        onUpdate() {
          scale = state.k
          portal.update()
        },
      },
      0.14,
    )
    .to(portal, { opacity: 0, duration: 0.6 }, 1.12)
}
function start(reverse = false) {
  if (playing) return
  playing = true
  site.inert = true
  document.documentElement.classList.add('lock')
  locking()
  intro.hidden = false
  scale = reverse && !paused ? 104 : 1
  ripple = 0
  ratio = ready ? 1 : 0
  drawPortal()
  gsap.set([intro, portal, '#loadInfo'], { opacity: 1, filter: 'none' })
  progress(ratio)
  $('#skip').focus({ preventScroll: true })
  const started = performance.now()
  gsap.killTweensOf('.rise')
  gsap.set('.rise', { opacity: 0 })
  document.documentElement.classList.remove('arrived')
  if (reverse) {
    gsap.set('#loadInfo', { opacity: 0 })
    const state = { s: scale }
    timeline = gsap
      .timeline({ onComplete: finish })
      .to(state, {
        s: 1,
        duration: paused ? 0.3 : 1.6,
        ease: 'power4.inOut',
        onUpdate() {
          scale = state.s
          portal.update()
        },
      })
      .call(() => go('home', true))
      .to(intro, { opacity: 0, duration: 0.4 })
    return
  }
  go('home', true)
  const check = () => {
    if (!playing) return
    let elapsed = performance.now() - started
    ripple = paused ? 1 : (elapsed % 1700) / 1700
    portal.update()
    if ((ready && elapsed >= 1800) || elapsed >= 6000) dive()
    else deadline = setTimeout(check, 33)
  }
  check()
}
$('#skip').onclick = () => {
  go('home', true)
  finish()
}
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && playing) {
    go('home', true)
    finish()
  }
})
$('#replay').onclick = () => start()
$('#top').onclick = () => start(true)
function motion() {
  document.documentElement.classList.toggle('still', paused)

  lenis.options.smoothWheel = !paused
  document.querySelectorAll('[data-pause]').forEach((b) => {
    b.textContent = paused ? '▷' : 'Ⅱ'
    b.setAttribute('aria-label', (b.title = tr(paused ? 'resume' : 'pause')))
    b.setAttribute('aria-pressed', String(paused))
  })
}
export const updateMotion = motion
function setPause(p) {
  paused = p
  motion()
  refresh()
  if (playing) finish()
  window.dispatchEvent(new CustomEvent('motionchange'))
}
document.querySelectorAll('[data-pause]').forEach((b) => (b.onclick = () => setPause(!paused)))
reduce.addEventListener('change', () => setPause(reduce.matches))
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') {
    target.x = (2 * e.clientX) / innerWidth - 1
    target.y = 1 - (2 * e.clientY) / innerHeight
    drift()
  }
})
const tilt = $('.tilt')
if ('DeviceOrientationEvent' in window && matchMedia('(pointer:coarse)').matches) {
  tilt.hidden = false
  const handle = (e) => {
    target.x = clamp((e.gamma + 25) / 50) * 2 - 1
    target.y = clamp((e.beta - 15) / 50) * 2 - 1
    drift()
  }
  tilt.onclick = async () => {
    try {
      const off = tilt.getAttribute('aria-pressed') === 'true'
      if (
        !off &&
        DeviceOrientationEvent.requestPermission &&
        (await DeviceOrientationEvent.requestPermission()) !== 'granted'
      )
        throw Error()
      window[off ? 'removeEventListener' : 'addEventListener']('deviceorientation', handle)
      tilt.setAttribute('aria-pressed', String(!off))
    } catch {
      tilt.textContent = tr('unavailable')
    }
  }
}
// No canvas or per-frame paint. Only animate the photographic layer on input.
const cover = $('#cover'),
  head = $('header')
const moveX = gsap.quickTo(cover, 'x', { duration: 0.65, ease: 'power3.out' })
const moveY = gsap.quickTo(cover, 'y', { duration: 0.65, ease: 'power3.out' })
function drift() {
  if (!paused && !playing && !$('dialog[open]') && scrollY < innerHeight) {
    moveX(-target.x * 6)
    moveY(target.y * 5)
  }
}
let walk, update, plates
export function refresh() {
  ScrollTrigger.refresh()
  lenis.resize()
  if (walk) update('spaces', walk.progress)
}
export function goFrame(i) {
  if (!walk) return
  lenis.scrollTo(walk.start + (walk.end - walk.start) * clamp(i / 5), { duration: 0.62, immediate: paused })
}
export function init(renderScene) {
  document.documentElement.classList.remove('starting')
  update = renderScene
  const drive = (name) =>
    ScrollTrigger.create({
      trigger: '#' + name,
      start: 'top top',
      end: 'bottom bottom',
      invalidateOnRefresh: true,
      onUpdate: (st) => update(name, st.progress),
      onRefresh: (st) => update(name, st.progress),
    })
  // CSS sticky provides the pin without layout spacers, including on touch screens.
  walk = drive('spaces')
  if (document.querySelectorAll('#ring .tile').length > 1) plates = drive('plates')
  if (!$('#words').hidden) drive('words')
  ScrollTrigger.create({
    trigger: '#lawn',
    start: 'top 85%',
    end: 'center center',
    onUpdate: (st) => update('lawn', st.progress),
  })
  ScrollTrigger.create({
    start: 0,
    end: 'max',
    onUpdate: (st) => {
      head.classList.toggle('solid', scrollY > 90)
      head.classList.toggle('away', scrollY > 110 && st.direction > 0 && !playing)
    },
  })
  if (!paused) {
    gsap.fromTo(
      '.postcards .small',
      { yPercent: 10 },
      {
        yPercent: -7,
        ease: 'none',
        scrollTrigger: { trigger: '#story', start: 'top bottom', end: 'bottom top', scrub: true },
      },
    )
  }
  let seen = false
  try {
    seen = !!sessionStorage.getItem('gc04-intro')
  } catch {}
  if (!seen && !location.hash) start()
  else {
    document.documentElement.classList.add('arrived')
    if (location.hash) go(location.hash.slice(1), true)
  }
  const assets = [
    document.fonts.load('48px Display'),
    document.fonts.load('16px Body'),
    $('#cover .active img')?.decode() || Promise.resolve(),
  ]
  let done = 0
  Promise.allSettled(assets.map((p) => p.finally(() => progress(++done / assets.length)))).then(() => {
    ready = true
    refresh()
  })
  addEventListener('resize', () => {
    if (playing) drawPortal()
  })
}
