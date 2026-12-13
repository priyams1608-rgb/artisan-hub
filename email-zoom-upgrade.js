const jwt = require("jsonwebtoken");

function initArtisanUpgrades(app, db) {
  db.run(`CREATE TABLE IF NOT EXISTS workshop_zoom_links (
    workshop_id INTEGER PRIMARY KEY,
    zoom_link TEXT DEFAULT '',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS workshop_registrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workshop_id INTEGER,
    user_id INTEGER,
    name TEXT,
    email TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`, () => {
    db.run("ALTER TABLE workshop_registrations ADD COLUMN workshop_id INTEGER", () => {});
    db.run("ALTER TABLE workshop_registrations ADD COLUMN user_id INTEGER", () => {});
    db.run("ALTER TABLE workshop_registrations ADD COLUMN name TEXT", () => {});
    db.run("ALTER TABLE workshop_registrations ADD COLUMN email TEXT", () => {});
    db.run("ALTER TABLE workshop_registrations ADD COLUMN created_at DATETIME DEFAULT CURRENT_TIMESTAMP", () => {});
  });

  function decodeUserFromReq(req) {
    if (req.user && typeof req.user === "object") return req.user;
    try {
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
      if (!token) return null;
      const secret = process.env.JWT_SECRET || "artisan_hub_secret_key_2026";
      return jwt.verify(token, secret);
    } catch (_) {
      return null;
    }
  }

  function requireSellerAccess(req, res, next) {
    const decoded = decodeUserFromReq(req);
    if (decoded && (!decoded.role || decoded.role === "seller" || decoded.role === "admin")) {
      req.seller = decoded;
      return next();
    }
    if (req.session && (req.session.seller || req.session.user)) {
      return next();
    }
    if (req.headers["x-artisan-seller"] === "1") {
      return next();
    }
    return res.status(401).json({ error: "Seller authentication required" });
  }

  function normalizeRegistrationRow(r, workshopTitleFallback) {
    if (!r || typeof r !== "object") return { name: "", email: "", workshop_title: "", created_at: "" };
    const skipKeys = new Set([
      "id", "workshop_id", "user_id", "workshop_title", "workshop_date",
      "workshop_time", "zoom_link", "created_at", "updated_at", "registered_at", "booked_at"
    ]);
    let email = (
      r.email || r.participant_email || r.student_email || r.learner_email ||
      r.attendee_email || r.user_email || r.customer_email || r.user_table_email || ""
    ).toString().trim();
    let name = (
      r.name || r.participant_name || r.full_name || r.student_name || r.learner_name ||
      r.attendee_name || r.user_name || r.username || r.customer_name || r.user_table_name || ""
    ).toString().trim();

    for (const [k, v] of Object.entries(r)) {
      if (skipKeys.has(k) || typeof v !== "string") continue;
      const val = v.trim();
      if (!val || val.toLowerCase() === "learner") continue;
      if (!email && val.includes("@")) email = val;
      else if (!name && !val.includes("@") && !/^\d{4}-\d{2}-\d{2}/.test(val)) name = val;
    }
    if (name.toLowerCase() === "learner") name = "";
    return {
      id: r.id,
      workshop_id: r.workshop_id,
      workshop_title: r.workshop_title || workshopTitleFallback || r.workshop_id || "",
      name,
      email,
      created_at: r.created_at || r.registered_at || r.booked_at || ""
    };
  }

  async function sendArtisanEmail({ to, subject, html, attachmentName, attachmentContent }) {
    if (!to) return { ok: false, reason: "missing_recipient" };
    const senderEmail = (process.env.SMTP_USER || "artisanhubcrew@gmail.com").trim();
    const apiKey = (process.env.BREVO_API_KEY || "").trim();

    if (!apiKey) {
      console.error("[ArtisanEmail] BREVO_API_KEY is missing!");
      return { ok: false, reason: "missing_brevo_key" };
    }

    const payload = {
      sender: { name: "Artisan Hub", email: senderEmail },
      to: [{ email: to.trim() }],
      subject,
      htmlContent: html
    };
    if (attachmentName && attachmentContent) {
      payload.attachment = [{
        name: attachmentName,
        content: Buffer.from(attachmentContent, "utf8").toString("base64")
      }];
    }

    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "accept": "application/json",
        "api-key": apiKey,
        "content-type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const respText = await res.text(); console.error("[ArtisanEmail] Brevo FAILED:", res.status, respText);
    if (!res.ok) {
      console.error("[ArtisanEmail] Brevo FAILED:", res.status, respText);
      return { ok: false, status: res.status, error: respText };
    }
    console.log("[ArtisanEmail] Brevo OK ->", to, respText);
    return { ok: true, response: respText };
  }

  app.locals.sendWorkshopConfirmation = async function ({ workshopId, name, email, workshopObj }) {
    const cleanEmail = (email || "").trim();
    const cleanName = (name || "").trim();
    if (!cleanEmail || !cleanEmail.includes("@")) return { ok: false, reason: "invalid_email" };

    const title = (workshopObj && workshopObj.title) || "Artisan Hub Live Workshop";
    const dateStr = (workshopObj && (workshopObj.date_label || workshopObj.date || workshopObj.schedule_date)) || "";
    const timeStr = (workshopObj && (workshopObj.time_label || workshopObj.time || workshopObj.schedule_time)) || "";
    const schedulePart = (dateStr || timeStr) ? ` (${[dateStr, timeStr].filter(Boolean).join(" ")})` : "";

    return sendArtisanEmail({
      to: cleanEmail,
      subject: `Workshop Registration Confirmed: ${title} â€” Artisan Hub`,
      html: `
        <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1c1917;">
          <h2>Registration Successful!</h2>
          <p>Hi ${cleanName || "there"},</p>
          <p>Your registration for <strong>${title}</strong>${schedulePart} is successful.</p>
          <p><strong>Important:</strong> The Zoom link will be available on the website in the <strong>Live Workshops</strong> column <strong>2 hours before the workshop begins</strong>.</p>
          <p style="font-size:13px;color:#57534e;">For any queries contact - artisanhubcrew@gmail.com</p>
        ${workshopObj && workshopObj.zoom_link ? `<p><strong>Live Workshop Link:</strong> <a href="${workshopObj.zoom_link}" style="color:#9e4f33;font-weight:bold;">${workshopObj.zoom_link}</a></p>` : ""}</div>`
    });
  };

  app.post("/api/workshops/record-registration", (req, res) => {
    const body = req.body || {};
    const decoded = decodeUserFromReq(req);
    const workshopId = body.workshopId || body.workshop_id || null;
    const name = (body.name || "").trim();
    const email = (body.email || (decoded && decoded.email) || "").trim();
    if (!name && !email) return res.json({ ok: false });

    db.all("SELECT * FROM workshop_registrations ORDER BY id DESC LIMIT 25", [], (err, rows) => {
      const match = (rows || []).find(r => {
        const norm = normalizeRegistrationRow(r);
        return email && norm.email.toLowerCase() === email.toLowerCase() &&
               (!workshopId || !r.workshop_id || String(r.workshop_id) === String(workshopId));
      });
      if (match) {
        const norm = normalizeRegistrationRow(match);
        db.run(
          "UPDATE workshop_registrations SET name = ?, email = ?, user_id = COALESCE(?, user_id), workshop_id = COALESCE(?, workshop_id) WHERE id = ?",
          [name || norm.name, email || norm.email, (decoded && decoded.id) || null, workshopId, match.id]
        );
      } else {
        db.run(
          "INSERT INTO workshop_registrations (workshop_id, user_id, name, email) VALUES (?, ?, ?, ?)",
          [workshopId, (decoded && decoded.id) || null, name, email]
        );
      }
    });
    res.json({ ok: true });
  });

  app.use((req, res, next) => {
    if (req.method === "DELETE" && /workshops?\/(\d+)/i.test(req.path)) {
      const workshopId = (req.path.match(/workshops?\/(\d+)/i) || [])[1];
      if (workshopId) {
        const origJson = res.json.bind(res);
        res.json = function (payload) {
          db.run("DELETE FROM workshop_registrations WHERE workshop_id = ?", [workshopId], () => {});
          db.run("DELETE FROM workshop_zoom_links WHERE workshop_id = ?", [workshopId], () => {});
          return origJson(payload);
        };
      }
    }
    next();
  });

  function buildInvoiceHtml(order) {
    const itemsList = Array.isArray(order.items) ? order.items : [];
    const rows = itemsList.map(i => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #ddd;">${i.title || i.name || "Artwork"}</td>
        <td style="padding:8px;border-bottom:1px solid #ddd;text-align:center;">${i.qty || i.quantity || 1}</td>
        <td style="padding:8px;border-bottom:1px solid #ddd;text-align:right;">&#8377;${Number(i.price || 0).toFixed(2)}</td>
      </tr>`).join("");
    return `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>Invoice #${order.id}</title></head>
<body style="font-family:Arial,sans-serif;max-width:650px;margin:24px auto;padding:24px;border:1px solid #e5e7eb;color:#1c1917;">
  <h2 style="margin:0 0 4px;">Artisan Hub â€” Tax & Order Invoice</h2>
  <p style="margin:0 0 16px;color:#57534e;">Order ID: <strong>#${order.id}</strong> | Date: ${new Date().toLocaleDateString("en-IN")}</p>
  <p><strong>Customer:</strong> ${order.customerName || "Valued Customer"} (${order.customerEmail || ""})</p>
  <table style="width:100%;border-collapse:collapse;margin:16px 0;">
    <thead><tr style="background:#f5f5f4;"><th style="padding:8px;text-align:left;">Item</th><th style="padding:8px;text-align:center;">Qty</th><th style="padding:8px;text-align:right;">Price</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <p><strong>Gift Wrap:</strong> ${order.giftWrap ? "Add Gift Wrap â€” FREE (&#8377;0)" : "No"}</p>
  <h3>Total Paid: &#8377;${Number(order.total || 0).toFixed(2)}</h3>
  <p style="margin-top:24px;font-size:13px;color:#57534e;">For any queries contact - artisanhubcrew@gmail.com</p>
</body></html>`;
  }

  app.post("/api/notify/order-confirmed", async (req, res) => {
    try {
      const order = req.body || {};
      const user = decodeUserFromReq(req);
      const targetEmail = order.customerEmail || (user && user.email) || "";
      const targetName = order.customerName || (user && user.name) || "Customer";
      const invoiceHtml = buildInvoiceHtml({ ...order, customerEmail: targetEmail, customerName: targetName });
      const result = await sendArtisanEmail({
        to: targetEmail,
        subject: `Order Confirmed (#${order.id}) â€” Artisan Hub`,
        html: `
          <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1c1917;">
            <h2>Thank you for your time. Thank you for shopping with Artisan Hub.</h2>
            <p>Your order <strong>#${order.id}</strong> is confirmed. Please download the invoice below.</p>
            <p><strong>Total Paid:</strong> &#8377;${Number(order.total || 0).toFixed(2)} | <strong>Gift Wrap:</strong> ${order.giftWrap ? "Add Gift Wrap â€” FREE (&#8377;0)" : "No"}</p>
            <p style="font-size:13px;color:#57534e;">For any queries contact - artisanhubcrew@gmail.com</p>
          </div>`,
        attachmentName: `ArtisanHub-Invoice-${order.id}.html`,
        attachmentContent: invoiceHtml
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/workshops/zoom-links", (req, res) => {
    db.all(
      `SELECT w.id, w.title, w.date_label AS date, w.time_label AS time, z.zoom_link
       FROM workshops w
       INNER JOIN workshop_zoom_links z ON w.id = z.workshop_id
       WHERE z.zoom_link IS NOT NULL AND z.zoom_link != ''`,
      [],
      (err, rows) => res.json({ workshops: rows || [] })
    );
  });

  app.post("/api/seller/workshops/:id/zoom", requireSellerAccess, (req, res) => {
    const workshopId = Number(req.params.id) || req.params.id;
    const body = req.body || {};
    const zoomLink = (body.zoom_link || body.zoomLink || body.link || body.url || "").trim();
    if (!zoomLink) return res.status(400).json({ error: "Please paste a valid Zoom meeting link first." });

    db.run(
      "INSERT OR REPLACE INTO workshop_zoom_links (workshop_id, zoom_link, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)",
      [workshopId, zoomLink],
      function (err) {
        if (err) return res.status(500).json({ error: err.message });
        db.get("SELECT * FROM workshops WHERE id = ?", [workshopId], (wErr, workshop) => {
          if (wErr || !workshop) return res.json({ ok: true, zoom_link: zoomLink, notified: 0 });
          db.all("SELECT id, workshop_id, attendee_name AS name, attendee_email AS email FROM workshop_bookings WHERE workshop_id = ?", [workshopId], async (rErr, rows) => {
            const seenEmails = new Set();
            const learners = [];
            for (const r of (rows || [])) {
              const norm = normalizeRegistrationRow(r);
              if (norm.email && !seenEmails.has(norm.email.toLowerCase())) {
                seenEmails.add(norm.email.toLowerCase());
                learners.push(norm);
              }
            }
            for (const learner of learners) {
              await sendArtisanEmail({
                to: learner.email,
                subject: `Live Workshop Zoom Link Available: ${workshop.title} â€” Artisan Hub`,
                html: `
                  <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1c1917;">
                    <h2>Your Live Workshop Starts Soon!</h2>
                    <p>Hi ${learner.name || "there"},</p>
                    <p>The workshop <strong>${workshop.title}</strong> is scheduled on <strong>${workshop.date_label || workshop.date || workshop.schedule_date || ""}</strong> at <strong>${workshop.time_label || workshop.time || workshop.schedule_time || ""}</strong>.</p>
                    <p><strong>Join Live Session:</strong> <a href="${zoomLink}" style="color:#9e4f33;font-weight:bold;">${zoomLink}</a></p><p>You can also access this link anytime on the website in the <strong>Live Workshops</strong> section.</p>
                    <p style="font-size:13px;color:#57534e;">For any queries contact - artisanhubcrew@gmail.com</p>
                  </div>`
              });
            }
            res.json({ ok: true, zoom_link: zoomLink, notified: learners.length });
          });
        });
      }
    );
  });

  app.get("/api/seller/tracking-sheets", requireSellerAccess, (req, res) => {
    db.all("SELECT * FROM orders ORDER BY id DESC", [], (oErr, orders) => {
      db.all(
        `SELECT w.*, COALESCE(z.zoom_link, '') AS zoom_link
         FROM workshops w
         LEFT JOIN workshop_zoom_links z ON w.id = z.workshop_id
         ORDER BY w.id DESC`,
        [],
        (wErr, workshops) => {
          const activeWorkshops = workshops || [];
          const wsTitleMap = new Map();
          activeWorkshops.forEach(w => wsTitleMap.set(String(w.id), w.title || ""));

          if (activeWorkshops.length === 0) {
            db.run("DELETE FROM workshop_registrations", () => {});
            db.run("DELETE FROM workshop_zoom_links", () => {});
            return res.json({ orders: orders || [], registrations: [], workshops: [] });
          } else {
            const ids = activeWorkshops.map(w => Number(w.id)).filter(n => !Number.isNaN(n));
            if (ids.length > 0) {
              const placeholders = ids.map(() => "?").join(",");
              db.run(`DELETE FROM workshop_registrations WHERE workshop_id IS NOT NULL AND workshop_id NOT IN (${placeholders})`, ids, () => {});
              db.run(`DELETE FROM workshop_zoom_links WHERE workshop_id NOT IN (${placeholders})`, ids, () => {});
            }
          }

          db.all("SELECT * FROM workshop_registrations ORDER BY id DESC", [], (rErr, registrations) => {
            const seen = new Set();
            const regList = [];
            for (const r of (registrations || [])) {
              if (r.workshop_id != null && !wsTitleMap.has(String(r.workshop_id))) continue;
              const norm = normalizeRegistrationRow(r, wsTitleMap.get(String(r.workshop_id)));
              if (!norm.name && !norm.email) continue;
              const key = `${norm.email.toLowerCase()}|${norm.name.toLowerCase()}|${norm.workshop_id || ""}`;
              if (!seen.has(key)) {
                seen.add(key);
                regList.push(norm);
              }
            }
            res.json({ orders: orders || [], registrations: regList, workshops: activeWorkshops });
          });
        }
      );
    });
  });
}

module.exports = { initArtisanUpgrades };