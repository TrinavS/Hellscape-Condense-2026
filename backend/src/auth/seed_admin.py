from getpass import getpass
from src.db import db
from src.models.user import User
from flask_bcrypt import Bcrypt

bcrypt = Bcrypt()

username = input("Admin username: ").strip()
email = input("Admin email: ").strip()
password = getpass("Admin password: ")

if User.objects(username=username).first():
    print("Username already exists")
elif User.objects(email=email).first():
    print("Email already exists")
else:
    admin = User(
        username=username,
        email=email,
        password_hash=bcrypt.generate_password_hash(password).decode("utf-8"),
        role="ADMIN"
    )
    admin.save()
    print("Admin created successfully")