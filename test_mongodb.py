from pymongo import MongoClient
from dotenv import load_dotenv
import os

# Load environment variables
load_dotenv()

DB_URI = os.getenv("DB_URI")

if not DB_URI:
    print("ERROR: Missing DB_URI in .env")
    exit()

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
