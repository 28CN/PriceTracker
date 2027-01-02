"""Crawls Australian retailer pages and records prices in Supabase.

Run it plain to crawl every active link:
    python crawler/main.py

Filter it with environment variables:
    CRAWL_PRODUCT_ID / CRAWL_LINK_ID   only crawl one product or one link
    TEST_URL                           parse a single page and print the result

Unknown shops are still attempted: JSON-LD, Shopify /products/*.json, then
generic price CSS. Hosts that still fail are listed in pending-retailers.json.

Manual refreshes are rows in crawl_jobs. This process claims pending rows,
crawls them, and marks them done. A later runner can claim the same table
without losing a request that the previous runner could not start.
"""

import fnmatch
import ipaddress
import json
import os
import random
import re
import shutil
import socket
import subprocess
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from decimal import InvalidOperation as DecimalInvalidOperation
from pathlib import Path
from typing import Any, Iterable, Iterator, Optional, Tuple
from urllib.parse import parse_qs, quote, urlparse, urlunparse
from zoneinfo import ZoneInfo

import httpx
from dotenv import load_dotenv
from playwright.sync_api import sync_playwright
from supabase import create_client
from supabase.lib.client_options import SyncClientOptions

from crawl_health import (
    RetryTally,
    backoff_delay,
    budget_exhausted,
    format_health_markdown,
    format_shop_summary,
    is_permanent_client_error,
    is_transient_status,
    new_shop_bucket,
    split_budget_jobs,
    time_budget_seconds,
    write_step_summary,
)
from paused_shops import (
    PAUSED_SHOPS_PATH,
    include_paused_env,
    is_shop_paused,
    load_paused_shops,
    normalise_shop_key,
)

try:
    from playwright_stealth import Stealth  # playwright-stealth v2.x
except Exception:
    Stealth = None

try:
    from playwright_stealth import stealth_sync  # playwright-stealth v1.x
except Exception:
    stealth_sync = None


PRICE_KEYS = {"price", "lowprice", "amount"}


