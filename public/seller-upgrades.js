(function () {
  function getAllTokens() {
    const tokens = [];
    [localStorage, sessionStorage].forEach(store => {
      try {
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          const val = store.getItem(k);
          if (val && typeof val === "string" && val.split(".").length === 3) {
            tokens.push({ key: k, token: val });
          }
        }
      } catch (_) {}
    });
    return tokens;
  }

  function getBestAuthToken() {
    const all = getAllTokens();
    const sellerMatch = all.find(t => /seller|admin/i.test(t.key));
    if (sellerMatch) return sellerMatch.token;
    for (const item of all) {
      try {
        const payload = JSON.parse(atob(item.token.split(".")[1]));
        if (payload.role === "seller" || payload.role === "admin" || payload.isSeller) return item.token;
      } catch (_) {}
    }
    return all.length ? all[0].token : "";
  }

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await origFetch.apply(this, args);
    try {
      const url = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
      const opts = args[1] || {};
      const method = (opts.method || "GET").toUpperCase();

      if (method === "POST" && response.ok && !url.includes("/api/notify/")) {
        const clone = response.clone();
        const data = await clone.json().catch(() => ({}));
        const body = opts.body && typeof opts.body === "string" ? JSON.parse(opts.body) : {};
        const token = getBestAuthToken();
        const headers = { "Content-Type": "application/json" };
        if (token) headers.Authorization = "Bearer " + token;

        if (url.includes("/api/orders")) {
          origFetch("/api/notify/order-confirmed", {
            method: "POST",
            headers,
            body: JSON.stringify({
              id: data.orderId || data.id || Date.now(),
              customerName: body.customerName || body.name || body.buyer_name || "",
              customerEmail: body.customerEmail || body.email || body.buyer_email || "",
              items: body.items || [],
              giftWrap: !!body.giftWrap,
              total: body.total || body.amount || 0
            })
          }).catch(() => {});
        }
      }
    } catch (_) {}
    return response;
  };

  function findVisibleSellerDashboard() {
    // Check any visible modal or container with "seller" in its ID/class or logged-in seller controls
    const byIdOrClass = Array.from(document.querySelectorAll("[id*='seller' i], [class*='seller' i]"));
    for (const el of byIdOrClass) {
      if (el.offsetParent === null) continue;
      if (el.id === "openSellerLoginFooterBtn" || el.id === "artisan-seller-tracking-panel") continue;
      if (el.closest("#artisan-seller-tracking-panel")) continue;
      const text = el.textContent || "";
      // Must have inputs/buttons of the logged-in Seller Dashboard (e.g., workshop/video management), not just the login screen
      const hasDashboardControls = /workshop|video|upload|schedule|dashboard|logout/i.test(text) && el.querySelectorAll("input, button").length >= 3;
      const isJustLoginForm = /seller\s*login/i.test(text) && !/workshop|video|upload|schedule/i.test(text);
      if (hasDashboardControls && !isJustLoginForm) {
        const innerBody = el.querySelector(".modal-body, .modal-content") || el;
        return innerBody;
      }
    }
    return null;
  }

  let cachedData = null;
  let isFetching = false;

  async function syncSellerTrackingPanel() {
    const dashboard = findVisibleSellerDashboard();
    const existingPanel = document.getElementById("artisan-seller-tracking-panel");

    if (!dashboard) {
      if (existingPanel) existingPanel.remove();
      return;
    }

    let panel = existingPanel;
    if (!panel || panel.parentElement !== dashboard) {
      if (panel) panel.remove();
      panel = document.createElement("div");
      panel.id = "artisan-seller-tracking-panel";
      panel.style.cssText = "margin-top:24px;padding:20px;background:#fafaf9;border:2px solid #9a3412;border-radius:12px;color:#1c1917;position:relative;z-index:10;";
      dashboard.appendChild(panel);
    }
    panel.style.display = "block";

    if (!cachedData && !isFetching) {
      isFetching = true;
      panel.innerHTML = `<p style="margin:0;font-weight:600;">Loading Seller Workshop Zoom Manager & Tracking Sheets...</p>`;
      const tokens = getAllTokens();
      let loaded = null;

      for (const item of tokens) {
        try {
          const res = await origFetch("/api/seller/tracking-sheets", {
            headers: { Authorization: "Bearer " + item.token }
          });
          if (res.ok) {
            loaded = await res.json();
            window.__artisanSellerJwt = item.token;
            break;
          }
        } catch (_) {}
      }

      isFetching = false;
      if (loaded) {
        cachedData = loaded;
        renderSellerPanel(panel, cachedData);
      } else {
        panel.innerHTML = `<p style="margin:0;color:#b91c1c;">Seller session token not found. Please log out of Seller Login and sign in again with your Seller ID.</p>`;
      }
    }
  }

  function renderSellerPanel(panel, { orders, registrations, workshops }) {
    panel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px;">
        <h3 style="margin:0;color:#7c2d12;">Live Workshops — Post Zoom Link (2 Hours Before Start)</h3>
        <button id="refresh-seller-sheets-btn" type="button" style="padding:6px 12px;background:#e7e5e4;border:none;border-radius:6px;cursor:pointer;font-size:13px;font-weight:600;">Refresh Data</button>
      </div>
      <div style="overflow-x:auto;margin-bottom:24px;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;background:#fff;">
          <thead><tr style="background:#f5f5f4;text-align:left;">
            <th style="padding:8px;">Workshop</th><th style="padding:8px;">Schedule</th><th style="padding:8px;">Zoom Meeting Link</th><th style="padding:8px;">Action</th>
          </tr></thead>
          <tbody>
            ${workshops.map(w => `
              <tr>
                <td style="padding:8px;border-bottom:1px solid #eee;"><strong>${w.title || ""}</strong></td>
                <td style="padding:8px;border-bottom:1px solid #eee;">${w.date || ""} ${w.time || ""}</td>
                <td style="padding:8px;border-bottom:1px solid #eee;">
                  <input id="zoom-input-${w.id}" type="url" value="${w.zoom_link || ""}" placeholder="Paste Zoom link here (https://zoom.us/j/...)" style="width:100%;min-width:220px;padding:7px;border:1px solid #ccc;border-radius:6px;" />
                </td>
                <td style="padding:8px;border-bottom:1px solid #eee;">
                  <button type="button" onclick="window.saveWorkshopZoom(${w.id})" style="padding:7px 14px;background:#7c2d12;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600;white-space:nowrap;">Save & Notify Learners</button>
                </td>
              </tr>`).join("") || `<tr><td colspan="4" style="padding:8px;">No workshops scheduled yet. Schedule one above first, then click Refresh Data.</td></tr>`}
          </tbody>
        </table>
      </div>

      <h3 style="margin:0 0 8px;">Workshop Registrations Sheet (${registrations.length})</h3>
      <div style="overflow-x:auto;margin-bottom:24px;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;background:#fff;">
          <thead><tr style="background:#f5f5f4;text-align:left;">
            <th style="padding:8px;">Learner</th><th style="padding:8px;">Email</th><th style="padding:8px;">Phone</th><th style="padding:8px;">Workshop</th><th style="padding:8px;">Registered At</th>
          </tr></thead>
          <tbody>
            ${registrations.map(r => `
              <tr>
                <td style="padding:8px;border-bottom:1px solid #eee;">${r.name || ""}</td>
                <td style="padding:8px;border-bottom:1px solid #eee;">${r.email || ""}</td>
                <td style="padding:8px;border-bottom:1px solid #eee;">${r.phone || "-"}</td>
                <td style="padding:8px;border-bottom:1px solid #eee;">${r.workshop_title || r.workshop_id || ""}</td>
                <td style="padding:8px;border-bottom:1px solid #eee;">${r.created_at || ""}</td>
              </tr>`).join("") || `<tr><td colspan="5" style="padding:8px;">No workshop registrations yet.</td></tr>`}
          </tbody>
        </table>
      </div>

      <h3 style="margin:0 0 8px;">Customer Orders & Payments Sheet (${orders.length})</h3>
      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;background:#fff;">
          <thead><tr style="background:#f5f5f4;text-align:left;">
            <th style="padding:8px;">Order #</th><th style="padding:8px;">Customer</th><th style="padding:8px;">Email</th><th style="padding:8px;">Total</th><th style="padding:8px;">Status</th>
          </tr></thead>
          <tbody>
            ${orders.map(o => `
              <tr>
                <td style="padding:8px;border-bottom:1px solid #eee;">#${o.id}</td>
                <td style="padding:8px;border-bottom:1px solid #eee;">${o.customer_name || o.buyer_name || o.name || ""}</td>
                <td style="padding:8px;border-bottom:1px solid #eee;">${o.customer_email || o.buyer_email || o.email || ""}</td>
                <td style="padding:8px;border-bottom:1px solid #eee;">&#8377;${o.total || o.amount || 0}</td>
                <td style="padding:8px;border-bottom:1px solid #eee;">${o.status || "Confirmed"}</td>
              </tr>`).join("") || `<tr><td colspan="5" style="padding:8px;">No orders placed yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;

    const refreshBtn = document.getElementById("refresh-seller-sheets-btn");
    if (refreshBtn) {
      refreshBtn.onclick = () => {
        cachedData = null;
        syncSellerTrackingPanel();
      };
    }
  }

  window.saveWorkshopZoom = async function (workshopId) {
    const token = window.__artisanSellerJwt || getBestAuthToken();
    const input = document.getElementById(`zoom-input-${workshopId}`);
    if (!input) return;
    const res = await origFetch(`/api/seller/workshops/${workshopId}/zoom`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token
      },
      body: JSON.stringify({ zoom_link: input.value.trim() })
    });
    const data = await res.json();
    alert(data.ok ? `Zoom link published to the website and emailed to ${data.notified || 0} registered learner(s).` : (data.error || "Failed to save link."));
    cachedData = null;
    syncSellerTrackingPanel();
  };

  async function renderPublicZoomLinks() {
    try {
      const res = await origFetch("/api/workshops/zoom-links");
      if (!res.ok) return;
      const { workshops } = await res.json();
      if (!workshops || !workshops.length) return;

      const headings = Array.from(document.querySelectorAll("h1, h2, h3, h4"));
      const liveSectionHeading = headings.find(h => /live\s*workshops/i.test(h.textContent || "") && !h.closest("#artisan-seller-tracking-panel"));
      if (!liveSectionHeading) return;

      const container = liveSectionHeading.closest("section, div") || liveSectionHeading.parentElement;
      if (!container) return;

      let banner = document.getElementById("public-workshop-zoom-banner");
      if (!banner) {
        banner = document.createElement("div");
        banner.id = "public-workshop-zoom-banner";
        banner.style.cssText = "margin:16px auto;max-width:900px;padding:16px 20px;background:#fff7ed;border:1px solid #fdba74;border-radius:10px;text-align:left;";
        container.appendChild(banner);
      }

      banner.innerHTML = `
        <h4 style="margin:0 0 8px;color:#9a3412;">Live Workshop Zoom Session Links</h4>
        ${workshops.map(w => `
          <div style="padding:8px 0;border-top:1px solid #fed7aa;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
            <div>
              <strong>${w.title}</strong> <span style="color:#57534e;font-size:13px;">(${w.date || ""} ${w.time || ""})</span>
            </div>
            <a href="${w.zoom_link}" target="_blank" rel="noopener noreferrer" style="padding:6px 14px;background:#9a3412;color:#fff;text-decoration:none;border-radius:6px;font-size:13px;font-weight:600;">Join Zoom Session</a>
          </div>
        `).join("")}
      `;
    } catch (_) {}
  }

  setInterval(syncSellerTrackingPanel, 1000);
  setInterval(renderPublicZoomLinks, 3000);
  setTimeout(renderPublicZoomLinks, 800);
})();