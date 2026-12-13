if (
  process.env.NODE_ENV === "production" &&
  (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD)
) {
  throw new Error(
    "Production requires ADMIN_EMAIL and ADMIN_PASSWORD to initialize the admin account.",
  );
}

if (process.env.DATABASE_URL) {
  module.exports = require("./turso")();
} else {
  const sqlite = require("./sqlite");
  module.exports = Promise.resolve({
    get: (sql, ...args) => sqlite.prepare(sql).get(...args),
    all: (sql, ...args) => sqlite.prepare(sql).all(...args),
    run: (sql, ...args) => sqlite.prepare(sql).run(...args),
    health: () => sqlite.prepare("SELECT 1 AS connected").get(),
  });
}
