"""Hand-computed memory cases. Created by Muhammad Adnan"""
import pytest

from app.services import memory

REFS = ["1", "2", "3", "1", "4"]  # 2 frames


def test_page_replacement_comparison():
    r = memory.page_replacement("opt", REFS, 2)
    assert r["comparison"] == {"fifo": 5, "lru": 5, "opt": 4,
                               "lfu": 5, "clock": 5}
    assert r["faults"] == 4
    assert r["hits"] == 1
    assert r["hit_ratio"] == pytest.approx(0.2)
    assert [s["hit"] for s in r["steps"]] == [False, False, False, True, False]
    assert r["steps"][-1]["frames"] == ["4", "3"]


def test_clock_hand_and_bits():
    r = memory.page_replacement("clock", REFS, 2)
    assert [s["frames"] for s in r["steps"]] == [
        ["1"], ["1", "2"], ["3", "2"], ["3", "1"], ["4", "1"]]
    assert r["faults"] == 5


def test_lfu_tie_break_by_last_use():
    r = memory.page_replacement("lfu", REFS, 2)
    assert [s["frames"] for s in r["steps"]] == [
        ["1"], ["1", "2"], ["3", "2"], ["3", "1"], ["4", "1"]]


BLOCKS = [100, 500, 200, 300, 600]
PROCS = [212, 417, 112, 426]


def test_first_fit():
    r = memory.allocation("first", BLOCKS, PROCS)
    assert r["allocation"] == [1, 4, 1, None]
    assert r["free"] == [100, 176, 200, 300, 183]
    assert r["block_processes"] == [[], [0, 2], [], [], [1]]
    assert r["allocated"] == 3


def test_allocation_comparison_counts():
    r = memory.allocation("best", BLOCKS, PROCS)
    assert r["allocated"] == 4
    assert r["comparison"] == {"first": 3, "best": 4, "worst": 3, "next": 3}


def test_next_fit_starts_at_last_success():
    r = memory.allocation("next", BLOCKS, PROCS)
    # 212->block1, 417->block4, 112 stays in block4, 426 fits nowhere.
    assert r["allocation"] == [1, 4, 4, None]
