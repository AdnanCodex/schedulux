"""CPU scheduling endpoints. Created by Muhammad Adnan"""
from fastapi import APIRouter

from ..schemas import (CpuCompareResponse, CpuRequest, CpuSimulateRequest,
                       CpuSimulateResponse)
from ..services import cpu as cpu_service

router = APIRouter(prefix="/api/cpu", tags=["cpu"])


def _kwargs(body):
    return {
        "processes": [p.model_dump() for p in body.processes],
        "quantum": body.quantum,
        "mlq_quanta": tuple(body.mlq_quanta),
        "mlfq_quanta": tuple(body.mlfq_quanta),
        "mlfq_boost": body.mlfq_boost,
    }


@router.post("/simulate", response_model=CpuSimulateResponse)
def simulate(body: CpuSimulateRequest):
    return cpu_service.simulate(body.algorithm, **_kwargs(body))


@router.post("/compare", response_model=CpuCompareResponse)
def compare(body: CpuRequest):
    return cpu_service.compare(**_kwargs(body))
