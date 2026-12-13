const isProduction = process.env.NODE_ENV === "production";

if (isProduction && (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD)) {
  throw new Error(
    "Production requires ADMIN_EMAIL and ADMIN_PASSWORD to initialize the admin account.",
  );
}

async function initializeTurso() {
  const authToken =
    process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN;
  if (!authToken) {
    throw new Error(
      "DATABASE_AUTH_TOKEN or TURSO_AUTH_TOKEN is required with DATABASE_URL.",
    );
  }

  const { createClient } = require("@libsql/client");
  const client = createClient({
    url: process.env.DATABASE_URL,
    authToken,
  });

  const schema = [
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      phone TEXT,
      role TEXT NOT NULL DEFAULT 'CUSTOMER',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS metal_rates (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      rate_24k_per_10g REAL NOT NULL,
      rate_22k_per_10g REAL NOT NULL,
      rate_18k_per_10g REAL NOT NULL,
      silver_per_10g REAL NOT NULL,
      gst_percentage REAL NOT NULL DEFAULT 3,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS shop_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      shop_name TEXT NOT NULL,
      address TEXT,
      google_maps_link TEXT,
      phone TEXT,
      whatsapp_number TEXT,
      support_email TEXT,
      timings TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY,
      serial_no INTEGER NOT NULL,
      name TEXT NOT NULL,
      main_group TEXT NOT NULL,
      prefix TEXT NOT NULL,
      target_slots INTEGER NOT NULL,
      metal_type TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL,
      slot_number INTEGER NOT NULL,
      design_code TEXT UNIQUE NOT NULL,
      design_name TEXT NOT NULL,
      image_url TEXT,
      purity TEXT NOT NULL,
      net_weight_grams REAL NOT NULL,
      gross_weight_grams REAL NOT NULL,
      making_charge_type TEXT NOT NULL,
      making_charge_value REAL NOT NULL,
      stone_charges REAL NOT NULL DEFAULT 0,
      stock_quantity INTEGER NOT NULL DEFAULT 0,
      estimated_making_days INTEGER NOT NULL DEFAULT 7,
      is_visible INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(category_id, slot_number),
      FOREIGN KEY(category_id) REFERENCES categories(id)
    )`,
    `CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_code TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      product_id INTEGER,
      custom_image_url TEXT,
      booking_type TEXT NOT NULL,
      locked_rate_per_10g REAL NOT NULL,
      estimated_total_price REAL NOT NULL,
      size_or_notes TEXT,
      preferred_date TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      karigar_assigned TEXT,
      raw_gold_issued_grams REAL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id),
      FOREIGN KEY(product_id) REFERENCES products(id)
    )`,
    `CREATE TABLE IF NOT EXISTS wishlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, product_id),
      FOREIGN KEY(user_id) REFERENCES users(id),
      FOREIGN KEY(product_id) REFERENCES products(id)
    )`,
  ];
  for (const sql of schema) await client.execute(sql);

  const categories = [
    [1, "Ring", "Rings & Finger Jewellery", "RNG", 30, "GOLD"],
    [2, "Engagement Ring", "Rings & Finger Jewellery", "ERG", 10, "GOLD"],
    [10, "Pendant", "Pendants & Lockets", "PND", 20, "GOLD"],
    [12, "Locket", "Pendants & Lockets", "LCK", 1, "GOLD"],
    [14, "Mangalsutra", "Mangalsutra", "MNG", 5, "GOLD"],
    [15, "Pendant Mangalsutra", "Mangalsutra", "PMG", 5, "GOLD"],
    [16, "Chain Mangalsutra", "Mangalsutra", "CMG", 5, "GOLD"],
    [17, "Chain", "Chains & Necklaces", "CHN", 20, "GOLD"],
    [23, "Necklace", "Chains & Necklaces", "NCK", 5, "GOLD"],
    [24, "Choker Necklace", "Chains & Necklaces", "CHK", 5, "GOLD"],
    [25, "Collar Necklace", "Chains & Necklaces", "CLR", 5, "GOLD"],
    [26, "Layered Necklace", "Chains & Necklaces", "LYR", 5, "GOLD"],
    [27, "Rani Haar / Haram", "Bridal & Heritage", "RNH", 5, "GOLD"],
    [28, "Temple Necklace", "Bridal & Heritage", "TMP", 5, "GOLD"],
    [29, "Jadau / Kundan Set", "Bridal & Heritage", "JDK", 5, "GOLD"],
    [30, "Bangle", "Bangles & Bracelets", "BNG", 10, "GOLD"],
    [32, "Flexible Bangle", "Bangles & Bracelets", "FBG", 10, "GOLD"],
    [39, "Mangalsutra Bracelet", "Bangles & Bracelets", "MBR", 10, "GOLD"],
    [41, "Earring", "Earrings", "EAR", 20, "GOLD"],
    [43, "Hoop / Bali Earring", "Earrings", "HOP", 10, "GOLD"],
    [45, "Jhumka", "Earrings", "JHM", 20, "GOLD"],
    [46, "Stud / Drop Earring", "Earrings", "STD", 20, "GOLD"],
    [49, "Sui Dhaga Earring", "Earrings", "SUI", 5, "GOLD"],
    [51, "Nose Pin", "Nose & Head Ornaments", "NSP", 10, "GOLD"],
    [52, "Nose Stud", "Nose & Head Ornaments", "NSS", 20, "GOLD"],
    [53, "Nose Ring / Nath", "Nose & Head Ornaments", "NTH", 20, "GOLD"],
    [55, "Maang Tikka", "Nose & Head Ornaments", "MTK", 1, "GOLD"],
    [
      65,
      "Anklet (Payal / Pajeb)",
      "Anklets & Foot Jewellery",
      "ANK",
      20,
      "BOTH",
    ],
    [67, "Bridal Payal", "Anklets & Foot Jewellery", "BPY", 20, "BOTH"],
    [68, "Men's Ring", "Men's Collection", "MRG", 20, "GOLD"],
    [69, "Men's Chain", "Men's Collection", "MCH", 20, "GOLD"],
    [70, "Men's Kada / Bracelet", "Men's Collection", "MKD", 10, "GOLD"],
    [71, "Men's Ear Stud", "Men's Collection", "MES", 10, "GOLD"],
    [76, "Gold Coin / Silver Coin", "Bullion & Investment", "CON", 2, "BOTH"],
    [
      78,
      "Gold / Silver Bar (Bullion)",
      "Bullion & Investment",
      "BAR",
      1,
      "BOTH",
    ],
  ];
  await client.batch(
    categories.map((category) => ({
      sql: "INSERT OR IGNORE INTO categories (id,serial_no,name,main_group,prefix,target_slots,metal_type) VALUES (?,?,?,?,?,?,?)",
      args: [
        category[0],
        category[0],
        category[1],
        category[2],
        category[3],
        category[4],
        category[5],
      ],
    })),
    "write",
  );

  await client.execute({
    sql: "INSERT OR IGNORE INTO metal_rates (id,rate_24k_per_10g,rate_22k_per_10g,rate_18k_per_10g,silver_per_10g,gst_percentage) VALUES (1,74500,68458,55875,1124,3)",
  });
  await client.execute({
    sql: `INSERT OR IGNORE INTO shop_settings
      (id,shop_name,address,google_maps_link,phone,whatsapp_number,support_email,timings)
      VALUES (1,?,?,?,?,?,?,?)`,
    args: [
      "Shree Radhika Jewellery",
      "12 Heritage Lane, Mumbai, Maharashtra",
      "https://maps.google.com",
      "+91 98765 43210",
      "919876543210",
      "hello@aureliajewels.com",
      "Mon-Sat: 10:30 AM - 8:30 PM",
    ],
  });

  const password = require("bcryptjs");
  const existingAdminResult = await client.execute(
    "SELECT id FROM users WHERE role='ADMIN' ORDER BY id LIMIT 1",
  );
  const existingAdmin = existingAdminResult.rows[0];
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (existingAdmin && process.env.RESET_ADMIN_ON_START === "true") {
    if (!adminEmail || !adminPassword) {
      throw new Error(
        "ADMIN_EMAIL and ADMIN_PASSWORD are required when RESET_ADMIN_ON_START is enabled.",
      );
    }
    await client.execute({
      sql: "UPDATE users SET email=?,password_hash=? WHERE id=?",
      args: [
        adminEmail,
        password.hashSync(adminPassword, 10),
        existingAdmin.id,
      ],
    });
  } else if (!existingAdmin) {
    if (!adminEmail || !adminPassword) {
      throw new Error(
        "Set ADMIN_EMAIL and ADMIN_PASSWORD to create the initial admin account.",
      );
    }
    await client.execute({
      sql: "INSERT INTO users (customer_name,email,password_hash,phone,role) VALUES (?,?,?,?,?)",
      args: [
        "Showroom Admin",
        adminEmail,
        password.hashSync(adminPassword, 10),
        process.env.ADMIN_PHONE || "",
        "ADMIN",
      ],
    });
  }

  const productsResult = await client.execute(
    "SELECT COUNT(*) AS count FROM products",
  );
  if (Number(productsResult.rows[0].count) === 0) {
    const seedProducts = [
      [
        1,
        1,
        "RNG-001",
        "Celestial Solitaire Ring",
        "https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=900&q=85",
        "22K",
        4.8,
        5.5,
        "PERCENTAGE",
        14,
        8500,
        3,
        12,
      ],
      [
        2,
        1,
        "ERG-001",
        "Regal Diamond Halo",
        "https://images.unsplash.com/photo-1603561596112-db1e9d140b9f?auto=format&fit=crop&w=900&q=85",
        "18K",
        3.2,
        4.1,
        "PERCENTAGE",
        16,
        24500,
        1,
        18,
      ],
      [
        10,
        1,
        "PND-001",
        "Emerald Grace Pendant",
        "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=900&q=85",
        "22K",
        6.4,
        7.2,
        "PER_GRAM",
        520,
        4200,
        2,
        10,
      ],
      [
        14,
        1,
        "MNG-001",
        "Noor Heritage Mangalsutra",
        "https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=900&q=85",
        "22K",
        12.5,
        14.2,
        "PERCENTAGE",
        12,
        6500,
        1,
        15,
      ],
      [
        17,
        1,
        "CHN-001",
        "Classic Gold Chain",
        "https://images.unsplash.com/photo-1596944924616-7b38e7cfac36?auto=format&fit=crop&w=900&q=85",
        "22K",
        18.8,
        19.5,
        "PER_GRAM",
        480,
        0,
        2,
        7,
      ],
      [
        23,
        1,
        "NCK-001",
        "Maharani Polki Necklace",
        "https://images.unsplash.com/photo-1588444650700-6d0fb0d5d3d6?auto=format&fit=crop&w=900&q=85",
        "22K",
        38.2,
        42,
        "PERCENTAGE",
        18,
        18000,
        0,
        22,
      ],
      [
        27,
        1,
        "RNH-001",
        "Royal Rani Haar",
        "https://images.unsplash.com/photo-1611085583191-a3b181a88401?auto=format&fit=crop&w=900&q=85",
        "24K",
        52,
        58.5,
        "PERCENTAGE",
        15,
        32000,
        0,
        30,
      ],
      [
        30,
        1,
        "BNG-001",
        "Kundan Peacock Bangle",
        "https://images.unsplash.com/photo-1573408301185-9146fe634ad0?auto=format&fit=crop&w=900&q=85",
        "22K",
        22.4,
        24.8,
        "PERCENTAGE",
        13,
        11500,
        4,
        14,
      ],
      [
        45,
        1,
        "JHM-001",
        "Antique Gold Jhumkas",
        "https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=900&q=85",
        "22K",
        9.6,
        11,
        "PER_GRAM",
        560,
        7200,
        5,
        8,
      ],
      [
        41,
        1,
        "EAR-001",
        "Ivory Drop Earrings",
        "https://images.unsplash.com/photo-1635767798638-3e25273a8236?auto=format&fit=crop&w=900&q=85",
        "18K",
        5.5,
        6.4,
        "PERCENTAGE",
        15,
        9800,
        2,
        10,
      ],
      [
        65,
        1,
        "ANK-001",
        "Silver Rhythm Payal",
        "https://images.unsplash.com/photo-1611652022419-a9419f74343d?auto=format&fit=crop&w=900&q=85",
        "SILVER",
        24,
        26,
        "PERCENTAGE",
        18,
        1800,
        2,
        12,
      ],
      [
        68,
        1,
        "MRG-001",
        "Midnight Mens Ring",
        "https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=900&q=85",
        "22K",
        7.2,
        8,
        "PERCENTAGE",
        12,
        3500,
        3,
        10,
      ],
    ];
    await client.batch(
      seedProducts.map((product) => ({
        sql: `INSERT INTO products
          (category_id,slot_number,design_code,design_name,image_url,purity,net_weight_grams,gross_weight_grams,making_charge_type,making_charge_value,stone_charges,stock_quantity,estimated_making_days,is_visible)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
        args: product,
      })),
      "write",
    );
  }

  const rowsToObjects = (result) =>
    result.rows.map((row) =>
      Object.fromEntries(result.columns.map((column) => [column, row[column]])),
    );
  return {
    get: async (sql, ...args) => {
      const result = await client.execute({ sql, args });
      return rowsToObjects(result)[0];
    },
    all: async (sql, ...args) => {
      const result = await client.execute({ sql, args });
      return rowsToObjects(result);
    },
    run: async (sql, ...args) => {
      const result = await client.execute({ sql, args });
      return {
        changes: Number(result.rowsAffected),
        lastInsertRowid: Number(result.lastInsertRowid),
      };
    },
    health: () => client.execute("SELECT 1 AS connected"),
    close: () => client.close(),
  };
}

module.exports = initializeTurso;
