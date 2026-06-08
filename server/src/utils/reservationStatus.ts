import type { ReservationStatus } from "@prisma/client";
import { ValidationError } from "./errors.js";

const TRANSITIONS: Record<ReservationStatus, ReadonlySet<ReservationStatus>> = {
  pending: new Set(["confirmed", "cancelled", "no_show"]),
  confirmed: new Set(["arrived", "cancelled", "no_show"]),
  arrived: new Set(["seated", "cancelled", "no_show"]),
  seated: new Set(["completed", "cancelled", "no_show"]),
  completed: new Set(),
  no_show: new Set(),
  cancelled: new Set(),
};

export function validateReservationTransition(from: ReservationStatus, to: ReservationStatus): void {
  if (from === to) return;
  if (!TRANSITIONS[from].has(to)) {
    throw new ValidationError(`Invalid reservation status transition: ${from} -> ${to}`);
  }
}
