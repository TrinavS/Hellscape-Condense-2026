from flask import Blueprint, request
from ..models.user import User
from flask_bcrypt import Bcrypt
from flask_jwt_extended import create_access_token
from ..utils.permissions import role_required
import re

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

bcrypt = Bcrypt()


@auth_bp.post("/register")
def register():
    data = request.get_json(silent=True)

    if not data:
        return {"account": "creation failed"}, 400

    username = data.get("username")
    email = data.get("email")
    password = data.get("password")

    if not username or not email or not password:
        return {"account": "Missing required fields"}, 400

    if User.objects(username=username).first():
        return {"account": "This username already exists"}, 409

    pattern = r"^[A-Za-z0-9._%+-]+@[\w-]+(?:\.[\w-]+)+$"

    if not re.match(pattern, email):
        return {"account": "Enter a valid email"}, 400

    if User.objects(email=email).first():
        return {"account": "This email already exists"}, 409

    user = User(
        username=username,
        email=email,
        password_hash=bcrypt.generate_password_hash(password).decode("utf-8"),
        role="HR"
    )

    user.save()

    return {
        "account": "added",
        "user": user.to_dict()
    }, 201


@auth_bp.post("/login")
def login():
    data = request.get_json(silent=True)

    if not data:
        return {"message": "JSON body required"}, 400

    username = data.get("username")
    password = data.get("password")

    if not username or not password:
        return {"message": "No username or password"}, 400

    user = User.objects(username=username).first()

    if user and bcrypt.check_password_hash(user.password_hash, password):

        access_token = create_access_token(
            identity=str(user.user_id),
            additional_claims={
                "role": user.role
            }
        )

        return {
            "message": "Login successful",
            "access_token": access_token,
            "user": user.to_dict()
        }, 200

    return {"message": "Invalid username or password"}, 401

@auth_bp.post("/create-staff")
@role_required("ADMIN")
def create_staff():
    data = request.get_json()

    username = data.get("username")
    email = data.get("email")
    password = data.get("password")
    role = data.get("role")

    if role not in ("MANAGER", "ACCOUNTANT", "HR"):
        return {"message": "Invalid staff role"}, 400

    if User.objects(username=username).first():
        return {"message": "Username already exists"}, 409

    if User.objects(email=email).first():
        return {"message": "Email already exists"}, 409

    user = User(
        username=username,
        email=email,
        password_hash=bcrypt.generate_password_hash(password).decode("utf-8"),
        role=role
    )
    user.save()

    return {"message": "Staff account created", "user": user.to_dict()}, 201


@auth_bp.get("/users")
@role_required("ADMIN")
def list_users():
    users = User.objects.order_by("username")
    return {"users": [user.to_dict() for user in users]}, 200
