export const reportZone = 'America/Sao_Paulo'
export const expectedInterval = 60
export const nightStart = 18
export const nightEnd = 6

const reportHour = new Intl.DateTimeFormat('pt-BR', {
  timeZone: reportZone, hour: 'numeric', hourCycle: 'h23',
})

export function historicalMetrics(rows, summary) {
  const movementByHour = Array(24).fill(0)
  const night = { total: 0, half: 0, full: 0, other: 0 }
  for (const row of rows) {
    const hour = Number(reportHour.format(new Date(row.registrado_em)))
    if (row.movimento_pir) movementByHour[hour] += 1
    if (row.falha || (hour >= nightEnd && hour < nightStart)) continue
    night.total += 1
    if (row.intensidade === 50) night.half += 1
    else if (row.intensidade === 100) night.full += 1
    else night.other += 1
  }
  const movement = movementByHour.map((count, hour) => ({ count, hour }))
    .filter(item => item.count > 0)
    .sort((a, b) => b.count - a.count || a.hour - b.hour)
  const faults = summary.filter(pole => pole.fault > 0)
    .sort((a, b) => b.fault - a.fault || a.id - b.id)
  return { movement, night, faults }
}

export function latePoles(poles, now, seconds) {
  return poles.filter(pole => !pole.updatedAt || now - Date.parse(pole.updatedAt) > seconds * 1000)
}

export function elapsedTime(timestamp, now) {
  const minutes = Math.floor(Math.max(0, now - Date.parse(timestamp)) / 60_000)
  if (minutes === 0) return 'menos de 1 min'
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  return [days && `${days} d`, hours && `${hours} h`, minutes % 60 && `${minutes % 60} min`]
    .filter(Boolean).join(' ')
}
