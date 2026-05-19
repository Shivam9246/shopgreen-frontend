// ============================================================
//  ShopGreen — script.js (Full Stack Version)
//  - Products loaded from backend API
//  - User Auth (Login / Register)
//  - Razorpay Payment Integration
//  - My Orders link
// ============================================================

const API_BASE = "https://shopgreen-backend.onrender.com";

// ===== AUTH HELPERS =====
const getToken = () => localStorage.getItem("shopgreen_token");
const getUser  = () => JSON.parse(localStorage.getItem("shopgreen_user") || "null");
const isLoggedIn = () => !!getToken();

// ===== STATE =====
let products       = [];
let cart           = [];
let activeCategory = "All";


// ============================================================
//  1. FETCH PRODUCTS FROM BACKEND
// ============================================================
async function loadProducts() {
  try {
    const res  = await fetch(`${API_BASE}/products`);
    const data = await res.json();
    if (data.success) {
      products = data.products.map(p => ({
        id:       p._id,
        name:     p.name,
        category: p.category,
        price:    p.price,
        emoji:    p.image,
        badge:    p.badge ? p.badge.toLowerCase() : null,
      }));
      renderProducts();
    }
  } catch (err) {
    console.error("Failed to load products:", err);
    showToast("⚠️ Could not load products. Is the server running?");
  }
}


// ============================================================
//  2. RENDER PRODUCTS
// ============================================================
function renderProducts() {
  const grid       = document.getElementById("productsGrid");
  const noResults  = document.getElementById("noResults");
  const searchTerm = document.getElementById("searchInput").value.toLowerCase();

  const filtered = products.filter(product => {
    const matchesSearch   = product.name.toLowerCase().includes(searchTerm);
    const matchesCategory = activeCategory === "All" || product.category === activeCategory;
    return matchesSearch && matchesCategory;
  });

  if (filtered.length === 0) {
    grid.innerHTML = "";
    noResults.style.display = "block";
    return;
  }
  noResults.style.display = "none";

  grid.innerHTML = filtered.map(product => `
    <div class="product-card">
      <div class="product-image">${product.emoji}</div>
      <div class="product-info">
        ${product.badge
          ? `<span class="product-badge badge-${product.badge}">${product.badge}</span>`
          : ""}
        <div class="product-name">${product.name}</div>
        <div class="product-category">${product.category}</div>
        <div class="product-footer">
          <span class="product-price">$${product.price}</span>
          <button class="add-to-cart-btn" onclick="addToCart('${product.id}')" title="Add to cart">+</button>
        </div>
      </div>
    </div>
  `).join("");
}


// ============================================================
//  3. SEARCH & CATEGORY FILTER
// ============================================================
function filterProducts() { renderProducts(); }

function setCategory(category, buttonElement) {
  activeCategory = category;
  document.querySelectorAll(".filter-btn").forEach(btn => btn.classList.remove("active"));
  buttonElement.classList.add("active");
  renderProducts();
}


// ============================================================
//  4. CART
// ============================================================
function addToCart(productId) {
  const product      = products.find(p => p.id === productId);
  const existingItem = cart.find(item => item.id === productId);

  if (existingItem) {
    existingItem.qty += 1;
  } else {
    cart.push({ ...product, qty: 1 });
  }

  updateCartUI();
  showToast(`${product.emoji} "${product.name}" added to cart!`);
}

function changeQty(productId, delta) {
  const item = cart.find(i => i.id === productId);
  if (!item) return;
  item.qty += delta;
  if (item.qty <= 0) { removeFromCart(productId); return; }
  updateCartUI();
}

function removeFromCart(productId) {
  cart = cart.filter(item => item.id !== productId);
  updateCartUI();
}

function updateCartUI() {
  const totalItems          = cart.reduce((sum, item) => sum + item.qty, 0);
  document.getElementById("cartCount").textContent = totalItems;

  const cartItemsContainer  = document.getElementById("cartItems");
  const cartFooter          = document.getElementById("cartFooter");

  if (cart.length === 0) {
    cartItemsContainer.innerHTML = '<p class="empty-msg">Your cart is empty</p>';
    cartFooter.style.display = "none";
    return;
  }

  cartItemsContainer.innerHTML = cart.map(item => `
    <div class="cart-item">
      <span class="cart-item-emoji">${item.emoji}</span>
      <div class="cart-item-details">
        <div class="cart-item-name">${item.name}</div>
        <div class="cart-item-price">$${item.price * item.qty}</div>
        <div class="qty-controls">
          <button class="qty-btn" onclick="changeQty('${item.id}', -1)">−</button>
          <span class="qty-number">${item.qty}</span>
          <button class="qty-btn" onclick="changeQty('${item.id}', +1)">+</button>
        </div>
      </div>
      <button class="remove-item-btn" onclick="removeFromCart('${item.id}')" title="Remove">✕</button>
    </div>
  `).join("");

  const total = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  document.getElementById("cartTotal").textContent = `$${total}`;
  cartFooter.style.display = "block";
}

function toggleCart() {
  const cartPanel   = document.getElementById("cartPanel");
  const cartOverlay = document.getElementById("cartOverlay");
  cartPanel.classList.toggle("open");
  cartOverlay.classList.toggle("show");
}


