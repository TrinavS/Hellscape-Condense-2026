from functools import wraps
from flask import jsonify
from flask_jwt_extended import jwt_required, get_jwt

def role_required(*roles):
    def decorator(func):
        @wraps(func)
        @jwt_required()
        def wrapper(*args, **kwargs):
            user_role = get_jwt().get("role")

            if user_role not in roles:
                return jsonify({
                    "status": "failed",
                    "message": "Permission denied"
                }), 403

            return func(*args, **kwargs)

        return wrapper
    return decorator
