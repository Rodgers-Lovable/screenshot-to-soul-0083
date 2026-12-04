import { describe, expect, it } from "vitest";
import { pbidsFixture } from "@/test/fixtures";
import type { BudgetEvent } from "@/lib/types";
import { quarterActivityStatus, quarterSummary, shownQuarter, type QuarterInput } from "./quarters";
import { quarterRanges } from "./workplan";

// Q1 30 Sep to 29 Dec, Q2 30 Dec to 29 Mar, Q3 30 Mar to 29 Jun, Q4 30 Jun to 29 Sep.
const year = { startDate: "2026-09-30", endDate: "2027-09-29" };
const q = (n: number) => quarterRanges(year).find((r) => r.quarter === n)!;
type R = QuarterInput["deliveries"][number];
const r = (
  activityId: string,
  status: R["status"],
  plannedDate?: string,
  actualDate?: string,
): R => ({
  activityId,
  status,
  plannedDate,
  actualDate,
});

function run(opts: {
  today: string;
  quarters?: Record<string, number[]>;
  deliveries?: R[];
  events?: BudgetEvent[];
}) {
  const fx = pbidsFixture();
  const activities = fx.activities.map((a) => ({
    id: a.id,
    quarters: opts.quarters?.[a.id] ?? [],
  }));
  return quarterSummary({
    year,
    today: opts.today,
    activities,
    deliveries: opts.deliveries ?? [],
    lines: fx.lines,
    events: opts.events ?? fx.events.map((e) => ({ ...e, status: "planned" as const })),
  });
}

describe("shownQuarter", () => {
  it("splits at 29 Dec and 30 Dec", () => {
    expect(shownQuarter(year, "2026-12-29")?.range.quarter).toBe(1);
    expect(shownQuarter(year, "2026-12-30")?.range.quarter).toBe(2);
    expect(shownQuarter(year, "2026-12-30")?.state).toBe("current");
  });
  it("shows Q1 as upcoming before the year", () => {
    expect(shownQuarter(year, "2026-09-01")).toMatchObject({ state: "upcoming" });
    expect(shownQuarter(year, "2026-09-01")?.range.quarter).toBe(1);
  });
  it("shows the last quarter as ended after the year", () => {
    const s = shownQuarter(year, "2027-10-01");
    expect(s?.state).toBe("ended");
    expect(s?.range.quarter).toBe(4);
  });
  it("has nothing for a year without dates", () => {
    expect(shownQuarter({ startDate: "", endDate: "" }, "2026-12-30")).toBeUndefined();
  });
});

describe("quarterActivityStatus", () => {
  const range = q(2);
  const s = (rounds: R[]) => quarterActivityStatus(rounds, range, year);
  it("is not started with no rounds or only planned ones", () => {
    expect(s([])).toBe("notStarted");
    expect(s([r("a", "planned", "2027-01-10")])).toBe("notStarted");
  });
  it("is done when completed in the quarter and nothing open in it", () => {
    expect(s([r("a", "completed", "2027-01-10", "2027-01-12")])).toBe("done");
    expect(
      s([r("a", "completed", "2027-01-10", "2027-01-12"), r("a", "planned", "2027-05-01")]),
    ).toBe("done");
  });
  it("is ongoing when some rounds in the quarter are still open", () => {
    expect(
      s([r("a", "completed", "2027-01-10", "2027-01-12"), r("a", "planned", "2027-02-01")]),
    ).toBe("ongoing");
  });
  it("is ongoing with any round in progress", () => {
    expect(s([r("a", "in_progress", "2027-02-01")])).toBe("ongoing");
    expect(s([r("a", "completed", "2027-01-10", "2027-01-12"), r("a", "in_progress")])).toBe(
      "ongoing",
    );
  });
  it("ignores completions outside the quarter", () => {
    expect(s([r("a", "completed", "2026-11-10", "2026-11-12")])).toBe("notStarted");
  });
  it("uses the day boundary for the actual date", () => {
    expect(s([r("a", "completed", undefined, "2026-12-29")])).toBe("notStarted");
    expect(s([r("a", "completed", undefined, "2026-12-30")])).toBe("done");
  });
});

describe("quarterSummary counts", () => {
  it("counts only activities tagged with the quarter", () => {
    const sum = run({
      today: "2027-01-15",
      quarters: { a1: [2], a2: [2, 3], a3: [2], a4: [1], a5: [2] },
      deliveries: [
        r("a1", "completed", "2027-01-10", "2027-01-12"),
        r("a2", "in_progress", "2027-01-20"),
      ],
    });
    expect(sum?.counts).toEqual({ planned: 4, done: 1, ongoing: 1, notStarted: 2 });
    expect(sum?.daysLeft).toBe(73);
  });
  it("has no days left when the quarter is not current", () => {
    expect(run({ today: "2027-10-01" })?.daysLeft).toBeUndefined();
  });
});

