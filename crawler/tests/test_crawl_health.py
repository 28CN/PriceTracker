from decimal import Decimal

import pytest

import crawl_health as ch
import main


# --- pure helpers -----------------------------------------------------------


def test_backoff_delay_grows_with_jitter_and_stops_at_the_cap():
    low = lambda lo, hi: lo  # noqa: E731
    high = lambda lo, hi: hi  # noqa: E731
    assert ch.backoff_delay(0, rng=high) == 6
    assert ch.backoff_delay(1, rng=high) == 12
    assert ch.backoff_delay(2, rng=high) == 24
    assert ch.backoff_delay(3, rng=high) == 30  # capped
    assert ch.backoff_delay(10, rng=high) == 30
    assert ch.backoff_delay(1, rng=low) == 6  # jitter: never below half
    for attempt in range(6):
        assert 3 <= ch.backoff_delay(attempt) <= 30


def test_is_transient_status():
    assert ch.is_transient_status(502)
    assert ch.is_transient_status(500)
    assert not ch.is_transient_status(404)
    assert not ch.is_transient_status(403)  # a bot block, handled separately
    assert not ch.is_transient_status(None)


def test_is_permanent_client_error():
    assert ch.is_permanent_client_error(400)
    assert ch.is_permanent_client_error(403)
    assert ch.is_permanent_client_error(404)
    assert ch.is_permanent_client_error(410)
    assert not ch.is_permanent_client_error(408)  # request timeout
    assert not ch.is_permanent_client_error(429)  # rate limit
    assert not ch.is_permanent_client_error(500)
    assert not ch.is_permanent_client_error(502)
    assert not ch.is_permanent_client_error(200)
    assert not ch.is_permanent_client_error(None)


def test_time_budget_seconds():
    assert ch.time_budget_seconds({}) == 0.0
    assert ch.time_budget_seconds({"CI": "true"}) == 21 * 60
    assert ch.time_budget_seconds({"CI": "true", "APIFY_IS_AT_HOME": "1"}) == 0.0
    assert ch.time_budget_seconds({"CRAWL_TIME_BUDGET_MINUTES": "10"}) == 600
    assert ch.time_budget_seconds({"CI": "true", "CRAWL_TIME_BUDGET_MINUTES": "0"}) == 0
    assert ch.time_budget_seconds({"CI": "true", "CRAWL_TIME_BUDGET_MINUTES": "x"}) == 21 * 60
    assert ch.time_budget_seconds({"CRAWL_TIME_BUDGET_MINUTES": "-5"}) == 0


def test_budget_exhausted():
    assert not ch.budget_exhausted(0, 10_000, 0)  # 0 means no limit
    assert not ch.budget_exhausted(0, 59, 60)
    assert ch.budget_exhausted(0, 60, 60)


def test_split_budget_jobs_requeues_partial_products_and_full_crawls():
    jobs = [
        {"id": "j-done-link", "link_id": "l1"},
        {"id": "j-unreached-link", "link_id": "l4"},
        {"id": "j-done-prod", "product_id": "p1"},
        {"id": "j-partial-prod", "product_id": "p2"},
        {"id": "j-all"},
        {"id": "j-runner-skip", "link_id": "b1"},  # not in done_ids
    ]
    scheduled = [
        {"id": "l1", "product_id": "p1"},
        {"id": "l2", "product_id": "p2"},  # reached
        {"id": "l3", "product_id": "p2"},  # unreached
        {"id": "l4", "product_id": "p3"},  # unreached
    ]
    done_before = ["j-done-link", "j-unreached-link", "j-done-prod", "j-partial-prod", "j-all"]
    still_done, budget_requeue = ch.split_budget_jobs(
        jobs, scheduled, {"l3", "l4"}, done_before
    )
    assert still_done == ["j-done-link", "j-done-prod"]
    assert budget_requeue == ["j-unreached-link", "j-partial-prod", "j-all"]

    # Nothing unreached: everything stays done.
    assert ch.split_budget_jobs(jobs, scheduled, set(), done_before) == (done_before, [])


