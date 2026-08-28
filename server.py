from flask import Flask, request, jsonify, render_template, url_for, session, redirect
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import generate_password_hash, check_password_hash
from functools import wraps
import subprocess
from transformers import BlipProcessor, BlipForConditionalGeneration
from PIL import Image
import os
import random
import uuid
import re
import secrets
import logging
from datetime import datetime, timedelta

# ============================================================
# FILE LOGGING (writes to snaphash.log for debugging)
# ============================================================
logging.basicConfig(filename='snaphash.log', level=logging.INFO,
                    format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# ============================================================
# WORKING DIR AUTO-FIX (prevents nested instance/instance issue)
# ============================================================
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if os.path.basename(os.getcwd()) == 'instance':
    print("WARNING: Running from 'instance' folder. Switching to project root.")
    os.chdir(SCRIPT_DIR)

app = Flask(__name__)

# Fixed Secret Key
app.config['SECRET_KEY'] = 'snaphash-fixed-secret-key-2025-change-in-production'

# Session config - login persists properly
app.config['SESSION_PERMANENT'] = True
app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(days=7)

# Database - ABSOLUTE PATH prevents nested DB issue
DB_DIR = os.path.join(SCRIPT_DIR, 'instance')
os.makedirs(DB_DIR, exist_ok=True)
DB_PATH = os.path.join(DB_DIR, 'users.db')
app.config['SQLALCHEMY_DATABASE_URI'] = f'sqlite:///{DB_PATH}'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

# Upload folder
UPLOAD_FOLDER = os.path.join(app.static_folder, 'uploads')
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

db = SQLAlchemy(app)

# ============================================================
# IN-MEMORY CACHE (speeds up repeated requests)
# ============================================================
_caption_cache = {}
_MAX_CACHE_SIZE = 50

def get_cache_key(image_path):
    try:
        stat = os.stat(image_path)
        return f"{stat.st_size}_{stat.st_mtime}"
    except:
        return str(uuid.uuid4())

# User Model
class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(256), nullable=False)
    reset_token = db.Column(db.String(256), nullable=True)
    reset_token_expiry = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def set_password(self, password):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(self.password_hash, password)

