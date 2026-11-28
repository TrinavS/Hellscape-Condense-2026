from flask import Blueprint, request

from ..models.trip import Trip

trips_bp = Blueprint("trips", __name__, url_prefix="/api/trip")

