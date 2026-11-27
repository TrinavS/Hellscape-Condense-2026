from pymongo import MongoClient
from dotenv import load_dotenv
from urllib.parse import quote_plus
import os

# Load environment variables
load_dotenv()

# Get credentials
username = os.getenv("DB_USERNAME")
password = os.getenv("DB_PASSWORD")
host = os.getenv("DB_HOST")

if not all([username, password, host]):
    print("ERROR: Missing MongoDB credentials in .env")
    exit()

# Encode special characters
username = quote_plus(username)
password = quote_plus(password)

# Build MongoDB connection URL
DB_URI = f"mongodb+srv://{username}:{password}@{host}/?retryWrites=true&w=majority"

try:
    print("Connecting to MongoDB Atlas...")

    client = MongoClient(
        DB_URI,
        serverSelectionTimeoutMS=10000
    )

    # Test connection
    client.admin.command("ping")

    print("\nSUCCESS! Connected to MongoDB Atlas!")

    # Display databases
    print("\nAvailable databases:")

    for db in client.list_database_names():
        print("-", db)

except Exception as e:
    print("\nCONNECTION ERROR:")
    print(e)

finally:
    if "client" in locals():
        client.close()
