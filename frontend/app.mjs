import { loadCatalog } from './catalog.mjs'
import { showEvents, select, highlight, focusEvent } from './map.mjs'

const $ = id => document.getElementById(id)
const icon = name => '<svg aria-hidden="true"><use href="vendor/icons.svg#' + name + '"></use></svg>'
document.querySelectorAll('[data-icon]').forEach(node => node.outerHTML = icon(node.dataset.icon))
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const timeZone = 'Europe/Moscow'
const day = new Intl.DateTimeFormat('sv-SE', { timeZone })
const date = new Intl.DateTimeFormat('ru', { timeZone, day: 'numeric', month: 'short' })
const time = new Intl.DateTimeFormat('ru', { timeZone, hour: '2-digit', minute: '2-digit' })
const money = new Intl.NumberFormat('ru')
const price = e => e.price_rub ? money.format(e.price_rub) + ' ₽' : 'Бесплатно'
const genres = new Map()
const covers = ['concert','theatre','standup','lecture','exhibition','festival','cinema','workshop','excursion']
const genre = e => genres.get(e.genre_code) ?? e.genre_code
const normalize = s => s.toLowerCase().replaceAll('ё', 'е')
const comparators = {
  date: (a,b) => Date.parse(a.starts_at) - Date.parse(b.starts_at),
  price: (a,b) => a.price_rub - b.price_rub,
  expensive: (a,b) => b.price_rub - a.price_rub
}
let events = []
let results = []
let selection = null
let from = ''
let to = ''
let favoritesOnly = false
let saved = new Set()
try { saved = new Set(JSON.parse(localStorage.getItem('kazan-favorites') || '[]')) } catch {}

function cover(e) {
  const idx = Math.max(0, covers.indexOf(e.genre_code))
  return '<div class="cover" style="--x:' + (idx % 3) * 50 + '%;--y:' + Math.floor(idx/3) * 50 + '%"></div>'
}

function favoriteButton(button, event) {
  const apply = () => {
    const isSaved = saved.has(event.id)
    button.setAttribute('aria-pressed', isSaved)
    button.title = isSaved ? 'Убрать из избранного' : 'В избранное'
    button.setAttribute('aria-label', button.title + ' · ' + event.title)
  }
  apply()
  button.onclick = () => {
    if (saved.has(event.id)) saved.delete(event.id)
    else saved.add(event.id)
    try { localStorage.setItem('kazan-favorites', JSON.stringify([...saved])) } catch {}
    apply()
    if (favoritesOnly) filter()
    else if ($('details').open) renderList(false)
  }
}

// Demo titles are sequential numbers. Show the artist prominently and keep
// the official title in the details and search index.
const headline = e => /^Городское событие \d+$/.test(e.title) && e.artist ? e.artist.name : e.title

function showDetails(e) {
  const modal = $('details')
  const start = new Date(e.starts_at)
  modal.innerHTML = `
    <div class="hero">${cover(e)}</div>
    <div class="info">
      <button class="close icon" aria-label="Закрыть">${icon('x')}</button>
      <span class="when">${escape(genre(e))} · ${e.age_rating}+</span>
      <h2>${escape(headline(e))}</h2>
      <div>${escape(headline(e) === e.title ? e.artist?.name || '' : e.title)}</div>
      <p>${icon('calendar-days')}${start.toLocaleDateString('ru', { timeZone, dateStyle:'long' })} · ${time.format(start)}–${time.format(new Date(e.ends_at))}</p>
      <p>${icon('map-pin')}<span>${escape(e.venue.name)}<br>${escape(e.venue.formatted_address)}</span></p>
      ${e.description && e.description !== 'Demonstration event' ? '<p>' + escape(e.description) + '</p>' : ''}
      <div class="actions"><strong>${price(e)}</strong><button class="heart icon">${icon('heart')}</button></div>
    </div>`
  modal.querySelector('.close').onclick = () => modal.close()
  favoriteButton(modal.querySelector('.heart'), e)
  focusEvent(e)
  modal.showModal()
}
$('details').onclose = () => highlight(null)

