"""Pure helpers for crawl reliability: back-off, time budget and per-shop health.

Nothing here talks to a browser, the network or the database, so it is easy to
test. crawler/main.py wires these helpers into the crawl loop.
"""

from __future__ import annotations

import os
import random
from typing import Callable, Iterable, Mapping, Optional

# Statuses that usually clear up by themselves. 429 and 503 are already treated
# as bot blocks by main.BLOCKED_STATUSES and retried there.
TRANSIENT_STATUSES = frozenset({408, 500, 502, 504})

# Back-off between tries on one URL. Waits grow 6 s, 12 s, ... and never pass
# the cap, so a URL that keeps failing costs a bounded amount of time.
BACKOFF_BASE_SECONDS = 6.0
BACKOFF_CAP_SECONDS = 30.0

# The Actions job is killed at 30 minutes (timeout-minutes in crawl-prices.yml)
# and shows as "cancelled" with no summary. Stop starting new links and stop
# further retries at 21 minutes so an in-flight load plus ~1 min of Actions
# setup still finishes well before the 30-minute mark.
CI_TIME_BUDGET_MINUTES = 21.0


def is_transient_status(status: Optional[int]) -> bool:
    return status is not None and status in TRANSIENT_STATUSES


def is_permanent_client_error(status: Optional[int]) -> bool:
    """HTTP 4xx responses that will not clear up on an immediate retry."""
    return status is not None and 400 <= status < 500 and status not in {408, 429}


def backoff_delay(
    attempt: int,
    *,
    base: float = BACKOFF_BASE_SECONDS,
    cap: float = BACKOFF_CAP_SECONDS,
    rng: Callable[[float, float], float] = random.uniform,
) -> float:
    """Seconds to wait after failed try number `attempt` (0 is the first try).

    Exponential with jitter: between half and all of min(cap, base * 2**attempt).
    """

    ceiling = min(cap, base * (2 ** max(0, attempt)))
    return rng(ceiling / 2, ceiling)


def time_budget_seconds(environ: Mapping[str, str]) -> float:
    """Seconds the crawl may spend starting new links; 0 means no limit.

    CRAWL_TIME_BUDGET_MINUTES wins when set (0 turns the limit off). Otherwise
    GitHub Actions gets CI_TIME_BUDGET_MINUTES and every other runner (this PC,
    Apify, which has its own timeout) gets no limit.
    """

    raw = str(environ.get("CRAWL_TIME_BUDGET_MINUTES", "")).strip()
    if raw:
        try:
            return max(0.0, float(raw)) * 60.0
        except ValueError:
            pass
    if environ.get("CI") and not environ.get("APIFY_IS_AT_HOME"):
        return CI_TIME_BUDGET_MINUTES * 60.0
    return 0.0


def budget_exhausted(started_at: float, now: float, budget_seconds: float) -> bool:
    return budget_seconds > 0 and (now - started_at) >= budget_seconds


def split_budget_jobs(
    jobs: Iterable[Mapping[str, object]],
    scheduled_links: Iterable[Mapping[str, object]],
    unreached_ids: set[str],
    done_ids: Iterable[str],
) -> tuple[list[str], list[str]]:
    """Move jobs with any unreached link out of done_ids into budget_requeue.

    A job stays in `done` only when every scheduled link it covers was reached:
    - Link job: requeued if its link_id is in unreached_ids.
    - Product job: requeued if any scheduled link of that product is unreached.
    - Crawl-everything job (no product_id or link_id): requeued whenever any
      link was unreached, so the next run picks up the remainder.
    """

    done_list = list(done_ids)
    if not unreached_ids:
        return done_list, []

    done_set = set(done_list)
    unreached_products = {
        str(row.get("product_id") or "")
        for row in scheduled_links
        if str(row.get("id") or "") in unreached_ids and row.get("product_id")
    }

    still_done: list[str] = []
    budget_requeue: list[str] = []
    seen_in_jobs: set[str] = set()
    for job in jobs:
        job_id = str(job.get("id") or "")
        if not job_id or job_id not in done_set:
            continue
        seen_in_jobs.add(job_id)
        product_id = str(job.get("product_id") or "")
        link_id = str(job.get("link_id") or "")
        if not product_id and not link_id:
            budget_requeue.append(job_id)
            continue
        if (link_id and link_id in unreached_ids) or (
            product_id and product_id in unreached_products
        ):
            budget_requeue.append(job_id)
        else:
            still_done.append(job_id)

    for job_id in done_list:
        if job_id not in seen_in_jobs:
            still_done.append(job_id)

    return still_done, budget_requeue


class RetryTally:
    """Counts extra tries so the run can report retries per shop."""

    def __init__(self) -> None:
        self.count = 0

    def add(self, n: int = 1) -> None:
        self.count += n


