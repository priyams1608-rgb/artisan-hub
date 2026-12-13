const nodemailer = require("nodemailer");
const jwt = require("jsonwebtoken");

function initArtisanUpgrades(app, db) {
  db.run("ALTER TABLE workshops ADD COLUMN zoom_link TEXT DEFAULT ''", () => {});
  db.run(`CREATE TABLE IF NOT EXISTS workshop_registrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workshop_id INTEGER,
    user_id INTEGER,
    name TEXT,
    email TEXT,
    phone TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  function requireSellerAuth(req, res, next) {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!token) return res.status(401).json({ error: "Seller authentication required" });
    try {
      const secret = process.env.JWT_SECRET || "artisan_hub_secret_key_2026";
      const decoded = jwt.verify(token, secret);
      if (decoded && decoded.role && decoded.role !== "seller") {
        return res.status(403).json({ error: "Seller access only" });
      }
      req.seller = decoded;
      next();
    } catch (e) {
      return res.status(401).json({ error: "Invalid or expired seller token" });
    }
  }

  async function sendArtisanEmail({ to, subject, html, attachmentName, attachmentContent }) {
    if (!to) return;
    const senderEmail = process.env.SMTP_USER || "artisanhubcrew@gmail.com";
    const senderName = "Artisan Hub";

    if (process.env.BREVO_API_KEY) {
      const payload = {
        sender: { name: senderName, email: senderEmail },
        to: [{ email: to }],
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
          "api-key": process.env.BREVO_API_KEY,
          "content-type": "application/json"
        },
        body: JSON.stringify(payload)
      });
      if (!res.ok) console.error("Brevo email error:", await res.text());
      return;
    }

    if (process.env.SMTP_USER && process.env.SMTP_PASS) {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      });
      await transporter.sendMail({
        from: `"${senderName}" <${senderEmail}>`,
        to,
        subject,
        html,
        attachments: attachmentName && attachmentContent
          ? [{ filename: attachmentName, content: attachmentContent, contentType: "text/html" }]
          : []
      });
    }
  }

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
  <h2 style="margin:0 0 4px;">Artisan Hub — Tax & Order Invoice</h2>
  <p style="margin:0 0 16px;color:#57534e;">Order ID: <strong>#${order.id}</strong> | Date: ${new Date().toLocaleDateString("en-IN")}</p>
  <p><strong>Customer:</strong> ${order.customerName || "Valued Customer"} (${order.customerEmail || ""})</p>
  <table style="width:100%;border-collapse:collapse;margin:16px 0;">
    <thead>
      <tr style="background:#f5f5f4;">
        <th style="padding:8px;text-align:left;">Item</th>
        <th style="padding:8px;text-align:center;">Qty</th>
        <th style="padding:8px;text-align:right;">Price</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <p><strong>Gift Wrap:</strong> ${order.giftWrap ? "Add Gift Wrap — FREE (&#8377;0)" : "No"}</p>
  <h3>Total Paid: &#8377;${Number(order.total || 0).toFixed(2)}</h3>
  <p style="margin-top:24px;font-size:13px;color:#57534e;">For any queries contact - artisanhubcrew@gmail.com</p>
</body></html>`;
  }

  app.post("/api/notify/order-confirmed", async (req, res) => {
    try {
      const order = req.body || {};
      const invoiceHtml = buildInvoiceHtml(order);
      await sendArtisanEmail({
        to: order.customerEmail,
        subject: `Order Confirmed (#${order.id}) — Artisan Hub`,
        html: `
          <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1c1917;">
            <h2>Thank you for your time. Thank you for shopping with Artisan Hub.</h2>
            <p>Your order <strong>#${order.id}</strong> is confirmed. Please download the invoice below.</p>
            <p><strong>Total Paid:</strong> &#8377;${Number(order.total || 0).toFixed(2)} | <strong>Gift Wrap:</strong> ${order.giftWrap ? "Add Gift Wrap — FREE (&#8377;0)" : "No"}</p>
            <p style="font-size:13px;color:#57534e;">For any queries contact - artisanhubcrew@gmail.com</p>
          </div>`,
        attachmentName: `ArtisanHub-Invoice-${order.id}.html`,
        attachmentContent: invoiceHtml
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/notify/workshop-registered", async (req, res) => {
    try {
      const { workshopId, workshopTitle, workshopDate, workshopTime, name, email, phone } = req.body || {};
      db.run(
        "INSERT INTO workshop_registrations (workshop_id, name, email, phone) VALUES (?, ?, ?, ?)",
        [workshopId || null, name || "", email || "", phone || ""]
      );
      await sendArtisanEmail({
        to: email,
        subject: `Workshop Registration Confirmed: ${workshopTitle || "Live Workshop"} — Artisan Hub`,
        html: `
          <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1c1917;">
            <h2>Registration Successful!</h2>
            <p>Hi ${name || "Learner"},</p>
            <p>Your registration for <strong>${workshopTitle || "Artisan Hub Live Workshop"}</strong> (${workshopDate || ""} ${workshopTime || ""}) is successful.</p>
            <p><strong>Important:</strong> The Zoom link will be available on the website in the <strong>Live Workshops</strong> column <strong>2 hours before the workshop begins</strong>.</p>
            <p style="font-size:13px;color:#57534e;">For any queries contact - artisanhubcrew@gmail.com</p>
          </div>`
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/seller/workshops/:id/zoom", requireSellerAuth, (req, res) => {
    const workshopId = req.params.id;
    const { zoom_link } = req.body || {};
    db.run("UPDATE workshops SET zoom_link = ? WHERE id = ?", [zoom_link || "", workshopId], function (err) {
      if (err) return res.status(500).json({ error: err.message });

      db.get("SELECT * FROM workshops WHERE id = ?", [workshopId], (wErr, workshop) => {
        if (wErr || !workshop) return res.json({ ok: true, notified: 0 });

        db.all("SELECT DISTINCT email, name FROM workshop_registrations WHERE workshop_id = ?", [workshopId], async (rErr, rows) => {
          const learners = rows || [];
          for (const learner of learners) {
            await sendArtisanEmail({
              to: learner.email,
              subject: `Live Workshop Zoom Link Available: ${workshop.title} — Artisan Hub`,
              html: `
                <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1c1917;">
                  <h2>Your Live Workshop Starts Soon!</h2>
                  <p>Hi ${learner.name || "Learner"},</p>
                  <p>The workshop <strong>${workshop.title}</strong> is scheduled on <strong>${workshop.date || workshop.schedule_date || ""}</strong> at <strong>${workshop.time || workshop.schedule_time || ""}</strong>.</p>
                  <p>The Zoom link has now been posted and is available on the website in the <strong>Live Workshops</strong> section.</p>
                  <p style="font-size:13px;color:#57534e;">For any queries contact - artisanhubcrew@gmail.com</p>
                </div>`
            });
          }
          res.json({ ok: true, notified: learners.length });
        });
      });
    });
  });

  app.get("/api/seller/tracking-sheets", requireSellerAuth, (req, res) => {
    db.all("SELECT * FROM orders ORDER BY id DESC", [], (oErr, orders) => {
      db.all(`SELECT wr.*, w.title AS workshop_title, w.date AS workshop_date, w.time AS workshop_time, w.zoom_link
              FROM workshop_registrations wr
              LEFT JOIN workshops w ON wr.workshop_id = w.id
              ORDER BY wr.id DESC`, [], (rErr, registrations) => {
        db.all("SELECT * FROM workshops ORDER BY id DESC", [], (wErr, workshops) => {
          res.json({
            orders: orders || [],
            registrations: registrations || [],
            workshops: workshops || []
          });
        });
      });
    });
  });
}

module.exports = { initArtisanUpgrades };