function renderList(reset = true) {
  const list = $('list')
  const items = [...(selection?.events ?? results)].sort(comparators[$('sort').value])
  const scroll = reset ? 0 : list.scrollTop
  $('back').hidden = !selection
  $('count').textContent = items.length
  document.querySelector('h1').textContent = selection ? 'В этой точке' : favoritesOnly ? 'Избранное' : 'Все события'
  if (selection && items.length > 1) document.querySelector('h1').textContent = 'События группы'
  list.replaceChildren()
  if (!items.length) {
    const message = !events.length ? 'Пока нет событий с координатами' :
      favoritesOnly && !events.some(e => saved.has(e.id)) ? 'В избранном пока пусто' : 'Ничего не найдено'
    list.innerHTML = '<div class="empty">' + message + (events.length ? '<button class="primary">Показать все события</button>' : '') + '</div>'
    if (events.length) list.querySelector('button').onclick = resetFilters
    return
  }
  const fragment = document.createDocumentFragment()
  for (const e of items) {
    const row = document.createElement('article')
    const start = new Date(e.starts_at)
    row.innerHTML = `
      <button class="event">
        ${cover(e)}
        <span class="summary">
          <span class="when">${date.format(start).replace('.', '')} · ${time.format(start)}</span>
          <strong>${escape(headline(e))}</strong>
          <span class="venue">${icon('map-pin')}${escape(e.venue.name)}</span>
          <span class="meta"><span>${escape(genre(e))}</span><b>${price(e)}</b></span>
        </span>
      </button>
      <button class="heart icon">${icon('heart')}</button>`
    row.querySelector('.event').onclick = () => showDetails(e)
    favoriteButton(row.querySelector('.heart'), e)
    row.onmouseenter = () => highlight(e.id)
    row.onmouseleave = () => highlight(null)
    fragment.append(row)
  }
  list.append(fragment)
  list.scrollTop = scroll
}

function filter() {
  const query = normalize($('search').value.trim())
  const code = $('genre').value
  $('genreText').textContent = genres.get(code) ?? 'Все жанры'
  $('genre').parentElement.classList.toggle('active', !!code)
  $('favorites').setAttribute('aria-pressed', favoritesOnly)
  $('dates').classList.toggle('active', !!(from || to))
  $('dates').querySelector('span').textContent = from || to ? 'Даты выбраны' : 'Все даты'
  results = events.filter(e => {
    if (favoritesOnly && !saved.has(e.id)) return false
    if (code && e.genre_code !== code) return false
    const d = day.format(new Date(e.starts_at))
    if ((from && d < from) || (to && d > to)) return false
    return normalize([e.title, e.artist?.name, genre(e), e.venue.name, e.venue.formatted_address].join(' ')).includes(query)
  })
  showEvents(results, group => {
    selection = group
    if (group) expand(false)
    renderList()
  })
}

function resetFilters() {
  from = to = $('genre').value = $('search').value = ''
  favoritesOnly = false
  filter()
}
$('back').onclick = () => select(null)
$('search').oninput = $('genre').onchange = filter
$('sort').onchange = () => {
  $('sort').previousElementSibling.textContent = $('sort').selectedOptions[0].textContent
  renderList()
}
$('favorites').onclick = () => { favoritesOnly = !favoritesOnly; filter() }

const calendar = $('calendar')
const form = calendar.querySelector('form')
$('dates').onclick = () => {
  form.from.value = from
  form.to.value = to
  form.to.min = from
  calendar.showModal()
}
form.from.onchange = () => { form.to.min = form.from.value }
form.onsubmit = e => {
  e.preventDefault()
  from = form.from.value
  to = form.to.value
  calendar.close()
  filter()
}
form.onreset = () => {
  from = to = ''
  calendar.close()
  filter()
}
for (const modal of document.querySelectorAll('dialog')) {
  modal.onclick = e => { if (e.target === modal) modal.close() }
}

function expand(full) {
  document.body.classList.toggle('full', full)
  $('expand').innerHTML = icon(full ? 'minimize' : 'maximize')
  $('expand').title = full ? 'Свернуть карту' : 'Развернуть карту'
  $('expand').setAttribute('aria-label', $('expand').title)
}
$('expand').onclick = () => expand(!document.body.classList.contains('full'))
$('switch').onclick = () => {
  const list = document.body.classList.toggle('list-only')
  $('switch').innerHTML = list ? icon('map') + 'Карта' : icon('list') + 'Список'
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
    if (selection) select(null)
    else expand(false)
  }
})

async function start() {
  const controls = document.querySelectorAll('header input, header button, header select, #sort, #fit')
  controls.forEach(control => control.disabled = true)
  try {
    const catalog = await loadCatalog()
    for (const { code, name } of catalog.genres) {
      genres.set(code, name)
      $('genre').add(new Option(name, code))
    }
    events = catalog.events
    controls.forEach(control => control.disabled = false)
    filter()
  } catch (error) {
    console.error(error)
    $('list').innerHTML = '<div role="alert" class="empty">Не удалось загрузить события<button class="primary">Повторить</button></div>'
    $('list').querySelector('button').onclick = start
  }
}
start()
