(() => {
  const KEY = "starmaster_anon_cart";

  function readCart() {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      return parsed;
    } catch {
      return {};
    }
  }

  function writeCart(cart) {
    sessionStorage.setItem(KEY, JSON.stringify(cart));
    syncUi(cart);
  }

  function count(cart) {
    return Object.values(cart).reduce((sum, n) => sum + (Number(n) || 0), 0);
  }

  function syncUi(cart = readCart()) {
    const total = count(cart);
    const badge = document.getElementById("cart-badge");
    if (badge) {
      if (total > 0) {
        badge.hidden = false;
        badge.textContent = String(total);
      } else {
        badge.hidden = true;
        badge.textContent = "";
      }
    }

    const json = JSON.stringify(cart);
    document.querySelectorAll(".anon-cart-field").forEach((el) => {
      el.value = json;
    });
  }

  function add(slug) {
    const cart = readCart();
    cart[slug] = Math.min(99, (Number(cart[slug]) || 0) + 1);
    writeCart(cart);
    const msg = document.getElementById("add-to-cart-msg");
    if (msg) msg.textContent = "Item added to cart";
  }

  function remove(slug) {
    const cart = readCart();
    delete cart[slug];
    writeCart(cart);
    // Re-render order page if present.
    const form = document.getElementById("anon-order-form");
    if (form) {
      form.requestSubmit?.();
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    }
  }

  document.addEventListener("click", (event) => {
    const addBtn = event.target.closest?.("[data-anon-add]");
    if (addBtn) {
      const slug = addBtn.getAttribute("data-product-slug");
      if (slug) add(slug);
      return;
    }

    const removeBtn = event.target.closest?.("[data-anon-remove]");
    if (removeBtn) {
      const slug = removeBtn.getAttribute("data-anon-remove");
      if (slug) remove(slug);
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => syncUi());
  } else {
    syncUi();
  }
})();
