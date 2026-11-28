import { useEffect, useRef, useState } from 'react'
import { supabase } from './data.js'

const reportZone = 'America/Sao_Paulo'
const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: reportZone })
const clock = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'medium', timeZone: reportZone,
})
const states = { all: 'Todas', active: 'Ativas (sem falha)', fault: 'Com falha' }
const columns = ['Poste', 'Rua', 'Data e hora (São Paulo)', 'Intensidade (%)', 'Movimento', 'Estado']
const pageSize = 500
const previewSize = 50

function dayAfter(value) {
  const day = new Date(value + 'T00:00:00Z')
  day.setUTCDate(day.getUTCDate() + 1)
  return day.toISOString().slice(0, 10)
}

async function loadReadings(start, end, state, signal) {
  const from = new Date(start + 'T00:00:00-03:00').toISOString()
  const until = new Date(dayAfter(end) + 'T00:00:00-03:00').toISOString()
  const rows = []
  let cursor

  while (true) {
    let query = supabase.from('telemetria')
      .select('evento_id,poste_id,registrado_em,intensidade,movimento_pir,falha,postes(rua)')
      .gte('registrado_em', from).lt('registrado_em', until)
      .order('registrado_em', { ascending: false }).order('evento_id', { ascending: false })
      .limit(pageSize).abortSignal(signal)
    if (state !== 'all') query = query.eq('falha', state === 'fault')
    if (cursor) {
      const { registrado_em: timestamp, evento_id: id } = cursor
      query = query.or(`registrado_em.lt.${timestamp},and(registrado_em.eq.${timestamp},evento_id.lt.${id})`)
    }
    const { data, error } = await query
    if (error) throw error
    if (!data.length) return rows
    rows.push(...data)
    cursor = data.at(-1)
  }
}

function readingValues(row) {
  return [
    row.poste_id, row.postes?.rua ?? '', clock.format(new Date(row.registrado_em)),
    row.intensidade, row.movimento_pir ? 'Sim' : 'Não', row.falha ? 'Com falha' : 'Ativa',
  ]
}

function summarize(rows) {
  const byPole = new Map()
  for (const row of rows) {
    const pole = byPole.get(row.poste_id) ?? { id: row.poste_id, active: 0, fault: 0 }
    pole[row.falha ? 'fault' : 'active'] += 1
    byPole.set(row.poste_id, pole)
  }
  return [...byPole.values()].sort((a, b) => a.id - b.id)
}

async function chartImage(summary, largest) {
  const series = summary.slice(0, 30)
  const canvas = document.createElement('canvas')
  canvas.width = 560
  canvas.height = 78 + series.length * 27
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas unavailable')
  context.fillStyle = '#f7f4fa'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#27203c'
  context.font = 'bold 17px Arial'
  context.fillText('Leituras por poste', 16, 25)
  context.font = '14px Arial'
  context.fillText('Ativas / com falha', 16, 49)
  series.forEach((pole, index) => {
    const y = 63 + index * 27
    const activeWidth = pole.active / largest * 290
    context.fillStyle = '#27203c'
    context.fillText('Poste ' + pole.id, 16, y + 12, 76)
    context.fillText(pole.active + ' / ' + pole.fault, 410, y + 12, 132)
    context.fillStyle = '#20805d'
    context.fillRect(102, y, activeWidth, 15)
    context.fillStyle = '#b83d47'
    context.fillRect(102 + activeWidth, y, pole.fault / largest * 290, 15)
  })
  const content = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!content) throw new Error('Chart image unavailable')
  return {
    content, contentType: 'image/png', width: canvas.width, height: canvas.height,
    dpi: 96, anchor: { row: 1, column: 5 }, title: 'Leituras por poste',
  }
}