# History Model
class History(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    image_name = db.Column(db.String(256), nullable=True)
    image_path = db.Column(db.String(512), nullable=True)
    caption = db.Column(db.Text, nullable=False)
    hashtags = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    user = db.relationship('User', backref=db.backref('history', lazy=True))

# Create tables
with app.app_context():
    db.create_all()

# Login required decorator
def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if "user_id" not in session:
            return redirect("/")
        return f(*args, **kwargs)
    return decorated_function

# ============================================================
# Strip ANSI codes from Ollama output
# ============================================================
def clean_ansi_codes(text):
    ansi_escape = re.compile(r'\x1b\[[0-9;]*[a-zA-Z]')
    text = ansi_escape.sub('', text)
    text = text.replace('\x1b', '')
    return text.strip()

# ============================================================
# LOAD AI MODELS
# ============================================================
logger.info("Loading BLIP model...")
processor = BlipProcessor.from_pretrained("Salesforce/blip-image-captioning-base")
model = BlipForConditionalGeneration.from_pretrained("Salesforce/blip-image-captioning-base")
logger.info("BLIP model loaded successfully")

def generate_caption(image_path):
    cache_key = get_cache_key(image_path)
    if cache_key in _caption_cache:
        logger.info(f"Cache hit for {image_path}")
        return _caption_cache[cache_key]

    try:
        image = Image.open(image_path).convert("RGB")
        inputs = processor(images=image, return_tensors="pt")
        output = model.generate(**inputs)
        caption = processor.batch_decode(output, skip_special_tokens=True)[0]

        if len(_caption_cache) >= _MAX_CACHE_SIZE:
            _caption_cache.pop(next(iter(_caption_cache)))
        _caption_cache[cache_key] = caption
        logger.info(f"Caption cached for {image_path}")
        return caption
    except Exception as e:
        logger.error(f"Caption error: {e}")
        return f"Error generating caption: {e}"

def run_ollama(prompt, timeout=40):
    try:
        result =subprocess.run(
            ["ollama", "run", "phi", prompt],
            capture_output=True, text=True, encoding="utf-8", timeout=timeout
        )
        raw = result.stdout
        
        # Remove ANSI escape codes
        raw = clean_ansi_codes(raw)
        
        # Handle carriage returns (\r) from Ollama streaming
        parts = raw.split('\r')
        raw = max(parts, key=len) if parts else raw
        
        # Remove any lines that are just progress/status indicators
        lines = [l.strip() for l in raw.split('\n') if l.strip()]
        lines = [l for l in lines if len(l) > 3 and not l.startswith('[')]
        
        return ' '.join(lines) if lines else raw
    except subprocess.TimeoutExpired:
        logger.warning("Ollama timed out")
        return None
    except Exception as e:
        logger.error(f"Ollama error: {e}")
        return None

def generate_instagram_caption(text):
    prompt = (
        f"You are an Instagram caption writer. Given this description: \"{text}\"\n"
        f"Write ONLY ONE short engaging caption (max 2 sentences, COMPLETE sentences only, end with period). No numbers or lists."
    )
    output = run_ollama(prompt)
    if output is None:
        return text
    
    # Remove any numbering/prefixes
    output = re.sub(r'^\d+[\.\)]\s*', '', output).strip()
    output = output.strip('"\'')
    
    # Extract up to 2 complete sentences
    sentences = re.split(r'(?<=[.!?])\s+', output)
    caption_parts = [s.strip() for s in sentences[:2] if s.strip()]
    
    if not caption_parts:
        return text
    
    caption = ' '.join(caption_parts)
    
    # Ensure ends with period
    if caption and caption[-1] not in '.!?':
        caption += '.'
    
    # Fallback to original if too short
    if len(caption) < 15:
        return text
        
    return caption

# Predefined hashtag pool
HASHTAG_POOL = [
    "#photooftheday", "#instagood", "#love", "#beautiful", "#happy", "#cute", "#fashion",
    "#tbt", "#followme", "#picoftheday", "#instadaily", "#nofilter", "#selfie", "#summer",
    "#art", "#nature", "#instalike", "#likeforlike", "#followforfollow", "#repost",
    "#instamood", "#igers", "#ootd", "#lifestyle", "#photography", "#photo", "#travel",
    "#instagram", "#style"
]

def generate_instagram_hashtags(enhanced_caption):
    prompt = (
        f"Generate exactly 5 Instagram hashtags (starting with #) for this caption: "
        f"\"{enhanced_caption}\" Return them space-separated on one line."
    )
    output = run_ollama(prompt)
    if output is None:
        return None
    all_words = re.findall(r'[#]?\w+', output)
    clean_tags = []
    for word in all_words:
        word = word.strip("\"'")
        if not word.startswith("#"):
            word = "#" + word
        if len(word) > 2 and not word[1:].isdigit():
            clean_tags.append(word)
    seen = set()
    unique_tags = []
    for tag in clean_tags:
        lower_tag = tag.lower()
        if lower_tag not in seen:
            seen.add(lower_tag)
            unique_tags.append(tag)
    return " ".join(unique_tags[:5])

def get_random_hashtags(num=10):
    return " ".join(random.sample(HASHTAG_POOL, min(num, len(HASHTAG_POOL))))

def generate_final_hashtags(enhanced_caption):
    ai_hashtags = generate_instagram_hashtags(enhanced_caption)
    if ai_hashtags is None:
        return get_random_hashtags(20)
    random_hashtags = get_random_hashtags(15)
    ai_list = ai_hashtags.split()
    random_list = random_hashtags.split()
    all_tags = list(dict.fromkeys(ai_list + random_list))[:20]
    return " ".join(all_tags)

# ============================================================
# ROUTES
# ============================================================

@app.route("/")
def login_page():
    if "user_id" in session:
        return redirect("/home")
    return render_template("login.html")

@app.route("/home")
@login_required
def index():
    return render_template("index.html")

@app.route("/privacy-policy")
def privacy_policy():
    return render_template("privacy-policy.html")

@app.route("/terms-and-conditions")
def terms_and_conditions():
    return render_template("Terms-and-Conditions.html")

@app.route("/api/signup", methods=["POST"])
def signup():
    data = request.get_json()
    name = data.get("name", "").strip()
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")
    if not name or not email or not password:
        return jsonify({"error": "All fields are required"}), 400
    if len(password) < 6:
        return jsonify({"error": "Password must be at least 6 characters"}), 400
    existing_user = User.query.filter_by(email=email).first()
    if existing_user:
        return jsonify({"error": "Email already registered. Please login."}), 409
    new_user = User(name=name, email=email)
    new_user.set_password(password)
    db.session.add(new_user)
    db.session.commit()
    session["user_id"] = new_user.id
    session["user_name"] = new_user.name
    return jsonify({"message": "Account created successfully!", "user": {"name": new_user.name, "email": new_user.email}}), 201

@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json()
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")
    if not email or not password:
        return jsonify({"error": "Email and password are required"}), 400
    user = User.query.filter_by(email=email).first()
    if not user or not user.check_password(password):
        return jsonify({"error": "Invalid email or password. Please try again."}), 401
    session["user_id"] = user.id
    session["user_name"] = user.name
    session.permanent = True
    return jsonify({"message": "Login successful!", "user": {"name": user.name, "email": user.email}}), 200

@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"message": "Logged out successfully"}), 200