describe("quarterSummary spending", () => {
  const fx = pbidsFixture();
  const lineId = "l3"; // alert verification airtime: 400 x 2500 = 1,000,000 cents
  const ev = (id: string, patch: Partial<BudgetEvent>): BudgetEvent => ({
    id,
    lineId,
    sequence: 1,
    title: id,
    status: "planned",
    ...patch,
  });
  it("sums actual of done events and planned of non-cancelled events in the quarter", () => {
    expect(fx.lines.find((l) => l.id === lineId)?.unitCostCents).toBe(2500);
    const sum = run({
      today: "2027-01-15",
      events: [
        ev("done", {
          status: "done",
          plannedDate: "2027-01-05",
          actualDate: "2027-01-06",
          actualQuantity: 200,
        }),
        ev("planned", { plannedDate: "2027-02-01" }),
        ev("cancelled", { status: "cancelled", plannedDate: "2027-02-02" }),
        ev("other", { plannedDate: "2027-04-01" }),
        ev("doneOther", { status: "done", plannedDate: "2027-04-01", actualDate: "2027-04-02" }),
      ],
    });
    expect(sum?.spending).toEqual({ actualCents: 500_000, plannedCents: 2_000_000 });
  });
  it("splits quarters on the boundary date", () => {
    const events = [ev("a", { plannedDate: "2026-12-29" }), ev("b", { plannedDate: "2026-12-30" })];
    expect(run({ today: "2026-12-29", events })?.spending.plannedCents).toBe(1_000_000);
    expect(run({ today: "2026-12-30", events })?.spending.plannedCents).toBe(1_000_000);
  });
  it("counts unscheduled events and skips cancelled ones", () => {
    const sum = run({
      today: "2027-01-15",
      events: [ev("u1", {}), ev("u2", {}), ev("u3", { status: "cancelled" })],
    });
    expect(sum?.attention.unscheduled).toEqual({ count: 2, plannedCents: 2_000_000 });
  });
});

describe("quarterSummary attention", () => {
  it("flags tagged quarters that ended with no completed round in them", () => {
    const sum = run({
      today: "2027-01-15",
      quarters: { a1: [1], a2: [1, 2], a3: [1] },
      deliveries: [
        r("a1", "completed", "2026-11-01", "2026-11-02"),
        r("a3", "completed", "2027-01-05", "2027-01-05"),
      ],
    });
    expect(sum?.attention.behind).toEqual([
      { activityId: "a2", quarters: [1] },
      { activityId: "a3", quarters: [1] },
    ]);
  });
  it("does not flag the quarter that is still running or ahead", () => {
    const sum = run({ today: "2026-12-29", quarters: { a1: [1, 2] } });
    expect(sum?.attention.behind).toEqual([]);
    expect(run({ today: "2026-12-30", quarters: { a1: [1] } })?.attention.behind).toHaveLength(1);
  });
  it("lists completed rounds in untagged quarters as off plan", () => {
    const sum = run({
      today: "2027-04-10",
      quarters: { a1: [2], a2: [2], a3: [] },
      deliveries: [
        r("a1", "completed", undefined, "2027-04-01"),
        r("a2", "completed", undefined, "2027-01-01"),
        r("a3", "completed", undefined, "2027-04-01"),
        r("a1", "planned", undefined, "2027-07-01"),
      ],
    });
    expect(sum?.attention.offPlan).toEqual([{ activityId: "a1", quarters: [3] }]);
  });
  it("finds next-quarter activities with no round planned in it", () => {
    const sum = run({
      today: "2027-01-15",
      quarters: { a1: [3], a2: [3], a3: [3], a4: [2] },
      deliveries: [r("a1", "planned", "2027-04-10"), r("a2", "planned", "2027-02-10")],
    });
    expect(sum?.attention.nextQuarter).toBe(3);
    expect(sum?.attention.nextNotReady).toEqual(["a2", "a3"]);
  });
  it("has no next quarter in Q4", () => {
    const sum = run({ today: "2027-07-10", quarters: { a1: [4] } });
    expect(sum?.attention.nextQuarter).toBeUndefined();
    expect(sum?.attention.nextNotReady).toEqual([]);
  });
  it("counts activities with no quarters", () => {
    expect(run({ today: "2027-01-15", quarters: { a1: [2] } })?.attention.noQuarters).toBe(6);
  });
  it("works for a year that has ended", () => {
    const sum = run({
      today: "2027-12-01",
      quarters: { a1: [4], a2: [4] },
      deliveries: [r("a1", "completed", undefined, "2027-08-01")],
    });
    expect(sum?.state).toBe("ended");
    expect(sum?.counts).toMatchObject({ planned: 2, done: 1, notStarted: 1 });
    expect(sum?.attention.behind).toEqual([{ activityId: "a2", quarters: [4] }]);
  });
});