def test_format_shop_summary_keeps_the_log_format_and_adds_new_counters():
    stats = {
        "coles": {"ok": 0, "failed": 5, "skipped_blocked": 37, "retries": 12, "not_reached": 0},
        "kmart": {"ok": 13, "failed": 0, "skipped_blocked": 0, "retries": 0, "not_reached": 0},
    }
    assert (
        ch.format_shop_summary(stats)
        == "coles: ok=0 failed=5 skipped_blocked=37 retries=12 | kmart: ok=13 failed=0"
    )
    assert ch.format_shop_summary({"a": {"ok": 1, "failed": 0, "not_reached": 4}}) == (
        "a: ok=1 failed=0 not_reached=4"
    )


def test_shop_status_words():
    b = ch.new_shop_bucket
    assert ch.shop_status(b()) == "nothing due"
    assert ch.shop_status(b(), paused=3) == "paused"
    assert ch.shop_status(b(), not_run_here=2) == "not run here"
    assert ch.shop_status({**b(), "ok": 4}) == "ok"
    assert ch.shop_status({**b(), "ok": 4, "failed": 1}) == "some failed"
    assert ch.shop_status({**b(), "failed": 2}) == "failing"
    assert ch.shop_status({**b(), "failed": 3, "skipped_blocked": 9}) == "blocked, rest skipped"
    assert ch.shop_status({**b(), "ok": 1, "not_reached": 9}) == "stopped early"


def test_format_health_markdown_has_totals_and_one_row_per_shop():
    b = ch.new_shop_bucket
    stats = {
        "kmart": {**b(), "ok": 13},
        "coles": {**b(), "failed": 5, "skipped_blocked": 37, "retries": 12},
        "repco": {**b(), "failed": 2, "retries": 4},
    }
    md = ch.format_health_markdown(
        stats,
        paused={"woolworths": 40, "bigw": 3},
        not_run_here={"bunnings": 6},
        elapsed_seconds=402,
    )
    assert md.startswith("## Crawl health")
    # 3 shops checked, 1 fully ok, 2 failing/blocked.
    assert "**3** shop(s) checked, **1** fully ok, **2** failing or blocked" in md
    assert "13 price(s) saved, 7 failed, 86 skipped or paused, 16 retries." in md
    assert "| kmart | 13 | 0 | 0 | 0 | ok |" in md
    assert "| coles | 0 | 5 | 37 | 12 | blocked, rest skipped |" in md
    assert "| repco | 0 | 2 | 0 | 4 | failing |" in md
    assert "| woolworths | 0 | 0 | 40 | 0 | paused |" in md
    assert "| bigw | 0 | 0 | 3 | 0 | paused |" in md
    assert "| bunnings | 0 | 0 | 6 | 0 | not run here |" in md
    assert "Run time: 6.7 min." in md
    assert "Stopped early" not in md


def test_format_health_markdown_reports_a_budget_stop():
    stats = {"coles": {**ch.new_shop_bucket(), "ok": 2, "not_reached": 9}}
    md = ch.format_health_markdown(stats, budget_minutes=24, budget_hit=True)
    assert "Stopped early: the 24-minute time budget ran out." in md
    assert "| coles | 2 | 0 | 9 | 0 | stopped early |" in md


def test_write_step_summary_appends_and_is_a_noop_without_a_path(tmp_path, monkeypatch):
    monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
    assert ch.write_step_summary("hello") is False

    target = tmp_path / "summary.md"
    target.write_text("earlier step\n", encoding="utf-8")
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(target))
    assert ch.write_step_summary("## Crawl health") is True
    assert target.read_text(encoding="utf-8") == "earlier step\n## Crawl health\n"

    assert ch.write_step_summary("x", path=str(tmp_path / "missing" / "f.md")) is False


# --- goto_with_retry --------------------------------------------------------


class _Resp:
    def __init__(self, status):
        self.status = status


