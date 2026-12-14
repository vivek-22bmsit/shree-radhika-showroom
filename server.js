require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const QRCode = require("qrcode");
const cloudinary = require("cloudinary").v2;

const {
  GoogleGenAI,
  Type,
  FunctionCallingConfigMode,
} = require("@google/genai");

const app = express();
const PORT = process.env.PORT || 3000;
const escapeHTML = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
const isProduction = process.env.NODE_ENV === "production";
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error("JWT_SECRET must be set to at least 32 characters.");
  process.exit(1);
}
const allowedOrigins = (process.env.ALLOWED_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
if (isProduction && allowedOrigins.length === 0) {
  console.error("ALLOWED_ORIGIN must be set in production.");
  process.exit(1);
}
const UPLOAD_DIR = path.resolve(
  process.env.UPLOAD_DIR || path.join(__dirname, "uploads"),
);
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

let db;
const cloudinaryEnv = [
  process.env.CLOUDINARY_CLOUD_NAME,
  process.env.CLOUDINARY_API_KEY,
  process.env.CLOUDINARY_API_SECRET,
];
const cloudinaryConfigured = cloudinaryEnv.every(Boolean);
if (cloudinaryEnv.some(Boolean) && !cloudinaryConfigured) {
  console.error(
    "Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET together.",
  );
  process.exit(1);
}
if (cloudinaryConfigured) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  if (isProduction) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
    const origin = req.get("Origin");
    if (origin && !allowedOrigins.includes(origin)) {
      return res.status(403).json({ error: "Origin is not allowed" });
    }
  }
  next();
});
app.use(cors({ origin: isProduction ? allowedOrigins : true }));
app.use(express.json({ limit: "10mb" }));
app.use("/uploads", express.static(UPLOAD_DIR, { index: false }));
app.use(express.static(path.join(__dirname, "public")));

const diskStorage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename(req, file, cb) {
    const extension = path.extname(file.originalname).toLowerCase();
    const baseName =
      path
        .basename(file.originalname, extension)
        .replace(/[^a-zA-Z0-9_-]/g, "-")
        .slice(0, 100) || "upload";
    cb(null, `${Date.now()}-${crypto.randomUUID()}-${baseName}${extension}`);
  },
});
const allowedFileTypes = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
  "video/mp4": [".mp4"],
};
const upload = multer({
  storage: cloudinaryConfigured ? multer.memoryStorage() : diskStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(req, file, callback) {
    const allowedExtensions = allowedFileTypes[file.mimetype];
    if (
      !allowedExtensions ||
      !allowedExtensions.includes(path.extname(file.originalname).toLowerCase())
    ) {
      const error = new Error(
        "Only JPEG, PNG, WebP images and MP4 videos are allowed.",
      );
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  },
});

async function storeUpload(file, folder) {
  if (!file) return null;
  if (!cloudinaryConfigured) return `/uploads/${file.filename}`;
  const result = await new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream({ folder, resource_type: "auto" }, (error, uploaded) => {
        if (error) return reject(error);
        if (!uploaded?.secure_url?.startsWith("https://")) {
          return reject(
            new Error("Cloudinary did not return a secure HTTPS upload URL."),
          );
        }
        resolve(uploaded);
      })
      .end(file.buffer);
  });
  return result.secure_url;
}

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please try again later." },
});
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Please try again later." },
});
const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many assistant requests. Please try again later." },
});
app.use("/api", apiLimiter);

function auth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Authentication required" });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired session" });
  }
}
function adminOnly(req, res, next) {
  if (req.user.role !== "ADMIN")
    return res.status(403).json({ error: "Admin access required" });
  next();
}

