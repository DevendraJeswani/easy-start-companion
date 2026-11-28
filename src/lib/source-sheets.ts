/** Excel sheet → database table, with the columns each sheet must contain (from the field guide). */
export const SOURCE_SHEETS = [
  { sheet: "Read me", table: "src_readme", required: ["topic", "description"] },
  { sheet: "Field guide", table: "src_field_guide", required: ["source_table", "field", "data_type", "meaning"] },
  { sheet: "Event", table: "src_event", required: ["event_name", "event_starts_at", "event_ends_at", "history_start", "history_end"] },
  { sheet: "Targets", table: "src_targets", required: ["effective_at", "registration_goal", "unique_external_visitors_goal", "marketing_budget_inr"] },
  { sheet: "Campaigns", table: "src_campaigns", required: ["campaign_id", "campaign_name", "owner_id", "owner_name"] },
  { sheet: "Daily Marketing", table: "src_daily_marketing", required: ["activity_id", "activity_date", "campaign_id", "reported_reach", "marketing_spend_inr"] },
  { sheet: "People", table: "src_people", required: ["person_id", "person_type", "first_seen_at", "first_campaign_id"] },
  { sheet: "Interest and Engagement", table: "src_engagement", required: ["interaction_id", "person_id", "campaign_id", "event_type", "occurred_at"] },
  { sheet: "Registrations", table: "src_registrations", required: ["registration_id", "person_id", "campaign_id", "registered_at"] },
  { sheet: "Registration History", table: "src_registration_history", required: ["history_id", "registration_id", "status", "effective_at"] },
  { sheet: "Check-ins", table: "src_checkins", required: ["event_id", "person_id", "registration_id", "result", "verification", "occurred_at"] },
] as const;

export type SourceTable = (typeof SOURCE_SHEETS)[number]["table"];

export const normalizeHeader = (h: string) =>
  h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Excel dates arrive as local Date objects; keep them as naive IST text (YYYY-MM-DDTHH:mm:ss). */
export function cellToText(input: unknown): string | number | boolean | null {
  const v = input;
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) {
    const d = new Date(Math.round(v.getTime() / 1000) * 1000);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }
  if (typeof v === "number" || typeof v === "boolean") return v;
  return String(v);
}
