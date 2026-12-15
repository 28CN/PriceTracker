"""Tests for Apify Actor wrapper and residential-proxy bandwidth saver."""

import json

import apify_runner
import main


def test_browser_mode_switches_to_launch_when_proxy_is_configured(monkeypatch):
    monkeypatch.delenv("CRAWL_BROWSER_MODE", raising=False)
    monkeypatch.delenv("CRAWL_PROXY", raising=False)
    assert main.browser_mode() == "cdp"

    monkeypatch.setenv("CRAWL_PROXY", "http://proxy.apify.com:8000")
    assert main.browser_mode() == "launch"

    monkeypatch.setenv("CRAWL_BROWSER_MODE", "cdp")
    assert main.browser_mode() == "cdp"


def test_want_block_heavy_assets_defaults_on_with_proxy(monkeypatch):
    monkeypatch.delenv("CRAWL_BLOCK_HEAVY_ASSETS", raising=False)
    monkeypatch.delenv("CRAWL_PROXY", raising=False)
    assert main.want_block_heavy_assets() is False

    monkeypatch.setenv("CRAWL_PROXY", "http://proxy.apify.com:8000")
    assert main.want_block_heavy_assets() is True

    monkeypatch.setenv("CRAWL_BLOCK_HEAVY_ASSETS", "0")
    assert main.want_block_heavy_assets() is False

    monkeypatch.delenv("CRAWL_PROXY", raising=False)
    monkeypatch.setenv("CRAWL_BLOCK_HEAVY_ASSETS", "1")
    assert main.want_block_heavy_assets() is True


def test_should_abort_asset_request_blocks_heavy_types_and_trackers_keeps_docs_and_css():
    assert main.should_abort_asset_request("image", "https://www.coles.com.au/img.jpg") is True
    assert main.should_abort_asset_request("font", "https://cdn.example.com/a.woff2") is True
    assert main.should_abort_asset_request("media", "https://cdn.example.com/v.mp4") is True
    assert (
        main.should_abort_asset_request("script", "https://www.googletagmanager.com/gtm.js")
        is True
    )
    assert (
        main.should_abort_asset_request("xhr", "https://region1.google-analytics.com/g/collect")
        is True
    )
    assert (
        main.should_abort_asset_request("document", "https://www.coles.com.au/product/123")
        is False
    )
    assert (
        main.should_abort_asset_request("stylesheet", "https://www.coles.com.au/app.css")
        is False
    )
    assert (
        main.should_abort_asset_request("script", "https://www.coles.com.au/_next/static/a.js")
        is False
    )


def test_build_apify_proxy_env_formats_au_residential_sticky_session():
    env = {
        "APIFY_PROXY_HOSTNAME": "proxy.apify.com",
        "APIFY_PROXY_PORT": "8000",
        "APIFY_PROXY_PASSWORD": "secret-pass",
        "ACTOR_RUN_ID": "abc-123_XYZ!",
    }
    proxy_vars = apify_runner.build_apify_proxy_env(
        env=env, use_residential=True, country="au"
    )
    assert proxy_vars == {
        "CRAWL_PROXY": "http://proxy.apify.com:8000",
        "CRAWL_PROXY_USERNAME": "groups-RESIDENTIAL,country-AU,session-abc123_XYZ",
        "CRAWL_PROXY_PASSWORD": "secret-pass",
    }

    assert apify_runner.build_apify_proxy_env(env={}) is None


def test_apply_actor_config_populates_defaults_and_respects_existing_env():
    env: dict[str, str] = {
        "APIFY_PROXY_PASSWORD": "tok",
        "ACTOR_RUN_ID": "run42",
    }
    apify_runner.apply_actor_config(
        {
            "priorityOwners": "ruoilin",
            "minAgeHours": 18,
            "headless": False,
        },
        env,
    )
    assert env["CRAWL_RETAILERS"] == apify_runner.DEFAULT_APIFY_RETAILERS
    assert env["CRAWL_PRIORITY_OWNERS"] == "ruoilin"
    assert env["CRAWL_SKIP_OWNERS"] == "demo-shop,*-test"
    assert env["CRAWL_MIN_AGE_HOURS"] == "18"
    assert env["CRAWL_SHOP_BLOCK_LIMIT"] == "3"
    assert env["CRAWL_BLOCK_HEAVY_ASSETS"] == "1"
    assert env["CRAWL_HEADLESS"] == "0"
    assert env["CRAWL_BROWSER_MODE"] == "launch"
    assert env["CRAWL_SAVE_SNAPSHOTS"] == "0"
    assert env["CRAWL_PROXY"] == "http://proxy.apify.com:8000"
    assert env["CRAWL_PROXY_USERNAME"] == "groups-RESIDENTIAL,country-AU,session-run42"


def test_load_actor_input_reads_local_storage_fallback(tmp_path):
    store_dir = tmp_path / "key_value_stores" / "default"
    store_dir.mkdir(parents=True)
    (store_dir / "INPUT.json").write_text(
        json.dumps({"onlyOwners": "ruoilin", "minAgeHours": 12}),
        encoding="utf-8",
    )
    loaded = apify_runner.load_actor_input(
        {"APIFY_LOCAL_STORAGE_DIR": str(tmp_path)}
    )
    assert loaded == {"onlyOwners": "ruoilin", "minAgeHours": 12}


def test_goto_with_retry_warms_each_origin_once(monkeypatch):
    main._WARMED_ORIGINS.clear()
    warmups: list[str] = []

    class _Resp:
        status = 200

    class _FakePage:
        url = "https://www.coles.com.au/product/1"

        def goto(self, url, wait_until=None, timeout=None):
            self.url = url
            return _Resp()

        def wait_for_timeout(self, ms):
            pass

    monkeypatch.setattr(main, "is_public_url", lambda url: True)
    monkeypatch.setattr(main, "detect_block", lambda page: None)
    monkeypatch.setattr(
        main, "_human_like_warmup", lambda page, origin: warmups.append(origin)
    )

    page = _FakePage()
    main.goto_with_retry(page, "https://www.coles.com.au/product/1")
    main.goto_with_retry(page, "https://www.coles.com.au/product/2")
    main.goto_with_retry(page, "https://www.target.com.au/p/3")

    assert warmups == ["https://www.coles.com.au", "https://www.target.com.au"]
