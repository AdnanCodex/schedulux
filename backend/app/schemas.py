"""Request/response models with validation for the Schedulux API.
Created by Muhammad Adnan
"""
import math
import re
from typing import Literal, Optional, Union

from pydantic import BaseModel, Field, field_validator, model_validator

CpuAlgorithm = Literal["fcfs", "sjf", "ljf", "hrrn", "srtf", "lrtf",
                       "prio", "priop", "rr", "mlq", "mlfq"]
PageAlgorithm = Literal["fifo", "lru", "opt", "lfu", "clock"]
AllocationAlgorithm = Literal["first", "best", "worst", "next"]
DiskAlgorithm = Literal["fcfs", "sstf", "scan", "cscan", "look", "clook"]

_NODE_RE = re.compile(r"^[PR]\d+$")
_RESOURCE_RE = re.compile(r"^R\d+$")


# ---------------------------------------------------------------- CPU
class ProcessIn(BaseModel):
    name: str = Field(default="", max_length=32)
    arrival: int = Field(ge=0, le=999)
    burst: int = Field(ge=1, le=999)
    priority: int = Field(default=1, ge=0, le=999)
    queue: int = Field(default=1, ge=0, le=2)


class CpuRequest(BaseModel):
    processes: list[ProcessIn] = Field(min_length=1, max_length=50)
    quantum: int = Field(default=2, ge=1, le=100)
    mlq_quanta: list[int] = Field(default=[2, 4], min_length=2, max_length=2)
    mlfq_quanta: list[int] = Field(default=[2, 4, 8], min_length=3, max_length=3)
    mlfq_boost: int = Field(default=20, ge=0, le=1000)

    @field_validator("mlq_quanta", "mlfq_quanta")
    @classmethod
    def _quanta_range(cls, v):
        if any(q < 1 or q > 100 for q in v):
            raise ValueError("each quantum must be between 1 and 100")
        return v


class CpuSimulateRequest(CpuRequest):
    algorithm: CpuAlgorithm


class Averages(BaseModel):
    waiting: float
    turnaround: float
    response: float


class TraceStep(BaseModel):
    queue: list[int]
    run: int
    why: str
    remaining: list[int]


class ProcessResult(BaseModel):
    name: str
    completion: int
    turnaround: int
    waiting: int
    response: int


class CpuSimulateResponse(BaseModel):
    algorithm: str
    timeline: list[int]
    trace: list[TraceStep]
    processes: list[ProcessResult]
    averages: Averages
    context_switches: int
    cpu_utilization: float
    throughput: float


class CpuCompareItem(BaseModel):
    algorithm: str
    averages: Averages
    context_switches: int
    cpu_utilization: float
    throughput: float


class CpuCompareResponse(BaseModel):
    results: list[CpuCompareItem]


# ---------------------------------------------------------------- memory
class PageReplacementRequest(BaseModel):
    algorithm: PageAlgorithm
    references: list[str] = Field(min_length=1, max_length=500)
    frames: int = Field(ge=1, le=64)

    @field_validator("references", mode="before")
    @classmethod
    def _coerce_references(cls, v):
        if isinstance(v, list):
            return [str(x) if isinstance(x, int) and not isinstance(x, bool) else x
                    for x in v]
        return v

    @field_validator("references")
    @classmethod
    def _reference_labels(cls, v):
        if any(not x or len(x) > 32 for x in v):
            raise ValueError("each page reference must be 1 to 32 characters")
        return v


class PageStep(BaseModel):
    page: str
    frames: list[str]
    hit: bool
    slot: int


class PageComparison(BaseModel):
    fifo: int
    lru: int
    opt: int
    lfu: int
    clock: int


class PageReplacementResponse(BaseModel):
    algorithm: str
    steps: list[PageStep]
    faults: int
    hits: int
    hit_ratio: float
    comparison: PageComparison


class AllocationRequest(BaseModel):
    algorithm: AllocationAlgorithm
    blocks: list[Union[int, float]] = Field(min_length=1, max_length=200)
    processes: list[Union[int, float]] = Field(min_length=1, max_length=200)

    @field_validator("blocks", "processes")
    @classmethod
    def _positive_sizes(cls, v):
        if any(isinstance(x, bool) or not math.isfinite(x)
               or x <= 0 or x > 1_000_000_000 for x in v):
            raise ValueError("sizes must be positive numbers")
        return v


class AllocationComparison(BaseModel):
    first: int
    best: int
    worst: int
    next: int


class AllocationResponse(BaseModel):
    algorithm: str
    free: list[Union[int, float]]
    allocation: list[Optional[int]]
    block_processes: list[list[int]]
    allocated: int
    comparison: AllocationComparison


