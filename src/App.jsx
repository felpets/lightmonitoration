import { useEffect, useRef, useState } from 'react'
import logo from './img/icon-poste.png'
import PoleMap from './PoleMap.jsx'
import ReadingReport from './ReadingReport.jsx'
import DashboardTour from './DashboardTour.jsx'
import { supabase, useCatalog, useSession, useTelemetry } from './data.js'
import { expectedInterval } from './reportMetrics.js'
import './App.css'

const pages = [
  ['visao-geral', 'Visão geral', 'fa-house'],
  ['postes', 'Postes', 'fa-location-dot'],
  ['relatorios', 'Relatórios', 'fa-chart-column'],
  ['chamados', 'Chamados', 'fa-ticket'],
  ['configuracoes', 'Configurações', 'fa-gear'],
]

const statusLabels = { ok: 'Operacional', fault: 'Com falha', pending: 'Sem leitura' }
const dateTime = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'medium', timeZone: 'America/Sao_Paulo',
})

function formatDate(timestamp) {
  return timestamp ? dateTime.format(new Date(timestamp)) : 'Sem leitura'
}

function readLocal(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}

function getPage() {
  return pages.find(([id]) => '#' + id === window.location.hash)?.[0] ?? pages[0][0]
}

function Icon({ name }) {
  return <i className={'fa-solid ' + name} aria-hidden="true" />
}

function Status({ pole }) {
  return <span className={'status ' + pole.status}>{statusLabels[pole.status]}</span>
}

