"""Prints a short Slack-ready summary of what needs attention today. Usage: python daily_summary.py [public|test]
Prints NOTHING (empty) when there is nothing to act on."""
import sys
from db import connect

schema = sys.argv[1] if len(sys.argv) > 1 else "public"
URL = "https://company-records-opal.vercel.app"
c = connect(schema)
today = "(now() at time zone 'Asia/Kolkata')::date"
due = c.execute(f"""select c.name, j.title, j.follow_up_at, j.stage from jobs j join companies c on c.id=j.company_id
  where not archived and follow_up_at <= {today} and stage not in ('offer','rejected','ghosted') order by follow_up_at""").fetchall()
mail = c.execute("""select coalesce(c.name,'(not linked)'), e.subject, coalesce(e.summary,''), coalesce(e.due_text,'') from emails e left join jobs j on j.id=e.job_id
  left join companies c on c.id=j.company_id where e.category='action' and e.done_at is null order by e.received_at desc limit 10""").fetchall()
stale = c.execute(f"""select c.name, j.title, j.applied_at::date from jobs j join companies c on c.id=j.company_id
  where not archived and stage='applied' and applied_at < now() - interval '10 days'
  and not exists (select 1 from emails e where e.job_id=j.id and e.received_at > j.applied_at + interval '1 day') order by applied_at limit 10""").fetchall()
ready = c.execute("select count(*) from jobs where not archived and stage='ready'").fetchone()[0]
counts = dict(c.execute("select stage, count(*) from jobs where not archived group by stage").fetchall())

lines = []
if due:
    lines.append(f"*⏰ Follow-ups due ({len(due)})*")
    lines += [f"• {n}: {t} (due {d:%d %b}, {s})" for n, t, d, s in due[:10]]
if mail:
    lines.append(f"*📬 Emails that need your action ({len(mail)})*")
    lines += [f"• {n}: {summ or s}" + (f" _(due {due})_" if due else "") for n, s, summ, due in mail]
if stale:
    lines.append(f"*👻 No reply for 10+ days ({len(stale)})*: consider following up or marking Ghosted")
    lines += [f"• {n}: {t} (applied {d:%d %b})" for n, t, d in stale]
if ready:
    lines.append(f"*🚀 {ready} job{'s' if ready != 1 else ''} ready to apply* (resume attached)")
if lines:
    pipe = " · ".join(f"{k} {counts.get(k, 0)}" for k in ["applied", "screening", "interview", "offer"] if counts.get(k))
    print("\n".join(lines + ([f"Pipeline: {pipe}"] if pipe else []) + [f"<{URL}|Open dashboard>"]))
