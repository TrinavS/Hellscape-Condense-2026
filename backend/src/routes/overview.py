from flask import Blueprint, request

from ..models.vehicle import Vehicle
from ..models.driver import Driver
from ..models.trip import Trip

overview_bp = Blueprint("overview", __name__, url_prefix="/api/overview")

def _fleet_vehicles_first_card():
    pass

@overview_bp.get("/")
def generate_graphs():
    