"""Banker's algorithm endpoints. Created by Muhammad Adnan"""
from fastapi import APIRouter

from ..schemas import (BankersRequest, BankersRequestResponse, BankersState,
                       BankersSafetyResponse)
from ..services import bankers as bankers_service

router = APIRouter(prefix="/api/bankers", tags=["bankers"])


@router.post("/safety", response_model=BankersSafetyResponse)
def safety(body: BankersState):
    return bankers_service.safety(body.allocation, body.max, body.available)


@router.post("/request", response_model=BankersRequestResponse)
def request(body: BankersRequest):
    return bankers_service.request(body.allocation, body.max, body.available,
                                   body.process, body.request)
