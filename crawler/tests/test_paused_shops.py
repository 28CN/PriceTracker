"""Tests for paused-shops handling in the crawler."""

from decimal import Decimal

import main
import paused_shops


def test_load_paused_shops_reads_repo_config():
    assert paused_shops.load_paused_shops() == ["woolworths", "bigw"]


def test_is_shop_paused_matches_case_spacing_and_urls():
    paused = ["woolworths", "bigw"]
    assert paused_shops.is_shop_paused("woolworths", paused=paused) is True
    assert paused_shops.is_shop_paused("Woolworths", paused=paused) is True
    assert paused_shops.is_shop_paused("Big W", paused=paused) is True
    assert paused_shops.is_shop_paused("BigW", paused=paused) is True
    assert paused_shops.is_shop_paused("bigw", paused=paused) is True
    assert (
        paused_shops.is_shop_paused(
            "", "https://www.woolworths.com.au/shop/productdetails/36066", paused=paused
        )
        is True
    )
    assert (
        paused_shops.is_shop_paused(
            "", "https://www.bigw.com.au/product/hot-wheels/p/723746", paused=paused
        )
        is True
    )
    assert paused_shops.is_shop_paused("Coles", "https://www.coles.com.au/p/1", paused=paused) is False
    assert paused_shops.is_shop_paused("Kmart", "https://www.kmart.com.au/p/1", paused=paused) is False


def test_load_paused_shops_empty_list_reenables(tmp_path):
    empty_file = tmp_path / "paused-shops.json"
    empty_file.write_text('{"paused": []}', encoding="utf-8")
    assert paused_shops.load_paused_shops(empty_file) == []
    assert paused_shops.is_shop_paused("Woolworths", paused=[]) is False
    assert paused_shops.is_shop_paused("Big W", paused=[]) is False


def test_filter_links_skips_paused_shops_by_default_and_even_with_crawl_retailers(
    monkeypatch, capsys
):
    for var in ("CI", "CRAWL_RETAILERS", "CRAWL_SKIP_RETAILERS", "CRAWL_PROXY", "CRAWL_INCLUDE_PAUSED"):
        monkeypatch.delenv(var, raising=False)

    links = [
        {"id": "w1", "retailer": "Woolworths", "url": "https://www.woolworths.com.au/shop/productdetails/1"},
        {"id": "b1", "retailer": "Big W", "url": "https://www.bigw.com.au/product/car/p/2"},
        {"id": "b2", "retailer": "BigW", "url": "https://example.com/item"},
        {"id": "c1", "retailer": "Coles", "url": "https://www.coles.com.au/product/3"},
    ]

    kept = main.filter_links_by_retailer(links)
    assert [row["id"] for row in kept] == ["c1"]
    out = capsys.readouterr().out
    assert "Paused shops: woolworths, bigw (see paused-shops.json)" in out

    # Explicit CRAWL_RETAILERS still skips paused shops unless CRAWL_INCLUDE_PAUSED=1.
    monkeypatch.setenv("CRAWL_RETAILERS", "woolworths")
    assert main.filter_links_by_retailer(links) == []

    # CRAWL_INCLUDE_PAUSED=1 allows a manual re-test.
    monkeypatch.setenv("CRAWL_INCLUDE_PAUSED", "1")
    kept_override = main.filter_links_by_retailer(links)
    assert [row["id"] for row in kept_override] == ["w1"]


def test_run_makes_zero_fetches_or_errors_for_paused_shops_while_others_still_run(
    monkeypatch, capsys
):
    for var in (
        "CI",
        "CRAWL_RETAILERS",
        "CRAWL_SKIP_RETAILERS",
        "CRAWL_PROXY",
        "CRAWL_INCLUDE_PAUSED",
        "TEST_URL",
    ):
        monkeypatch.delenv(var, raising=False)

    raw_links = [
        {
            "id": "w1",
            "product_id": "p-w",
            "retailer": "Woolworths",
            "url": "https://www.woolworths.com.au/shop/productdetails/123",
            "products": {"name": "Vegemite", "target_price": None},
        },
        {
            "id": "b1",
            "product_id": "p-b",
            "retailer": "Big W",
            "url": "https://www.bigw.com.au/product/hot-wheels/p/723746",
            "products": {"name": "Hot Wheels", "target_price": None},
        },
        {
            "id": "c1",
            "product_id": "p-c",
            "retailer": "Coles",
            "url": "https://www.coles.com.au/product/vegemite-5998852",
            "products": {"name": "Vegemite", "target_price": None},
        },
    ]

    fetched_urls: list[str] = []
    inserted_prices: list[tuple[str, Decimal]] = []
    status_updates: list[tuple[str, str]] = []
    events: list[tuple[str, str, str | None]] = []
    finished_jobs: list[tuple[list[str], str]] = []

    monkeypatch.setattr(main, "create_supabase", lambda: object())
    monkeypatch.setattr(main, "claim_crawl_jobs", lambda sb: [{"id": "j1", "product_id": "p-w"}])
    monkeypatch.setattr(main, "select_links_for_run", lambda sb, jobs: raw_links)
    monkeypatch.setattr(main, "run_with_page", lambda handler: handler(object()))
    monkeypatch.setattr(
        main,
        "goto_with_retry",
        lambda page, url: (fetched_urls.append(url) or (200, None, None)),
    )
    monkeypatch.setattr(main, "extract_product_images", lambda page, url: (None, []))
    monkeypatch.setattr(
        main,
        "scrape_price",
        lambda page, url, retailer: (Decimal("7.50"), "JSON_LD", "in_stock"),
    )
    monkeypatch.setattr(main, "extract_page_heading", lambda page: "Vegemite 380g")
    monkeypatch.setattr(main, "update_pack_size", lambda sb, link_id, pack, prev: None)
    monkeypatch.setattr(
        main,
        "insert_price_history",
        lambda sb, *, link_id, price: inserted_prices.append((link_id, price)),
    )
    monkeypatch.setattr(
        main,
        "set_link_stock_status",
        lambda sb, *, link_id, status: status_updates.append((link_id, status)),
    )
    monkeypatch.setattr(
        main,
        "log_event",
        lambda sb, *, level, message, link_id=None: events.append((level, message, link_id)),
    )
    monkeypatch.setattr(main, "record_pending_retailers", lambda entries: [])
    monkeypatch.setattr(
        main,
        "finish_crawl_jobs",
        lambda sb, ids, status, error="": finished_jobs.append((list(ids), status)),
    )
    monkeypatch.setattr(main.time, "sleep", lambda _: None)

    main.run()

    # Zero fetches for Woolworths and Big W; Coles still runs.
    assert fetched_urls == ["https://www.coles.com.au/product/vegemite-5998852"]
    assert inserted_prices == [("c1", Decimal("7.50"))]
    assert status_updates == [("c1", "in_stock")]

    # No warning/error events and no events tied to paused links.
    assert all(level not in {"warning", "error"} for level, _, _ in events)
    assert all(link_id not in {"w1", "b1"} for _, _, link_id in events)

    # Paused-only job j1 finishes cleanly instead of re-queueing endlessly.
    assert (["j1"], "done") in finished_jobs
    assert not any(ids and status == "pending" for ids, status in finished_jobs)

    # Quiet info line logged at most once.
    out = capsys.readouterr().out
    assert out.count("Paused shops: woolworths, bigw (see paused-shops.json)") == 1
