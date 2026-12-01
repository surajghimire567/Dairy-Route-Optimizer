import StopOrderList from './StopOrderList.jsx'

function calendarDate(value) {
  return new Date(`${value}T00:00:00Z`)
}

const weekdayName = new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' })
const shortWeekdayName = new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' })

export default function PlanningForm({
  mode,
  dates,
  selectedDate,
  onDateChange,
  today,
  loadingData,
  busy,
  loadingPlan,
  onSubmit,
  activeCafes,
  selectedCafeIds,
  onToggleCafe,
  suggestionDate,
  suggestion,
  suggestionPending,
  suggestedCafeIds,
  cafeOverride,
  beforeSuggestion,
  setBeforeSuggestion,
  replaceStops,
  customOrder,
  onToggleCustomOrder,
  manualCafeOrder,
  labelForCafe,
  onMoveCafe,
  onReorderCafes,
}) {
  const message = suggestionPending
    ? 'Looking up last delivery stops…'
    : suggestion?.error
      ? `Could not suggest stops. Pick stops below. ${suggestion.error}`
      : !suggestion
        ? 'No earlier delivery on this weekday. Pick stops below.'
        : `${cafeOverride === null ? 'Suggested' : 'Available'} from ${shortWeekdayName.format(calendarDate(suggestionDate))} ${suggestionDate} (${suggestedCafeIds.length} active stops, ${suggestion.ids.length - suggestedCafeIds.length} dormant or unavailable skipped).`

  return (
    <form className="planner-card route-input-card" onSubmit={onSubmit}>
      <div className="date-block">
        <p className="eyebrow">{mode === 'planning' ? 'DELIVERY DATE' : 'HISTORICAL DATE'}</p>
        <h2>{mode === 'planning' ? 'When is the next delivery?' : 'Choose a day to replay'}</h2>
        {mode === 'planning' ? (
          <input type="date" min={today} value={selectedDate} onChange={(event) => onDateChange(event.target.value)} disabled={busy} required />
        ) : (
          <select value={selectedDate} onChange={(event) => onDateChange(event.target.value)} disabled={busy || dates.length === 0} required>
            <option value="">Choose a delivery date</option>
            {dates.map((date) => <option key={date} value={date}>{date}</option>)}
          </select>
        )}
      </div>

      {mode === 'planning' && (
        <div className="cafe-picker">
          <p className="eyebrow">ACTIVE CAFES</p>
          <h2>Select expected stops</h2>
          {selectedDate && !loadingData && (
            <div className="stop-suggestion">
              <p className="helper-text" role="status">{message}</p>
              {suggestedCafeIds.length > 0 && (
                <>
                  <button className="secondary-button" type="button" disabled={busy || cafeOverride === null} onClick={() => {
                    setBeforeSuggestion(selectedCafeIds)
                    replaceStops(null, suggestedCafeIds)
                  }}>
                    Use last {weekdayName.format(calendarDate(suggestionDate))}&apos;s stops
                  </button>
                  {cafeOverride === null && (
                    <button className="secondary-button" type="button" disabled={busy} onClick={() => replaceStops(beforeSuggestion)}>
                      Undo suggestion
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          <div className="stop-selection-actions">
            <span>{selectedCafeIds.length} selected</span>
            <div className="stop-selection-buttons">
              <button className="secondary-button" type="button" disabled={busy || selectedCafeIds.length === activeCafes.length} onClick={() => replaceStops(activeCafes.map((cafe) => cafe.id))}>Select all</button>
              <button
                className="secondary-button"
                type="button"
                disabled={busy || (!selectedCafeIds.length && (!suggestionPending || cafeOverride !== null))}
                onClick={() => replaceStops([])}
              >
                {suggestionPending && cafeOverride === null && !selectedCafeIds.length ? 'Skip suggestion' : 'Clear stops'}
              </button>
            </div>
          </div>
          <div className="cafe-checklist">
            {activeCafes.map((cafe) => (
              <label className="cafe-choice" key={cafe.id}>
                <input type="checkbox" checked={selectedCafeIds.includes(cafe.id)} disabled={busy} onChange={(event) => onToggleCafe(cafe.id, event.target.checked)} />
                <span>{cafe.name}</span>
              </label>
            ))}
            {!loadingData && activeCafes.length === 0 && <p className="helper-text">No active cafes are available. Check cafe status in Django admin.</p>}
          </div>
        </div>
      )}

      {mode === 'planning' && selectedCafeIds.length > 0 && (
        <div className="sequence-editor planning-sequence">
          <button className="secondary-button" type="button" aria-expanded={customOrder} aria-controls="custom-visit-order" disabled={busy} onClick={onToggleCustomOrder}>
            {customOrder ? 'Remove my custom order' : 'Set my own order (optional)'}
          </button>
          <div id="custom-visit-order" hidden={!customOrder}>
            <p className="helper-text">Drag stops to reorder, or use the move buttons. Dairy is always the start and return.</p>
            <StopOrderList items={manualCafeOrder} labelForId={labelForCafe} disabled={busy} onMove={onMoveCafe} onReorder={onReorderCafes} />
          </div>
        </div>
      )}

      <button className="primary-button" type="submit" disabled={busy || loadingData || (mode === 'planning' && !selectedCafeIds.length)}>
        {loadingPlan ? 'Comparing routes…' : mode === 'planning' ? 'Compare future routes' : 'Replay and compare'}
      </button>
    </form>
  )
}