class _ScriptedPage:
    """Answers each goto() with the next scripted status or exception."""

    def __init__(self, script):
        self.script = list(script)
        self.url = "https://www.example-shop.com.au/p/1"
        self.goto_calls = 0

    def goto(self, url, wait_until=None, timeout=None):
        self.goto_calls += 1
        step = self.script.pop(0)
        if isinstance(step, Exception):
            raise step
        return _Resp(step)

    def wait_for_timeout(self, ms):
        pass


@pytest.fixture
def retry_env(monkeypatch):
    sleeps = []
    monkeypatch.setattr(main, "is_public_url", lambda url: True)
    monkeypatch.setattr(main, "detect_block", lambda page: None)
    monkeypatch.setattr(main, "_human_like_warmup", lambda page, origin: None)
    monkeypatch.setattr(main.time, "sleep", sleeps.append)
    monkeypatch.setattr(main.random, "randint", lambda a, b: a)
    monkeypatch.setattr(main, "backoff_delay", lambda attempt: 6.0 * 2**attempt)
    main._WARMED_ORIGINS.clear()
    return sleeps


URL = "https://www.example-shop.com.au/p/1"


def test_goto_retries_a_passing_server_error_then_succeeds(retry_env):
    page = _ScriptedPage([502, 200])
    before = main.RETRY_TALLY.count
    assert main.goto_with_retry(page, URL) == (200, None, None)
    assert page.goto_calls == 2
    assert len(retry_env) == 1
    assert main.RETRY_TALLY.count - before == 1


def test_goto_retries_a_load_error_then_succeeds(retry_env):
    page = _ScriptedPage([TimeoutError("slow"), 200])
    assert main.goto_with_retry(page, URL) == (200, None, None)
    assert len(retry_env) == 1


def test_goto_is_bounded_and_does_not_sleep_after_the_last_try(retry_env):
    page = _ScriptedPage([504, 504, 504])
    before = main.RETRY_TALLY.count
    status, error, block = main.goto_with_retry(page, URL)
    assert (status, error, block) == (504, None, None)
    assert page.goto_calls == 3
    assert retry_env == [6.0, 12.0]  # between tries only, growing
    assert main.RETRY_TALLY.count - before == 2


def test_goto_load_errors_keep_the_last_error(retry_env):
    page = _ScriptedPage([TimeoutError("a"), TimeoutError("b"), TimeoutError("c")])
    status, error, block = main.goto_with_retry(page, URL)
    assert status is None and block is None
    assert str(error) == "c"
    assert page.goto_calls == 3
    assert len(retry_env) == 2


def test_goto_does_not_retry_a_dead_link_or_a_good_page(retry_env):
    page = _ScriptedPage([404])
    assert main.goto_with_retry(page, URL) == (404, None, None)
    assert page.goto_calls == 1
    assert retry_env == []


def test_goto_bot_blocks_use_the_same_bounded_back_off(retry_env):
    page = _ScriptedPage([403, 403, 403])
    status, error, block = main.goto_with_retry(page, URL)
    assert status == 403 and error is None and block == "HTTP 403"
    assert page.goto_calls == 3
    assert len(retry_env) == 2


def test_goto_stops_retrying_and_skips_warmup_once_deadline_passes(monkeypatch, retry_env):
    warmups = []
    monkeypatch.setattr(
        main, "_human_like_warmup", lambda page, origin: warmups.append(origin)
    )
    # First attempt finishes after the deadline has passed.
    monkeypatch.setattr(main.time, "monotonic", lambda: 100.0)

    page = _ScriptedPage([502, 200])
    before = main.RETRY_TALLY.count
    status, error, block = main.goto_with_retry(page, URL, deadline=90.0)
    assert (status, error, block) == (502, None, None)
    assert page.goto_calls == 1
    assert retry_env == []
    assert warmups == []
    assert main.RETRY_TALLY.count == before

    # Same for a load timeout on a warmup host: no extra retry or warmup.
    page2 = _ScriptedPage([TimeoutError("slow"), 200])
    status2, error2, block2 = main.goto_with_retry(
        page2, "https://www.toyworld.com.au/p/1", deadline=90.0
    )
    assert status2 is None and isinstance(error2, TimeoutError) and block2 is None
    assert page2.goto_calls == 1
    assert retry_env == []
    assert len(warmups) == 1  # only the initial warmup before attempt 0