def new_shop_bucket() -> dict:
    return {"ok": 0, "failed": 0, "skipped_blocked": 0, "retries": 0, "not_reached": 0}


def format_shop_summary(shop_stats: Mapping[str, Mapping[str, int]]) -> str:
    """One log line: `coles: ok=0 failed=5 skipped_blocked=37 retries=12 | ...`."""

    parts = []
    for shop_key in sorted(shop_stats):
        s = shop_stats[shop_key]
        part = f"{shop_key}: ok={s.get('ok', 0)} failed={s.get('failed', 0)}"
        for field in ("skipped_blocked", "not_reached", "retries"):
            if s.get(field):
                part += f" {field}={s[field]}"
        parts.append(part)
    return " | ".join(parts)


def shop_status(
    stats: Mapping[str, int], *, paused: int = 0, not_run_here: int = 0
) -> str:
    """A short word for the table: what happened to this shop in this run."""

    ok = stats.get("ok", 0)
    failed = stats.get("failed", 0)
    attempted = ok + failed + stats.get("skipped_blocked", 0) + stats.get("not_reached", 0)
    if attempted == 0:
        if paused:
            return "paused"
        if not_run_here:
            return "not run here"
        return "nothing due"
    if stats.get("skipped_blocked"):
        return "blocked, rest skipped"
    if stats.get("not_reached"):
        return "stopped early"
    if failed and not ok:
        return "failing"
    if failed:
        return "some failed"
    return "ok"


def format_health_markdown(
    shop_stats: Mapping[str, Mapping[str, int]],
    *,
    paused: Optional[Mapping[str, int]] = None,
    not_run_here: Optional[Mapping[str, int]] = None,
    budget_minutes: float = 0.0,
    budget_hit: bool = False,
    elapsed_seconds: Optional[float] = None,
) -> str:
    """Markdown for the GitHub Actions run summary.

    Per shop: OK, failed, skipped (blocked, not reached, paused or not run on
    this runner), retries and a short status word, plus a totals line.
    """

    paused = dict(paused or {})
    not_run_here = dict(not_run_here or {})
    keys = sorted(set(shop_stats) | set(paused) | set(not_run_here))

    rows = []
    totals = {"ok": 0, "failed": 0, "skipped": 0, "retries": 0}
    shops_checked = shops_ok = shops_failing = 0
    for key in keys:
        s = shop_stats.get(key) or new_shop_bucket()
        skipped = (
            s.get("skipped_blocked", 0)
            + s.get("not_reached", 0)
            + paused.get(key, 0)
            + not_run_here.get(key, 0)
        )
        status = shop_status(
            s, paused=paused.get(key, 0), not_run_here=not_run_here.get(key, 0)
        )
        if s.get("ok", 0) + s.get("failed", 0) + s.get("skipped_blocked", 0) + s.get("not_reached", 0):
            shops_checked += 1
            if status == "ok":
                shops_ok += 1
            elif status in {"failing", "blocked, rest skipped"}:
                shops_failing += 1
        totals["ok"] += s.get("ok", 0)
        totals["failed"] += s.get("failed", 0)
        totals["skipped"] += skipped
        totals["retries"] += s.get("retries", 0)
        rows.append(
            f"| {key} | {s.get('ok', 0)} | {s.get('failed', 0)} | {skipped} "
            f"| {s.get('retries', 0)} | {status} |"
        )

    lines = ["## Crawl health", ""]
    lines.append(
        f"**{shops_checked}** shop(s) checked, **{shops_ok}** fully ok, "
        f"**{shops_failing}** failing or blocked; "
        f"{totals['ok']} price(s) saved, {totals['failed']} failed, "
        f"{totals['skipped']} skipped or paused, {totals['retries']} retries."
    )
    if budget_hit:
        lines.append("")
        lines.append(
            f"> Stopped early: the {budget_minutes:g}-minute time budget ran out. "
            "Links not reached were left for the next run."
        )
    if elapsed_seconds is not None:
        lines.append("")
        lines.append(f"Run time: {elapsed_seconds / 60:.1f} min.")
    if rows:
        lines.append("")
        lines.append("| Shop | OK | Failed | Skipped | Retries | Status |")
        lines.append("| --- | ---: | ---: | ---: | ---: | --- |")
        lines.extend(rows)
    lines.append("")
    return "\n".join(lines)


def write_step_summary(markdown: str, path: Optional[str] = None) -> bool:
    """Append markdown to the GitHub Actions job summary. No-op elsewhere."""

    target = path if path is not None else os.getenv("GITHUB_STEP_SUMMARY", "")
    if not target:
        return False
    try:
        with open(target, "a", encoding="utf-8") as handle:
            handle.write(markdown + "\n")
    except OSError as error:
        print(f"[WARN] could not write the job summary: {error}")
        return False
    return True
