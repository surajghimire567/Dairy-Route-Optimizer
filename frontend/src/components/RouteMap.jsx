import { useEffect, useMemo, useRef } from 'react'
import { MapContainer, Marker, Pane, Polyline, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import useRoadRoutes, { roadRequestKey } from '../hooks/useRoadRoutes.js'
import RouteDirectionArrows from './RouteDirectionArrows.jsx'

const EMPTY_ARRAY = Object.freeze([])
const DEPOT_COORDS = [27.7172, 85.324]

function FitMapToNodes({ nodes }) {
  const map = useMap()

  useEffect(() => {
    if (nodes.length === 0) return
    const bounds = L.latLngBounds(nodes.map((node) => [node.lat, node.lng]))
    map.fitBounds(bounds.pad(0.18), { maxZoom: 14 })
  }, [map, nodes])

  return null
}

function getRouteRequest(order, nodeById) {
  if (order.length < 2) return { key: '', error: '' }
  const ordered = order.map((id) => nodeById.get(id))
  if (ordered.some((node) => !node)) {
    return { key: '', error: 'This route contains a location that is not on the map.' }
  }
  const coordinates = ordered.map(({ lng, lat }) => `${lng},${lat}`).join(';')
  return { key: roadRequestKey(order.join(','), coordinates), error: '' }
}

function legColor(color, index, count) {
  if (count < 2) return color
  const position = 2 * index / (count - 1) - 1
  const tint = position < 0 ? 'white' : 'black'
  const weight = Math.abs(position) * (position < 0 ? 24 : 34)
  return `color-mix(in srgb, ${color}, ${tint} ${weight}%)`
}

function straightLineFallback(order, nodeById) {
  if (order.length < 2) return null
  const orderedNodes = order.map((id) => nodeById.get(id))
  if (orderedNodes.some((node) => !node)) return null
  const path = orderedNodes.map((node) => [node.lat, node.lng])
  const legs = path.slice(1).map((point, index) => ({ path: [path[index], point], distance: null }))
  return { path, legs, fallback: true }
}

function paintLegs({ path, legs }) {
  const drawable = legs.filter((leg) => leg.path.length > 1)
  // Retain the overview if the service supplies no usable step geometry at all.
  return drawable.length ? drawable : [{ path }]
}

// routes: [{ id, order, color, dashed?, label }]. The first route numbers the markers;
// dashed routes draw over solid ones so both can be seen where they share a road.
export default function RouteMap({ nodes = EMPTY_ARRAY, routes = EMPTY_ARRAY }) {
  const cacheRef = useRef(new Map())
  const safeNodes = useMemo(() => Array.isArray(nodes)
    ? nodes.filter((node) => node && Number.isFinite(node.lat) && Number.isFinite(node.lng))
    : EMPTY_ARRAY, [nodes])
  const nodeById = useMemo(() => new Map(safeNodes.map((node) => [node.id, node])), [safeNodes])
  const requests = useMemo(() => routes.map((route) => getRouteRequest(route.order, nodeById)), [routes, nodeById])
  const results = useRoadRoutes(cacheRef, requests.map(({ key }) => key))
  const layers = routes.flatMap((route, index) => {
    const road = results[index].roadRoute
    if (road?.path.length > 1) return [{ ...route, path: road.path, legs: paintLegs(road), fallback: false }]
    if (results[index].loading && !requests[index].error) return []
    const fallback = straightLineFallback(route.order, nodeById)
    return fallback ? [{ ...route, ...fallback }] : []
  })
  const primaryOrder = routes[0]?.order ?? EMPTY_ARRAY

  const markers = useMemo(() => {
    const numbers = new Map()
    for (const id of primaryOrder) {
      if (id !== 0 && !numbers.has(id)) numbers.set(id, numbers.size + 1)
    }
    return safeNodes.map((node) => {
      const isDepot = node.id === 0
      const number = numbers.get(node.id)
      return {
        node, isDepot, number,
        icon: L.divIcon({
          className: 'route-marker-wrapper',
          html: `<span class="route-marker ${isDepot ? 'route-marker-depot' : ''}">${isDepot ? 'S/F' : number ?? '•'}</span>`,
          iconSize: isDepot ? [42, 42] : [34, 34],
          iconAnchor: isDepot ? [21, 21] : [17, 17],
        }),
      }
    })
  }, [safeNodes, primaryOrder])

  const loading = results.some((result) => result.loading)
  const fallbackIds = new Set(layers.filter((route) => route.fallback).map((route) => route.id))
  const errors = routes.flatMap((route, index) => {
    if (fallbackIds.has(route.id)) return []
    const error = requests[index].error || results[index].error
    return error ? [{ id: route.id, text: routes.length > 1 ? `${route.label}: ${error}` : error }] : []
  })
  const hasFallback = layers.some((route) => route.fallback)

  return (
    <section className="map-card" aria-label="Route map">
      <div className="map-status" aria-live="polite">
        {loading && <div className="map-loading"><i aria-hidden="true" />Loading road directions…</div>}
        {hasFallback && <div className="map-fallback">Road directions are unavailable; showing straight-line connectors. Distance calculations remain GPS estimates.</div>}
        {errors.map(({ id, text }) => <div key={id} className="map-error">{text}</div>)}
        {!loading && !hasFallback && !errors.length && layers.length > 0 && (
          <span>Road geometry from OSRM. Each route darkens from start to finish.</span>
        )}
      </div>
      <div className="route-map-frame">
        {/* Skip the Leaflet zoom-transition callback if planning/replay unmounts the map. */}
        <MapContainer center={DEPOT_COORDS} zoom={12} zoomAnimation={false} className="route-map">
          <FitMapToNodes nodes={safeNodes} />
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          />
          <Pane name="route-casings" style={{ zIndex: 410 }}>
            {layers.map(({ id, path, dashed }) => (
              <Polyline key={id} positions={path} interactive={false}
                pathOptions={{ color: 'white', weight: 9, opacity: 1, dashArray: dashed ? '12 10' : null }} />
            ))}
          </Pane>
          <Pane name="route-solid" style={{ zIndex: 420 }}>
            {layers.filter((route) => !route.dashed).map(({ id, color, legs }) => (
              legs.map(({ path }, index) => (
                <Polyline key={`${id}:${index}`} positions={path} interactive={false}
                  pathOptions={{ color: legColor(color, index, legs.length), weight: 5, opacity: 1 }} />
              ))
            ))}
          </Pane>
          <Pane name="route-dashed" style={{ zIndex: 430 }}>
            {layers.filter((route) => route.dashed).map(({ id, color, legs }) => (
              legs.map(({ path }, index) => (
                <Polyline key={`${id}:${index}`} positions={path} interactive={false}
                  pathOptions={{ color: legColor(color, index, legs.length), weight: 5, opacity: 1, dashArray: '12 10' }} />
              ))
            ))}
          </Pane>
          <Pane name="route-arrows" style={{ zIndex: 440, pointerEvents: 'none' }}>
            {layers.map(({ id, path, dashed }) => (
              <RouteDirectionArrows key={id} path={path} dashed={dashed} />
            ))}
          </Pane>
          {markers.map(({ node, isDepot, number, icon }) => (
            <Marker key={node.id} position={[node.lat, node.lng]} icon={icon}>
              <Popup>
                <strong>{isDepot ? 'START / RETURN · Dairy Depot' : `Stop ${number ?? '—'} · ${node.name}`}</strong>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
        {layers.length > 0 && (
          <ul className="route-map-legend" aria-label="Drawn routes">
            {layers.map(({ id, color, dashed, label }) => (
              <li key={id}>
                <span aria-hidden="true" style={{ borderColor: color, borderTopStyle: dashed ? 'dashed' : 'solid' }} />
                {label}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
