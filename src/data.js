import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { loadLatestTelemetry } from './telemetry.js'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env
export const supabase = url && key ? createClient(url, key) : null

export function useSession() {
  const [session, setSession] = useState(undefined)
  useEffect(() => {
    if (!supabase) return
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => subscription.unsubscribe()
  }, [])
  return session
}

const emptyCatalog = { postes: [], bairros: [], equipes: [], chamados: [] }

export function useCatalog() {
  const [catalog, setCatalog] = useState(emptyCatalog)
  const [catalogError, setCatalogError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    let revision = 0
    async function load() {
      const current = ++revision
      try {
        const [poles, neighborhoods, teams, tickets] = await Promise.all([
          supabase.from('postes').select('*, bairros(nome)').is('excluido_em', null).order('id'),
          supabase.from('bairros').select('id,nome').order('nome'),
          supabase.from('equipes').select('id,nome').order('nome'),
          supabase.from('chamados').select('*').order('criado_em', { ascending: false }),
        ])
        if ([poles, neighborhoods, teams, tickets].some(result => result.error)) throw new Error()
        if (!active || current !== revision) return
        setCatalog({ postes: poles.data, bairros: neighborhoods.data, equipes: teams.data, chamados: tickets.data })
        setCatalogError('')
      } catch {
        if (active && current === revision) setCatalogError('Não foi possível carregar os cadastros e chamados do Supabase.')
      } finally {
        if (active && current === revision) setLoading(false)
      }
    }
    const channel = supabase.channel('central-' + crypto.randomUUID())
    for (const table of ['postes', 'bairros', 'equipes', 'chamados']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, load)
    }
    channel.subscribe(status => {
      if (status === 'SUBSCRIBED') void load()
    })
    void load()
    const refresh = setInterval(load, 15_000)
    window.addEventListener('chamados:alterados', load)
    window.addEventListener('postes:alterados', load)
    return () => {
      active = false
      clearInterval(refresh)
      window.removeEventListener('chamados:alterados', load)
      window.removeEventListener('postes:alterados', load)
      void supabase.removeChannel(channel)
    }
  }, [])

  return { ...catalog, catalogError, loading }
}

export function useTelemetry() {
  const [readings, setReadings] = useState([])
  const [connection, setConnection] = useState('Conectando à telemetria')

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let retry
    async function refresh() {
      try {
        const latest = await loadLatestTelemetry(supabase, signal)
        if (signal.aborted) return
        setReadings(latest)
        setConnection('Telemetria conectada')
      } catch {
        if (signal.aborted) return
        setConnection('Telemetria indisponível · reconectando')
      }
      retry = setTimeout(refresh, 3000)
    }
    void refresh()
    return () => {
      controller.abort()
      clearTimeout(retry)
    }
  }, [])

  return { readings, connection }
}
