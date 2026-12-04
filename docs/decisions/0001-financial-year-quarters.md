# 0001: Financial-year quarters

Date: 4 December 2026. Status: accepted.

## Context

Teams plan activities by quarter and want to see when work slips. A workplan year has its own start and end dates. They default to 30 September to 29 September, but they can be edited and the year can be any length.

## Decision

- Quarters are worked out from the year's dates. There is no quarters table.
- Q1 starts on the year start. Each next quarter starts 3 calendar months after the one before, counted from the year start so month ends do not drift. Each quarter ends the day before the next one starts.
- Q4 always ends on the year end. A longer year stretches Q4 and a shorter one shrinks it. A quarter that would start after the year end does not exist.
- We use real dates, not `periodMonths`, because that treats a 30 September start as October.
- An activity stores its planned quarters in `activities.quarters` (`smallint[]`, values 1 to 4, no repeats). Empty means no plan. `create_workplan_year` copies them with the activity.
- A delivery or spending record is not tagged. Its quarter is worked out from its actual date, or its planned date when there is no actual one.
- An item is off plan only when the activity has at least one planned quarter and the item's quarter is not one of them. Dates outside the year are not flagged.

## Dashboard rules

- The dashboard shows the quarter that holds today. When today is outside the year it shows Q4 marked "ended" (year over) or Q1 marked "starts <date>" (year not started).
- Activity status in a quarter, for activities tagged with it: done when a round is completed with an actual date in the quarter, no round dated in the quarter is still open (actual date, else planned date) and none is in progress. Ongoing when any round is in progress or some, not all, are completed in the quarter. Not started is the rest, including activities with no rounds.
- The status links open Activities with the same quarter and the matching status. That status is the whole activity's status, so counts and list can differ a little.
- Spending: spent is the actual cost of done records with an actual date in the quarter. Planned is the planned cost of records that are not cancelled with a planned date in the quarter. Both use the existing cost maths in `calc.ts`.
- Behind plan: a tagged quarter that has ended with no completed round whose actual date is in it.
- Off plan: a completed round whose actual date is in a quarter the activity is not tagged for.
- Next quarter not ready: tagged for the next quarter with no round dated in it (actual, else planned). Q4 has no next quarter.
- Data gaps: activities with no quarters, and records that are not cancelled with no planned and no actual date, with their planned total.
- All of this is the pure `quarterSummary` in `src/lib/quarters.ts`. Today is passed in.

## Consequences

- Changing a year's dates moves every quarter with it. No data needs migrating.
- The rules live in pure code in `src/lib/workplan.ts`, with tests.
- The Spending quarter filter matches the actual date, or the planned date, in the same way the month filter does.
