"""SQLite storage. Answers are kept raw, so grading can be fixed without new calls."""

import sqlite3
import time

SCHEMA = """
CREATE TABLE IF NOT EXISTS experiments (
  id TEXT PRIMARY KEY, created_at REAL NOT NULL, definition TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS calls (
  experiment_id TEXT NOT NULL REFERENCES experiments(id),
  base_url TEXT NOT NULL,
  model TEXT NOT NULL,
  task_id TEXT NOT NULL,
  version TEXT NOT NULL CHECK (version IN ('A', 'B')),
  repetition INTEGER NOT NULL,
  -- 'error' = the provider failed; it is retried and never graded
  status TEXT NOT NULL CHECK (status IN ('answer', 'error')),
  started_at REAL NOT NULL,
  seconds REAL NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  request TEXT NOT NULL,
  response TEXT NOT NULL,
  PRIMARY KEY (experiment_id, base_url, model, task_id, version, repetition)
);
-- An Ollama name like "qwen3:8b" can point to new weights later; the digest cannot.
CREATE TABLE IF NOT EXISTS digests (
  experiment_id TEXT NOT NULL REFERENCES experiments(id),
  base_url TEXT NOT NULL,
  model TEXT NOT NULL,
  digest TEXT NOT NULL,
  details TEXT NOT NULL,
  PRIMARY KEY (experiment_id, base_url, model, digest)
);
"""


def connect(path: str) -> sqlite3.Connection:
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.executescript(SCHEMA)
    return db


def save_experiment(db, exp) -> None:
    with db:
        db.execute(
            "INSERT OR IGNORE INTO experiments VALUES (?, ?, ?)",
            (exp.id, time.time(), exp.definition),
        )


def save_digest(db, exp, model, digest, details) -> None:
    with db:
        db.execute(
            "INSERT OR IGNORE INTO digests VALUES (?, ?, ?, ?, ?)",
            (exp.id, model.base_url, model.id, digest, details),
        )


def save_call(db, **row) -> None:
    columns, marks = ", ".join(row), ", ".join("?" * len(row))
    with db:
        db.execute(f"INSERT OR REPLACE INTO calls ({columns}) VALUES ({marks})", (*row.values(),))


def load_calls(db, experiment_id, model) -> list[sqlite3.Row]:
    return db.execute(
        "SELECT * FROM calls WHERE experiment_id = ? AND base_url = ? AND model = ?"
        " ORDER BY repetition",
        (experiment_id, model.base_url, model.id),
    ).fetchall()


def usage_since(db, model, since) -> list[tuple[float, int]]:
    """(when, tokens) of each recent call, from any experiment: provider limits are shared."""
    return [
        tuple(r)
        for r in db.execute(
            "SELECT started_at, COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0) FROM calls"
            " WHERE base_url = ? AND model = ? AND started_at > ? ORDER BY started_at",
            (model.base_url, model.id, since),
        )
    ]
