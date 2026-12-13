(() => {
  const token = localStorage.getItem("aurelia_token");
  const chatForm = document.getElementById("chatForm");
  const chatInput = document.getElementById("chatInput");
  const chatBody = document.getElementById("chatBody");

  const formatPrice = (price) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(Number(price) || 0);

  function scrollToLatestMessage() {
    chatBody.scrollTop = chatBody.scrollHeight;
  }

  function appendTextBubble(text, type = "bot") {
    const bubble = document.createElement("div");
    bubble.className = `chat-msg ${type}`;
    bubble.textContent = text;
    chatBody.appendChild(bubble);
    return bubble;
  }

  function appendProductCard(container, product) {
    const card = document.createElement("article");
    card.className =
      "overflow-hidden rounded-xl border border-white/10 bg-black/20";

    const image = document.createElement("img");
    image.className = "h-28 w-full object-cover";
    image.src =
      window.safeImageUrl(product.image_url) ||
      "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=400&q=80";
    image.alt = product.design_name || "Jewellery design";
    image.loading = "lazy";
    card.appendChild(image);

    const details = document.createElement("div");
    details.className = "space-y-1 p-2";

    const name = document.createElement("p");
    name.className = "text-xs font-semibold";
    name.textContent = product.design_name;
    details.appendChild(name);

    const code = document.createElement("p");
    code.className = "text-[10px] text-[#9ca69f]";
    code.textContent = product.design_code;
    details.appendChild(code);

    const specs = document.createElement("p");
    specs.className = "text-[10px] text-[#c5cec7]";
    specs.textContent = `${product.net_weight_grams}g · ${product.purity}`;
    details.appendChild(specs);

    const price = document.createElement("p");
    price.className = "text-sm font-bold gold";
    price.textContent = formatPrice(product.finalPrice);
    details.appendChild(price);

    const stock = document.createElement("span");
    const inStock = Number(product.stock_quantity) > 0;
    stock.className = `inline-flex rounded-full px-2 py-1 text-[9px] ${
      inStock ? "badge-in" : "badge-order"
    }`;
    stock.textContent = inStock
      ? "In Stock"
      : `Made to Order · ${product.estimated_making_days} days`;
    details.appendChild(stock);

    const bookButton = document.createElement("button");
    bookButton.type = "button";
    bookButton.className = "btn-gold mt-2 w-full !px-2 !py-2 text-xs";
    bookButton.textContent = "View & Book";
    bookButton.addEventListener("click", () => {
      if (typeof window.openBooking === "function") {
        window.openBooking(product.id);
      }
    });
    details.appendChild(bookButton);

    card.appendChild(details);
    container.appendChild(card);
  }

  function appendFallbackContact(container, contact) {
    const phone = String(contact?.whatsappNumber || "").replace(/\D/g, "");
    if (!phone) return;

    const link = document.createElement("a");
    link.className =
      "mt-3 inline-flex items-center rounded-full border border-green-400/30 px-3 py-2 text-xs text-green-200";
    link.href = `https://wa.me/${phone}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Chat with us on WhatsApp";
    container.appendChild(link);
  }

  function renderAssistantResponse(data) {
    const bubble = appendTextBubble(data.reply || "How can I help you today?");

    if (Array.isArray(data.matchedProducts) && data.matchedProducts.length) {
      const products = document.createElement("div");
      products.className = "mt-3 grid grid-cols-2 gap-2";
      data.matchedProducts.forEach((product) =>
        appendProductCard(products, product),
      );
      bubble.appendChild(products);
    }

    if (data.fallbackContact) {
      appendFallbackContact(bubble, data.fallbackContact);
    }
  }

  document.getElementById("aiFab").addEventListener("click", () => {
    document.getElementById("aiPanel").classList.add("open");
  });
  document.getElementById("closeAi").addEventListener("click", () => {
    document.getElementById("aiPanel").classList.remove("open");
  });

  chatForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = chatInput.value.trim();
    if (!message) return;

    appendTextBubble(message, "user");
    chatInput.value = "";
    const loading = appendTextBubble("One moment while I check the showroom…");
    scrollToLatestMessage();

    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "The assistant could not respond.");
      }
      loading.remove();
      renderAssistantResponse(data);
    } catch {
      loading.remove();
      appendTextBubble(
        "Sorry, I couldn’t reach the assistant just now. Please try again or contact the showroom.",
      );
    }

    scrollToLatestMessage();
  });
})();