function rates() {
  return db.get("SELECT * FROM metal_rates WHERE id = 1");
}
function liveRate(purity, r) {
  if (purity === "24K") return r.rate_24k_per_10g;
  if (purity === "18K") return r.rate_18k_per_10g;
  if (purity === "SILVER") return r.silver_per_10g;
  return r.rate_22k_per_10g;
}
function withPricing(row, r) {
  if (!row) return row;
  const metalValue =
    (Number(row.net_weight_grams) / 10) * liveRate(row.purity, r);
  const makingCharge =
    row.making_charge_type === "PERCENTAGE"
      ? metalValue * (Number(row.making_charge_value) / 100)
      : Number(row.net_weight_grams) * Number(row.making_charge_value);
  const stoneCharges = Number(row.stone_charges) || 0;
  const subTotal = metalValue + makingCharge + stoneCharges;
  const gstAmount = subTotal * (Number(r.gst_percentage) / 100);
  return {
    ...row,
    image_url: row.image_url
      ? /^(https?:)?\/\//i.test(row.image_url)
        ? row.image_url
        : row.image_url.startsWith("/")
          ? row.image_url
          : "/" + row.image_url
      : null,
    price: {
      metalValue: Math.round(metalValue),
      makingCharge: Math.round(makingCharge),
      stoneCharges: Math.round(stoneCharges),
      gstAmount: Math.round(gstAmount),
      finalPrice: Math.round(subTotal + gstAmount),
    },
  };
}

app.post("/api/auth/register", authLimiter, async (req, res) => {
  const { customer_name, email, phone, password } = req.body;
  if (!customer_name || !email || !password)
    return res
      .status(400)
      .json({ error: "Name, email and password are required" });
  if (password.length < 6)
    return res
      .status(400)
      .json({ error: "Password must be at least 6 characters" });
  try {
    const result = await db.run(
      "INSERT INTO users (customer_name,email,password_hash,phone,role) VALUES (?,?,?,?, 'CUSTOMER')",
      customer_name.trim(),
      email.trim().toLowerCase(),
      bcrypt.hashSync(password, 10),
      phone || "",
    );
    const user = await db.get(
      "SELECT id,customer_name,email,phone,role FROM users WHERE id = ?",
      result.lastInsertRowid,
    );
    const token = jwt.sign(
      { id: user.id, role: user.role, email: user.email },
      JWT_SECRET,
      { expiresIn: "7d" },
    );
    res.status(201).json({ token, user });
  } catch (error) {
    if (String(error).includes("UNIQUE"))
      return res.status(409).json({ error: "Email is already registered" });
    res.status(500).json({ error: "Registration failed" });
  }
});

app.post("/api/auth/login", authLimiter, async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password)
    return res.status(400).json({ error: "Email and password are required" });
  const user = await db.get(
    "SELECT * FROM users WHERE email = ?",
    String(email).trim().toLowerCase(),
  );
  if (!user)
    return res.status(401).json({ error: "Invalid email or password" });
  if (!bcrypt.compareSync(password, user.password_hash))
    return res.status(401).json({ error: "Invalid email or password" });
  const publicUser = {
    id: user.id,
    customer_name: user.customer_name,
    email: user.email,
    phone: user.phone,
    role: user.role,
  };
  const token = jwt.sign(
    { id: user.id, role: user.role, email: user.email },
    JWT_SECRET,
    { expiresIn: "7d" },
  );
  res.json({ token, user: publicUser });
});

app.get("/api/me", auth, async (req, res) => {
  const user = await db.get(
    "SELECT id,customer_name,email,phone,role,created_at FROM users WHERE id = ?",
    req.user.id,
  );
  res.json({ user });
});

app.get("/api/settings", async (req, res) => {
  const [currentRates, shop] = await Promise.all([
    rates(),
    db.get("SELECT * FROM shop_settings WHERE id = 1"),
  ]);
  res.json({
    rates: currentRates,
    shop,
  });
});

app.get("/api/settings/live-info", async (req, res) => {
  const shop = await db.get("SELECT shop_name FROM shop_settings WHERE id = 1");
  if (!shop)
    return res.status(503).json({ error: "Showroom details unavailable" });
  res.json({ shop_name: shop.shop_name });
});

app.get("/api/health", async (req, res) => {
  try {
    await db.health();
    return res.status(200).json({ status: "ok", database: "connected" });
  } catch (error) {
    console.error("Health check database query failed:", error.message);
    return res.status(503).json({ status: "error", database: "disconnected" });
  }
});

app.get("/api/qr-code", async (req, res) => {
  try {
    const target = new URL(String(req.query.url || ""));
    const allowed = isProduction
      ? allowedOrigins.includes(target.origin)
      : target.host === req.get("host") &&
        ["http:", "https:"].includes(target.protocol);
    if (!allowed || target.pathname !== "/" || target.search || target.hash) {
      return res
        .status(400)
        .json({ error: "QR URL must be this showroom origin" });
    }
    const dataUrl = await QRCode.toDataURL(target.origin, {
      errorCorrectionLevel: "H",
      margin: 2,
      width: 1024,
      color: { dark: "#102018", light: "#FFFFFF" },
    });
    return res.json({ dataUrl });
  } catch {
    return res.status(400).json({ error: "A valid showroom URL is required" });
  }
});

