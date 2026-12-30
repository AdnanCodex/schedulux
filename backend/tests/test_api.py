"""API tests through FastAPI's TestClient. Created by Muhammad Adnan"""
import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

TEXTBOOK = [
    {"name": "P1", "arrival": 0, "burst": 5, "priority": 2, "queue": 1},
    {"name": "P2", "arrival": 1, "burst": 3, "priority": 1, "queue": 0},
    {"name": "P3", "arrival": 2, "burst": 8, "priority": 4, "queue": 2},
    {"name": "P4", "arrival": 3, "burst": 6, "priority": 3, "queue": 1},
]


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "service": "schedulux-backend",
                        "version": "1.0.0"}


def test_cpu_simulate_and_compare():
    r = client.post("/api/cpu/simulate",
                    json={"algorithm": "fcfs", "processes": TEXTBOOK})
    assert r.status_code == 200
    body = r.json()
    assert body["averages"]["waiting"] == pytest.approx(5.75)
    assert body["averages"]["turnaround"] == pytest.approx(11.25)
    assert body["trace"][0]["run"] == 0
    assert set(body["trace"][0]) == {"queue", "run", "why", "remaining"}

    r = client.post("/api/cpu/compare", json={"processes": TEXTBOOK})
    assert r.status_code == 200
    assert len(r.json()["results"]) == 11


def test_memory_disk_bankers_deadlock_endpoints():
    r = client.post("/api/memory/page-replacement", json={
        "algorithm": "lru", "references": ["1", "2", "3", "1", "4"],
        "frames": 2})
    assert r.status_code == 200 and r.json()["faults"] == 5

    r = client.post("/api/memory/allocation", json={
        "algorithm": "best", "blocks": [100, 500, 200, 300, 600],
        "processes": [212, 417, 112, 426]})
    assert r.status_code == 200 and r.json()["allocated"] == 4

    r = client.post("/api/disk/simulate", json={
        "algorithm": "sstf", "requests": [98, 183, 37, 122, 14, 124, 65, 67],
        "head": 53, "size": 200, "direction": "up"})
    assert r.status_code == 200 and r.json()["total"] == 236

    state = {
        "allocation": [[0, 1, 0], [2, 0, 0], [3, 0, 2], [2, 1, 1], [0, 0, 2]],
        "max": [[7, 5, 3], [3, 2, 2], [9, 0, 2], [2, 2, 2], [4, 3, 3]],
        "available": [3, 3, 2],
    }
    r = client.post("/api/bankers/safety", json=state)
    assert r.status_code == 200
    assert r.json()["sequence"] == [1, 3, 4, 0, 2]

    r = client.post("/api/bankers/request",
                    json={**state, "process": 1, "request": [1, 0, 2]})
    assert r.status_code == 200 and r.json()["granted"] is True

    r = client.post("/api/deadlock/detect", json={
        "nodes": ["P1", "P2", "R1", "R2"],
        "instances": {"R1": 1, "R2": 1},
        "edges": [
            {"a": "R1", "b": "P1", "dir": "ab", "kind": "alloc"},
            {"a": "P1", "b": "R2", "dir": "ab", "kind": "request"},
            {"a": "R2", "b": "P2", "dir": "ab", "kind": "alloc"},
            {"a": "P2", "b": "R1", "dir": "ab", "kind": "request"},
        ]})
    assert r.status_code == 200
    assert r.json()["deadlocked"] == ["P1", "P2"]


@pytest.mark.parametrize("path,payload", [
    # burst must be >= 1
    ("/api/cpu/simulate", {"algorithm": "fcfs", "processes": [
        {"name": "P1", "arrival": 0, "burst": 0, "priority": 1, "queue": 1}]}),
    # unknown algorithm
    ("/api/cpu/simulate", {"algorithm": "nope", "processes": TEXTBOOK}),
    # frames out of range
    ("/api/memory/page-replacement", {
        "algorithm": "fifo", "references": ["1"], "frames": 0}),
    # disk request outside the disk
    ("/api/disk/simulate", {"algorithm": "fcfs", "requests": [250],
                            "head": 53, "size": 200, "direction": "up"}),
    # bankers matrices with inconsistent shapes
    ("/api/bankers/safety", {"allocation": [[0, 1]], "max": [[1, 1], [1, 1]],
                             "available": [1, 1]}),
    # allocation exceeding max
    ("/api/bankers/safety", {"allocation": [[2]], "max": [[1]],
                             "available": [0]}),
])
def test_validation_errors_return_422(path, payload):
    assert client.post(path, json=payload).status_code == 422
