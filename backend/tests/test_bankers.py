"""Banker's algorithm cases. Created by Muhammad Adnan"""
from app.services import bankers

ALLOC = [[0, 1, 0], [2, 0, 0], [3, 0, 2], [2, 1, 1], [0, 0, 2]]
MAX = [[7, 5, 3], [3, 2, 2], [9, 0, 2], [2, 2, 2], [4, 3, 3]]
AVAIL = [3, 3, 2]


def test_textbook_safe_sequence():
    r = bankers.safety(ALLOC, MAX, AVAIL)
    assert r["safe"] is True
    assert r["sequence"] == [1, 3, 4, 0, 2]
    assert r["stuck"] == []
    assert r["need"][0] == [7, 4, 3]
    assert r["steps"][0]["process"] == 1
    assert r["steps"][0]["work"] == [3, 3, 2]
    assert r["steps"][0]["after"] == [5, 3, 2]
    assert r["work"] == [10, 5, 7]


def test_unsafe_state_reports_stuck():
    r = bankers.safety([[1, 0], [0, 1]], [[2, 1], [1, 2]], [0, 0])
    assert r["safe"] is False
    assert r["sequence"] == []
    assert r["stuck"] == [0, 1]


def test_request_granted_when_state_stays_safe():
    r = bankers.request(ALLOC, MAX, AVAIL, process=1, req=[1, 0, 2])
    assert r["granted"] is True
    assert r["available"] == [2, 3, 0]
    assert r["allocation"][1] == [3, 0, 2]
    assert r["sequence"] == [1, 3, 4, 0, 2]
    assert r["reason"].startswith("Granted:")


def test_request_denied_over_need_and_over_available():
    over_need = bankers.request(ALLOC, MAX, AVAIL, process=0, req=[8, 0, 0])
    assert over_need["granted"] is False
    assert "more than its remaining need" in over_need["reason"]
    assert over_need["allocation"] is None
    must_wait = bankers.request(ALLOC, MAX, AVAIL, process=0, req=[7, 4, 3])
    assert must_wait["granted"] is False
    assert "must wait" in must_wait["reason"]


def test_request_denied_when_it_would_make_state_unsafe():
    r = bankers.request(ALLOC, MAX, AVAIL, process=4, req=[3, 3, 0])
    assert r["granted"] is False
    assert "unsafe state" in r["reason"]
    assert r["sequence"] is None