app.get("/api/categories", async (req, res) => {
  res.json(await db.all("SELECT * FROM categories ORDER BY serial_no"));
});

app.get("/api/products", async (req, res) => {
  const {
    maxBudget,
    minWeight,
    maxWeight,
    purity,
    availability,
    category,
    search,
  } = req.query;
  let sql = `SELECT p.*, c.name AS category_name, c.main_group, c.prefix FROM products p JOIN categories c ON c.id=p.category_id WHERE p.is_visible=1`;
  const params = [];
  if (category) {
    sql += " AND c.main_group = ?";
    params.push(category);
  }
  if (purity) {
    sql += " AND p.purity = ?";
    params.push(purity);
  }
  if (availability === "IN_STOCK") sql += " AND p.stock_quantity > 0";
  if (availability === "MADE_TO_ORDER") sql += " AND p.stock_quantity = 0";
  if (search) {
    sql += " AND (p.design_name LIKE ? OR p.design_code LIKE ?)";
    params.push(`%${search}%`, `%${search}%`);
  }
  sql += " ORDER BY p.created_at DESC";
  const [productRows, currentRates] = await Promise.all([
    db.all(sql, ...params),
    rates(),
  ]);
  let rows = productRows.map((row) => withPricing(row, currentRates));
  if (minWeight)
    rows = rows.filter((p) => p.net_weight_grams >= Number(minWeight));
  if (maxWeight)
    rows = rows.filter((p) => p.net_weight_grams <= Number(maxWeight));
  if (maxBudget)
    rows = rows.filter((p) => p.price.finalPrice <= Number(maxBudget));
  res.json(rows);
});

app.get("/api/products/:id", async (req, res) => {
  const p = await db.get(
    "SELECT p.*, c.name AS category_name, c.main_group, c.prefix FROM products p JOIN categories c ON c.id=p.category_id WHERE p.id=?",
    req.params.id,
  );
  if (!p) return res.status(404).json({ error: "Design not found" });
  res.json(withPricing(p, await rates()));
});

app.post(
  "/api/bookings",
  auth,
  upload.single("custom_image"),
  async (req, res) => {
    const { product_id, booking_type, size_or_notes, preferred_date } =
      req.body;
    const product = product_id
      ? await db.get("SELECT * FROM products WHERE id=?", product_id)
      : null;
    if (product_id && !product)
      return res.status(404).json({ error: "Product not found" });
    const currentRates = await rates();
    let lockedRate = currentRates.rate_22k_per_10g;
    let estimate = 0;
    if (product) {
      const priced = withPricing(product, currentRates);
      lockedRate = liveRate(product.purity, currentRates);
      estimate = priced.price.finalPrice;
    }
    const code = `AUR-${Date.now().toString().slice(-8)}`;
    const customImage = await storeUpload(
      req.file,
      "shree-radhika/custom-designs",
    );
    const allowedTypes = ["IN_STOCK_VISIT", "MADE_TO_ORDER", "CUSTOM_DESIGN"];
    const type = allowedTypes.includes(booking_type)
      ? booking_type
      : "MADE_TO_ORDER";
    const result = await db.run(
      `INSERT INTO bookings (booking_code,user_id,product_id,custom_image_url,booking_type,locked_rate_per_10g,estimated_total_price,size_or_notes,preferred_date,status) VALUES (?,?,?,?,?,?,?,?,?, 'PENDING')`,
      code,
      req.user.id,
      product ? product.id : null,
      customImage,
      type,
      lockedRate,
      estimate,
      size_or_notes || "",
      preferred_date || null,
    );
    res
      .status(201)
      .json(
        await db.get(
          "SELECT * FROM bookings WHERE id=?",
          result.lastInsertRowid,
        ),
      );
  },
);

app.get("/api/bookings/my", auth, async (req, res) => {
  const rows = await db.all(
    `SELECT b.*, p.design_name,p.image_url,p.category_id,p.purity,p.net_weight_grams
    FROM bookings b LEFT JOIN products p ON p.id=b.product_id
    WHERE b.user_id=? ORDER BY b.created_at DESC`,
    req.user.id,
  );
  res.json(rows);
});

