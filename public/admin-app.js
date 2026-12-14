const token = localStorage.getItem("aurelia_token"),
  user = JSON.parse(localStorage.getItem("aurelia_user") || "null");
if (!token || !user || user.role !== "ADMIN") location.href = "/index.html";
const api = (p, o = {}) =>
  fetch(p, {
    ...o,
    headers: {
      ...(o.headers || {}),
      Authorization: `Bearer ${token}`,
      ...(o.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
    },
  }).then(async (r) => {
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Request failed");
    return d;
  });
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const adminSidebar = $("#adminSidebar"),
  adminMenuToggle = $("#adminMenuToggle"),
  adminNavBackdrop = $("#adminNavBackdrop"),
  adminNavMedia = window.matchMedia("(max-width: 1023px)");
const h = window.escapeHTML;
const safeImage = (value, fallback) =>
  h(window.safeImageUrl(value) || fallback);
const fmt = (n) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n || 0);
let settingsData;

function setAdminNavOpen(open, restoreFocus = false) {
  const isOpen = adminNavMedia.matches && open;
  adminSidebar.classList.toggle("open", isOpen);
  adminNavBackdrop.classList.toggle("open", isOpen);
  adminMenuToggle.setAttribute("aria-expanded", String(isOpen));
  adminMenuToggle.setAttribute(
    "aria-label",
    isOpen ? "Close admin navigation" : "Open admin navigation",
  );
  adminMenuToggle.textContent = isOpen ? "Close" : "Menu";
  adminSidebar.setAttribute(
    "aria-hidden",
    String(!isOpen && adminNavMedia.matches),
  );
  adminSidebar.toggleAttribute("inert", !isOpen && adminNavMedia.matches);
  adminNavBackdrop.setAttribute("aria-hidden", String(!isOpen));
  adminNavBackdrop.tabIndex = isOpen ? 0 : -1;
  document.body.classList.toggle("admin-nav-open", isOpen);

  if (isOpen) $$("[data-admin]")[0]?.focus();
  else if (restoreFocus && adminNavMedia.matches) adminMenuToggle.focus();
}

adminMenuToggle.addEventListener("click", () => {
  setAdminNavOpen(!adminSidebar.classList.contains("open"));
});
adminNavBackdrop.addEventListener("click", () => setAdminNavOpen(false, true));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && adminSidebar.classList.contains("open")) {
    setAdminNavOpen(false, true);
  }
});
adminNavMedia.addEventListener("change", () => setAdminNavOpen(false));
setAdminNavOpen(false);

