import { useEffect, useMemo, useState } from 'react'
import ReplayComparison from './components/ReplayComparison.jsx'
import PlanningForm from './components/PlanningForm.jsx'
import ReplaySequence from './components/ReplaySequence.jsx'
import RouteLoadingSkeletons from './components/RouteLoadingSkeletons.jsx'
import RouteMap from './components/RouteMap.jsx'
import RouteStepper from './components/RouteStepper.jsx'
import RouteSummary from './components/RouteSummary.jsx'
import SolverCards from './components/SolverCards.jsx'
import useRoutePlan from './hooks/useRoutePlan.js'
import './App.css'

const EMPTY_ARRAY = Object.freeze([])
const TODAY = localDateString(new Date())
const SOLVERS = [
  ['held_karp', 'Held–Karp'],
  ['two_opt', '2-opt'],
  ['nearest_neighbour', 'Nearest neighbour'],
]

function localDateString(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function calendarDate(value) {
  return new Date(`${value}T00:00:00Z`)
}

function latestSameWeekday(dates, selectedDate) {
  const weekday = calendarDate(selectedDate).getUTCDay()
  return dates.reduce((latest, date) => (
    date < selectedDate && date > latest && calendarDate(date).getUTCDay() === weekday ? date : latest
  ), '')
}

function App() {
  const {
    dates, cafes, plan, loadingData, loadingPlan, savingRoute, error, message,
    clearPlan, clearFeedback, loadSuggestedCafeIds, compareRoutes, saveRoute,
  } = useRoutePlan()
  const [mode, setMode] = useState('planning')
  const [selectedDate, setSelectedDate] = useState(() => {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    return localDateString(tomorrow)
  })
  const [cafeOverride, setCafeOverride] = useState(null)
  const [beforeSuggestion, setBeforeSuggestion] = useState(EMPTY_ARRAY)
  const [suggestionResult, setSuggestionResult] = useState(null)
  const [customOrder, setCustomOrder] = useState(false)
  const [manualCafeOrder, setManualCafeOrder] = useState(EMPTY_ARRAY)
  const [selectedSolver, setSelectedSolver] = useState('held_karp')
  const [manualDirty, setManualDirty] = useState(false)
  const [highlightedNodeId, setHighlightedNodeId] = useState(null)
  const [presetError, setPresetError] = useState('')

  const activeCafes = useMemo(() => cafes.filter((cafe) => cafe.is_active), [cafes])
  const cafeById = useMemo(() => new Map(cafes.map((cafe) => [cafe.id, cafe])), [cafes])
  const labelForCafe = (id) => cafeById.get(id)?.name || `Cafe ${id}`
  const suggestionDate = mode === 'planning' && selectedDate ? latestSameWeekday(dates, selectedDate) : ''
  const suggestion = suggestionDate && suggestionResult?.date === suggestionDate ? suggestionResult : null
  const suggestedCafeIds = useMemo(() => (
    suggestion?.ids?.filter((id) => cafeById.get(id)?.is_active) ?? EMPTY_ARRAY
  ), [suggestion, cafeById])
  const selectedCafeIds = cafeOverride ?? suggestedCafeIds
  const suggestionPending = Boolean(suggestionDate && !suggestion)
  const busy = loadingPlan || savingRoute

  useEffect(() => {
    if (!suggestionDate) return undefined
    let cancelled = false
    loadSuggestedCafeIds(suggestionDate)
      .then((ids) => {
        if (!cancelled) setSuggestionResult({ date: suggestionDate, ids })
      })
      .catch((fetchError) => {
        if (!cancelled) setSuggestionResult({ date: suggestionDate, error: fetchError.message })
      })
    return () => { cancelled = true }
  }, [suggestionDate, loadSuggestedCafeIds])

  function resetRouteInputs(date) {
    setSelectedDate(date)
    clearPlan()
    setPresetError('')
    setHighlightedNodeId(null)
    setCafeOverride(null)
    setBeforeSuggestion(EMPTY_ARRAY)
    setCustomOrder(false)
    setManualCafeOrder(EMPTY_ARRAY)
    setManualDirty(false)
  }

  function changeMode(nextMode) {
    if (mode === nextMode) return
    setMode(nextMode)
    if (nextMode === 'replay') {
      resetRouteInputs(dates[0] || '')
    } else {
      const tomorrow = new Date()
      tomorrow.setDate(tomorrow.getDate() + 1)
      resetRouteInputs(localDateString(tomorrow))
    }
  }

  function invalidatePlan() {
    clearPlan()
    setManualDirty(false)
  }

  function toggleCafe(cafeId, checked) {
    const toggle = (ids) => checked ? [...ids, cafeId] : ids.filter((id) => id !== cafeId)
    const next = toggle(selectedCafeIds)
    setCafeOverride(next)
    if (customOrder) setManualCafeOrder(toggle(manualCafeOrder))
    if (next.length === 0) setCustomOrder(false)
    invalidatePlan()
  }

  function replaceStops(override, stops = override) {
    setCafeOverride(override)
    if (customOrder) setManualCafeOrder(stops)
    if (stops.length === 0) setCustomOrder(false)
    invalidatePlan()
  }

  async function useLatestDeliveryStops() {
    const latestDate = dates[0]
    if (!latestDate) return
    setPresetError('')
    try {
      const ids = await loadSuggestedCafeIds(latestDate)
      const activeIds = ids.filter((id) => cafeById.get(id)?.is_active)
      setBeforeSuggestion(selectedCafeIds)
      replaceStops(activeIds)
    } catch (fetchError) {
      setPresetError(`Could not load the latest delivery stops. ${fetchError.message}`)
    }
  }

  function useSavedPlanStops() {
    if (!savedPlanCafeIds.length) return
    replaceStops(savedPlanCafeIds.filter((id) => cafeById.get(id)?.is_active))
  }

  function toggleCustomOrder() {
    setManualCafeOrder(customOrder ? EMPTY_ARRAY : selectedCafeIds)
    setCustomOrder(!customOrder)
    invalidatePlan()
  }

  function moveCafe(cafeId, delta) {
    setManualCafeOrder((current) => {
      const index = current.indexOf(cafeId)
      const destination = index + delta
      if (index < 0 || destination < 0 || destination >= current.length) return current
      const next = [...current]
      ;[next[index], next[destination]] = [next[destination], next[index]]
      return next
    })
    if (mode === 'planning') invalidatePlan()
    else {
      setManualDirty(true)
      clearFeedback()
    }
  }

  function reorderCafes(nextOrder) {
    setManualCafeOrder(nextOrder)
    if (mode === 'planning') invalidatePlan()
    else {
      setManualDirty(true)
      clearFeedback()
    }
  }

  async function compareSelectedRoute(event) {
    event?.preventDefault()
    if (busy || (mode === 'planning' && suggestionPending && cafeOverride === null)) return
    if (!selectedDate) return
    if (mode === 'planning' && selectedCafeIds.length === 0) return
    const data = await compareRoutes({
      date: selectedDate,
      mode,
      cafeIds: selectedCafeIds,
      manualCafeIds: (mode === 'replay' || customOrder) ? manualCafeOrder : EMPTY_ARRAY,
    })
    if (!data) return
    if (mode === 'replay' && manualCafeOrder.length === 0) {
      setManualCafeOrder(data.saved_route?.cafe_ids || data.manual_route.cafe_ids)
    }
    setManualDirty(false)
    setSelectedSolver(mode === 'planning' ? 'held_karp' : data.saved_route ? 'saved_route' : 'manual')
  }

  function idsForSelectedRoute() {
    if (selectedSolver === 'manual') return manualCafeOrder
    if (selectedSolver === 'saved_route') return plan?.saved_route?.cafe_ids || EMPTY_ARRAY
    const result = plan?.solvers?.[selectedSolver]
    if (!result) return EMPTY_ARRAY
    const nodeById = new Map(plan.nodes.map((node) => [node.id, node]))
    return result.order.slice(1, -1).map((nodeId) => nodeById.get(nodeId)?.cafe_id)
  }

  async function handleSaveRoute() {
    if (!plan) return
    const data = await saveRoute({
      date: selectedDate,
      routeType: mode === 'planning' ? 'planned' : 'actual',
      solver: selectedSolver === 'saved_route' ? plan.saved_route.solver : selectedSolver,
      cafeIds: idsForSelectedRoute(),
    })
    if (data) setSelectedSolver('saved_route')
  }

  const activeSolver = selectedSolver === 'manual'
    ? plan?.manual_route
    : selectedSolver === 'saved_route'
      ? plan?.saved_route
      : plan?.solvers?.[selectedSolver]
  const nodes = plan?.nodes ?? EMPTY_ARRAY
  const solverOrder = activeSolver?.order ?? EMPTY_ARRAY
  const savedCafeIds = plan?.saved_route?.cafe_ids ?? EMPTY_ARRAY
  const savedPlanCafeIds = plan?.date === selectedDate ? plan?.saved_route?.cafe_ids ?? EMPTY_ARRAY : EMPTY_ARRAY
  const displayedOrder = useMemo(() => {
    if (selectedSolver !== 'manual') return solverOrder
    const nodeIdByCafeId = new Map(nodes.map((node) => [node.cafe_id, node.id]))
    return [0, ...manualCafeOrder.map((cafeId) => nodeIdByCafeId.get(cafeId)).filter(Boolean), 0]
  }, [selectedSolver, solverOrder, nodes, manualCafeOrder])
  const displayedCafeOrder = useMemo(() => {
    if (selectedSolver === 'manual') return manualCafeOrder
    if (selectedSolver === 'saved_route') return savedCafeIds
    const cafeIdByNode = new Map(nodes.map((node) => [node.id, node.cafe_id]))
    return solverOrder.slice(1, -1).map((nodeId) => cafeIdByNode.get(nodeId)).filter(Boolean)
  }, [selectedSolver, manualCafeOrder, savedCafeIds, nodes, solverOrder])
  const displayedRouteLabel = selectedSolver === 'manual'
    ? 'Your entered route'
    : selectedSolver === 'saved_route'
      ? 'Saved route'
      : `${SOLVERS.find(([key]) => key === selectedSolver)?.[1]} route`
  const mapRoutes = useMemo(() => [{
    id: selectedSolver,
    order: displayedOrder,
    color: '#167d68',
    label: displayedRouteLabel,
    distance: activeSolver?.distance,
  }], [selectedSolver, displayedOrder, displayedRouteLabel, activeSolver?.distance])
  const showManualRoute = mode === 'replay' || customOrder
  const routeTypeLabel = mode === 'planning' ? 'PLANNED ROUTE' : 'PAST REPLAY'

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Dairy Route Optimizer home">
          <span className="brand-mark" aria-hidden="true">D</span>
          <span>Dairy Route Optimizer</span>
        </a>
        <nav className="mode-tabs" aria-label="Route mode">
          <button type="button" className={mode === 'planning' ? 'selected' : ''} aria-pressed={mode === 'planning'} disabled={busy} onClick={() => changeMode('planning')}>Plan future route</button>
          <button type="button" className={mode === 'replay' ? 'selected' : ''} aria-pressed={mode === 'replay'} disabled={busy} onClick={() => changeMode('replay')}>Past replay</button>
        </nav>
      </header>

      <section className="intro">
        <p className="eyebrow">{routeTypeLabel}</p>
        <h1>{mode === 'planning' ? 'Plan the next delivery route.' : 'Replay a delivery day.'}</h1>
        <p className="intro-copy">
          {mode === 'planning'
            ? 'Start with suggested stops, then compare and save an optimized route.'
            : 'Replay all cafes delivered that day—including cafes now marked dormant—and compare your entered order with the solvers.'}
        </p>
      </section>

      <PlanningForm
        mode={mode} dates={dates} selectedDate={selectedDate} onDateChange={resetRouteInputs} today={TODAY}
        loadingData={loadingData} busy={busy} loadingPlan={loadingPlan} onSubmit={compareSelectedRoute}
        activeCafes={activeCafes} selectedCafeIds={selectedCafeIds} onToggleCafe={toggleCafe}
        suggestionDate={suggestionDate} suggestion={suggestion} suggestionPending={suggestionPending}
        suggestedCafeIds={suggestedCafeIds} cafeOverride={cafeOverride} beforeSuggestion={beforeSuggestion}
        setBeforeSuggestion={setBeforeSuggestion} replaceStops={replaceStops} customOrder={customOrder}
        onUseLatestDelivery={useLatestDeliveryStops} savedPlanCafeIds={savedPlanCafeIds}
        onUseSavedPlan={useSavedPlanStops}
        onToggleCustomOrder={toggleCustomOrder} manualCafeOrder={manualCafeOrder} labelForCafe={labelForCafe}
        onMoveCafe={moveCafe} onReorderCafes={reorderCafes}
      />

      {error && <p className="alert" role="alert">{error}</p>}
      {presetError && <p className="alert" role="alert">{presetError}</p>}
      {message && <p className="success-message" role="status">{message}</p>}
      {loadingPlan && <RouteLoadingSkeletons />}

      {!loadingPlan && plan && (
        <>
          {mode === 'replay' && (
            <ReplaySequence manualCafeOrder={manualCafeOrder} labelForCafe={labelForCafe} busy={busy}
              manualDirty={manualDirty} onMoveCafe={moveCafe} onReorderCafes={reorderCafes}
              onCompare={compareSelectedRoute} />
          )}
          <RouteSummary plan={plan} />
          <section className="results-section" aria-labelledby="results-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">ROUTE COMPARISON</p>
                <h2 id="results-title">{mode === 'planning' ? 'Choose the route to use' : 'Your route vs. the algorithms'}</h2>
              </div>
              <label className="solver-picker">
                {mode === 'planning' ? 'Show on map' : 'Route to inspect or save'}
                <select value={selectedSolver} onChange={(event) => setSelectedSolver(event.target.value)}>
                  {showManualRoute && <option value="manual">Your entered order</option>}
                  {plan.saved_route && <option value="saved_route">{mode === 'planning' ? 'Saved plan' : 'Saved actual route'}</option>}
                  {SOLVERS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
            </div>

            <SolverCards plan={plan} mode={mode} selectedSolver={selectedSolver} onSelect={setSelectedSolver}
              showManualRoute={showManualRoute} manualCafeOrder={manualCafeOrder} manualDirty={manualDirty} />

            {mode === 'replay' ? (
                <ReplayComparison key={plan.date} nodes={nodes} savedRoute={plan.saved_route}
                manualRoute={plan.manual_route} optimizedRoute={plan.solvers?.held_karp} manualDirty={manualDirty}
                highlightedNodeId={highlightedNodeId} onHighlightNode={setHighlightedNodeId} />
            ) : (
              <>
                <div className="map-heading">
                  <div><p className="eyebrow">ROAD VIEW</p><h2>{displayedRouteLabel}</h2></div>
                  <span className="map-distance">
                    {activeSolver && !(selectedSolver === 'manual' && manualDirty)
                      ? `${Number(activeSolver.distance).toFixed(2)} km straight-line estimate`
                      : 'Update order to refresh distance'}
                  </span>
                </div>
                {activeSolver && <RouteMap nodes={nodes} routes={mapRoutes}
                  highlightedNodeId={highlightedNodeId} onHighlightNode={setHighlightedNodeId} />}
              </>
            )}

            {mode === 'replay' && <h3 className="replay-sequence-heading">Stop sequence · {displayedRouteLabel}</h3>}
            <RouteStepper cafeIds={displayedCafeOrder} cafeById={cafeById} nodes={nodes}
              highlightedNodeId={highlightedNodeId} onSelectNode={setHighlightedNodeId} />

            <div className="save-route-row">
              <p className="helper-text">
                {mode === 'planning'
                  ? 'Save the selected algorithm or your own stop order as the plan for this date.'
                  : 'Save the selected sequence as the actual route for this date. The map toggle does not change what you save.'}
              </p>
              <button className="primary-button" type="button" disabled={busy || (selectedSolver === 'manual' && manualDirty)} onClick={handleSaveRoute}>
                {savingRoute ? 'Saving…' : mode === 'planning' ? 'Save selected route as plan' : 'Save route as actual'}
              </button>
            </div>
          </section>
        </>
      )}

      <footer className="footer-note">Route scores use GPS distance estimates; the map shows OSRM road geometry. Dairy is always the start and return.</footer>
    </main>
  )
}

export default App
