import os
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv()

DB_URI = os.getenv("DB_URI")
if not DB_URI:
    raise RuntimeError("DB_URI is not set (check your .env)")

client = MongoClient(DB_URI)
db = client["condense"]

def get_db():
    return db

def get_collection(name):
    return db[name]
