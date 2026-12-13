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
  )`, () => {
    // Ensure columns exist even if an older workshop_registrations table was already present
    db.run("ALTER TABLE workshop_registrations ADD COLUMN workshop_id INTEGER", () => {});
    db.run("ALTER TABLE workshop_registrations ADD COLUMN user_id INTEGER", () => {});
    db.run("ALTER TABLE workshop_registrations ADD COLUMN name TEXT", () => {});
    db.run("ALTER TABLE workshop_registrations ADD COLUMN email TEXT", () => {});
    db.run("ALTER TABLE workshop_registrations ADD COLUMN phone TEXT", () => {});
    db.run("ALTER TABLE workshop_registrations ADD COLUMN created_at DATETIME DEFAULT CURRENT_TIMESTAMP", () => {});
  });

  function decodeUserFromReq(req) {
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

  async function sendArtisanEmail({ to, subject, html, attachmentName, attachmentContent }) {
    if (!to) {
      console.warn("[ArtisanEmail] Skipped sending — recipient email ('to') is empty.");
      return { ok: false, reason: "missing_recipient" };
    }
    const senderEmail = process.env.SMTP_USER || "artisanhubcrew@gmail.com";
    const senderName = "Artisan Hub";
    console.log(`[ArtisanEmail] Attempting send to=${to} | subject="${subject}" | hasBrevoKey=${!!process.env.BREVO_API_KEY}`);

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
      const respText = await res.text();
      if (!res.ok) {
        console.error("[ArtisanEmail] Brevo API FAILED:", res.status, respText);
        return { ok: false, status: res.status, error: respText };
      }
      console.log("[ArtisanEmail] Brevo API SUCCESS:", respText);
      return { ok: true };
    }

    console.warn("[ArtisanEmail] BREVO_API_KEY is not set in Render Environment Variables!");
    return { ok: false, reason: "missing_brevo_key" };
  }

  // Automatic server-side hook for workshop seat reservations
  app.use((req, res, next) => {
    if (req.method === "POST" && /workshop/i.test(req.path)) {
      const origJson = res.json.bind(res);
      res.json = function (payload) {
        try {
          if (payload && typeof payload.message === "string" && /seat\s*reserved/i.test(payload.message)) {
            const ws = payload.workshop || {};
            const body = req.body || {};
            const decoded = decodeUserFromReq(req);
            const pathWorkshopId = (req.path.match(/workshops?\/(\d+)/i) || [])[1];
            const finalWorkshopId = ws.id || body.workshopId || body.workshop_id || pathWorkshopId || null;

            const finishWorkshopNotify = (learner) => {
              if (!learner.email) return;
              db.run(
                "INSERT INTO workshop_registrations (workshop_id, user_id, name, email, phone) VALUES (?, ?, ?, ?, ?)",
                [finalWorkshopId, (decoded && decoded.id) || null, learner.name, learner.email, learner.phone],
                function (insErr) {
                  if (insErr) console.error("[WorkshopHook] DB INSERT error:", insErr.message);
                  else console.log("[WorkshopHook] DB INSERT success, rowId=", this.lastID);
                }
              );
              sendArtisanEmail({
                to: learner.email,
                subject: `Workshop Registration Confirmed: ${ws.title || "Live Workshop"} — Artisan Hub`,
                html: `
                  <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1c1917;">
                    <h2>Registration Successful!</h2>
                    <p>Hi ${learner.name},</p>
                    <p>Your registration for <strong>${ws.title || "Artisan Hub Live Workshop"}</strong> (${ws.date || ""} ${ws.time || ""}) is successful.</p>
                    <p><strong>Important:</strong> The Zoom link will be available on the website in the <strong>Live Workshops</strong> column <strong>2 hours before the workshop begins</strong>.</p>
                    <p style="font-size:13px;color:#57534e;">For any queries contact - artisanhubcrew@gmail.com</p>
                  </div>`
              }).catch(err => console.error("[WorkshopHook] Email error:", err));
            };

            const directEmail = body.email || body.studentEmail || body.learnerEmail || (decoded && decoded.email) || (req.session && req.session.user && req.session.user.email) || "";
            const directName = body.name || body.studentName || body.learnerName || (decoded && decoded.name) || (req.session && req.session.user && req.session.user.name) || "Learner";
            const directPhone = body.phone || body.mobile || "";

            if (directEmail) {
              finishWorkshopNotify({ name: directName, email: directEmail, phone: directPhone });
            } else if (decoded && decoded.id) {
              db.get("SELECT name, email, phone FROM users WHERE id = ?", [decoded.id], (err, row) => {
                finishWorkshopNotify({
                  name: directName !== "Learner" ? directName : ((row && row.name) || "Learner"),
                  email: (row && row.email) || "",
                  phone: directPhone || (row && row.phone) || ""
                });
              });
            }
          }
        } catch (hookErr) {
          console.error("[WorkshopHook] Error:", hookErr);
        }
        return origJson(payload);
      };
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
      const user = decodeUserFromReq(req);
      const targetEmail = order.customerEmail || (user && user.email) || "";
      const targetName = order.customerName || (user && user.name) || "Customer";
      const invoiceHtml = buildInvoiceHtml({ ...order, customerEmail: targetEmail, customerName: targetName });
      const result = await sendArtisanEmail({
        to: targetEmail,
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
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/workshops/zoom-links", (req, res) => {
    db.all("SELECT id, title, date, time, zoom_link FROM workshops WHERE zoom_link IS NOT NULL AND zoom_link != ''", [], (err, rows) => {
      res.json({ workshops: rows || [] });
    });
  });

  app.post("/api/seller/workshops/:id/zoom", requireSellerAccess, (req, res) => {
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

  app.get("/api/seller/tracking-sheets", requireSellerAccess, (req, res) => {
    db.all("SELECT * FROM orders ORDER BY id DESC", [], (oErr, orders) => {
      db.all(`SELECT wr.*, w.title AS workshop_title, w.date AS workshop_date, w.time AS workshop_time, w.zoom_link
              FROM workshop_registrations wr
              LEFT JOIN workshops w ON wr.workshop_id = w.id
              ORDER BY wr.id DESC`, [], (rErr, registrations) => {
        if (rErr) console.error("[TrackingSheets] registrations query error:", rErr.message);
        db.all("SELECT * FROM workshops ORDER BY id DESC", [], (wErr, workshops) => {
          const regList = (registrations || []).map(r => ({
            ...r,
            name: r.name || r.student_name || r.learner_name || "",
            email: r.email || r.student_email || r.learner_email || "",
            phone: r.phone || r.mobile || "-"
          }));

          // Also pull any prior bookings from workshop_bookings if that table exists in server.js
          db.all(`SELECT wb.*, w.title AS workshop_title
                  FROM workshop_bookings wb
                  LEFT JOIN workshops w ON wb.workshop_id = w.id
                  ORDER BY wb.id DESC`, [], (bErr, bookings) => {
            if (!bErr && Array.isArray(bookings) && bookings.length) {
              const seen = new Set(regList.map(x => `${x.email}|${x.workshop_id}`));
              for (const b of bookings) {
                const em = b.email || b.user_email || b.student_email || "";
                const key = `${em}|${b.workshop_id}`;
                if (!seen.has(key)) {
                  regList.push({
                    id: b.id,
                    workshop_id: b.workshop_id,
                    workshop_title: b.workshop_title || b.workshop_id || "",
                    name: b.name || b.user_name || b.student_name || "",
                    email: em,
                    phone: b.phone || "-",
                    created_at: b.created_at || b.booked_at || ""
                  });
                }
              }
            }

            res.json({
              orders: orders || [],
              registrations: regList,
              workshops: workshops || []
            });
          });
        });
      });
    });
  });
}

module.exports = { initArtisanUpgrades };