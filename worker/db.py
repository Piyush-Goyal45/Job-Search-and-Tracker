import os, pathlib, re, psycopg
from psycopg import sql

def connect(schema: str = "public"):
    if not re.fullmatch(r"[a-z][a-z0-9_]{0,62}", schema):
        raise ValueError("Invalid database schema")
    pw = os.environ.get("DB_PASSWORD") or pathlib.Path.home().joinpath(".laddu/keys/SUPABASE_DB_PASSWORD").read_text().strip()
    c = psycopg.connect(host=os.environ.get("DB_HOST", "aws-1-ap-southeast-2.pooler.supabase.com"), port=6543,
                        user=os.environ.get("DB_USER", "postgres.mzmoatbowsjdqlksuztl"), password=pw, dbname="postgres",
                        connect_timeout=15, prepare_threshold=None, autocommit=False)
    target = sql.Identifier(schema)
    c.execute(sql.SQL("create schema if not exists {}").format(target))
    c.execute(sql.SQL("set search_path to {}, pg_catalog").format(target))
    return c

def norm(s: str) -> str:
    import re
    s = (s or "").lower()
    s = re.sub(r"\b(pvt|private|ltd|limited|inc|llc|llp|lp|corp|corporation|technologies|technology|solutions|software|india|co)\b\.?", " ", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()
