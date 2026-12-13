const token = localStorage.getItem("aurelia_token"),
  user = JSON.parse(localStorage.getItem("aurelia_user") || "null");
if (!token || !user || user.role !== "CUSTOMER") {
  location.href = "/index.html";
}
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
const fmt = (n) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n || 0);
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const h = window.escapeHTML;
const safeImage = (value, fallback) =>
  h(window.safeImageUrl(value) || fallback);
let products = [],
  settings = {},
  selectedGroup = "All";
const groups = [
  "All",
  "Rings",
  "Necklaces & Mangalsutra",
  "Bridal",
  "Earrings",
  "Bangles",
  "Nose & Head",
  "Anklets",
  "Men's",
  "Bullion",
];
async function init() {
  const data = await api("/api/settings");
  settings = data;
  $("#shopName").textContent = data.shop.shop_name;
  $("#profileBtn").textContent = user.customer_name[0].toUpperCase();
  const r = data.rates;
  $("#ticker").innerHTML =
    `<span class="ticker-item gold">24K <b>₹${h(r.rate_24k_per_10g.toLocaleString("en-IN"))}</b>/10g</span><span class="ticker-item gold">22K <b>₹${h(r.rate_22k_per_10g.toLocaleString("en-IN"))}</b>/10g</span><span class="ticker-item gold">18K <b>₹${h(r.rate_18k_per_10g.toLocaleString("en-IN"))}</b>/10g</span><span class="ticker-item gold">Silver <b>₹${h(r.silver_per_10g.toLocaleString("en-IN"))}</b>/10g</span>`;
  $("#groupTabs").innerHTML = groups
    .map(
      (g) =>
        `<button class="pill ${g === "All" ? "active" : ""}" data-group="${h(g)}">${h(g === "All" ? "All Jewellery" : g)}</button>`,
    )
    .join("");
  $("#groupTabs").onclick = (e) => {
    const b = e.target.closest("[data-group]");
    if (!b) return;
    selectedGroup = b.dataset.group;
    $$("[data-group]").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    loadProducts();
  };
  [
    "maxBudget",
    "minWeight",
    "maxWeight",
    "purityFilter",
    "availabilityFilter",
  ].forEach(
    (id) =>
      ($("#" + id).oninput =
        id === "purityFilter" || id === "availabilityFilter"
          ? loadProducts
          : loadProducts),
  );
  await loadProducts();
}
async function loadProducts() {
  const p = new URLSearchParams();
  if ($("#maxBudget").value) p.set("maxBudget", $("#maxBudget").value);
  if ($("#minWeight").value) p.set("minWeight", $("#minWeight").value);
  if ($("#maxWeight").value) p.set("maxWeight", $("#maxWeight").value);
  if ($("#purityFilter").value) p.set("purity", $("#purityFilter").value);
  if ($("#availabilityFilter").value)
    p.set("availability", $("#availabilityFilter").value);
  products = await api("/api/products?" + p);
  let filtered = products;
  if (selectedGroup !== "All") {
    const map = {
      Rings: "Rings & Finger Jewellery",
      "Necklaces & Mangalsutra": "Chains & Necklaces",
      Bridal: "Bridal & Heritage",
      Earrings: "Earrings",
      Bangles: "Bangles & Bracelets",
      "Nose & Head": "Nose & Head Ornaments",
      Anklets: "Anklets & Foot Jewellery",
      "Men's": "Men's Collection",
      Bullion: "Bullion & Investment",
    };
    filtered = products.filter(
      (p) =>
        p.main_group === map[selectedGroup] ||
        p.category_name?.toLowerCase().includes(selectedGroup.toLowerCase()) ||
        (selectedGroup === "Necklaces & Mangalsutra" &&
          ["Mangalsutra", "Chains & Necklaces"].includes(p.main_group)),
    );
  }
  $("#productCount").textContent = `${filtered.length} exquisite designs`;
  $("#productGrid").innerHTML = filtered.length
    ? filtered.map(card).join("")
    : `<div class="col-span-full text-center py-20 text-[#89978f]">No designs match these filters.</div>`;
}
function card(p) {
  return `<article class="card cursor-pointer" onclick='openProduct(${Number(p.id)})'>
    <div class="relative h-64 overflow-hidden"><img src="${safeImage(p.image_url, "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=700&q=80")}" class="w-full h-full object-cover">
    <span class="absolute top-3 left-3 text-[10px] px-2 py-1 rounded-full ${p.stock_quantity > 0 ? "badge-in" : "badge-order"}">${p.stock_quantity > 0 ? "● In Stock at Showroom" : `● Made to Order · ${h(p.estimated_making_days)} days`}</span></div>
    <div class="p-4"><p class="text-[10px] text-[#d6b36a] tracking-widest">${h(p.category_name || "")} · ${h(p.purity)}</p><h3 class="serif text-xl mt-1">${h(p.design_name)}</h3><div class="flex items-end justify-between mt-4"><div><p class="text-xs text-[#8e9b93]">${h(p.net_weight_grams)}g · Hallmarked</p><p class="text-lg font-bold mt-1">${h(fmt(p.price.finalPrice))}</p></div><button class="w-9 h-9 rounded-full border border-[#d6b36a]/30 text-[#d6b36a]">♡</button></div></div>
  </article>`;
}
async function openProduct(id) {
  const p = await api("/api/products/" + id);
  const m = $("#productModal");
  m.innerHTML = `<div class="modal glass"><div class="grid md:grid-cols-2"><img src="${safeImage(p.image_url, "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=700&q=80")}" class="w-full h-80 md:h-[520px] object-cover"><div class="p-6 md:p-8">
  <button onclick="closeModal('productModal')" class="float-right text-xl">×</button><p class="text-[#d6b36a] text-xs tracking-widest">${h(p.category_name)} · BIS 916 HALLMARK</p><h2 class="serif text-3xl mt-2">${h(p.design_name)}</h2><p class="text-[#9ca69f] mt-2">${h(p.purity)} · Net ${h(p.net_weight_grams)}g · Gross ${h(p.gross_weight_grams)}g</p>
  <div class="mt-7 border-t border-white/10"><div class="flex justify-between py-3 text-sm"><span>Metal value</span><b>${h(fmt(p.price.metalValue))}</b></div><div class="flex justify-between py-3 text-sm"><span>Making charges</span><b>${h(fmt(p.price.makingCharge))}</b></div><div class="flex justify-between py-3 text-sm"><span>Stone charges</span><b>${h(fmt(p.price.stoneCharges))}</b></div><div class="flex justify-between py-3 text-sm"><span>GST</span><b>${h(fmt(p.price.gstAmount))}</b></div><div class="flex justify-between py-4 border-t border-[#d6b36a]/20 text-xl"><span>Estimated value</span><b class="gold">${h(fmt(p.price.finalPrice))}</b></div></div>
  <button id="wishDetail" class="btn-outline w-full mb-2" onclick="toggleWishlist(${Number(p.id)})">♡ Add to wishlist</button><button class="btn-gold w-full" onclick="openBooking(${Number(p.id)})">${p.stock_quantity > 0 ? "Book showroom visit" : "Customise & place order"}</button></div></div></div>`;
  m.classList.add("open");
}
window.closeModal = (id) => $("#" + id).classList.remove("open");
window.openProduct = openProduct;
async function toggleWishlist(id) {
  try {
    await api("/api/wishlist/" + id, { method: "POST" });
    alert("Saved to your wishlist");
  } catch (e) {
    alert(e.message);
  }
}
window.toggleWishlist = toggleWishlist;
window.openBooking = async (id) => {
  closeModal("productModal");
  const p = await api("/api/products/" + id),
    m = $("#bookingModal");
  m.innerHTML = `<div class="modal glass p-6 sm:p-8"><button onclick="closeModal('bookingModal')" class="float-right text-xl">×</button><p class="text-[#d6b36a] text-xs tracking-widest">PRIVATE APPOINTMENT</p><h2 class="serif text-3xl mt-2">Book ${h(p.design_name)}</h2><form id="bookingForm" class="grid sm:grid-cols-2 gap-4 mt-6"><select id="bookingType" class="input"><option value="${p.stock_quantity > 0 ? "IN_STOCK_VISIT" : "MADE_TO_ORDER"}">${p.stock_quantity > 0 ? "In-Stock Showroom Visit" : "Made-to-Order"}</option></select><input id="preferredDate" type="date" class="input" required><textarea id="bookingNotes" class="input sm:col-span-2" rows="4" placeholder="Ring size, engraving, design preferences or visit notes"></textarea><label class="text-xs text-[#9ca69f] sm:col-span-2">Optional custom design photo<input id="customDesignImage" class="input mt-1" type="file" accept="image/jpeg,image/png,image/webp,video/mp4"></label><button class="btn-gold sm:col-span-2">Confirm booking</button></form></div>`;
  m.classList.add("open");
  $("#bookingForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    fd.set("product_id", id);
    fd.set(
      "booking_type",
      p.stock_quantity > 0 ? "IN_STOCK_VISIT" : "MADE_TO_ORDER",
    );
    fd.set("preferred_date", $("#preferredDate").value);
    fd.set("size_or_notes", $("#bookingNotes").value);
    if ($("#customDesignImage").files[0]) {
      fd.set("custom_image", $("#customDesignImage").files[0]);
    }
    try {
      await api("/api/bookings", { method: "POST", body: fd });
      closeModal("bookingModal");
      showTab("bookings");
      alert("Booking confirmed");
    } catch (x) {
      alert(x.message);
    }
  };
};
async function showTab(tab) {
  $$(".nav-tab").forEach((x) =>
    x.classList.toggle("active", x.dataset.tab === tab),
  );
  $("#showroomView").classList.toggle("hidden", tab != "showroom");
  $("#bookingsView").classList.toggle("hidden", tab != "bookings");
  $("#wishlistView").classList.toggle("hidden", tab != "wishlist");
  if (tab === "bookings") loadBookings();
  if (tab === "wishlist") loadWishlist();
}
$$(".nav-tab").forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
async function loadBookings() {
  const rows = await api("/api/bookings/my"),
    stages = [
      "PENDING",
      "CONFIRMED",
      "IN_CASTING",
      "STONE_SETTING",
      "POLISHING_HALLMARK",
      "READY_FOR_PICKUP",
    ];
  $("#bookingsView").innerHTML =
    `<h2 class="serif text-3xl mb-5">My workshop journey</h2>${
      rows.length
        ? rows
            .map((b) => {
              let index = stages.indexOf(b.status);
              if (index < 0) index = 0;
              return `<div class="glass rounded-2xl p-5 mb-4"><div class="flex gap-4"><img src="${safeImage(b.image_url || b.custom_image_url, "https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=300&q=80")}" class="w-24 h-24 object-cover rounded-xl"><div><p class="text-xs gold">${h(b.booking_code)}</p><h3 class="serif text-xl">${h(b.design_name || "Custom Design")}</h3><p class="text-sm text-[#9ca69f] mt-1">${h(fmt(b.estimated_total_price))} · ${h(String(b.status).replaceAll("_", " "))}</p></div></div><div class="stepper mt-7">${["Pending", "Confirmed", "Casting", "Stone Setting", "Polish & Hallmark", "Ready"].map((s, i) => `<div class="step ${i <= index ? "done" : ""}"><div class="step-dot"></div>${s}</div>`).join("")}</div></div>`;
            })
            .join("")
        : `<div class="text-center py-24 text-[#93a097]">No bookings yet. Your jewellery journey starts in the showroom.</div>`
    }`;
}
async function loadWishlist() {
  const rows = await api("/api/wishlist");
  $("#wishlistGrid").innerHTML = rows.length
    ? rows.map(card).join("")
    : `<p class="text-[#93a097]">No saved designs yet.</p>`;
}
$("#exchangeBtn").onclick = () => {
  const m = $("#exchangeModal");
  m.innerHTML = `<div class="modal glass p-6 sm:p-8 w-[min(620px,96vw)]"><button onclick="closeModal('exchangeModal')" class="float-right text-xl">×</button><p class="text-[#d6b36a] text-xs tracking-widest">OLD GOLD EXCHANGE</p><h2 class="serif text-3xl mt-2">Know your gold value</h2><div class="grid sm:grid-cols-2 gap-4 mt-6"><input id="oldWeight" class="input" type="number" placeholder="Weight in grams"><select id="oldPurity" class="input"><option value="24K">24K</option><option value="22K">22K</option><option value="18K">18K</option></select></div><button class="btn-gold mt-4" onclick="calculateExchange()">Calculate value</button><p id="exchangeResult" class="serif text-3xl gold mt-6"></p></div>`;
  m.classList.add("open");
};
window.calculateExchange = () => {
  const w = Number($("#oldWeight").value),
    p = $("#oldPurity").value;
  if (!w) return;
  const r = settings.rates,
    rate =
      p === "24K"
        ? r.rate_24k_per_10g
        : p === "22K"
          ? r.rate_22k_per_10g
          : r.rate_18k_per_10g;
  $("#exchangeResult").textContent = fmt((w / 10) * rate);
};
$("#profileBtn").onclick = () => {
  if (confirm("Sign out of Shree Radhika Jewellery?")) {
    localStorage.clear();
    location.href = "/index.html";
  }
};
init().catch((e) => alert(e.message));
