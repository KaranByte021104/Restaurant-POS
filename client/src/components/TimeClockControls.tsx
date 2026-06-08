import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { useEffect } from "react";
import { useEffectiveOutletId } from "../hooks/useEffectiveOutletId";
import { api } from "../lib/api";
import { getApiErrorMessage } from "../lib/apiErrors";
import { queryKeys } from "../lib/queryKeys";
import { emitToast } from "../lib/toastBus";
import { useOutletSocket } from "../providers/SocketProvider";
import { Button } from "./ui/Button";

type TimeClockMe = {
  clocked_in: boolean;
  entry: { id: string; clock_in_at: string } | null;
};

export function TimeClockControls() {
  const outletId = useEffectiveOutletId();
  const queryClient = useQueryClient();
  const socket = useOutletSocket();

  const meQuery = useQuery({
    queryKey: queryKeys.timeClock.me,
    queryFn: async () => {
      const res = await api.get<TimeClockMe>("/time-clock/me");
      return res.data;
    },
    enabled: Boolean(outletId),
    staleTime: 10_000,
  });

  useEffect(() => {
    if (!socket) return;
    const bump = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.timeClock.me });
    };
    socket.on("TIME_CLOCK_IN", bump);
    socket.on("TIME_CLOCK_OUT", bump);
    return () => {
      socket.off("TIME_CLOCK_IN", bump);
      socket.off("TIME_CLOCK_OUT", bump);
    };
  }, [socket, queryClient]);

  const clockInMutation = useMutation({
    mutationFn: async () => {
      await api.post("/time-clock/clock-in");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.timeClock.me });
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.staff.list });
    },
    onError: (e) => emitToast(getApiErrorMessage(e), "error"),
  });

  const clockOutMutation = useMutation({
    mutationFn: async () => {
      await api.post("/time-clock/clock-out");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.timeClock.me });
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.staff.list });
    },
    onError: (e) => emitToast(getApiErrorMessage(e), "error"),
  });

  if (!outletId) return null;

  const busy = clockInMutation.isPending || clockOutMutation.isPending;
  const clockedIn = meQuery.data?.clocked_in === true;
  const since = meQuery.data?.entry?.clock_in_at;

  return (
    <div className="flex max-w-[14rem] flex-col items-end gap-0.5 sm:max-w-none sm:flex-row sm:items-center sm:gap-2">
      {clockedIn && since ? (
        <span className="hidden text-right text-label text-muted sm:block" title="Time clock">
          Clocked in {format(new Date(since), "HH:mm")}
        </span>
      ) : null}
      {clockedIn ? (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          loading={busy}
          disabled={busy}
          title="End your time clock session"
          onClick={() => clockOutMutation.mutate()}
        >
          Clock out
        </Button>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          loading={busy}
          disabled={busy}
          title="Start your time clock session"
          onClick={() => clockInMutation.mutate()}
        >
          Clock in
        </Button>
      )}
    </div>
  );
}
