"""Deadlock detection cases. Created by Muhammad Adnan"""
from app.services import deadlock

NODES = ["P1", "P2", "R1", "R2"]
EDGES = [
    {"a": "R1", "b": "P1", "dir": "ab", "kind": "alloc"},
    {"a": "P1", "b": "R2", "dir": "ab", "kind": "request"},
    {"a": "R2", "b": "P2", "dir": "ab", "kind": "alloc"},
    {"a": "P2", "b": "R1", "dir": "ab", "kind": "request"},
]


def test_true_deadlock_cycle():
    r = deadlock.detect(NODES, {"R1": 1, "R2": 1}, EDGES)
    assert r["deadlocked"] == ["P1", "P2"]
    assert r["order"] == []
    assert r["waiting"] == []
    assert r["cycle"] == ["R1", "P1", "R2", "P2"]
    assert r["available"] == {"R1": 0, "R2": 0}
    assert r["standard_edges"] == 4
    assert r["visual_edges"] == 0


def test_cycle_with_free_instance_is_not_deadlock():
    r = deadlock.detect(NODES, {"R1": 2, "R2": 1}, EDGES)
    assert r["deadlocked"] == []
    assert r["order"] == ["P2", "P1"]
    assert r["waiting"] == ["P1"]  # still waits for R2 at the start
    assert r["cycle"] == ["R1", "P1", "R2", "P2"]  # cycle, but no deadlock
    assert r["available"] == {"R1": 1, "R2": 0}


def test_visual_edges_and_over_allocation():
    edges = [
        {"a": "R1", "b": "P1", "dir": "ab", "kind": "alloc", "units": 2},
        {"a": "P1", "b": "R1", "dir": "both", "kind": "custom"},
        {"a": "P1", "b": "P2", "dir": "none", "kind": "custom"},
        {"a": "P2", "b": "P2", "dir": "ab", "kind": "custom"},
    ]
    r = deadlock.detect(NODES, {"R1": 1, "R2": 1}, edges)
    assert r["standard_edges"] == 1
    assert r["visual_edges"] == 3
    assert r["over_allocated"] == [
        {"resource": "R1", "allocated": 2, "total": 1}]
    assert r["available"]["R1"] == -1
    assert r["deadlocked"] == []  # P1 requests nothing, so it can finish
    assert r["order"] == ["P1"]


def test_ba_direction_and_units_default():
    edges = [
        # dir "ba": the real direction is R1 -> P1 (allocation)
        {"a": "P1", "b": "R1", "dir": "ba", "kind": "alloc", "units": None},
        {"a": "P1", "b": "R1", "dir": "ab", "kind": "request"},
    ]
    r = deadlock.detect(["P1", "R1"], {"R1": 1}, edges)
    assert r["standard_edges"] == 2
    assert r["deadlocked"] == ["P1"]
