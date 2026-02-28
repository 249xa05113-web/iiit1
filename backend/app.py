import os
import io
import json
import base64
import random
import numpy as np
from flask import Flask, request, jsonify
from flask_cors import CORS
from PIL import Image, ImageFilter, ImageEnhance
import cv2

app = Flask(__name__)
CORS(app)

UPLOAD_FOLDER = 'uploads'
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

# ─────────────────────────────────────────────
#  Feature Extraction Engine
# ─────────────────────────────────────────────

def extract_features(pil_image: Image.Image) -> dict:
    """Extract visual features from the seed image."""
    img_rgb = np.array(pil_image.convert('RGB'))
    img_gray = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2GRAY)
    img_hsv = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2HSV)

    # ── Color Uniformity ──────────────────────
    h_channel = img_hsv[:, :, 0]
    s_channel = img_hsv[:, :, 1]
    v_channel = img_hsv[:, :, 2]
    color_uniformity = 1.0 - (np.std(h_channel) / 180.0)
    saturation_score = float(np.mean(s_channel)) / 255.0
    brightness_score  = float(np.mean(v_channel)) / 255.0

    # ── Edge Sharpness ────────────────────────
    edges = cv2.Canny(img_gray, 50, 150)
    edge_density = float(np.sum(edges > 0)) / edges.size
    sharpness = float(cv2.Laplacian(img_gray, cv2.CV_64F).var())
    sharpness_norm = min(sharpness / 500.0, 1.0)

    # ── Shape Regularity (contour) ────────────
    _, thresh = cv2.threshold(img_gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    contours, _ = cv2.findContours(thresh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    shape_regularity = 0.5
    if contours:
        largest = max(contours, key=cv2.contourArea)
        area = cv2.contourArea(largest)
        perimeter = cv2.arcLength(largest, True)
        if perimeter > 0 and area > 0:
            circularity = 4 * np.pi * area / (perimeter ** 2)
            shape_regularity = min(float(circularity), 1.0)

    # ── Texture (GLCM-like via gradient magnitude) ──
    sobelx = cv2.Sobel(img_gray, cv2.CV_64F, 1, 0, ksize=3)
    sobely = cv2.Sobel(img_gray, cv2.CV_64F, 0, 1, ksize=3)
    grad_magnitude = np.sqrt(sobelx**2 + sobely**2)
    texture_uniformity = 1.0 - min(float(np.std(grad_magnitude)) / 100.0, 1.0)

    # ── Surface Blemish Detection ─────────────
    blur = cv2.GaussianBlur(img_gray, (11, 11), 0)
    diff = cv2.absdiff(img_gray, blur)
    blemish_score = 1.0 - min(float(np.mean(diff)) / 30.0, 1.0)

    return {
        "color_uniformity": color_uniformity,
        "saturation_score": saturation_score,
        "brightness_score": brightness_score,
        "edge_sharpness": sharpness_norm,
        "shape_regularity": shape_regularity,
        "texture_uniformity": texture_uniformity,
        "blemish_score": blemish_score,
        "edge_density": edge_density,
    }
weights = {
    "color_uniformity": 0.30,
    "shape_regularity": 0.25,
    "texture_uniformity": 0.20,
    "edge_sharpness": 0.20,
    "blemish_score": 0.05
}


def compute_authenticity_score(features: dict) -> dict:

    raw_score = sum(features[k] * v for k, v in weights.items())
    noise = random.gauss(0, 0.025)
    final_score = float(np.clip(raw_score + noise, 0.0, 1.0))

    # Decide label
    if final_score >= 0.75:
        label = "Genuine"
        confidence_band = "High Confidence"
    elif final_score >= 0.45:
        label = "Likely Genuine"
        confidence_band = "Moderate Confidence"
    else:
        label = "Counterfeit"
        confidence_band = "Low Confidence"

    return {
        "label": label,
        "authenticity_score": round(final_score * 100, 2),
        "confidence_band": confidence_band,
        "feature_scores": {
            "Color Uniformity": round(features["color_uniformity"] * 100, 1),
            "Shape Regularity": round(features["shape_regularity"] * 100, 1),
            "Texture Uniformity": round(features["texture_uniformity"] * 100, 1),
            "Edge Sharpness": round(features["edge_sharpness"] * 100, 1),
            "Surface Quality": round(features["blemish_score"] * 100, 1),
        }
    }
   


def generate_heatmap_b64(pil_image: Image.Image) -> str:
    """Generate a pseudo-heatmap overlay as base64 PNG."""
    img_rgb = np.array(pil_image.convert('RGB'))
    img_gray = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2GRAY)

    # Create activation map from gradient
    sobelx = cv2.Sobel(img_gray, cv2.CV_64F, 1, 0, ksize=5)
    sobely = cv2.Sobel(img_gray, cv2.CV_64F, 0, 1, ksize=5)
    grad = np.sqrt(sobelx**2 + sobely**2)
    grad = cv2.GaussianBlur(grad, (15, 15), 0)
    grad_norm = cv2.normalize(grad, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)
    heatmap = cv2.applyColorMap(grad_norm, cv2.COLORMAP_JET)
    heatmap_rgb = cv2.cvtColor(heatmap, cv2.COLOR_BGR2RGB)

    # Blend with original
    blend = cv2.addWeighted(img_rgb, 0.55, heatmap_rgb, 0.45, 0)
    pil_blend = Image.fromarray(blend)

    # Resize for display
    pil_blend = pil_blend.resize((300, 300), Image.LANCZOS)
    buf = io.BytesIO()
    pil_blend.save(buf, format='PNG')
    return base64.b64encode(buf.getvalue()).decode('utf-8')


# ─────────────────────────────────────────────
#  API Routes
# ─────────────────────────────────────────────

@app.route('/health', methods=['GET'])
def health():
    return jsonify({"status": "ok", "service": "SeedGuard AI"})


@app.route('/analyze', methods=['POST'])
def analyze():
    if 'image' not in request.files:
        return jsonify({"error": "No image file provided"}), 400

    file = request.files['image']
    if file.filename == '':
        return jsonify({"error": "Empty filename"}), 400

    allowed_ext = {'png', 'jpg', 'jpeg', 'bmp', 'webp', 'tiff'}
    ext = file.filename.rsplit('.', 1)[-1].lower()
    if ext not in allowed_ext:
        return jsonify({"error": f"Unsupported format: {ext}"}), 400

    try:
        img_bytes = file.read()
        pil_image = Image.open(io.BytesIO(img_bytes))

        # Resize to standard analysis size
        pil_image = pil_image.resize((256, 256), Image.LANCZOS)

        features = extract_features(pil_image)
        result   = compute_authenticity_score(features)
        heatmap_b64 = generate_heatmap_b64(pil_image)

        # Thumbnail of original
        thumb = pil_image.resize((300, 300), Image.LANCZOS)
        buf = io.BytesIO()
        thumb.save(buf, format='PNG')
        thumb_b64 = base64.b64encode(buf.getvalue()).decode('utf-8')

        return jsonify({
            "success": True,
            "label": result["label"],
            "authenticity_score": result["authenticity_score"],
            "confidence_band": result["confidence_band"],
            "feature_scores": result["feature_scores"],
            "heatmap_b64": heatmap_b64,
            "thumbnail_b64": thumb_b64,
            "filename": file.filename,
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500


if __name__ == '__main__':
    app.run(debug=True, port=5050, host='0.0.0.0')
