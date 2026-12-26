"""Insert clearly labeled classroom data. Never run against real-user production data."""
from datetime import timedelta
from sqlalchemy import select, text, or_
from sqlalchemy.engine import make_url
from app.core.config import settings
from app.core.db import SessionLocal, database_now
from app.core.security import hasher
from app.models.entities import User, Listing, Wanted
from app.schemas.inputs import Register, ListingInput, WantedInput


DEMO_USERS = [
    ("demo_seller@nthu.edu.tw", "demo_seller", "Demo seller", "NTHU"),
    ("demo_buyer@nycu.edu.tw", "demo_buyer", "Demo buyer", "NYCU"),
    ("alice.chen@nthu.edu.tw", "alice_nthu", "Alice Chen", "NTHU"),
    ("kevin.lin@nthu.edu.tw", "kevin_eecs", "Kevin Lin", "NTHU"),
    ("sophia.wang@nycu.edu.tw", "sophia_nycu", "Sophia Wang", "NYCU"),
    ("jason.huang@nthu.edu.tw", "jason_cs", "Jason Huang", "NTHU"),
    ("emily.wu@nthu.edu.tw", "emily_dorm", "Emily Wu", "NTHU"),
    ("david.liu@nycu.edu.tw", "david_ee", "David Liu", "NYCU"),
    ("chloe.tsai@nthu.edu.tw", "chloe_econ", "Chloe Tsai", "NTHU"),
    ("ryan.chang@nthu.edu.tw", "ryan_mech", "Ryan Chang", "NTHU"),
    ("grace.hsu@nycu.edu.tw", "grace_bio", "Grace Hsu", "NYCU"),
    ("ethan.yang@nthu.edu.tw", "ethan_phys", "Ethan Yang", "NTHU"),
]

