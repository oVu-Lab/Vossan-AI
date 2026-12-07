import React from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Eye, EyeOff, GripVertical } from 'lucide-react';
import type { DashboardWidgetId, UserPreferences } from '../../domain/types';
import {
  DASHBOARD_SIZE_SPANS,
  resolveDashboardWidgetSize,
  type DashboardWidgetSize,
} from '../pages/dashboardLayoutModel';

interface DashboardEditGridProps {
  widgets: DashboardWidgetId[];
  hiddenWidgets: DashboardWidgetId[];
  layout: UserPreferences['dashboardLayout'];
  children: React.ReactNode[];
  onReorder: (active: DashboardWidgetId, over: DashboardWidgetId) => void;
  onSizeChange: (widget: DashboardWidgetId, size: DashboardWidgetSize) => void;
  onVisibilityToggle: (widget: DashboardWidgetId) => void;
}

const SORT_ANNOUNCEMENTS = {
  onDragStart({ active }: DragEndEvent) {
    return `Picked up ${String(active.id)}.`;
  },
  onDragOver({ active, over }: DragEndEvent) {
    return over ? `${String(active.id)} moved over ${String(over.id)}.` : `${String(active.id)} is no longer over a target.`;
  },
  onDragEnd({ active, over }: DragEndEvent) {
    return over ? `${String(active.id)} was dropped at position ${String(over.id)}.` : `${String(active.id)} was dropped.`;
  },
  onDragCancel({ active }: DragEndEvent) {
    return `Dragging ${String(active.id)} was cancelled.`;
  },
};

const SortableWidget: React.FC<{
  id: DashboardWidgetId;
  size: DashboardWidgetSize;
  hidden: boolean;
  onSizeChange: (size: DashboardWidgetSize) => void;
  onVisibilityToggle: () => void;
  children: React.ReactNode;
}> = ({ id, size, hidden, onSizeChange, onVisibilityToggle, children }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <article
      ref={setNodeRef}
      className="dashboard-edit-card relative min-w-0"
      style={{
        '--dashboard-span': DASHBOARD_SIZE_SPANS[size],
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.55 : 1,
      } as React.CSSProperties}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-dashed border-[var(--border-glow)] bg-[var(--surface-elevated)] p-1.5">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Drag ${id} panel`}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[7px] hud-btn-secondary text-[var(--ink-secondary)] cursor-grab sm:min-h-[34px] sm:min-w-[34px]"
        >
          <GripVertical className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onVisibilityToggle}
          aria-pressed={!hidden}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[7px] hud-btn-secondary px-2.5 text-xs cursor-pointer sm:min-h-[34px]"
        >
          {hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {hidden ? 'Show panel' : 'Visible'}
        </button>
        <div className="flex items-center gap-0.5 hud-seg-trough p-0.5" role="group" aria-label={`${id} panel size`}>
          {(['S', 'M', 'L', 'XL'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => onSizeChange(option)}
              aria-pressed={size === option}
              className={`min-h-[44px] min-w-[44px] rounded-[6px] font-mono text-[11px] cursor-pointer transition-colors sm:min-h-[30px] sm:min-w-[32px] ${
                size === option ? 'hud-seg-thumb text-[var(--accent-primary)] font-semibold' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </div>
      {hidden ? (
        <div className="flex min-h-24 items-center justify-center rounded-[10px] border border-dashed border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
          Panel hidden
        </div>
      ) : children}
    </article>
  );
};

export const DashboardEditGrid: React.FC<DashboardEditGridProps> = ({
  widgets,
  hiddenWidgets,
  layout,
  children,
  onReorder,
  onSizeChange,
  onVisibilityToggle,
}) => {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (event: DragEndEvent) => {
    if (event.over) onReorder(event.active.id as DashboardWidgetId, event.over.id as DashboardWidgetId);
  };
  const childById = new Map(widgets.map((widget, index) => [widget, children[index]]));

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{ announcements: SORT_ANNOUNCEMENTS }}
    >
      <SortableContext items={widgets} strategy={rectSortingStrategy}>
        <div className="dashboard-edit-grid">
          {widgets.map((id) => (
            <SortableWidget
              key={id}
              id={id}
              size={resolveDashboardWidgetSize(layout, id)}
              hidden={hiddenWidgets.includes(id)}
              onSizeChange={(size) => onSizeChange(id, size)}
              onVisibilityToggle={() => onVisibilityToggle(id)}
            >
              {childById.get(id)}
            </SortableWidget>
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
};
