import { useEffect, useRef, useState } from 'react'

const cityCenter = [-23.2807, -46.7455]

export default function PoleMap({ poles, onSelect, focusedPoleId }) {
  const container = useRef(null)
  const mapState = useRef(null)
  const [tileError, setTileError] = useState(false)
  const leaflet = window.L
  const mapped = poles.filter(pole => pole.latitude != null && pole.longitude != null)
  const markerData = JSON.stringify(mapped.map(({ id, street, latitude, longitude, status }) => ({
    id, street, latitude, longitude, status,
  })))

  useEffect(() => {
    if (!leaflet) return
    const map = leaflet.map(container.current, { scrollWheelZoom: false }).setView(cityCenter, 15)
    const tiles = leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map)
    tiles.on('tileerror', () => setTileError(true))
    tiles.on('tileload', () => setTileError(false))
    const markers = leaflet.layerGroup().addTo(map)
    const resize = new ResizeObserver(() => map.invalidateSize())
    resize.observe(container.current)
    mapState.current = { map, markers, view: '[]' }

    return () => {
      resize.disconnect()
      map.remove()
      mapState.current = null
    }
  }, [leaflet])

  useEffect(() => {
    const state = mapState.current
    if (!state) return
    const positions = []
    let focusedPosition
    state.markers.clearLayers()
    for (const pole of JSON.parse(markerData)) {
      const position = [Number(pole.latitude), Number(pole.longitude)]
      positions.push(position)
      if (pole.id === focusedPoleId) focusedPosition = position
      const pin = document.createElement('span')
      pin.className = 'pole-pin ' + pole.status
      pin.textContent = pole.id
      const popup = document.createElement('strong')
      popup.textContent = 'Poste ' + pole.id + ' · ' + pole.street
      leaflet.marker(position, {
        title: popup.textContent,
        icon: leaflet.divIcon({ className: 'pole-map-marker', html: pin, iconSize: [32, 32], iconAnchor: [16, 16] }),
      }).bindPopup(popup).addTo(state.markers)
    }

    const view = JSON.stringify(focusedPosition ? { focusedPoleId, focusedPosition } : positions)
    if (view !== state.view) {
      if (focusedPosition) state.map.setView(focusedPosition, 18)
      else if (positions.length) state.map.fitBounds(positions, { padding: [36, 36], maxZoom: 17 })
      else state.map.setView(cityCenter, 15)
      state.view = view
    }
  }, [leaflet, markerData, focusedPoleId])

  return (
    <section className="panel map-panel">
      <div className="section-head"><h2>Mapa dos postes</h2><span>Francisco Morato, SP</span></div>
      <div ref={container} className="city-map" data-tour="mapa" aria-label="Mapa interativo de Francisco Morato" />
      {(!leaflet || tileError) && <p className="empty" role="status">Mapa-base indisponível. Consulte os endereços abaixo.</p>}
      {mapped.length ? <ul className="map-streets">
        {mapped.map(pole => (
          <li key={pole.id}>
            <button type="button" className="text-link" onClick={() => onSelect(pole)}>
              <strong>Poste {pole.id}</strong><span>{pole.street}</span>
            </button>
          </li>
        ))}
      </ul> : <p className="empty">Nenhum poste com coordenadas cadastradas.</p>}
    </section>
  )
}
