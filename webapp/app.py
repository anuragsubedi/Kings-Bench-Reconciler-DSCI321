from flask import Flask, send_from_directory
import os

app = Flask(__name__, static_url_path="", static_folder="static")

# Path to your dataset folder (one level up)
DATASET_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "datasets"))

@app.route("/")
def index():
    return app.send_static_file("index.html")

@app.route("/datasets/<path:filename>")
def serve_dataset(filename):
    # Allow serving the specific standardized files
    return send_from_directory(DATASET_DIR, filename)

if __name__ == "__main__":
    app.run(debug=True, port=5000)


