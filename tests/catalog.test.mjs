import test from 'node:test'
import assert from 'node:assert/strict'
import { cluster, countLabel, loadCatalog } from '../frontend/catalog.mjs'

const event = (id, x, y) => ({ id, venue: { longitude: x, latitude: y } })
const project = ([y, x]) => ({ x, y })

test('Пустой каталог не создаёт маркеры', () => {
  assert.deepEqual(cluster([], project), [])
})

test('Одинаковые координаты остаются одной группой при приближении', () => {
  const events = [event(1, 0, 0), event(2, 0, 0), event(3, 10, 20)]
  const [group] = cluster(events, project)
  assert.equal(group.events.length, 3)
  assert.ok(Math.abs(group.x - 10 / 3) < 1e-8)
  const enlarged = cluster(events, ([y, x]) => ({ x: x * 10, y: y * 10 }))
  assert.deepEqual(enlarged.map(g => g.events.length), [2, 1])
})

test('Точки в соседних ячейках объединяются по расстоянию', () => {
  const events = [event(1, 50, 50), event(2, 52, 52), event(3, 105, 105)]
  const groups = cluster(events, project)
  assert.deepEqual(groups.map(g => g.events.map(e => e.id).sort()), [[1, 2], [3]])
})

test('Группы разделены, каждое событие учтено ровно один раз', () => {
  const events = Array.from({ length: 10000 }, (_, i) => event(i, i % 100 * 11, Math.floor(i / 100) * 11))
  const groups = cluster(events, project)
  const ids = groups.flatMap(g => g.events.map(e => e.id))
  assert.equal(ids.length, events.length)
  assert.equal(new Set(ids).size, events.length)
  for (const a of groups) {
    for (const b of groups) {
      if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 72)
    }
  }
})

test('Загрузка всех страниц, пропуск пустых координат и повторов UUID', async () => {
  const pages = [[event(1, 0, 0), event(2, null, null)], [event(1, 0, 0), {id: 3}], [event(4, 5, 6)]]
  const catalog = await loadCatalog(async path => {
    if (path === 'meta/genres') return { data: [{ code:'theatre', name:'Театр' }] }
    const query = new URLSearchParams(path.split('?')[1])
    assert.equal(query.get('status'), 'published')
    assert.equal(query.get('include'), 'venue,artist')
    const page = Number(query.get('page'))
    return { data: pages[page-1], meta: { page, page_size: 2, total: 5 } }
  })
  assert.deepEqual(catalog.events.map(e => e.id), [1,4])
  assert.equal(catalog.genres[0].name, 'Театр')
})

test('Подписи маркеров согласованы с числом событий', () => {
  assert.deepEqual([1, 2, 11, 12, 21, 25].map(countLabel), [
    '1 событие','2 события','11 событий','12 событий','21 событие','25 событий'
  ])
})
