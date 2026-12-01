import { useEffect, useState } from 'react'

const EMPTY_RESULT = Object.freeze({ loading: false, roadRoute: null, error: '' })
const LOADING_RESULT = Object.freeze({ ...EMPTY_RESULT, loading: true })

const toLatLng = ([lng, lat]) => [lat, lng]

async function fetchRoadRoute(coordinateString) {
  // Step geometries preserve OSRM's exact leg boundaries, even when a road is revisited.
  const url = `https://router.project-osrm.org/route/v1/driving/${coordinateString}?overview=full&geometries=geojson&steps=true`
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('Road directions are unavailable right now.')
  const data = await response.json()
  const route = data.routes?.[0]
  if (data.code !== 'Ok' || !Array.isArray(route?.geometry?.coordinates) || !Array.isArray(route.legs)) {
    throw new Error('No driving route was found for these locations.')
  }

  return {
    path: route.geometry.coordinates.map(toLatLng),
    legs: route.legs.map((leg) => {
      const path = []
      for (const step of leg.steps ?? []) {
        for (const point of step.geometry?.coordinates ?? []) {
          const previous = path.at(-1)
          if (!previous || previous[0] !== point[1] || previous[1] !== point[0]) {
            path.push(toLatLng(point))
          }
        }
      }
      return { path, distance: leg.distance }
    }),
  }
}

function loadRoadRoute(cache, routeKey, coordinateString) {
  // IDs may be reused for different dates, so verify the coordinates too.
  let byCoordinates = cache.get(routeKey)
  if (!byCoordinates) {
    byCoordinates = new Map()
    cache.set(routeKey, byCoordinates)
  }
  const existing = byCoordinates.get(coordinateString)
  if (existing) return existing

  const request = fetchRoadRoute(coordinateString).then(
    (roadRoute) => ({ ...EMPTY_RESULT, roadRoute }),
    (error) => {
      byCoordinates.delete(coordinateString)
      if (byCoordinates.size === 0) cache.delete(routeKey)
      return {
        ...EMPTY_RESULT,
        error: error.name === 'TimeoutError' || error instanceof TypeError
          ? 'Road directions are unavailable right now.'
          : error.message,
      }
    },
  )
  byCoordinates.set(coordinateString, request)
  return request
}

export function roadRequestKey(routeKey, coordinateString) {
  return coordinateString ? JSON.stringify([routeKey, coordinateString]) : ''
}

export default function useRoadRoutes(cacheRef, requestKeys) {
  const [snapshot, setSnapshot] = useState(null)
  // Changes to labels, colors, array identity or overlay order do not resubscribe.
  const requestSetKey = JSON.stringify([...new Set(requestKeys.filter(Boolean))].sort())

  useEffect(() => {
    let subscribed = true
    for (const key of JSON.parse(requestSetKey)) {
      const [routeKey, coordinateString] = JSON.parse(key)
      // Let shared requests settle even if their layers are hidden in the meantime.
      loadRoadRoute(cacheRef.current, routeKey, coordinateString).then((result) => {
        if (!subscribed) return
        setSnapshot((previous) => {
          const results = previous?.requestSetKey === requestSetKey
            ? new Map(previous.results)
            : new Map()
          results.set(key, result)
          return { requestSetKey, results }
        })
      })
    }

    return () => { subscribed = false }
  }, [cacheRef, requestSetKey])

  return requestKeys.map((key) => {
    if (!key) return EMPTY_RESULT
    if (snapshot?.requestSetKey === requestSetKey) {
      return snapshot.results.get(key) ?? LOADING_RESULT
    }
    return LOADING_RESULT
  })
}