DEMO_LISTINGS = [
    # (seller_username, title, category, condition, price, kind, increment, days_left, pickup, description)
    (
        "demo_seller",
        "Calculus textbook",
        "Books",
        "Good",
        350,
        "negotiable",
        None,
        None,
        "Seed data: campus library entrance",
        "Seed data for classroom testing. Stewart Calculus Early Transcendentals 8th Edition with clean pages and minimal pencil notes.",
    ),
    (
        "demo_seller",
        "Adjustable desk lamp",
        "Electronics",
        "Like new",
        200,
        "auction",
        50,
        1,
        "Seed data: campus library entrance",
        "Seed data for classroom testing. Three color temperature modes with USB charging port, barely used during midterm week.",
    ),
    (
        "demo_seller",
        "Study chair",
        "Furniture",
        "Good",
        600,
        "negotiable",
        None,
        None,
        "Seed data: Hsin Dormitory lobby",
        "Seed data for classroom testing. Mesh ergonomic dorm desk chair with adjustable height and smooth caster wheels.",
    ),
    (
        "demo_seller",
        "Badminton racket",
        "Sports",
        "Good",
        450,
        "negotiable",
        None,
        None,
        "Seed data: NTHU Alumni Gymnasium front desk",
        "Seed data for classroom testing. Lightweight graphite badminton racket freshly strung at 24 lbs, includes carrying cover.",
    ),
    (
        "alice_nthu",
        "Linear Algebra Done Right 3rd Ed",
        "Books",
        "Like new",
        420,
        "negotiable",
        None,
        None,
        "Seed data: General Building II atrium",
        "Seed data for classroom testing. Hardcover edition used for honors linear algebra, no highlighting or torn corners.",
    ),
    (
        "alice_nthu",
        "Mechanical keyboard 75% brown switches",
        "Electronics",
        "Like new",
        1100,
        "auction",
        100,
        2,
        "Seed data: Engineering Building I lobby",
        "Seed data for classroom testing. Hot-swappable wireless mechanical keyboard with white backlight and original keycap puller.",
    ),
    (
        "alice_nthu",
        "Foldable bedside laptop table",
        "Furniture",
        "Good",
        180,
        "negotiable",
        None,
        None,
        "Seed data: Hui Dormitory courtyard",
        "Seed data for classroom testing. Compact wooden lap desk with cup holder slot, fits up to 16-inch laptops comfortably.",
    ),
    (
        "kevin_eecs",
        "ESP32 & Arduino sensor starter kit",
        "Electronics",
        "Like new",
        380,
        "negotiable",
        None,
        None,
        "Seed data: EECS Building 1F lounge",
        "Seed data for classroom testing. Includes ESP32 dev board, breadboard, jumper wires, ultrasonic sensor, OLED screen, and resistors.",
    ),
    (
        "kevin_eecs",
        "24-inch IPS external monitor 100Hz",
        "Electronics",
        "Good",
        1650,
        "auction",
        100,
        3,
        "Seed data: Delta Building main entrance",
        "Seed data for classroom testing. Full HD 1080p IPS monitor with HDMI cable and power adapter included, zero dead pixels.",
    ),
    (
        "kevin_eecs",
        "University Physics with Modern Physics",
        "Books",
        "Fair",
        300,
        "negotiable",
        None,
        None,
        "Seed data: Physics Building lobby",
        "Seed data for classroom testing. Young and Freedman 15th Edition, cover shows shelf wear but all chapters are intact.",
    ),
    (
        "sophia_nycu",
        "Mini electric hot pot 1.5L",
        "Appliances",
        "Like new",
        260,
        "negotiable",
        None,
        None,
        "Seed data: NYCU Guangfu North Gate",
        "Seed data for classroom testing. Non-stick ceramic inner pot with dual power settings, ideal for quick dorm noodles and soup.",
    ),
    (
        "sophia_nycu",
        "Noise-canceling over-ear headphones",
        "Electronics",
        "Good",
        1400,
        "auction",
        100,
        2,
        "Seed data: NTHU-NYCU campus trail bridge",
        "Seed data for classroom testing. Active noise cancellation with 30-hour battery life, carrying pouch and USB-C cable included.",
    ),
    (
        "sophia_nycu",
        "TOEFL iBT Official Guide 6th Edition",
        "Books",
        "Like new",
        320,
        "negotiable",
        None,
        None,
        "Seed data: Main Library coffee corner",
        "Seed data for classroom testing. Includes untouched practice test access code and clean reading/writing drill sections.",
    ),
    (
        "jason_cs",
        "Introduction to Algorithms (CLRS) 4th Ed",
        "Books",
        "Like new",
        650,
        "negotiable",
        None,
        None,
        "Seed data: Delta Building computer lab hallway",
        "Seed data for classroom testing. Standard algorithms reference textbook for data structures and competitive programming prep.",
    ),
    (
        "jason_cs",
        "USB-C 7-in-1 multiport hub",
        "Electronics",
        "Like new",
        350,
        "negotiable",
        None,
        None,
        "Seed data: Student Activity Center 1F",
        "Seed data for classroom testing. Aluminum USB-C adapter with 4K HDMI, Ethernet, two USB-A 3.0 ports, and 100W PD pass-through.",
    ),
    (
        "jason_cs",
        "Campus commuter bicycle with U-lock",
        "Bikes & Scooters",
        "Fair",
        1200,
        "auction",
        100,
        3,
        "Seed data: Main Gate bike rack area",
        "Seed data for classroom testing. Single-speed campus bike with working front/rear brakes, bell, and heavy-duty U-lock.",
    ),
    (
        "emily_dorm",
        "Compact dorm dehumidifier",
        "Appliances",
        "Like new",
        750,
        "negotiable",
        None,
        None,
        "Seed data: Dormitory Service Center 2",
        "Seed data for classroom testing. Quiet thermoelectric dehumidifier with auto shut-off tank, great for Hsinchu rainy season.",
    ),
    (
        "emily_dorm",
        "3-tier rolling storage cart",
        "Furniture",
        "Good",
        240,
        "negotiable",
        None,
        None,
        "Seed data: Dormitory Service Center 2",
        "Seed data for classroom testing. White metal utility cart with lockable wheels for snacks, stationery, and toiletries.",
    ),
    (
        "emily_dorm",
        "Stainless steel electric kettle 1.7L",
        "Appliances",
        "Good",
        220,
        "negotiable",
        None,
        None,
        "Seed data: Shui-Mu Student Center",
        "Seed data for classroom testing. Fast-boil cordless kettle with automatic shut-off and descaled interior.",
    ),
    (
        "david_ee",
        "Casio fx-991EX scientific calculator",
        "Electronics",
        "Like new",
        380,
        "negotiable",
        None,
        None,
        "Seed data: Engineering Building III entrance",
        "Seed data for classroom testing. Allowed in most physics and circuit exams, includes hard slide-on protective case.",
    ),
    (
        "david_ee",
        "Digital multimeter with test leads",
        "Electronics",
        "Good",
        290,
        "negotiable",
        None,
        None,
        "Seed data: EECS Building basement lab",
        "Seed data for classroom testing. Auto-ranging multimeter for voltage, current, resistance, and continuity debugging.",
    ),
    (
        "david_ee",
        "Microelectronic Circuits (Sedra/Smith)",
        "Books",
        "Good",
        550,
        "auction",
        50,
        2,
        "Seed data: General Building II atrium",
        "Seed data for classroom testing. International student edition, well-kept binding with formula summary sheets.",
    ),
    (
        "chloe_econ",
        "Principles of Microeconomics (Mankiw)",
        "Books",
        "Like new",
        400,
        "negotiable",
        None,
        None,
        "Seed data: TSMC Building 1F lobby",
        "Seed data for classroom testing. 9th Edition textbook with clean margins and chapter review summary cards.",
    ),
    (
        "chloe_econ",
        "Yoga mat 8mm with carrying strap",
        "Sports",
        "Like new",
        230,
        "negotiable",
        None,
        None,
        "Seed data: NTHU Track and Field bleachers",
        "Seed data for classroom testing. High-density non-slip TPE exercise mat, wiped clean after every indoor session.",
    ),
    (
        "chloe_econ",
        "clip-on dual-head reading light",
        "Electronics",
        "Like new",
        140,
        "negotiable",
        None,
        None,
        "Seed data: Main Library 1F",
        "Seed data for classroom testing. Rechargeable flexible neck book light for late-night dorm study without waking roommates.",
    ),
    (
        "ryan_mech",
        "Aluminum laptop stand",
        "Electronics",
        "Like new",
        210,
        "negotiable",
        None,
        None,
        "Seed data: Engineering Building I lobby",
        "Seed data for classroom testing. Foldable ventilated metal stand that raises laptop screen to eye level.",
    ),
    (
        "ryan_mech",
        "Spalding indoor/outdoor basketball",
        "Sports",
        "Good",
        300,
        "negotiable",
        None,
        None,
        "Seed data: Outdoor basketball court #2",
        "Seed data for classroom testing. Official size 7 composite leather basketball with solid grip and inflation needle.",
    ),
    (
        "ryan_mech",
        "Engineering Mechanics: Statics & Dynamics",
        "Books",
        "Good",
        480,
        "negotiable",
        None,
        None,
        "Seed data: Engineering Building I lobby",
        "Seed data for classroom testing. Hibbeler combined edition with clean problem sets and intact appendices.",
    ),
    (
        "grace_bio",
        "Organic Chemistry (Klein) 4th Edition",
        "Books",
        "Like new",
        520,
        "negotiable",
        None,
        None,
        "Seed data: Life Science Building II",
        "Seed data for classroom testing. Includes reaction mechanism study guide booklet, minimal pencil underlining in Chapter 1.",
    ),
    (
        "grace_bio",
        "Insulated vacuum food jar 750ml",
        "Home & Dorm",
        "Like new",
        190,
        "negotiable",
        None,
        None,
        "Seed data: Feng-Yun Student Restaurant",
        "Seed data for classroom testing. Keeps lunch warm for 6 hours, includes folding stainless spoon inside lid.",
    ),
    (
        "grace_bio",
        "Desk clip fan 3-speed USB",
        "Appliances",
        "Good",
        160,
        "negotiable",
        None,
        None,
        "Seed data: Dormitory Service Center 1",
        "Seed data for classroom testing. Quiet 360-degree rotatable desk fan with detachable front grill for easy cleaning.",
    ),
    (
        "ethan_phys",
        "Introduction to Electrodynamics (Griffiths)",
        "Books",
        "Like new",
        490,
        "auction",
        50,
        2,
        "Seed data: Physics Building lobby",
        "Seed data for classroom testing. 4th Edition classic physics textbook in crisp condition with zero water damage.",
    ),
    (
        "ethan_phys",
        "Wireless presentation clicker",
        "Electronics",
        "Like new",
        180,
        "negotiable",
        None,
        None,
        "Seed data: General Building II atrium",
        "Seed data for classroom testing. USB receiver stored inside battery compartment, tested on Windows and macOS.",
    ),
    (
        "ethan_phys",
        "Waterproof bicycle front & rear LED lights",
        "Bikes & Scooters",
        "Like new",
        150,
        "negotiable",
        None,
        None,
        "Seed data: North Gate bike parking",
        "Seed data for classroom testing. USB-rechargeable bright safety light set with silicone quick-mount straps.",
    ),
    (
        "demo_buyer",
        "15.6-inch padded laptop sleeve",
        "Home & Dorm",
        "Like new",
        170,
        "negotiable",
        None,
        None,
        "Seed data: campus library entrance",
        "Seed data for classroom testing. Water-resistant outer fabric with plush fleece lining and side charger pocket.",
    ),
    (
        "demo_buyer",
        "Portable 10000mAh power bank",
        "Electronics",
        "Good",
        250,
        "negotiable",
        None,
        None,
        "Seed data: Student Activity Center 1F",
        "Seed data for classroom testing. Dual USB-A and USB-C output with LED battery percentage indicator.",
    ),
]

