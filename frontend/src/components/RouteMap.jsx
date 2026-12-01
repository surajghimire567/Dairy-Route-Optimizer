import { useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, Marker, Pane, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import useRoadRoutes, { roadRequestKey } from '../hooks/useRoadRoutes.js'
import RouteDirectionArrows from './RouteDirectionArrows.jsx'

const EMPTY_ARRAY = Object.freeze([])
const DEPOT_COORDS = [27.7172, 85.324]
const mapSyncGroups = new Map()

function FitMapToNodes({ nodes }) {
  const map = useMap()

  useEffect(() => {
    if (nodes.length === 0) return
    const bounds = L.latLngBounds(nodes.map((node) => [node.lat, node.lng]))
    map.fitBounds(bounds.pad(0.18), { maxZoom: 14 })
  }, [map, nodes])

  return null
}

function FocusMapNode({ nodes, nodeId }) {
  const map = useMap()

  useEffect(() => {
    if (nodeId == null) return
    const node = nodes.find((item) => item.id === nodeId)
    if (!node) return
    map.setView([node.lat, node.lng], Math.max(map.getZoom(), 14), { animate: true })
  }, [map, nodeId, nodes])

  return null
}

function MapSyncBridge({ syncId }) {
  const map = useMap()

  useEffect(() => {
    if (!syncId) return undefined
    let group = mapSyncGroups.get(syncId)
    if (!group) {
      group = { maps: new Set(), syncing: false }
      mapSyncGroups.set(syncId, group)
    }
    group.maps.add(map)
    return () => {
      group.maps.delete(map)
      if (group.maps.size === 0) mapSyncGroups.delete(syncId)
    }
  }, [map, syncId])

  useMapEvents({
    moveend() {
      const group = syncId ? mapSyncGroups.get(syncId) : null
      if (!group || group.syncing) return
      group.syncing = true
      const center = map.getCenter()
      const zoom = map.getZoom()
      for (const peer of group.maps) {
        if (peer !== map) peer.setView(center, zoom, { animate: false })
      }
      group.syncing = false
    },
  })

  return null
}

function pointAlongPath(path, cumulative, progress) {
  if (!path.length) return null
  if (path.length === 1 || progress <= 0) return path[0]
  if (progress >= 1) return path.at(-1)
  const target = cumulative.at(-1) * progress
  const segment = cumulative.findIndex((distance) => distance >= target)
  const index = Math.max(1, segment)
  const segmentStart = cumulative[index - 1]
  const segmentLength = cumulative[index] - segmentStart
  const ratio = segmentLength ? (target - segmentStart) / segmentLength : 0
  return [
    path[index - 1][0] + (path[index][0] - path[index - 1][0]) * ratio,
    path[index - 1][1] + (path[index][1] - path[index - 1][1]) * ratio,
  ]
}

function AnimatedRouteMarker({ path, color, animation, onComplete }) {
  const [position, setPosition] = useState(() => path[0] ?? DEPOT_COORDS)
  const progressRef = useRef(0)
  const lastResetRef = useRef(animation.resetToken)
  const cumulative = useMemo(() => {
    const distances = [0]
    for (let index = 1; index < path.length; index += 1) {
      distances.push(distances[index - 1] + L.latLng(path[index - 1]).distanceTo(path[index]))
    }
    return distances
  }, [path])
  const icon = useMemo(() => L.divIcon({
    className: 'route-animated-marker-wrapper',
    html: `<span class="route-animated-marker" style="background:${color}">▶</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  }), [color])

  useEffect(() => {
    if (lastResetRef.current !== animation.resetToken) {
      lastResetRef.current = animation.resetToken
      progressRef.current = 0
      setPosition(pointAlongPath(path, cumulative, 0) ?? DEPOT_COORDS)
    }
    if (!animation.playing || cumulative.length < 2) return undefined

    const startProgress = progressRef.current
    const startTime = performance.now()
    const duration = 12000 / animation.speed
    let frame = 0
    let completed = false
    const tick = (now) => {
      const nextProgress = Math.min(1, startProgress + (now - startTime) / duration)
      progressRef.current = nextProgress
      setPosition(pointAlongPath(path, cumulative, nextProgress) ?? DEPOT_COORDS)
      if (nextProgress < 1) {
        frame = requestAnimationFrame(tick)
      } else if (!completed) {
        completed = true
        onComplete()
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [animation.playing, animation.resetToken, animation.speed, cumulative, onComplete, path])

  return <Marker position={position} icon={icon} interactive={false} />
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
export default function RouteMap({
  nodes = EMPTY_ARRAY,
  routes = EMPTY_ARRAY,
  highlightedNodeId = null,
  onHighlightNode = () => {},
  selectable = false,
  selectedNodeIds = EMPTY_ARRAY,
  onToggleNode = () => {},
  syncId = null,
  animation = null,
  onAnimationComplete = () => {},
}) {
  const cacheRef = useRef(new Map())
  const safeNodes = useMemo(() => Array.isArray(nodes)
    ? nodes.filter((node) => node && Number.isFinite(node.lat) && Number.isFinite(node.lng))
    : EMPTY_ARRAY, [nodes])
  const nodeById = useMemo(() => new Map(safeNodes.map((node) => [node.id, node])), [safeNodes])
  const selectedNodeSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds])
  const requests = useMemo(() => routes.map((route) => getRouteRequest(route.order, nodeById)), [routes, nodeById])
  const results = useRoadRoutes(cacheRef, requests.map(({ key }) => key))
  const layers = routes.flatMap((route, index) => {
    const road = results[index].roadRoute
    if (road?.path.length > 1) {
      const roadDistanceKm = road.legs.every((leg) => Number.isFinite(leg.distance))
        ? road.legs.reduce((total, leg) => total + leg.distance, 0) / 1000
        : null
      return [{ ...route, path: road.path, legs: paintLegs(road), roadDistanceKm, fallback: false }]
    }
    if (results[index].loading && !requests[index].error) return []
    const fallback = straightLineFallback(route.order, nodeById)
    return fallback ? [{ ...route, ...fallback, roadDistanceKm: null }] : []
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
      const isSelected = selectedNodeSet.has(node.id)
      const isHighlighted = selectable ? isSelected : node.id === highlightedNodeId
      return {
        node, isDepot, number, isHighlighted, isSelected,
        icon: L.divIcon({
          className: 'route-marker-wrapper',
          html: `<span class="route-marker ${isDepot ? 'route-marker-depot' : ''} ${selectable ? 'route-marker-selectable' : ''} ${isHighlighted ? 'route-marker-highlighted' : ''}">${selectable ? (isSelected ? '✓' : '+') : isDepot ? 'S/F' : number ?? '•'}</span>`,
          iconSize: isDepot && !selectable ? [42, 42] : [34, 34],
          iconAnchor: isDepot && !selectable ? [21, 21] : [17, 17],
        }),
      }
    })
  }, [safeNodes, primaryOrder, highlightedNodeId, selectable, selectedNodeSet])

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
          <span>
            {layers.map((route) => {
              const roadText = Number.isFinite(route.roadDistanceKm)
                ? `${route.roadDistanceKm.toFixed(2)} km road`
                : 'road distance unavailable'
              const gpsText = Number.isFinite(route.distance)
                ? `${Number(route.distance).toFixed(2)} km straight-line est.`
                : 'straight-line estimate unavailable'
              return `${route.label}: ${roadText} · ${gpsText}`
            }).join('  |  ')}
          </span>
        )}
      </div>
      <div className="route-map-frame">
        {/* Skip the Leaflet zoom-transition callback if planning/replay unmounts the map. */}
        <MapContainer center={DEPOT_COORDS} zoom={12} zoomAnimation={false} className="route-map">
          <FitMapToNodes nodes={safeNodes} />
          <FocusMapNode nodes={safeNodes} nodeId={highlightedNodeId} />
          <MapSyncBridge syncId={syncId} />
          <TileLayer
            url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
          />
          <Pane name="route-casings" style={{ zIndex: 410 }}>
            {layers.map(({ id, path, dashed }) => (
              <Polyline key={id} positions={path} interactive={false}
                pathOptions={{ color: 'white', weight: 9, opacity: 1, dashArray: dashed ? '12 10' : null }} />
            ))}
          </Pane>
          <Pane name="route-solid" style={{ zIndex: 420 }}>
            {layers.filter((route) => !route.dashed).map(({ id, color, legs, order }) => (
              legs.map(({ path, distance }, index) => (
                <Polyline key={`${id}:${index}`} positions={path}
                  pathOptions={{ color: legColor(color, index, legs.length), weight: 5, opacity: 1 }}>
                  <Tooltip sticky>{getLegTooltip(order, index, distance)}</Tooltip>
                </Polyline>
              ))
            ))}
          </Pane>
          <Pane name="route-dashed" style={{ zIndex: 430 }}>
            {layers.filter((route) => route.dashed).map(({ id, color, legs, order }) => (
              legs.map(({ path, distance }, index) => (
                <Polyline key={`${id}:${index}`} positions={path}
                  pathOptions={{ color: legColor(color, index, legs.length), weight: 5, opacity: 1, dashArray: '12 10' }}>
                  <Tooltip sticky>{getLegTooltip(order, index, distance)}</Tooltip>
                </Polyline>
              ))
            ))}
          </Pane>
          <Pane name="route-arrows" style={{ zIndex: 440, pointerEvents: 'none' }}>
            {layers.map(({ id, path, dashed }) => (
              <RouteDirectionArrows key={id} path={path} dashed={dashed} />
            ))}
          </Pane>
          {markers.map(({ node, isDepot, number, icon, isSelected }) => (
            <Marker key={node.id} position={[node.lat, node.lng]} icon={icon}
              eventHandlers={{ click: () => selectable ? onToggleNode(node.id) : onHighlightNode(node.id) }}>
              <Popup>
                <strong>{selectable
                  ? `${isSelected ? 'Remove' : 'Add'} ${node.name}`
                  : isDepot ? 'START / RETURN · Dairy Depot' : `Stop ${number ?? '—'} · ${node.name}`}</strong>
              </Popup>
            </Marker>
          ))}
          {animation?.playing !== undefined && layers.map((route) => (
            <AnimatedRouteMarker key={`animation:${route.id}`} path={route.path} color={route.color}
              animation={animation} onComplete={onAnimationComplete} />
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

function getLegTooltip(order, index, distance) {
  const stopLabel = (routeIndex) => {
    if (routeIndex === 0 || routeIndex === order.length - 1) return 'Dairy Depot'
    return `Stop ${routeIndex}`
  }
  const roadText = Number.isFinite(distance) ? ` · ${(distance / 1000).toFixed(1)} km road` : ''
  return `${stopLabel(index)} → ${stopLabel(index + 1)}${roadText}`
}
