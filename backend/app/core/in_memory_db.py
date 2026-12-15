"""Lightweight in-memory MongoDB-compatible fallback with optional JSON persistence."""

import json
from pathlib import Path
from typing import Any, Dict, List, Optional


class InMemoryCursor:
    def __init__(self, docs: List[Dict[str, Any]]):
        self._docs = docs

    async def to_list(self, length: int = 100) -> List[Dict[str, Any]]:
        return [dict(d) for d in self._docs[:length]]


class InMemoryDeleteResult:
    def __init__(self, deleted_count: int):
        self.deleted_count = deleted_count


class InMemoryCollection:
    def __init__(self, rows: Optional[List[Dict[str, Any]]] = None, on_change=None) -> None:
        self._rows: List[Dict[str, Any]] = rows if rows is not None else []
        self._on_change = on_change

    def _matches(self, row: Dict[str, Any], query: Dict[str, Any]) -> bool:
        for k, v in query.items():
            if isinstance(v, dict) and "$in" in v:
                if row.get(k) not in v["$in"]:
                    return False
            elif row.get(k) != v:
                return False
        return True

    def _flush(self) -> None:
        if self._on_change is not None:
            self._on_change()

    async def find_one(self, query: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        for row in self._rows:
            if self._matches(row, query):
                return dict(row)
        return None

    def find(self, query: Dict[str, Any]) -> InMemoryCursor:
        matched = [dict(r) for r in self._rows if self._matches(r, query)]
        return InMemoryCursor(matched)

    async def insert_one(self, doc: Dict[str, Any]) -> None:
        self._rows.append(dict(doc))
        self._flush()

    async def update_one(
        self,
        query: Dict[str, Any],
        update: Dict[str, Any],
        upsert: bool = False,
    ) -> None:
        for idx, row in enumerate(self._rows):
            if self._matches(row, query):
                if "$set" in update:
                    self._rows[idx] = {**row, **update["$set"]}
                self._flush()
                return
        if upsert and "$set" in update:
            self._rows.append({**query, **update["$set"]})
            self._flush()

    async def update_many(
        self,
        query: Dict[str, Any],
        update: Dict[str, Any],
    ) -> None:
        changed = False
        for idx, row in enumerate(self._rows):
            if self._matches(row, query):
                if "$set" in update:
                    self._rows[idx] = {**row, **update["$set"]}
                    changed = True
        if changed:
            self._flush()

    async def delete_one(self, query: Dict[str, Any]) -> InMemoryDeleteResult:
        for idx, row in enumerate(self._rows):
            if self._matches(row, query):
                self._rows.pop(idx)
                self._flush()
                return InMemoryDeleteResult(1)
        return InMemoryDeleteResult(0)

    async def delete_many(self, query: Dict[str, Any]) -> InMemoryDeleteResult:
        before = len(self._rows)
        self._rows = [r for r in self._rows if not self._matches(r, query)]
        if len(self._rows) != before:
            self._flush()
        return InMemoryDeleteResult(before - len(self._rows))


class InMemoryDatabase:
    def __init__(self, persist_path: Optional[Path] = None) -> None:
        self._persist_path = persist_path
        self._collections: Dict[str, InMemoryCollection] = {}
        self._load()

    def _load(self) -> None:
        if not self._persist_path or not self._persist_path.exists():
            return
        try:
            raw = json.loads(self._persist_path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                for name, rows in raw.items():
                    if isinstance(rows, list):
                        self._collections[name] = InMemoryCollection(
                            rows=rows, on_change=self._save
                        )
        except Exception:
            pass

    def _save(self) -> None:
        if not self._persist_path:
            return
        try:
            self._persist_path.parent.mkdir(parents=True, exist_ok=True)
            payload = {
                name: col._rows for name, col in self._collections.items()
            }
            self._persist_path.write_text(
                json.dumps(payload, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
        except Exception:
            pass

    def __getitem__(self, name: str) -> InMemoryCollection:
        if name not in self._collections:
            self._collections[name] = InMemoryCollection(on_change=self._save)
        return self._collections[name]
