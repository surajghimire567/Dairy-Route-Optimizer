import { useCallback, useEffect, useRef, useState } from 'react'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api').replace(/\/+$/, '')

function describeFetchError(error) {
  return error instanceof TypeError
    ? `Cannot reach the API at ${API_BASE}. Start Django and check the API URL and CORS settings.`
    : error.message
}

async function requestJson(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, options)
  let data
  try {
    data = await response.json()
  } catch {
    throw new Error(`The API returned an unreadable response (${response.status}).`)
  }
  if (!response.ok) throw new Error(data.error || `API request failed (${response.status}).`)
  return data
}

export default function useRoutePlan() {
  const [dates, setDates] = useState([])
  const [cafes, setCafes] = useState([])
  const [plan, setPlan] = useState(null)
  const [loadingData, setLoadingData] = useState(true)
  const [loadingPlan, setLoadingPlan] = useState(false)
  const [savingRoute, setSavingRoute] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const suggestionCache = useRef(new Map())

  useEffect(() => {
    let cancelled = false
    Promise.all([requestJson('/dates/'), requestJson('/cafes/')])
      .then(([dateData, cafeData]) => {
        if (cancelled) return
        setDates(Array.isArray(dateData.dates) ? dateData.dates : [])
        setCafes(Array.isArray(cafeData.cafes) ? cafeData.cafes : [])
      })
      .catch((fetchError) => {
        if (!cancelled) setError(describeFetchError(fetchError))
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false)
      })
    return () => { cancelled = true }
  }, [])

  const clearFeedback = useCallback(() => {
    setError('')
    setMessage('')
  }, [])

  const clearPlan = useCallback(() => {
    setPlan(null)
    clearFeedback()
  }, [clearFeedback])

  const loadSuggestedCafeIds = useCallback((date) => {
    const cache = suggestionCache.current
    if (!cache.has(date)) {
      const pending = requestJson('/routes/plan/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, mode: 'replay' }),
      }).then(({ nodes }) => [...new Set((nodes || []).map((node) => node.cafe_id).filter((id) => id != null))])
        .catch((fetchError) => {
          cache.delete(date)
          throw new Error(describeFetchError(fetchError))
        })
      cache.set(date, pending)
    }
    return cache.get(date)
  }, [])

  const compareRoutes = useCallback(async ({ date, mode, cafeIds, manualCafeIds }) => {
    setLoadingPlan(true)
    clearFeedback()
    const body = { date, mode }
    if (manualCafeIds?.length) body.manual_cafe_ids = manualCafeIds
    if (mode === 'planning') body.cafe_ids = cafeIds
    try {
      const data = await requestJson('/routes/plan/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      setPlan(data)
      return data
    } catch (fetchError) {
      setError(describeFetchError(fetchError))
      return null
    } finally {
      setLoadingPlan(false)
    }
  }, [clearFeedback])

  const saveRoute = useCallback(async ({ date, routeType, solver, cafeIds }) => {
    if (!plan) return null
    setSavingRoute(true)
    clearFeedback()
    try {
      const data = await requestJson('/routes/save/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, route_type: routeType, solver, cafe_ids: cafeIds }),
      })
      const nodeByCafeId = new Map(
        plan.nodes.filter((node) => node.cafe_id).map((node) => [node.cafe_id, node.id]),
      )
      const savedOrder = [0, ...data.cafe_ids.map((id) => nodeByCafeId.get(id)), 0]
      setPlan((current) => ({
        ...current,
        saved_route: { ...data, order: savedOrder },
      }))
      setMessage(routeType === 'planned'
        ? 'Future route saved as the plan for this date.'
        : 'Your actual route sequence was saved for this date.')
      return data
    } catch (saveError) {
      setError(describeFetchError(saveError))
      return null
    } finally {
      setSavingRoute(false)
    }
  }, [clearFeedback, plan])

  return {
    dates, cafes, plan, loadingData, loadingPlan, savingRoute, error, message,
    clearPlan, clearFeedback, loadSuggestedCafeIds, compareRoutes, saveRoute,
  }
}
