import os, pathlib, psycopg

def connect(schema: str = "public"):
    pw = os.environ.get("DB_PASSWORD") or pathlib.Path.home().joinpath(".laddu/keys/SUPABASE_DB_PASSWORD").read_text().strip()
    c = psycopg.connect(host=os.environ.get("DB_HOST", "aws-1-ap-southeast-2.pooler.supabase.com"), port=6543,
                        user=os.environ.get("DB_USER", "postgres.mzmoatbowsjdqlksuztl"), password=pw, dbname="postgres",
                        connect_timeout=15, prepare_threshold=None, autocommit=False)
    c.execute(f'create schema if not exists "{schema}"'); c.execute(f'set search_path to "{schema}", public')
    return c

def norm(s: str) -> str:
    import re
    s = (s or "").lower()
    s = re.sub(r"\b(pvt|private|ltd|limited|inc|llc|llp|lp|corp|corporation|technologies|technology|solutions|software|india|co)\b\.?", " ", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()
