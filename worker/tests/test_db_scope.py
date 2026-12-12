"""Transaction-pooler safety for worker/db.py (uses a dedicated test schema; never touches public data)."""
import pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from db import connect

c = connect("test_worker_scope")
try:
    seen = []
    for _ in range(3):
        seen.append(c.execute("select current_schema()").fetchone()[0]); c.commit()
    c.execute("set local search_path to public")
    assert c.execute("select current_schema()").fetchone()[0] == "public"
    c.commit()
    seen.append(c.execute("select current_schema()").fetchone()[0]); c.rollback()
    assert seen == ["test_worker_scope"] * 4, seen
    print("PASS worker connection pinned to its schema in every transaction")
finally:
    c.close()
