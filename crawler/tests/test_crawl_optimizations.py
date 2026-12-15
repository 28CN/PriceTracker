"""Tests for owner prioritization, freshness skip, URL deduplication, and per-shop circuit breaker."""

from datetime import datetime, timedelta, timezone
from decimal import Decimal

import main


def test_order_and_filter_links_by_owner_prioritizes_owner_then_real_users_then_demo_and_test(
    monkeypatch,
):
    monkeypatch.delenv("CRAWL_ONLY_OWNERS", raising=False)
    monkeypatch.delenv("CRAWL_SKIP_OWNERS", raising=False)
    monkeypatch.setenv("CRAWL_PRIORITY_OWNERS", "owner-main")

    profiles = {
        "u-demo": {"username": "demo-shop", "is_demo": True},
        "u-test": {"username": "snack-sam-test", "is_demo": False},
        "u-other": {"username": "alex", "is_demo": False},
        "u-owner": {"username": "owner-main", "is_demo": False},
    }
    links = [
        {"id": "l-demo", "products": {"owner_id": "u-demo"}},
        {"id": "l-test", "products": {"owner_id": "u-test"}},
        {"id": "l-other", "products": {"owner_id": "u-other"}},
        {"id": "l-owner", "products": {"owner_id": "u-owner"}},
    ]

    ordered = main.order_and_filter_links_by_owner(links, profiles)
    assert [row["id"] for row in ordered] == ["l-owner", "l-other", "l-demo", "l-test"]

    # CRAWL_SKIP_OWNERS supports wildcard globs like *-test.
    monkeypatch.setenv("CRAWL_SKIP_OWNERS", "demo-shop,*-test")
    filtered = main.order_and_filter_links_by_owner(links, profiles)
    assert [row["id"] for row in filtered] == ["l-owner", "l-other"]

    # CRAWL_ONLY_OWNERS restricts a local runner strictly to the owner's account.
    monkeypatch.delenv("CRAWL_SKIP_OWNERS", raising=False)
    monkeypatch.setenv("CRAWL_ONLY_OWNERS", "owner-main")
    only_owner = main.order_and_filter_links_by_owner(links, profiles)
    assert [row["id"] for row in only_owner] == ["l-owner"]


def test_filter_recently_checked_links_skips_fresh_unless_forced(monkeypatch):
    now = datetime(2026, 12, 15, 6, 0, tzinfo=timezone.utc)
    fresh_ts = (now - timedelta(hours=3)).isoformat()
    stale_ts = (now - timedelta(hours=30)).isoformat()

    links = [
        {"id": "l-fresh", "product_id": "p1", "stock_checked_at": fresh_ts},
        {"id": "l-forced", "product_id": "p2", "stock_checked_at": fresh_ts},
        {"id": "l-stale", "product_id": "p3", "stock_checked_at": stale_ts},
        {"id": "l-never", "product_id": "p4", "stock_checked_at": None},
    ]

    monkeypatch.setenv("CRAWL_MIN_AGE_HOURS", "20")
    kept = main.filter_recently_checked_links(
        links, force_product_ids={"p2"}, now=now
    )
    assert [row["id"] for row in kept] == ["l-forced", "l-stale", "l-never"]

    monkeypatch.setenv("CRAWL_MIN_AGE_HOURS", "0")
    assert len(main.filter_recently_checked_links(links, now=now)) == 4


def test_group_links_by_url_deduplicates_preserving_priority_order():
    links = [
        {"id": "l1", "url": "https://www.kmart.com.au/product/car-5621682/"},
        {"id": "l2", "url": "https://www.toyworld.com.au/products/car"},
        {"id": "l3", "url": "HTTPS://WWW.KMART.COM.AU/product/car-5621682#reviews"},
        {"id": "l4", "url": ""},
    ]
    groups = main.group_links_by_url(links)
    assert [[r["id"] for r in g] for g in groups] == [["l1", "l3"], ["l2"], ["l4"]]


