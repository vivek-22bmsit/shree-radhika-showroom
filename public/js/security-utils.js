(() => {
  const entities = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };

  window.escapeHTML = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (character) => entities[character]);

  window.safeImageUrl = (value) => {
    if (!value) return "";
    try {
      const url = new URL(String(value), window.location.origin);
      if (
        url.protocol === "https:" ||
        (url.protocol === "http:" && url.origin === window.location.origin)
      ) {
        return url.href;
      }
    } catch {
      return "";
    }
    return "";
  };
})();
