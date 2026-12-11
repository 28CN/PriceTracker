"""Shared paused-shops config reader for the Python crawler."""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Iterable, Optional
from urllib.parse import urlparse

PAUSED_SHOPS_PATH = Path(__file__).resolve().parent.parent / "paused-shops.json"


def normalise_shop_key(value: str) -> str:
    """Normalise shop names and keys case-insensitively (e.g. 'Big W' / 'BigW' -> 'bigw')."""
    text = re.sub(r"^the\s+", "", (value or "").strip().lower())
    return re.sub(r"[^a-z0-9]+", "", text)


def include_paused_env() -> bool:
    """Return True when CRAWL_INCLUDE_PAUSED=1 overrides the paused-shops list."""
    return os.getenv("CRAWL_INCLUDE_PAUSED", "").strip().lower() in {"1", "true"}


def load_paused_shops(path: Path = PAUSED_SHOPS_PATH) -> list[str]:
    """Return canonical paused shop keys in order from paused-shops.json."""
    if not path.exists():
        return []
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    entries = raw.get("paused") if isinstance(raw, dict) else None
    if not isinstance(entries, list):
        return []
    keys: list[str] = []
    seen: set[str] = set()
    for entry in entries:
        shop = entry.get("shop") if isinstance(entry, dict) else entry
        if not isinstance(shop, str):
            continue
        key = normalise_shop_key(shop)
        if key and key not in seen:
            seen.add(key)
            keys.append(key)
    return keys


def _url_shop_keys(url: str) -> set[str]:
    if not url:
        return set()
    try:
        hostname = (urlparse(url).hostname or "").lower().removeprefix("www.")
    except ValueError:
        return set()
    if not hostname:
        return set()
    parts = [p for p in hostname.split(".") if p]
    labels = parts[:-1] if len(parts) > 1 else parts
    return {normalise_shop_key(part) for part in labels if part}


def is_shop_paused(
    retailer: str = "",
    url: str = "",
    *,
    paused: Optional[Iterable[str]] = None,
) -> bool:
    """True when a retailer name or product URL belongs to a paused shop."""
    if paused is None:
        if include_paused_env():
            return False
        paused_keys = set(load_paused_shops())
    else:
        paused_keys = {normalise_shop_key(str(item)) for item in paused if str(item).strip()}

    if not paused_keys:
        return False

    if retailer and normalise_shop_key(retailer) in paused_keys:
        return True

    if url and (_url_shop_keys(url) & paused_keys):
        return True

    return False