DEMO_WANTED = [
    # (owner_username, title, category, budget, description)
    (
        "demo_buyer",
        "Python textbook",
        "Books",
        300,
        "Seed data: looking for a beginner Python textbook for classroom practice.",
    ),
    (
        "demo_buyer",
        "Second-hand dorm mini fridge",
        "Appliances",
        1500,
        "Seed data: searching for a clean single-door dorm mini fridge under 90L with working freezer compartment.",
    ),
    (
        "alice_nthu",
        "Discrete Mathematics and Its Applications",
        "Books",
        400,
        "Seed data: looking for Rosen 8th Edition for fall semester coursework, notes inside are fine.",
    ),
    (
        "kevin_eecs",
        "Logic analyzer 8-channel USB",
        "Electronics",
        250,
        "Seed data: need a basic 24MHz 8-channel USB logic analyzer for embedded systems debugging.",
    ),
    (
        "sophia_nycu",
        "Tennis racket grip 2",
        "Sports",
        600,
        "Seed data: looking for a beginner-friendly tennis racket in decent condition for PE class.",
    ),
    (
        "jason_cs",
        "27-inch QHD monitor",
        "Electronics",
        2800,
        "Seed data: looking for a 27-inch 1440p monitor with DisplayPort or HDMI for dual-screen coding setup.",
    ),
    (
        "emily_dorm",
        "Full-length standing mirror",
        "Furniture",
        300,
        "Seed data: searching for a lightweight floor mirror for dorm room, can pick up near Service Center 2.",
    ),
    (
        "david_ee",
        "Soldering iron station temperature-controlled",
        "Electronics",
        500,
        "Seed data: looking for an adjustable temperature soldering iron with stand for PCB prototyping.",
    ),
    (
        "chloe_econ",
        "iPad stylus compatible with 10th gen",
        "Electronics",
        450,
        "Seed data: looking for a palm-rejection stylus with tilt sensitivity for lecture PDF annotations.",
    ),
    (
        "ryan_mech",
        "Adjustable dumbbell set 10-20kg",
        "Sports",
        800,
        "Seed data: looking for a pair of adjustable dumbbells for dorm workouts.",
    ),
    (
        "grace_bio",
        "Lab coat size M",
        "Home & Dorm",
        150,
        "Seed data: need a clean white cotton chemistry lab coat in medium size before next week's lab.",
    ),
    (
        "ethan_phys",
        "Graphing calculator TI-84 Plus",
        "Electronics",
        1200,
        "Seed data: looking for a working TI-84 Plus or CE graphing calculator with battery cover intact.",
    ),
    (
        "alice_nthu",
        "Folding bicycle for campus commute",
        "Bikes & Scooters",
        1800,
        "Seed data: searching for a 20-inch folding bike with working gears and minimal rust.",
    ),
    (
        "kevin_eecs",
        "Raspberry Pi 4 Model B 4GB/8GB",
        "Electronics",
        1400,
        "Seed data: looking for a Raspberry Pi 4 board with power supply and microSD card for Linux project.",
    ),
    (
        "emily_dorm",
        "Clothes drying rack foldable",
        "Home & Dorm",
        220,
        "Seed data: need a sturdy stainless steel foldable laundry drying rack for dorm balcony.",
    ),
    (
        "jason_cs",
        "Ergonomic vertical wireless mouse",
        "Electronics",
        350,
        "Seed data: looking for a rechargeable vertical ergonomic mouse with USB dongle or Bluetooth.",
    ),
    (
        "chloe_econ",
        "Introduction to Probability (Blitzstein)",
        "Books",
        380,
        "Seed data: looking for a physical copy of Introduction to Probability 2nd Edition.",
    ),
    (
        "ryan_mech",
        "Bicycle helmet size M/L",
        "Bikes & Scooters",
        300,
        "Seed data: looking for an undamaged ventilated cycling helmet for riding around Hsinchu.",
    ),
]