app.post("/api/wishlist/:productId", auth, async (req, res) => {
  try {
    await db.run(
      "INSERT INTO wishlists (user_id,product_id) VALUES (?,?)",
      req.user.id,
      req.params.productId,
    );
    res.status(201).json({ wishlisted: true });
  } catch {
    res.json({ wishlisted: false });
  }
});

app.delete("/api/wishlist/:productId", auth, async (req, res) => {
  await db.run(
    "DELETE FROM wishlists WHERE user_id=? AND product_id=?",
    req.user.id,
    req.params.productId,
  );
  res.json({ wishlisted: false });
});

app.get("/api/wishlist", auth, async (req, res) => {
  const [rows, currentRates] = await Promise.all([
    db.all(
      `SELECT p.* FROM wishlists w JOIN products p ON p.id=w.product_id WHERE w.user_id=? AND p.is_visible=1`,
      req.user.id,
    ),
    rates(),
  ]);
  res.json(rows.map((row) => withPricing(row, currentRates)));
});

app.put("/api/admin/rates", auth, adminOnly, async (req, res) => {
  const r = req.body;
  await db.run(
    `UPDATE metal_rates SET rate_24k_per_10g=?,rate_22k_per_10g=?,rate_18k_per_10g=?,silver_per_10g=?,gst_percentage=?,updated_at=CURRENT_TIMESTAMP WHERE id=1`,
    Number(r.rate_24k_per_10g),
    Number(r.rate_22k_per_10g),
    Number(r.rate_18k_per_10g),
    Number(r.silver_per_10g),
    Number(r.gst_percentage),
  );
  res.json(await rates());
});

app.put("/api/admin/settings", auth, adminOnly, async (req, res) => {
  const s = req.body;
  await db.run(
    `UPDATE shop_settings SET shop_name=?,address=?,google_maps_link=?,phone=?,whatsapp_number=?,support_email=?,timings=? WHERE id=1`,
    s.shop_name,
    s.address,
    s.google_maps_link,
    s.phone,
    s.whatsapp_number,
    s.support_email,
    s.timings,
  );
  res.json(await db.get("SELECT * FROM shop_settings WHERE id=1"));
});

app.get("/api/admin/categories", auth, adminOnly, async (req, res) => {
  const categories = await db.all(
    "SELECT c.*, COUNT(p.id) AS uploaded_count FROM categories c LEFT JOIN products p ON p.category_id=c.id GROUP BY c.id ORDER BY c.serial_no",
  );
  res.json(categories);
});

app.get(
  "/api/admin/categories/:id/slots",
  auth,
  adminOnly,
  async (req, res) => {
    const category = await db.get(
      "SELECT * FROM categories WHERE id=?",
      req.params.id,
    );
    if (!category) return res.status(404).json({ error: "Category not found" });
    const [products, currentRates] = await Promise.all([
      db.all(
        "SELECT * FROM products WHERE category_id=? ORDER BY slot_number",
        req.params.id,
      ),
      rates(),
    ]);
    res.json({
      category,
      products: products.map((product) => withPricing(product, currentRates)),
    });
  },
);

