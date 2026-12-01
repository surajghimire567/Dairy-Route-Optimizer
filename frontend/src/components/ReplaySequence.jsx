import StopOrderList from './StopOrderList.jsx'

export default function ReplaySequence({
  manualCafeOrder,
  labelForCafe,
  busy,
  manualDirty,
  onMoveCafe,
  onReorderCafes,
  onCompare,
}) {
  return (
    <section className="sequence-editor replay-sequence">
      <div>
        <p className="eyebrow">ENTERED / ACTUAL ORDER</p>
        <h2>Set the route you took</h2>
        <p className="helper-text">All cafes with stops on this date are included, even if now dormant. Drag to reorder, or use the move buttons.</p>
      </div>
      <StopOrderList items={manualCafeOrder} labelForId={labelForCafe} disabled={busy} onMove={onMoveCafe} onReorder={onReorderCafes} />
      <button className="secondary-button" type="button" disabled={busy || !manualDirty} onClick={onCompare}>
        Update comparison for this order
      </button>
    </section>
  )
}
