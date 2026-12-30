"""Hand-computed disk cases (classic queue, head 53, size 200, up).
Created by Muhammad Adnan
"""
import pytest

from app.services import disk

REQUESTS = [98, 183, 37, 122, 14, 124, 65, 67]


def test_classic_comparison():
    r = disk.simulate("scan", REQUESTS, head=53, size=200, direction="up")
    assert r["comparison"] == {"fcfs": 640, "sstf": 236, "scan": 331,
                               "cscan": 382, "look": 299, "clook": 322}
    assert r["path"] == [53, 65, 67, 98, 122, 124, 183, 199, 37, 14]
    assert r["total"] == 331
    assert r["average"] == pytest.approx(331 / 8)


def test_scan_down_visits_zero_only_when_other_side_nonempty():
    r = disk.simulate("scan", [10, 90], head=50, size=100, direction="down")
    assert r["path"] == [50, 10, 0, 90]
    assert r["total"] == 140
    r2 = disk.simulate("scan", [10, 20], head=50, size=100, direction="down")
    assert r2["path"] == [50, 20, 10]  # nothing above: no trip to 0


def test_cscan_up_wraps_through_both_ends():
    r = disk.simulate("cscan", REQUESTS, head=53, size=200, direction="up")
    assert r["path"] == [53, 65, 67, 98, 122, 124, 183, 199, 0, 14, 37]
    assert r["total"] == 382