function PoleTable({ items, onSelect }) {
  if (!items.length) return <p className="empty">Nenhum poste encontrado.</p>

  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Poste</th><th>Status</th><th>Última atualização</th><th>Ações</th></tr></thead>
        <tbody>{items.map(pole => (
          <tr key={pole.id}>
            <td><strong>Poste {pole.id}</strong><small>{pole.street}</small></td>
            <td><Status pole={pole} /></td>
            <td>{formatDate(pole.updatedAt)}</td>
            <td><button className="icon-button" aria-label={'Ver detalhes do Poste ' + pole.id} onClick={() => onSelect(pole)}> <Icon name="fa-file-lines" /> </button></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}

function poleFields(form) {
  const rua = form.get('rua').trim()
  const latitude = form.get('latitude')
  const longitude = form.get('longitude')
  if (!rua) return { error: 'Informe a rua do poste.' }
  if (Boolean(latitude) !== Boolean(longitude)) {
    return { error: 'Preencha a latitude e a longitude juntas ou deixe os dois campos em branco.' }
  }
  return {
    values: {
      rua,
      bairro_id: Number(form.get('bairro')),
      latitude: latitude === '' ? null : Number(latitude),
      longitude: longitude === '' ? null : Number(longitude),
    },
  }
}

function PoleFields({ bairros, loading, pole }) {
  return <>
    <label>Rua<input name="rua" defaultValue={pole?.street ?? ''} required /></label>
    <label>Bairro<select name="bairro" defaultValue={pole?.bairroId ?? ''} required>
      <option value="" disabled>{loading ? 'Carregando bairros…' : bairros.length ? 'Selecione um bairro' : 'Nenhum bairro disponível'}</option>
      {bairros.map(bairro => <option key={bairro.id} value={bairro.id}>{bairro.nome}</option>)}
    </select></label>
    <label>Latitude (opcional)<input name="latitude" type="number" min="-90" max="90" step="any" defaultValue={pole?.latitude ?? ''} /></label>
    <label>Longitude (opcional)<input name="longitude" type="number" min="-180" max="180" step="any" defaultValue={pole?.longitude ?? ''} /></label>
  </>
}

function AddPoleButton({ bairros, loading, onAdded }) {
  const dialog = useRef(null)
  const [saving, setSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (saving) return
    const fields = poleFields(new FormData(event.currentTarget))
    if (fields.error) {
      setErrorMessage(fields.error)
      return
    }

    setErrorMessage('')
    setSaving(true)
    try {
      const { error } = await supabase.from('postes').insert(fields.values)
      if (error) throw error
    } catch {
      setErrorMessage('Não foi possível cadastrar o poste. Tente novamente.')
      return
    } finally {
      setSaving(false)
    }
    dialog.current?.close()
    onAdded()
  }

  return <>
    <button type="button" className="button primary" onClick={() => dialog.current.showModal()}>
      <Icon name="fa-plus" /> Adicionar poste
    </button>
    <dialog ref={dialog} aria-labelledby="add-pole-title" onCancel={event => {
      if (saving) event.preventDefault()
    }} onClose={event => {
      event.currentTarget.querySelector('form').reset()
      setErrorMessage('')
    }}>
      <div className="section-head">
        <h2 id="add-pole-title">Adicionar poste</h2>
        <button type="button" className="icon-button" aria-label="Fechar janela" disabled={saving} onClick={() => dialog.current.close()}>×</button>
      </div>
      <div className="dialog-content">
        <form onSubmit={submit}>
          <PoleFields bairros={bairros} loading={loading} />
          {errorMessage && <p role="alert">{errorMessage}</p>}
          <button className="button primary" type="submit" disabled={saving || !bairros.length}>
            {saving ? 'Salvando…' : 'Salvar poste'}
          </button>
        </form>
      </div>
    </dialog>
  </>
}

function Dashboard() {
  const { postes, bairros, equipes, chamados, catalogError, loading } = useCatalog()
  const { readings, connection } = useTelemetry()
  const [now, setNow] = useState(Date.now)
  const byPole = new Map(readings.map(reading => [reading.poste_id, reading]))
  const openTickets = new Set(chamados.filter(ticket => !ticket.concluido_em).map(ticket => ticket.poste_id))
  const poles = postes.map(pole => {
    const reading = byPole.get(pole.id)
    const hasRecentReading = now - Date.parse(reading?.medido_em) < expectedInterval * 1000
    const hasFault = reading?.falha || openTickets.has(pole.id)
    return {
      id: pole.id, street: pole.rua, bairro: pole.bairros?.nome, bairroId: pole.bairro_id,
      latitude: pole.latitude, longitude: pole.longitude,
      updatedAt: reading?.medido_em, motion: reading?.movimento, intensity: reading?.intensidade,
      hasFault,
      status: hasRecentReading ? (hasFault ? 'fault' : 'ok') : 'pending',
    }
  })
  const [page, setPage] = useState(getPage)
  const [collapsed, setCollapsed] = useState(false)
  const [selectedId, setSelectedId] = useState(null)
  const selected = poles.find(pole => pole.id === selectedId)
  const [poleAction, setPoleAction] = useState('details')
  const [poleError, setPoleError] = useState('')
  const [dismissed, setDismissed] = useState(null)
  const [showAlert, setShowAlert] = useState(() => readLocal('light-alert', true))
  const [saving, setSaving] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [notice, setNotice] = useState('')
  const [tourOpen, setTourOpen] = useState(false)
  const modal = useRef(null)
  const tourButton = useRef(null)

  useEffect(() => {
    const updateClock = () => setNow(Date.now())
    const timer = setInterval(updateClock, 1000)
    document.addEventListener('visibilitychange', updateClock)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', updateClock)
    }
  }, [])

  useEffect(() => {
    function navigate() {
      setPage(getPage())
      setNotice('')
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

  useEffect(() => {
    if (selectedId !== null && !modal.current.open) modal.current.showModal()
  }, [selectedId])

  const fault = poles.find(pole => pole.hasFault && pole.id !== dismissed)
  const failures = poles.filter(pole => pole.status === 'fault').length
  const operational = poles.filter(pole => pole.status === 'ok').length
  const pending = poles.length - operational - failures
  const connectionLabel = !loading && !catalogError && connection === 'Telemetria conectada' && pending === poles.length
    ? 'Sem postes conectados'
    : connection
  const search = query.trim().toLocaleLowerCase('pt-BR')
  const searchedNumber = /^(?:poste\s+)?0*(\d+)$/.exec(search)?.[1]
  const visiblePoles = poles.filter(pole =>
    (filter === 'all' || pole.status === filter) &&
    (searchedNumber === undefined
      ? ('poste ' + pole.id + ' ' + pole.street + ' ' + (pole.bairro ?? '')).toLocaleLowerCase('pt-BR').includes(search)
      : String(pole.id) === searchedNumber),
  )
  const focusedPoleId = searchedNumber === undefined ? undefined : visiblePoles[0]?.id

  function goToPage(destination) {
    window.location.hash = destination
    setPage(destination)
  }

  function startTour() {
    goToPage('visao-geral')
    setTourOpen(true)
  }

  function endTour() {
    setTourOpen(false)
    requestAnimationFrame(() => tourButton.current?.focus({ preventScroll: true }))
  }

  function openPole(pole, register = false) {
    setNotice('')
    setSelectedId(pole.id)
    setPoleAction(register ? 'maintenance' : 'details')
    setPoleError('')
  }

  async function submitPoleChange(event) {
    event.preventDefault()
    if (saving || !selected) return
    const deleting = poleAction === 'delete'
    const fields = deleting
      ? { values: { excluido_em: new Date().toISOString() } }
      : poleFields(new FormData(event.currentTarget))
    if (fields.error) {
      setPoleError(fields.error)
      return
    }

    setSaving(true)
    setPoleError('')
    try {
      const { error } = await supabase.from('postes').update(fields.values)
        .eq('id', selected.id).is('excluido_em', null).select('id').single()
      if (error) throw error
      modal.current?.close()
      window.dispatchEvent(new Event('postes:alterados'))
      setNotice(deleting ? 'Poste excluído.' : 'Poste atualizado.')
    } catch {
      setPoleError(deleting ? 'Não foi possível excluir o poste. Tente novamente.'
        : 'Não foi possível atualizar o poste. Tente novamente.')
    } finally {
      setSaving(false)
    }
  }

  async function closeTicket(id) {
    const { error } = await supabase.rpc('concluir_chamado', { p_id: id })
    setNotice(error ? 'Não foi possível concluir o chamado.' : 'Chamado concluído.')
    if (!error) window.dispatchEvent(new Event('chamados:alterados'))
  }

  async function submitTicket(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const description = form.get('description').trim()
    if (!description || saving || openTickets.has(selected.id)) return

    setSaving(true)
    const { error } = await supabase.from('chamados').insert({
      poste_id: selected.id, descricao: description,
      equipe_id: form.get('team') ? Number(form.get('team')) : null,
    })
    setSaving(false)
    if (error) {
      setNotice(error.code === '23505' ? 'Este poste já tem um chamado aberto.' : 'Não foi possível registrar o chamado.')
      return
    }
    window.dispatchEvent(new Event('chamados:alterados'))
    setNotice('Chamado de manutenção registrado.')
    modal.current?.close()
  }

  return (
    <div className={collapsed ? 'layout compact' : 'layout'}>
      <aside className="sidebar" inert={tourOpen}>
        <a className="brand" href="#visao-geral" aria-label="Light Monitoration"><img src={logo} alt="" /><span>Light <br />Monitoration</span></a>
        <nav id="main-nav" aria-label="Menu principal">
          {pages.map(([id, label, icon]) => (
            <a key={id} href={'#' + id} aria-label={label} title={collapsed ? label : undefined} aria-current={page === id ? 'page' : undefined}><Icon name={icon} /><span>{label}</span></a>
          ))}
        </nav>
        <button className="icon-button sidebar-toggle" type="button" aria-controls="main-nav" aria-expanded={!collapsed} aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'} onClick={() => setCollapsed(!collapsed)}><Icon name={collapsed ? 'fa-chevron-right' : 'fa-chevron-left'} /></button>
        <button type="button" className="button secondary" onClick={() => void supabase.auth.signOut()}>Sair</button>
      </aside>

      <main inert={tourOpen}>
        <header className="page-head">
          <div><p className="eyebrow">Central de operações</p><h1>{page === 'visao-geral' ? 'Monitoramento de Iluminação Pública' : pages.find(([id]) => id === page)[1]}</h1></div>
          <div className="page-head-tools">
            <button ref={tourButton} type="button" className="button secondary tour-trigger" onClick={startTour}>
              <Icon name="fa-circle-question" /> Tour guiado
            </button>
            <div className="date"><Icon name="fa-calendar-days" /><div><strong>{formatDate(now)}</strong><small>{connectionLabel}</small></div></div>
          </div>
        </header>
        {loading && <p role="status">Carregando cadastros e chamados…</p>}
        {catalogError && <p className="notice" role="alert">{catalogError}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}

        {page === 'visao-geral' && <>
          <div className="metrics" data-tour="indicadores">
            {[[poles.length, 'Postes monitorados', 'fa-lightbulb', 'purple'], [operational, 'Operacionais', 'fa-circle-check', 'green'], [failures, 'Com falha', 'fa-triangle-exclamation', 'red']].map(([value, label, icon, color]) => (
              <div key={label} className={'metric ' + color}><div><strong>{value}</strong><span>{label}</span></div><span className="metric-icon"><Icon name={icon} /></span></div>
            ))}
          </div>
          <div className="overview-grid">
            <PoleMap poles={poles} onSelect={openPole} />
            {showAlert && fault && (
              <section className="panel alert-panel">
                <div className="section-head"><h2><Icon name="fa-circle-exclamation" /> Alerta de falha</h2><button className="icon-button" aria-label="Dispensar alerta" onClick={() => setDismissed(fault.id)}>×</button></div>
                <div className="alert-info"><span className="alert-lamp"><span className="lamp" /></span><div><strong>Poste {fault.id}</strong><p>{fault.street}</p><small>{openTickets.has(fault.id) ? 'Chamado de manutenção em aberto' : 'Última leitura em ' + formatDate(fault.updatedAt)}</small></div></div>
                {openTickets.has(fault.id) ? <a className="button secondary" href="#chamados">Acompanhar chamado</a> : <button className="button danger" onClick={() => openPole(fault, true)}>Registrar manutenção</button>}
              </section>
            )}
            <section className="panel"><div className="section-head"><h2>Postes monitorados</h2><a className="text-link" href="#postes">Ver todos</a></div><PoleTable items={poles} onSelect={openPole} /></section>
            <section className="panel"><div className="section-head"><h2>Status dos postes</h2></div><div className="chart">
              <div className="donut" style={{ '--operational': operational / (poles.length || 1) * 100 + '%', '--measured': (operational + failures) / (poles.length || 1) * 100 + '%' }} aria-hidden="true"><strong>{poles.length}</strong></div>
              <div className="legend"><span className="status ok">Operacionais ({operational})</span><span className="status fault">Com falha ({failures})</span><span className="status pending">Sem leitura ({pending})</span></div>
            </div></section>
          </div>
        </>}

        {page === 'postes' && <div className="page-stack">
          <section className="panel">
            <div className="section-head">
              <h2>Lista de postes</h2>
              <AddPoleButton bairros={bairros} loading={loading} onAdded={() => {
                window.dispatchEvent(new Event('postes:alterados'))
                setQuery('')
                setFilter('all')
                setNotice('Poste cadastrado.')
              }} />
            </div>
            <div className="filters" data-tour="busca">
              <label>Buscar poste<input type="search" placeholder="Número ou rua" value={query} onChange={event => setQuery(event.target.value)} /></label>
              <label>Status<select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">Todos</option><option value="ok">Operacionais</option><option value="fault">Com falha</option><option value="pending">Sem leitura</option></select></label>
            </div>
            <PoleTable items={visiblePoles} onSelect={openPole} />
          </section>
          <PoleMap poles={poles} onSelect={openPole} focusedPoleId={focusedPoleId} />
        </div>}

        {page === 'relatorios' && <ReadingReport poles={poles}
          polesLoading={loading || connection === 'Conectando à telemetria'}
          polesUnavailable={Boolean(catalogError) || connection === 'Telemetria indisponível · reconectando'} />}

        {page === 'chamados' && <div className="page-stack">
          <section className="panel">
            <div className="section-head"><h2>Postes com falha</h2></div>
            <PoleTable items={poles.filter(pole => pole.status === 'fault')} onSelect={openPole} />
          </section>
          <section className="panel" data-tour="chamados">
            <div className="section-head"><h2>Chamados de manutenção</h2></div>
            {chamados.length ? <ul className="ticket-list">{chamados.map(ticket => (
              <li key={ticket.id}><div><strong>Poste {ticket.poste_id} · {ticket.concluido_em ? 'Resolvido' : 'Aberto'}</strong><small>{formatDate(ticket.criado_em)}</small><p>{ticket.descricao}</p>
                {ticket.equipe_id && <small>Equipe {equipes.find(team => team.id === ticket.equipe_id)?.nome ?? ticket.equipe_id}</small>}
                {ticket.concluido_em && <small>Concluído em {formatDate(ticket.concluido_em)}</small>}</div>
                {!ticket.concluido_em && <button className="button secondary" onClick={() => void closeTicket(ticket.id)}>Concluir chamado</button>}
              </li>
            ))}</ul> : <p className="empty">Nenhum chamado registrado. Abra os detalhes de um poste com falha para registrar a manutenção.</p>}
          </section>
        </div>}

        {page === 'configuracoes' && <section className="panel settings" data-tour="preferencias">
          <div className="section-head"><h2>Preferências da central</h2></div>
          <label className="setting-row"><span><strong>Alertas de falha</strong><small>Exibir o cartão de alerta na visão geral.</small></span><input type="checkbox" checked={showAlert} onChange={event => {
            setShowAlert(event.target.checked)
            setDismissed(null)
            localStorage.setItem('light-alert', JSON.stringify(event.target.checked))
          }} /></label>
        </section>}
      </main>

      <dialog aria-labelledby="pole-dialog-title" ref={modal} onCancel={event => {
        if (saving) event.preventDefault()
      }} onClose={() => { setSelectedId(null); setPoleAction('details'); setPoleError('') }}>
        <div className="dialog-body">
          <div className="section-head"><h2 id="pole-dialog-title">{poleAction === 'maintenance' && selected && !openTickets.has(selected.id)
            ? 'Registrar manutenção' : ({
              edit: 'Editar poste', delete: 'Excluir poste',
            }[poleAction] ?? 'Detalhes do poste')}</h2><button className="icon-button" aria-label="Fechar janela" disabled={saving} onClick={() => modal.current.close()}>×</button></div>
          {selected ? (
          <div className="dialog-content">
            <h3>Poste {selected.id} · {selected.street}</h3>
            {selected.bairro && <p>{selected.bairro}</p>}
            <Status pole={selected} />
            {poleAction === 'edit' || poleAction === 'delete' ? <form key={poleAction} onSubmit={submitPoleChange}>
              {poleAction === 'edit'
                ? <PoleFields bairros={bairros} loading={loading} pole={selected} />
                : <p>O poste será removido do monitoramento. As leituras e os chamados existentes serão preservados.</p>}
              {poleError && <p role="alert">{poleError}</p>}
              <div className="pole-actions">
                <button className={'button ' + (poleAction === 'delete' ? 'danger' : 'primary')} type="submit" disabled={saving}>
                  {poleAction === 'delete' ? 'Confirmar exclusão' : 'Salvar alterações'}
                </button>
                <button className="button secondary" type="button" disabled={saving} onClick={() => {
                  setPoleAction('details')
                  setPoleError('')
                }}>Cancelar</button>
              </div>
            </form> : poleAction === 'maintenance' && !openTickets.has(selected.id) ? <form onSubmit={submitTicket}>
              {notice && <p role="status">{notice}</p>}
              <label>Descrição da manutenção<textarea name="description" required maxLength={500} rows={4} onChange={event => event.target.setCustomValidity(event.target.value.trim() ? '' : 'Informe a descrição da manutenção.')} /></label>
              <label>Equipe<select name="team"><option value="">Sem equipe atribuída</option>{equipes.map(team => <option key={team.id} value={team.id}>{team.nome}</option>)}</select></label>
              <button className="button primary" type="submit" disabled={saving}>Salvar chamado</button>
            </form> : <>
              <dl><div><dt>Última atualização</dt><dd>{formatDate(selected.updatedAt)}</dd></div>
                <div><dt>Sensor de movimento</dt><dd>{selected.motion == null ? 'Sem leitura' : selected.motion ? 'Movimento detectado' : 'Sem movimento'}</dd></div>
                <div><dt>Intensidade da luminária</dt><dd>{selected.intensity == null ? 'Sem leitura' : selected.intensity + '%'}</dd></div></dl>
              <div className="pole-actions">
                <button type="button" className="button secondary" onClick={() => setPoleAction('edit')}>Editar poste</button>
                <button type="button" className="button danger" onClick={() => setPoleAction('delete')}>Excluir poste</button>
                {openTickets.has(selected.id) ? <a className="button secondary" href="#chamados" onClick={() => modal.current.close()}>Acompanhar chamado</a> : selected.status === 'fault' && <button type="button" className="button danger" onClick={() => setPoleAction('maintenance')}>Registrar manutenção</button>}
              </div>
            </>}
          </div>
          ) : <p className="empty">Poste indisponível.</p>}
        </div>
      </dialog>
      {tourOpen && <DashboardTour page={page} onNavigate={goToPage} onClose={endTour} />}
    </div>
  )
}

function App() {
  const session = useSession()
  const [authError, setAuthError] = useState('')
  const [signingIn, setSigningIn] = useState(false)

  async function signIn(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setSigningIn(true)
    setAuthError('')
    const { error } = await supabase.auth.signInWithPassword({
      email: form.get('email'), password: form.get('password'),
    })
    if (error) setAuthError('Não foi possível entrar. Verifique o e-mail e a senha.')
    setSigningIn(false)
  }

  if (session?.user.app_metadata.operador === true) {
    return <Dashboard key={session.user.id} />
  }

  return <main className="auth-screen">
    <section className="panel settings">
      <h1>Central de operações</h1>
      {!supabase ? <p>Configure a conexão com o Supabase para acessar o painel.</p>
        : session === undefined ? <p role="status">Carregando sessão…</p>
          : session ? <><p>Acesso restrito a operadores.</p><button className="button secondary" onClick={() => void supabase.auth.signOut()}>Sair</button></>
            : <form onSubmit={signIn}>
              <label>E-mail<input name="email" type="email" autoComplete="username" required /></label>
              <label>Senha<input name="password" type="password" autoComplete="current-password" required /></label>
              {authError && <p role="alert">{authError}</p>}
              <button className="button primary" disabled={signingIn}>Entrar</button>
            </form>}
    </section>
  </main>
}

export default App