app.post(
  "/api/admin/products",
  auth,
  adminOnly,
  upload.single("photo"),
  async (req, res) => {
    const b = req.body;
    const category = await db.get(
      "SELECT * FROM categories WHERE id=?",
      b.category_id,
    );
    if (!category) return res.status(400).json({ error: "Invalid category" });
    const slot = Number(b.slot_number);
    if (slot < 1 || slot > category.target_slots)
      return res.status(400).json({ error: "Invalid slot" });
    const existing = await db.get(
      "SELECT id FROM products WHERE category_id=? AND slot_number=?",
      category.id,
      slot,
    );
    if (existing)
      return res.status(409).json({ error: "This slot is already occupied" });
    if (!req.file)
      return res.status(400).json({ error: "A design photo is required" });
    const designCode = `${category.prefix}-${String(slot).padStart(3, "0")}`;
    const imageUrl = await storeUpload(req.file, "shree-radhika/products");
    const result = await db.run(
      `INSERT INTO products (category_id,slot_number,design_code,design_name,image_url,purity,net_weight_grams,gross_weight_grams,making_charge_type,making_charge_value,stone_charges,stock_quantity,estimated_making_days,is_visible)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
      category.id,
      slot,
      designCode,
      b.design_name,
      imageUrl,
      b.purity,
      Number(b.net_weight_grams),
      Number(b.gross_weight_grams),
      b.making_charge_type || "PERCENTAGE",
      Number(b.making_charge_value),
      Number(b.stone_charges || 0),
      Number(b.stock_quantity || 0),
      Number(b.estimated_making_days || 7),
    );
    const [product, currentRates] = await Promise.all([
      db.get("SELECT * FROM products WHERE id=?", result.lastInsertRowid),
      rates(),
    ]);
    res.status(201).json(withPricing(product, currentRates));
  },
);

app.put(
  "/api/admin/products/:id",
  auth,
  adminOnly,
  upload.single("photo"),
  async (req, res) => {
    const current = await db.get(
      "SELECT * FROM products WHERE id=?",
      req.params.id,
    );
    if (!current) return res.status(404).json({ error: "Product not found" });
    const b = req.body;
    const imageUrl = req.file
      ? await storeUpload(req.file, "shree-radhika/products")
      : current.image_url;
    await db.run(
      `UPDATE products SET design_name=?,image_url=?,purity=?,net_weight_grams=?,gross_weight_grams=?,making_charge_type=?,making_charge_value=?,stone_charges=?,stock_quantity=?,estimated_making_days=?,is_visible=? WHERE id=?`,
      b.design_name ?? current.design_name,
      imageUrl,
      b.purity ?? current.purity,
      Number(b.net_weight_grams ?? current.net_weight_grams),
      Number(b.gross_weight_grams ?? current.gross_weight_grams),
      b.making_charge_type ?? current.making_charge_type,
      Number(b.making_charge_value ?? current.making_charge_value),
      Number(b.stone_charges ?? current.stone_charges),
      Number(b.stock_quantity ?? current.stock_quantity),
      Number(b.estimated_making_days ?? current.estimated_making_days),
      b.is_visible === undefined ? current.is_visible : Number(b.is_visible),
      current.id,
    );
    const [product, currentRates] = await Promise.all([
      db.get("SELECT * FROM products WHERE id=?", current.id),
      rates(),
    ]);
    res.json(withPricing(product, currentRates));
  },
);

app.delete("/api/admin/products/:id", auth, adminOnly, async (req, res) => {
  await db.run("DELETE FROM wishlists WHERE product_id=?", req.params.id);
  await db.run("DELETE FROM products WHERE id=?", req.params.id);
  res.json({ success: true });
});

app.get("/api/admin/bookings", auth, adminOnly, async (req, res) => {
  const rows = await db.all(
    `SELECT b.*, u.customer_name,u.email,u.phone,p.design_name,p.image_url,p.purity,p.net_weight_grams
    FROM bookings b JOIN users u ON u.id=b.user_id LEFT JOIN products p ON p.id=b.product_id ORDER BY b.created_at DESC`,
  );
  res.json(rows);
});

app.put("/api/admin/bookings/:id", auth, adminOnly, async (req, res) => {
  const { status, karigar_assigned, raw_gold_issued_grams } = req.body;
  await db.run(
    "UPDATE bookings SET status=?,karigar_assigned=?,raw_gold_issued_grams=? WHERE id=?",
    status,
    karigar_assigned || null,
    raw_gold_issued_grams === "" ? null : Number(raw_gold_issued_grams || 0),
    req.params.id,
  );
  res.json(await db.get("SELECT * FROM bookings WHERE id=?", req.params.id));
});

app.get("/api/admin/customers", auth, adminOnly, async (req, res) => {
  const rows = await db.all(
    `SELECT u.id,u.customer_name,u.email,u.phone,u.created_at,COUNT(b.id) AS total_bookings
    FROM users u LEFT JOIN bookings b ON b.user_id=u.id WHERE u.role='CUSTOMER'
    GROUP BY u.id ORDER BY u.created_at DESC`,
  );
  res.json(rows);
});

app.get("/api/admin/fetch-live-rates", auth, adminOnly, async (req, res) => {
  const apiKey = process.env.GOLD_API_KEY;
  if (!apiKey) {
    return res
      .status(503)
      .json({ error: "Live market rates are not configured." });
  }

  try {
    const headers = { "x-access-token": apiKey };
    const [goldResponse, silverResponse] = await Promise.all([
      fetch("https://www.goldapi.io/api/XAU/INR", {
        headers,
        signal: AbortSignal.timeout(10000),
      }),
      fetch("https://www.goldapi.io/api/XAG/INR", {
        headers,
        signal: AbortSignal.timeout(10000),
      }),
    ]);
    if (!goldResponse.ok || !silverResponse.ok) {
      throw new Error(
        `GoldAPI request failed (gold ${goldResponse.status}, silver ${silverResponse.status}).`,
      );
    }

    const [gold, silver] = await Promise.all([
      goldResponse.json(),
      silverResponse.json(),
    ]);
    const referenceRates = {
      rate_24k_per_10g: Math.round(Number(gold.price_gram_24k) * 10),
      rate_22k_per_10g: Math.round(Number(gold.price_gram_22k) * 10),
      rate_18k_per_10g: Math.round(Number(gold.price_gram_18k) * 10),
      silver_per_10g: Math.round((Number(silver.price) / 31.1034768) * 10),
      gst_percentage: Number((await rates()).gst_percentage),
    };
    if (
      Object.values(referenceRates).some((value) => !Number.isFinite(value))
    ) {
      throw new Error("GoldAPI returned invalid market rate data.");
    }
    return res.json({
      ...referenceRates,
      source: "GoldAPI",
      updated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Live market rate fetch failed:", error.message);
    return res
      .status(502)
      .json({ error: "Unable to fetch live market rates." });
  }
});

app.post(
  "/api/admin/email-broadcast",
  auth,
  adminOnly,
  upload.array("attachments", 5),
  async (req, res) => {
    const files = req.files || [];
    try {
      const { subject, message } = req.body;
      const customers = await db.all(
        "SELECT email FROM users WHERE role='CUSTOMER'",
      );
      if (!subject || !message)
        return res
          .status(400)
          .json({ success: false, error: "Subject and message are required" });
      const transporter = process.env.SMTP_HOST
        ? nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT || 587),
            secure: Number(process.env.SMTP_PORT) === 465,
            auth: process.env.SMTP_USER
              ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
              : undefined,
          })
        : null;
      if (!transporter && isProduction) {
        return res.status(503).json({
          success: false,
          error: "Email delivery is not configured on this server.",
        });
      }
      if (!transporter) {
        console.log(
          `[MOCK EMAIL] To ${customers.length} customers | ${subject}`,
        );
      } else {
        const attachments = files.map((file) => ({
          filename: path
            .basename(file.originalname)
            .replace(/[^a-zA-Z0-9._-]/g, "_"),
          ...(file.buffer
            ? { content: file.buffer }
            : { path: path.resolve(file.path) }),
        }));
        const results = await Promise.allSettled(
          customers.map((customer) =>
            transporter.sendMail({
              from: process.env.SMTP_FROM || process.env.SMTP_USER,
              to: customer.email,
              subject,
              text: message,
              html: `<div style="font-family:Arial">${escapeHTML(message).replace(/\n/g, "<br>")}</div>`,
              attachments,
            }),
          ),
        );
        const failed = results.find((result) => result.status === "rejected");
        if (failed) throw failed.reason;
      }
      return res.json({
        success: true,
        recipientCount: customers.length,
        mock: !transporter,
      });
    } catch (error) {
      console.error("Email broadcast failed:", error.message);
      return res.status(500).json({ success: false, error: error.message });
    } finally {
      await Promise.all(
        files.map(async (file) => {
          if (file.path) {
            try {
              await fs.promises.unlink(file.path);
            } catch (error) {
              if (error.code !== "ENOENT") {
                console.error("Unable to remove temporary email attachment.");
              }
            }
          }
        }),
      );
    }
  },
);

const AI_FUNCTION_DECLARATIONS = [
  {
    name: "search_jewellery_catalog",
    description:
      "Search visible jewellery designs by category, purity, price budget, weight range, and in-stock availability.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description:
            "Optional jewellery category or design keyword, such as Ring, Jhumka, Pendant, Necklace, Bangle, Men's Chain, or Payal.",
        },
        purity: {
          type: Type.STRING,
          enum: ["18K", "22K", "24K", "SILVER"],
          description: "Optional metal purity filter.",
        },
        maxPrice: {
          type: Type.NUMBER,
          description: "Optional maximum final price in Indian rupees.",
        },
        minWeightGrams: {
          type: Type.NUMBER,
          description: "Optional minimum net weight in grams.",
        },
        maxWeightGrams: {
          type: Type.NUMBER,
          description: "Optional maximum net weight in grams.",
        },
        inStockOnly: {
          type: Type.BOOLEAN,
          description: "When true, only return products currently in stock.",
        },
      },
    },
  },
  {
    name: "get_live_metal_rates",
    description:
      "Fetch the current 24K, 22K, and 18K gold rates, silver rate per 10g, GST percentage, and last update time.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "get_showroom_details",
    description:
      "Fetch the showroom name, address, map, phone, WhatsApp, support email, and opening hours.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
];

const AI_SYSTEM_INSTRUCTION = `You are the warm, trustworthy jewellery concierge for Shree Radhika Jewellery, an in-house manufacturing jeweller offering custom craftsmanship from "0 to finishing touch". Support English and Hinglish naturally. Never guess product availability, prices, metal rates, or showroom addresses: call the relevant tool and use its returned data. For jewellery searches, use search_jewellery_catalog; for current rates, use get_live_metal_rates; for contact, location, and hours, use get_showroom_details. Be transparent when there are no matching products. Encourage customers to book an in-stock showroom visit or discuss a made-to-order design. Never invent product details.`;

async function searchJewelleryCatalog(args = {}) {
  const [unpricedRows, currentRates] = await Promise.all([
    db.all(
      `SELECT p.*, c.name AS category_name, c.main_group
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.is_visible = 1
       ORDER BY p.created_at DESC`,
    ),
    rates(),
  ]);
  const rows = unpricedRows.map((row) => withPricing(row, currentRates));

  const category = String(args.category || "")
    .trim()
    .toLowerCase();
  const purity = String(args.purity || "")
    .trim()
    .toUpperCase();
  const maxPrice = Number(args.maxPrice);
  const minWeight = Number(args.minWeightGrams);
  const maxWeight = Number(args.maxWeightGrams);

  return rows
    .filter((product) => {
      if (
        category &&
        ![
          product.category_name,
          product.main_group,
          product.design_name,
          product.design_code,
        ].some((value) =>
          String(value || "")
            .toLowerCase()
            .includes(category),
        )
      ) {
        return false;
      }
      if (purity && product.purity.toUpperCase() !== purity) return false;
      if (Number.isFinite(maxPrice) && product.price.finalPrice > maxPrice)
        return false;
      if (Number.isFinite(minWeight) && product.net_weight_grams < minWeight) {
        return false;
      }
      if (Number.isFinite(maxWeight) && product.net_weight_grams > maxWeight) {
        return false;
      }
      if (args.inStockOnly === true && product.stock_quantity <= 0)
        return false;
      return true;
    })
    .slice(0, 5)
    .map((product) => ({
      id: product.id,
      design_code: product.design_code,
      design_name: product.design_name,
      category_name: product.category_name,
      purity: product.purity,
      net_weight_grams: product.net_weight_grams,
      finalPrice: product.price.finalPrice,
      stock_quantity: product.stock_quantity,
      estimated_making_days: product.estimated_making_days,
      image_url: product.image_url,
    }));
}

async function getShowroomDetails() {
  const shop = await db.get("SELECT * FROM shop_settings WHERE id = 1");
  return {
    shop_name: shop.shop_name,
    address: shop.address,
    google_maps_link: shop.google_maps_link,
    phone: shop.phone,
    whatsapp_number: shop.whatsapp_number,
    email: shop.support_email,
    timings: shop.timings,
  };
}

async function executeAiTool(name, args) {
  if (name === "search_jewellery_catalog") {
    const products = await searchJewelleryCatalog(args);
    return { products };
  }
  if (name === "get_live_metal_rates") return rates();
  if (name === "get_showroom_details") return getShowroomDetails();
  return { error: "Unknown tool" };
}

async function buildAiFallback(reply) {
  const shop = await db.get(
    "SELECT shop_name, whatsapp_number, phone FROM shop_settings WHERE id = 1",
  );
  const phone = String(shop.whatsapp_number || shop.phone || "").replace(
    /\D/g,
    "",
  );
  return {
    reply,
    matchedProducts: [],
    fallbackContact: phone
      ? {
          shopName: shop.shop_name,
          whatsappNumber: phone,
          url: `https://wa.me/${phone}`,
        }
      : null,
  };
}