@app.route("/api/me", methods=["GET"])
def get_current_user():
    if "user_id" in session:
        user = User.query.get(session["user_id"])
        if user:
            return jsonify({"logged_in": True, "user": {"name": user.name, "email": user.email}})
    return jsonify({"logged_in": False}), 200

@app.route("/api/history", methods=["GET"])
@login_required
def get_history():
    user_id = session["user_id"]
    records = History.query.filter_by(user_id=user_id).order_by(History.created_at.desc()).all()
    history_list = []
    for h in records:
        history_list.append({
            "id": h.id, "image_name": h.image_name or "Image", "image_path": h.image_path or "",
            "caption": h.caption, "hashtags": h.hashtags,
            "created_at": h.created_at.strftime("%Y-%m-%d %H:%M") if h.created_at else "N/A"
        })
    return jsonify({"history": history_list}), 200

@app.route("/api/forgot-password", methods=["POST"])
def forgot_password():
    data = request.get_json()
    email = data.get("email", "").strip().lower()
    if not email:
        return jsonify({"error": "Email is required"}), 400
    user = User.query.filter_by(email=email).first()
    if not user:
        return jsonify({"error": "No account found with this email"}), 404
    reset_token = secrets.token_hex(32)
    user.reset_token = reset_token
    user.reset_token_expiry = datetime.utcnow() + timedelta(hours=1)
    db.session.commit()
    return jsonify({"message": "Password reset link sent!", "reset_token": reset_token, "email": email}), 200

@app.route("/api/reset-password", methods=["POST"])
def reset_password():
    data = request.get_json()
    token = data.get("token", "")
    new_password = data.get("password", "")
    if not token or not new_password:
        return jsonify({"error": "Token and password are required"}), 400
    if len(new_password) < 6:
        return jsonify({"error": "Password must be at least 6 characters"}), 400
    user = User.query.filter_by(reset_token=token).first()
    if not user:
        return jsonify({"error": "Invalid or expired reset token"}), 400
    if user.reset_token_expiry and user.reset_token_expiry < datetime.utcnow():
        return jsonify({"error": "Reset token has expired. Please request a new one."}), 400
    user.set_password(new_password)
    user.reset_token = None
    user.reset_token_expiry = None
    db.session.commit()
    return jsonify({"message": "Password reset successful! You can now login."}), 200

@app.route("/history")
@login_required
def history_page():
    return render_template("history.html")

@app.route("/forgot-password")
def forgot_password_page():
    return render_template("forgot-password.html")

@app.route("/reset-password")
def reset_password_page():
    token = request.args.get("token", "")
    return render_template("reset-password.html", token=token)

@app.route("/caption", methods=["POST"])
@login_required
def caption():
    if "image" not in request.files:
        return jsonify({"error": "No image uploaded"}), 400
    image = request.files["image"]
    ext = os.path.splitext(image.filename)[1] if image.filename else ".jpg"
    saved_filename = f"user_{session['user_id']}_{uuid.uuid4().hex}{ext}"
    saved_path = os.path.join(UPLOAD_FOLDER, saved_filename)
    image.save(saved_path)

    caption_text = generate_caption(saved_path)
    if "Error" in caption_text:
        try:
            os.remove(saved_path)
        except:
            pass
        return jsonify({"error": caption_text}), 500

    enhanced_caption = generate_instagram_caption(caption_text)
    hashtags = generate_final_hashtags(enhanced_caption)
    relative_image_path = f"uploads/{saved_filename}"

    try:
        history_entry = History(
            user_id=session["user_id"],
            image_name=image.filename if image.filename else "uploaded_image",
            image_path=relative_image_path,
            caption=enhanced_caption,
            hashtags=hashtags
        )
        db.session.add(history_entry)
        db.session.commit()
    except Exception as e:
        print(f"Warning: Could not save history: {e}")

    return jsonify({
        "instagram_caption": enhanced_caption,
        "hashtags": hashtags,
        "image_path": url_for("static", filename=relative_image_path)
    })

# Run app
if __name__ == "__main__":
    import socket
    hostname = socket.gethostname()
    local_ip = socket.gethostbyname(hostname)
    print("\n" + "="*60)
    print("  🚀 SnapHash AI SERVER STARTED SUCCESSFULLY!")
    print("="*60)
    print(f"  🌐 Local:    http://127.0.0.1:5000")
    print(f"  🌐 Network:  http://{local_ip}:5000")
    print(f"  📂 Folder:   {SCRIPT_DIR}")
    print("="*60 + "\n")
    app.run(debug=False, host="0.0.0.0", port=5000)