# Additional fictional students and their classroom inventory.
EXTRA_STUDENTS = [
    ("mia_liao", "Mia Liao", "NTHU"),
    ("leo_cheng", "Leo Cheng", "NYCU"),
    ("nina_ho", "Nina Ho", "NTHU"),
    ("owen_su", "Owen Su", "NYCU"),
    ("ivy_lu", "Ivy Lu", "NTHU"),
    ("sean_kao", "Sean Kao", "NYCU"),
    ("zoe_tang", "Zoe Tang", "NTHU"),
    ("aaron_peng", "Aaron Peng", "NYCU"),
    ("lily_chou", "Lily Chou", "NTHU"),
    ("eric_shen", "Eric Shen", "NYCU"),
    ("ruby_fang", "Ruby Fang", "NTHU"),
    ("noah_hsieh", "Noah Hsieh", "NYCU"),
]
EXTRA_ITEMS = [
    ("Canvas lecture tote", "Bags & Accessories", 120, "Fits A4 notes and a water bottle; washed and ready for lectures."),
    ("A4 ring binder set", "Stationery & Supplies", 80, "Three binders with dividers for organizing lecture handouts."),
    ("Mandarin practice workbook", "Books", 150, "Beginner workbook with pencil answers in the first two chapters."),
    ("USB webcam 1080p", "Electronics", 400, "Working camera with privacy cover and adjustable monitor clip."),
    ("Ethernet cable 5 metres", "Electronics", 60, "Tested network cable for a dorm desk and router."),
    ("Computer Networks textbook", "Books", 450, "Paperback networking reference with highlighted chapter summaries."),
    ("Stackable shoe rack", "Home & Dorm", 180, "Three-tier rack that fits beside a dorm doorway."),
    ("Ceramic mug pair", "Kitchen & Dining", 100, "Two washed mugs with intact handles and no cracks."),
    ("Compact umbrella", "Other", 90, "Folding umbrella with sleeve; opens and closes smoothly."),
    ("Acoustic guitar with bag", "Musical Instruments", 1800, "Beginner guitar with fresh strings and a padded carrying bag."),
    ("Clip-on guitar tuner", "Musical Instruments", 120, "Battery-operated tuner with a readable colour screen."),
    ("Music stand foldable", "Musical Instruments", 250, "Adjustable metal stand with carry pouch for club practice."),
    ("Lightweight rain jacket", "Clothing", 300, "Size M jacket with hood; washed after the last hiking trip."),
    ("Trail shoes size 39", "Shoes", 450, "Clean walking shoes with visible sole wear and intact laces."),
    ("Day hiking backpack 20L", "Bags & Accessories", 500, "Small backpack with chest strap and side bottle pockets."),
    ("Drawing tablet small", "Electronics", 900, "USB drawing tablet with stylus and spare pen nibs."),
    ("Sketchbook bundle", "Stationery & Supplies", 100, "Two unused A5 sketchbooks for design class exercises."),
    ("Watercolour brush set", "Games & Hobbies", 150, "Six cleaned brushes with a fabric storage roll."),
    ("Rice bowl and chopsticks", "Kitchen & Dining", 70, "Washed ceramic bowl with reusable chopsticks for packed meals."),
    ("Glass lunch container", "Kitchen & Dining", 160, "Leak-resistant lunch box with removable silicone seal."),
    ("Kitchen scale digital", "Appliances", 180, "Compact scale for meal preparation, includes working batteries."),
    ("Table tennis paddle pair", "Sports", 250, "Two recreational paddles and three practice balls."),
    ("Swimming goggles", "Sports", 120, "Adjustable goggles with case; cleaned after pool use."),
    ("Sports duffel bag", "Bags & Accessories", 280, "Roomy gym bag with separate shoe compartment."),
    ("Econometrics textbook", "Books", 480, "Student edition with neat pencil notes and intact pages."),
    ("Desk document tray", "Stationery & Supplies", 100, "Two stackable trays for assignments and printed articles."),
    ("Cork notice board", "Home & Dorm", 140, "Small board with pushpins for planning exam deadlines."),
    ("Laptop cooling pad", "Electronics", 260, "USB-powered cooling pad with adjustable tilt and two fans."),
    ("MicroSD card reader", "Electronics", 90, "USB-A and USB-C reader tested with project storage cards."),
    ("Robot chassis kit", "Games & Hobbies", 550, "Two-wheel project chassis with motors, wheels and mounting screws."),
    ("Bedside storage pocket", "Home & Dorm", 80, "Fabric organizer for glasses, books and charging cables."),
    ("Travel hair dryer", "Appliances", 220, "Folding hair dryer with two heat settings and original plug."),
    ("Reusable shopping bag set", "Other", 50, "Three washed foldable bags for groceries and campus errands."),
    ("Board game chess set", "Games & Hobbies", 200, "Complete folding chess set for student club evenings."),
    ("Puzzle 1000 pieces", "Games & Hobbies", 180, "Completed once, all pieces counted and packed in bags."),
    ("Portable picnic mat", "Sports", 160, "Foldable mat with waterproof backing, cleaned after use."),
]
EXTRA_WANTED = [
    ("Taiwan history textbook", "Books", 300),
    ("USB desk microphone", "Electronics", 700),
    ("Small laundry basket", "Home & Dorm", 150),
    ("Guitar capo", "Musical Instruments", 100),
    ("Cycling rain poncho", "Clothing", 250),
    ("Drawing tablet pen nibs", "Electronics", 100),
    ("Stainless lunch cutlery", "Kitchen & Dining", 120),
    ("Volleyball for club practice", "Sports", 350),
    ("Financial accounting textbook", "Books", 400),
    ("USB-C laptop charger 65W", "Electronics", 650),
    ("Desk organizer drawers", "Home & Dorm", 200),
    ("Complete cooperative board game", "Games & Hobbies", 500),
    ("A4 cutting mat", "Stationery & Supplies", 150),
    ("Monitor riser shelf", "Furniture", 300),
    ("Reusable insulated bottle", "Kitchen & Dining", 250),
    ("Foldable music stand", "Musical Instruments", 200),
    ("Laptop backpack 14-inch", "Bags & Accessories", 400),
    ("Beginner Japanese textbook", "Books", 300),
]
for username, name, campus in EXTRA_STUDENTS:
    DEMO_USERS.append((f"{username}@{campus.lower()}.edu.tw", username, name, campus))
