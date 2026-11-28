import { describe, expect, it } from "vitest";
import { prioritise } from "@/lib/analysis";

describe("prioritise", () => {
  it("scales cheap reliable campaigns", () => expect(prioritise({ cost_per_attendee: 81, show_up_registered_pct: 86 }, 134).priority).toBe("scale"));
  it("fixes reliable but costly ones", () => expect(prioritise({ cost_per_attendee: 200, show_up_registered_pct: 80 }, 134).priority).toBe("fix"));
  it("retargets costly unreliable ones", () => expect(prioritise({ cost_per_attendee: 274, show_up_registered_pct: 50 }, 134).priority).toBe("retarget"));
  it("watches when data is missing", () => expect(prioritise({ cost_per_attendee: null, show_up_registered_pct: null }, 134).priority).toBe("watch"));
});
