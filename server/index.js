import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { createClient } from '@supabase/supabase-js'
import express from 'express'
import { loadLatestTelemetry } from '../src/telemetry.js'

const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  throw new Error('Configure SUPABASE_URL e SUPABASE_SECRET_KEY.')
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const app = express()
app.disable('x-powered-by')
app.use('/api', express.json({ limit: '2kb' }))

app.post('/api/telemetria', async (req, res) => {
  const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization ?? '')?.[1]
  if (!token) return res.status(401).json({ error: 'Credencial do dispositivo inválida.' })

  const { medido_em, movimento, intensidade, falha = false } = req.body ?? {}
  const timestamp = typeof medido_em === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(medido_em)
    ? new Date(medido_em)
    : null
  if (!timestamp || !Number.isFinite(timestamp.getTime()) || timestamp.getTime() > Date.now() + 60_000 ||
      typeof movimento !== 'boolean' || typeof falha !== 'boolean' || ![50, 100].includes(intensidade)) {
    return res.status(400).json({ error: 'Informe medido_em em UTC, movimento, intensidade (50 ou 100) e, opcionalmente, falha.' })
  }

  const hash = createHash('sha256').update(token).digest('hex')
  const { data: device, error } = await supabase.from('dispositivos')
    .select('poste_id').eq('token_hash', hash).maybeSingle()
  if (error) throw error
  if (!device) return res.status(401).json({ error: 'Credencial do dispositivo inválida.' })

  const registeredAt = timestamp.toISOString()
  // O mesmo poste e carimbo devem gerar o mesmo ID nos reenvios da API.
  const eventId = createHash('sha256')
    .update(`api/telemetria:${device.poste_id}:${registeredAt}`).digest('hex').slice(0, 32)
    .replace(/^(........)(....).(...).(...)(............)$/, '$1-$2-8$3-8$4-$5')
  const { data: result, error: ingestError } = await supabase.rpc('receber_telemetria', {
    p_poste: device.poste_id, p_hash: hash, p_evento: eventId, p_data: registeredAt,
    p_pir: movimento, p_intensidade: intensidade, p_falha: falha,
  })
  if (ingestError) throw ingestError
  switch (result) {
    case 'inserted': return res.status(201).json({ duplicada: false })
    case 'duplicate': return res.status(200).json({ duplicada: true })
    case 'conflict': return res.status(409).json({ error: 'Já existe uma leitura diferente para este poste e horário.' })
    case 'invalid': return res.status(400).json({ error: 'Leitura inválida ou fora da janela de aceitação.' })
    case 'unauthorized': return res.status(401).json({ error: 'Credencial do dispositivo inválida.' })
    default: throw new Error('Resultado de ingestão inesperado.')
  }
})

app.get('/api/telemetria/stream', async (req, res) => {
  const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1]
  if (!token) return res.sendStatus(401)
  const { data, error } = await supabase.auth.getUser(token)
  if (error) return res.sendStatus(error.status >= 500 ? 503 : 401)
  if (data.user?.app_metadata.operador !== true) return res.sendStatus(403)
  if (res.destroyed) return

  const stop = new AbortController()
  res.once('close', () => stop.abort())
  res.set({
    'Content-Type': 'application/x-ndjson',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  })

  let previous
  try {
    for (let tick = 0; tick < 60 && !stop.signal.aborted; tick++) {
      const rows = await loadLatestTelemetry(supabase, stop.signal)
      if (stop.signal.aborted) break
      const snapshot = JSON.stringify(rows)
      if ((snapshot !== previous || tick % 15 === 0) && !res.write(snapshot + '\n')) break
      previous = snapshot
      await delay(1000, undefined, { signal: stop.signal })
    }
  } catch (error) {
    if (!stop.signal.aborted) throw error
  }
  res.end()
})

app.use('/api', (_req, res) => res.sendStatus(404))
app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))))
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if ([400, 413].includes(error.status)) return res.sendStatus(error.status)
  console.error('Erro na API:', error.code ?? error.name)
  res.status(503).json({ error: 'Serviço de telemetria indisponível.' })
})

app.listen(3001, '127.0.0.1', () => console.log('API disponível em http://127.0.0.1:3001'))
