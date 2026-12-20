async function request(path) {
  const response = await fetch('/api/v1/' + path, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  return response.json()
}

export async function loadCatalog(get = request) {
  const { data: genres } = await get('meta/genres')
  const events = new Map()
  for (let page = 1; ; page++) {
    const { data, meta } = await get(
      'events?status=published&include=venue,artist&sort=starts_at&page_size=100&page=' + page
    )
    for (const event of data) {
      const { latitude, longitude } = event.venue ?? {}
      if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
        events.set(event.id, event)
      }
    }
    if (!data.length || meta.page * meta.page_size >= meta.total) break
  }
  return { genres, events: [...events.values()] }
}

// Work in projected pixels so the radius stays the same on screen at every zoom.
export function cluster(events, project, radius = 72) {
  const sites = new Map()
  for (const event of events) {
    const { latitude, longitude } = event.venue
    const key = latitude + ',' + longitude
    if (!sites.has(key)) {
      const { x, y } = project([latitude, longitude])
      sites.set(key, { x, y, events: [] })
    }
    sites.get(key).events.push(event)
  }
  // Merge nearby centres, then recheck the new centre against its neighbours.
  // One grid cell can hold at most one centre (diagonal = radius).
  const size = radius / Math.SQRT2
  const grid = new Map()
  for (const site of [...sites.values()].sort((a, b) => a.x - b.x || a.y - b.y)) {
    let { x, y, events: members } = site
    while (true) {
      const col = Math.floor(x / size)
      const row = Math.floor(y / size)
      let closest
      let distance = radius
      for (let i = col - 2; i <= col + 2; i++) {
        for (let j = row - 2; j <= row + 2; j++) {
          const key = i + ',' + j
          const other = grid.get(key)
          if (!other) continue
          const d = Math.hypot(x - other.x, y - other.y)
          if (d < distance) {
            closest = key
            distance = d
          }
        }
      }
      if (!closest) {
        grid.set(col + ',' + row, { x, y, events: members })
        break
      }
      const other = grid.get(closest)
      grid.delete(closest)
      const weight = other.events.length / (other.events.length + members.length)
      x += (other.x - x) * weight
      y += (other.y - y) * weight
      members = members.concat(other.events)
    }
  }
  return [...grid.values()]
}

export function countLabel(n) {
  const ending = n % 100
  if (ending >= 11 && ending <= 14) return n + ' событий'
  if (n % 10 === 1) return n + ' событие'
  if ([2, 3, 4].includes(n % 10)) return n + ' события'
  return n + ' событий'
}
