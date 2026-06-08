import { DndContext, type DragEndEvent, PointerSensor, useDraggable, useSensor, useSensors } from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import { cn } from "../../lib/cn";
import { FLOOR_GRID_UNIT_PX, getFloorTileBox } from "../../lib/floorPlanGeometry";
import { TABLE_STATUS_STYLES, TABLE_TILE_TRANSITION } from "../../constants/tableStatus";
import type { TableRow } from "../../types/tables";
import { TableTileStatusRow } from "./TableTileStatusRow";

/** @deprecated import from `lib/floorPlanGeometry` — re-exported for existing callers */
export { FLOOR_GRID_UNIT_PX } from "../../lib/floorPlanGeometry";

function EditorTableTile({
  table,
  pos,
  gridUnit,
}: {
  table: TableRow;
  pos: { posX: number; posY: number };
  gridUnit: number;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: table.id });
  const left = pos.posX * gridUnit;
  const top = pos.posY * gridUnit;
  const box = getFloorTileBox(table.shape);
  const { w, h, borderRadius, isCircle } = box;
  const st = TABLE_STATUS_STYLES[table.status];

  return (
    <div
      ref={setNodeRef}
      style={{
        position: "absolute",
        left,
        top,
        width: w,
        height: h,
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        zIndex: isDragging ? 20 : 1,
        borderRadius,
      }}
      className={cn(
        "flex flex-col overflow-hidden border-2 shadow-sm",
        TABLE_TILE_TRANSITION,
        st.tile,
        isCircle && "items-stretch",
      )}
    >
      {isCircle ? (
        <div
          {...listeners}
          {...attributes}
          className="flex shrink-0 cursor-grab justify-center border-b border-border/40 bg-surface/80 py-0.5 active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.75} aria-hidden />
        </div>
      ) : (
        <div
          {...listeners}
          {...attributes}
          className="flex shrink-0 cursor-grab items-center gap-1 border-b border-border/60 bg-surface/80 px-2 py-1 text-[10px] uppercase tracking-wide text-muted active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          <span>Move</span>
        </div>
      )}
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col px-2 pb-2 pt-1",
          isCircle ? "items-center justify-center text-center" : "text-center",
        )}
      >
        <span
          className={cn(
            "font-semibold leading-tight text-primary",
            isCircle ? "line-clamp-2 max-w-full text-sm" : "line-clamp-2 text-body",
          )}
        >
          {table.tableName}
        </span>
        <span className={cn("text-muted", isCircle ? "mt-0.5 text-[10px]" : "mt-0.5 text-[10px]")}>
          {table.capacity} seats
        </span>
        <TableTileStatusRow table={table} className={isCircle ? "text-[10px]" : "text-[10px]"} layout={isCircle ? "circle" : "default"} />
      </div>
    </div>
  );
}

type Props = {
  tables: TableRow[];
  draftPositions: Record<string, { posX: number; posY: number }>;
  onDragEnd: (event: DragEndEvent) => void;
};

export function FloorPlanEditorCanvas({ tables, draftPositions, onDragEnd }: Props) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const g = FLOOR_GRID_UNIT_PX;

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div
        className="relative min-h-[520px] w-full overflow-auto rounded-xl border border-border bg-card/60"
        style={{
          backgroundImage: "radial-gradient(circle, hsl(var(--border)) 1px, transparent 1px)",
          backgroundSize: "12px 12px",
        }}
      >
        {tables.map((t) => {
          const pos = draftPositions[t.id] ?? { posX: t.posX, posY: t.posY };
          return <EditorTableTile key={t.id} table={t} pos={pos} gridUnit={g} />;
        })}
      </div>
    </DndContext>
  );
}