# --- run(): circuit breaker, time budget, summary ---------------------------


ENV_TO_CLEAR = (
    "CI",
    "CRAWL_RETAILERS",
    "CRAWL_SKIP_RETAILERS",
    "CRAWL_PROXY",
    "CRAWL_INCLUDE_PAUSED",
    "CRAWL_PRIORITY_OWNERS",
    "CRAWL_ONLY_OWNERS",
    "CRAWL_SKIP_OWNERS",
    "CRAWL_MIN_AGE_HOURS",
    "CRAWL_TIME_BUDGET_MINUTES",
    "CRAWL_SHOP_BLOCK_LIMIT",
    "APIFY_IS_AT_HOME",
    "TEST_URL",
    "GITHUB_STEP_SUMMARY",
)


def _link(link_id, product_id, retailer, url):
    return {
        "id": link_id,
        "product_id": product_id,
        "retailer": retailer,
        "url": url,
        "products": {"name": f"Item {link_id}", "target_price": None, "owner_id": "u1"},
    }


def _wire_run(
    monkeypatch,
    raw_links,
    jobs,
    goto,
    logs=None,
    finished=None,
    finished_with_errors=None,
):
    for var in ENV_TO_CLEAR:
        monkeypatch.delenv(var, raising=False)

    class _FakePage:
        url = "https://www.example-shop.com.au/p/1"

    monkeypatch.setattr(main, "create_supabase", lambda: object())
    monkeypatch.setattr(main, "claim_crawl_jobs", lambda sb: jobs)
    monkeypatch.setattr(main, "select_links_for_run", lambda sb, j: raw_links)
    monkeypatch.setattr(main, "run_with_page", lambda handler: handler(_FakePage()))
    monkeypatch.setattr(main, "goto_with_retry", goto)
    monkeypatch.setattr(main, "extract_product_images", lambda page, url: (None, []))
    monkeypatch.setattr(
        main,
        "scrape_price",
        lambda page, url, retailer: (Decimal("5.00"), "JSON_LD", "in_stock"),
    )
    monkeypatch.setattr(main, "extract_page_heading", lambda page: "Thing")
    monkeypatch.setattr(main, "update_pack_size", lambda sb, lid, pack, prev: None)
    monkeypatch.setattr(main, "insert_price_history", lambda sb, *, link_id, price: None)
    monkeypatch.setattr(main, "set_link_stock_status", lambda sb, *, link_id, status: None)
    monkeypatch.setattr(
        main,
        "log_event",
        lambda sb, *, level, message, link_id=None: (
            logs.append((level, message)) if logs is not None else None
        ),
    )
    monkeypatch.setattr(main, "save_page_snapshot", lambda page, *, label: None)
    monkeypatch.setattr(main, "is_public_url", lambda url: False)
    monkeypatch.setattr(main, "record_pending_retailers", lambda entries: [])

    def _finish(sb, ids, status, error=""):
        if finished is not None:
            finished.append((status, list(ids)))
        if finished_with_errors is not None:
            finished_with_errors.append((status, list(ids), error))

    monkeypatch.setattr(main, "finish_crawl_jobs", _finish)
    monkeypatch.setattr(main.time, "sleep", lambda _: None)


def test_run_trips_the_breaker_for_a_shop_that_will_not_load(monkeypatch, capsys):
    raw = [
        _link("d1", "p1", "Deadshop", "https://www.deadshop.example/p/1"),
        _link("d2", "p2", "Deadshop", "https://www.deadshop.example/p/2"),
        _link("d3", "p3", "Deadshop", "https://www.deadshop.example/p/3"),
        _link("t1", "p4", "Toyworld", "https://www.toyworld.com.au/p/4"),
    ]
    visited = []
    logs = []

    def goto(page, url):
        visited.append(url)
        if "deadshop" in url:
            return (None, TimeoutError("page.goto: Timeout 60000ms exceeded"), None)
        return (200, None, None)

    _wire_run(monkeypatch, raw, [], goto, logs=logs)
    monkeypatch.setenv("CRAWL_SHOP_BLOCK_LIMIT", "2")  # _wire_run clears env first
    main.run()

    assert visited == [
        "https://www.deadshop.example/p/1",
        "https://www.deadshop.example/p/2",
        "https://www.toyworld.com.au/p/4",
    ]
    out = capsys.readouterr().out
    assert "would not load 2 URL(s) in a row" in out
    assert "deadshop: ok=0 failed=2 skipped_blocked=1" in out