def get_env(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


SKEW_RETRY_DELAYS = (0.3, 0.9, 2.0)


class ClockSkewRetryTransport(httpx.BaseTransport):
    """Retry Supabase's transient "JWT issued at future" (PGRST303) refusals.

    sb_secret_ keys are exchanged for a gateway-minted JWT whose iat can land
    slightly ahead of PostgREST's clock; the same request passes a moment later.
    """

    def __init__(self) -> None:
        self._inner = httpx.HTTPTransport()

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        response = self._inner.handle_request(request)
        for delay in SKEW_RETRY_DELAYS:
            if response.status_code not in (401, 403):
                return response
            response.read()
            if "PGRST303" not in response.text and "issued at future" not in response.text:
                return response
            response.close()
            print(f"[WARN] Supabase clock skew (PGRST303); retrying in {delay}s")
            time.sleep(delay)
            response = self._inner.handle_request(request)
        return response

    def close(self) -> None:
        self._inner.close()


def create_supabase():
    http_client = httpx.Client(
        transport=ClockSkewRetryTransport(),
        timeout=120,
        follow_redirects=True,
    )
    return create_client(
        get_env("SUPABASE_URL"),
        get_env("SUPABASE_SERVICE_ROLE_KEY"),
        options=SyncClientOptions(httpx_client=http_client),
    )


def parse_price_decimal(text: Any) -> Optional[Decimal]:
    """Pull a plain 2dp figure out of anything that looks like AU money."""

    if text is None:
        return None

    s = re.sub(r"\s+", " ", str(text)).strip().replace("\u00a0", " ")
    if not s:
        return None

    match = re.search(
        r"(?<!\d)(\d{1,3}(?:,\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?!\d)",
        s,
    )
    if not match:
        return None

    raw = match.group(1)

    if "," in raw and "." in raw:
        if raw.rfind(".") > raw.rfind(","):
            raw = raw.replace(",", "")
        else:
            raw = raw.replace(".", "").replace(",", ".")
    elif "," in raw:
        # A lone comma is a thousands separator when three digits follow it.
        raw = raw.replace(",", "") if re.search(r",\d{3}(?!\d)", raw) else raw.replace(",", ".")

    try:
        return Decimal(raw).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except (DecimalInvalidOperation, ValueError, ArithmeticError):
        return None


_PACK_UNIT_MAP = {
    "g": "g",
    "gram": "g",
    "grams": "g",
    "kg": "kg",
    "kilogram": "kg",
    "kilograms": "kg",
    "ml": "ml",
    "millilitre": "ml",
    "millilitres": "ml",
    "milliliter": "ml",
    "milliliters": "ml",
    "l": "L",
    "litre": "L",
    "litres": "L",
    "liter": "L",
    "liters": "L",
    "pack": "pack",
    "packs": "pack",
    "pk": "pack",
}

_PACK_SIZE_RE = re.compile(
    r"(?<![\w.])"
    r"(?:"
    r"(?:(?P<mult>\d+)\s*[x×]\s*)?(?P<num>\d+(?:\.\d+)?)\s*"
    r"(?P<unit>kilograms?|kg|grams?|g|millilitres?|milliliters?|ml|litres?|liters?|l)"
    r"|"
    r"(?P<pack_num>\d+)\s*-?\s*(?P<pack_unit>packs?|pk)"
    r")"
    r"(?![\w])",
    re.IGNORECASE,
)

_PACK_VALUE_RE = re.compile(
    r"^\s*(?:(?P<mult>\d+)\s*[x×]\s*)?(?P<num>\d+(?:\.\d+)?)\s*(?P<unit>kg|g|ml|l|pack)\s*$",
    re.IGNORECASE,
)


def _format_pack_number(raw: str) -> Optional[str]:
    try:
        val = Decimal(raw)
    except (DecimalInvalidOperation, ValueError):
        return None
    if val <= 0:
        return None
    formatted = format(val.normalize(), "f")
    if "." in formatted:
        formatted = formatted.rstrip("0").rstrip(".")
    return formatted or None


def parse_pack_size(text: str) -> Optional[str]:
    """Find the last pack size in a product title, normalised as '<number> <unit>'."""

    if not text or not isinstance(text, str):
        return None

    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return None

    result: Optional[str] = None
    for match in _PACK_SIZE_RE.finditer(cleaned):
        pack_num = match.group("pack_num")
        if pack_num is not None:
            num = _format_pack_number(pack_num)
            if not num:
                continue
            candidate = f"{num} pack"
        else:
            num = _format_pack_number(match.group("num"))
            unit = _PACK_UNIT_MAP.get(match.group("unit").lower())
            if not num or not unit:
                continue
            mult_raw = match.group("mult")
            if mult_raw is not None:
                mult = _format_pack_number(mult_raw)
                if not mult:
                    continue
                candidate = f"{mult} x {num} {unit}"
            else:
                candidate = f"{num} {unit}"

        if len(candidate) <= 40:
            result = candidate

    return result


def pack_size_value(size: str) -> Optional[Tuple[float, str]]:
    """Return a comparable (base_amount, unit_family) in g, ml or pack."""

    if not size or not isinstance(size, str):
        return None

    match = _PACK_VALUE_RE.match(size)
    if not match:
        return None

    try:
        mult = float(match.group("mult")) if match.group("mult") is not None else 1.0
        num = float(match.group("num"))
    except ValueError:
        return None

    if mult <= 0 or num <= 0:
        return None

    total = mult * num
    unit = match.group("unit").lower()
    if unit == "kg":
        return total * 1000.0, "g"
    if unit == "g":
        return total, "g"
    if unit == "l":
        return total * 1000.0, "ml"
    if unit == "ml":
        return total, "ml"
    if unit == "pack":
        return total, "pack"
    return None


def decide_pack_update(
    old: Optional[str],
    new: Optional[str],
    *,
    now: Optional[str] = None,
) -> Optional[dict]:
    """Decide which pack_size columns to update on tracked_links, or None."""

    new_clean = new.strip() if isinstance(new, str) else ""
    if not new_clean:
        return None

    old_clean = old.strip() if isinstance(old, str) else ""
    if not old_clean:
        return {"pack_size": new_clean}

    if old_clean == new_clean:
        return None

    old_val = pack_size_value(old_clean)
    new_val = pack_size_value(new_clean)
    if old_val is not None and new_val is not None and old_val[1] == new_val[1]:
        old_amt, _ = old_val
        new_amt, _ = new_val
        if new_amt < old_amt * 0.99:
            return {
                "pack_size": new_clean,
                "previous_pack_size": old_clean,
                "pack_size_changed_at": now or datetime.now(timezone.utc).isoformat(),
            }
        if new_amt > old_amt * 1.01:
            return _pack_reset(new_clean)
        return None

    return _pack_reset(new_clean)


def _pack_reset(size: str) -> dict:
    # Bigger again or a different kind of size: clear any old "Smaller pack" flag.
    return {"pack_size": size, "previous_pack_size": None, "pack_size_changed_at": None}


def iter_json_ld_nodes(node: Any) -> Iterator[dict]:
    """Walk a JSON-LD document, including @graph and nested item lists."""

    if isinstance(node, list):
        for item in node:
            yield from iter_json_ld_nodes(item)
        return

    if not isinstance(node, dict):
        return

    yield node

    for key in ("@graph", "mainEntity", "itemListElement", "hasVariant"):
        if key in node:
            yield from iter_json_ld_nodes(node[key])


def node_is_product(node: dict) -> bool:
    raw_type = node.get("@type")
    types = raw_type if isinstance(raw_type, list) else [raw_type]
    return any(isinstance(t, str) and "product" in t.lower() for t in types)


def _availability_token(value: Any) -> str:
    if isinstance(value, dict):
        value = value.get("@id") or value.get("name") or ""
    return (
        str(value or "")
        .lower()
        .replace("https://schema.org/", "")
        .replace("http://schema.org/", "")
    )


def offer_stock(offers: Any) -> str:
    """in_stock / unavailable / unknown from schema.org Offer.availability."""

    found_unavailable = False
    found_in_stock = False
    for candidate in offers if isinstance(offers, list) else [offers]:
        if not isinstance(candidate, dict):
            continue
        token = _availability_token(candidate.get("availability"))
        if not token:
            continue
        if any(
            key in token
            for key in ("outofstock", "soldout", "discontinued", "outofbusiness")
        ):
            found_unavailable = True
        elif any(
            key in token
            for key in (
                "instock",
                "limitedavailability",
                "preorder",
                "presale",
                "onlineonly",
                "instoreonly",
                "backorder",
            )
        ):
            found_in_stock = True

    if found_unavailable and not found_in_stock:
        return "unavailable"
    if found_in_stock:
        return "in_stock"
    return "unknown"


def _page_url_key(url: str) -> Tuple[str, str]:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower().removeprefix("www.")
    path = (parsed.path or "").rstrip("/").lower()
    return host, path


def url_matches_page(candidate: Any, page_url: str) -> bool:
    if not isinstance(candidate, str) or not candidate.startswith("http"):
        return False
    try:
        return _page_url_key(candidate) == _page_url_key(page_url)
    except Exception:
        return False


def product_matches_page(node: dict, page_url: str) -> bool:
    if url_matches_page(node.get("@id"), page_url) or url_matches_page(node.get("url"), page_url):
        return True
    offers = node.get("offers")
    for offer in offers if isinstance(offers, list) else [offers]:
        if isinstance(offer, dict) and url_matches_page(offer.get("url"), page_url):
            return True
    return False


def price_from_offers(offers: Any) -> Optional[Decimal]:
    for candidate in offers if isinstance(offers, list) else [offers]:
        if not isinstance(candidate, dict):
            continue

        for key in ("price", "lowPrice"):
            if key in candidate:
                parsed = parse_price_decimal(candidate.get(key))
                if parsed and parsed > 0:
                    return parsed

        spec = candidate.get("priceSpecification")
        if spec is not None:
            parsed = price_from_offers(spec)
            if parsed:
                return parsed

    return None


def walk_price_like_values(node: Any) -> Iterable[Any]:
    if isinstance(node, dict):
        for key, value in node.items():
            if str(key).lower() in PRICE_KEYS:
                yield value
            yield from walk_price_like_values(value)
    elif isinstance(node, list):
        for item in node:
            yield from walk_price_like_values(item)


def extract_json_ld(page, page_url: str) -> Tuple[Optional[Decimal], str, bool]:
    """Price and stock for the product that matches this URL.

    Related-item carousels often embed their own Product nodes / price CSS.
    Using the first price on the page is how an unavailable Coles item was
    recorded as $3.50 from "Customers also purchased".
    """

    try:
        blocks = page.locator('script[type="application/ld+json"]').all_text_contents()
    except Exception:
        return None, "unknown", False

    documents = []
    for block in blocks:
        block = (block or "").strip()
        if not block:
            continue
        try:
            documents.append(json.loads(block))
        except Exception:
            continue

    products: list = []
    for document in documents:
        for node in iter_json_ld_nodes(document):
            if node_is_product(node):
                products.append(node)

    if not products:
        return None, "unknown", False

    matched = next((node for node in products if product_matches_page(node, page_url)), None)
    primary = matched or (products[0] if len(products) == 1 else None)
    if primary is None:
        return None, "unknown", False

    stock = offer_stock(primary.get("offers")) if "offers" in primary else "unknown"
    price = price_from_offers(primary.get("offers")) if "offers" in primary else None
    if price is None:
        for value in walk_price_like_values(primary):
            if isinstance(value, (int, float, str)):
                parsed = parse_price_decimal(value)
                if parsed and parsed > 0:
                    price = parsed
                    break

    return price, stock, True


def _absolute_http_url(value: str, page_url: str) -> Optional[str]:
    raw = value.strip()
    if raw.startswith("//"):
        raw = "https:" + raw
    elif raw.startswith("/"):
        parsed = urlparse(page_url)
        raw = f"{parsed.scheme}://{parsed.netloc}{raw}"
    if raw.startswith("http://") or raw.startswith("https://"):
        return raw
    return None


def _collect_image_urls(value: Any, page_url: str, out: list) -> None:
    if isinstance(value, str):
        url = _absolute_http_url(value, page_url)
        if url:
            out.append(url)
        return
    if isinstance(value, list):
        for item in value:
            _collect_image_urls(item, page_url, out)
        return
    if isinstance(value, dict):
        for key in ("url", "contentUrl", "src", "@id"):
            if key in value:
                _collect_image_urls(value.get(key), page_url, out)


MAX_IMAGE_CANDIDATES = 12


def _clean_image_urls(urls: list) -> list:
    """Dedupe in gallery order and drop icons and placeholders."""

    cleaned: list = []
    seen = set()
    for url in urls:
        if not isinstance(url, str) or url in seen:
            continue
        lowered = url.lower()
        if any(
            token in lowered
            for token in ("sprite", "favicon", "logo", "placeholder", "1x1", "pixel.gif")
        ):
            continue
        seen.add(url)
        cleaned.append(url)
    return cleaned


def _prefer_product_image(urls: list) -> Optional[str]:
    """PNG first, then WebP, then JPEG."""

    cleaned = _clean_image_urls(urls)
    if not cleaned:
        return None

    def rank(url: str) -> int:
        path = urlparse(url).path.lower()
        if ".png" in path:
            return 0
        if ".webp" in path:
            return 1
        if ".jpg" in path or ".jpeg" in path:
            return 2
        return 3

    return min(cleaned, key=rank)


def _json_ld_documents(page) -> list:
    try:
        blocks = page.locator('script[type="application/ld+json"]').all_text_contents()
    except Exception:
        return []

    documents = []
    for block in blocks:
        block = (block or "").strip()
        if not block:
            continue
        try:
            documents.append(json.loads(block))
        except Exception:
            continue
    return documents


def _primary_product_node(page, page_url: str) -> Optional[dict]:
    products: list = []
    for document in _json_ld_documents(page):
        for node in iter_json_ld_nodes(document):
            if node_is_product(node):
                products.append(node)
    if not products:
        return None
    matched = next((node for node in products if product_matches_page(node, page_url)), None)
    return matched or (products[0] if len(products) == 1 else None)


def images_from_json_ld(page, page_url: str) -> list:
    primary = _primary_product_node(page, page_url)
    if not primary:
        return []
    found: list = []
    _collect_image_urls(primary.get("image"), page_url, found)
    return _clean_image_urls(found)


def images_from_shopify_json(page, url: str) -> list:
    path = urlparse(url).path.rstrip("/")
    if "/products/" not in path.lower():
        return []

    try:
        payload = page.evaluate(
            """async (jsonPath) => {
                try {
                    const res = await fetch(jsonPath, { credentials: "same-origin" });
                    if (!res.ok) return null;
                    return await res.json();
                } catch (error) {
                    return null;
                }
            }""",
            f"{path}.json",
        )
    except Exception:
        return []

    if not isinstance(payload, dict):
        return []

    product = payload.get("product") if isinstance(payload.get("product"), dict) else payload
    if not isinstance(product, dict):
        return []

    found: list = []
    _collect_image_urls(product.get("image"), url, found)
    _collect_image_urls(product.get("images"), url, found)
    return _clean_image_urls(found)


def images_from_open_graph(page, page_url: str) -> list:
    try:
        contents = page.locator('meta[property="og:image"]').evaluate_all(
            "nodes => nodes.map(node => node.getAttribute('content') || '')"
        )
    except Exception:
        return []
    found = [_absolute_http_url(value, page_url) for value in contents if value]
    return _clean_image_urls([url for url in found if url])


def extract_product_images(page, page_url: str) -> Tuple[Optional[str], list]:
    """(default photo, gallery candidates) for the product on this page.

    JSON-LD Product.image is the same node we already trust for the price.
    Shopify's product JSON and og:image fill in when that field is empty.
    Candidates keep gallery order so Edit can offer a different shot, e.g.
    a newer series on a page that lists several.
    """

    default: Optional[str] = None
    candidates: list = []
    for finder in (images_from_json_ld, images_from_shopify_json, images_from_open_graph):
        try:
            found = finder(page, page_url)
        except Exception:
            found = []
        if found and default is None:
            default = _prefer_product_image(found)
        candidates.extend(found)
    return default, _clean_image_urls(candidates)[:MAX_IMAGE_CANDIDATES]


def extract_product_image(page, page_url: str) -> Optional[str]:
    return extract_product_images(page, page_url)[0]


def build_dom_extractors(retailer: str, url: str) -> Tuple[Tuple[str, Optional[str]], ...]:
    hostname = (urlparse(url).hostname or "").lower()
    name = (retailer or "").lower()

    generic: Tuple[Tuple[str, Optional[str]], ...] = (
        ('meta[itemprop="price"]', "content"),
        ('meta[property="product:price:amount"]', "content"),
        ('meta[property="og:price:amount"]', "content"),
        ('[itemprop="price"]', "content"),
        ('[data-testid*="price" i]', None),
        ('[data-test*="price" i]', None),
        ('.price-item--sale', None),
        ('.price-item--regular', None),
        ('.price--withoutTax', None),
        ('[class*="price" i] [class*="amount" i]', None),
        ('[class*="product-price" i]', None),
        ('[class*="current-price" i]', None),
        ('[class*="price" i]', None),
    )

    def matches(*needles: str) -> bool:
        return any(needle in hostname or needle in name for needle in needles)

    if matches("kmart"):
        return (
            ('[data-testid="product-price"]', None),
            ('[data-testid="price"]', None),
            ('[class*="Price__amount" i]', None),
        ) + generic
    if matches("bigw", "big w"):
        return (
            ('[data-testid="price"]', None),
            ('[data-testid="product-price"]', None),
        ) + generic
    if matches("coles.com.au", "coles"):
        # product-pricing is reused on "Customers also purchased" tiles.
        # scrape_price must treat OutOfStock JSON-LD as unavailable before this.
        return (('[data-testid="product-pricing"]', None),) + generic
    if matches("woolworths"):
        return (('.shelfProductTile-priceDollars', None),) + generic
    if matches("target.com.au"):
        # Confirmed against a live PDP: the old "product-price" hook is gone.
        return (
            ('[data-test="current-price"]', None),
            ('[data-test="price-ticket"]', None),
            ('[data-test="price"]', None),
        ) + generic
    if matches("therejectshop", "rejectshop", "reject shop"):
        return (('[class*="product-price" i]', None),) + generic
    if matches("toymate"):
        # BigCommerce stencil: price lives in .price--withoutTax / meta itemprop.
        return (
            ('.price--withoutTax', None),
            ('[data-product-price-without-tax]', None),
            ('.productView-price .price', None),
        ) + generic
    if matches("toysrus", "toys r us", "toyworld"):
        # Shopify themes: sale / regular price blocks.
        return (
            ('.price__sale .price-item--sale', None),
            ('.price__regular .price-item--regular', None),
            ('[data-product-price]', None),
            ('.product__price', None),
            ('span.money', None),
        ) + generic
    if matches("bunnings"):
        return (
            ('[data-locator="product-price"]', None),
            ('[class*="productPrice" i]', None),
            ('[data-testid="price"]', None),
        ) + generic
    if matches("bestandless", "best & less", "bestandless"):
        return (
            ('.price__sale .price-item--sale', None),
            ('.product__price', None),
            ('span.money', None),
        ) + generic
    if matches("chemistwarehouse", "chemist warehouse"):
        return (
            ('.product__price', None),
            ('.pdp-price', None),
            ('[data-testid="product-price"]', None),
        ) + generic
    if matches("priceline"):
        return (
            ('.product-price', None),
            ('.price-box .price', None),
            ('[itemprop="price"]', 'content'),
        ) + generic
    if matches("terrywhitechemmart", "terry white"):
        return (
            ('.product-price', None),
            ('.price-box .price', None),
            ('[itemprop="price"]', 'content'),
        ) + generic
    if matches("supercheapauto", "super cheap auto", "repco"):
        return (
            ('.product-sales-price .the-price', None),
            ('.product-sales-price', None),
            ('.the-price', None),
            ('[itemprop="price"]', 'content'),
        ) + generic
    if matches("autobarn", "auto barn"):
        # JSON-LD Offer is primary; Tailwind price class is the visible fallback.
        return (
            ('[class*="text-product-price" i]', None),
            ('[class*="product-price" i]', None),
            ('[itemprop="price"]', 'content'),
        ) + generic

    return generic


def extract_price_from_dom(page, url: str, retailer: str) -> Optional[Decimal]:
    for selector, attribute in build_dom_extractors(retailer=retailer, url=url):
        try:
            locator = page.locator(selector)
            if locator.count() < 1:
                continue

            value = (
                locator.first.get_attribute(attribute)
                if attribute
                else locator.first.text_content()
            )
        except Exception:
            continue

        parsed = parse_price_decimal(value)
        if parsed and parsed > 0:
            return parsed

    # Deliberately no whole-page "$" regex here. Grabbing the first dollar sign
    # on the page tends to catch delivery thresholds and promo banners, and a
    # silently wrong price is worse than a missing one.
    return None


def extract_price_from_shopify_json(page, url: str) -> Optional[Decimal]:
    """Many AU specialty shops (Toys R Us, Toyworld, …) are Shopify.

    Product pages expose /products/<handle>.json with a reliable variant price,
    so this works for stores we have never seen before.
    """

    path = urlparse(url).path.rstrip("/")
    if "/products/" not in path.lower():
        return None

    try:
        payload = page.evaluate(
            """async (jsonPath) => {
                try {
                    const res = await fetch(jsonPath, { credentials: "same-origin" });
                    if (!res.ok) return null;
                    return await res.json();
                } catch (error) {
                    return null;
                }
            }""",
            f"{path}.json",
        )
    except Exception:
        return None

    if not isinstance(payload, dict):
        return None

    product = payload.get("product") if isinstance(payload.get("product"), dict) else payload
    variants = product.get("variants") if isinstance(product, dict) else None
    if not isinstance(variants, list):
        return None

    for variant in variants:
        if not isinstance(variant, dict):
            continue
        parsed = parse_price_decimal(variant.get("price"))
        if parsed and parsed > 0:
            return parsed

    return None


UNAVAILABLE_PHRASES = (
    "currently unavailable",
    "out of stock",
    "sold out",
    "no longer available",
    "product unavailable",
    "this product is unavailable",
)


def page_says_unavailable(page) -> bool:
    """Visible copy near the product, not a footer legal snippet."""

    try:
        text = page.evaluate(
            """() => {
                const heading = document.querySelector("h1");
                const root =
                    (heading && heading.closest("main, [role='main'], article")) ||
                    document.querySelector("main") ||
                    document.body;
                return (root && root.innerText ? root.innerText : "").slice(0, 5000);
            }"""
        )
    except Exception:
        try:
            text = page.inner_text("body")[:5000]
        except Exception:
            return False

    lowered = (text or "").lower()
    return any(phrase in lowered for phrase in UNAVAILABLE_PHRASES)


def scrape_price(page, *, url: str, retailer: str) -> Tuple[Optional[Decimal], str, str]:
    """Returns (price, source, stock) where stock is in_stock / unavailable / unknown."""

    json_price, json_stock, matched_primary = extract_json_ld(page, url)
    if json_stock == "unavailable":
        return None, "JSON_LD", "unavailable"

    if json_price is not None:
        return json_price, "JSON_LD", "in_stock" if json_stock == "unknown" else json_stock

    if page_says_unavailable(page):
        return None, "DOM", "unavailable"

    # Primary JSON-LD already described this SKU and had no sellable price.
    # Do not fall through to carousel / "also purchased" CSS.
    if matched_primary:
        shopify = extract_price_from_shopify_json(page, url)
        if shopify is not None:
            return shopify, "SHOPIFY_JSON", "in_stock"
        return None, "NONE", json_stock

    price = extract_price_from_shopify_json(page, url)
    if price is not None:
        return price, "SHOPIFY_JSON", "in_stock"

    price = extract_price_from_dom(page, url=url, retailer=retailer)
    if price is not None:
        return price, "DOM", "in_stock"

    return None, "NONE", "unknown"


# Hosts we already have dedicated extractors (or a known-good generic path) for.
KNOWN_HOST_FRAGMENTS = (
    "kmart.com.au",
    "target.com.au",
    "bigw.com.au",
    "coles.com.au",
    "woolworths.com.au",
    "therejectshop.com.au",
    "rejectshop.com.au",
    "amazon.com.au",
    "ebay.com.au",
    "myer.com.au",
    "davidjones.com",
    "toysrus.com.au",
    "toymate.com.au",
    "toyworld.com.au",
    "toyworld.co.nz",
    "bunnings.com.au",
    "bestandless.com.au",
    "chemistwarehouse.com.au",
    "priceline.com.au",
    "terrywhitechemmart.com.au",
    "repco.com.au",
    "supercheapauto.com.au",
    "autobarn.com.au",
    "jbhifi.com.au",
    "bbox.com.au",
)

PENDING_RETAILERS_PATH = Path(__file__).resolve().parent / "pending-retailers.json"


def normalised_host(hostname: str) -> str:
    return (hostname or "").lower().removeprefix("www.")


def host_is_known(hostname: str) -> bool:
    host = normalised_host(hostname)
    return any(host == fragment or host.endswith("." + fragment) for fragment in KNOWN_HOST_FRAGMENTS)


def infer_retailer_from_hostname(hostname: str) -> str:
    h = (hostname or "").lower()
    known = {
        "kmart": "Kmart",
        "target": "Target",
        "bigw": "Big W",
        "coles": "Coles",
        "woolworths": "Woolworths",
        "therejectshop": "The Reject Shop",
        "rejectshop": "The Reject Shop",
        "toymate": "Toymate",
        "toysrus": "Toys R Us",
        "toyworld": "Toyworld",
        "amazon.": "Amazon AU",
        "ebay.": "eBay AU",
        "myer": "Myer",
        "davidjones": "David Jones",
        "catch.com": "Catch",
        "bunnings": "Bunnings",
        "bestandless": "Best & Less",
        "chemistwarehouse": "Chemist Warehouse",
        "priceline": "Priceline",
        "terrywhitechemmart": "Terry White",
        "repco": "Repco",
        "supercheapauto": "Supercheap Auto",
        "autobarn": "Autobarn",
        "jbhifi": "JB Hi-Fi",
        "bbox.com.au": "b.box",
    }
    for needle, label in known.items():
        if needle in h:
            return label
    return hostname or "Unknown"


def record_pending_retailers(entries: list) -> list:
    """Keep a file of unknown shops for the next code update.

    Unknown shops that the generic parsers could not price get listed here.
    Hosts we later add to KNOWN_HOST_FRAGMENTS drop out automatically.
    """

    existing: dict = {"hosts": []}
    if PENDING_RETAILERS_PATH.exists():
        try:
            existing = json.loads(PENDING_RETAILERS_PATH.read_text(encoding="utf-8"))
        except Exception:
            existing = {"hosts": []}

    by_host = {}
    for row in existing.get("hosts") or []:
        host = normalised_host(str(row.get("host") or ""))
        if host:
            by_host[host] = row

    stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    for entry in entries:
        host = normalised_host(str(entry.get("host") or ""))
        if not host:
            continue
        previous = by_host.get(host) or {}
        by_host[host] = {
            "host": host,
            "retailer": entry.get("retailer") or previous.get("retailer") or host,
            "reason": entry.get("reason") or previous.get("reason") or "no_price",
            "sampleUrl": entry.get("sampleUrl") or previous.get("sampleUrl") or "",
            "lastSeen": stamp,
        }

    hosts = [
        row
        for host, row in sorted(by_host.items())
        if not host_is_known(host)
    ]
    PENDING_RETAILERS_PATH.write_text(
        json.dumps({"updatedAt": stamp, "hosts": hosts}, indent=2) + "\n",
        encoding="utf-8",
    )
    return hosts


def response_data(res) -> list:
    """supabase-py returns an object with .data; empty results are still valid."""

    data = getattr(res, "data", None)
    if data is None and isinstance(res, dict):
        data = res.get("data")
    return data if isinstance(data, list) else []


def get_archived_product_ids(supabase) -> set[str]:
    """Return soft-deleted product IDs so the crawler skips them.

    Falls back to an empty set if the archived_products migration has not
    been applied yet.
    """
    try:
        rows = response_data(
            supabase.table("archived_products").select("product_id").execute()
        )
    except Exception as error:
        msg = str(error)
        if any(tok in msg for tok in ("archived_products", "42P01", "PGRST205", "does not exist")):
            print("[WARN] archived_products table missing; apply supabase/migrations")
        else:
            print(f"[WARN] Could not load archived_products: {error}")
        return set()
    return {
        str(row["product_id"])
        for row in rows
        if isinstance(row, dict) and row.get("product_id")
    }


def get_active_tracked_links(
    supabase,
    *,
    product_id: Optional[str] = None,
    link_id: Optional[str] = None,
) -> list:
    def _run(columns: str) -> list:
        query = (
            supabase.table("tracked_links")
            .select(columns)
            .eq("is_active", True)
        )
        if product_id:
            query = query.eq("product_id", product_id)
        if link_id:
            query = query.eq("id", link_id)
        return response_data(query.execute())

    try:
        rows = _run(
            "id, product_id, url, retailer, pack_size, stock_checked_at, "
            "products(name, target_price, owner_id)"
        )
    except Exception as error:
        err_text = str(error)
        if any(col in err_text for col in ("pack_size", "stock_checked_at", "owner_id")):
            print(f"[WARN] optional tracked_links/products column missing ({error}); falling back")
            rows = _run("id, product_id, url, retailer, products(name, target_price)")
        else:
            raise

    if not rows:
        return rows

    # Skip shop links the user removed (soft delete keeps their price_history).
    try:
        removed = response_data(
            supabase.table("tracked_links")
            .select("id")
            .not_.is_("removed_at", "null")
            .execute()
        )
        removed_ids = {str(r["id"]) for r in removed if isinstance(r, dict) and r.get("id")}
    except Exception as error:
        if "removed_at" in str(error):
            print("[WARN] tracked_links.removed_at missing; apply supabase/migrations")
        else:
            print(f"[WARN] Could not load removed shop links: {error}")
        removed_ids = set()
    if removed_ids:
        rows = [row for row in rows if str(row.get("id") or "") not in removed_ids]

    if not rows:
        return rows

    archived_ids = get_archived_product_ids(supabase)
    if not archived_ids:
        return rows
    return [row for row in rows if str(row.get("product_id") or "") not in archived_ids]


def claim_crawl_jobs(supabase) -> list:
    """Take every pending refresh. Safe to overlap with another runner."""

    if os.getenv("APIFY_IS_AT_HOME"):
        runner = "apify"
    elif os.getenv("CI"):
        runner = "github-actions"
    else:
        runner = "local"
    try:
        response = supabase.rpc(
            "claim_crawl_jobs", {"candidate_runner": runner}
        ).execute()
    except Exception as error:
        print(f"[WARN] Could not claim crawl jobs: {error}")
        return []
    return response_data(response)


def finish_crawl_jobs(supabase, job_ids: list, status: str, error_text: str = "") -> None:
    if not job_ids:
        return
    try:
        supabase.rpc(
            "finish_crawl_jobs",
            {
                "job_ids": job_ids,
                "final_status": status,
                "error_text": error_text[:500],
            },
        ).execute()
    except Exception as error:
        print(f"[WARN] Could not finish crawl jobs ({status}): {error}")


def select_links_for_run(supabase, jobs: list) -> list:
    product_filter = os.getenv("CRAWL_PRODUCT_ID", "").strip()
    link_filter = os.getenv("CRAWL_LINK_ID", "").strip()
    product_ids = {product_filter} if product_filter else set()
    link_ids = {link_filter} if link_filter else set()
    crawl_everything = not product_filter and not link_filter

    for job in jobs:
        product_id = str(job.get("product_id") or "").strip()
        link_id = str(job.get("link_id") or "").strip()
        if not product_id and not link_id:
            crawl_everything = True
        if product_id:
            product_ids.add(product_id)
        if link_id:
            link_ids.add(link_id)

    if crawl_everything:
        return get_active_tracked_links(supabase)

    seen = set()
    links = []
    for product_id in product_ids:
        for row in get_active_tracked_links(supabase, product_id=product_id):
            if row.get("id") not in seen:
                seen.add(row.get("id"))
                links.append(row)
    for link_id in link_ids:
        for row in get_active_tracked_links(supabase, link_id=link_id):
            if row.get("id") not in seen:
                seen.add(row.get("id"))
                links.append(row)
    return links


def split_finished_jobs(jobs: list, raw_links: list, crawled_links: list) -> tuple:
    """Jobs whose shops this runner skipped go back to pending for the next one."""

    raw_products = {str(row.get("product_id") or "") for row in raw_links}
    raw_ids = {str(row.get("id") or "") for row in raw_links}
    crawled_products = {str(row.get("product_id") or "") for row in crawled_links}
    crawled_ids = {str(row.get("id") or "") for row in crawled_links}
    done = []
    requeue = []
    for job in jobs:
        job_id = str(job.get("id") or "")
        if not job_id:
            continue
        product_id = str(job.get("product_id") or "")
        link_id = str(job.get("link_id") or "")
        if not product_id and not link_id:
            done.append(job_id)
            continue
        attempted = (product_id and product_id in crawled_products) or (
            link_id and link_id in crawled_ids
        )
        existed = (product_id and product_id in raw_products) or (
            link_id and link_id in raw_ids
        )
        if attempted or not existed:
            done.append(job_id)
        else:
            requeue.append(job_id)
    return done, requeue


def _retailer_needles(variable: str) -> set:
    raw = os.getenv(variable, "")
    return {part.strip().lower() for part in raw.split(",") if part.strip()}


def _link_matches(row: dict, needles: set) -> bool:
    hostname = urlparse(str(row.get("url") or "")).hostname or ""
    haystack = f"{row.get('retailer') or ''} {hostname}".lower()
    return any(needle in haystack for needle in needles)


KMART_CONSTRUCTOR_KEY = "key_GZTqlLr41FS2p7AY"
KMART_CONSTRUCTOR_URL = (
    "https://ac.cnstrc.com/search/{sku}"
    f"?key={KMART_CONSTRUCTOR_KEY}&num_results_per_page=5&section=Products"
)
KMART_API_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36"
)
_KMART_PRODUCT_PATH_RE = re.compile(r"^/product/[^/]+-(\d+)$", re.IGNORECASE)
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_KMART_PROMO_TYPES = {"promo", "sale", "clearance"}


