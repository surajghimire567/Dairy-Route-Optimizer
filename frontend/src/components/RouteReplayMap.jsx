import { useEffect, useMemo, useState } from 'react'
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const EMPTY_ARRAY = Object.freeze([])
const DEPOT_COORDS = [27.7172, 85.324]

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
})

function FitMapToNodes({ nodes }) {
  const map = useMap()

  useEffect(() => {
    if (nodes.length === 0) return
    const bounds = L.latLngBounds(nodes.map((node) => [node.lat, node.lng]))
    map.fitBounds(bounds.pad(0.18), { maxZoom: 14 })
  }, [map, nodes])

  return null
}

export default function RouteReplayMap({ nodes = EMPTY_ARRAY, routeOrder = EMPTY_ARRAY }) {
  const [roadPath, setRoadPath] = useState(EMPTY_ARRAY)
  const [loadingMap, setLoadingMap] = useState(false)
  const [mapError, setMapError] = useState('')
  const safeNodes = Array.isArray(nodes) ? nodes : EMPTY_ARRAY
  const safeRouteOrder = Array.isArray(routeOrder) ? routeOrder : EMPTY_ARRAY

  const nodeById = useMemo(
    () => new Map(safeNodes.map((node) => [node.id, node])),
    [safeNodes],
  )

  const orderedNodes = useMemo(
    () => safeRouteOrder.map((nodeId) => nodeById.get(nodeId)),
    [nodeById, safeRouteOrder],
  )
  const stopNumbers = useMemo(() => {
    const numbers = new Map()
    let number = 1
    safeRouteOrder.forEach((nodeId) => {
      if (nodeId !== 0 && !numbers.has(nodeId)) {
        numbers.set(nodeId, number)
        number += 1
      }
    })
    return numbers
  }, [safeRouteOrder])
  const validRoute = orderedNodes.every(
    (node) => node && Number.isFinite(node.lat) && Number.isFinite(node.lng),
  )
  const routeError =
    safeRouteOrder.length > 1 && !validRoute
      ? 'The selected route contains a location that is not on the map.'
      : ''

  useEffect(() => {
    if (safeNodes.length === 0 || safeRouteOrder.length < 2 || !validRoute) return undefined

    const controller = new AbortController()
    const coordinateString = orderedNodes
      .map((node) => `${node.lng},${node.lat}`)
      .join(';')
    const url = `https://router.project-osrm.org/route/v1/driving/${coordinateString}?overview=full&geometries=geojson`

    async function loadRoadPath() {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setLoadingMap(true)
      setMapError('')
      setRoadPath(EMPTY_ARRAY)
      try {
        const response = await fetch(url, { signal: controller.signal })
        if (!response.ok) throw new Error('Road directions are unavailable right now.')
        const data = await response.json()
        const route = data.routes?.[0]
        if (data.code !== 'Ok' || !route?.geometry?.coordinates) {
          throw new Error('No driving route was found for these locations.')
        }
        setRoadPath(route.geometry.coordinates.map(([lng, lat]) => [lat, lng]))
      } catch (error) {
        if (error.name !== 'AbortError') setMapError(error.message)
      } finally {
        if (!controller.signal.aborted) setLoadingMap(false)
      }
    }

    loadRoadPath()

    return () => controller.abort()
  }, [orderedNodes, safeNodes.length, safeRouteOrder.length, validRoute])

  const visibleError = routeError || mapError

  return (
    <section className="map-card" aria-label="Route map">
      <div className="map-status" aria-live="polite">
        {loadingMap && <span>Loading road directions...</span>}
        {!loadingMap && visibleError && <span className="map-error">{visibleError}</span>}
        {!loadingMap && !visibleError && roadPath.length > 0 && (
          <span>Road route loaded from OpenStreetMap directions.</span>
        )}
      </div>
      <MapContainer center={DEPOT_COORDS} zoom={12} className="route-map">
        <FitMapToNodes nodes={safeNodes} />
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution="OpenStreetMap contributors"
        />
        {safeNodes.map((node) => {
          const isDepot = node.id === 0
          const stopNumber = stopNumbers.get(node.id)
          const icon = L.divIcon({
            className: 'route-marker-wrapper',
            html: `<span class="route-marker ${isDepot ? 'route-marker-depot' : ''}">${isDepot ? 'S/F' : stopNumber ?? '•'}</span>`,
            iconSize: isDepot ? [42, 42] : [34, 34],
            iconAnchor: isDepot ? [21, 21] : [17, 17],
          })
          return (
          <Marker key={node.id} position={[node.lat, node.lng]} icon={icon}>
            <Popup>
              {isDepot ? (
                <strong>START / RETURN · Dairy Depot</strong>
              ) : (
                <strong>Stop {stopNumber ?? '—'} · {node.name}</strong>
              )}
            </Popup>
          </Marker>
          )
        })}
        {roadPath.length > 1 && (
          <Polyline
            positions={roadPath}
            pathOptions={{ className: 'route-polyline', color: '#167d68' }}
            weight={5}
          />
        )}
      </MapContainer>
    </section>
  )
}