for index, (title, category, price, description) in enumerate(EXTRA_ITEMS):
    username, _, campus = EXTRA_STUDENTS[index // 3]
    auction = index % 6 == 0
    DEMO_LISTINGS.append((username, title, category, "Good", price,
        "auction" if auction else "negotiable", 50 if auction else None,
        2 + index % 4 if auction else None, f"Seed data: {campus} library entrance",
        "Seed data for classroom testing. " + description))
for index, (title, category, budget) in enumerate(EXTRA_WANTED):
    username, _, campus = EXTRA_STUDENTS[index % len(EXTRA_STUDENTS)]
    DEMO_WANTED.append((username, title, category, budget,
        f"Seed data: looking for {title.lower()} for next semester. Can meet at the {campus} library entrance."))


def seed():
    if (not settings.dev_mode or settings.environment != "local"
            or make_url(settings.database_url).host not in ("localhost", "127.0.0.1", "::1")):
        raise SystemExit("Seed data requires local/isolated DEV_MODE. Production seeding is forbidden.")
    with SessionLocal.begin() as db:
        # Serialize seed runs so their existence checks and inserts stay atomic.
        db.execute(text("SELECT pg_advisory_xact_lock(824731)"))
        created = dict(users=0, listings=0, wanted=0)

        users_by_username = {}
        for email, username, display_name, university in DEMO_USERS:
            Register(email=email, username=username, display_name=display_name, password="Classroom-demo-123")
            if settings.allowed_domains.get(email.rsplit("@", 1)[1]) != university:
                raise ValueError("Seed account must use its university's allowed email domain.")
            existing = db.scalars(select(User).where(or_(User.email == email, User.username == username))).all()
            if existing:
                if len(existing) == 1 and existing[0].seed_data and existing[0].email == email and existing[0].username == username:
                    users_by_username[username] = existing[0]
                else:
                    print(f"Skipping conflicting account {username} and its demo posts.")
                continue
            user = User(
                email=email,
                username=username,
                display_name=f"{display_name} (seed data)",
                university=university,
                verified=True,
                password_hash=hasher.hash("Classroom-demo-123"),
                contact_method="Demo contact",
                contact_value="Seed data: arrange with your classroom partner",
                seed_data=True,
            )
            users_by_username[username] = user
            created["users"] += 1

        db.add_all(users_by_username.values())
        db.flush()

        now = database_now(db)
        listings = []
        for (
            seller_username,
            title,
            category,
            condition,
            price,
            kind,
            increment,
            days_left,
            pickup,
            description,
        ) in DEMO_LISTINGS:
            seller = users_by_username.get(seller_username)
            if seller is None:
                continue
            if db.scalar(select(Listing.id).where(Listing.seller_id == seller.id,
                    Listing.title == f"{title} (seed data)")):
                continue
            ListingInput(title=f"{title} (seed data)", description=description,
                category=category, condition=condition, price=price, kind=kind,
                minimum_increment=increment, ends_at=now + timedelta(days=days_left) if days_left else None,
                pickup_note=pickup, contact_method=seller.contact_method, contact_value=seller.contact_value)
            listings.append(
                Listing(
                    seller_id=seller.id,
                    title=f"{title} (seed data)",
                    description=description,
                    category=category,
                    condition=condition,
                    pickup_note=pickup,
                    contact_method=seller.contact_method,
                    contact_value=seller.contact_value,
                    kind=kind,
                    price=price,
                    minimum_increment=increment if kind == "auction" else None,
                    ends_at=now + timedelta(days=days_left) if kind == "auction" and days_left else None,
                    seed_data=True,
                )
            )
        db.add_all(listings)
        created["listings"] = len(listings)

        wanted_posts = []
        for owner_username, title, category, budget, description in DEMO_WANTED:
            owner = users_by_username.get(owner_username)
            if owner is None:
                continue
            if db.scalar(select(Wanted.id).where(Wanted.owner_id == owner.id,
                    Wanted.title == f"{title} (seed data)")):
                continue
            WantedInput(title=f"{title} (seed data)", description=description, category=category,
                budget=budget, contact_method=owner.contact_method, contact_value=owner.contact_value)
            wanted_posts.append(
                Wanted(
                    owner_id=owner.id,
                    title=f"{title} (seed data)",
                    description=description,
                    category=category,
                    budget=budget,
                    contact_method=owner.contact_method,
                    contact_value=owner.contact_value,
                    seed_data=True,
                )
            )
        db.add_all(wanted_posts)
        created["wanted"] = len(wanted_posts)

    print(
        f"Created labeled seed data ({created['users']} users, "
        f"{created['listings']} listings, {created['wanted']} wanted posts)."
    )
    print("Primary accounts: demo_seller@nthu.edu.tw / demo_buyer@nycu.edu.tw")
    print("Local demo password for all seed accounts: Classroom-demo-123")


if __name__ == "__main__":
    seed()