def test_run_treats_passing_server_errors_as_trouble_not_dead_links(monkeypatch):
    raw = [_link("s1", "p1", "Slowshop", "https://www.slowshop.example/p/1")]
    logs = []
    _wire_run(monkeypatch, raw, [], lambda page, url: (502, None, None), logs=logs)
    main.run()
    messages = [m for level, m in logs if "Item s1" in m]
    assert len(messages) == 1
    assert "the shop had a problem (HTTP 502)" in messages[0]
    assert "looks dead" not in messages[0]


def test_run_still_calls_a_real_404_a_dead_link(monkeypatch):
    raw = [_link("s1", "p1", "Slowshop", "https://www.slowshop.example/p/1")]
    logs = []
    _wire_run(monkeypatch, raw, [], lambda page, url: (404, None, None), logs=logs)
    main.run()
    assert any("link looks dead (HTTP 404)" in m for _, m in logs)


def test_run_stops_at_the_time_budget_requeues_jobs_and_writes_the_summary(
    monkeypatch, tmp_path, capsys
):
    raw = [
        _link("w1", "pw", "Woolworths", "https://www.woolworths.com.au/shop/productdetails/1"),
        _link("b1", "pb", "Bunnings", "https://www.bunnings.com.au/thing_p1"),
        _link("t1", "p1", "Toyworld", "https://www.toyworld.com.au/p/1"),
        _link("t2", "p2", "Toyworld", "https://www.toyworld.com.au/p/2"),
        _link("t3", "p3", "Toyworld", "https://www.toyworld.com.au/p/3"),
    ]
    jobs = [
        {"id": "j-first", "link_id": "t1"},
        {"id": "j-last", "link_id": "t3"},
    ]
    visited = []
    finished = []
    logs = []

    def goto(page, url):
        visited.append(url)
        return (200, None, None)

    _wire_run(monkeypatch, raw, jobs, goto, logs=logs, finished=finished)
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    monkeypatch.setenv("CI", "1")  # bunnings is skipped on the cloud runner
    monkeypatch.setenv("CRAWL_TIME_BUDGET_MINUTES", "1")

    ticks = iter(range(0, 10_000, 40))  # a fake clock that moves 40 s per call
    monkeypatch.setattr(main.time, "monotonic", lambda: next(ticks))

    main.run()

    # started=0, first check=40 (ok), second check=80 (over 60 s): stop.
    assert visited == ["https://www.toyworld.com.au/p/1"]
    assert ("done", ["j-first"]) in finished
    assert ("pending", ["j-last"]) in finished

    out = capsys.readouterr().out
    assert "[INFO] Time budget of 1 minute(s) used up" in out
    assert "toyworld: ok=1 failed=0 not_reached=2" in out
    assert "not_reached=2" in out.splitlines()[-1]
    assert any("Crawl stopped early after 1 minute(s): 2 link(s)" in m for _, m in logs)

    md = summary.read_text(encoding="utf-8")
    assert "Stopped early" in md
    assert "| toyworld | 1 | 0 | 2 | 0 | stopped early |" in md
    assert "| woolworths | 0 | 0 | 1 | 0 | paused |" in md
    assert "| bunnings | 0 | 0 | 1 | 0 | not run here |" in md


def test_run_writes_a_summary_even_when_nothing_is_due(monkeypatch, tmp_path):
    raw = [_link("w1", "pw", "Woolworths", "https://www.woolworths.com.au/shop/productdetails/1")]
    _wire_run(monkeypatch, raw, [], lambda page, url: (200, None, None))
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    main.run()
    md = summary.read_text(encoding="utf-8")
    assert "| woolworths | 0 | 0 | 1 | 0 | paused |" in md


