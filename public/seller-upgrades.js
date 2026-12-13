(function () {
  function getAnyToken() {
    let found = "";
    [localStorage, sessionStorage].forEach(store => {
      try {
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          const val = store.getItem(k);
          if (val && typeof val === "string" && val.split(".").length === 3) {
            if (/seller|admin/i.test(k)) found = val;
            else if (!found) found = val;
          }
        }
      } catch (_) {}
    });
    return found;
  }

  function sellerHeaders(extra) {
    const h = Object.assign({ "x-artisan-seller": "1" }, extra || {});
    const tok = getAnyToken();
    if (tok) h.Authorization = "Bearer " + tok;
    return h;
  }

  // Remember the logged-in buyer's name & email from storage or navbar badge
  function getStoredBuyerProfile() {
    let name = "";
    let email = "";
    [localStorage, sessionStorage].forEach(store => {
      try {
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          const val = store.getItem(k);
          if (!val) continue;
          if (val.startsWith("{")) {
            const obj = JSON.parse(val);
            const u = obj.user || obj;
            if (!name && (u.name || u.fullName || u.username)) name = (u.name || u.fullName || u.username).trim();
            if (!email && u.email) email = u.email.trim();
          } else if (val.split(".").length === 3) {
            const payload = JSON.parse(atob(val.split(".")[1]));
            if (!name && (payload.name || payload.fullName || payload.username)) name = (payload.name || payload.fullName || payload.username).trim();
            if (!email && payload.email) email = payload.email.trim();
          }
        }
      } catch (_) {}
    });
    // Also check navbar badge like "Priyam (Buyer)" or "Welcome, Priyam"
    if (!name) {
      const candidates = Array.from(document.querySelectorAll("header span, header button, nav span, nav button, .user-badge, [id*='user' i]"));
      for (const el of candidates) {
        const txt = (el.textContent || "").trim();
        const m = txt.match(/^([A-Za-z][A-Za-z\s.'-]{1,40})\s*\(Buyer\)/i) || txt.match(/^(?:Hi|Hello|Welcome),?\s+([A-Za-z][A-Za-z\s.'-]{1,40})$/i);
        if (m && m[1]) {
          name = m[1].trim();
          break;
        }
      }
    }
    return { name, email };
  }

  // Capture exact Name & Email typed into ANY visible input on the page
  let lastTypedRegistration = { name: "", email: "" };

  function scrapeVisibleRegistrationForm() {
    const inputs = Array.from(document.querySelectorAll("input"));
    for (const inp of inputs) {
      if (inp.offsetParent === null) continue;
      if (inp.closest("#artisan-seller-tracking-panel")) continue;
      if (inp.type === "password" || inp.type === "hidden" || inp.type === "checkbox" || inp.type === "radio") continue;
      const val = (inp.value || "").trim();
      if (!val) continue;
      const hint = `${inp.id || ""} ${inp.name || ""} ${inp.placeholder || ""} ${inp.getAttribute("aria-label") || ""}`.toLowerCase();
      if (inp.type === "email" || hint.includes("email") || val.includes("@")) {
        lastTypedRegistration.email = val;
      } else if (inp.type === "text" || !inp.type) {
        // Any visible text field in the registration modal (except search bars)
        if (!hint.includes("search") && !hint.includes("zoom") && !hint.includes("coupon")) {
          lastTypedRegistration.name = val;
        }
      }
    }
  }

  document.addEventListener("input", scrapeVisibleRegistrationForm, true);
  document.addEventListener("change", scrapeVisibleRegistrationForm, true);
  document.addEventListener("submit", scrapeVisibleRegistrationForm, true);
  document.addEventListener("click", (e) => {
    const btn = e.target && e.target.closest("button");
    if (btn && /reserve|register|book|confirm|submit/i.test(btn.textContent || "")) {
      scrapeVisibleRegistrationForm();
    }
  }, true);

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const url = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
    const opts = args[1] || {};
    const method = (opts.method || "GET").toUpperCase();

    if (method === "POST" && /workshop/i.test(url) && !url.includes("/record-registration")) {
      scrapeVisibleRegistrationForm();
    }

    const response = await origFetch.apply(this, args);

    try {
      if (method === "POST" && response.ok && !url.includes("/api/notify/") && !url.includes("/record-registration")) {
        const clone = response.clone();
        const data = await clone.json().catch(() => ({}));
        const body = opts.body && typeof opts.body === "string" ? JSON.parse(opts.body) : {};

        // Capture name/email during login or signup too
        if (/login|register|signup|auth/i.test(url)) {
          const authName = (body.name || body.fullName || (data.user && (data.user.name || data.user.fullName)) || "").trim();
          const authEmail = (body.email || (data.user && data.user.email) || "").trim();
          if (authName) lastTypedRegistration.name = authName;
          if (authEmail) lastTypedRegistration.email = authEmail;
        }

        if (url.includes("/api/orders")) {
          origFetch("/api/notify/order-confirmed", {
            method: "POST",
            credentials: "include",
            headers: sellerHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify({
              id: data.orderId || data.id || Date.now(),
              customerName: body.customerName || body.name || body.buyer_name || "",
              customerEmail: body.customerEmail || body.email || body.buyer_email || "",
              items: body.items || [],
              giftWrap: !!body.giftWrap,
              total: body.total || body.amount || 0
            })
          }).catch(() => {});
        } else if (/workshop/i.test(url) && data && typeof data.message === "string" && /seat\s*reserved/i.test(data.message)) {
          const pathId = (url.match(/workshops?\/(\d+)/i) || [])[1];
          const workshopId = (data.workshop && data.workshop.id) || body.workshopId || body.workshop_id || pathId || null;
          const profile = getStoredBuyerProfile();
          const capturedName = (
            body.name || body.fullName || body.learnerName || body.studentName || body.participantName ||
            lastTypedRegistration.name || profile.name || ""
          ).trim();
          const capturedEmail = (
            body.email || body.learnerEmail || body.studentEmail ||
            lastTypedRegistration.email || profile.email || ""
          ).trim();

          if (capturedName || capturedEmail) {
            origFetch("/api/workshops/record-registration", {
              method: "POST",
              credentials: "include",
              headers: sellerHeaders({ "Content-Type": "application/json" }),
              body: JSON.stringify({
                workshopId,
                name: capturedName,
                email: capturedEmail
              })
            }).catch(() => {});
          }
        }
      }
    } catch (_) {}
    return response;
  };

  function findVisibleSellerDashboard() {
    const headings = Array.from(document.querySelectorAll("h1, h2, h3, h4"));
    const sellerAnchor = headings.find(h =>
      /recent\s*verified\s*upi\s*orders|custom\s*artwork\s*commissions|seller\s*dashboard/i.test(h.textContent || "") &&
      !h.closest("#artisan-seller-tracking-panel")
    );
    if (sellerAnchor && sellerAnchor.offsetParent !== null) {
      return sellerAnchor.closest("section, .modal-content, .modal-body, main > div, div") || sellerAnchor.parentElement;
    }
    return null;
  }

  let hasLoadedOnce = false;
  let isFetching = false;

  async function syncSellerTrackingPanel() {
    const dashboard = findVisibleSellerDashboard();
    const existingPanel = document.getElementById("artisan-seller-tracking-panel");

    if (!dashboard) {
      if (existingPanel) existingPanel.remove();
      hasLoadedOnce = false;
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

    if (!hasLoadedOnce && !isFetching) {
      isFetching = true;
      panel.innerHTML = `<p style="margin:0;font-weight:600;">Loading Seller Workshop Zoom Manager & Tracking Sheets...</p>`;
      try {
        const res = await origFetch("/api/seller/tracking-sheets", {
          credentials: "include",
          headers: sellerHeaders()
        });
        const data = res.ok ? await res.json() : { orders: [], registrations: [], workshops: [] };
        hasLoadedOnce = true;
        renderSellerPanel(panel, data);
      } catch (_) {
        hasLoadedOnce = true;
        renderSellerPanel(panel, { orders: [], registrations: [], workshops: [] });
      } finally {
        isFetching = false;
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
              </tr>`).join("") || `<tr><td colspan="4" style="padding:8px;">No workshops scheduled yet. Click "+ Schedule Live Workshop" above first, then click Refresh Data.</td></tr>`}
          </tbody>
        </table>
      </div>

      <h3 style="margin:0 0 8px;">Workshop Registrations (${registrations.length})</h3>
      <div style="overflow-x:auto;margin-bottom:24px;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;background:#fff;">
          <thead><tr style="background:#f5f5f4;text-align:left;">
            <th style="padding:8px;">Name</th><th style="padding:8px;">Email</th><th style="padding:8px;">Workshop</th><th style="padding:8px;">Registered At</th>
          </tr></thead>
          <tbody>
            ${registrations.map(r => `
              <tr>
                <td style="padding:8px;border-bottom:1px solid #eee;"><strong>${r.name || ""}</strong></td>
                <td style="padding:8px;border-bottom:1px solid #eee;">${r.email || ""}</td>
                <td style="padding:8px;border-bottom:1px solid #eee;">${r.workshop_title || r.workshop_id || ""}</td>
                <td style="padding:8px;border-bottom:1px solid #eee;">${r.created_at || ""}</td>
              </tr>`).join("") || `<tr><td colspan="4" style="padding:8px;">No workshop registrations yet.</td></tr>`}
          </tbody>
        </table>
      </div>

      <h3 style="margin:0 0 8px;">Customer Orders & Payments (${orders.length})</h3>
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
        hasLoadedOnce = false;
        syncSellerTrackingPanel();
      };
    }
  }

  window.saveWorkshopZoom = async function (workshopId) {
    const input = document.getElementById(`zoom-input-${workshopId}`);
    if (!input) return;
    const res = await origFetch(`/api/seller/workshops/${workshopId}/zoom`, {
      method: "POST",
      credentials: "include",
      headers: sellerHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ zoom_link: input.value.trim() })
    });
    const data = await res.json();
    alert(data.ok ? `Zoom link published to the website and emailed to ${data.notified || 0} registered learner(s).` : (data.error || "Failed to save link."));
    hasLoadedOnce = false;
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

  setInterval(syncSellerTrackingPanel, 1500);
  setInterval(renderPublicZoomLinks, 3500);
  setTimeout(renderPublicZoomLinks, 800);
})();