def test_run_deduplicates_urls_skips_browser_for_kmart_and_trips_shop_circuit_breaker(
    monkeypatch, capsys
):
    for var in (
        "CI",
        "CRAWL_RETAILERS",
        "CRAWL_SKIP_RETAILERS",
        "CRAWL_PROXY",
        "CRAWL_INCLUDE_PAUSED",
        "CRAWL_PRIORITY_OWNERS",
        "CRAWL_ONLY_OWNERS",
        "CRAWL_SKIP_OWNERS",
        "CRAWL_MIN_AGE_HOURS",
        "TEST_URL",
    ):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("CRAWL_SHOP_BLOCK_LIMIT", "2")

    kmart_url = "https://www.kmart.com.au/product/hot-wheels-basic-car-5621682/"
    raw_links = [
        {
            "id": "k1",
            "product_id": "p1",
            "retailer": "Kmart",
            "url": kmart_url,
            "products": {"name": "Owner Car", "target_price": "2.00", "owner_id": "u1"},
        },
        {
            "id": "k2",
            "product_id": "p2",
            "retailer": "Kmart",
            "url": kmart_url.rstrip("/"),
            "products": {"name": "Demo Car", "target_price": None, "owner_id": "u2"},
        },
        {
            "id": "c1",
            "product_id": "p3",
            "retailer": "Coles",
            "url": "https://www.coles.com.au/product/item-1",
            "products": {"name": "Coles 1", "target_price": None, "owner_id": "u1"},
        },
        {
            "id": "c2",
            "product_id": "p4",
            "retailer": "Coles",
            "url": "https://www.coles.com.au/product/item-2",
            "products": {"name": "Coles 2", "target_price": None, "owner_id": "u1"},
        },
        {
            "id": "c3",
            "product_id": "p5",
            "retailer": "Coles",
            "url": "https://www.coles.com.au/product/item-3",
            "products": {"name": "Coles 3", "target_price": None, "owner_id": "u1"},
        },
        {
            "id": "t1",
            "product_id": "p6",
            "retailer": "Toyworld",
            "url": "https://www.toyworld.com.au/products/rig",
            "products": {"name": "Super Rig", "target_price": None, "owner_id": "u1"},
        },
        {
            "id": "t2",
            "product_id": "p7",
            "retailer": "Toyworld",
            "url": "https://www.toyworld.com.au/products/rig/",
            "products": {"name": "Super Rig Copy", "target_price": None, "owner_id": "u2"},
        },
    ]

    kmart_calls: list[str] = []
    browser_urls: list[str] = []
    inserted: list[tuple[str, Decimal]] = []

    class _FakePage:
        url = "https://www.coles.com.au/product/item-1"

    monkeypatch.setattr(main, "create_supabase", lambda: object())
    monkeypatch.setattr(main, "claim_crawl_jobs", lambda sb: [])
    monkeypatch.setattr(main, "select_links_for_run", lambda sb, jobs: raw_links)
    monkeypatch.setattr(
        main,
        "fetch_kmart_price",
        lambda sku: (kmart_calls.append(sku) or Decimal("1.00")),
    )
    monkeypatch.setattr(main, "run_with_page", lambda handler: handler(_FakePage()))

    def _fake_goto(page, url):
        browser_urls.append(url)
        if "coles.com.au" in url:
            return (403, None, "HTTP 403")
        return (200, None, None)

    monkeypatch.setattr(main, "goto_with_retry", _fake_goto)
    monkeypatch.setattr(main, "extract_product_images", lambda page, url: (None, []))
    monkeypatch.setattr(
        main,
        "scrape_price",
        lambda page, url, retailer: (
            (None, "NONE", "unknown")
            if "coles.com.au" in url
            else (Decimal("14.99"), "JSON_LD", "in_stock")
        ),
    )
    monkeypatch.setattr(main, "extract_page_heading", lambda page: "Hot Wheels Super Rig")
    monkeypatch.setattr(main, "update_pack_size", lambda sb, lid, pack, prev: None)
    monkeypatch.setattr(
        main,
        "insert_price_history",
        lambda sb, *, link_id, price: inserted.append((link_id, price)),
    )
    monkeypatch.setattr(main, "set_link_stock_status", lambda sb, *, link_id, status: None)
    monkeypatch.setattr(main, "log_event", lambda sb, *, level, message, link_id=None: None)
    monkeypatch.setattr(main, "save_page_snapshot", lambda page, *, label: None)
    monkeypatch.setattr(main, "is_public_url", lambda url: False)
    monkeypatch.setattr(main, "record_pending_retailers", lambda entries: [])
    monkeypatch.setattr(main, "finish_crawl_jobs", lambda sb, ids, status, error="": None)
    monkeypatch.setattr(main.time, "sleep", lambda _: None)

    main.run()

    # Kmart SKU fetched ONCE, written to BOTH k1 and k2.
    assert kmart_calls == ["5621682"]
    # Coles tripped circuit breaker after 2 blocks -> item-3 was skipped!
    # Toyworld deduplicated -> fetched ONCE for t1 + t2!
    assert browser_urls == [
        "https://www.coles.com.au/product/item-1",
        "https://www.coles.com.au/product/item-2",
        "https://www.toyworld.com.au/products/rig",
    ]
    assert inserted == [
        ("k1", Decimal("1.00")),
        ("k2", Decimal("1.00")),
        ("t1", Decimal("14.99")),
        ("t2", Decimal("14.99")),
    ]

    out = capsys.readouterr().out
    assert "[SHOP_SUMMARY]" in out
    assert "coles: ok=0 failed=2 skipped_blocked=1" in out
    assert "skipped_blocked=1" in out


def test_run_skips_launching_browser_when_only_kmart_api_links(monkeypatch):
    for var in (
        "CI",
        "CRAWL_RETAILERS",
        "CRAWL_SKIP_RETAILERS",
        "CRAWL_PROXY",
        "CRAWL_INCLUDE_PAUSED",
        "CRAWL_MIN_AGE_HOURS",
        "TEST_URL",
    ):
        monkeypatch.delenv(var, raising=False)

    raw_links = [
        {
            "id": "k1",
            "product_id": "p1",
            "retailer": "Kmart",
            "url": "https://www.kmart.com.au/product/hot-wheels-basic-car-5621682/",
            "products": {"name": "Car", "target_price": None},
        }
    ]
    browser_launched = []

    monkeypatch.setattr(main, "create_supabase", lambda: object())
    monkeypatch.setattr(main, "claim_crawl_jobs", lambda sb: [])
    monkeypatch.setattr(main, "select_links_for_run", lambda sb, jobs: raw_links)
    monkeypatch.setattr(main, "fetch_kmart_price", lambda sku: Decimal("1.00"))
    monkeypatch.setattr(
        main, "run_with_page", lambda handler: browser_launched.append(True)
    )
    monkeypatch.setattr(main, "insert_price_history", lambda sb, *, link_id, price: None)
    monkeypatch.setattr(main, "set_link_stock_status", lambda sb, *, link_id, status: None)
    monkeypatch.setattr(main, "log_event", lambda sb, *, level, message, link_id=None: None)
    monkeypatch.setattr(main, "record_pending_retailers", lambda entries: [])
    monkeypatch.setattr(main, "finish_crawl_jobs", lambda sb, ids, status, error="": None)
    monkeypatch.setattr(main.time, "sleep", lambda _: None)

    main.run()
    assert browser_launched == []
