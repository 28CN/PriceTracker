"""Pure-function tests for pack size parsing and shrinkflation detection."""

import pytest

import main


@pytest.mark.parametrize(
    "text, expected",
    [
        ("500g", "500 g"),
        ("1.25L", "1.25 L"),
        ("1.5 litre", "1.5 L"),
        ("1.5 Litres", "1.5 L"),
        ("24 x 375ml", "24 x 375 ml"),
        ("24×375 mL", "24 x 375 ml"),
        ("10 Pack", "10 pack"),
        ("10pk", "10 pack"),
        ("10-Pack", "10 pack"),
        ("Cadbury Dairy Milk Chocolate Block 180g", "180 g"),
        ("Hot Wheels Basic Car", None),
        ("Coles Milk 2L Bonus 500ml", "500 ml"),
        ("Milo Chocolate Malt 1.25kg", "1.25 kg"),
        ("Pasta 500 grams", "500 g"),
        ("", None),
        ("   ", None),
    ],
)
def test_parse_pack_size(text, expected):
    assert main.parse_pack_size(text) == expected


@pytest.mark.parametrize(
    "size, expected",
    [
        ("500 g", (500.0, "g")),
        ("1 kg", (1000.0, "g")),
        ("1.25 kg", (1250.0, "g")),
        ("375 ml", (375.0, "ml")),
        ("1.25 L", (1250.0, "ml")),
        ("24 x 375 ml", (9000.0, "ml")),
        ("2 x 1.5 L", (3000.0, "ml")),
        ("10 pack", (10.0, "pack")),
    ],
)
def test_pack_size_value(size, expected):
    assert main.pack_size_value(size) == expected


@pytest.mark.parametrize("size", ["", "not a size", "0 g", "0 x 375 ml", "500 boxes"])
def test_pack_size_value_invalid(size):
    assert main.pack_size_value(size) is None


def test_decide_pack_update_none_when_new_missing():
    assert main.decide_pack_update(None, None) is None
    assert main.decide_pack_update("200 g", None) is None
    assert main.decide_pack_update("200 g", "") is None


def test_decide_pack_update_initial_size():
    assert main.decide_pack_update(None, "200 g") == {"pack_size": "200 g"}
    assert main.decide_pack_update("", "1.25 L") == {"pack_size": "1.25 L"}


def test_decide_pack_update_flags_shrink_over_one_percent():
    now = "2026-11-29T00:00:00+00:00"
    assert main.decide_pack_update("200 g", "180 g", now=now) == {
        "pack_size": "180 g",
        "previous_pack_size": "200 g",
        "pack_size_changed_at": now,
    }
    # Cross-unit within same family: 1 kg (1000 g) -> 900 g
    assert main.decide_pack_update("1 kg", "900 g", now=now) == {
        "pack_size": "900 g",
        "previous_pack_size": "1 kg",
        "pack_size_changed_at": now,
    }
    # Multipack shrink: 24 x 375 ml (9000 ml) -> 20 x 375 ml (7500 ml)
    assert main.decide_pack_update("24 x 375 ml", "20 x 375 ml", now=now) == {
        "pack_size": "20 x 375 ml",
        "previous_pack_size": "24 x 375 ml",
        "pack_size_changed_at": now,
    }


def test_decide_pack_update_ignores_unchanged_or_tiny_drop():
    assert main.decide_pack_update("200 g", "200 g") is None
    # 0.5% drop is not > 1%
    assert main.decide_pack_update("200 g", "199 g") is None
    # Exactly 1% drop is not > 1%
    assert main.decide_pack_update("100 g", "99 g") is None
    # Equivalent amount across units (1000 g == 1 kg)
    assert main.decide_pack_update("1000 g", "1 kg") is None


def test_decide_pack_update_larger_or_different_units_only_updates_pack_size():
    assert main.decide_pack_update("180 g", "200 g") == main._pack_reset("200 g")
    assert main.decide_pack_update("500 g", "500 ml") == main._pack_reset("500 ml")
    assert main.decide_pack_update("10 pack", "500 g") == main._pack_reset("500 g")


class _FakeQuery:
    def __init__(self, table_name, recorder, error=None):
        self._table = table_name
        self._recorder = recorder
        self._error = error
        self._op = None
        self._payload = None
        self._eq = None

    def update(self, payload):
        self._op = "update"
        self._payload = payload
        return self

    def insert(self, payload):
        self._op = "insert"
        self._payload = payload
        return self

    def eq(self, col, val):
        self._eq = (col, val)
        return self

    def execute(self):
        if self._error is not None:
            raise self._error
        self._recorder.append((self._table, self._op, self._payload, self._eq))
        return {"data": []}


class _FakeSupabase:
    def __init__(self, fail_table=None, error=None):
        self.calls = []
        self._fail_table = fail_table
        self._error = error

    def table(self, name):
        err = self._error if name == self._fail_table else None
        return _FakeQuery(name, self.calls, error=err)


def test_update_pack_size_logs_warning_on_shrink():
    sb = _FakeSupabase()
    main.update_pack_size(sb, "link-1", "180 g", "200 g")
    assert len(sb.calls) == 2
    assert sb.calls[0][0] == "tracked_links"
    assert sb.calls[0][1] == "update"
    assert sb.calls[0][2]["pack_size"] == "180 g"
    assert sb.calls[0][2]["previous_pack_size"] == "200 g"
    assert "pack_size_changed_at" in sb.calls[0][2]
    assert sb.calls[1] == (
        "crawl_events",
        "insert",
        {
            "link_id": "link-1",
            "level": "warning",
            "message": "Pack got smaller: 200 g to 180 g.",
        },
        None,
    )


def test_update_pack_size_swallows_missing_column_error():
    sb = _FakeSupabase(
        fail_table="tracked_links",
        error=RuntimeError('column "pack_size" of relation "tracked_links" does not exist'),
    )
    main.update_pack_size(sb, "link-1", "180 g", "200 g")
    assert sb.calls == []


def test_reset_clears_flag():
    assert main._pack_reset("200 g") == {
        "pack_size": "200 g",
        "previous_pack_size": None,
        "pack_size_changed_at": None,
    }