async function init() {
  settingsData = await api("/api/settings");
  $("#adminShopName").textContent = settingsData.shop.shop_name;
  const r = settingsData.rates;
  $("#adminTicker").textContent =
    `24K ₹${r.rate_24k_per_10g.toLocaleString("en-IN")} · 22K ₹${r.rate_22k_per_10g.toLocaleString("en-IN")} · Updated ${new Date(r.updated_at).toLocaleString("en-IN")}`;
  showSection("overview");
}
$$("[data-admin]").forEach((b) =>
  b.addEventListener("click", () => {
    const section = b.dataset.admin;
    setAdminNavOpen(false);
    showSection(section);
  }),
);
async function showSection(name) {
  $$(".pill[data-admin]").forEach((b) =>
    b.classList.toggle("active", b.dataset.admin === name),
  );
  const title = {
    overview: "Overview",
    slots: "Design Slot Manager",
    bookings: "Workshop Orders",
    customers: "Customer CRM",
    broadcast: "Email Broadcast",
    settings: "Rates & Shop Profile",
  }[name];
  $("#pageTitle").textContent = title;
  if (name === "overview") return overview();
  if (name === "slots") return slots();
  if (name === "bookings") return bookings();
  if (name === "customers") return customers();
  if (name === "broadcast") return broadcast();
  if (name === "settings") return settings();
}
async function overview() {
  const [cats, orders, crm] = await Promise.all([
    api("/api/admin/categories"),
    api("/api/admin/bookings"),
    api("/api/admin/customers"),
  ]);
  const uploaded = cats.reduce((n, c) => n + c.uploaded_count, 0),
    pending = orders.filter((b) =>
      ["PENDING", "CONFIRMED"].includes(b.status),
    ).length;
  $("#adminMain").innerHTML =
    `<div class="grid sm:grid-cols-2 xl:grid-cols-4 gap-4"><div class="glass rounded-2xl p-5"><p class="text-xs text-[#97a49d]">DESIGNS UPLOADED</p><p class="serif text-4xl gold mt-2">${h(uploaded)}<span class="text-lg text-[#7f8e84]"> / 380</span></p></div><div class="glass rounded-2xl p-5"><p class="text-xs text-[#97a49d]">CUSTOMERS</p><p class="serif text-4xl gold mt-2">${h(crm.length)}</p></div><div class="glass rounded-2xl p-5"><p class="text-xs text-[#97a49d]">ACTIVE ORDERS</p><p class="serif text-4xl gold mt-2">${h(orders.length - pending)}</p></div><div class="glass rounded-2xl p-5"><p class="text-xs text-[#97a49d]">NEW BOOKINGS</p><p class="serif text-4xl gold mt-2">${h(pending)}</p></div></div>
  <div class="grid lg:grid-cols-2 gap-5 mt-5"><div class="glass rounded-2xl p-5"><h2 class="serif text-xl mb-4">Slot capacity</h2>${cats
    .slice(0, 12)
    .map(
      (c) =>
        `<div class="mb-3"><div class="flex justify-between text-xs mb-1"><span>${h(c.name)}</span><span>${h(c.uploaded_count)}/${h(c.target_slots)}</span></div><div class="h-1.5 bg-white/10 rounded-full"><div class="h-full bg-[#d6b36a] rounded-full" style="width:${h(Math.min(100, (c.uploaded_count / c.target_slots) * 100))}%"></div></div></div>`,
    )
    .join(
      "",
    )}</div><div class="glass rounded-2xl p-5"><h2 class="serif text-xl mb-4">Recent bookings</h2>${
    orders
      .slice(0, 6)
      .map(
        (b) =>
          `<div class="flex items-center border-b border-white/5 py-3 gap-3"><div class="w-10 h-10 rounded-lg bg-[#d6b36a]/10 flex items-center justify-center gold serif">${h(String(b.customer_name || "?")[0])}</div><div class="min-w-0"><p class="text-sm truncate">${h(b.customer_name)}</p><p class="text-xs text-[#8e9b93]">${h(b.booking_code)}</p></div><b class="ml-auto text-xs gold">${h(String(b.status).replaceAll("_", " "))}</b></div>`,
      )
      .join("") || '<p class="text-[#89978f]">No bookings yet.</p>'
  }</div></div>`;
}
async function slots() {
  const cats = await api("/api/admin/categories");
  $("#adminMain").innerHTML =
    `<div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">${cats.map((c) => `<button onclick="openCategory(${Number(c.id)})" class="glass text-left rounded-2xl p-5 hover:border-[#d6b36a]/40"><div class="flex justify-between"><div><p class="text-[10px] text-[#d6b36a] tracking-widest">${h(c.main_group)}</p><h3 class="serif text-xl mt-1">${h(c.name)}</h3></div><b class="gold">${h(c.uploaded_count)}/${h(c.target_slots)}</b></div><div class="h-1.5 mt-5 bg-white/10 rounded-full"><div class="h-full bg-[#d6b36a] rounded-full" style="width:${h(Math.min(100, (c.uploaded_count / c.target_slots) * 100))}%"></div></div></button>`).join("")}</div>`;
}
window.openCategory = async (id) => {
  const d = await api(`/api/admin/categories/${id}/slots`),
    c = d.category,
    m = $("#adminModal");
  const occupied = new Map(d.products.map((p) => [p.slot_number, p]));
  m.innerHTML = `<div class="modal glass p-6"><div class="flex items-center mb-5"><div><p class="text-xs gold">${h(c.main_group)}</p><h2 class="serif text-3xl">${h(c.name)} slots</h2></div><button onclick="closeAdminModal()" class="ml-auto text-2xl">×</button></div><div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">${Array.from(
    { length: c.target_slots },
    (_, i) => {
      const p = occupied.get(i + 1);
      return p
        ? `<article class="rounded-xl overflow-hidden border border-white/10"><img src="${safeImage(p.image_url, "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=700&q=80")}" class="h-28 w-full object-cover"><div class="p-2"><p class="text-[10px] gold">SLOT ${h(p.slot_number)}</p><p class="text-xs truncate">${h(p.design_name)}</p><div class="flex gap-1 mt-2"><button class="text-xs border border-white/10 rounded px-2" onclick="stock(${Number(p.id)},${Number(p.stock_quantity) - 1})">−</button><span class="text-xs self-center">${h(p.stock_quantity)}</span><button class="text-xs border border-white/10 rounded px-2" onclick="stock(${Number(p.id)},${Number(p.stock_quantity) + 1})">+</button><button class="text-xs ml-auto" onclick="editProduct(${Number(p.id)})">Edit</button></div></div></article>`
        : `<button onclick="uploadSlot(${Number(id)},${i + 1})" class="h-44 rounded-xl border border-dashed border-[#d6b36a]/30 text-[#d6b36a]"><b class="text-2xl">+</b><p class="text-xs mt-1">Slot ${i + 1}</p></button>`;
    },
  ).join("")}</div></div>`;
  m.classList.add("open");
};
window.closeAdminModal = () => $("#adminModal").classList.remove("open");
window.uploadSlot = (categoryId, slot) => {
  const m = $("#adminModal");
  m.innerHTML = `<div class="modal glass p-6 sm:p-8 w-[min(720px,96vw)]"><button onclick="closeAdminModal()" class="float-right text-xl">×</button><p class="text-xs gold">NEW DESIGN · SLOT ${Number(slot)}</p><h2 class="serif text-3xl mb-5">Upload design</h2><form id="productForm" class="grid sm:grid-cols-2 gap-3"><input class="input" name="design_name" placeholder="Design name" required><input class="input" type="file" name="photo" accept="image/jpeg,image/png,image/webp,video/mp4" required><select class="input" name="purity"><option>22K</option><option>18K</option><option>24K</option><option>SILVER</option></select><select class="input" name="making_charge_type"><option>PERCENTAGE</option><option>PER_GRAM</option></select><input class="input" name="net_weight_grams" type="number" step=".01" placeholder="Net weight (g)" required><input class="input" name="gross_weight_grams" type="number" step=".01" placeholder="Gross weight (g)" required><input class="input" name="making_charge_value" type="number" step=".01" placeholder="Making charge (%, or ₹/g)" required><input class="input" name="stone_charges" type="number" value="0" placeholder="Stone charges"><input class="input" name="stock_quantity" type="number" value="1" placeholder="Stock quantity"><input class="input" name="estimated_making_days" type="number" value="7" placeholder="Making days"><button class="btn-gold sm:col-span-2 mt-2">Publish design</button></form></div>`;
  m.classList.add("open");
  $("#productForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    fd.set("category_id", categoryId);
    fd.set("slot_number", slot);
    try {
      await api("/api/admin/products", { method: "POST", body: fd });
      closeAdminModal();
      slots();
    } catch (x) {
      alert(x.message);
    }
  };
};
window.stock = async (id, value) => {
  if (value < 0) return;
  try {
    await api("/api/admin/products/" + id, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stock_quantity: Math.max(0, value) }),
    });
    closeAdminModal();
    slots();
  } catch (e) {
    alert(e.message);
  }
};
window.editProduct = async (id) => {
  const p = await api("/api/products/" + id),
    m = $("#adminModal");
  m.innerHTML = `<div class="modal glass p-6 w-[min(680px,96vw)]"><button onclick="closeAdminModal()" class="float-right text-xl">×</button><h2 class="serif text-3xl mb-5">Edit design</h2><form id="editForm" class="grid sm:grid-cols-2 gap-3"><input class="input" name="design_name" value="${h(p.design_name)}"><select class="input" name="purity"><option ${p.purity === "22K" ? "selected" : ""}>22K</option><option ${p.purity === "18K" ? "selected" : ""}>18K</option><option ${p.purity === "24K" ? "selected" : ""}>24K</option><option ${p.purity === "SILVER" ? "selected" : ""}>SILVER</option></select><input class="input" name="net_weight_grams" type="number" step=".01" value="${h(p.net_weight_grams)}"><input class="input" name="gross_weight_grams" type="number" step=".01" value="${h(p.gross_weight_grams)}"><input class="input" name="making_charge_value" type="number" step=".01" value="${h(p.making_charge_value)}"><input class="input" name="stone_charges" type="number" value="${h(p.stone_charges)}"><input class="input" name="stock_quantity" type="number" value="${h(p.stock_quantity)}"><input class="input" name="estimated_making_days" type="number" value="${h(p.estimated_making_days)}"><input class="input" type="file" name="photo" accept="image/jpeg,image/png,image/webp,video/mp4"><div class="flex gap-2 sm:col-span-2"><button class="btn-gold flex-1">Save changes</button><button type="button" class="btn-outline" onclick="deleteProduct(${Number(p.id)})">Delete</button></div></form></div>`;
  $("#editForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    fd.set("making_charge_type", p.making_charge_type);
    try {
      await api("/api/admin/products/" + id, { method: "PUT", body: fd });
      closeAdminModal();
      slots();
    } catch (x) {
      alert(x.message);
    }
  };
};
window.deleteProduct = async (id) => {
  if (confirm("Delete this design?")) {
    await api("/api/admin/products/" + id, { method: "DELETE" });
    closeAdminModal();
    slots();
  }
};
async function bookings() {
  const rows = await api("/api/admin/bookings");
  $("#adminMain").innerHTML =
    `<div class="overflow-auto glass rounded-2xl"><table class="w-full text-sm min-w-[1050px]"><thead class="text-left text-xs text-[#98a69d]"><tr><th class="p-4">Customer</th><th>Design</th><th>Value</th><th>Workshop stage</th><th>Karigar / Gold</th><th>Actions</th></tr></thead><tbody>${
      rows
        .map((b) => {
          const id = Number(b.id);
          const phone = String(b.phone || "").replace(/\D/g, "");
          const message = encodeURIComponent(
            `Hello ${b.customer_name}, regarding booking ${b.booking_code}`,
          );
          return `<tr class="border-t border-white/5"><td class="p-4"><b>${h(b.customer_name)}</b><p class="text-xs text-[#93a096]">${h(b.email)}<br>${h(b.phone || "")}</p></td><td><div class="flex items-center gap-2"><img src="${safeImage(b.image_url || b.custom_image_url, "https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=100&q=80")}" class="w-12 h-12 object-cover rounded"><div><p>${h(b.design_name || "Custom design")}</p><p class="text-xs gold">${h(b.booking_code)}</p></div></div></td><td>${h(fmt(b.estimated_total_price))}<p class="text-xs text-[#93a096]">Locked ₹${h(Number(b.locked_rate_per_10g).toLocaleString("en-IN"))}/10g</p></td><td><select data-booking-status="${id}" class="input !py-2">${["PENDING", "CONFIRMED", "IN_CASTING", "STONE_SETTING", "POLISHING_HALLMARK", "READY_FOR_PICKUP", "COMPLETED", "CANCELLED"].map((s) => `<option ${b.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></td><td><input id="kar-${id}" class="input !py-2 mb-1" value="${h(b.karigar_assigned || "")}" placeholder="Karigar"><input id="gold-${id}" class="input !py-2" type="number" value="${h(b.raw_gold_issued_grams || "")}" placeholder="Gold grams"></td><td><button class="btn-outline !py-2" onclick="saveBooking(${id})">Save</button><a class="block text-xs gold mt-2" target="_blank" rel="noopener noreferrer" href="https://wa.me/${h(phone)}?text=${h(message)}">WhatsApp →</a></td></tr>`;
        })
        .join("") ||
      '<tr><td colspan="6" class="p-8 text-center text-[#89978f]">No customer bookings.</td></tr>'
    }</tbody></table></div>`;
}
window.saveBooking = async (id) => {
  const status = document.querySelector(
    `[data-booking-status="${Number(id)}"]`,
  )?.value;
  try {
    await api("/api/admin/bookings/" + id, {
      method: "PUT",
      body: JSON.stringify({
        status: status || "PENDING",
        karigar_assigned: $("#kar-" + id)?.value,
        raw_gold_issued_grams: $("#gold-" + id)?.value,
      }),
    });
    bookings();
  } catch (e) {
    alert(e.message);
  }
};
async function customers() {
  const rows = await api("/api/admin/customers");
  $("#adminMain").innerHTML =
    `<div class="flex mb-4"><input id="customerSearch" class="input max-w-sm" placeholder="Search customer, email or phone"><button class="btn-gold ml-2" onclick="showSection('broadcast')">Compose offer</button></div><div class="overflow-auto glass rounded-2xl"><table class="w-full text-sm"><thead class="text-left text-xs text-[#98a69d]"><tr><th class="p-4">Customer</th><th>Phone</th><th>Joined</th><th>Bookings</th></tr></thead><tbody id="customerRows">${rows.map((c) => `<tr class="customer-row border-t border-white/5" data-search="${h(`${c.customer_name} ${c.email} ${c.phone || ""}`.toLowerCase())}"><td class="p-4"><b>${h(c.customer_name)}</b><p class="text-xs text-[#93a096]">${h(c.email)}</p></td><td>${h(c.phone || "—")}</td><td>${h(new Date(c.created_at).toLocaleDateString("en-IN"))}</td><td><b class="gold">${h(c.total_bookings)}</b></td></tr>`).join("")}</tbody></table></div>`;
  $("#customerSearch").oninput = (e) =>
    $$(".customer-row").forEach((r) =>
      r.classList.toggle(
        "hidden",
        !r.dataset.search.includes(e.target.value.toLowerCase()),
      ),
    );
}
function broadcast() {
  $("#adminMain").innerHTML =
    `<div class="glass rounded-2xl p-6 max-w-3xl"><p class="text-xs gold tracking-widest">NEWSLETTER</p><h2 class="serif text-3xl mb-5">Send an offer to every customer</h2><form id="broadcastForm" class="space-y-4"><input class="input" name="subject" placeholder="Subject: New bridal collection launched" required><textarea class="input" name="message" rows="8" placeholder="Write your offer or announce new arrivals..." required></textarea><input class="input" type="file" name="attachments" multiple><button class="btn-gold">Send broadcast</button></form><p id="broadcastResult" class="mt-4 text-green-300"></p></div>`;
  $("#broadcastForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const d = await api("/api/admin/email-broadcast", {
        method: "POST",
        body: fd,
      });
      $("#broadcastResult").textContent =
        `Sent to ${d.recipientCount} customers${d.mock ? " (mock console mode)" : ""}.`;
    } catch (x) {
      alert(x.message);
    }
  };
}
async function settings() {
  settingsData = await api("/api/settings");
  const r = settingsData.rates,
    s = settingsData.shop;
  $("#adminMain").innerHTML =
    `<div class="grid lg:grid-cols-2 gap-5"><form id="rateForm" class="glass rounded-2xl p-6"><h2 class="serif text-2xl mb-5">Live metal rates</h2><div class="grid grid-cols-2 gap-3"><label>24K / 10g<input class="input mt-1" name="rate_24k_per_10g" type="number" value="${h(r.rate_24k_per_10g)}"></label><label>22K / 10g<input class="input mt-1" name="rate_22k_per_10g" type="number" value="${h(r.rate_22k_per_10g)}"></label><label>18K / 10g<input class="input mt-1" name="rate_18k_per_10g" type="number" value="${h(r.rate_18k_per_10g)}"></label><label>Silver / 10g<input class="input mt-1" name="silver_per_10g" type="number" value="${h(r.silver_per_10g)}"></label><label>GST %<input class="input mt-1" name="gst_percentage" type="number" step=".1" value="${h(r.gst_percentage)}"></label></div><button type="button" id="fetchLiveRates" class="btn-outline mt-3 w-full">Fetch Live Market Reference Rate</button><p id="marketRateMessage" class="mt-2 text-xs text-[#97a49d]"></p><button class="btn-gold mt-5 w-full">Publish live rates</button></form><form id="profileForm" class="glass rounded-2xl p-6"><h2 class="serif text-2xl mb-5">Showroom profile</h2><div class="grid sm:grid-cols-2 gap-3"><input class="input" name="shop_name" value="${h(s.shop_name)}" placeholder="Shop name"><input class="input" name="phone" value="${h(s.phone || "")}" placeholder="Phone"><input class="input" name="whatsapp_number" value="${h(s.whatsapp_number || "")}" placeholder="WhatsApp number"><input class="input" name="support_email" value="${h(s.support_email || "")}" placeholder="Support email"><input class="input sm:col-span-2" name="address" value="${h(s.address || "")}" placeholder="Address"><input class="input sm:col-span-2" name="google_maps_link" value="${h(s.google_maps_link || "")}" placeholder="Google Maps link"><input class="input sm:col-span-2" name="timings" value="${h(s.timings || "")}" placeholder="Opening timings"></div><button class="btn-gold mt-5 w-full">Save showroom profile</button></form></div>`;
  $("#fetchLiveRates").onclick = async () => {
    const button = $("#fetchLiveRates");
    const message = $("#marketRateMessage");
    button.disabled = true;
    message.textContent = "Fetching reference rates…";
    try {
      const current = await api("/api/admin/fetch-live-rates");
      for (const key of [
        "rate_24k_per_10g",
        "rate_22k_per_10g",
        "rate_18k_per_10g",
        "silver_per_10g",
      ]) {
        $("#rateForm").elements.namedItem(key).value = current[key];
      }
      message.textContent =
        "Reference rates loaded. Adjust for local Pune/Maharashtra bullion spreads before publishing.";
    } catch (error) {
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
  $("#rateForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("/api/admin/rates", {
        method: "PUT",
        body: JSON.stringify(Object.fromEntries(new FormData(e.target))),
      });
      alert("Live rates updated");
      init();
    } catch (x) {
      alert(x.message);
    }
  };
  $("#profileForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify(Object.fromEntries(new FormData(e.target))),
      });
      alert("Showroom profile updated");
      init();
    } catch (x) {
      alert(x.message);
    }
  };
}
$("#adminLogout").addEventListener("click", () => {
  localStorage.removeItem("aurelia_token");
  localStorage.removeItem("aurelia_user");
  location.replace("/index.html");
});
init().catch((e) => alert(e.message));
