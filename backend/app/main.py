"""Schedulux API entry point. Created by Muhammad Adnan"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .routers import bankers, cpu, deadlock, disk, memory

app = FastAPI(
    title="Schedulux API",
    version="1.0.0",
    description="Operating-system simulator backend: CPU scheduling, memory, "
                "disk scheduling, Banker's algorithm and deadlock detection. "
                "Created by Muhammad Adnan",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:4173",
        "http://localhost:8000",
        "http://127.0.0.1:5173",
        "https://adnancodex.github.io",
    ],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

app.include_router(cpu.router)
app.include_router(memory.router)
app.include_router(disk.router)
app.include_router(bankers.router)
app.include_router(deadlock.router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "schedulux-backend", "version": "1.0.0"}
