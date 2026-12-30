"""Hand-computed CPU scheduling cases. Created by Muhammad Adnan"""
import pytest

from app.services import cpu

TEXTBOOK = [
    {"name": "P1", "arrival": 0, "burst": 5, "priority": 2, "queue": 1},
    {"name": "P2", "arrival": 1, "burst": 3, "priority": 1, "queue": 0},
    {"name": "P3", "arrival": 2, "burst": 8, "priority": 4, "queue": 2},
    {"name": "P4", "arrival": 3, "burst": 6, "priority": 3, "queue": 1},
]


def test_fcfs_textbook():
    r = cpu.simulate("fcfs", TEXTBOOK)
    assert r["timeline"] == [0] * 5 + [1] * 3 + [2] * 8 + [3] * 6
    assert [p["completion"] for p in r["processes"]] == [5, 8, 16, 22]
    assert [p["waiting"] for p in r["processes"]] == [0, 4, 6, 13]
    assert r["averages"]["waiting"] == pytest.approx(5.75)
    assert r["averages"]["turnaround"] == pytest.approx(11.25)
    assert r["averages"]["response"] == pytest.approx(5.75)
    assert r["context_switches"] == 3
    assert r["cpu_utilization"] == pytest.approx(100.0)
    assert r["throughput"] == pytest.approx(4 / 22)
    assert len(r["trace"]) == len(r["timeline"])


def test_mlq_textbook_default_quanta():
    # Q0 RR q=2, Q1 RR q=4, Q2 FCFS; higher queue preempts.
    r = cpu.simulate("mlq", TEXTBOOK, mlq_quanta=(2, 4))
    assert r["timeline"] == [0, 1, 1, 1, 0, 0, 0, 0,
                             3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2]
    assert r["averages"]["waiting"] == pytest.approx(5.00)
    assert r["averages"]["turnaround"] == pytest.approx(10.50)


def test_mlfq_textbook_default_quanta_and_boost():
    r = cpu.simulate("mlfq", TEXTBOOK, mlfq_quanta=(2, 4, 8), mlfq_boost=20)
    assert r["timeline"] == [0, 0, 1, 1, 2, 2, 3, 3, 0, 0, 0,
                             1, 2, 2, 2, 2, 3, 3, 3, 3, 2, 2]
    assert r["averages"]["waiting"] == pytest.approx(9.25)
    assert r["averages"]["turnaround"] == pytest.approx(14.75)


def test_rr_arrivals_join_before_requeue():
    procs = [
        {"name": "P1", "arrival": 0, "burst": 3, "priority": 1, "queue": 1},
        {"name": "P2", "arrival": 1, "burst": 2, "priority": 1, "queue": 1},
    ]
    r = cpu.simulate("rr", procs, quantum=2)
    # P2 arrives during P1's slice, so it is ahead of the requeued P1.
    assert r["timeline"] == [0, 0, 1, 1, 0]


def test_idle_gap_and_utilization():
    procs = [
        {"name": "P1", "arrival": 0, "burst": 2, "priority": 1, "queue": 1},
        {"name": "P2", "arrival": 6, "burst": 3, "priority": 1, "queue": 1},
    ]
    r = cpu.simulate("fcfs", procs)
    assert r["timeline"] == [0, 0, -1, -1, -1, -1, 1, 1, 1]
    assert r["trace"][2]["run"] == -1
    assert r["context_switches"] == 0  # idle gaps are not context switches
    assert r["cpu_utilization"] == pytest.approx(5 / 9 * 100)


def test_priority_lower_number_wins_and_preempts():
    r = cpu.simulate("priop", TEXTBOOK)
    # P2 (priority 1) preempts P1 at t=1.
    assert r["timeline"][:4] == [0, 1, 1, 1]


def test_compare_covers_all_eleven():
    r = cpu.compare(TEXTBOOK)
    assert [x["algorithm"] for x in r["results"]] == cpu.ALGORITHMS
    assert len(r["results"]) == 11
    fcfs = r["results"][0]
    assert fcfs["averages"]["waiting"] == pytest.approx(5.75)
