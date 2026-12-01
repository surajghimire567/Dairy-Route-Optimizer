export default function RouteStepper({
  cafeIds,
  cafeById,
  nodes,
  highlightedNodeId = null,
  onSelectNode = () => {},
}) {
  const nodeByCafeId = new Map(nodes.filter((node) => node.cafe_id != null).map((node) => [node.cafe_id, node]))
  return (
    <ol className="route-stepper" aria-label="Route sequence">
      <li className="depot-step">
        <button type="button" aria-pressed={highlightedNodeId === 0} onClick={() => onSelectNode(0)}>
          <span>S</span><strong>Start · Dairy</strong>
        </button>
      </li>
      {cafeIds.map((cafeId, index) => (
        <li key={cafeId}>
          <button type="button" aria-pressed={highlightedNodeId === nodeByCafeId.get(cafeId)?.id}
            onClick={() => onSelectNode(nodeByCafeId.get(cafeId)?.id)}>
            <span>{index + 1}</span>
            <strong>{cafeById.get(cafeId)?.name || nodeByCafeId.get(cafeId)?.name || `Cafe ${cafeId}`}</strong>
          </button>
        </li>
      ))}
      <li className="depot-step">
        <button type="button" aria-pressed={highlightedNodeId === 0} onClick={() => onSelectNode(0)}>
          <span>↩</span><strong>Return · Dairy</strong>
        </button>
      </li>
    </ol>
  )
}
