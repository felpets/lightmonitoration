const pageSize = 500

export async function loadLatestTelemetry(client, signal) {
  const readings = []

  for (let offset = 0; ; offset += pageSize) {
    const query = client.from('postes')
      .select('id,telemetria!telemetria_poste_id_fkey(registrado_em,movimento_pir,intensidade,falha)')
      .is('excluido_em', null)
      .order('id')
      .order('registrado_em', { referencedTable: 'telemetria', ascending: false })
      .order('evento_id', { referencedTable: 'telemetria', ascending: false })
      .limit(1, { referencedTable: 'telemetria' })
      .range(offset, offset + pageSize - 1)
    const { data, error } = await (signal ? query.abortSignal(signal) : query)
    if (error) throw error

    for (const { id, telemetria: [reading] } of data) {
      if (reading) readings.push({
        poste_id: id,
        medido_em: reading.registrado_em,
        movimento: reading.movimento_pir,
        intensidade: reading.intensidade,
        falha: reading.falha,
      })
    }
    if (data.length < pageSize) return readings
  }
}
