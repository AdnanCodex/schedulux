# Schedulux Backend

FastAPI backend for Schedulux, the operating-system simulator. It mirrors the
frontend simulation logic exactly (same semantics and tie-breaking) for CPU
scheduling, page replacement, contiguous allocation, disk scheduling,
Banker's algorithm and deadlock detection.

Created by Muhammad Adnan

## Run locally

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Then open http://localhost:8000/health or the interactive docs at
http://localhost:8000/docs.

## Run with Docker

```bash
cd backend
docker build -t schedulux-backend .
docker run -p 8000:8000 schedulux-backend
```

## Tests

```bash
pip install -r requirements-dev.txt
pytest
```

## Endpoints

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/health` | — | `{"status": "ok", "service": "schedulux-backend", "version": "1.0.0"}` |
| POST | `/api/cpu/simulate` | `{algorithm, processes: [{name, arrival, burst, priority, queue}], quantum?, mlq_quanta?, mlfq_quanta?, mlfq_boost?}` | timeline, per-tick trace, per-process metrics, averages, context switches, CPU utilization, throughput |
| POST | `/api/cpu/compare` | same as simulate, without `algorithm` | one summary row for each of the 11 algorithms |
| POST | `/api/memory/page-replacement` | `{algorithm: fifo\|lru\|opt\|lfu\|clock, references: [str], frames}` | steps, faults, hits, hit ratio, fault comparison for all five |
| POST | `/api/memory/allocation` | `{algorithm: first\|best\|worst\|next, blocks, processes}` | free space, allocation per process, processes per block, allocated count, comparison |
| POST | `/api/disk/simulate` | `{algorithm: fcfs\|sstf\|scan\|cscan\|look\|clook, requests, head, size, direction}` | seek path, total movement, average, comparison for all six |
| POST | `/api/bankers/safety` | `{allocation, max, available}` | need matrix, safe flag, safe sequence, steps, stuck processes, final work |
| POST | `/api/bankers/request` | `{allocation, max, available, process, request}` | granted flag, reason, new allocation/available/sequence when granted |
| POST | `/api/deadlock/detect` | `{nodes, instances, edges: [{a, b, dir, kind, label?, units?}]}` | deadlocked, reduction order, waiting, cycle, available instances, over-allocated resources, standard/visual edge counts |

CPU algorithms: `fcfs`, `sjf`, `ljf`, `hrrn`, `srtf`, `lrtf`, `prio`,
`priop`, `rr`, `mlq`, `mlfq`. Priority: lower number = higher priority.
Defaults: `quantum` 2, `mlq_quanta` [2, 4], `mlfq_quanta` [2, 4, 8],
`mlfq_boost` 20 (0 turns the boost off).

Invalid input (negative values, burst below 1, inconsistent matrix shapes,
out-of-range cylinders, and similar) returns HTTP 422.
