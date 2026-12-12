import os
from pathlib import Path
import re

import psycopg
from psycopg import sql


def database_url() -> str:
    url = os.environ.get("DATABASE_URL")
    if url:
        return url

    local_env = Path(__file__).resolve().parents[1] / ".env.local"
    if local_env.is_file():
        for line in local_env.read_text().splitlines():
            key, _, value = line.partition("=")
            if key.strip() == "DATABASE_URL":
                url = value.strip().strip('"').strip("'")
                if url:
                    return url
                break
    raise RuntimeError("Set DATABASE_URL in the environment or .env.local")


class ScopedConnection(psycopg.Connection):
    """The Supabase transaction pooler (port 6543) can hand each transaction a different server session, so a
    session-level SET search_path is not reliable: a later transaction could resolve unqualified tables in public.
    Every new transaction therefore pins its schema with a transaction-local set_config first (12 Dec 2026)."""
    cr_schema: str | None = None

    def cursor(self, *args, **kw):
        # Connection.execute() goes through cursor(), so this covers both. Pin before the transaction's first statement.
        if self.cr_schema and not self.autocommit and self.info.transaction_status == psycopg.pq.TransactionStatus.IDLE:
            with super().cursor() as pin:
                pin.execute("select set_config('search_path', %s, true)", (f"{self.cr_schema},pg_catalog",))
        return super().cursor(*args, **kw)


def connect(schema: str = "public"):
    if not re.fullmatch(r"[a-z][a-z0-9_]{0,62}", schema):
        raise ValueError("Invalid database schema")
    c = ScopedConnection.connect(database_url(), connect_timeout=15, prepare_threshold=None, autocommit=False)
    target = sql.Identifier(schema)
    c.cr_schema = schema   # pinned per transaction; no session-level SET that a pooled server session could leak to other clients
    c.execute(sql.SQL("create schema if not exists {}").format(target))
    return c

def norm(s: str) -> str:
    import re
    s = (s or "").lower()
    s = re.sub(r"\b(pvt|private|ltd|limited|inc|llc|llp|lp|corp|corporation|technologies|technology|solutions|software|india|co)\b\.?", " ", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()