def kmart_sku_from_url(url: str) -> Optional[str]:
    """Extract the numeric Kmart SKU from a kmart.com.au product URL."""

    if not url or not isinstance(url, str):
        return None

    try:
        parsed = urlparse(url)
    except Exception:
        return None

    host = (parsed.hostname or "").lower().rstrip(".")
    if not (host == "kmart.com.au" or host.endswith(".kmart.com.au")):
        return None

    for key, values in parse_qs(parsed.query).items():
        if key.lower() != "sku":
            continue
        for value in values:
            cleaned = value.strip()
            if cleaned and re.fullmatch(r"\d+", cleaned):
                return cleaned

    path = (parsed.path or "").rstrip("/")
    match = _KMART_PRODUCT_PATH_RE.match(path)
    if match:
        return match.group(1)

    return None


def _parse_iso_date(value: Any) -> Optional[date]:
    if not isinstance(value, str):
        return None
    cleaned = value.strip()
    if not _ISO_DATE_RE.match(cleaned):
        return None
    try:
        return date.fromisoformat(cleaned)
    except ValueError:
        return None


def _kmart_matched_data_from_constructor(payload: Any, sku: str) -> Optional[dict]:
    if not isinstance(payload, dict) or not sku:
        return None

    response = payload.get("response")
    if not isinstance(response, dict):
        return None

    results = response.get("results")
    if not isinstance(results, list):
        return None

    sku_str = str(sku).strip()
    target_id = f"P_{sku_str}"
    for item in results:
        if not isinstance(item, dict):
            continue
        data = item.get("data")
        if not isinstance(data, dict):
            continue
        variation_id = data.get("variation_id")
        item_id = data.get("id")
        if (
            (variation_id is not None and str(variation_id).strip() == sku_str)
            or (item_id is not None and str(item_id).strip() == target_id)
        ):
            return data

    return None


def _offer_price_for_shops(
    data: dict,
    *,
    shop_names: set[str],
    shop_ids: set[int],
) -> Optional[Decimal]:
    offers = data.get("offers")
    if not isinstance(offers, list):
        return None

    candidates: list[Decimal] = []
    for offer in offers:
        if not isinstance(offer, dict):
            continue
        raw_id = offer.get("shopId")
        shop_id = raw_id if isinstance(raw_id, int) else None
        shop_name = str(offer.get("shopName") or "").strip().lower()
        if shop_id not in shop_ids and shop_name not in shop_names:
            continue
        offer_prices = offer.get("prices")
        if not isinstance(offer_prices, list):
            continue
        for entry in offer_prices:
            if not isinstance(entry, dict):
                continue
            amount = parse_price_decimal(entry.get("price"))
            if amount is None or amount <= 0:
                amount = parse_price_decimal(entry.get("originPrice"))
            if amount is not None and amount > 0:
                candidates.append(amount)

    return min(candidates) if candidates else None


