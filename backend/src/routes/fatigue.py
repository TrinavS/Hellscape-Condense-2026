from flask import Blueprint, request

from ..utils.permissions import role_required

fatigue_bp = Blueprint("fatigue", __name__, url_prefix="/api/fatigue")

### need to check how to display and adjust this with kafka
### RAAAA
