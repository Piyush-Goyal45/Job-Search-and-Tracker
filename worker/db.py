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


def connect(schema: str = "public"):
    if not re.fullmatch(r"[a-z][a-z0-9_]{0,62}", schema):
        raise ValueError("Invalid database schema")
    c = psycopg.connect(database_url(), connect_timeout=15, prepare_threshold=None, autocommit=False)
    target = sql.Identifier(schema)
    c.execute(sql.SQL("create schema if not exists {}").format(target))
    c.execute(sql.SQL("set search_path to {}, pg_catalog").format(target))
    return c

def norm(s: str) -> str:
    import re
    s = (s or "").lower()
    s = re.sub(r"\b(pvt|private|ltd|limited|inc|llc|llp|lp|corp|corporation|technologies|technology|solutions|software|india|co)\b\.?", " ", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()