// ============================================================
//  5. CHECKOUT WITH RAZORPAY
// ============================================================
async function proceedToCheckout() {
  if (!isLoggedIn()) {
    showToast("⚠️ Please login to checkout!");
    openAuthModal("login");
    return;
  }

  if (cart.length === 0) {
    showToast("⚠️ Your cart is empty!");
    return;
  }

  const totalAmount   = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const amountInPaise = totalAmount * 100;

  try {
    const res = await fetch(`${API_BASE}/payment/razorpay/create-order`, {
      method:  "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization:  `Bearer ${getToken()}`,
      },
      body: JSON.stringify({ amount: amountInPaise }),
    });
    const orderData = await res.json();
    if (!orderData.success) throw new Error("Could not create order");

    const user    = getUser();
    const options = {
      key:         orderData.keyId,
      amount:      orderData.amount,
      currency:    orderData.currency,
      name:        "ShopGreen 🌿",
      description: "Purchase",
      order_id:    orderData.orderId,
      handler: async (response) => {
        const items = cart.map(item => ({
          product:  item.id,
          name:     item.name,
          price:    item.price,
          quantity: item.qty,
          image:    item.emoji,
        }));

        const verifyRes = await fetch(`${API_BASE}/payment/razorpay/verify`, {
          method:  "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization:  `Bearer ${getToken()}`,
          },
          body: JSON.stringify({
            razorpay_order_id:   response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature:  response.razorpay_signature,
            items,
            totalAmount,
            shippingAddress: { city: "Delhi", country: "India" },
          }),
        });

        const result = await verifyRes.json();
        if (result.success) {
          showToast("✅ Order placed successfully!");
          cart = [];
          updateCartUI();
          toggleCart();
        }
      },
      prefill: {
        name:  user?.name  || "",
        email: user?.email || "",
      },
      theme: { color: "#2e8b57" },
    };

    const rzp = new window.Razorpay(options);
    rzp.on("payment.failed", () => showToast("❌ Payment failed. Please try again."));
    rzp.open();

  } catch (err) {
    console.error(err);
    showToast("❌ Checkout failed. Please try again.");
  }
}


// ============================================================
//  6. AUTH — LOGIN / REGISTER
// ============================================================
function openAuthModal(tab = "login") {
  document.getElementById("authModal").style.display = "flex";
  switchAuthTab(tab);
}

function closeAuthModal() {
  document.getElementById("authModal").style.display = "none";
}

function switchAuthTab(tab) {
  document.getElementById("loginForm").style.display    = tab === "login"    ? "block" : "none";
  document.getElementById("registerForm").style.display = tab === "register" ? "block" : "none";
  document.querySelectorAll(".auth-tab").forEach(t => t.classList.remove("active"));
  document.querySelector(`.auth-tab[data-tab="${tab}"]`).classList.add("active");
}

async function handleLogin(e) {
  e.preventDefault();
  const email    = document.getElementById("loginEmail").value;
  const password = document.getElementById("loginPassword").value;

  try {
    const res  = await fetch(`${API_BASE}/auth/login`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ email, password }),
    });
    const data = await res.json();

    if (data.success) {
      localStorage.setItem("shopgreen_token", data.token);
      localStorage.setItem("shopgreen_user",  JSON.stringify(data.user));
      closeAuthModal();
      updateAuthUI();
      showToast(`👋 Welcome back, ${data.user.name}!`);
    } else {
      showToast("❌ " + (data.message || "Login failed"));
    }
  } catch (err) {
    showToast("❌ Login failed. Check your connection.");
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const name     = document.getElementById("registerName").value;
  const email    = document.getElementById("registerEmail").value;
  const password = document.getElementById("registerPassword").value;

  try {
    const res  = await fetch(`${API_BASE}/auth/register`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ name, email, password }),
    });
    const data = await res.json();

    if (data.success) {
      localStorage.setItem("shopgreen_token", data.token);
      localStorage.setItem("shopgreen_user",  JSON.stringify(data.user));
      closeAuthModal();
      updateAuthUI();
      showToast(`🎉 Welcome to ShopGreen, ${data.user.name}!`);
    } else {
      showToast("❌ " + (data.message || "Registration failed"));
    }
  } catch (err) {
    showToast("❌ Registration failed. Check your connection.");
  }
}

function handleLogout() {
  localStorage.removeItem("shopgreen_token");
  localStorage.removeItem("shopgreen_user");
  updateAuthUI();
  showToast("👋 Logged out successfully!");
}

function updateAuthUI() {
  const user        = getUser();
  const authButtons = document.getElementById("authButtons");

  if (user) {
    authButtons.innerHTML = `
      <a href="orders.html" style="color:#2e8b57;font-weight:600;font-size:14px;text-decoration:none;">📦 My Orders</a>
      <span class="user-name">👤 ${user.name}</span>
      <button class="logout-btn" onclick="handleLogout()">Logout</button>
    `;
  } else {
    authButtons.innerHTML = `
      <button class="login-btn"    onclick="openAuthModal('login')">Login</button>
      <button class="register-btn" onclick="openAuthModal('register')">Register</button>
    `;
  }
}


// ============================================================
//  7. TOAST NOTIFICATION
// ============================================================
let toastTimer = null;

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
}


// ============================================================
//  8. INITIALIZE
// ============================================================
// Make functions global so HTML onclick works
window.addToCart        = addToCart;
window.changeQty        = changeQty;
window.removeFromCart   = removeFromCart;
window.toggleCart       = toggleCart;
window.filterProducts   = filterProducts;
window.setCategory      = setCategory;
window.openAuthModal    = openAuthModal;
window.closeAuthModal   = closeAuthModal;
window.switchAuthTab    = switchAuthTab;
window.handleLogin      = handleLogin;
window.handleRegister   = handleRegister;
window.handleLogout     = handleLogout;
window.proceedToCheckout = proceedToCheckout;
document.addEventListener("DOMContentLoaded", () => {
  loadProducts();
  updateAuthUI();
});