def test_run_trips_breaker_for_5xx_with_accurate_wording(monkeypatch, capsys):
    raw = [
        _link("s1", "p1", "Errshop", "https://www.errshop.example/p/1"),
        _link("s2", "p2", "Errshop", "https://www.errshop.example/p/2"),
        _link("s3", "p3", "Errshop", "https://www.errshop.example/p/3"),
        _link("t1", "p4", "Toyworld", "https://www.toyworld.com.au/p/4"),
    ]
    visited = []
    logs = []

    def goto(page, url):
        visited.append(url)
        if "errshop" in url:
            return (502, None, None)
        return (200, None, None)

    _wire_run(monkeypatch, raw, [], goto, logs=logs)
    monkeypatch.setenv("CRAWL_SHOP_BLOCK_LIMIT", "2")
    main.run()

    assert visited == [
        "https://www.errshop.example/p/1",
        "https://www.errshop.example/p/2",
        "https://www.toyworld.com.au/p/4",
    ]
    out = capsys.readouterr().out
    assert "Errshop returned server errors for 2 URL(s) in a row" in out
    assert any("after repeated errors at: errshop." in m for _, m in logs)
    assert not any("after repeated blocks at:" in m for _, m in logs)


def test_run_requeues_partly_reached_product_with_budget_message(monkeypatch):
    raw = [
        _link("b1", "pb", "Bunnings", "https://www.bunnings.com.au/thing_p1"),
        _link("t1", "p1", "Toyworld", "https://www.toyworld.com.au/p/1"),
        _link("t2", "p1", "Toyworld", "https://www.toyworld.com.au/p/2"),
    ]
    jobs = [
        {"id": "j-bunnings", "link_id": "b1"},
        {"id": "j-prod", "product_id": "p1"},
    ]
    finished = []
    _wire_run(
        monkeypatch,
        raw,
        jobs,
        lambda page, url: (200, None, None),
        finished_with_errors=finished,
    )
    monkeypatch.setenv("CI", "1")
    monkeypatch.setenv("CRAWL_TIME_BUDGET_MINUTES", "1")
    ticks = iter(range(0, 10_000, 40))
    monkeypatch.setattr(main.time, "monotonic", lambda: next(ticks))

    main.run()

    # p1 had t1 reached and t2 unreached -> must NOT be closed as done.
    assert not any(status == "done" and "j-prod" in ids for status, ids, _ in finished)
    assert (
        "pending",
        ["j-bunnings"],
        "Waiting for a runner that can reach this shop.",
    ) in finished
    budget_calls = [
        (ids, err)
        for status, ids, err in finished
        if status == "pending" and "j-prod" in ids
    ]
    assert len(budget_calls) == 1
    assert "Stopped early" in budget_calls[0][1] or "stopped early" in budget_calls[0][1]
    assert "runner that can reach" not in budget_calls[0][1]


def test_run_requeues_crawl_everything_job_and_orders_oldest_checks_first(monkeypatch):
    raw = [
        {
            **_link("t-new", "p1", "Toyworld", "https://www.toyworld.com.au/p/new"),
            "stock_checked_at": "2026-12-17T03:00:00Z",
        },
        {
            **_link("t-old", "p2", "Toyworld", "https://www.toyworld.com.au/p/old"),
            "stock_checked_at": "2026-12-10T03:00:00Z",
        },
        {
            **_link("t-never", "p3", "Toyworld", "https://www.toyworld.com.au/p/never"),
            "stock_checked_at": None,
        },
    ]
    jobs = [{"id": "j-all"}]
    visited = []
    finished = []

    def goto(page, url):
        visited.append(url)
        return (200, None, None)

    _wire_run(monkeypatch, raw, jobs, goto, finished_with_errors=finished)
    monkeypatch.setenv("CRAWL_TIME_BUDGET_MINUTES", "1")
    ticks = iter(range(0, 10_000, 40))
    monkeypatch.setattr(main.time, "monotonic", lambda: next(ticks))

    main.run()

    # Never-checked link goes first (before older and freshly checked links).
    assert visited == ["https://www.toyworld.com.au/p/never"]
    # The crawl-everything job is NOT closed as done while links remain unreached.
    assert not any(status == "done" and "j-all" in ids for status, ids, _ in finished)
    requeued = [
        err for status, ids, err in finished if status == "pending" and "j-all" in ids
    ]
    assert len(requeued) == 1
    assert "stopped early" in requeued[0].lower()