def kmart_image_from_constructor(payload: Any, sku: str) -> Optional[str]:
    """Extract the primary product image URL for a Kmart SKU from Constructor.io."""

    matched_data = _kmart_matched_data_from_constructor(payload, sku)
    if matched_data is None:
        return None
    raw_img = matched_data.get("image_url")
    if not isinstance(raw_img, str) or not raw_img.strip():
        return None
    cleaned = _clean_image_urls([raw_img.strip()])
    return cleaned[0] if cleaned else None


def kmart_price_from_constructor(
    payload: Any,
    sku: str,
    today: date,
) -> Optional[Decimal]:
    """Pick the active Kmart price for sku from a Constructor.io search payload."""

    matched_data = _kmart_matched_data_from_constructor(payload, sku)
    if matched_data is None:
        return None

    sellers_raw = matched_data.get("Seller")
    sellers = (
        {
            str(entry).strip().lower()
            for entry in sellers_raw
            if isinstance(entry, str) and str(entry).strip()
        }
        if isinstance(sellers_raw, list)
        else set()
    )

    # When Kmart itself is out of stock on kmart.com.au, Constructor's legacy
    # `prices` array can hold stale clearance stubs (e.g. $0.70 on SKU 43531288)
    # while OnePass fulfils from Target or third-party Marketplace sellers.
    if sellers and "kmart" not in sellers:
        target_offer = _offer_price_for_shops(
            matched_data, shop_names={"target"}, shop_ids={2000}
        )
        if target_offer is not None:
            return target_offer
        if "target" in sellers:
            fallback_target = parse_price_decimal(matched_data.get("price"))
            if fallback_target is not None and fallback_target > 0:
                return fallback_target
        return None

    prices = matched_data.get("prices")
    promo_prices: list[Decimal] = []
    list_price: Optional[Decimal] = None
    if isinstance(prices, list):
        for entry in prices:
            if not isinstance(entry, dict):
                continue
            entry_type = str(entry.get("type") or "").strip().lower()
            amount = parse_price_decimal(entry.get("amount"))
            if amount is None or amount <= 0:
                continue
            if entry_type in _KMART_PROMO_TYPES:
                start = _parse_iso_date(entry.get("startDate"))
                end = _parse_iso_date(entry.get("endDate"))
                if start is not None and end is not None and start <= today <= end:
                    promo_prices.append(amount)
            elif entry_type == "list" and list_price is None:
                list_price = amount

    if promo_prices:
        return min(promo_prices)
    if list_price is not None:
        return list_price

    kmart_offer = _offer_price_for_shops(
        matched_data, shop_names={"kmart"}, shop_ids={1}
    )
    if kmart_offer is not None:
        return kmart_offer

    fallback = parse_price_decimal(matched_data.get("price"))
    if fallback is not None and fallback > 0:
        return fallback

    return None


def _sydney_today() -> date:
    try:
        return datetime.now(ZoneInfo("Australia/Sydney")).date()
    except Exception:
        return datetime.now(timezone(timedelta(hours=10))).date()


KMART_API_ATTEMPTS = 2  # one try plus one retry after a back-off
_LAST_KMART_IMAGES: dict[str, str] = {}

TARGET_CONSTRUCTOR_URL = (
    "https://ac.cnstrc.com/search/{query}"
    "?key=key_GZTqlLr41FS2p7AY&num_results_per_page=8&section=Products"
    "&filters%5BSeller%5D=Target"
)
_TARGET_PRODUCT_PATH_RE = re.compile(r"^/p/([^/]+)/(\d+)$", re.IGNORECASE)
_TARGET_PACK_RE = re.compile(r"(?:^|\b)(\d+)\s*(?:pack|pk)\b", re.IGNORECASE)
_TARGET_STOPWORDS = {
    "assorted",
    "mattel",
    "tomy",
    "the",
    "and",
    "with",
    "for",
    "pack",
    "pk",
    "single",
    "vehicles",
    "vehicle",
    "multi",
    "blue",
    "natural",
}

# Active monotonic deadline for the current run() budget, if any.
_RUN_DEADLINE: Optional[float] = None


def _deadline_reached(deadline: Optional[float]) -> bool:
    active = deadline if deadline is not None else _RUN_DEADLINE
    return active is not None and time.monotonic() >= active


def _fetch_constructor_json(
    url: str, *, label: str, deadline: Optional[float] = None
) -> Optional[dict]:
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": KMART_API_USER_AGENT,
            "Accept": "application/json",
        },
        method="GET",
    )

    for attempt in range(KMART_API_ATTEMPTS):
        if attempt and _deadline_reached(deadline):
            break
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                data = json.loads(response.read().decode("utf-8"))
                return data if isinstance(data, dict) else None
        except urllib.error.HTTPError as error:
            print(f"[WARN] {label} request failed: {error}")
            if is_permanent_client_error(getattr(error, "code", None)):
                break
            if attempt + 1 < KMART_API_ATTEMPTS:
                if _deadline_reached(deadline):
                    break
                RETRY_TALLY.add()
                time.sleep(backoff_delay(attempt))
        except Exception as error:
            print(f"[WARN] {label} request failed: {error}")
            if attempt + 1 < KMART_API_ATTEMPTS:
                if _deadline_reached(deadline):
                    break
                RETRY_TALLY.add()
                time.sleep(backoff_delay(attempt))

    return None


def fetch_kmart_price(
    sku: str, *, deadline: Optional[float] = None
) -> Optional[Decimal]:
    """Fetch a Kmart SKU's price from Kmart's public Constructor.io search API."""

    if not sku:
        return None

    sku_key = str(sku).strip()
    _LAST_KMART_IMAGES.pop(sku_key, None)

    url = KMART_CONSTRUCTOR_URL.format(sku=quote(sku_key, safe=""))
    payload = _fetch_constructor_json(
        url, label=f"Kmart API (sku={sku_key})", deadline=deadline
    )
    if payload is None:
        return None

    image_url = kmart_image_from_constructor(payload, sku_key)
    if image_url:
        _LAST_KMART_IMAGES[sku_key] = image_url

    return kmart_price_from_constructor(payload, sku_key, _sydney_today())


def target_product_from_url(url: str) -> Optional[Tuple[str, str]]:
    """Extract (slug, numeric_sku) from a target.com.au/p/<slug>/<sku> URL."""

    if not url or not isinstance(url, str):
        return None
    try:
        parsed = urlparse(url)
    except Exception:
        return None
    host = (parsed.hostname or "").lower().rstrip(".")
    if not (host == "target.com.au" or host.endswith(".target.com.au")):
        return None
    path = (parsed.path or "").rstrip("/")
    match = _TARGET_PRODUCT_PATH_RE.match(path)
    if not match:
        return None
    return match.group(1).lower(), match.group(2)


def _target_word_tokens(text: str) -> set[str]:
    tokens: set[str] = set()
    for word in re.findall(r"[a-z]{2,}", text.lower()):
        if word in _TARGET_STOPWORDS:
            continue
        stem = word[:-1] if len(word) > 4 and word.endswith("s") else word
        if stem not in _TARGET_STOPWORDS:
            tokens.add(stem)
    return tokens


def _target_pack_count(text: str) -> Optional[str]:
    match = _TARGET_PACK_RE.search(text.replace("-", " "))
    return match.group(1) if match else None


def _restore_target_slug_zeros(slug: str) -> str:
    # Target's URL slugifier replaces '0' inside model numbers with '-' (e.g.
    # 10696 -> 1-696, 11039 -> 11-39, 71052 -> 71-52).
    return re.sub(r"\b(\d{1,2})-(\d{2,3})\b", r"\g<1>0\g<2>", slug)


def target_quote_from_constructor(
    payload: Any, slug: str
) -> Tuple[Optional[Decimal], Optional[str]]:
    """Strictly match a Target URL slug against Kmart Group Constructor.io Target offers."""

    if not isinstance(payload, dict) or not slug:
        return None, None
    response = payload.get("response")
    if not isinstance(response, dict):
        return None, None
    results = response.get("results")
    if not isinstance(results, list):
        return None, None

    restored_slug = _restore_target_slug_zeros(slug.lower())
    slug_words = _target_word_tokens(restored_slug)
    if len(slug_words) < 2:
        return None, None
    slug_pack = _target_pack_count(restored_slug)
    slug_numbers = set(re.findall(r"\d{2,}", restored_slug)) | set(
        re.findall(r"\d{2,}", slug.lower())
    )

    best_price: Optional[Decimal] = None
    best_image: Optional[str] = None
    best_score = 0.0

    for item in results:
        if not isinstance(item, dict):
            continue
        title = str(item.get("value") or "").strip()
        data = item.get("data")
        if not title or not isinstance(data, dict):
            continue

        offer_price = _offer_price_for_shops(
            data, shop_names={"target"}, shop_ids={2000}
        )
        if offer_price is None:
            continue

        if _target_pack_count(title) != slug_pack:
            continue

        # Any 3+ digit model/series number in the candidate title must match the slug.
        title_model_nums = set(re.findall(r"\d{3,}", title))
        if title_model_nums and not title_model_nums.issubset(slug_numbers):
            continue

        title_words = _target_word_tokens(title)
        if not title_words:
            continue

        overlap = len(slug_words & title_words)
        recall = overlap / len(slug_words)
        precision = overlap / len(title_words)
        if recall < 0.75 or precision < 0.55:
            continue

        f1 = (2 * recall * precision) / (recall + precision)
        if f1 > best_score:
            best_score = f1
            best_price = offer_price
            raw_img = data.get("image_url")
            cleaned = (
                _clean_image_urls([raw_img.strip()])
                if isinstance(raw_img, str) and raw_img.strip()
                else []
            )
            best_image = cleaned[0] if cleaned else None

    return best_price, best_image


def fetch_target_quote(
    url: str, *, deadline: Optional[float] = None
) -> Tuple[Optional[Decimal], Optional[str]]:
    """Fallback Target Australia price + thumbnail lookup via public Constructor.io."""

    parsed_target = target_product_from_url(url)
    if not parsed_target:
        return None, None
    slug, _sku = parsed_target
    restored = _restore_target_slug_zeros(slug)
    query_tokens = [tok for tok in restored.split("-") if len(tok) > 1]
    if not query_tokens:
        return None, None

    api_url = TARGET_CONSTRUCTOR_URL.format(
        query=quote(" ".join(query_tokens), safe="")
    )
    payload = _fetch_constructor_json(
        api_url, label=f"Target Constructor API ({slug})", deadline=deadline
    )
    if payload is None:
        return None, None

    return target_quote_from_constructor(payload, slug)


def filter_links_by_retailer(links: list) -> list:
    """Split the work between machines and skip shops paused in paused-shops.json.

    Coles, Toymate, Bunnings, Chemist Warehouse, Repco and Autobarn block
    datacentre IPs at the CDN edge, so the scheduled cloud run skips them and a
    local or proxy run picks them up. Kmart links with a SKU use Kmart's public
    search API, and Target works under Xvfb Chrome CDP (with a Constructor.io
    Target-offer fallback if Akamai rate-limits a runner IP).
    Paused shops are always skipped unless CRAWL_INCLUDE_PAUSED=1.
    """

    paused = [] if include_paused_env() else load_paused_shops()
    if paused:
        print(f"[INFO] Paused shops: {', '.join(paused)} (see paused-shops.json)")
        links = [
            row
            for row in links
            if not is_shop_paused(
                str(row.get("retailer") or ""),
                str(row.get("url") or ""),
                paused=paused,
            )
        ]

    only = _retailer_needles("CRAWL_RETAILERS")
    skip = _retailer_needles("CRAWL_SKIP_RETAILERS")

    # GitHub Actions IPs are refused by these bot walls even with Xvfb Chrome CDP.
    # Local crawl-background.ps1 (or CRAWL_PROXY) runs every shop.
    ci_blocked = {
        "kmart",
        "bigw",
        "toymate",
        "bunnings",
        "chemistwarehouse",
        "coles",
        "repco",
        "autobarn",
    }
    if os.getenv("CI") and not os.getenv("CRAWL_PROXY", "").strip() and not only:
        skip = skip | ci_blocked
        printed_skip = sorted(needle for needle in skip if "kmart" not in needle)
        print(f"[INFO] CI skip (bot-walled shops): {', '.join(printed_skip)}")

    if only:
        links = [row for row in links if _link_matches(row, only)]
    if skip:
        links = [
            row
            for row in links
            if kmart_sku_from_url(str(row.get("url") or ""))
            or not _link_matches(row, skip)
        ]

    return links


def load_owner_profiles(supabase) -> dict[str, dict]:
    """Load owner id -> {username, is_demo} for priority sorting and owner filters.

    Returns an empty dict quietly when running against a mocked client in tests
    or if profiles cannot be queried.
    """
    if not hasattr(supabase, "table"):
        return {}
    try:
        rows = response_data(
            supabase.table("profiles").select("id, username, is_demo").execute()
        )
    except Exception as error:
        print(f"[WARN] Could not load profiles for crawl ordering: {error}")
        return {}
    result: dict[str, dict] = {}
    for row in rows:
        if not isinstance(row, dict) or not row.get("id"):
            continue
        result[str(row["id"])] = {
            "username": str(row.get("username") or "").strip().lower(),
            "is_demo": bool(row.get("is_demo")),
        }
    return result


