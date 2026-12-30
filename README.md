# Schedulux

Interactive Operating Systems Lab and Simulator. I built Schedulux to learn operating system concepts by simulating them instead of only reading theory: enter your own processes, pages, disk requests or resource graphs and watch each algorithm step by step.

Created by Muhammad Adnan

**Live demo:** https://adnancodex.github.io/schedulux/

**Download for Windows:** [Schedulux_Setup.exe](https://github.com/AdnanCodex/schedulux/releases/download/v1.0/Schedulux_Setup.exe)

## Tech stack

- **Frontend:** React + Vite + TypeScript + Tailwind CSS
- **Backend:** Python + FastAPI (Uvicorn), Pydantic validation, pytest tests
- The frontend calls the backend API for computation. If the backend is not running, it falls back to the same algorithms implemented locally in TypeScript, so the static demo keeps working fully offline. A small status line in the sidebar shows "Backend: connected" or "Backend: offline (local mode)".

## Modules

1. **CPU Scheduling** — FCFS, SJF, LJF, HRRN, SRTF, LRTF, Priority (preemptive and non-preemptive), Round Robin, MLQ and MLFQ, with an animated Gantt chart, ready queue, per-process metrics and algorithm comparison.
2. **Processes & Threads** — process lifecycle states, PCB, context switching, user vs kernel threads.
3. **Synchronization** — race condition, counting semaphore, producer-consumer, readers-writers and dining philosophers.
4. **Page Replacement** — FIFO, LRU, Optimal, LFU and Clock.
5. **Contiguous Allocation** — First Fit, Best Fit, Worst Fit and Next Fit.
6. **Virtual Memory** — page table, TLB, page faults and effective access time.
7. **Disk Scheduling** — FCFS, SSTF, SCAN, C-SCAN, LOOK and C-LOOK.
8. **File System** — contiguous, linked and indexed allocation with folders and permissions.
9. **Banker's Algorithm** — safe sequence and resource requests, with a resource graph you draw yourself that stays in sync with the matrices.
10. **Deadlock / Resource Graph** — a general connection builder: connect any nodes in any direction, with smart suggestions and live deadlock detection.
11. **Device Performance** — measure your own device in the browser and use the numbers in the simulators.

## Features

- Animated Gantt chart with Play, Step and scrub controls, compact live-state strip
- User-drawn graphs: place, drag and connect nodes freely (any pair, duplicates, self-loops)
- Smart connection suggestions with live consequence preview (never blocking)
- Scenario save/load with JSON export and import
- Undo/redo, zoom, auto-layout and node rename in graph drawing
- PNG, SVG and CSV export
- Dark theme by default, light theme toggle
- In-app self-tests (61 checks) run on load

## Project structure

```
schedulux/
├── frontend/                 React + Vite + TypeScript + Tailwind
│   ├── index.html
│   ├── public/assets/        favicon
│   └── src/
│       ├── App.tsx           shell: navigation, theme, scenarios, backend status
│       ├── components/       shared UI pieces
│       ├── modules/          the 11 modules as React components
│       ├── lib/              API client, local fallback algorithms, self-tests
│       └── styles/           Tailwind + the Schedulux design stylesheet
├── backend/                  Python + FastAPI
│   ├── app/
│   │   ├── main.py           FastAPI app, CORS, /health
│   │   ├── schemas.py        Pydantic request/response models
│   │   ├── routers/          cpu, memory, disk, bankers, deadlock
│   │   └── services/         pure algorithm implementations
│   ├── tests/                pytest (services + API)
│   ├── requirements.txt
│   └── Dockerfile
├── docker-compose.yml
└── README.md
```

## Run locally

Backend (terminal 1):

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Frontend (terminal 2):

```bash
cd frontend
npm install
npm run dev                      # http://localhost:5173
```

Production build of the frontend:

```bash
cd frontend
npm run build                    # output in frontend/dist
npm run preview                  # http://localhost:4173
```

Or both together with Docker:

```bash
docker compose up --build        # frontend on :4173, backend on :8000
```

Backend tests:

```bash
cd backend
pip install -r requirements-dev.txt
pytest
```

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Backend status |
| POST | `/api/cpu/simulate` | One CPU scheduling algorithm: Gantt timeline, trace, metrics |
| POST | `/api/cpu/compare` | All 11 CPU algorithms compared |
| POST | `/api/memory/page-replacement` | FIFO / LRU / Optimal / LFU / Clock frame table |
| POST | `/api/memory/allocation` | First / Best / Worst / Next Fit allocation |
| POST | `/api/disk/simulate` | Disk head movement for 6 algorithms |
| POST | `/api/bankers/safety` | Banker's safety check and safe sequence |
| POST | `/api/bankers/request` | Test a resource request |
| POST | `/api/deadlock/detect` | Multi-instance deadlock detection on a resource graph |

Interactive API docs are at http://localhost:8000/docs when the backend is running.
The frontend API base defaults to `http://localhost:8000` and can be overridden with
`localStorage.setItem('schedulux-api', 'https://your-backend')` or `window.SCHEDULUX_API`.
