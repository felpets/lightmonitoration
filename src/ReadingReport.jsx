import { useEffect, useRef, useState } from 'react'
import { supabase } from './data.js'
import { elapsedTime, expectedInterval, historicalMetrics, latePoles, nightEnd, nightStart, reportZone } from './reportMetrics.js'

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

async function loadReadings(start, end, signal) {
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
    const pole = byPole.get(row.poste_id) ?? { id: row.poste_id, street: row.postes?.rua, active: 0, fault: 0 }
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

function CurrentReport({ poles, polesLoading, polesUnavailable }) {
  const [interval, setIntervalInput] = useState(String(expectedInterval))
  const [now, setNow] = useState(Date.now)
  const [tickets, setTickets] = useState(null)
  const [ticketError, setTicketError] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let next
    async function refresh() {
      try {
        const { count, data, error } = await supabase.from('chamados')
          .select('id,poste_id,criado_em', { count: 'exact' })
          .is('concluido_em', null).order('criado_em').order('id')
          .limit(1).abortSignal(controller.signal)
        if (error) throw error
        if (controller.signal.aborted) return
        setTickets({ count, oldest: data[0] })
        setTicketError(false)
      } catch {
        if (!controller.signal.aborted) setTicketError(true)
      }
      if (!controller.signal.aborted) next = setTimeout(refresh, 15_000)
    }
    void refresh()
    const timer = setInterval(() => setNow(Date.now()), 3000)
    return () => {
      controller.abort()
      clearTimeout(next)
      clearInterval(timer)
    }
  }, [])

  const seconds = Number(interval)
  const valid = Number.isSafeInteger(seconds) && seconds >= 1
  const late = valid ? latePoles(poles, now, seconds) : []
  return (
    <section className="report-indicators" aria-label="Situação atual">
      <h3>Situação atual</h3>
      <div className="report-grid">
        <article>
          <h4>Postes sem telemetria no intervalo esperado</h4>
          <label className="report-interval">Intervalo esperado (segundos)
            <input type="number" min="1" step="1" value={interval} onChange={event => setIntervalInput(event.target.value)} />
          </label>
          <p className="report-note">Considera a última medição de cada poste, incluindo postes sem leitura registrada.</p>
          {polesUnavailable ? <p>Telemetria ou cadastro indisponível.</p>
            : polesLoading ? <p>Consultando postes…</p>
              : !valid ? <p>Informe um intervalo inteiro maior que zero.</p>
                : !poles.length ? <p>Nenhum poste cadastrado.</p>
                  : !late.length ? <p>Todos os postes têm leitura dentro do intervalo.</p>
                    : <ul className="report-list">{late.map(pole => (
                      <li key={pole.id}>
                        <span><strong>Poste {pole.id}</strong><small>{pole.street}</small></span>
                        <span>{pole.updatedAt ? elapsedTime(pole.updatedAt, now) + ' sem leitura' : 'Sem leitura registrada'}</span>
                      </li>
                    ))}</ul>}
        </article>
        <article>
          <h4>Chamados em aberto</h4>
          {ticketError ? <p>Não foi possível consultar os chamados.</p>
            : !tickets ? <p>Consultando chamados…</p>
              : <>
                <p className="report-number">{tickets.count}</p>
                {tickets.oldest ? <p>Mais antigo: chamado #{tickets.oldest.id}, poste {tickets.oldest.poste_id}, aberto há <strong>{elapsedTime(tickets.oldest.criado_em, now)}</strong>.</p>
                  : <p>Nenhum chamado aguarda atendimento.</p>}
              </>}
        </article>
      </div>
    </section>
  )
}

const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })

function PeriodReport({ metrics }) {
  const { faults, movement, night } = metrics
  return (
    <section className="report-indicators" aria-label="Indicadores do período">
      <h3>Indicadores do período</h3>
      <p className="report-note">Os indicadores usam todas as leituras entre as datas selecionadas. O filtro de estado vale para o histórico e o Excel.</p>
      <div className="report-grid">
        <article>
          <h4>Postes com mais leituras de falha</h4>
          {faults.length ? <ol className="report-list">{faults.map(pole => (
            <li key={pole.id}>
              <span><strong>Poste {pole.id}</strong><small>{pole.street}</small></span>
              <strong>{pole.fault}</strong>
            </li>
          ))}</ol> : <p>Nenhuma leitura com falha no período.</p>}
        </article>
        <article>
          <h4>Horários com mais movimento</h4>
          <p className="report-note">Leituras com movimento, agrupadas por faixa de uma hora no horário de São Paulo.</p>
          {movement.length ? <ul className="report-list">{movement.map(({ hour, count }) => (
            <li key={hour}>
              <span>{String(hour).padStart(2, '0')}:00–{String(hour).padStart(2, '0')}:59</span>
              <progress max={movement[0].count} value={count} aria-label={`${count} leituras com movimento às ${hour} horas`} />
              <strong>{count}</strong>
            </li>
          ))}</ul> : <p>Nenhum registro de movimento no período.</p>}
        </article>
        <article>
          <h4>Intensidade das leituras noturnas sem falha</h4>
          <p className="report-note">{nightStart}h às {String(nightEnd).padStart(2, '0')}h, horário de São Paulo.</p>
          {night.total ? <>
            <p>{night.total} {night.total === 1 ? 'leitura noturna sem falha' : 'leituras noturnas sem falha'}</p>
            <dl className="report-percentages">
              <div><dt>Intensidade de 50%</dt><dd>{percent.format(night.half / night.total)}</dd></div>
              <div><dt>Intensidade de 100%</dt><dd>{percent.format(night.full / night.total)}</dd></div>
              {night.other > 0 && <div><dt>Outras intensidades</dt><dd>{percent.format(night.other / night.total)}</dd></div>}
            </dl>
          </> : <p>Nenhuma leitura noturna sem falha no período.</p>}
        </article>
      </div>
    </section>
  )
}

export default function ReadingReport({ poles, polesLoading, polesUnavailable }) {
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
      const allRows = await loadReadings(start, end, controller.signal)
      if (controller.signal.aborted) return
      const rows = state === 'all' ? allRows : allRows.filter(row => row.falha === (state === 'fault'))
      const summary = summarize(rows)
      const metrics = historicalMetrics(allRows, state === 'all' ? summary : summarize(allRows))
      setResult({ rows, start, end, state, summary, metrics })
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
      <div className="report-current">
        <CurrentReport poles={poles} polesLoading={polesLoading} polesUnavailable={polesUnavailable} />
      </div>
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
        <PeriodReport metrics={result.metrics} />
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
