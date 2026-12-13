(function () {
  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await origFetch.apply(this, args);
    try {
      const url = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
      const opts = args[1] || {};
      const method = (opts.method || "GET").toUpperCase();

      if (method === "POST" && response.ok) {
        const clone = response.clone();
        const data = await clone.json().catch(() => ({}));
        const body = opts.body && typeof opts.body === "string" ? JSON.parse(opts.body) : {};

        if (url.includes("/api/orders")) {
          origFetch("/api/notify/order-confirmed", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: data.orderId || data.id || Date.now(),
              customerName: body.customerName || body.name || body.buyer_name || "Customer",
              customerEmail: body.customerEmail || body.email || body.buyer_email || "",
              items: body.items || [],
              giftWrap: !!body.giftWrap,
              total: body.total || body.amount || 0
            })
          }).catch(() => {});
        }

        if (url.includes("/workshops") && url.includes("/register")) {
          const wId = (url.match(/workshops\/(\d+)/) || [])[1];
          origFetch("/api/notify/workshop-registered", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              workshopId: wId,
              workshopTitle: body.workshopTitle || data.title || "Artisan Hub Live Workshop",
              workshopDate: body.workshopDate || data.date || "",
              workshopTime: body.workshopTime || data.time || "",
              name: body.name || body.studentName || "",
              email: body.email || body.studentEmail || "",
              phone: body.phone || ""
            })
          }).catch(() => {});
        }
      }
    } catch (_) {}
    return response;
  };

  async function loadSellerTrackingPanel() {
    const dashboard = document.getElementById("sellerDashboard") || document.querySelector("[data-seller-dashboard]") || document.body;
    if (!dashboard) return;

    let panel = document.getElementById("artisan-seller-tracking-panel");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "artisan-seller-tracking-panel";
      panel.style.cssText = "margin:24px auto;max-width:1100px;padding:20px;background:#fff;border:1px solid #e7e5e4;border-radius:12px;";
      dashboard.appendChild(panel);
    }

    const res = await origFetch("/api/seller/tracking-sheets");
    if (!res.ok) return;
    const { orders, registrations, workshops } = await res.json();

    panel.innerHTML = `
      <h3 style="margin-top:0;">Live Workshops — Post Zoom Link (2 Hours Before Start)</h3>
      <div style="overflow-x:auto;margin-bottom:24px;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <thead><tr style="background:#f5f5f4;text-align:left;">
            <th style="padding:8px;">Workshop</th><th style="padding:8px;">Schedule</th><th style="padding:8px;">Zoom Link</th><th style="padding:8px;">Action</th>
          </tr></thead>
          <tbody>
            ${workshops.map(w => `
              <tr>
                <td style="padding:8px;border-bottom:1px solid #eee;"><strong>${w.title || ""}</strong></td>
                <td style="padding:8px;border-bottom:1px solid #eee;">${w.date || ""} ${w.time || ""}</td>
                <td style="padding:8px;border-bottom:1px solid #eee;">
                  <input id="zoom-input-${w.id}" type="url" value="${w.zoom_link || ""}" placeholder="https://zoom.us/j/..." style="width:100%;padding:6px;border:1px solid #ccc;border-radius:6px;" />
                </td>
                <td style="padding:8px;border-bottom:1px solid #eee;">
                  <button onclick="window.saveWorkshopZoom(${w.id})" style="padding:6px 12px;background:#7c2d12;color:#fff;border:none;border-radius:6px;cursor:pointer;">Save & Notify</button>
                </td>
              </tr>`).join("") || `<tr><td colspan="4" style="padding:8px;">No workshops scheduled yet.</td></tr>`}
          </tbody>
        </table>
      </div>

      <h3>Workshop Registrations Sheet (${registrations.length})</h3>
      <div style="overflow-x:auto;margin-bottom:24px;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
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

      <h3>Customer Orders & Payments Sheet (${orders.length})</h3>
      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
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
  }

  window.saveWorkshopZoom = async function (workshopId) {
    const input = document.getElementById(`zoom-input-${workshopId}`);
    if (!input) return;
    const res = await origFetch(`/api/seller/workshops/${workshopId}/zoom`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ zoom_link: input.value.trim() })
    });
    const data = await res.json();
    alert(data.ok ? `Zoom link saved and notification emailed to ${data.notified || 0} registered learner(s).` : "Failed to save link.");
    loadSellerTrackingPanel();
  };

  window.addEventListener("DOMContentLoaded", () => {
    setTimeout(loadSellerTrackingPanel, 1200);
  });
})();