def _owner_matches_rules(owner_id: str, username: str, rules: set[str]) -> bool:
    if not rules:
        return False
    oid = owner_id.strip().lower()
    uname = username.strip().lower()
    for rule in rules:
        if oid and oid == rule:
            return True
        if uname and (uname == rule or fnmatch.fnmatch(uname, rule)):
            return True
    return False


def order_and_filter_links_by_owner(
    links: list,
    profiles: Optional[dict[str, dict]] = None,
) -> list:
    """Filter links by owner env vars and sort owner/real-user items before demo/test.

    Env vars (comma-separated usernames, UUIDs, or glob patterns like '*-test'):
      CRAWL_PRIORITY_OWNERS  crawled first (tier 0)
      CRAWL_ONLY_OWNERS      only crawl these owners
      CRAWL_SKIP_OWNERS      skip these owners
    """
    profile_map = profiles or {}
    only_rules = _retailer_needles("CRAWL_ONLY_OWNERS")
    skip_rules = _retailer_needles("CRAWL_SKIP_OWNERS")
    priority_rules = _retailer_needles("CRAWL_PRIORITY_OWNERS")

    def _owner_info(row: dict) -> Tuple[str, str, bool]:
        product = row.get("products") or {}
        owner_id = str(product.get("owner_id") or "").strip()
        prof = profile_map.get(owner_id) or {}
        username = str(prof.get("username") or "").strip().lower()
        is_demo = bool(prof.get("is_demo")) or username == "demo-shop"
        return owner_id, username, is_demo

    filtered = links
    if only_rules:
        filtered = [
            row
            for row in filtered
            if _owner_matches_rules(*_owner_info(row)[:2], only_rules)
        ]
    if skip_rules:
        filtered = [
            row
            for row in filtered
            if not _owner_matches_rules(*_owner_info(row)[:2], skip_rules)
        ]

    def _tier(row: dict) -> int:
        owner_id, username, is_demo = _owner_info(row)
        if _owner_matches_rules(owner_id, username, priority_rules):
            return 0
        if is_demo or username.endswith("-test"):
            return 2
        return 1

    def _sort_key(row: dict) -> Tuple[int, int, float]:
        # Within each owner tier, check never-checked and oldest-checked links
        # first so a repeated time-budget stop does not starve the same tail.
        checked = _parse_iso_timestamp(row.get("stock_checked_at"))
        if checked is None:
            return (_tier(row), 0, 0.0)
        return (_tier(row), 1, checked.timestamp())

    # Python's list sort is stable, preserving original order within ties.
    return sorted(filtered, key=_sort_key)


def _parse_iso_timestamp(value: Any) -> Optional[datetime]:
    if not isinstance(value, str):
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(cleaned)
    except ValueError:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def filter_recently_checked_links(
    links: list,
    *,
    force_product_ids: Optional[set[str]] = None,
    force_link_ids: Optional[set[str]] = None,
    now: Optional[datetime] = None,
) -> list:
    """Skip links already checked within CRAWL_MIN_AGE_HOURS unless explicitly requested."""
    raw = os.getenv("CRAWL_MIN_AGE_HOURS", "").strip()
    if not raw:
        return links
    try:
        min_hours = float(raw)
    except ValueError:
        return links
    if min_hours <= 0:
        return links

    cutoff = (now or datetime.now(timezone.utc)) - timedelta(hours=min_hours)
    forced_products = force_product_ids or set()
    forced_links = force_link_ids or set()

    kept = []
    skipped = 0
    for row in links:
        link_id = str(row.get("id") or "")
        product_id = str(row.get("product_id") or "")
        if link_id in forced_links or product_id in forced_products:
            kept.append(row)
            continue
        checked_at = _parse_iso_timestamp(row.get("stock_checked_at"))
        if checked_at is not None and checked_at >= cutoff:
            skipped += 1
            continue
        kept.append(row)

    if skipped:
        print(
            f"[INFO] Skipping {skipped} recently checked link(s) "
            f"(checked within last {min_hours:g}h)"
        )
    return kept


def canonical_crawl_url(url: str) -> str:
    """Normalise a product URL for same-run deduplication across accounts."""
    cleaned = (url or "").strip()
    if not cleaned:
        return ""
    try:
        parsed = urlparse(cleaned)
    except Exception:
        return cleaned
    scheme = (parsed.scheme or "https").lower()
    netloc = (parsed.netloc or "").lower()
    path = parsed.path or "/"
    if len(path) > 1:
        path = path.rstrip("/")
    return urlunparse((scheme, netloc, path, "", parsed.query, ""))


def group_links_by_url(links: list) -> list[list[dict]]:
    """Group active links that share the same URL so each page is fetched once."""
    groups: list[list[dict]] = []
    by_key: dict[str, list[dict]] = {}
    for row in links:
        key = canonical_crawl_url(str(row.get("url") or ""))
        if not key:
            groups.append([row])
            continue
        bucket = by_key.get(key)
        if bucket is None:
            bucket = [row]
            by_key[key] = bucket
            groups.append(bucket)
        else:
            bucket.append(row)
    return groups


def shop_block_limit() -> int:
    """Consecutive bot-blocks before skipping the rest of a shop in this run.

    Defaults to 3; set CRAWL_SHOP_BLOCK_LIMIT=0 to disable.
    """
    raw = os.getenv("CRAWL_SHOP_BLOCK_LIMIT", "").strip()
    if not raw:
        return 3
    try:
        val = int(raw)
    except ValueError:
        return 3
    return max(0, val)


def insert_price_history(supabase, *, link_id: str, price: Decimal) -> None:
    supabase.table("price_history").insert(
        {"link_id": link_id, "price": str(price)}
    ).execute()


def set_link_stock_status(supabase, *, link_id: str, status: str) -> None:
    """Record whether the last successful parse found a sellable price."""

    payload = {
        "stock_status": status,
        "stock_checked_at": datetime.now(timezone.utc).isoformat(),
    }
    try:
        supabase.table("tracked_links").update(payload).eq("id", link_id).execute()
    except Exception as error:
        message = str(error)
        if "stock_status" in message or "stock_checked_at" in message:
            print("[WARN] stock_status column missing; apply supabase/migrations")
            return
        print(f"[WARN] could not update stock_status for {link_id}: {error}")


def extract_page_heading(page) -> str:
    """Read the product h1 innerText, falling back to page.title()."""

    try:
        locator = page.locator("h1")
        if locator.count() > 0:
            text = (locator.first.inner_text() or "").strip()
            if text:
                return text
    except Exception:
        pass
    try:
        return (page.title() or "").strip()
    except Exception:
        return ""


def update_pack_size(
    supabase,
    link_id: str,
    new_size: Optional[str],
    old_size: Optional[str],
) -> None:
    """Record the pack size seen on the product page and flag shrinkflation."""

    payload = decide_pack_update(old_size, new_size)
    if not payload:
        return
    try:
        supabase.table("tracked_links").update(payload).eq("id", link_id).execute()
    except Exception as error:
        message = str(error)
        if (
            "pack_size" in message
            or "previous_pack_size" in message
            or "pack_size_changed_at" in message
        ):
            print("[WARN] pack_size column missing; apply supabase/migrations")
            return
        print(f"[WARN] could not update pack_size for {link_id}: {error}")
        return

    if "previous_pack_size" in payload:
        log_event(
            supabase,
            level="warning",
            message=f"Pack got smaller: {old_size} to {new_size}.",
            link_id=link_id,
        )


def set_link_image(supabase, *, link_id: str, image_url: str, candidates: list) -> None:
    table = supabase.table("tracked_links")
    try:
        table.update({"image_url": image_url, "image_candidates": candidates}).eq(
            "id", link_id
        ).execute()
        return
    except Exception as error:
        message = str(error)
        if "image_candidates" not in message:
            if "image_url" in message:
                print("[WARN] image_url column missing; apply supabase/migrations")
            else:
                print(f"[WARN] could not save image for {link_id}: {error}")
            return
        print("[WARN] image_candidates column missing; apply supabase/migrations")

    try:
        table.update({"image_url": image_url}).eq("id", link_id).execute()
    except Exception as error:
        print(f"[WARN] could not save image for {link_id}: {error}")


def log_event(supabase, *, level: str, message: str, link_id: Optional[str] = None) -> None:
    """Mirror important log lines into the table the website's bell reads."""

    print(f"[{level.upper()}] {message}")
    try:
        supabase.table("crawl_events").insert(
            {"link_id": link_id, "level": level, "message": message}
        ).execute()
    except Exception as error:
        print(f"[WARN] Could not record notification: {error}")


def want_stealth() -> bool:
    """Stealth patches cut both ways: some walls fingerprint the patches."""

    return os.getenv("CRAWL_STEALTH", "1").strip().lower() not in {"0", "false", "no"}


def open_browser_page(playwright_factory):
    """Return (context_manager, needs_manual_stealth) for the installed version."""

    if not want_stealth():
        return playwright_factory, False
    if Stealth is not None:
        return Stealth().use_sync(playwright_factory), False
    return playwright_factory, True


# Where a normal Chrome or Edge install lives, best first. Driving one of these
# ourselves is the only configuration that gets past Kmart and Target.
BROWSER_EXECUTABLES = (
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    str(Path.home() / r"AppData\Local\Google\Chrome\Application\chrome.exe"),
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/microsoft-edge",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
)


def find_browser_executable() -> Optional[str]:
    override = os.getenv("CRAWL_BROWSER_PATH", "").strip()
    if override:
        return override if Path(override).exists() else None

    for candidate in BROWSER_EXECUTABLES:
        if Path(candidate).exists():
            return candidate
    return None


def browser_mode() -> str:
    """`cdp` drives a hand-started browser, `launch` lets Playwright start one.

    cdp is the default on desktops because it clears Akamai/Target reliably.
    When an egress proxy (CRAWL_PROXY) is configured, default to `launch` so
    Playwright applies the proxy credentials instead of CDP bypassing them.
    """

    explicit = os.getenv("CRAWL_BROWSER_MODE", "").strip().lower()
    if explicit in {"cdp", "launch"}:
        return explicit
    if os.getenv("CRAWL_PROXY", "").strip():
        return "launch"
    return "cdp"


LAUNCH_ARGS = [
    # Without this the CDP-driven browser advertises navigator.webdriver, which
    # is the cheapest signal bot walls look for.
    "--disable-blink-features=AutomationControlled",
    "--no-sandbox",
    "--disable-dev-shm-usage",
]

# Deliberately minimal. The whole point of this mode is to look like a browser a
# person opened, so anything that smells of automation stays out.
CDP_ARGS = [
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-session-crashed-bubble",
    "--lang=en-AU",
    "--window-size=1366,900",
    # Keep the boot/catch-up crawl from spawning a Chrome process storm.
    "--renderer-process-limit=3",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--mute-audio",
]

# Windows: children of the scheduled crawl inherit Idle priority; still mark
# the browser itself Below Normal in case someone starts it from a normal shell.
_BELOW_NORMAL_PRIORITY_CLASS = 0x00004000

# Ordered best to worst. The last entry is the trap: with no channel Playwright
# >= 1.49 starts chrome-headless-shell, the old headless build, and Akamai
# refuses it on sight. Measured on Big W: headless shell gets 403, every other
# entry here gets 200.
BROWSER_CHANNELS: Tuple[Optional[str], ...] = ("chrome", "msedge", "chromium", None)


def browser_proxy() -> Optional[dict]:
    """Optional egress proxy: some walls judge the IP before anything else."""

    server = os.getenv("CRAWL_PROXY", "").strip()
    if not server:
        return None

    proxy = {"server": server}
    username = os.getenv("CRAWL_PROXY_USERNAME", "").strip()
    if username:
        proxy["username"] = username
        proxy["password"] = os.getenv("CRAWL_PROXY_PASSWORD", "")
    return proxy


def want_headless() -> bool:
    """Headful is worth the trouble: some walls reject headless outright.

    Under CI wrap the run in xvfb-run so this still has a display to draw on.
    """

    return os.getenv("CRAWL_HEADLESS", "1").strip().lower() not in {"0", "false", "no"}


def _redact_url_userinfo(url: str) -> str:
    """Strip any user:pass@ credentials from a URL before printing."""

    try:
        parsed = urlparse(url)
        if parsed.netloc and "@" in parsed.netloc:
            hostport = parsed.netloc.rsplit("@", 1)[1]
            return urlunparse(parsed._replace(netloc=hostport))
        if not parsed.scheme and "@" in url:
            return url.rsplit("@", 1)[1]
        return url
    except Exception:
        return "<redacted>"


