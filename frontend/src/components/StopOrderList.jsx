import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'

function SortableStop({ cafeId, index, itemCount, label, disabled, onMove }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: String(cafeId),
    disabled,
  })
  const style = {
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    transition,
    opacity: isDragging ? 0.55 : 1,
    zIndex: isDragging ? 1 : undefined,
  }

  return (
    <li ref={setNodeRef} style={style}>
      <span className="sequence-number">{index + 1}</span>
      <span className="sequence-name">{label}</span>
      <div className="sequence-actions">
        <button
          className="drag-handle"
          type="button"
          aria-label={`Drag to reorder ${label}`}
          title="Drag to reorder"
          disabled={disabled}
          {...attributes}
          {...listeners}
        >⠿</button>
        <button type="button" aria-label={`Move ${label} up`} disabled={disabled || index === 0} onClick={() => onMove(cafeId, -1)}>↑</button>
        <button type="button" aria-label={`Move ${label} down`} disabled={disabled || index === itemCount - 1} onClick={() => onMove(cafeId, 1)}>↓</button>
      </div>
    </li>
  )
}

export default function StopOrderList({ items, labelForId, disabled, onMove, onReorder }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const itemIds = items.map(String)

  function handleDragEnd({ active, over }) {
    if (!over || active.id === over.id) return
    const oldIndex = itemIds.indexOf(String(active.id))
    const newIndex = itemIds.indexOf(String(over.id))
    if (oldIndex < 0 || newIndex < 0) return
    onReorder(arrayMove(items, oldIndex, newIndex))
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <ol className="sequence-list">
          {items.map((cafeId, index) => (
            <SortableStop
              key={cafeId}
              cafeId={cafeId}
              index={index}
              itemCount={items.length}
              label={labelForId(cafeId)}
              disabled={disabled}
              onMove={onMove}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  )
}
