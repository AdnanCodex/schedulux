"""Disk scheduling endpoint. Created by Muhammad Adnan"""
from fastapi import APIRouter

from ..schemas import DiskRequest, DiskResponse
from ..services import disk as disk_service

router = APIRouter(prefix="/api/disk", tags=["disk"])


@router.post("/simulate", response_model=DiskResponse)
def simulate(body: DiskRequest):
    return disk_service.simulate(body.algorithm, body.requests, body.head,
                                 body.size, body.direction)