app.post("/api/ai/chat", aiLimiter, auth, async (req, res) => {
  const { message } = req.body;
  if (!message || typeof message !== "string")
    return res.status(400).json({ error: "Message is required" });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error(
      "Gemini chat is unavailable because GEMINI_API_KEY is not configured.",
    );
    return res.json(
      await buildAiFallback(
        "Sorry, my AI assistant is temporarily unavailable. Please contact our showroom on WhatsApp and we’ll be happy to help.",
      ),
    );
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const configuredModel = process.env.GEMINI_MODEL?.trim();
    const model =
      !configuredModel || configuredModel === "gemini-2.5-flash"
        ? "gemini-3.5-flash-lite"
        : configuredModel;
    const tools = [{ functionDeclarations: AI_FUNCTION_DECLARATIONS }];
    const contents = [{ role: "user", parts: [{ text: message }] }];
    let response;
    let matchedProducts = [];

    for (let round = 0; round < 4; round += 1) {
      response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: AI_SYSTEM_INSTRUCTION,
          tools,
          toolConfig: {
            functionCallingConfig: {
              mode: FunctionCallingConfigMode.AUTO,
            },
          },
        },
      });

      const functionCalls = response.functionCalls || [];
      if (functionCalls.length === 0) break;

      const modelContent = response.candidates?.[0]?.content;
      if (!modelContent) throw new Error("Gemini returned no tool-call turn");
      contents.push(modelContent);

      const toolResults = await Promise.all(
        functionCalls.map(async (call) => ({
          call,
          result: await executeAiTool(call.name, call.args || {}),
        })),
      );
      const functionResponseParts = toolResults.map(({ call, result }) => {
        if (call.name === "search_jewellery_catalog") {
          matchedProducts = [
            ...new Map(
              [...matchedProducts, ...(result.products || [])].map(
                (product) => [product.id, product],
              ),
            ).values(),
          ].slice(0, 5);
        }
        return {
          functionResponse: {
            name: call.name,
            ...(call.id ? { id: call.id } : {}),
            response: { output: result },
          },
        };
      });
      contents.push({ role: "user", parts: functionResponseParts });

      if (round === 3) {
        response = await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: AI_SYSTEM_INSTRUCTION,
            tools,
            toolConfig: {
              functionCallingConfig: {
                mode: FunctionCallingConfigMode.NONE,
              },
            },
          },
        });
      }
    }

    return res.json({
      reply:
        response?.text ||
        "I checked the showroom information for you. How else can I help?",
      matchedProducts,
    });
  } catch (error) {
    const status = Number(error.status || error.code || error.response?.status);
    const rateLimited =
      status === 429 || /RESOURCE_EXHAUSTED|rate.?limit/i.test(error.message);
    console.error(
      `Gemini chat request failed${Number.isFinite(status) ? ` (${status})` : ""}.`,
    );
    return res.json(
      await buildAiFallback(
        rateLimited
          ? "I’m sorry, the assistant is receiving too many requests right now. Please contact our showroom on WhatsApp and we’ll help you shortly."
          : "Sorry, my AI assistant is temporarily unavailable. Please contact our showroom on WhatsApp and we’ll be happy to help.",
      ),
    );
  }
});

app.use((req, res) => {
  if (req.path.startsWith("/api/"))
    return res.status(404).json({ error: "API route not found" });
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const isMulterError = error instanceof multer.MulterError;
  const status = Number(error.status) || (isMulterError ? 400 : 500);
  if (status >= 500) console.error("Unhandled request error:", error.message);
  const message =
    error.code === "LIMIT_FILE_SIZE"
      ? "Uploaded files must be 5 MB or smaller."
      : status >= 500
        ? "Internal server error"
        : error.message;
  return res.status(status).json({ error: message });
});

async function startServer() {
  try {
    db = await require("./database/init");
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Shree Radhika Jewellery listening on 0.0.0.0:${PORT}`);
    });
  } catch (error) {
    console.error("Database initialization failed:", error.message);
    process.exit(1);
  }
}

startServer();
