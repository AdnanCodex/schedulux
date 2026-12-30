"""Memory endpoints. Created by Muhammad Adnan"""
from fastapi import APIRouter

from ..schemas import (AllocationRequest, AllocationResponse,
                       PageReplacementRequest, PageReplacementResponse)
from ..services import memory as memory_service

router = APIRouter(prefix="/api/memory", tags=["memory"])


@router.post("/page-replacement", response_model=PageReplacementResponse)
def page_replacement(body: PageReplacementRequest):
    return memory_service.page_replacement(
        body.algorithm, body.references, body.frames)


@router.post("/allocation", response_model=AllocationResponse)
def allocation(body: AllocationRequest):
    return memory_service.allocation(body.algorithm, body.blocks, body.processes)
