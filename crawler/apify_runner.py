"""Apify Actor entrypoint wrapping crawler/main.py.

Reads Actor input from Apify's default Key-Value Store, configures Apify's
built-in AU Residential Proxy + heavy-asset blocker for low bandwidth, and runs
the shared PriceTracker crawler against Supabase.

Required Apify Console secret environment variables:
  SUPABASE_URL
  SUPABASE_SERVICE_ROLE_KEY
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.request
from pathlib import Path
from typing import Any, Mapping, MutableMapping, Optional
from urllib.parse import quote

# Ensure sibling `crawler/main.py` is importable regardless of working directory.
_CRAWLER_DIR = Path(__file__).resolve().parent
if str(_CRAWLER_DIR) not in sys.path:
    sys.path.insert(0, str(_CRAWLER_DIR))

import main  # noqa: E402

DEFAULT_APIFY_RETAILERS = (
    "coles,target,toymate,bunnings,chemistwarehouse,repco,autobarn,bigw"
)
DEFAULT_SKIP_OWNERS = "demo-shop,*-test"


def load_actor_input(env: Mapping[str, str] = os.environ) -> dict[str, Any]:
    """Fetch JSON input from Apify's Key-Value Store (or local storage fallback)."""
    store_id = (env.get("APIFY_DEFAULT_KEY_VALUE_STORE_ID") or "").strip()
    input_key = (env.get("APIFY_INPUT_KEY") or "INPUT").strip() or "INPUT"
    token = (env.get("APIFY_TOKEN") or "").strip()

    if store_id and env.get("APIFY_IS_AT_HOME"):
        api_base = (env.get("APIFY_API_BASE_URL") or "https://api.apify.com").rstrip("/")
        url = (
            f"{api_base}/v2/key-value-stores/{quote(store_id, safe='')}"
            f"/records/{quote(input_key, safe='')}"
        )
        headers = {"Accept": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        request = urllib.request.Request(url, headers=headers, method="GET")
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                raw = response.read().decode("utf-8").strip()
                if raw:
                    parsed = json.loads(raw)
                    if isinstance(parsed, dict):
                        return parsed
        except Exception as error:
            print(f"[APIFY] Could not load Actor input ({error}); using defaults.")
        return {}

    local_dir = (env.get("APIFY_LOCAL_STORAGE_DIR") or "").strip()
    if local_dir:
        candidate = (
            Path(local_dir) / "key_value_stores" / "default" / f"{input_key}.json"
        )
        if candidate.exists():
            try:
                parsed = json.loads(candidate.read_text(encoding="utf-8"))
                if isinstance(parsed, dict):
                    return parsed
            except Exception as error:
                print(f"[APIFY] Could not read local Actor input ({error}); using defaults.")

    return {}


def build_apify_proxy_env(
    *,
    env: Mapping[str, str],
    use_residential: bool = True,
    country: str = "AU",
) -> Optional[dict[str, str]]:
    """Build CRAWL_PROXY* variables from Apify's injected runtime proxy credentials."""
    password = (env.get("APIFY_PROXY_PASSWORD") or "").strip()
    if not password:
        return None

    host = (env.get("APIFY_PROXY_HOSTNAME") or "proxy.apify.com").strip()
    port = (env.get("APIFY_PROXY_PORT") or "8000").strip()

    raw_run_id = (env.get("ACTOR_RUN_ID") or env.get("APIFY_ACTOR_RUN_ID") or "ptrun").strip()
    session_id = re.sub(r"[^A-Za-z0-9_]", "", raw_run_id)[:32] or "ptrun"

    parts: list[str] = []
    if use_residential:
        parts.append("groups-RESIDENTIAL")
        clean_country = re.sub(r"[^A-Za-z]", "", (country or "AU")).upper()[:2]
        if len(clean_country) == 2:
            parts.append(f"country-{clean_country}")
    else:
        parts.append("auto")
    parts.append(f"session-{session_id}")

    return {
        "CRAWL_PROXY": f"http://{host}:{port}",
        "CRAWL_PROXY_USERNAME": ",".join(parts),
        "CRAWL_PROXY_PASSWORD": password,
    }


def apply_actor_config(
    actor_input: Mapping[str, Any],
    env: MutableMapping[str, str],
) -> None:
    """Translate Apify Actor input into crawler/main.py environment variables."""

    def _str_opt(key: str, default: str) -> str:
        val = actor_input.get(key)
        if val is None:
            return default
        return str(val).strip()

    def _bool_opt(key: str, default: bool) -> bool:
        val = actor_input.get(key)
        if isinstance(val, bool):
            return val
        if isinstance(val, str) and val.strip():
            return val.strip().lower() in {"1", "true", "yes"}
        return default

    def _int_opt(key: str, default: int) -> int:
        val = actor_input.get(key)
        if val is None or val == "":
            return default
        try:
            return max(0, int(val))
        except (TypeError, ValueError):
            return default

    if not env.get("CRAWL_RETAILERS"):
        retailers = _str_opt("retailers", DEFAULT_APIFY_RETAILERS)
        if retailers:
            env["CRAWL_RETAILERS"] = retailers

    if not env.get("CRAWL_PRIORITY_OWNERS"):
        priority_owners = _str_opt("priorityOwners", "")
        if priority_owners:
            env["CRAWL_PRIORITY_OWNERS"] = priority_owners

    if not env.get("CRAWL_ONLY_OWNERS"):
        only_owners = _str_opt("onlyOwners", "")
        if only_owners:
            env["CRAWL_ONLY_OWNERS"] = only_owners

    if not env.get("CRAWL_SKIP_OWNERS"):
        skip_owners = _str_opt("skipOwners", DEFAULT_SKIP_OWNERS)
        if skip_owners:
            env["CRAWL_SKIP_OWNERS"] = skip_owners

    if not env.get("CRAWL_MIN_AGE_HOURS"):
        env["CRAWL_MIN_AGE_HOURS"] = str(_int_opt("minAgeHours", 20))

    if not env.get("CRAWL_SHOP_BLOCK_LIMIT"):
        env["CRAWL_SHOP_BLOCK_LIMIT"] = str(_int_opt("shopBlockLimit", 3))

    if not env.get("CRAWL_BLOCK_HEAVY_ASSETS"):
        env["CRAWL_BLOCK_HEAVY_ASSETS"] = (
            "1" if _bool_opt("blockHeavyAssets", True) else "0"
        )

    if not env.get("CRAWL_HEADLESS"):
        env["CRAWL_HEADLESS"] = "1" if _bool_opt("headless", False) else "0"

    env.setdefault("CRAWL_BROWSER_MODE", "launch")
    env.setdefault("CRAWL_SAVE_SNAPSHOTS", "0")

    if not env.get("CRAWL_PROXY"):
        proxy_vars = build_apify_proxy_env(
            env=env,
            use_residential=_bool_opt("useResidentialProxy", True),
            country=_str_opt("proxyCountry", "AU"),
        )
        if proxy_vars:
            env.update(proxy_vars)
            print(
                f"[APIFY] Proxy configured: {proxy_vars['CRAWL_PROXY']} "
                f"({proxy_vars['CRAWL_PROXY_USERNAME']})"
            )
        else:
            print("[APIFY] APIFY_PROXY_PASSWORD not set; running without Apify proxy.")


def run_actor() -> None:
    actor_input = load_actor_input(os.environ)
    apply_actor_config(actor_input, os.environ)
    print(
        "[APIFY] Starting PriceTracker crawler "
        f"(retailers={os.environ.get('CRAWL_RETAILERS', 'all')}, "
        f"minAgeHours={os.environ.get('CRAWL_MIN_AGE_HOURS', '0')}, "
        f"blockHeavyAssets={os.environ.get('CRAWL_BLOCK_HEAVY_ASSETS', '0')})"
    )
    main.run()


if __name__ == "__main__":
    run_actor()
