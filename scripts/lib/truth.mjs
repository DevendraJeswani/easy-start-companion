// Independent computation of every 2025 metric straight from the xlsx rows (no SQL). Used to verify the SQL layer and
// to compute expected answers for the copilot evaluation set. Definitions mirror supabase/migrations/*_metrics_layer.sql.
const dedupe = (rows, k) => { const m = new Map(); for (const r of rows) if (!m.has(r[k])) m.set(r[k], r); return [...m.values()]; };
const dayDiff = (a, b) => Math.round((Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 864e5);
const r1 = (x) => Math.round(x * 10) / 10;

export function computeTruth(R) {
  const ev = R.src_event[0];
  const start = ev.event_starts_at, startDate = start.slice(0, 10);
  const people = dedupe(R.src_people, "person_id");
  const ptype = new Map(people.map((p) => [p.person_id, p.person_type]));
  const isExt = (id) => ptype.get(id) === "external";
  const mk = dedupe(R.src_daily_marketing, "activity_id");
  const regs = dedupe(R.src_registrations, "registration_id");
  const hist = dedupe(R.src_registration_history, "history_id");
  const eng = dedupe(R.src_engagement, "interaction_id");
  const camps = R.src_campaigns;
  const chk = dedupe(R.src_checkins, "event_id")
    .filter((c) => c.result === "admitted" && c.verification === "verified" && isExt(c.person_id))
    .map((c) => ({ ...c, day: dayDiff(c.occurred_at, startDate) + 1 }));

  // latest status per registration before event start
  const latest = new Map();
  for (const h of hist) {
    if (h.effective_at > start) continue;
    const c = latest.get(h.registration_id);
    if (!c || h.effective_at > c.effective_at || (h.effective_at === c.effective_at && h.history_id > c.history_id)) latest.set(h.registration_id, h);
  }
  const regById = new Map(regs.map((r) => [r.registration_id, r]));
  const confRegs = [...latest.values()]
    .filter((h) => h.status === "confirmed" && regById.has(h.registration_id) && ptype.has(regById.get(h.registration_id).person_id))
    .map((h) => regById.get(h.registration_id));

  const attPeople = new Set(chk.map((c) => c.person_id));
  const regExt = regs.filter((r) => isExt(r.person_id));
  const regPeople = new Set(regExt.map((r) => r.person_id));
  const anyReg = new Set(regs.map((r) => r.person_id));
  const confPeopleAll = new Set(confRegs.map((r) => r.person_id));
  const byDay = (d) => new Set(chk.filter((c) => c.day === d).map((c) => c.person_id));
  const d1 = byDay(1), d2 = byDay(2);
  const summary = {
    reach: mk.reduce((a, r) => a + (r.reported_reach ?? 0), 0),
    spend: mk.reduce((a, r) => a + (r.marketing_spend_inr ?? 0), 0),
    identified: people.filter((p) => p.person_type === "external").length,
    registered: regPeople.size,
    confirmed: confRegs.length,
    confirmed_external: confRegs.filter((r) => isExt(r.person_id)).length,
    confirmed_attended: [...attPeople].filter((p) => confPeopleAll.has(p)).length,
    attended: attPeople.size, day1: d1.size, day2: d2.size,
    both_days: [...d1].filter((p) => d2.has(p)).length,
    walk_ins: [...attPeople].filter((p) => !anyReg.has(p)).length,
  };
  summary.show_up_pct = r1((100 * summary.confirmed_attended) / summary.confirmed);
  summary.cost_per_attendee = Math.round(summary.spend / summary.attended);

  // pace: share of final registrants registered BEFORE (event start date - N days)
  const first = new Map();
  for (const r of regExt) { const d = r.registered_at.slice(0, 10); if (!first.has(r.person_id) || d < first.get(r.person_id)) first.set(r.person_id, d); }
  const pace = {};
  for (const n of [45, 30, 21, 14, 7, 3, 0]) pace[n] = r1((100 * [...first.values()].filter((d) => dayDiff(startDate, d) > n).length) / first.size);

  // engagement buckets on REGISTERED base
  const cnt = new Map();
  for (const e of eng) if (e.occurred_at <= start && regPeople.has(e.person_id)) cnt.set(e.person_id, (cnt.get(e.person_id) ?? 0) + 1);
  const bucketOf = (n) => (n === 0 ? "0 actions" : n <= 2 ? "1–2 actions" : n <= 4 ? "3–4 actions" : "5+ actions");
  const bk = {};
  for (const p of regPeople) {
    const b = bucketOf(cnt.get(p) ?? 0);
    bk[b] ??= { registered: 0, attended: 0 };
    bk[b].registered++;
    if (attPeople.has(p)) bk[b].attended++;
  }
  for (const b of Object.values(bk)) b.show_up_pct = r1((100 * b.attended) / b.registered);

  // spend timing
  const before = mk.filter((r) => dayDiff(startDate, r.activity_date) > 30).reduce((a, r) => a + r.marketing_spend_inr, 0);
  const spend_before_t30_pct = r1((100 * before) / summary.spend);

  // campaigns
  const campaigns = camps.map((c) => {
    const id = c.campaign_id;
    const m = mk.filter((r) => r.campaign_id === id);
    const spend = m.reduce((a, r) => a + r.marketing_spend_inr, 0);
    const reach = m.reduce((a, r) => a + r.reported_reach, 0);
    const identified = people.filter((p) => p.person_type === "external" && p.first_campaign_id === id).length;
    const registered = new Set(regExt.filter((r) => r.campaign_id === id).map((r) => r.person_id)).size;
    const confirmed = confRegs.filter((r) => r.campaign_id === id).length;
    const attended = new Set(chk.filter((x) => x.campaign_id === id).map((x) => x.person_id)).size;
    const confIds = new Set(confRegs.filter((r) => r.campaign_id === id).map((r) => r.person_id));
    const confirmed_attended = [...attPeople].filter((p) => confIds.has(p)).length;
    return {
      campaign_id: id, name: c.campaign_name, channel: c.channel, spend, reach, identified, registered, confirmed, attended, confirmed_attended,
      cost_per_attendee: Math.round(spend / attended),
      show_up_registered_pct: r1((100 * attended) / registered),
      show_up_confirmed_pct: r1((100 * confirmed_attended) / confirmed),
    };
  });
  const grp = (pred) => {
    const g = campaigns.filter(pred);
    const s = (k) => g.reduce((a, c) => a + c[k], 0);
    return {
      spend: s("spend"), registered: s("registered"), confirmed: s("confirmed"), attended: s("attended"),
      cost_per_attendee: Math.round(s("spend") / s("attended")),
      show_up_registered_pct: r1((100 * s("attended")) / s("registered")),
      show_up_confirmed_pct: r1((100 * s("confirmed_attended")) / s("confirmed")),
      range: [Math.min(...g.map((c) => c.show_up_registered_pct)), Math.max(...g.map((c) => c.show_up_registered_pct))],
    };
  };
  const groups = {
    paid: grp((c) => ["paid_social", "creators"].includes(c.channel)),
    partner: grp((c) => !["paid_social", "creators"].includes(c.channel)),
  };

  // funnel
  const stages = ["reach", "identified", "registered", "confirmed", "confirmed_attended"].map((k) => summary[k]);
  const steps = ["identified→registered", "registered→confirmed", "confirmed→attended (no-show)"].map((n, i) => ({ step: n, drop_pct: r1(100 - (100 * stages[i + 2]) / stages[i + 1]) }));
  const biggest_leak = steps.reduce((a, b) => (b.drop_pct > a.drop_pct ? b : a));

  // 2027 pace demo (G2: 12 Feb 2027, 1,743 simulated registrations, deck curve 51%, plan targets)
  const ratio = summary.attended / summary.registered;
  const plan = { base: 2460, expected: 2900, stretch: 3200, recovery: 0.37, g2_regs: 1743, g2_curve: 51 };
  const run = (plan.g2_regs / (plan.g2_curve / 100)) * ratio;
  const pace2027 = {
    actual_pct: r1((100 * plan.g2_regs) / (plan.expected / ratio)), run_rate: Math.round(run),
    forecast: Math.round(run + plan.recovery * Math.max(0, plan.expected - run)),
    base_line: Math.round((plan.base / ratio) * 0.51), stretch_line: Math.round((plan.stretch / ratio) * 0.51),
  };
  pace2027.verdict = plan.g2_regs >= (plan.stretch / ratio) * 0.51 ? "scale" : plan.g2_regs >= (plan.base / ratio) * 0.51 ? "change" : "release_reserve_and_local_push";

  return { summary, pace, engagement: bk, spend_before_t30_pct, campaigns, groups, steps, biggest_leak, pace2027, ratio };
}

/** 2027 pace for a given simulated registration count at a gate with deck curve share (used by changed-data evals). */
export function pace2027For(ratio, regs, curvePct = 51, plan = { base: 2460, expected: 2900, stretch: 3200, recovery: 0.37 }) {
  const run = (regs / (curvePct / 100)) * ratio;
  const forecast = Math.round(run + plan.recovery * Math.max(0, plan.expected - run));
  const c = curvePct / 100;
  const verdict = regs >= (plan.stretch / ratio) * c ? "scale" : regs >= (plan.base / ratio) * c ? "change" : "release_reserve_and_local_push";
  return { actual_pct: r1((100 * regs) / (plan.expected / ratio)), run_rate: Math.round(run), forecast, verdict };
}
