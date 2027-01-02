"""Tests for Kmart Constructor.io pricing and CI retailer filtering. No network."""

import io
import json
import urllib.error
from datetime import date
from decimal import Decimal

import pytest

import main


SAMPLE_RESULT = {
    "data": {
        "id": "P_5621682",
        "variation_id": "5621682",
        "price": 2,
        "url": "/product/hot-wheels-basic-car-assorted-5621682/",
        "prices": [
            {
                "type": "list",
                "amount": "2.00",
                "startDate": "1899-12-30",
                "endDate": "9999-12-31",
            },
            {
                "type": "promo",
                "amount": "1.00",
                "startDate": "2025-12-04",
                "endDate": "2025-12-17",
            },
        ],
    }
}


@pytest.mark.parametrize(
    "url, expected",
    [
        (
            "https://www.kmart.com.au/product/hot-wheels-basic-car-assorted-5621682/",
            "5621682",
        ),
        (
            "https://www.kmart.com.au/product/hot-wheels-hauling-rig-assorted-42606147/?sku=42606147&utm_source=google",
            "42606147",
        ),
        (
            "https://kmart.com.au/product/hot-wheels-basic-car-assorted-5621682",
            "5621682",
        ),
        (
            "https://www.kmart.com.au/product/hot-wheels-basic-car-assorted-5621682/?sku=9999999",
            "9999999",
        ),
        (
            "https://www.kmart.com.au/product/hot-wheels-basic-car-assorted-5621682/?sku=notdigits",
            "5621682",
        ),
        (
            "https://www.target.com.au/product/hot-wheels-basic-car-assorted-5621682/",
            None,
        ),
        (
            "https://evilkmart.com.au/product/hot-wheels-basic-car-assorted-5621682/",
            None,
        ),
        ("https://www.kmart.com.au/p/1", None),
        ("https://www.kmart.com.au/category/toys/", None),
        ("", None),
    ],
)
def test_kmart_sku_from_url(url, expected):
    assert main.kmart_sku_from_url(url) == expected


def test_kmart_price_expired_promo_uses_list_price():
    payload = {"response": {"results": [SAMPLE_RESULT]}}
    assert main.kmart_price_from_constructor(
        payload, "5621682", date(2025, 12, 18)
    ) == Decimal("2.00")


def test_kmart_price_active_promo_uses_promo_price():
    payload = {"response": {"results": [SAMPLE_RESULT]}}
    assert main.kmart_price_from_constructor(
        payload, "5621682", date(2025, 12, 10)
    ) == Decimal("1.00")
    # Inclusive start/end boundaries
    assert main.kmart_price_from_constructor(
        payload, "5621682", date(2025, 12, 4)
    ) == Decimal("1.00")
    assert main.kmart_price_from_constructor(
        payload, "5621682", date(2025, 12, 17)
    ) == Decimal("1.00")


def test_kmart_price_picks_lowest_active_promo_sale_or_clearance():
    payload = {
        "response": {
            "results": [
                {
                    "data": {
                        "id": "P_12345",
                        "price": 10,
                        "prices": [
                            {"type": "list", "amount": "10.00"},
                            {
                                "type": "sale",
                                "amount": "7.50",
                                "startDate": "2025-12-01",
                                "endDate": "2025-12-31",
                            },
                            {
                                "type": "clearance",
                                "amount": "5.00",
                                "startDate": "2025-12-05",
                                "endDate": "2025-12-20",
                            },
                        ],
                    }
                }
            ]
        }
    }
    assert main.kmart_price_from_constructor(
        payload, "12345", date(2025, 12, 10)
    ) == Decimal("5.00")


def test_kmart_price_no_matching_sku_returns_none():
    payload = {"response": {"results": [SAMPLE_RESULT]}}
    assert main.kmart_price_from_constructor(
        payload, "9999999", date(2025, 12, 10)
    ) is None


def test_kmart_price_missing_prices_falls_back_to_data_price():
    payload = {
        "response": {
            "results": [
                {
                    "data": {
                        "id": "P_5621682",
                        "variation_id": "5621682",
                        "price": 2,
                    }
                }
            ]
        }
    }
    assert main.kmart_price_from_constructor(
        payload, "5621682", date(2025, 12, 10)
    ) == Decimal("2.00")


