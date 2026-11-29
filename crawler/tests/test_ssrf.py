"""SSRF guard tests for crawler/main.py. No network or browser."""

import socket

import pytest

import main


def _fake_addrinfo(ips):
    def _getaddrinfo(host, port, *args, **kwargs):
        return [
            (
                socket.AF_INET6 if ":" in ip else socket.AF_INET,
                socket.SOCK_STREAM,
                0,
                "",
                (ip, 0, 0, 0) if ":" in ip else (ip, 0),
            )
            for ip in ips
        ]

    return _getaddrinfo


def test_is_public_url_allows_public_ip(monkeypatch):
    monkeypatch.setattr(main.socket, "getaddrinfo", _fake_addrinfo(["93.184.216.34"]))
    assert main.is_public_url("https://www.kmart.com.au/product/123")
    assert main.is_public_url("http://www.bunnings.com.au:80/item_p123")
    assert main.is_public_url("https://www.bunnings.com.au:443/item_p123")


@pytest.mark.parametrize(
    "resolved_ip",
    [
        "127.0.0.1",
        "10.0.0.5",
        "169.254.169.254",
        "::1",
        "::ffff:10.0.0.1",
    ],
)
def test_is_public_url_rejects_non_global_resolved_ips(monkeypatch, resolved_ip):
    monkeypatch.setattr(main.socket, "getaddrinfo", _fake_addrinfo([resolved_ip]))
    assert not main.is_public_url("https://shop.example.com/item")


def test_is_public_url_rejects_mixed_public_and_private_dns(monkeypatch):
    monkeypatch.setattr(
        main.socket, "getaddrinfo", _fake_addrinfo(["93.184.216.34", "10.0.0.5"])
    )
    assert not main.is_public_url("https://shop.example.com/item")


@pytest.mark.parametrize(
    "url",
    [
        "http://localhost/admin",
        "http://localhost./admin",
        "http://sub.localhost/admin",
        "https://foo.internal/secret",
        "https://printer.local/",
        "https://router.lan/",
        "https://nas.home.arpa/",
        "http://intranet/status",
    ],
)
def test_is_public_url_rejects_local_hostnames_without_dns(monkeypatch, url):
    def _no_dns(*args, **kwargs):
        raise AssertionError("DNS must not be queried for blocked hostnames")

    monkeypatch.setattr(main.socket, "getaddrinfo", _no_dns)
    assert not main.is_public_url(url)


@pytest.mark.parametrize(
    "url",
    [
        "https://user:pass@www.kmart.com.au/product/1",
        "https://user@www.kmart.com.au/product/1",
        "https://www.kmart.com.au:8080/product/1",
        "http://www.kmart.com.au:8443/product/1",
        "file:///etc/passwd",
        "ftp://www.kmart.com.au/product/1",
        "javascript:alert(1)",
    ],
)
def test_is_public_url_rejects_userinfo_ports_and_non_http_schemes(monkeypatch, url):
    def _no_dns(*args, **kwargs):
        raise AssertionError("DNS must not be queried for rejected URLs")

    monkeypatch.setattr(main.socket, "getaddrinfo", _no_dns)
    assert not main.is_public_url(url)


def test_is_public_url_returns_false_on_dns_error(monkeypatch):
    def _fail(*args, **kwargs):
        raise socket.gaierror("NXDOMAIN")

    monkeypatch.setattr(main.socket, "getaddrinfo", _fail)
    assert not main.is_public_url("https://nonexistent.example.com/item")


def test_goto_with_retry_blocks_initial_and_redirected_non_public_urls(monkeypatch):
    class _FakePage:
        def __init__(self, final_url):
            self.url = final_url
            self.goto_calls = 0

        def goto(self, url, **kwargs):
            self.goto_calls += 1
            return type("Resp", (), {"status": 200})()

        def wait_for_timeout(self, ms):
            pass

    monkeypatch.setattr(main.socket, "getaddrinfo", _fake_addrinfo(["127.0.0.1"]))
    page = _FakePage("https://shop.example.com/item")
    with pytest.raises(ValueError, match="blocked non-public address"):
        main.goto_with_retry(page, "https://shop.example.com/item")
    assert page.goto_calls == 0

    def _dns_by_host(host, port, *args, **kwargs):
        ip = "93.184.216.34" if host == "shop.example.com" else "169.254.169.254"
        return [(socket.AF_INET, socket.SOCK_STREAM, 0, "", (ip, 0))]

    monkeypatch.setattr(main.socket, "getaddrinfo", _dns_by_host)
    redirected = _FakePage("http://169.254.169.254/latest/meta-data/")
    with pytest.raises(ValueError, match="blocked non-public address"):
        main.goto_with_retry(redirected, "https://shop.example.com/item")
    assert redirected.goto_calls == 1


def test_redact_url_userinfo_strips_credentials():
    assert (
        main._redact_url_userinfo("http://alice:s3cr3t@proxy.example.com:8080")
        == "http://proxy.example.com:8080"
    )
    assert (
        main._redact_url_userinfo("http://proxy.example.com:8080")
        == "http://proxy.example.com:8080"
    )
