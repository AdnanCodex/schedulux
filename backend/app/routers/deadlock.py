"""Deadlock detection endpoint. Created by Muhammad Adnan"""
from fastapi import APIRouter

from ..schemas import DeadlockRequest, DeadlockResponse
from ..services import deadlock as deadlock_service

router = APIRouter(prefix="/api/deadlock", tags=["deadlock"])


@router.post("/detect", response_model=DeadlockResponse)
def detect(body: DeadlockRequest):
    return deadlock_service.detect(
        body.nodes, body.instances, [e.model_dump() for e in body.edges])