# ---------------------------------------------------------------- disk
class DiskRequest(BaseModel):
    algorithm: DiskAlgorithm
    requests: list[int] = Field(min_length=1, max_length=500)
    head: int = Field(ge=0)
    size: int = Field(ge=2, le=100_000)
    direction: Literal["up", "down"] = "up"

    @model_validator(mode="after")
    def _within_disk(self):
        if self.head >= self.size:
            raise ValueError(
                f"head must be a cylinder from 0 to {self.size - 1}")
        if any(r < 0 or r >= self.size for r in self.requests):
            raise ValueError(
                f"every request must be a cylinder from 0 to {self.size - 1}")
        return self


class DiskComparison(BaseModel):
    fcfs: int
    sstf: int
    scan: int
    cscan: int
    look: int
    clook: int


class DiskResponse(BaseModel):
    algorithm: str
    path: list[int]
    total: int
    average: float
    comparison: DiskComparison


# ---------------------------------------------------------------- bankers
class BankersState(BaseModel):
    allocation: list[list[int]] = Field(min_length=1, max_length=50)
    max: list[list[int]] = Field(min_length=1, max_length=50)
    available: list[int] = Field(min_length=1, max_length=32)

    @model_validator(mode="after")
    def _consistent(self):
        k = len(self.available)
        if len(self.max) != len(self.allocation):
            raise ValueError(
                f"allocation has {len(self.allocation)} row(s) but max has "
                f"{len(self.max)}; they need the same number of rows")
        for label, matrix in (("allocation", self.allocation),
                              ("max", self.max)):
            for row in matrix:
                if len(row) != k:
                    raise ValueError(
                        f"every {label} row needs {k} value(s), matching "
                        "the available vector")
        values = [x for row in self.allocation + self.max for x in row]
        values += self.available
        if any(x < 0 or x > 1_000_000 for x in values):
            raise ValueError("all values must be non-negative whole numbers")
        for i, row in enumerate(self.allocation):
            if any(row[j] > self.max[i][j] for j in range(k)):
                raise ValueError(
                    f"allocation exceeds max for P{i}: a process cannot hold "
                    "more than its maximum")
        return self


class BankersRequest(BankersState):
    process: int = Field(ge=0)
    request: list[int]

    @model_validator(mode="after")
    def _request_consistent(self):
        if self.process >= len(self.allocation):
            raise ValueError(
                f"process must be between 0 and {len(self.allocation) - 1}")
        if len(self.request) != len(self.available):
            raise ValueError(
                "request must have one value per resource type "
                f"({len(self.available)})")
        if any(x < 0 for x in self.request):
            raise ValueError("request values must be non-negative")
        return self


class BankersStep(BaseModel):
    process: int
    work: list[int]
    need: list[int]
    after: list[int]


class BankersSafetyResponse(BaseModel):
    need: list[list[int]]
    safe: bool
    sequence: list[int]
    steps: list[BankersStep]
    stuck: list[int]
    work: list[int]


class BankersRequestResponse(BaseModel):
    granted: bool
    reason: str
    allocation: Optional[list[list[int]]] = None
    available: Optional[list[int]] = None
    sequence: Optional[list[int]] = None


# ---------------------------------------------------------------- deadlock
class DeadlockEdge(BaseModel):
    a: str
    b: str
    dir: Literal["ab", "ba", "both", "none"]
    kind: str = Field(max_length=32)
    label: Optional[str] = Field(default=None, max_length=128)
    units: Optional[int] = Field(default=None, ge=0, le=999)

    @field_validator("a", "b")
    @classmethod
    def _node_id(cls, v):
        if not _NODE_RE.match(v):
            raise ValueError('node ids look like "P1" or "R1"')
        return v


class DeadlockRequest(BaseModel):
    nodes: list[str] = Field(min_length=1, max_length=200)
    instances: dict[str, int] = Field(default_factory=dict)
    edges: list[DeadlockEdge] = Field(default_factory=list, max_length=1000)

    @field_validator("nodes")
    @classmethod
    def _node_ids(cls, v):
        if any(not _NODE_RE.match(x) for x in v):
            raise ValueError('node ids look like "P1" or "R1"')
        return list(dict.fromkeys(v))  # de-duplicate, keep order

    @field_validator("instances")
    @classmethod
    def _instance_counts(cls, v):
        for key, count in v.items():
            if not _RESOURCE_RE.match(key):
                raise ValueError('instance keys look like "R1"')
            if count < 0 or count > 999:
                raise ValueError("instances must be from 0 to 999")
        return v


class OverAllocated(BaseModel):
    resource: str
    allocated: int
    total: int


class DeadlockResponse(BaseModel):
    deadlocked: list[str]
    order: list[str]
    waiting: list[str]
    cycle: Optional[list[str]] = None
    available: dict[str, int]
    over_allocated: list[OverAllocated]
    standard_edges: int
    visual_edges: int