export default function ReadingReport() {
  const today = calendar.format(new Date())
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(null)

  useEffect(() => () => request.current?.abort(), [])

  async function search(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const start = form.get('start')
    const end = form.get('end')
    const state = form.get('state')
    if (!start || !end || start > end) {
      setError('A data inicial deve ser anterior ou igual à data final.')
      return
    }
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setResult(null)
    setError('')
    setLoading(true)
    try {
      const rows = await loadReadings(start, end, state, controller.signal)
      if (!controller.signal.aborted) setResult({ rows, start, end, state, summary: summarize(rows) })
    } catch {
      if (!controller.signal.aborted) setError('Não foi possível carregar as leituras. Tente novamente.')
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  async function exportExcel() {
    setExporting(true)
    setError('')
    try {
      const { default: writeExcelFile } = await import('write-excel-file/browser')
      const header = values => values.map(value => ({
        value, fontWeight: 'bold', backgroundColor: '#EDE3F8', fontFamily: 'Arial',
      }))
      const chart = await chartImage(result.summary, largest)
      const sheets = [
        { sheet: 'Leituras', data: [header(columns), ...result.rows.map(readingValues)],
          stickyRowsCount: 1, columns: [12, 44, 30, 19, 15, 18].map(width => ({ width })) },
        { sheet: 'Resumo', data: [
          header(['Poste', 'Leituras ativas', 'Leituras com falha']),
          ...result.summary.map(pole => [pole.id, pole.active, pole.fault]),
          [],
          ['Período', result.start, result.end],
          ['Filtro', states[result.state]],
          ['Fuso', 'America/Sao_Paulo'],
          ['Unidade', 'Leituras de telemetria'],
          ...(result.summary.length > 30 ? [['Gráfico', 'Primeiros 30 postes por ID']] : []),
        ], columns: [{ width: 18 }, { width: 30 }, { width: 26 }], images: [chart] },
      ]
      await writeExcelFile(sheets, { fontFamily: 'Arial' }).toFile(`leituras-${result.start}-a-${result.end}.xlsx`)
    } catch {
      setError('Não foi possível gerar o Excel. Tente novamente.')
    } finally {
      setExporting(false)
    }
  }

  const rows = result?.rows ?? []
  const summary = result?.summary ?? []
  const largest = summary.reduce((max, pole) => Math.max(max, pole.active + pole.fault), 1)

  return (
    <section className="panel reading-report">
      <div className="section-head"><h2>Histórico de leituras</h2><span>Horário de São Paulo</span></div>
      <form className="filters report-filters" data-tour="relatorios" onSubmit={search}>
        <label>Data inicial<input type="date" name="start" defaultValue={today} required /></label>
        <label>Data final<input type="date" name="end" defaultValue={today} required /></label>
        <label>Estado<select name="state">{Object.entries(states).map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}</select></label>
        <button className="button primary" disabled={loading || exporting}>{loading ? 'Consultando…' : 'Consultar'}</button>
      </form>
      {error && <p className="empty" role="alert">{error}</p>}
      {result && <div className="report-result">
        <div className="report-actions">
          <p role="status">{rows.length} {rows.length === 1 ? 'leitura encontrada' : 'leituras encontradas'} · {states[result.state]}</p>
          <button type="button" className="button secondary" disabled={!rows.length || exporting} onClick={() => void exportExcel()}>
            {exporting ? 'Gerando Excel…' : 'Baixar Excel'}
          </button>
        </div>
        {rows.length ? <>
          <figure className="reading-chart">
            <figcaption><strong>Leituras por poste</strong><small>Cada registro com falha conta como uma leitura.</small></figcaption>
            {summary.map(pole => (
              <div className="reading-chart-row" key={pole.id}>
                <strong>Poste {pole.id}</strong>
                <div className="reading-chart-track" aria-hidden="true">
                  <span className="reading-bar-active" style={{ width: pole.active / largest * 100 + '%' }} />
                  <span className="reading-bar-fault" style={{ width: pole.fault / largest * 100 + '%' }} />
                </div>
                <small>{pole.active} ativas · {pole.fault} com falha</small>
              </div>
            ))}
          </figure>
          {rows.length > previewSize && <p className="report-preview">Mostrando as {previewSize} leituras mais recentes. O Excel inclui todas as {rows.length} leituras filtradas.</p>}
          <div className="table-wrap">
            <table>
              <thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
              <tbody>{rows.slice(0, previewSize).map(row => (
                <tr key={row.evento_id + row.registrado_em}>{readingValues(row).map((value, index) => (
                  <td key={columns[index]}>{value}</td>
                ))}</tr>
              ))}</tbody>
            </table>
          </div>
        </> : <p className="empty">Nenhuma leitura para os filtros selecionados.</p>}
      </div>}
    </section>
  )
}
