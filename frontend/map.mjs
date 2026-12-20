import { cluster, countLabel } from './catalog.mjs'

const $ = id => document.getElementById(id)
const map = L.map('map', {
  zoomControl: false, zoomSnap: 0.1, zoomDelta: 0.7, minZoom: 10, maxZoom: 15,
  maxBoundsViscosity: 1, zoomAnimation: false
}).setView([55.797, 49.07], 12)

// The local raster covers tiles x=2601..2610, y=1276..1282 at zoom 12.
const position = (x, y) => map.unproject([2601 * 256 + x, 1276 * 256 + y], 12)
const bounds = L.latLngBounds(position(0, 0), position(2560, 1792))
map.setMaxBounds(bounds)
L.imageOverlay('assets/kazan.webp', bounds).addTo(map)
map.attributionControl.setPrefix(false).addAttribution(
  '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>'
)

const labels = L.layerGroup().addTo(map)
const markers = L.layerGroup().addTo(map)
const places = [
  ['Казань', 55.784, 49.112, 'city'],
  ['Волга', 55.776, 49.011, 'river', -36],
  ['Казанка', 55.807, 49.116, 'river', -12],
  ['Кировский', 55.825, 49.016],
  ['Московский', 55.849, 49.045],
  ['Авиастроительный', 55.868, 49.11],
  ['Ново-Савиновский', 55.831, 49.145],
  ['Приволжский', 55.749, 49.119],
  ['Советский', 55.788, 49.212],
  ['Вахитовский', 55.776, 49.143],
  ['Юдино', 55.811, 48.903, 'town'],
  ['Залесный', 55.858, 48.885, 'town'],
  ['Верхний Услон', 55.766, 48.982, 'town'],
  ['Печищи', 55.8, 48.87, 'town'],
  ['Осиново', 55.883, 48.88, 'town'],
  ['Горки', 55.756, 49.201, 'town'],
  ['Дербышки', 55.857, 49.247, 'town'],
  ['Лебяжье', 55.837, 48.965, 'town'],
  ['Салмачи', 55.731, 49.258, 'town'],
  ['Боровое Матюшино', 55.67, 49.108, 'town']
]
let roads = []
let groups = []
let current = []
let active = null
let onSelect = () => {}

function drawLabels() {
  labels.clearLayers()
  const boxes = groups.map(g => [g.x, g.y, 30, 30])
  function add(name, latLng, kind = 'district', angle = 0) {
    const { x, y } = map.project(latLng)
    const width = name.length * (kind === 'city' ? 8 : kind === 'district' ? 4.7 : 3.6)
    const radians = angle * Math.PI / 180
    const w = Math.abs(width * Math.cos(radians)) + 6
    const h = Math.abs(width * Math.sin(radians)) + (kind === 'city' ? 21 : 11)
    if (boxes.some(([u, v, a, b]) => Math.abs(x-u) < w+a && Math.abs(y-v) < h+b)) return
    boxes.push([x, y, w, h])
    const label = document.createElement('span')
    label.textContent = name
    label.style.transform = 'translate(-50%, -50%) rotate(' + angle + 'deg)'
    const icon = L.divIcon({ className: 'label ' + kind, html: label, iconSize: [0, 0] })
    L.marker(latLng, { icon, interactive: false, keyboard: false }).addTo(labels)
  }
  for (const [name, lat, lng, kind, angle] of places) add(name, [lat, lng], kind, angle)
  if (map.getZoom() >= 11.6) {
    for (const [name, x, y, angle] of roads) add(name, position(x, y), 'road', angle)
  }
}
fetch('assets/roads.json').then(r => r.json()).then(data => {
  roads = data
  drawLabels()
})

export function highlight(id) {
  for (const group of groups) {
    group.marker.getElement()?.classList.toggle('highlight', group.events.some(e => e.id === id))
  }
}

export function select(group) {
  active = group
  for (const item of groups) {
    item.marker.getElement()?.setAttribute('aria-pressed', String(item === group))
  }
  onSelect(group)
}

function drawMarkers() {
  markers.clearLayers()
  groups = cluster(current, coords => map.project(coords))
  for (const group of groups) {
    const n = group.events.length
    const size = n === 1 ? 36 : n < 5 ? 46 : n < 10 ? 52 : 60
    const icon = L.divIcon({
      className: 'marker ' + (n === 1 ? 'single' : 'group'),
      html: '<span>' + (n === 1 ? '' : n) + '</span>',
      iconSize: [size, size], iconAnchor: [size/2, n === 1 ? size : size/2]
    })
    const title = countLabel(n) + ' · ' + [...new Set(group.events.map(e => e.venue.name))].join(', ')
    group.marker = L.marker(map.unproject([group.x, group.y]), { icon, title, riseOnHover: true })
      .on('click', () => select(active === group ? null : group))
      .addTo(markers)
    const el = group.marker.getElement()
    el.setAttribute('aria-label', title)
    el.addEventListener('keydown', e => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); el.click() }
    })
  }
  drawLabels()
  if (active) {
    const id = active.events[0].id
    select(groups.find(g => g.events.some(e => e.id === id)) ?? null)
  }
}

export function fit() {
  const points = current.map(e => [e.venue.latitude, e.venue.longitude])
  if (!points.length) points.push([55.85, 49.18], [55.74, 48.9])
  const compact = map.getSize().x < 620
  map.fitBounds(points, {
    paddingTopLeft: [compact ? 36 : 52, 60],
    paddingBottomRight: [compact ? 82 : 102, 62],
    maxZoom: 13.6, animate: false
  })
}

export function showEvents(events, callback) {
  active = null
  current = events
  onSelect = callback
  fit()
  drawMarkers()
  select(null)
}

export function focusEvent(event) {
  const group = groups.find(g => g.events.includes(event))
  if (group) map.panInside(group.marker.getLatLng(), { padding: [60, 65] })
  highlight(event.id)
}

function resize() {
  if (!$('map').clientWidth || !$('map').clientHeight) return
  map.invalidateSize({ pan: false })
  map.setMinZoom(9)
  map.setMinZoom(map.getBoundsZoom(bounds, true))
  if (active) map.setView(active.marker.getLatLng(), map.getZoom(), { animate: false })
  else fit()
}
new ResizeObserver(resize).observe($('map'))

function updateZoom() {
  $('plus').disabled = map.getZoom() >= map.getMaxZoom()
  $('minus').disabled = map.getZoom() <= map.getMinZoom()
}
map.on('zoomend', () => { drawMarkers(); updateZoom() })
map.on('zoomlevelschange', updateZoom)
map.on('click', () => { if (active) select(null) })
function zoom(delta) {
  map.setView(active?.marker.getLatLng() ?? map.getCenter(), map.getZoom() + delta)
}
$('plus').onclick = () => zoom(0.7)
$('minus').onclick = () => zoom(-0.7)
$('fit').onclick = () => { select(null); fit() }
