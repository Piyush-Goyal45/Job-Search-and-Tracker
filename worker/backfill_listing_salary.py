"""Backfill exact listing salary by LinkedIn posting ID. Dry-run unless --apply."""
import pathlib, sqlite3, sys
from db import connect
from listing_salary import listing_salary

db = pathlib.Path.home() / "workspace/linkedin_market_intel/data/03_aligned/market_intel.db"
with sqlite3.connect(f"file:{db}?mode=ro", uri=True) as src, connect("public") as dst:
    matches = []
    for job_id, external, company in dst.execute("""select j.id, j.external_id, c.name from jobs j
        join companies c on c.id=j.company_id where j.platform='LinkedIn' and j.salary_text is null and j.external_id is not null"""):
        raw = src.execute("select base_salary,url from jobs where job_posting_id=?", (external,)).fetchone()
        salary, link = listing_salary(*raw) if raw else (None, None)
        if salary:
            matches.append((salary, link, job_id))
            print(company, salary)
    if "--apply" in sys.argv:
        with dst.cursor() as cur:
            cur.executemany("update jobs set salary_text=%s,salary_source_url=%s where id=%s and salary_text is null",matches)
    print(f"{len(matches)} jobs with a salary in the source listing")
