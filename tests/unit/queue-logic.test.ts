import { describe, expect, it } from "vitest";
import {
  formatMpesaPhone,
  isValidKenyanPhone,
  maskPhone,
  normalizeKenyanPhone,
} from "@/lib/queue/phone";
import {
  canTransitionTicket,
  estimateTicketWaitMinutes,
  getTargetStatusForAction,
  selectNextEligibleTicket,
  type EstimatorBarber,
  type EstimatorTicket,
} from "@/lib/queue/estimator";

describe("Kenyan Phone Normalization (+254)", () => {
  it("normalizes 07xx, 01xx, 7xx, 254xx, and +254xx numbers", () => {
    expect(normalizeKenyanPhone("0712 345 678")).toBe("+254712345678");
    expect(normalizeKenyanPhone("0110-123-456")).toBe("+254110123456");
    expect(normalizeKenyanPhone("722987654")).toBe("+254722987654");
    expect(normalizeKenyanPhone("254700112233")).toBe("+254700112233");
    expect(normalizeKenyanPhone("+254799887766")).toBe("+254799887766");
  });

  it("formats M-Pesa Daraja 2547XXXXXXXX format and masks phone", () => {
    expect(formatMpesaPhone("0712345678")).toBe("254712345678");
    expect(maskPhone("+254712345678")).toBe("+25471***678");
  });

  it("rejects invalid non-Kenyan or malformed phone numbers", () => {
    expect(isValidKenyanPhone("12345")).toBe(false);
    expect(isValidKenyanPhone("+14155551234")).toBe(false);
    expect(isValidKenyanPhone("0812345678")).toBe(false);
    expect(() => normalizeKenyanPhone("not-a-phone")).toThrow();
  });
});

describe("Queue Ticket State Machine", () => {
  it("allows valid lifecycle transitions", () => {
    expect(canTransitionTicket("waiting", "notified")).toBe(true);
    expect(canTransitionTicket("waiting", "called")).toBe(true);
    expect(canTransitionTicket("notified", "called")).toBe(true);
    expect(canTransitionTicket("called", "in_service")).toBe(true);
    expect(canTransitionTicket("in_service", "completed")).toBe(true);
    expect(canTransitionTicket("called", "skipped")).toBe(true);
    expect(canTransitionTicket("skipped", "called")).toBe(true);
  });

  it("rejects illegal and post-terminal transitions", () => {
    expect(canTransitionTicket("waiting", "completed")).toBe(false);
    expect(canTransitionTicket("completed", "called")).toBe(false);
    expect(canTransitionTicket("cancelled", "in_service")).toBe(false);
    expect(() => getTargetStatusForAction("waiting", "complete_service")).toThrow();
    expect(() => getTargetStatusForAction("waiting", "recall")).toThrow();
    expect(getTargetStatusForAction("skipped", "recall")).toBe("called");
  });
});

describe("Dynamic Waiting-Time Estimator & FIFO Allocation", () => {
  const barbers: EstimatorBarber[] = [
    {
      id: "b1",
      availabilityStatus: "busy",
      activeTicketRemainingMinutes: 15,
      qualifiedServiceIds: ["s1", "s2"],
    },
    {
      id: "b2",
      availabilityStatus: "busy",
      activeTicketRemainingMinutes: 25,
      qualifiedServiceIds: ["s1", "s2"],
    },
    {
      id: "b3",
      availabilityStatus: "on_break",
      qualifiedServiceIds: ["s1", "s2"],
    },
  ];

  const tickets: EstimatorTicket[] = [
    {
      id: "t1",
      sequenceNumber: 1,
      status: "waiting",
      serviceId: "s1",
      serviceDurationMinutes: 30,
      preferredBarberId: null,
      assignedBarberId: null,
    },
    {
      id: "t2",
      sequenceNumber: 2,
      status: "waiting",
      serviceId: "s2",
      serviceDurationMinutes: 20,
      preferredBarberId: "b1",
      assignedBarberId: null,
    },
    {
      id: "t3",
      sequenceNumber: 3,
      status: "waiting",
      serviceId: "s1",
      serviceDurationMinutes: 30,
      preferredBarberId: null,
      assignedBarberId: null,
    },
  ];

  it("calculates any-barber wait considering active remaining time and working barbers", () => {
    const res = estimateTicketWaitMinutes({
      targetTicket: tickets[2]!,
      allActiveTickets: tickets,
      barbers,
    });
    expect(res.customersAhead).toBe(2);
    expect(res.position).toBe(3);
    // avgRemaining = 20, aheadDuration = 30 + 20 = 50, pool = 2 -> ceil(70 / 2) = 35
    expect(res.estimatedWaitMinutes).toBe(35);
  });

  it("calculates preferred-barber wait using only that barber's remaining time", () => {
    const res = estimateTicketWaitMinutes({
      targetTicket: tickets[1]!,
      allActiveTickets: tickets,
      barbers,
    });
    expect(res.customersAhead).toBe(0);
    expect(res.position).toBe(1);
    expect(res.estimatedWaitMinutes).toBe(15);
  });

  it("returns 0 wait when a qualified barber is immediately available and no one is ahead", () => {
    const freeBarbers: EstimatorBarber[] = [
      { id: "b1", availabilityStatus: "available" },
    ];
    const res = estimateTicketWaitMinutes({
      targetTicket: tickets[0]!,
      allActiveTickets: [tickets[0]!],
      barbers: freeBarbers,
    });
    expect(res.estimatedWaitMinutes).toBe(0);
  });

  it("selects FIFO next eligible ticket respecting barber availability and preferences", () => {
    // Barber on break gets nothing
    expect(selectNextEligibleTicket(tickets, barbers[2]!)).toBeNull();
    // Available barber b2 gets t1 (FIFO any-barber), skipping t2 which prefers b1
    const availableB2: EstimatorBarber = { ...barbers[1]!, availabilityStatus: "available" };
    expect(selectNextEligibleTicket(tickets, availableB2)?.id).toBe("t1");
    expect(selectNextEligibleTicket([tickets[1]!, tickets[2]!], availableB2)?.id).toBe("t3");
  });
});
