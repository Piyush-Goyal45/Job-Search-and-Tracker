"""Read-only Gmail → Company Records sync. Usage: python gmail_sync.py [public|test] [--days N]
Never modifies the mailbox (EXAMINE / BODY.PEEK). Idempotent by Gmail message id."""
import imaplib, email, os, sys, json, pathlib, re, datetime
from email.header import decode_header, make_header
from email.utils import parsedate_to_datetime, parseaddr
from db import connect
from gmail_rules import PROMO, classify, is_alert, is_person_sender, keep_unmatched, match_company, next_stage

ADDR = os.environ["GMAIL_ADDRESS"]  # the inbox to sync (set in the environment, not in code)
schema = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("--") else "public"
days = int(sys.argv[sys.argv.index("--days") + 1]) if "--days" in sys.argv else None

def h(v):
    try: return str(make_header(decode_header(v or "")))
    except Exception: return v or ""

def body_text(msg):
    parts = msg.walk() if msg.is_multipart() else [msg]
    html = ""
    for p in parts:
        ct = p.get_content_type()
        if ct == "text/plain" and not p.get_filename():
            try: return p.get_payload(decode=True).decode(p.get_content_charset() or "utf-8", "replace")
            except Exception: pass
        if ct == "text/html" and not html:
            try: html = p.get_payload(decode=True).decode(p.get_content_charset() or "utf-8", "replace")
            except Exception: pass
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html))

def main():
    c = connect(schema)
    last = c.execute("select value from meta where key='gmail_last_sync'").fetchone()
    since = (datetime.date.today() - datetime.timedelta(days=days or (3 if last else 21)))
    companies = [(str(r[0]), r[1]) for r in c.execute("select id, name from companies")]
    jobs_by_company = {}
    for jid, cid, stage in c.execute("select id, company_id, stage from jobs where not archived order by created_at"):
        jobs_by_company.setdefault(str(cid), []).append((str(jid), stage))
    pw = pathlib.Path.home().joinpath(".laddu/keys/GMAIL_APP_PASSWORD").read_text().strip().replace(" ", "")
    M = imaplib.IMAP4_SSL("imap.gmail.com", timeout=60); M.login(ADDR, pw)
    M.select("INBOX", readonly=True)
    q = f'X-GM-RAW "after:{since:%Y/%m/%d} -category:promotions -category:social"'
    typ, data = M.search(None, q)
    ids = data[0].split()
    stats = {"scanned": len(ids), "inserted": 0, "matched": 0, "unmatched_jobmail": 0, "stage_changes": []}
    for i in ids:
        typ, d = M.fetch(i, "(X-GM-MSGID BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)] BODY.PEEK[TEXT]<0.6000>)")
        parts = [x for x in d if isinstance(x, tuple)]
        meta_line = " ".join(x[0].decode(errors="replace") for x in parts)
        gid = re.search(r"X-GM-MSGID (\d+)", meta_line).group(1)
        hdr_bytes = next((x[1] for x in parts if b"HEADER" in x[0]), b"")
        raw_text = next((x[1] for x in parts if b"TEXT" in x[0] and b"HEADER" not in x[0]), b"")
        if c.execute("select 1 from emails where gmail_msgid=%s", (gid,)).fetchone():
            continue
        hdr = email.message_from_bytes(hdr_bytes)
        sender = parseaddr(h(hdr.get("From")))[1]; subject = h(hdr.get("Subject"))
        try: when = parsedate_to_datetime(hdr.get("Date"))
        except Exception: when = None
        txt = raw_text.decode("utf-8", "replace")
        if "<html" in txt.lower() or "</div>" in txt.lower(): txt = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", txt))
        txt = re.sub(r"=\r?\n", "", txt)
        if is_alert(sender, subject):
            continue
        kind = classify(subject, txt)
        cid = match_company(companies, sender, subject, txt)
        if kind == "other" and (not cid or not is_person_sender(sender)):
            continue
        if not cid and not keep_unmatched(subject, kind):
            continue
        if cid and PROMO.search(subject):
            continue
        job = None
        if cid and jobs_by_company.get(cid):
            job = jobs_by_company[cid][-1]
        snippet = re.sub(r"\s+", " ", txt)[:280].strip()
        c.execute("""insert into emails (gmail_msgid, job_id, from_addr, subject, snippet, received_at, kind, needs_review)
                     values (%s,%s,%s,%s,%s,%s,%s,true) on conflict (gmail_msgid) do nothing""",
                  (gid, job[0] if job else None, sender, subject[:500], snippet, when, kind))
        stats["inserted"] += 1
        if job:
            stats["matched"] += 1
            c.execute("insert into events (job_id, actor, type, detail) values (%s,'gmail','email',%s)", (job[0], json.dumps({"subject": subject[:200], "kind": kind})))
            ns = next_stage(job[1], kind)
            if ns:
                c.execute("""update jobs set stage=%s, updated_at=now(), applied_at=coalesce(applied_at, case when %s in ('applied','screening','interview') then %s else null end)
                             where id=%s""", (ns, ns, when, job[0]))
                c.execute("insert into events (job_id, actor, type, detail) values (%s,'gmail','stage',%s)", (job[0], json.dumps({"from": job[1], "to": ns})))
                stats["stage_changes"].append(f"{dict(companies)[cid]}: {job[1]} → {ns} ({kind})")
                jobs_by_company[cid][-1] = (job[0], ns)
        else:
            stats["unmatched_jobmail"] += 1
    c.execute("""insert into meta(key,value,updated_at) values ('gmail_last_sync', %s, now())
                 on conflict (key) do update set value=excluded.value, updated_at=now()""", (datetime.datetime.now(datetime.timezone.utc).isoformat(),))
    c.commit(); M.logout()
    print(json.dumps(stats, ensure_ascii=False))

if __name__ == "__main__":
    main()