def launch_browser(playwright) -> Tuple[Any, str]:
    """Launch the most credible Chromium build available, loudly."""

    proxy = browser_proxy()
    if proxy:
        print(f"[BROWSER] routing through proxy {_redact_url_userinfo(proxy['server'])}")

    headless = want_headless()
    failures = []
    for channel in BROWSER_CHANNELS:
        kwargs: dict = {"headless": headless, "args": LAUNCH_ARGS}
        if channel:
            kwargs["channel"] = channel
        if proxy:
            kwargs["proxy"] = proxy

        try:
            browser = playwright.chromium.launch(**kwargs)
        except Exception as error:
            first_line = str(error).strip().splitlines()[0]
            failures.append(f"{channel or 'headless-shell'} -> {first_line}")
            continue

        label = channel or "headless-shell"
        mode = "headless" if headless else "headful"
        print(f"[BROWSER] channel={label} mode={mode} version={browser.version}")
        if channel is None:
            print(
                "[WARN] Only chrome-headless-shell was available. Bot walls block it; "
                "run `playwright install chrome` so a branded build is present."
            )
        return browser, label

    raise RuntimeError("No Chromium build could be launched:\n  " + "\n  ".join(failures))


def desktop_user_agent(browser) -> str:
    """Borrow the launched build's version and drop the Headless marker.

    Pinning a version by hand is worse than not overriding at all: Chrome still
    sends Sec-CH-UA with its real major version, so a stale string contradicts
    the browser's own headers and marks the session as forged.
    """

    major = (browser.version or "").split(".")[0]
    if not major.isdigit():
        major = "141"

    return (
        f"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        f"(KHTML, like Gecko) Chrome/{major}.0.0.0 Safari/537.36"
    )


# Statuses a bot wall returns rather than the shop genuinely losing the page.
BLOCKED_STATUSES = {403, 429, 503}

# Bot walls often answer 200 and put the refusal in the body, so the status code
# alone cannot tell "blocked" apart from "layout changed".
BLOCK_MARKERS = (
    "access denied",
    "pardon our interruption",
    "attention required",
    "just a moment",
    "are you a human",
    "request unsuccessful",
)


def detect_block(page) -> Optional[str]:
    """Return a short reason when the page is a bot wall rather than a product."""

    try:
        title = (page.title() or "").strip()
    except Exception:
        return None

    lowered = title.lower()
    for marker in BLOCK_MARKERS:
        if marker in lowered:
            return title or marker

    # Akamai's denial page is a couple of hundred bytes and names its edge host.
    try:
        body = page.content()
    except Exception:
        return None

    if len(body) < 3000 and "errors.edgesuite.net" in body:
        return title or "Akamai edge denial"

    return None


DIAGNOSTICS_DIR = Path(__file__).resolve().parent.parent / "crawler-diagnostics"


def save_page_snapshot(page, *, label: str) -> None:
    """Keep the evidence: a failed run is unreadable without the actual page.

    CI uploads this directory, which is the only way to tell a bot wall apart
    from a redesigned page after the fact.
    """

    if os.getenv("CRAWL_SAVE_SNAPSHOTS", "1").strip().lower() in {"0", "false", "no"}:
        return

    safe = re.sub(r"[^a-z0-9._-]+", "_", label.lower()) or "page"
    stamp = time.strftime("%H%M%S")

    try:
        DIAGNOSTICS_DIR.mkdir(parents=True, exist_ok=True)
        (DIAGNOSTICS_DIR / f"{safe}-{stamp}.html").write_text(
            page.content(), encoding="utf-8"
        )
        page.screenshot(path=str(DIAGNOSTICS_DIR / f"{safe}-{stamp}.png"), full_page=False)
        print(f"[DIAG] saved snapshot for {label} to {DIAGNOSTICS_DIR.name}/{safe}-{stamp}.*")
    except Exception as error:
        print(f"[WARN] Could not save snapshot for {label}: {error}")


_BLOCKED_HOST_SUFFIXES = (
    ".localhost",
    ".local",
    ".internal",
    ".lan",
    ".home.arpa",
)


def _is_public_ip(addr: str) -> bool:
    try:
        ip = ipaddress.ip_address(addr.split("%", 1)[0])
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return ip.is_global and not ip.is_multicast


def is_public_url(url: str) -> bool:
    """True only when url is http(s) on port 80/443 and resolves solely to public IPs."""

    try:
        parsed = urlparse(url)
        if parsed.scheme.lower() not in ("http", "https"):
            return False
        if parsed.username is not None or parsed.password is not None:
            return False
        if parsed.port not in (None, 80, 443):
            return False
        host = (parsed.hostname or "").strip().lower().rstrip(".")
        if not host:
            return False
        if host == "localhost" or any(host.endswith(suffix) for suffix in _BLOCKED_HOST_SUFFIXES):
            return False
        try:
            ipaddress.ip_address(host.split("%", 1)[0])
        except ValueError:
            if "." not in host:
                return False
            infos = socket.getaddrinfo(host, None)
            if not infos:
                return False
            return all(_is_public_ip(str(info[4][0])) for info in infos)
        return _is_public_ip(host)
    except Exception:
        return False


def _human_like_warmup(page, origin: str) -> None:
    """Visit the origin and behave like a real visitor for a few seconds."""
    if not is_public_url(origin):
        raise ValueError("blocked non-public address")
    try:
        page.goto(origin, wait_until="domcontentloaded", timeout=45000)
    except Exception:
        return
    if not is_public_url(page.url):
        raise ValueError("blocked non-public address")

    page.wait_for_timeout(random.randint(1500, 2500))

    # Simulate light scrolling and mouse movement
    try:
        page.mouse.move(random.randint(200, 800), random.randint(200, 500))
        page.evaluate("window.scrollBy(0, %d)" % random.randint(100, 400))
        page.wait_for_timeout(random.randint(800, 1500))
        page.evaluate("window.scrollBy(0, %d)" % random.randint(-50, 200))
    except Exception:
        pass

    # Accept cookie banners that many AU retailers show
    for selector in (
        'button:has-text("Accept")',
        'button:has-text("Got it")',
        'button:has-text("OK")',
        '[id*="cookie" i] button',
        '[class*="cookie" i] button',
    ):
        try:
            btn = page.locator(selector).first
            if btn.is_visible(timeout=500):
                btn.click()
                page.wait_for_timeout(random.randint(500, 1000))
                break
        except Exception:
            continue

    page.wait_for_timeout(random.randint(1000, 2000))


WARMUP_HOSTS = (
    "bigw",
    "coles",
    "woolworths",
    "kmart",
    "target",
    "therejectshop",
    "rejectshop",
    "toysrus",
    "toyworld",
    "toymate",
)


_WARMED_ORIGINS: set[str] = set()

# Extra tries made by goto_with_retry and fetch_kmart_price; run() reads the
# difference around each link to report retries per shop.
RETRY_TALLY = RetryTally()


def goto_with_retry(
    page, url: str, *, attempts: int = 3, deadline: Optional[float] = None
):
    """Navigate to url, working around bot walls.

    Sites behind Akamai reject a cold request but let the same browser through
    once it holds cookies from the site's own home page, so each origin warms
    up once per crawl session (and again only on retry).

    Bot blocks, load errors and passing server errors (408, 500, 502, 504) are
    tried again up to `attempts` times in total, waiting longer each time (see
    crawl_health.backoff_delay) and not at all after the last try or once
    `deadline` has passed (skipping any extra warm-up and sleep).

    Returns (status, error, block_reason). block_reason is set when the shop
    served a refusal page, which it may do under any status code.
    """

    if not is_public_url(url):
        raise ValueError("blocked non-public address")

    parsed = urlparse(url)
    origin = f"{parsed.scheme}://{parsed.hostname}"
    status: Optional[int] = None
    error: Optional[Exception] = None
    block: Optional[str] = None

    hostname = (parsed.hostname or "").lower()
    needs_warmup = (
        any(k in hostname for k in WARMUP_HOSTS)
        and origin not in _WARMED_ORIGINS
    )

    for attempt in range(attempts):
        if attempt and _deadline_reached(deadline):
            break

        if attempt or needs_warmup:
            _human_like_warmup(page, origin)
            _WARMED_ORIGINS.add(origin)
            needs_warmup = False  # only once

        try:
            response = page.goto(url, wait_until="domcontentloaded", timeout=60000)
            error = None
        except Exception as nav_error:
            error = nav_error
            print(
                f"[RETRY] page did not load ({type(nav_error).__name__}) at {url} "
                f"(attempt {attempt + 1}/{attempts})"
            )
            if attempt + 1 < attempts:
                if _deadline_reached(deadline):
                    break
                RETRY_TALLY.add()
                time.sleep(backoff_delay(attempt))
            continue

        if not is_public_url(page.url):
            raise ValueError("blocked non-public address")

        status = getattr(response, "status", None)
        block = None

        if status is None or status < 400:
            # Give JS-heavy pages a moment to render price elements, and any
            # interstitial challenge a moment to hand over the real page.
            page.wait_for_timeout(random.randint(2000, 4000))
            if not is_public_url(page.url):
                raise ValueError("blocked non-public address")
            block = detect_block(page)
            if block is None:
                return status, None, None
            reason = f"blocked ({block}, HTTP {status})"
        elif status in BLOCKED_STATUSES:
            block = detect_block(page) or f"HTTP {status}"
            reason = f"blocked ({block}, HTTP {status})"
        elif is_transient_status(status):
            reason = f"server error (HTTP {status})"
        else:
            return status, None, None

        print(f"[RETRY] {reason} at {url} (attempt {attempt + 1}/{attempts})")
        if attempt + 1 < attempts:
            if _deadline_reached(deadline):
                break
            RETRY_TALLY.add()
            time.sleep(backoff_delay(attempt))

    return status, error, block


def _free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