def test_order_links_puts_never_checked_and_oldest_first_within_owner_tier(monkeypatch):
    monkeypatch.delenv("CRAWL_ONLY_OWNERS", raising=False)
    monkeypatch.delenv("CRAWL_SKIP_OWNERS", raising=False)
    monkeypatch.setenv("CRAWL_PRIORITY_OWNERS", "owner-main")

    profiles = {
        "u-owner": {"username": "owner-main", "is_demo": False},
        "u-other": {"username": "alex", "is_demo": False},
    }
    links = [
        {
            "id": "owner-fresh",
            "stock_checked_at": "2026-12-17T03:00:00Z",
            "products": {"owner_id": "u-owner"},
        },
        {
            "id": "owner-stale",
            "stock_checked_at": "2026-12-10T03:00:00Z",
            "products": {"owner_id": "u-owner"},
        },
        {
            "id": "other-never",
            "stock_checked_at": None,
            "products": {"owner_id": "u-other"},
        },
        {
            "id": "owner-never",
            "stock_checked_at": None,
            "products": {"owner_id": "u-owner"},
        },
    ]
    ordered = main.order_and_filter_links_by_owner(links, profiles)
    assert [row["id"] for row in ordered] == [
        "owner-never",
        "owner-stale",
        "owner-fresh",
        "other-never",
    ]


def test_run_applies_time_budget_to_kmart_api_loop_and_skips_browser(
    monkeypatch, capsys
):
    raw = [
        _link(
            "k1",
            "p1",
            "Kmart",
            "https://www.kmart.com.au/product/car-one-1111111/",
        ),
        _link(
            "k2",
            "p2",
            "Kmart",
            "https://www.kmart.com.au/product/car-two-2222222/",
        ),
        _link("t1", "p3", "Toyworld", "https://www.toyworld.com.au/p/3"),
    ]
    jobs = [
        {"id": "j-k1", "link_id": "k1"},
        {"id": "j-k2", "link_id": "k2"},
        {"id": "j-t1", "link_id": "t1"},
    ]
    kmart_fetched = []
    browser_launched = []
    finished = []

    _wire_run(
        monkeypatch,
        raw,
        jobs,
        lambda page, url: (200, None, None),
        finished_with_errors=finished,
    )
    monkeypatch.setattr(
        main,
        "fetch_kmart_price",
        lambda sku: kmart_fetched.append(sku) or Decimal("2.00"),
    )
    monkeypatch.setattr(
        main, "run_with_page", lambda handler: browser_launched.append(True)
    )
    monkeypatch.setenv("CRAWL_TIME_BUDGET_MINUTES", "1")
    ticks = iter(range(0, 10_000, 40))
    monkeypatch.setattr(main.time, "monotonic", lambda: next(ticks))

    main.run()

    # Started at 0, k1 checked at 40 (ok), k2 checked at 80 (over 60 s -> stop).
    assert kmart_fetched == ["1111111"]
    # Budget already hit in the Kmart loop -> browser is not even started.
    assert browser_launched == []
    assert ("done", ["j-k1"], "") in finished
    requeued = [ids for status, ids, _ in finished if status == "pending"]
    assert requeued == [["j-k2", "j-t1"]]

    out = capsys.readouterr().out
    assert "kmart: ok=1 failed=0 not_reached=1" in out
    assert "toyworld: ok=0 failed=0 not_reached=1" in out
    assert "not_reached=2" in out.splitlines()[-1]