def test_kmart_price_rejects_zero_price():
    payload = {
        "response": {
            "results": [
                {
                    "data": {
                        "id": "P_5621682",
                        "price": 0,
                        "prices": [{"type": "list", "amount": "0.00"}],
                    }
                }
            ]
        }
    }
    assert main.kmart_price_from_constructor(
        payload, "5621682", date(2025, 12, 10)
    ) is None


def test_fetch_kmart_price_sends_headers_and_handles_errors(monkeypatch, capsys):
    captured = {}

    class _FakeResponse(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def _fake_urlopen(request, timeout=None):
        captured["url"] = request.full_url
        captured["headers"] = dict(request.header_items())
        captured["timeout"] = timeout
        body = json.dumps({"response": {"results": [SAMPLE_RESULT]}}).encode("utf-8")
        return _FakeResponse(body)

    monkeypatch.setattr(main.urllib.request, "urlopen", _fake_urlopen)
    monkeypatch.setattr(main, "_sydney_today", lambda: date(2025, 12, 10))

    price = main.fetch_kmart_price("5621682")
    assert price == Decimal("1.00")
    assert captured["timeout"] == 15
    assert "ac.cnstrc.com/search/5621682" in captured["url"]
    assert captured["headers"].get("Accept") == "application/json"
    assert "Mozilla/5.0" in (captured["headers"].get("User-agent") or "")

    def _fail_urlopen(request, timeout=None):
        raise OSError("boom")

    monkeypatch.setattr(main.urllib.request, "urlopen", _fail_urlopen)
    monkeypatch.setattr(main.time, "sleep", lambda _: None)
    assert main.fetch_kmart_price("5621682") is None
    assert "[WARN]" in capsys.readouterr().out


def test_fetch_kmart_price_retries_once_after_a_failure(monkeypatch):
    calls = []
    sleeps = []

    class _FakeResponse(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def _flaky_urlopen(request, timeout=None):
        calls.append(1)
        if len(calls) == 1:
            raise OSError("timed out")
        body = json.dumps({"response": {"results": [SAMPLE_RESULT]}}).encode("utf-8")
        return _FakeResponse(body)

    monkeypatch.setattr(main.urllib.request, "urlopen", _flaky_urlopen)
    monkeypatch.setattr(main, "_sydney_today", lambda: date(2025, 12, 10))
    monkeypatch.setattr(main.time, "sleep", sleeps.append)
    before = main.RETRY_TALLY.count

    assert main.fetch_kmart_price("5621682") == Decimal("1.00")
    assert len(calls) == 2
    assert len(sleeps) == 1  # one back-off, between the two tries
    assert main.RETRY_TALLY.count - before == 1


def test_fetch_kmart_price_gives_up_after_two_tries(monkeypatch):
    calls = []

    def _fail_urlopen(request, timeout=None):
        calls.append(1)
        raise OSError("boom")

    monkeypatch.setattr(main.urllib.request, "urlopen", _fail_urlopen)
    monkeypatch.setattr(main.time, "sleep", lambda _: None)
    assert main.fetch_kmart_price("5621682") is None
    assert len(calls) == main.KMART_API_ATTEMPTS == 2


@pytest.mark.parametrize("status", [400, 403, 404, 410])
def test_fetch_kmart_price_does_not_retry_permanent_4xx(monkeypatch, status):
    calls = []
    sleeps = []

    def _http_4xx(request, timeout=None):
        calls.append(1)
        raise urllib.error.HTTPError(
            request.full_url, status, f"HTTP {status}", hdrs={}, fp=None
        )

    monkeypatch.setattr(main.urllib.request, "urlopen", _http_4xx)
    monkeypatch.setattr(main.time, "sleep", sleeps.append)
    before = main.RETRY_TALLY.count

    assert main.fetch_kmart_price("5621682") is None
    assert len(calls) == 1
    assert sleeps == []
    assert main.RETRY_TALLY.count == before


def test_fetch_kmart_price_retries_transient_http_and_respects_deadline(monkeypatch):
    calls = []
    sleeps = []

    class _FakeResponse(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def _transient_then_ok(request, timeout=None):
        calls.append(1)
        if len(calls) == 1:
            raise urllib.error.HTTPError(
                request.full_url, 502, "Bad Gateway", hdrs={}, fp=None
            )
        body = json.dumps({"response": {"results": [SAMPLE_RESULT]}}).encode("utf-8")
        return _FakeResponse(body)

    monkeypatch.setattr(main.urllib.request, "urlopen", _transient_then_ok)
    monkeypatch.setattr(main, "_sydney_today", lambda: date(2025, 12, 10))
    monkeypatch.setattr(main.time, "sleep", sleeps.append)

    assert main.fetch_kmart_price("5621682") == Decimal("1.00")
    assert len(calls) == 2
    assert len(sleeps) == 1

    # Once the deadline has passed, do not sleep or retry.
    calls.clear()
    sleeps.clear()
    monkeypatch.setattr(main.time, "monotonic", lambda: 200.0)
    assert main.fetch_kmart_price("5621682", deadline=100.0) is None
    assert len(calls) == 1
    assert sleeps == []


def test_filter_links_keeps_kmart_sku_and_drops_target_in_ci(monkeypatch, capsys):
    monkeypatch.delenv("CRAWL_RETAILERS", raising=False)
    monkeypatch.delenv("CRAWL_PROXY", raising=False)
    monkeypatch.setenv("CI", "1")
    monkeypatch.setenv("CRAWL_SKIP_RETAILERS", "kmart,target,bigw")

    links = [
        {
            "id": "k1",
            "retailer": "Kmart",
            "url": "https://www.kmart.com.au/product/hot-wheels-basic-car-assorted-5621682/",
        },
        {
            "id": "k2",
            "retailer": "Kmart",
            "url": "https://www.kmart.com.au/p/no-sku",
        },
        {
            "id": "t1",
            "retailer": "Target",
            "url": "https://www.target.com.au/p/hot-wheels/12345",
        },
        {
            "id": "b1",
            "retailer": "Big W",
            "url": "https://www.bigw.com.au/product/hot-wheels/p/12345",
        },
        {
            "id": "m1",
            "retailer": "Myer",
            "url": "https://www.myer.com.au/p/item",
        },
    ]

    kept = main.filter_links_by_retailer(links)
    assert [row["id"] for row in kept] == ["k1", "m1"]

    out = capsys.readouterr().out
    assert "[INFO] CI skip" in out
    assert "kmart" not in out.lower()
    assert "target" in out.lower()
    assert "bigw" in out.lower()


def test_filter_links_crawl_retailers_still_filters_kmart(monkeypatch):
    monkeypatch.setenv("CI", "1")
    monkeypatch.setenv("CRAWL_RETAILERS", "myer")
    monkeypatch.delenv("CRAWL_SKIP_RETAILERS", raising=False)

    links = [
        {
            "id": "k1",
            "retailer": "Kmart",
            "url": "https://www.kmart.com.au/product/hot-wheels-basic-car-assorted-5621682/",
        },
        {
            "id": "m1",
            "retailer": "Myer",
            "url": "https://www.myer.com.au/p/item",
        },
    ]

    kept = main.filter_links_by_retailer(links)
    assert [row["id"] for row in kept] == ["m1"]


def test_kmart_image_and_onepass_seller_offer_handling():
    # SKU 43531288 (LEGO 11039): Kmart out of stock, stale $0.70 list stub,
    # fulfilled by Target ($12) + Marketplace ($14.98) on kmart.com.au.
    onepass_payload = {
        "response": {
            "results": [
                {
                    "data": {
                        "id": "P_43531288",
                        "variation_id": "43531288",
                        "price": 12,
                        "image_url": "https://assets.kmart.com.au/transform/834db344/43531288-1",
                        "Seller": ["Target", "Marketplace"],
                        "prices": [{"type": "list", "amount": "0.70"}],
                        "offers": [
                            {"shopId": 2000, "shopName": "Target", "prices": [{"originPrice": 12}]},
                            {"shopId": 2303, "shopName": "Tate's Toys", "prices": [{"originPrice": 14.98}]},
                        ],
                    }
                }
            ]
        }
    }
    assert main.kmart_price_from_constructor(
        onepass_payload, "43531288", date(2027, 1, 2)
    ) == Decimal("12.00")
    assert (
        main.kmart_image_from_constructor(onepass_payload, "43531288")
        == "https://assets.kmart.com.au/transform/834db344/43531288-1"
    )

    # Marketplace-only scalper listing when Kmart & Target are both out of stock -> None.
    scalper_only = {
        "response": {
            "results": [
                {
                    "data": {
                        "id": "P_43584376",
                        "price": 87.48,
                        "Seller": ["Marketplace"],
                        "prices": [{"type": "list", "amount": "45.00"}],
                        "offers": [
                            {"shopId": 2303, "shopName": "Tate's Toys", "prices": [{"originPrice": 87.48}]},
                        ],
                    }
                }
            ]
        }
    }
    assert main.kmart_price_from_constructor(
        scalper_only, "43584376", date(2027, 1, 2)
    ) is None


def test_target_product_from_url_and_strict_constructor_matching():
    assert main.target_product_from_url(
        "https://www.target.com.au/p/lego-classic-creative-food-friends-11-39/70761924?region_id=102050"
    ) == ("lego-classic-creative-food-friends-11-39", "70761924")
    assert main.target_product_from_url("https://www.target.com.au/c/toys/W123") is None
    assert main.target_product_from_url("https://eviltarget.com.au/p/foo/123") is None

    payload = {
        "response": {
            "results": [
                {
                    "value": "LEGO Classic Creative Food Friends 11039",
                    "data": {
                        "image_url": "https://assets.kmart.com.au/transform/11039.jpg",
                        "offers": [
                            {"shopId": 2000, "shopName": "Target", "prices": [{"originPrice": 12}]},
                        ],
                    },
                },
                {
                    "value": "LEGO Minifigures Shrek Series 71053",
                    "data": {
                        "image_url": "https://assets.kmart.com.au/transform/71053.jpg",
                        "offers": [
                            {"shopId": 2000, "shopName": "Target", "prices": [{"originPrice": 5}]},
                        ],
                    },
                },
                {
                    "value": "VTech Bluey Toot-Toot Drivers Big Heeler 4WD",
                    "data": {
                        "image_url": "https://assets.kmart.com.au/transform/toottoot.jpg",
                        "offers": [
                            {"shopId": 2000, "shopName": "Target", "prices": [{"originPrice": 29}]},
                        ],
                    },
                },
                {
                    "value": "Tomy Bluey Toddler Utensils 2 Pack - Multi",
                    "data": {
                        "image_url": "https://assets.kmart.com.au/transform/utensils.jpg",
                        "offers": [
                            {"shopId": 2000, "shopName": "Target", "prices": [{"originPrice": 7}]},
                        ],
                    },
                },
            ]
        }
    }

    # Zero-restored model 11-39 -> 11039 matches cleanly.
    assert main.target_quote_from_constructor(
        payload, "lego-classic-creative-food-friends-11-39"
    ) == (Decimal("12.00"), "https://assets.kmart.com.au/transform/11039.jpg")

    # Mismatched series 71-52 (71052) vs 71053 is strictly rejected.
    assert main.target_quote_from_constructor(
        payload, "lego-minifigures-series-29-71-52"
    ) == (None, None)

    # Partial overlap (Big Heeler 4WD plush vs Toot-Toot Drivers) is rejected.
    assert main.target_quote_from_constructor(
        payload, "bluey-buddies-big-heeler-4wd-bluey-plush"
    ) == (None, None)

    # Pack-size match works for 2-pack utensils, but rejects 4-pack slug.
    assert main.target_quote_from_constructor(
        payload, "bluey-toddler-utensils-2-pack"
    ) == (Decimal("7.00"), "https://assets.kmart.com.au/transform/utensils.jpg")
    assert main.target_quote_from_constructor(
        payload, "bluey-toddler-utensils-4-pack"
    ) == (None, None)


def test_filter_links_default_ci_keeps_target_and_skips_coles_repco_autobarn(monkeypatch):
    for var in ("CRAWL_RETAILERS", "CRAWL_SKIP_RETAILERS", "CRAWL_PROXY"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("CI", "1")

    links = [
        {"id": "k1", "retailer": "Kmart", "url": "https://www.kmart.com.au/product/car-5621682/"},
        {"id": "t1", "retailer": "Target", "url": "https://www.target.com.au/p/car/10439616"},
        {"id": "b1", "retailer": "b.box", "url": "https://bbox.com.au/products/bottle"},
        {"id": "c1", "retailer": "Coles", "url": "https://www.coles.com.au/product/milk-1"},
        {"id": "r1", "retailer": "Repco", "url": "https://www.repco.com.au/p/A1"},
        {"id": "a1", "retailer": "Autobarn", "url": "https://www.autobarn.com.au/ab/p/AC1"},
    ]
    kept = main.filter_links_by_retailer(links)
    assert [row["id"] for row in kept] == ["k1", "t1", "b1"]


def test_run_saves_kmart_thumbnails_and_rescues_blocked_target_via_api(monkeypatch):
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
            "url": "https://www.kmart.com.au/product/bluey-plush-43439157/",
            "products": {"name": "Bluey Plush", "target_price": None},
        },
        {
            "id": "t1",
            "product_id": "p2",
            "retailer": "Target",
            "url": "https://www.target.com.au/p/bluey-toddler-utensils-2-pack/73322214",
            "products": {"name": "Bluey Utensils", "target_price": None},
        },
    ]
    saved_images: list[tuple[str, str]] = []
    inserted: list[tuple[str, Decimal]] = []

    class _FakePage:
        url = "https://www.target.com.au/p/bluey-toddler-utensils-2-pack/73322214"

    def _fake_kmart(sku):
        main._LAST_KMART_IMAGES[str(sku)] = "https://assets.kmart.com.au/transform/bluey.jpg"
        return Decimal("15.00")

    monkeypatch.setattr(main, "create_supabase", lambda: object())
    monkeypatch.setattr(main, "claim_crawl_jobs", lambda sb: [])
    monkeypatch.setattr(main, "select_links_for_run", lambda sb, jobs: raw_links)
    monkeypatch.setattr(main, "fetch_kmart_price", _fake_kmart)
    monkeypatch.setattr(
        main,
        "fetch_target_quote",
        lambda url: (Decimal("7.00"), "https://assets.kmart.com.au/transform/utensils.jpg"),
    )
    monkeypatch.setattr(main, "run_with_page", lambda handler: handler(_FakePage()))
    monkeypatch.setattr(main, "goto_with_retry", lambda page, url: (429, None, "HTTP 429"))
    monkeypatch.setattr(main, "extract_product_images", lambda page, url: (None, []))
    monkeypatch.setattr(main, "scrape_price", lambda page, url, retailer: (None, "NONE", "unknown"))
    monkeypatch.setattr(
        main,
        "set_link_image",
        lambda sb, *, link_id, image_url, candidates: saved_images.append((link_id, image_url)),
    )
    monkeypatch.setattr(
        main,
        "insert_price_history",
        lambda sb, *, link_id, price: inserted.append((link_id, price)),
    )
    monkeypatch.setattr(main, "set_link_stock_status", lambda sb, *, link_id, status: None)
    monkeypatch.setattr(main, "log_event", lambda sb, *, level, message, link_id=None: None)
    monkeypatch.setattr(main, "record_pending_retailers", lambda entries: [])
    monkeypatch.setattr(main, "finish_crawl_jobs", lambda sb, ids, status, error="": None)
    monkeypatch.setattr(main.time, "sleep", lambda _: None)

    main.run()

    assert saved_images == [
        ("k1", "https://assets.kmart.com.au/transform/bluey.jpg"),
        ("t1", "https://assets.kmart.com.au/transform/utensils.jpg"),
    ]
    assert inserted == [
        ("k1", Decimal("15.00")),
        ("t1", Decimal("7.00")),
    ]