def _wait_for_cdp(port: int, *, timeout: float = 30.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(
                f"http://127.0.0.1:{port}/json/version", timeout=2
            ):
                return True
        except (urllib.error.URLError, OSError):
            time.sleep(0.5)
    return False


def start_browser_process(port: int) -> Optional[subprocess.Popen]:
    """Start an ordinary browser window with a debugging port open.

    Measured against Kmart and Target: a browser Playwright launches is refused
    even headful and even with stealth off, while the same build started this
    way is served normally. Headless loses it again, so this mode needs a
    display; under CI that means xvfb-run.
    """

    executable = find_browser_executable()
    if not executable:
        print("[BROWSER] cdp mode: no Chrome or Edge install found")
        return None

    profile = os.getenv("CRAWL_BROWSER_PROFILE", "").strip() or str(
        Path.home() / ".pricetracker-browser"
    )

    command = [
        executable,
        f"--remote-debugging-port={port}",
        f"--user-data-dir={profile}",
        *CDP_ARGS,
    ]

    # CI images run the browser without a usable sandbox; desktops do not need
    # this and are better off keeping it on.
    if os.name != "nt" and os.getenv("CI"):
        command += ["--no-sandbox", "--disable-dev-shm-usage"]

    command.append("about:blank")

    popen_kwargs: dict = {
        "stdout": subprocess.DEVNULL,
        "stderr": subprocess.DEVNULL,
    }
    if os.name == "nt":
        popen_kwargs["creationflags"] = _BELOW_NORMAL_PRIORITY_CLASS

    try:
        process = subprocess.Popen(command, **popen_kwargs)
    except Exception as error:
        print(f"[BROWSER] cdp mode: could not start {executable}: {error}")
        return None

    if not _wait_for_cdp(port):
        print(f"[BROWSER] cdp mode: {executable} never opened port {port}")
        process.terminate()
        return None

    print(f"[BROWSER] cdp mode: driving {Path(executable).name} (profile {profile})")
    return process


HEAVY_ASSET_RESOURCE_TYPES = {"image", "media", "font"}

TRACKER_HOST_SUFFIXES = (
    "googletagmanager.com",
    "google-analytics.com",
    "doubleclick.net",
    "googlesyndication.com",
    "facebook.net",
    "connect.facebook.net",
    "hotjar.com",
    "clarity.ms",
    "tiktok.com",
    "bat.bing.com",
    "newrelic.com",
    "nr-data.net",
    "segment.io",
    "segment.com",
)


def want_block_heavy_assets() -> bool:
    """Block images, media, fonts, and ad/analytics scripts to save proxy traffic.

    Defaults to on when CRAWL_PROXY is configured (keeps residential proxy usage
    tiny while preserving HTML, JSON-LD, OpenGraph image URLs, CSS, and JS).
    Override explicitly with CRAWL_BLOCK_HEAVY_ASSETS=1 or 0.
    """
    raw = os.getenv("CRAWL_BLOCK_HEAVY_ASSETS", "").strip().lower()
    if raw in {"1", "true", "yes"}:
        return True
    if raw in {"0", "false", "no"}:
        return False
    return bool(os.getenv("CRAWL_PROXY", "").strip())


def should_abort_asset_request(resource_type: str, url: str) -> bool:
    if (resource_type or "").lower() in HEAVY_ASSET_RESOURCE_TYPES:
        return True
    try:
        host = (urlparse(url).hostname or "").lower().rstrip(".")
    except Exception:
        return False
    if not host:
        return False
    return any(
        host == suffix or host.endswith(f".{suffix}")
        for suffix in TRACKER_HOST_SUFFIXES
    )


def _prepare_page(page) -> None:
    page.set_default_timeout(60000)
    page.set_default_navigation_timeout(60000)
    if want_block_heavy_assets() and hasattr(page, "route"):
        def _handle_route(route) -> None:
            req = route.request
            if should_abort_asset_request(
                getattr(req, "resource_type", ""),
                getattr(req, "url", ""),
            ):
                route.abort()
            else:
                route.continue_()

        page.route("**/*", _handle_route)
        print("[BROWSER] heavy-asset blocker enabled (blocking image/media/font/trackers)")


def run_with_cdp_page(handler) -> bool:
    """Drive a hand-started browser. Returns False if it could not be set up."""

    port = _free_port()
    process = start_browser_process(port)
    if process is None:
        return False

    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.connect_over_cdp(f"http://127.0.0.1:{port}")
            # Reuse the window's own context. A fresh one would drop the profile's
            # cookies, which is half of why this mode gets through.
            context = browser.contexts[0] if browser.contexts else browser.new_context()
            page = context.pages[0] if context.pages else context.new_page()
            _prepare_page(page)

            try:
                handler(page)
            finally:
                try:
                    browser.close()
                except Exception:
                    pass
    finally:
        try:
            process.terminate()
            process.wait(timeout=10)
        except Exception:
            try:
                process.kill()
            except Exception:
                pass

    return True


def run_with_launched_page(handler) -> None:
    factory, manual_stealth = open_browser_page(sync_playwright())

    with factory as playwright:
        browser, _channel = launch_browser(playwright)
        context = browser.new_context(
            locale="en-AU",
            timezone_id="Australia/Sydney",
            viewport={"width": 1366, "height": 900},
            user_agent=desktop_user_agent(browser),
            # Chrome sets Sec-Fetch-* per request, so overriding them here would
            # send "navigate" on XHRs and give the automation away. Sec-CH-UA is
            # left alone too: the browser's own value matches what JS reports,
            # and a hand-written one would not.
            extra_http_headers={"Accept-Language": "en-AU,en;q=0.9"},
        )
        page = context.new_page()

        if manual_stealth and stealth_sync is not None:
            try:
                stealth_sync(page)
            except Exception:
                pass

        _prepare_page(page)

        try:
            handler(page)
        finally:
            try:
                browser.close()
            except Exception:
                pass


def run_with_page(handler) -> None:
    if browser_mode() == "cdp" and run_with_cdp_page(handler):
        return

    if browser_mode() == "cdp":
        print("[BROWSER] falling back to a Playwright-launched browser")

    run_with_launched_page(handler)


def run_test_mode(test_url: str) -> None:
    retailer = infer_retailer_from_hostname(urlparse(test_url).hostname or "")
    paused = [] if include_paused_env() else load_paused_shops()
    if paused and is_shop_paused(retailer, test_url, paused=paused):
        print(f"[INFO] Paused shops: {', '.join(paused)} (see paused-shops.json)")
        return

    def handler(page) -> None:
        try:
            status, error, block = goto_with_retry(page, test_url)
        except ValueError as blocked_error:
            print(f"[TEST_NAV_FAIL] url={test_url} err={blocked_error}")
            return

        if error is not None:
            print(f"[TEST_NAV_FAIL] url={test_url} err={error}")
            return

        if block:
            print(f"[TEST_BLOCKED] url={test_url} status={status} reason={block!r}")
            if is_public_url(page.url):
                save_page_snapshot(page, label=urlparse(test_url).hostname or "page")
            return

        if status and status >= 400:
            print(f"[TEST_HTTP_{status}] url={test_url}")
            return

        price, source, stock = scrape_price(page, url=test_url, retailer=retailer)
        image_url, image_candidates = extract_product_images(page, test_url)
        print(
            f"[TEST_RESULT] url={test_url} retailer={retailer} "
            f"price={price} source={source} stock={stock} image={image_url} "
            f"candidates={len(image_candidates)}"
        )

        if price is None and stock != "unavailable" and is_public_url(page.url):
            save_page_snapshot(page, label=urlparse(test_url).hostname or "page")

    run_with_page(handler)


def _count_by_shop(rows: Iterable[dict]) -> dict[str, int]:
    """Count link rows per shop key, using the same key as the crawl loop."""

    counts: dict[str, int] = {}
    for row in rows:
        url = str(row.get("url") or "")
        hostname = urlparse(url).hostname or ""
        retailer = str(row.get("retailer") or "") or infer_retailer_from_hostname(hostname)
        key = normalise_shop_key(retailer) or normalise_shop_key(hostname) or hostname.lower()
        counts[key] = counts.get(key, 0) + 1
    return counts


def run() -> None:
    _WARMED_ORIGINS.clear()
    project_root = Path(__file__).resolve().parent.parent
    load_dotenv(project_root / ".env.local")
    load_dotenv(project_root / ".env")

    test_url = os.getenv("TEST_URL", "").strip()
    if test_url:
        run_test_mode(test_url)
        return

    supabase = create_supabase()
    jobs = claim_crawl_jobs(supabase)
    job_ids = [str(job.get("id")) for job in jobs if job.get("id")]
    done_ids = list(job_ids)
    requeue_ids: list = []
    budget_requeue_ids: list = []
    budget_requeue_message = ""
    outcome = "done"
    error_text = ""
    global _RUN_DEADLINE
    _RUN_DEADLINE = None

    try:
        raw_links = select_links_for_run(supabase, jobs)
        paused = [] if include_paused_env() else load_paused_shops()
        unpaused_raw_links = (
            [
                row
                for row in raw_links
                if not is_shop_paused(
                    str(row.get("retailer") or ""),
                    str(row.get("url") or ""),
                    paused=paused,
                )
            ]
            if paused
            else raw_links
        )

        force_product_ids = {
            pid
            for pid in (
                [os.getenv("CRAWL_PRODUCT_ID", "").strip()]
                + [str(job.get("product_id") or "").strip() for job in jobs]
            )
            if pid
        }
        force_link_ids = {
            lid
            for lid in (
                [os.getenv("CRAWL_LINK_ID", "").strip()]
                + [str(job.get("link_id") or "").strip() for job in jobs]
            )
            if lid
        }

        retailer_links = filter_links_by_retailer(raw_links)
        profiles = load_owner_profiles(supabase)
        links = order_and_filter_links_by_owner(retailer_links, profiles)
        links = filter_recently_checked_links(
            links,
            force_product_ids=force_product_ids,
            force_link_ids=force_link_ids,
        )
        done_ids, requeue_ids = split_finished_jobs(jobs, unpaused_raw_links, links)

        # Links this run will not touch, by shop, for the health summary.
        unpaused_ids = {id(row) for row in unpaused_raw_links}
        kept_ids = {id(row) for row in retailer_links}
        paused_counts = _count_by_shop(
            row for row in raw_links if id(row) not in unpaused_ids
        )
        not_run_here_counts = _count_by_shop(
            row
            for row in unpaused_raw_links
            if id(row) not in kept_ids
        )

        if not links:
            print("[INFO] No active tracked links matched the current filter.")
            write_step_summary(
                format_health_markdown(
                    {}, paused=paused_counts, not_run_here=not_run_here_counts
                )
            )
            return

        url_groups = group_links_by_url(links)
        origin = (
            "Apify"
            if os.getenv("APIFY_IS_AT_HOME")
            else ("GitHub Actions" if os.getenv("CI") else "this PC")
        )
        dedup_note = (
            f" across {len(url_groups)} unique URL(s)"
            if len(url_groups) < len(links)
            else ""
        )
        log_event(
            supabase,
            level="info",
            message=f"Crawl started ({origin}): {len(links)} link(s){dedup_note}.",
        )

        stats = {"ok": 0, "failed": 0, "skipped_blocked": 0, "not_reached": 0}
        shop_stats: dict[str, dict[str, int]] = {}
        crawl_started = time.monotonic()
        budget_seconds = time_budget_seconds(os.environ)
        _RUN_DEADLINE = (crawl_started + budget_seconds) if budget_seconds > 0 else None
        budget_hit = False
        pending_entries: list = []
        block_limit = shop_block_limit()
        consecutive_blocks: dict[str, int] = {}
        tripped_shops: set[str] = set()
        tripped_reasons: dict[str, str] = {}
        unreached_ids: set[str] = set()

        def _shop_bucket(key: str) -> dict[str, int]:
            bucket = shop_stats.get(key)
            if bucket is None:
                bucket = new_shop_bucket()
                shop_stats[key] = bucket
            return bucket

        def _mark_budget_unreached(group: list[dict], bucket: dict[str, int]) -> None:
            nonlocal budget_hit
            if not budget_hit:
                budget_hit = True
                print(
                    f"[INFO] Time budget of {budget_seconds / 60:g} minute(s) "
                    "used up; leaving the remaining links for the next run."
                )
            stats["not_reached"] += len(group)
            bucket["not_reached"] += len(group)
            unreached_ids.update(str(row.get("id")) for row in group)

        def _row_meta(row: dict) -> Tuple[str, str, str, str, Optional[Decimal]]:
            link_id = str(row.get("id"))
            url = str(row.get("url") or "")
            hostname = urlparse(url).hostname or ""
            retailer = str(row.get("retailer") or "") or infer_retailer_from_hostname(
                hostname
            )
            product = row.get("products") or {}
            product_name = str(product.get("name") or "this product")
            target_price = parse_price_decimal(product.get("target_price"))
            return link_id, url, retailer, product_name, target_price

        # Fast-path Kmart SKU links through Constructor.io before starting a browser,
        # so API-only runs do not even need to launch Chrome.
        browser_groups: list[list[dict]] = []
        for group in url_groups:
            primary = group[0]
            link_id, url, retailer, product_name, _ = _row_meta(primary)
            if not url:
                for row in group:
                    r_id, _, _, r_name, _ = _row_meta(row)
                    log_event(
                        supabase,
                        level="warning",
                        message=f"{r_name}: a tracked link has no URL saved.",
                        link_id=r_id,
                    )
                continue

            kmart_sku = kmart_sku_from_url(url)
            if not kmart_sku:
                browser_groups.append(group)
                continue

            shop_key = normalise_shop_key(retailer) or "kmart"
            bucket = _shop_bucket(shop_key)
            if budget_hit or budget_exhausted(
                crawl_started, time.monotonic(), budget_seconds
            ):
                _mark_budget_unreached(group, bucket)
                continue

            retries_before = RETRY_TALLY.count
            price = fetch_kmart_price(kmart_sku)
            kmart_image = _LAST_KMART_IMAGES.get(str(kmart_sku).strip())
            bucket["retries"] += RETRY_TALLY.count - retries_before
            if kmart_image:
                for row in group:
                    set_link_image(
                        supabase,
                        link_id=str(row.get("id")),
                        image_url=kmart_image,
                        candidates=[kmart_image],
                    )
            if price is not None:
                for row in group:
                    r_id, _, r_retailer, r_name, r_target = _row_meta(row)
                    try:
                        insert_price_history(supabase, link_id=r_id, price=price)
                        set_link_stock_status(supabase, link_id=r_id, status="in_stock")
                        stats["ok"] += 1
                        bucket["ok"] += 1
                        print(f"[OK] {r_name} at {r_retailer}: ${price} (via KMART_API)")
                    except Exception as error:
                        stats["failed"] += 1
                        bucket["failed"] += 1
                        log_event(
                            supabase,
                            level="error",
                            message=f"{r_name} at {r_retailer}: could not save price ({error}).",
                            link_id=r_id,
                        )
                    if r_target is not None and price <= r_target:
                        print(
                            f"[TARGET_HIT] {r_name} at {r_retailer}: ${price} <= ${r_target}"
                        )
                time.sleep(random.uniform(1, 2))
                continue

            if os.getenv("CI"):
                for row in group:
                    r_id, _, r_retailer, r_name, _ = _row_meta(row)
                    stats["failed"] += 1
                    bucket["failed"] += 1
                    log_event(
                        supabase,
                        level="warning",
                        message=(
                            f"{r_name} at {r_retailer}: could not find a price. "
                            "The item may be out of stock or no longer listed."
                        ),
                        link_id=r_id,
                    )
                time.sleep(random.uniform(1, 2))
                continue

            # Local PC fallback: try Playwright if the Kmart API missed this SKU.
            browser_groups.append(group)

        def _try_target_api_fallback(
            group: list[dict], url: str, bucket: dict[str, int]
        ) -> bool:
            if not target_product_from_url(url):
                return False
            retries_before = RETRY_TALLY.count
            t_price, t_image = fetch_target_quote(url)
            bucket["retries"] += RETRY_TALLY.count - retries_before
            if t_image:
                for row in group:
                    set_link_image(
                        supabase,
                        link_id=str(row.get("id")),
                        image_url=t_image,
                        candidates=[t_image],
                    )
            if t_price is None:
                return False
            for row in group:
                r_id, _, r_retailer, r_name, r_target = _row_meta(row)
                try:
                    insert_price_history(supabase, link_id=r_id, price=t_price)
                    set_link_stock_status(supabase, link_id=r_id, status="in_stock")
                    stats["ok"] += 1
                    bucket["ok"] += 1
                    print(f"[OK] {r_name} at {r_retailer}: ${t_price} (via TARGET_API)")
                except Exception as error:
                    stats["failed"] += 1
                    bucket["failed"] += 1
                    log_event(
                        supabase,
                        level="error",
                        message=f"{r_name} at {r_retailer}: could not save price ({error}).",
                        link_id=r_id,
                    )
                if r_target is not None and t_price <= r_target:
                    print(
                        f"[TARGET_HIT] {r_name} at {r_retailer}: ${t_price} <= ${r_target}"
                    )
            return True

        def _note_shop_unreachable(
            shop_key: str, retailer: str, *, reason: str = "would not load"
        ) -> None:
            if block_limit <= 0:
                return
            consecutive_blocks[shop_key] = consecutive_blocks.get(shop_key, 0) + 1
            if consecutive_blocks[shop_key] >= block_limit:
                tripped_shops.add(shop_key)
                tripped_reasons[shop_key] = reason
                print(
                    f"[INFO] {retailer} {reason} {consecutive_blocks[shop_key]} "
                    f"URL(s) in a row; skipping remaining {retailer} links this run."
                )

        def handler(page) -> None:
            for group in browser_groups:
                primary = group[0]
                link_id, url, retailer, product_name, _ = _row_meta(primary)
                hostname = urlparse(url).hostname or ""
                shop_key = normalise_shop_key(retailer) or normalise_shop_key(hostname) or hostname.lower()
                bucket = _shop_bucket(shop_key)

                if block_limit > 0 and shop_key in tripped_shops:
                    if not (
                        budget_hit
                        or budget_exhausted(
                            crawl_started, time.monotonic(), budget_seconds
                        )
                    ) and _try_target_api_fallback(group, url, bucket):
                        time.sleep(random.uniform(1, 2))
                        continue
                    stats["skipped_blocked"] += len(group)
                    bucket["skipped_blocked"] += len(group)
                    continue

                # Stop starting new links before the Actions job timeout kills
                # the run, so the summary is printed and jobs are handed back.
                if budget_hit or budget_exhausted(
                    crawl_started, time.monotonic(), budget_seconds
                ):
                    _mark_budget_unreached(group, bucket)
                    continue

                retries_before = RETRY_TALLY.count
                try:
                    status, nav_error, block = goto_with_retry(page, url)
                except ValueError as blocked_error:
                    status, nav_error, block = None, blocked_error, None
                bucket["retries"] += RETRY_TALLY.count - retries_before

                # A shop that will not load or keeps answering with server errors
                # counts towards the circuit breaker just like a bot block.
                unreachable = (
                    nav_error is not None and not isinstance(nav_error, ValueError)
                ) or is_transient_status(status)

                if nav_error is not None:
                    for row in group:
                        r_id, _, r_retailer, r_name, _ = _row_meta(row)
                        stats["failed"] += 1
                        bucket["failed"] += 1
                        log_event(
                            supabase,
                            level="error",
                            message=f"{r_name} at {r_retailer}: page would not load ({nav_error}).",
                            link_id=r_id,
                        )
                    if unreachable:
                        _note_shop_unreachable(
                            shop_key, retailer, reason="would not load"
                        )
                    time.sleep(random.uniform(2, 4))
                    continue

                blocked = bool(block) or (bool(status) and status in BLOCKED_STATUSES)

                if status and status >= 400 and not blocked:
                    for row in group:
                        r_id, _, r_retailer, r_name, _ = _row_meta(row)
                        stats["failed"] += 1
                        bucket["failed"] += 1
                        if unreachable:
                            message = (
                                f"{r_name} at {r_retailer}: the shop had a problem "
                                f"(HTTP {status}). We will try again next run."
                            )
                        else:
                            message = (
                                f"{r_name} at {r_retailer}: link looks dead (HTTP {status}). "
                                "It may need replacing."
                            )
                        log_event(
                            supabase,
                            level="warning" if unreachable else "error",
                            message=message,
                            link_id=r_id,
                        )
                    if unreachable:
                        _note_shop_unreachable(
                            shop_key, retailer, reason="returned server errors for"
                        )
                    time.sleep(random.uniform(2, 4))
                    continue

                # A blocked response still gets one parse attempt: some bot walls
                # answer 403 while serving the real page underneath. Only trust
                # structured product data in that case — CSS on an error page
                # would write a fake price and bump the "checked" date.
                try:
                    image_url, image_candidates = extract_product_images(page, url)
                except Exception as error:
                    image_url, image_candidates = None, []
                    print(f"[WARN] image extract failed for {url}: {error}")
                if image_url:
                    for row in group:
                        r_id = str(row.get("id"))
                        set_link_image(
                            supabase,
                            link_id=r_id,
                            image_url=image_url,
                            candidates=image_candidates,
                        )

                try:
                    price, source, stock = scrape_price(page, url=url, retailer=retailer)
                except Exception as error:
                    price, source, stock = None, "ERROR", "unknown"
                    print(f"[WARN] scrape failed for {url}: {error}")

                if blocked and source not in {"JSON_LD", "SHOPIFY_JSON"}:
                    price = None
                    if stock != "unavailable":
                        stock = "unknown"

                if stock == "unavailable":
                    consecutive_blocks[shop_key] = 0
                    for row in group:
                        r_id, _, r_retailer, r_name, _ = _row_meta(row)
                        set_link_stock_status(supabase, link_id=r_id, status="unavailable")
                        stats["ok"] += 1
                        bucket["ok"] += 1
                        log_event(
                            supabase,
                            level="info",
                            message=f"{r_name} at {r_retailer}: currently unavailable.",
                            link_id=r_id,
                        )
                        print(f"[UNAVAILABLE] {r_name} at {r_retailer}")
                    time.sleep(random.uniform(2, 4))
                    continue

                if price is None:
                    if blocked:
                        if block_limit > 0:
                            consecutive_blocks[shop_key] = (
                                consecutive_blocks.get(shop_key, 0) + 1
                            )
                            if consecutive_blocks[shop_key] >= block_limit:
                                tripped_shops.add(shop_key)
                                tripped_reasons[shop_key] = "blocked"
                                print(
                                    f"[INFO] {retailer} blocked {consecutive_blocks[shop_key]} "
                                    f"URL(s) in a row; skipping remaining {retailer} links this run."
                                )
                        if _try_target_api_fallback(group, url, bucket):
                            time.sleep(random.uniform(1, 2))
                            continue

                    known = host_is_known(hostname)
                    if not known:
                        pending_entries.append(
                            {
                                "host": normalised_host(hostname),
                                "retailer": retailer,
                                "reason": "blocked" if blocked else "no_price",
                                "sampleUrl": url,
                            }
                        )
                    ci_hint = (
                        " (GitHub Actions IPs are blocked by Akamai at the network level —"
                        " set CRAWL_SKIP_RETAILERS=target,bigw,toymate and run those from a"
                        " local machine or configure CRAWL_PROXY)"
                        if (blocked and os.getenv("CI") and any(
                            k in hostname.lower()
                            for k in ("bigw", "target", "toymate")
                        ))
                        else ""
                    )
                    for row in group:
                        r_id, _, r_retailer, r_name, _ = _row_meta(row)
                        stats["failed"] += 1
                        bucket["failed"] += 1
                        if blocked:
                            message = (
                                f"{r_name} at {r_retailer}: the shop blocked our price check "
                                f"({block or f'HTTP {status}'}). The link is probably fine; "
                                f"we will try again next run.{ci_hint}"
                            )
                        elif not known:
                            message = (
                                f"{r_name} at {r_retailer}: pending crawler support for "
                                f"{normalised_host(hostname)}. Generic parsers found no price."
                            )
                        else:
                            message = (
                                f"{r_name} at {r_retailer}: could not find a price on the page. "
                                "The shop may have changed its layout or the item is out of stock."
                            )
                        log_event(supabase, level="warning", message=message, link_id=r_id)
                    if is_public_url(page.url):
                        save_page_snapshot(page, label=f"{retailer}-{link_id}")

                    time.sleep(random.uniform(2, 4))
                    continue

                consecutive_blocks[shop_key] = 0
                pack_size = parse_pack_size(extract_page_heading(page))
                for row in group:
                    r_id, _, r_retailer, r_name, r_target = _row_meta(row)
                    try:
                        insert_price_history(supabase, link_id=r_id, price=price)
                        set_link_stock_status(supabase, link_id=r_id, status="in_stock")
                        update_pack_size(supabase, r_id, pack_size, row.get("pack_size"))
                        stats["ok"] += 1
                        bucket["ok"] += 1
                        print(f"[OK] {r_name} at {r_retailer}: ${price} (via {source})")
                    except Exception as error:
                        stats["failed"] += 1
                        bucket["failed"] += 1
                        log_event(
                            supabase,
                            level="error",
                            message=f"{r_name} at {r_retailer}: could not save price ({error}).",
                            link_id=r_id,
                        )
                    if r_target is not None and price <= r_target:
                        print(
                            f"[TARGET_HIT] {r_name} at {r_retailer}: ${price} <= ${r_target}"
                        )

                time.sleep(random.uniform(2, 4))

        if browser_groups:
            if budget_hit:
                for group in browser_groups:
                    _, url, retailer, _, _ = _row_meta(group[0])
                    hostname = urlparse(url).hostname or ""
                    shop_key = (
                        normalise_shop_key(retailer)
                        or normalise_shop_key(hostname)
                        or hostname.lower()
                    )
                    _mark_budget_unreached(group, _shop_bucket(shop_key))
            else:
                run_with_page(handler)

        pending_hosts = record_pending_retailers(pending_entries)
        if pending_entries:
            unique = sorted({row["host"] for row in pending_entries if row.get("host")})
            log_event(
                supabase,
                level="info",
                message=(
                    "Needs crawler support: "
                    + ", ".join(unique)
                    + ". Listed in crawler/pending-retailers.json for the next code update."
                ),
            )
        print(f"[PENDING] {len(pending_hosts)} unknown host(s) in {PENDING_RETAILERS_PATH.name}")

        if shop_stats:
            print("[SHOP_SUMMARY] " + format_shop_summary(shop_stats))

        if budget_hit:
            # Any job whose links were only partly reached (or a full crawl with
            # unreached links) goes back to pending with a time-budget message.
            done_ids, budget_requeue_ids = split_budget_jobs(
                jobs, links, unreached_ids, done_ids
            )
            budget_requeue_message = (
                f"Crawl stopped early after {budget_seconds / 60:g} minute(s); "
                "remaining links will be checked on the next run."
            )
            log_event(
                supabase,
                level="warning",
                message=(
                    f"Crawl stopped early after {budget_seconds / 60:g} minute(s): "
                    f"{stats['not_reached']} link(s) left for the next run."
                ),
            )

        write_step_summary(
            format_health_markdown(
                shop_stats,
                paused=paused_counts,
                not_run_here=not_run_here_counts,
                budget_minutes=budget_seconds / 60,
                budget_hit=budget_hit,
                elapsed_seconds=time.monotonic() - crawl_started,
            )
        )

        if stats["skipped_blocked"]:
            reasons = {tripped_reasons.get(k, "blocked") for k in tripped_shops}
            if reasons == {"blocked"}:
                skip_reason = "repeated blocks"
            elif "blocked" not in reasons:
                skip_reason = "repeated errors"
            else:
                skip_reason = "repeated blocks or errors"
            log_event(
                supabase,
                level="info",
                message=(
                    f"Skipped {stats['skipped_blocked']} link(s) after {skip_reason} at: "
                    + ", ".join(sorted(tripped_shops))
                    + "."
                ),
            )

        if stats["failed"]:
            log_event(
                supabase,
                level="warning",
                message=(
                    f"Crawl finished: {stats['ok']} price(s) updated, "
                    f"{stats['failed']} link(s) had trouble."
                ),
            )
        else:
            log_event(
                supabase,
                level="success",
                message=f"Crawl finished: {stats['ok']} price(s) updated, no failures.",
            )

        print(
            f"[DONE] updated={stats['ok']} failed={stats['failed']}"
            + (
                f" skipped_blocked={stats['skipped_blocked']}"
                if stats["skipped_blocked"]
                else ""
            )
            + (f" not_reached={stats['not_reached']}" if stats["not_reached"] else "")
        )
    except Exception as error:
        outcome = "failed"
        error_text = str(error)
        done_ids = job_ids
        requeue_ids = []
        budget_requeue_ids = []
        print(f"[ERROR] Crawl stopped: {error}")
    finally:
        _RUN_DEADLINE = None
        if outcome == "failed":
            finish_crawl_jobs(supabase, job_ids, "failed", error_text)
        else:
            finish_crawl_jobs(supabase, done_ids, "done")
            if requeue_ids:
                finish_crawl_jobs(
                    supabase,
                    requeue_ids,
                    "pending",
                    "Waiting for a runner that can reach this shop.",
                )
            if budget_requeue_ids:
                finish_crawl_jobs(
                    supabase,
                    budget_requeue_ids,
                    "pending",
                    budget_requeue_message,
                )


if __name__ == "__main__":
    run()
