export type TicketStatus =
  | "waiting"
  | "notified"
  | "called"
  | "in_service"
  | "completed"
  | "cancelled"
  | "skipped"
  | "expired";

export type TicketAction =
  | "notify"
  | "call"
  | "start_service"
  | "complete_service"
  | "skip"
  | "recall"
  | "cancel"
  | "expire";

const ALLOWED_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  waiting: ["notified", "called", "cancelled", "skipped", "expired"],
  notified: ["called", "cancelled", "skipped", "expired"],
  called: ["in_service", "skipped", "cancelled", "expired"],
  skipped: ["called", "cancelled", "expired"],
  in_service: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
  expired: [],
};

export function canTransitionTicket(
  from: TicketStatus,
  to: TicketStatus
): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function getTargetStatusForAction(
  from: TicketStatus,
  action: TicketAction
): TicketStatus {
  const targetMap: Record<TicketAction, TicketStatus> = {
    notify: "notified",
    call: "called",
    start_service: "in_service",
    complete_service: "completed",
    skip: "skipped",
    recall: "called",
    cancel: "cancelled",
    expire: "expired",
  };

  const target = targetMap[action];
  if (action === "recall" && from !== "skipped") {
    throw new Error(`Cannot recall ticket from status ${from}`);
  }
  if (!canTransitionTicket(from, target)) {
    throw new Error(`Invalid state transition: ${from} -> ${target} (${action})`);
  }
  return target;
}

export interface EstimatorBarber {
  id: string;
  availabilityStatus: "available" | "busy" | "on_break" | "unavailable";
  qualifiedServiceIds?: string[];
  activeTicketRemainingMinutes?: number;
}

export interface EstimatorTicket {
  id: string;
  sequenceNumber: number;
  status: TicketStatus;
  serviceId: string;
  serviceDurationMinutes: number;
  preferredBarberId: string | null;
  assignedBarberId: string | null;
}

/**
 * Dynamic waiting-time calculator mirroring PostgreSQL recalculate_queue_estimates.
 * Factors in active remaining service time, exact ahead durations, qualified active barbers,
 * and preferred-barber vs any-barber pools.
 */
export function estimateTicketWaitMinutes(params: {
  targetTicket: EstimatorTicket;
  allActiveTickets: EstimatorTicket[];
  barbers: EstimatorBarber[];
  historicalAvgServiceMinutes?: number | null;
}): { position: number; customersAhead: number; estimatedWaitMinutes: number } {
  const { targetTicket, allActiveTickets, barbers, historicalAvgServiceMinutes } =
    params;

  if (
    targetTicket.status === "called" ||
    targetTicket.status === "in_service" ||
    targetTicket.status === "completed"
  ) {
    return { position: 0, customersAhead: 0, estimatedWaitMinutes: 0 };
  }

  const effectiveDuration = (t: EstimatorTicket) =>
    t.serviceId === targetTicket.serviceId && historicalAvgServiceMinutes
      ? Math.max(
          5,
          Math.round((t.serviceDurationMinutes + historicalAvgServiceMinutes) / 2)
        )
      : t.serviceDurationMinutes;

  const workingBarbers = barbers.filter(
    (b) => b.availabilityStatus === "available" || b.availabilityStatus === "busy"
  );

  if (targetTicket.preferredBarberId) {
    const preferred = barbers.find(
      (b) => b.id === targetTicket.preferredBarberId
    );
    const aheadWaiting = allActiveTickets.filter(
      (t) =>
        (t.status === "waiting" || t.status === "notified") &&
        t.sequenceNumber < targetTicket.sequenceNumber &&
        t.preferredBarberId === targetTicket.preferredBarberId
    );
    const aheadCalled = allActiveTickets.filter(
      (t) =>
        t.status === "called" &&
        t.sequenceNumber < targetTicket.sequenceNumber &&
        (t.preferredBarberId === targetTicket.preferredBarberId ||
          t.assignedBarberId === targetTicket.preferredBarberId)
    );
    const remainingActive = preferred?.activeTicketRemainingMinutes ?? 0;
    const aheadMinutes = [...aheadWaiting, ...aheadCalled].reduce(
      (sum, t) => sum + effectiveDuration(t),
      0
    );

    return {
      position: aheadWaiting.length + 1,
      customersAhead: aheadWaiting.length,
      estimatedWaitMinutes: Math.max(0, Math.ceil(remainingActive + aheadMinutes)),
    };
  }

  // Any-available barber pool
  const aheadWaiting = allActiveTickets.filter(
    (t) =>
      (t.status === "waiting" || t.status === "notified") &&
      t.sequenceNumber < targetTicket.sequenceNumber
  );
  const aheadCalled = allActiveTickets.filter(
    (t) => t.status === "called" && t.sequenceNumber < targetTicket.sequenceNumber
  );

  const qualifiedBarbers = workingBarbers.filter(
    (b) =>
      !b.qualifiedServiceIds ||
      b.qualifiedServiceIds.length === 0 ||
      b.qualifiedServiceIds.includes(targetTicket.serviceId)
  );
  const poolSize = Math.max(1, qualifiedBarbers.length || workingBarbers.length);

  const hasImmediatelyFreeBarber = qualifiedBarbers.some(
    (b) => b.availabilityStatus === "available"
  );

  if (aheadWaiting.length === 0 && aheadCalled.length === 0 && hasImmediatelyFreeBarber) {
    return { position: 1, customersAhead: 0, estimatedWaitMinutes: 0 };
  }

  const busyRemainingList = qualifiedBarbers
    .filter((b) => (b.activeTicketRemainingMinutes ?? 0) > 0)
    .map((b) => b.activeTicketRemainingMinutes ?? 0);

  const avgRemaining =
    busyRemainingList.length > 0
      ? busyRemainingList.reduce((a, b) => a + b, 0) / busyRemainingList.length
      : 0;

  const aheadDuration = [...aheadWaiting, ...aheadCalled].reduce(
    (sum, t) => sum + effectiveDuration(t),
    0
  );

  const eta = Math.max(0, Math.ceil((avgRemaining + aheadDuration) / poolSize));

  return {
    position: aheadWaiting.length + 1,
    customersAhead: aheadWaiting.length,
    estimatedWaitMinutes: eta,
  };
}

/**
 * Selects the next FIFO-eligible ticket for a barber (mirrors call_next_ticket_atomic).
 */
export function selectNextEligibleTicket(
  tickets: EstimatorTicket[],
  barber: EstimatorBarber
): EstimatorTicket | null {
  if (
    barber.availabilityStatus === "on_break" ||
    barber.availabilityStatus === "unavailable"
  ) {
    return null;
  }

  const eligible = tickets
    .filter(
      (t) =>
        (t.status === "waiting" || t.status === "notified") &&
        (t.preferredBarberId === null || t.preferredBarberId === barber.id) &&
        (!barber.qualifiedServiceIds ||
          barber.qualifiedServiceIds.length === 0 ||
          barber.qualifiedServiceIds.includes(t.serviceId))
    )
    .sort((a, b) => a.sequenceNumber - b.sequenceNumber);

  return eligible[0] ?? null;
}
