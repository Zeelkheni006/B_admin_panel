from flask import Flask, render_template, request, redirect, session, url_for, jsonify
import pyotp, qrcode, json, os, base64, firebase_admin, pytz
from io import BytesIO
from functools import wraps
from flask_cors import CORS
from firebase_admin import credentials, firestore, auth 
from datetime import datetime

app = Flask(__name__)
app.secret_key = "super-secret-key"  # Change this

# ----------------- Utility -----------------

def load_users():
    if not os.path.exists("users.json"):
        return {}
    with open("users.json") as f:
        return json.load(f)

def save_users(users):
    with open("users.json", "w") as f:
        json.dump(users, f, indent=2)

def generate_qr_image(username, secret):
    totp = pyotp.TOTP(secret)
    uri = totp.provisioning_uri(name=username, issuer_name="B Admin Panel")
    img = qrcode.make(uri)
    buffered = BytesIO()
    img.save(buffered, format="PNG")
    return base64.b64encode(buffered.getvalue()).decode()

# ----------------- Decorators -----------------

def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'username' not in session:
            return redirect(url_for('login'))
        return f(*args, **kwargs)
    return decorated

# ----------------- Routes -----------------

@app.route('/')
@login_required
def dashboard():
    return render_template("dashboard.html", username=session['username'])

@app.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        username = request.form['username'].strip()
        otp = request.form['otp'].strip()
        users = load_users()

        if username not in users or not users[username].get("enabled", False):
            return "❌ User not allowed", 403

        secret = users[username]['secret']
        totp = pyotp.TOTP(secret)

        if totp.verify(otp):
            session['username'] = username
            return redirect(url_for('dashboard'))
        else:
            return "❌ Invalid OTP", 401

    return render_template("login.html")

@app.route('/logout')
def logout():
    session.clear()
    return redirect('/login')

# ----------------- Signup Flow -----------------

@app.route('/signup', methods=['GET', 'POST'])
def signup_otp():
    if request.method == 'POST':
        admin_otp = request.form['otp']
        users = load_users()
        admin_secret = users.get("admin", {}).get("secret")
        if not admin_secret:
            return "Admin not set up.", 500

        totp = pyotp.TOTP(admin_secret)
        if totp.verify(admin_otp):
            session['signup_verified'] = True
            return redirect(url_for('signup_form'))
        else:
            return "❌ Invalid Admin OTP", 401

    return render_template("signup_otp.html")

@app.route('/signup/form', methods=['GET', 'POST'])
def signup_form():
    if not session.get('signup_verified'):
        return redirect(url_for('signup_otp'))

    if request.method == 'POST':
        username = request.form['username'].strip()
        users = load_users()
        if username in users:
            return "❌ Username already exists", 400

        secret = session.get('temp_secret')
        if not secret:
            return "❌ Secret not found in session", 500

        users[username] = {
            "secret": secret,
            "enabled": True
        }
        save_users(users)
        session.pop('signup_verified', None)
        session.pop('temp_secret', None)
        session.pop('pending_username', None)
        return redirect(url_for('login'))

    # GET method — ask username first, then show QR
    username = request.args.get("username")
    if not username:
        return render_template("choose_username.html")

    # Generate QR for this user
    secret = pyotp.random_base32()
    session['temp_secret'] = secret
    session['pending_username'] = username
    qr_img = generate_qr_image(username, secret)
    return render_template("signup_form.html", img_data=qr_img, username=username)

# Initialize Firebase Admin SDK only once
if not firebase_admin._apps:
    cred = credentials.Certificate("b-application-da311-firebase-adminsdk-fbsvc-496ac4a6f1.json")
    firebase_admin.initialize_app(cred)

# Connect to Firestore
db = firestore.client()

@app.route('/iap-data', methods=['GET'])
def get_iap_data():
    result = {}
    iap_success_ref = db.collection('IAP-Success')
    docs = iap_success_ref.stream()

    for doc in docs:
        user_id = doc.id
        data = doc.to_dict()

        # Get IAP list
        iap_list = data.get('IAP-Success', [])
        if isinstance(iap_list, str):
            try:
                iap_list = eval(iap_list)
            except Exception as e:
                print(f"Skipping {user_id} due to eval error: {e}")
                continue

        # Filter only IAP entries that have 'earnbtc' in productName
        cleaned_entries = []
        for item in iap_list:
            product_name = item.get('productName', '')
            if 'earnbtc' in product_name.lower():
                entry = {
                    'description': item.get('description'),
                    'earnCoin': item.get('earnCoin'),
                    'price': item.get('price'),
                    'productName': product_name
                }
                cleaned_entries.append(entry)

        # Skip user if no matching productName found
        if not cleaned_entries:
            continue

        # Fetch email and disabled status
        try:
            user_record = auth.get_user(user_id)
            is_disabled = user_record.disabled
            email = user_record.email
        except auth.UserNotFoundError:
            is_disabled = None
            email = None

        result[user_id] = {
            'email': email,
            'disabled': is_disabled,
            'iap': cleaned_entries
        }
    return jsonify(result)

@app.route('/deleted-users', methods=['GET'])
def get_deleted_users():
    result = {}
    delete_account_ref = db.collection('DeleteAccount')
    docs = delete_account_ref.stream()

    for doc in docs:
        user_id = doc.id
        delete_data = doc.to_dict()

        # Fetch email and disabled status from Firebase Auth
        try:
            user_record = auth.get_user(user_id)
            is_disabled = user_record.disabled
            email = user_record.email
        except auth.UserNotFoundError:
            is_disabled = None
            email = None

        result[user_id] = {
            'email': email,
            'disabled': is_disabled,  # ✅ This shows if user is disabled
            'deleteAccount': delete_data
        }
    return jsonify(result)

from firebase_admin import auth
from flask import jsonify, request
from google.cloud import firestore
from datetime import datetime
import pytz

@app.route("/top-users", methods=["GET"])
def get_top_users():
    try:
        # Get query parameter "limit"
        limit = request.args.get("limit", default=10, type=int)

        # Fetch top X users by btcBalance
        users_ref = db.collection("users").order_by(
            "btcBalance", direction=firestore.Query.DESCENDING
        ).limit(limit)
        docs = users_ref.stream()

        result = []
        for doc in docs:
            data = doc.to_dict()

            # Format createdAt
            created_at = data.get("createdAt")
            formatted_date = None
            if isinstance(created_at, datetime):
                # Convert to local timezone (Asia/Kolkata)
                local_tz = pytz.timezone("Asia/Kolkata")
                created_at = created_at.astimezone(local_tz)
                formatted_date = created_at.strftime("%b %d, %Y %I:%M %p")

            # Check if user is disabled from Firebase Authentication
            try:
                user_record = auth.get_user(doc.id)
                is_disabled = user_record.disabled
            except auth.UserNotFoundError:
                is_disabled = None  # or True if you want to treat not-found as disabled

            user_info = {
                "uid": doc.id,
                "email": data.get("email"),
                "btcBalance": data.get("btcBalance"),
                "coinBalance": data.get("coinBalance"),
                "createdAt": formatted_date,
                "is_disabled": is_disabled
            }

            result.append(user_info)

        return jsonify({"success": True, "users": result}), 200

    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500

if __name__ == '__main__':
    app.run(debug=True)