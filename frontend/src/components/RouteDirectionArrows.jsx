import { useMemo, useState } from 'react'
import { Marker, useMap, useMapEvent } from 'react-leaflet'
import L from 'leaflet'

const SPACING = 72
const MAX_ARROWS = 120

export default function RouteDirectionArrows({ path, dashed }) {
  const map = useMap()
  const [zoom, setZoom] = useState(() => map.getZoom())
  useMapEvent('zoomend', () => setZoom(map.getZoom()))

  const arrows = useMemo(() => {
    const points = path.map((point) => map.project(point, zoom))
    const segments = points.slice(1).map((end, index) => {
      const start = points[index]
      return { start, end, length: start.distanceTo(end) }
    })
    const total = segments.reduce((sum, segment) => sum + segment.length, 0)
    if (total === 0) return []

    const spacing = Math.max(SPACING, total / MAX_ARROWS)
    // Offset dashed arrows so they don't sit directly on solid arrows in an overlay.
    let next = Math.min(spacing * (dashed ? 0.75 : 0.5), total / 2)
    let travelled = 0
    const markers = []
    for (const { start, end, length } of segments) {
      if (length === 0) continue
      const delta = end.subtract(start)
      const angle = Math.atan2(delta.y, delta.x) * 180 / Math.PI
      while (next <= travelled + length) {
        const along = (next - travelled) / length
        const position = map.unproject(start.add(delta.multiplyBy(along)), zoom)
        const icon = L.divIcon({
          className: 'route-arrow',
          iconSize: [16, 16],
          iconAnchor: [8, 8],
          html: `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style="transform:rotate(${angle}deg)"><path d="M3 3 L13 8 L3 13 L5 8 Z" fill="#182822" stroke="white" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
        })
        markers.push({ position, icon })
        next += spacing
      }
      travelled += length
    }
    return markers
  }, [map, path, zoom, dashed])

  return arrows.map(({ position, icon }, index) => (
    <Marker key={index} position={position} icon={icon} interactive={false} keyboard={false} />
  ))
}
