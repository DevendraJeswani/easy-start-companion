-- Seed: 2027 plan (Assumed), thresholds, simulated demo weekly inputs, 2025 data-check expectations. Idempotent.
insert into public.plan_event(id, name, city, start_date, end_date, marketing_budget, target_base, target_expected, target_stretch, seat_cap_per_day, forecast_recovery)
values (1, 'ZENITH ''27', 'Kolkata', '2027-03-12', '2027-03-14', 300000, 2460, 2900, 3200, 2200, 0.37)
on conflict (id) do update set name = excluded.name, city = excluded.city, start_date = excluded.start_date, end_date = excluded.end_date,
  marketing_budget = excluded.marketing_budget, target_base = excluded.target_base, target_expected = excluded.target_expected,
  target_stretch = excluded.target_stretch, seat_cap_per_day = excluded.seat_cap_per_day;

insert into public.plan_items(kind, name, description, budget, expected_added, owner, sort) values
 ('bet','College contingents','Organised college delegations; milestone-tracked.',0,500,'Partnerships lead',1),
 ('bet','Hype Engine','Paid + creator hype bursts with 72h lift tracking.',110000,330,'Marketing lead',2),
 ('bet','Commitment Engine','T-7 reconfirmation; unconfirmed seats released to the waitlist.',8000,300,'Operations lead',3),
 ('bet','Referral squads','Student referral squads with shared targets.',35000,200,'Community lead',4),
 ('bet','Road to ZENITH pilot','Online pilots that convert participants to paid passes.',15000,70,'Programming lead',5),
 ('bet','Paid social cut to retargeting','Broad paid social cut; keep retargeting only.',0,-250,'Marketing lead',6),
 ('kept','Kept 2025 channels','Channels that worked in 2025 (partners, organic, community, ambassadors).',103000,0,null,7),
 ('tools','Outreach tools','Email/CRM/outreach tooling.',15000,0,null,8),
 ('reserve','Scale-up reserve','Released at gate G3 when registrations reach 78%.',14000,0,null,9)
on conflict (name) do nothing;

insert into public.plan_gates(code, title, gate_date, threshold_pct, criteria, sort) values
 ('G1','Set-up complete','2027-01-15',null,'Campaign set-up done: tracking, owners, referral squads and contingents onboarded.',1),
 ('G2','51% registered','2027-02-12',51,'Registrations at or above the 2025 curve scaled to target (51%). Below: change the mix, consider moving reserve to the weakest bet.',2),
 ('G3','78% registered','2027-02-26',78,'78% registered. Release the ₹14K scale-up reserve.',3),
 ('G4','90% registered','2027-03-05',90,'90% registered. Prepare waitlist release.',4),
 ('G5','Final waitlist release','2027-03-10',null,'Final waitlist release; near the seat cap (2,200/day) stop selling stay passes and sell only non-stay passes.',5)
on conflict (code) do nothing;

insert into public.plan_thresholds(bet, metric, metric2, direction, scale_at, stop_at, scale2_at, stop2_at, checkpoint, scale_text, change_text, stop_text) values
 ('College contingents','Milestones on time (%)',null,'higher_better',80,50,null,null,'2nd milestone','≥80% on time: scale (add contingents)','50–79% on time: change (tighten milestones, add support)','<50% at the 2nd milestone: stop and move budget'),
 ('Hype Engine','72h lift (%)','Cost per attendee (₹)','higher_better',25,10,150,200,'After each burst','Lift ≥25% and <₹150/attendee: scale','Lift 10–25% (or cost in between): change creative/targeting','Lift <10% and >₹200/attendee: stop'),
 ('Commitment Engine','T-7 yes-replies (%)',null,'higher_better',82,76,null,null,'T-7','≥82% yes: scale','76–82% yes: change (more reminders)','<76% yes: release seats to the waitlist'),
 ('Referral squads','Projected cost per attendee (₹)',null,'lower_better',100,150,null,null,'After 3 weeks','<₹100: scale','₹100–150: change','>₹150: stop'),
 ('Road to ZENITH pilot','Paid passes per online participant (%)',null,'higher_better',25,10,null,null,'After both pilots','≥25%: scale','10–25%: change','<10%: stop')
on conflict (bet) do nothing;

-- Simulated 2027 demo inputs up to gate G2 (12 Feb 2027): 1,743 registrations = 44% of the expected-target registration goal.
insert into public.weekly_metrics(week_ending, registrations_cum, identified_cum, spend_cum, source, notes) values
 ('2027-01-15',120,300,28000,'Simulated','Demo data'),
 ('2027-01-22',380,760,52000,'Simulated','Demo data'),
 ('2027-01-29',760,1300,80000,'Simulated','Demo data'),
 ('2027-02-05',1250,1950,104000,'Simulated','Demo data'),
 ('2027-02-12',1743,2500,131000,'Simulated','Demo data: G2 at 44% vs 51% curve')
on conflict (week_ending) do nothing;

insert into public.data_check_expectations(metric, label, expected, tolerance_pct, sort) values
 ('reach','Reach (sum of reported reach)',666297,0.1,1),
 ('identified','Identified external people',3625,0,2),
 ('registered','Registered (external people)',2800,0,3),
 ('confirmed','Confirmed (latest status before event start, all person types)',2540,0,4),
 ('attended','Attended (unique admitted + verified)',2050,0,5),
 ('day1','Day 1 unique attendees',1430,0,6),
 ('day2','Day 2 unique attendees',1345,0,7),
 ('spend','Marketing spend (₹)',274000,0,8)
on conflict (metric) do nothing;
