(async () => {
  let mode = "login";
  try {
    const s = await fetch("/api/settings").then((r) => r.json());
    document.getElementById("authShopName").textContent =
      s.shop?.shop_name || "Shree Radhika Jewellery";
  } catch {}
  const $ = (id) => document.getElementById(id);
  function setMode(next) {
    mode = next;
    $("loginTab").classList.toggle("active", mode === "login");
    $("registerTab").classList.toggle("active", mode === "register");
    $("nameField").classList.toggle("hidden", mode === "login");
    $("phoneField").classList.toggle("hidden", mode === "login");
    $("authTitle").textContent =
      mode === "login" ? "Welcome back" : "Create your account";
    $("authSubtitle").textContent =
      mode === "login"
        ? "Enter your details to enter the showroom."
        : "Create a private customer profile.";
    $("authSubmit").textContent =
      mode === "login" ? "Enter showroom" : "Create account";
  }
  $("loginTab").onclick = () => setMode("login");
  $("registerTab").onclick = () => setMode("register");
  $("authForm").onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    $("authError").textContent = "";
    try {
      const r = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error || "Unable to continue");
      localStorage.setItem("aurelia_token", result.token);
      localStorage.setItem("aurelia_user", JSON.stringify(result.user));
      location.href =
        result.user.role === "ADMIN"
          ? "/admin-dashboard.html"
          : "/customer-dashboard.html";
    } catch (error) {
      $("authError").textContent = error.message;
    }
  };
})();
