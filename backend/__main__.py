from flask import Flask

# dev imports
from .src.routes.test import test_bp

app = Flask(__name__)

# blueprints
app.register_blueprint(test_bp) # /api/test

if __name__ == "__main__":
    app.run(port=6050, debug=True)

