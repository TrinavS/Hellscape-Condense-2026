import uuid
from mongoengine import Document, UUIDField, StringField

ROLES = ("ADMIN", "MANAGER", "ACCOUNTANT", "HR")

# ADMIN=all access
# Accountant=read only access of analytics, and read and write access of costing
# Manager=read and write vehicles and trips
# HR= read and writee of drivers

class User(Document):
    meta = {"collection": "users"}

    user_id = UUIDField(primary_key=True, default=uuid.uuid4)
    username = StringField(max_length=50, required=True, unique=True)
    email = StringField(max_length=255, required=True, unique=True)
    password_hash = StringField(required=True)
    role = StringField(choices=ROLES, default="HR")

    def to_dict(self):
        return {
            "user_id": str(self.user_id),
            "username": self.username,
            "email": self.email,
            "role": self.role
        }
    