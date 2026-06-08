import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { DndContext, PointerSensor, useDraggable, useSensor, useSensors } from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import { cn } from "../../lib/cn";
import { FLOOR_GRID_UNIT_PX, getFloorTileBox } from "../../lib/floorPlanGeometry";
import { TABLE_STATUS_STYLES, TABLE_TILE_TRANSITION } from "../../constants/tableStatus";
import { TableTileStatusRow } from "./TableTileStatusRow";
/** @deprecated import from `lib/floorPlanGeometry` — re-exported for existing callers */
export { FLOOR_GRID_UNIT_PX } from "../../lib/floorPlanGeometry";
function EditorTableTile({ table, pos, gridUnit, }) {
    const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: table.id });
    const left = pos.posX * gridUnit;
    const top = pos.posY * gridUnit;
    const box = getFloorTileBox(table.shape);
    const { w, h, borderRadius, isCircle } = box;
    const st = TABLE_STATUS_STYLES[table.status];
    return (_jsxs("div", { ref: setNodeRef, style: {
            position: "absolute",
            left,
            top,
            width: w,
            height: h,
            transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
            zIndex: isDragging ? 20 : 1,
            borderRadius,
        }, className: cn("flex flex-col overflow-hidden border-2 shadow-sm", TABLE_TILE_TRANSITION, st.tile, isCircle && "items-stretch"), children: [isCircle ? (_jsx("div", { ...listeners, ...attributes, className: "flex shrink-0 cursor-grab justify-center border-b border-border/40 bg-surface/80 py-0.5 active:cursor-grabbing", children: _jsx(GripVertical, { className: "h-3.5 w-3.5 shrink-0 text-muted", strokeWidth: 1.75, "aria-hidden": true }) })) : (_jsxs("div", { ...listeners, ...attributes, className: "flex shrink-0 cursor-grab items-center gap-1 border-b border-border/60 bg-surface/80 px-2 py-1 text-[10px] uppercase tracking-wide text-muted active:cursor-grabbing", children: [_jsx(GripVertical, { className: "h-3.5 w-3.5 shrink-0", strokeWidth: 1.75 }), _jsx("span", { children: "Move" })] })), _jsxs("div", { className: cn("flex min-h-0 flex-1 flex-col px-2 pb-2 pt-1", isCircle ? "items-center justify-center text-center" : "text-center"), children: [_jsx("span", { className: cn("font-semibold leading-tight text-primary", isCircle ? "line-clamp-2 max-w-full text-sm" : "line-clamp-2 text-body"), children: table.tableName }), _jsxs("span", { className: cn("text-muted", isCircle ? "mt-0.5 text-[10px]" : "mt-0.5 text-[10px]"), children: [table.capacity, " seats"] }), _jsx(TableTileStatusRow, { table: table, className: isCircle ? "text-[10px]" : "text-[10px]", layout: isCircle ? "circle" : "default" })] })] }));
}
export function FloorPlanEditorCanvas({ tables, draftPositions, onDragEnd }) {
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
    const g = FLOOR_GRID_UNIT_PX;
    return (_jsx(DndContext, { sensors: sensors, onDragEnd: onDragEnd, children: _jsx("div", { className: "relative min-h-[520px] w-full overflow-auto rounded-xl border border-border bg-card/60", style: {
                backgroundImage: "radial-gradient(circle, hsl(var(--border)) 1px, transparent 1px)",
                backgroundSize: "12px 12px",
            }, children: tables.map((t) => {
                const pos = draftPositions[t.id] ?? { posX: t.posX, posY: t.posY };
                return _jsx(EditorTableTile, { table: t, pos: pos, gridUnit: g }, t.id);
            }) }) }));
}
