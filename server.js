const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'artisan_hub_studio_secret_2026';

const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';

const mailTransporter =
  SMTP_USER && SMTP_PASS
    ? nodemailer.createTransport({
        service: 'gmail',
        auth: { user: SMTP_USER, pass: SMTP_PASS },
      })
    : null;

const videosUploadDir = path.join(__dirname, 'public', 'uploads', 'videos');
fs.mkdirSync(videosUploadDir, { recursive: true });

app.use(express.json({ limit: '150mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/image', express.static(path.join(__dirname, 'public', 'image')));
app.use('/image', express.static(path.join(__dirname, 'image')));

const db = new sqlite3.Database(path.join(__dirname, 'artisan_hub.db'), (err) => {
  if (err) console.error('Database connection error:', err.message);
  else console.log('Connected to artisan_hub.db');
});

const dbRun = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });

const dbGet = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });

const dbAll = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });

async function initDatabase() {
  const userCols = await dbAll(`PRAGMA table_info(users)`).catch(() => []);
  if (userCols.length > 0 && !userCols.some((c) => c.name === 'password_hash')) {
    await dbRun(`DROP TABLE IF EXISTS users`);
  }

  await dbRun(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS artworks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      price REAL NOT NULL,
      stock INTEGER NOT NULL DEFAULT 5,
      medium TEXT,
      dimensions TEXT,
      image_url TEXT NOT NULL,
      description TEXT
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      items_json TEXT NOT NULL,
      gift_wrap INTEGER NOT NULL DEFAULT 0,
      gift_note TEXT DEFAULT '',
      total_amount REAL NOT NULL,
      paid_amount REAL NOT NULL,
      transaction_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Confirmed',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tag TEXT NOT NULL DEFAULT 'STUDIO LESSON',
      title TEXT NOT NULL,
      duration TEXT DEFAULT 'Self-Paced Lesson',
      video_url TEXT NOT NULL,
      video_type TEXT NOT NULL DEFAULT 'youtube',
      description TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS video_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id TEXT NOT NULL,
      video_title TEXT NOT NULL,
      asker_name TEXT NOT NULL,
      question_text TEXT NOT NULL,
      answer_text TEXT DEFAULT '',
      answered_by TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      answered_at DATETIME
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS workshops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      instructor TEXT NOT NULL,
      date_label TEXT NOT NULL,
      time_label TEXT NOT NULL,
      location_label TEXT NOT NULL,
      fee REAL NOT NULL,
      seats_left INTEGER NOT NULL
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS workshop_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workshop_id INTEGER NOT NULL,
      attendee_name TEXT NOT NULL,
      attendee_email TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS custom_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      medium TEXT NOT NULL,
      dimensions TEXT,
      reference_image TEXT DEFAULT '',
      reference_notes TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const artworkCount = await dbGet('SELECT COUNT(*) as count FROM artworks');
  if (artworkCount.count === 0) {
    const initialArtworks = [
      [
        'Ganesha Acrylic Painting',
        'Paintings',
        1850,
        4,
        'Acrylic on Stretched Canvas',
        '12" x 16"',
        '/image/painting1.jpeg',
        'Acrylic on stretched canvas featuring golden-orange Lord Ganesha against a matte black backdrop.',
      ],
      [
        'Radha Krishna Acrylic Painting',
        'Paintings',
        2200,
        3,
        'Acrylic on Stretched Canvas',
        '14" x 18"',
        '/image/painting2.jpeg',
        'Acrylic canvas capturing Radha and Krishna in side profile bathed in warm golden twilight.',
      ],
      [
        'Shiva Parvati Lotus Painting',
        'Paintings',
        2400,
        2,
        'Acrylic on Stretched Canvas',
        '16" x 16"',
        '/image/cover_paintings.jpeg',
        'Acrylic canvas depicting Shiva and Parvati holding a blooming pink lotus.',
      ],
      [
        'Portrait Graphite Sketch',
        'Sketches',
        1450,
        5,
        'Graphite Pencil on Sketch Paper',
        '11" x 14"',
        '/image/sketch1.jpeg',
        'Graphite pencil portrait with soft tonal shading and intricate detailing.',
      ],
      [
        'Half-Face Ganesha Pencil Sketch',
        'Sketches',
        1650,
        4,
        'Graphite & Charcoal on Paper',
        '10" x 16"',
        '/image/sketch2.jpeg',
        'Monochrome graphite study of Lord Ganesha rendered in a half-face composition.',
      ],
      [
        'Charcoal Portrait Study',
        'Sketches',
        1750,
        3,
        'Graphite & Charcoal on Paper',
        '11" x 14"',
        '/image/cover_sketches.jpeg',
        'Monochrome graphite portrait study with fine tonal depth.',
      ],
      [
        'Daisy Flower Crochet Hair Clips',
        'Crochets',
        350,
        8,
        'Combed Cotton Yarn & Metal Snap Clips',
        'Set of 2 Clips',
        '/image/crochet1.jpeg',
        'Set of two cotton yarn snap hair clips woven in cream with pastel-blue daisy blossoms.',
      ],
      [
        'Burgundy Crochet Bow Keychain',
        'Crochets',
        280,
        10,
        'Mercerized Cotton Yarn & Gold-Tone Clasp',
        '3.5" x 3"',
        '/image/crochet2.jpeg',
        'Deep maroon-burgundy ribbed crochet bow charm fitted with a gold-tone keyring clasp.',
      ],
    ];

    for (const item of initialArtworks) {
      await dbRun(
        `INSERT INTO artworks (title, category, price, stock, medium, dimensions, image_url, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        item
      );
    }
  }

  const userCount = await dbGet('SELECT COUNT(*) as count FROM users');
  if (userCount.count === 0) {
    const buyerPass = await bcrypt.hash('buyer123', 10);
    const sellerPass = await bcrypt.hash('seller123', 10);
    await dbRun(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      ['Riya Collector', 'riya@gmail.com', buyerPass, 'customer']
    );
    await dbRun(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      ['Artisan Studio Admin', 'seller@artisanhub.com', sellerPass, 'seller']
    );
  }
}

initDatabase().catch((err) => console.error('DB Init Error:', err));

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Please sign in or register first.' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Session expired. Please sign in again.' });
    req.user = user;
    next();
  });
}

function normalizeYouTubeEmbed(url) {
  const raw = String(url || '').trim();
  const watchMatch = raw.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{6,})/);
  if (watchMatch) return `https://www.youtube.com/embed/${watchMatch[1]}`;
  return raw;
}

// ==================== AUTH ROUTES ====================
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password, role } = req.body;
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const userRole = role === 'seller' ? 'seller' : 'customer';

    if (!cleanName || cleanName.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const existing = await dbGet('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existing) {
      return res.status(409).json({ error: 'This email is already registered. Switch to Sign In.' });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const result = await dbRun(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [cleanName, cleanEmail, passwordHash, userRole]
    );

    const user = { id: result.lastID, name: cleanName, email: cleanEmail, role: userRole };
    const token = jwt.sign(user, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ token, user });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed: ' + err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password, expectedRole } = req.body;
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!isValidEmail(cleanEmail) || !password) {
      return res.status(400).json({ error: 'Please enter a valid email and password.' });
    }

    const dbUser = await dbGet('SELECT * FROM users WHERE email = ?', [cleanEmail]);
    if (!dbUser) {
      return res.status(401).json({ error: 'No account found with this email. Click Create Account first.' });
    }

    const validPass = await bcrypt.compare(String(password), dbUser.password_hash);
    if (!validPass) {
      return res.status(401).json({ error: 'Incorrect password. Please try again.' });
    }

    if (expectedRole === 'seller' && dbUser.role !== 'seller') {
      return res.status(403).json({
        error: 'This is a Buyer account. Please sign in with a Seller account or create one.',
      });
    }

    const user = { id: dbUser.id, name: dbUser.name, email: dbUser.email, role: dbUser.role };
    const token = jwt.sign(user, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed: ' + err.message });
  }
});

// ==================== ARTWORKS & SELLER STOCK ====================
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.get('/api/artworks', authenticateToken, async (req, res) => {
  try {
    const artworks = await dbAll('SELECT * FROM artworks ORDER BY id ASC');
    res.json(artworks);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load artworks.' });
  }
});
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.post('/api/artworks', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'seller') return res.status(403).json({ error: 'Seller access required.' });
    const { title, category, price, stock, medium, dimensions, image_url, description } = req.body;
    if (!title || !category || Number(price) <= 0) {
      return res.status(400).json({ error: 'Title, category, and valid price are required.' });
    }

    const fallbackImg =
      category === 'Sketches'
        ? '/image/sketch1.jpeg'
        : category === 'Crochets'
        ? '/image/crochet1.jpeg'
        : '/image/painting1.jpeg';

    const result = await dbRun(
      `INSERT INTO artworks (title, category, price, stock, medium, dimensions, image_url, description)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(title).trim(),
        String(category).trim(),
        Number(price),
        Math.max(0, parseInt(stock, 10) || 0),
        String(medium || 'Studio Piece').trim(),
        String(dimensions || 'Standard Size').trim(),
        String(image_url || fallbackImg).trim(),
        String(description || 'Original piece from Artisan Hub.').trim(),
      ]
    );

    const created = await dbGet('SELECT * FROM artworks WHERE id = ?', [result.lastID]);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: 'Failed to add artwork.' });
  }
});
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.post('/api/artworks/upload-image', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'seller') return res.status(403).json({ error: 'Seller access required.' });
    const { fileName, dataUrl } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ error: 'Please select a valid image file.' });
    }
    const match = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) return res.status(400).json({ error: 'Invalid image encoding.' });
    const ext = match[1].replace('jpeg', 'jpg').replace('+xml', '');
    const safeBase = String(fileName || 'artwork').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'artwork';
    const finalName = `${Date.now()}-${safeBase}.${ext}`;
    const imgDir = require('path').join(__dirname, 'public', 'image');
    if (!fs.existsSync(imgDir)) fs.mkdirSync(imgDir, { recursive: true });
    fs.writeFileSync(require('path').join(imgDir, finalName), Buffer.from(match[2], 'base64'));
    res.json({ image_url: `/image/${finalName}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to upload image: ' + err.message });
  }
});

app.put('/api/artworks/:id', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'seller') return res.status(403).json({ error: 'Seller access required.' });
    const artworkId = parseInt(req.params.id, 10);
    const cleanTitle = String((req.body && req.body.title) || '').trim();
    if (!cleanTitle) return res.status(400).json({ error: 'Artwork title cannot be empty.' });
    await dbRun('UPDATE artworks SET title = ? WHERE id = ?', [cleanTitle, artworkId]);
    const updated = await dbGet('SELECT * FROM artworks WHERE id = ?', [artworkId]);
    if (!updated) return res.status(404).json({ error: 'Artwork not found.' });
    res.json({ message: 'Artwork renamed successfully.', artwork: updated });
  } catch (err) {
    res.status(500).json({ error: 'Failed to rename artwork.' });
  }
});

app.delete('/api/artworks/:id', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'seller') return res.status(403).json({ error: 'Seller access required.' });
    const artworkId = parseInt(req.params.id, 10);
    const existing = await dbGet('SELECT * FROM artworks WHERE id = ?', [artworkId]);
    if (!existing) return res.status(404).json({ error: 'Artwork not found.' });
    await dbRun('DELETE FROM artworks WHERE id = ?', [artworkId]);
    res.json({ message: `Removed "${existing.title}".`, id: artworkId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete artwork.' });
  }
});

app.put('/api/artworks/:id/stock', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'seller') return res.status(403).json({ error: 'Seller access required.' });
    const artworkId = parseInt(req.params.id, 10);
    const newStock = parseInt(req.body.stock, 10);
    if (isNaN(newStock) || newStock < 0) {
      return res.status(400).json({ error: 'Stock quantity must be 0 or greater.' });
    }
    await dbRun('UPDATE artworks SET stock = ? WHERE id = ?', [newStock, artworkId]);
    const updated = await dbGet('SELECT * FROM artworks WHERE id = ?', [artworkId]);
    res.json({ message: 'Stock updated successfully.', artwork: updated });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update stock.' });
  }
});

// ==================== VIDEOS (SELLER UPLOAD & DELETE ONLY) ====================
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.get('/api/videos', authenticateToken, async (req, res) => {
  try {
    const videos = await dbAll('SELECT * FROM videos ORDER BY id DESC');
    res.json(videos);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load videos.' });
  }
});
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.post('/api/videos', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'seller') return res.status(403).json({ error: 'Seller access required.' });
    const { tag, title, duration, video_url, video_file_data, video_file_name, description } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Video title is required.' });
    }

    let finalUrl = '';
    let videoType = 'youtube';

    if (video_file_data && String(video_file_data).startsWith('data:video/')) {
      const matches = String(video_file_data).match(/^data:(video\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!matches) {
        return res.status(400).json({ error: 'Invalid video file format.' });
      }
      const extFromMime = matches[1].split('/')[1].replace('quicktime', 'mov');
      const safeExt = (video_file_name && path.extname(video_file_name)) || `.${extFromMime}`;
      const savedFileName = `lesson_${Date.now()}${safeExt}`;
      const savedFilePath = path.join(videosUploadDir, savedFileName);
      fs.writeFileSync(savedFilePath, Buffer.from(matches[2], 'base64'));
      finalUrl = `/uploads/videos/${savedFileName}`;
      videoType = 'local';
    } else if (video_url && String(video_url).trim()) {
      finalUrl = normalizeYouTubeEmbed(video_url);
      videoType = finalUrl.endsWith('.mp4') || finalUrl.endsWith('.webm') ? 'local' : 'youtube';
    } else {
      return res.status(400).json({ error: 'Upload a video file or paste a video URL.' });
    }

    const result = await dbRun(
      `INSERT INTO videos (tag, title, duration, video_url, video_type, description)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        String(tag || 'STUDIO LESSON').trim().toUpperCase(),
        String(title).trim(),
        String(duration || 'Self-Paced Lesson').trim(),
        finalUrl,
        videoType,
        String(description || '').trim(),
      ]
    );

    const created = await dbGet('SELECT * FROM videos WHERE id = ?', [result.lastID]);
    res.status(201).json(created);
  } catch (err) {
    console.error('Upload video error:', err);
    res.status(500).json({ error: 'Failed to publish video.' });
  }
});
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.delete('/api/videos/:id', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'seller') return res.status(403).json({ error: 'Seller access required.' });
    const videoId = parseInt(req.params.id, 10);
    const existing = await dbGet('SELECT * FROM videos WHERE id = ?', [videoId]);
    if (!existing) return res.status(404).json({ error: 'Video not found.' });

    if (existing.video_type === 'local' && existing.video_url.startsWith('/uploads/videos/')) {
      const diskPath = path.join(__dirname, 'public', existing.video_url);
      if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
    }

    await dbRun('DELETE FROM videos WHERE id = ?', [videoId]);
    await dbRun('DELETE FROM video_questions WHERE video_id = ?', [String(videoId)]);
    res.json({ message: 'Video deleted.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete video.' });
  }
});

// ==================== ORDERS & CONFIRMATION EMAIL ====================
function buildInvoiceEmailHtml(order, items) {
  const rowsHtml = items
    .map(
      (item) => `
      <tr>
        <td style="padding:10px;border-bottom:1px solid #e6dfd5;">${item.title} (${item.category})</td>
        <td style="padding:10px;border-bottom:1px solid #e6dfd5;text-align:center;">${item.quantity}</td>
        <td style="padding:10px;border-bottom:1px solid #e6dfd5;text-align:right;">ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹${Number(item.price).toLocaleString('en-IN')}</td>
        <td style="padding:10px;border-bottom:1px solid #e6dfd5;text-align:right;">ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹${Number(item.subtotal).toLocaleString('en-IN')}</td>
      </tr>`
    )
    .join('');

  return `
  <div style="font-family:Georgia,serif;max-width:640px;margin:0 auto;background:#fcf9f4;border:1px solid #dfd3c3;border-radius:10px;overflow:hidden;color:#2c221e;">
    <div style="background:#3e2723;color:#fcf9f4;padding:24px 28px;">
      <h1 style="margin:0;font-size:24px;">Artisan Hub ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â Order Confirmation & Invoice</h1>
      <p style="margin:6px 0 0;font-size:13px;color:#e6d5c3;">Sketch ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ Crochet ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ Paint ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ Learn</p>
    </div>
    <div style="padding:24px 28px;">
      <p>Dear <strong>${order.customer_name}</strong>,</p>
      <p>Your exact-amount UPI payment has been verified and your order is confirmed.</p>
      <div style="background:#f5efe6;border:1px solid #e2d5c4;border-radius:8px;padding:14px 18px;margin:18px 0;font-size:13px;line-height:1.7;">
        <div><strong>Order ID:</strong> ${order.order_code}</div>
        <div><strong>Order Date:</strong> ${order.created_at}</div>
        <div><strong>UPI Transaction ID (UTR):</strong> ${order.transaction_id}</div>
        <div><strong>Exact Amount Paid:</strong> ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹${Number(order.paid_amount).toLocaleString('en-IN')}</div>
        <div><strong>Gift Wrap:</strong> ${order.gift_wrap ? 'Yes ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â Free (ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹0)' : 'No'}</div>
        ${order.gift_wrap && order.gift_note ? `<div><strong>Gift Note:</strong> "${order.gift_note}"</div>` : ''}
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin:16px 0;">
        <thead>
          <tr style="background:#efe6d8;text-align:left;">
            <th style="padding:10px;">Artwork</th>
            <th style="padding:10px;text-align:center;">Qty</th>
            <th style="padding:10px;text-align:right;">Price</th>
            <th style="padding:10px;text-align:right;">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr style="font-weight:bold;font-size:15px;background:#f7f1e8;">
            <td colspan="3" style="padding:12px;">Total Exact Amount Paid</td>
            <td style="padding:12px;text-align:right;">ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹${Number(order.paid_amount).toLocaleString('en-IN')}</td>
          </tr>
        </tbody>
      </table>
      <div style="background:#fff4e5;border-left:4px solid #b85d19;padding:12px 16px;margin-top:20px;font-size:13px;">
        <strong>Cancellation Policy:</strong> Cancellation is possible within <strong>24 hours of order confirmation</strong>.
      </div>
    </div>
  </div>`;
}
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.post('/api/orders', authenticateToken, async (req, res) => {
  try {
    const { items, transaction_id, paid_amount, gift_wrap, gift_note } = req.body;
    const cleanUtr = String(transaction_id || '').trim();

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Your cart is empty.' });
    }
    if (!cleanUtr || cleanUtr.length < 8 || !/^[a-zA-Z0-9]+$/.test(cleanUtr)) {
      return res.status(400).json({
        error: 'Please enter a valid UPI Transaction ID / UTR (at least 8 alphanumeric characters).',
      });
    }

    let calculatedTotal = 0;
    const verifiedItems = [];

    for (const cartItem of items) {
      const artwork = await dbGet('SELECT * FROM artworks WHERE id = ?', [cartItem.id]);
      if (!artwork) return res.status(404).json({ error: `Artwork ID ${cartItem.id} not found.` });

      const qty = parseInt(cartItem.quantity, 10);
      if (isNaN(qty) || qty <= 0) return res.status(400).json({ error: `Invalid quantity for "${artwork.title}".` });
      if (artwork.stock < qty) {
        return res.status(400).json({ error: `Insufficient stock for "${artwork.title}". Only ${artwork.stock} left.` });
      }

      const subtotal = artwork.price * qty;
      calculatedTotal += subtotal;
      verifiedItems.push({
        id: artwork.id,
        title: artwork.title,
        category: artwork.category,
        price: artwork.price,
        quantity: qty,
        subtotal,
      });
    }

    const numericPaid = Number(paid_amount);
    if (Math.abs(numericPaid - calculatedTotal) > 0.01) {
      return res.status(400).json({ error: `Exact payment mismatch. Required amount is ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹${calculatedTotal}.` });
    }

    for (const item of verifiedItems) {
      await dbRun('UPDATE artworks SET stock = stock - ? WHERE id = ?', [item.quantity, item.id]);
    }

    const orderCode = `AH-${Date.now().toString().slice(-6)}`;
    const isGiftWrap = gift_wrap ? 1 : 0;
    const cleanGiftNote = isGiftWrap ? String(gift_note || '').trim().slice(0, 220) : '';
    const createdAt = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

    const insertResult = await dbRun(
      `INSERT INTO orders (order_code, user_id, customer_name, customer_email, items_json, gift_wrap, gift_note, total_amount, paid_amount, transaction_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderCode,
        req.user.id,
        req.user.name,
        req.user.email,
        JSON.stringify(verifiedItems),
        isGiftWrap,
        cleanGiftNote,
        calculatedTotal,
        numericPaid,
        cleanUtr,
        createdAt,
      ]
    );

    const savedOrder = {
      id: insertResult.lastID,
      order_code: orderCode,
      customer_name: req.user.name,
      customer_email: req.user.email,
      items: verifiedItems,
      gift_wrap: Boolean(isGiftWrap),
      gift_note: cleanGiftNote,
      total_amount: calculatedTotal,
      paid_amount: numericPaid,
      transaction_id: cleanUtr,
      created_at: createdAt,
    };

    const emailSubject = `Artisan Hub ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â Order Confirmed (${orderCode}) & Official Invoice`;
    const emailHtml = buildInvoiceEmailHtml(savedOrder, verifiedItems);

    if (mailTransporter) {
      try {
        await mailTransporter.sendMail({
          from: `"Artisan Hub Studio" <${SMTP_USER}>`,
          to: req.user.email,
          subject: emailSubject,
          html: emailHtml,
        });
        emailStatus = 'sent';
      } catch (mailErr) {
        console.error('SMTP send failed:', mailErr.message);
        emailStatus = 'simulated';
      }
    }

    res.status(201).json({
      message: 'Payment verified and order confirmed!',
      order: savedOrder,
      email: { status: emailStatus, to: req.user.email, subject: emailSubject },
    });
  } catch (err) {
    console.error('Order error:', err);
    res.status(500).json({ error: 'Could not complete order. Please try again.' });
  }
});
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.get('/api/orders', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'seller') return res.status(403).json({ error: 'Seller access required.' });
    const orders = await dbAll('SELECT * FROM orders ORDER BY id DESC LIMIT 30');
    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load orders.' });
  }
});

// ==================== VIDEO Q&A CHATBOX ====================
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.get('/api/video-questions', authenticateToken, async (req, res) => {
  try {
    const videoId = String(req.query.video_id || '').trim();
    const rows = videoId
      ? await dbAll('SELECT * FROM video_questions WHERE video_id = ? ORDER BY id ASC', [videoId])
      : await dbAll('SELECT * FROM video_questions ORDER BY id ASC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load video Q&A.' });
  }
});
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.post('/api/video-questions', authenticateToken, async (req, res) => {
  try {
    const { video_id, video_title, question_text } = req.body;
    const cleanQuestion = String(question_text || '').trim();
    if (!video_id || !cleanQuestion) {
      return res.status(400).json({ error: 'Please write a question before sending.' });
    }
    const result = await dbRun(
      `INSERT INTO video_questions (video_id, video_title, asker_name, question_text) VALUES (?, ?, ?, ?)`,
      [String(video_id).trim(), String(video_title || 'Studio Video Lesson').trim(), req.user.name, cleanQuestion]
    );
    const created = await dbGet('SELECT * FROM video_questions WHERE id = ?', [result.lastID]);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: 'Failed to post question.' });
  }
});
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.put('/api/video-questions/:id/answer', authenticateToken, async (req, res) => {
  try {
    const qId = parseInt(req.params.id, 10);
    const cleanAnswer = String(req.body.answer_text || '').trim();
    if (!cleanAnswer) return res.status(400).json({ error: 'Please enter an answer.' });

    const responder = req.user.role === 'seller' ? `${req.user.name} (Seller)` : req.user.name;
    await dbRun(
      `UPDATE video_questions SET answer_text = ?, answered_by = ?, answered_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [cleanAnswer, responder, qId]
    );
    const updated = await dbGet('SELECT * FROM video_questions WHERE id = ?', [qId]);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to save answer.' });
  }
});

// ==================== WORKSHOPS (SELLER-ONLY CREATION) ====================
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.get('/api/workshops', async (req, res) => {
  try {
    const workshops = await dbAll('SELECT * FROM workshops ORDER BY id DESC');
    res.json(workshops);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load workshops.' });
  }
});
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.post('/api/workshops', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'seller') return res.status(403).json({ error: 'Seller access required.' });
    const { title, instructor, date_label, time_label, location_label, fee, seats_left } = req.body;
    if (!title || !date_label || !time_label) {
      return res.status(400).json({ error: 'Workshop title, date, and time are required.' });
    }

    const result = await dbRun(
      `INSERT INTO workshops (title, instructor, date_label, time_label, location_label, fee, seats_left)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        String(title).trim(),
        String(instructor || req.user.name).trim(),
        String(date_label).trim(),
        String(time_label).trim(),
        String(location_label || 'Artisan Hub Studio & Live Zoom').trim(),
        Math.max(0, Number(fee) || 0),
        Math.max(1, parseInt(seats_left, 10) || 10),
      ]
    );

    const created = await dbGet('SELECT * FROM workshops WHERE id = ?', [result.lastID]);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: 'Could not publish workshop.' });
  }
});
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.delete('/api/workshops/:id', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'seller') return res.status(403).json({ error: 'Seller access required.' });
    await dbRun('DELETE FROM workshops WHERE id = ?', [parseInt(req.params.id, 10)]);
    res.json({ message: 'Workshop removed.' });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete workshop.' });
  }
});
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.post('/api/workshops/:id/book', async (req, res) => {
  try {
    const workshopId = parseInt(req.params.id, 10);
    const { name, email } = req.body;
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanName || !isValidEmail(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide your name and a valid email address.' });
    }

    const ws = await dbGet('SELECT w.*, z.zoom_link FROM workshops w LEFT JOIN workshop_zoom_links z ON w.id = z.workshop_id WHERE w.id = ?', [workshopId]);
    if (!ws) return res.status(404).json({ error: 'Workshop not found.' });
    if (ws.seats_left <= 0) return res.status(400).json({ error: 'This workshop is fully booked.' });

    await dbRun('UPDATE workshops SET seats_left = seats_left - 1 WHERE id = ?', [workshopId]);
    await dbRun(
      'INSERT INTO workshop_bookings (workshop_id, attendee_name, attendee_email) VALUES (?, ?, ?)',
      [workshopId, cleanName, cleanEmail]
    );
    let emailStatus = null; if (app.locals.sendWorkshopConfirmation) { emailStatus = await app.locals.sendWorkshopConfirmation({ workshopId, name: cleanName, email: cleanEmail, workshopObj: ws }); }

    const updated = await dbGet('SELECT w.*, z.zoom_link FROM workshops w LEFT JOIN workshop_zoom_links z ON w.id = z.workshop_id WHERE w.id = ?', [workshopId]);
    const joinText = ws.zoom_link ? ` Join Link: ${ws.zoom_link}` : ' The live link will be emailed to you shortly.';
    res.json({ message: `Seat reserved for "${ws.title}"!${joinText}`, workshop: updated, zoom_link: ws.zoom_link || '', emailStatus });
  } catch (err) {
    res.status(500).json({ error: 'Could not reserve workshop seat.' });
  }
});

// ==================== CUSTOM COMMISSIONS WITH REFERENCE IMAGE ====================
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.post('/api/custom-requests', async (req, res) => {
  try {
    const { name, email, medium, dimensions, reference_image, notes } = req.body;
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanNotes = String(notes || '').trim();

    if (!cleanName || !isValidEmail(cleanEmail) || !cleanNotes) {
      return res.status(400).json({ error: 'Please provide your name, a valid email, and commission details.' });
    }

    await dbRun(
      `INSERT INTO custom_requests (customer_name, customer_email, medium, dimensions, reference_image, reference_notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        cleanName,
        cleanEmail,
        String(medium || 'Custom Painting'),
        String(dimensions || ''),
        String(reference_image || ''),
        cleanNotes,
      ]
    );

    res.status(201).json({
      message: 'Custom commission inquiry & reference received! The seller will contact you within 24 hours.',
    });
  } catch (err) {
    res.status(500).json({ error: 'Could not submit commission request.' });
  }
});
require('./email-zoom-upgrade').initArtisanUpgrades(app, db);
app.get('/api/custom-requests', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'seller') return res.status(403).json({ error: 'Seller access required.' });
    const list = await dbAll('SELECT * FROM custom_requests ORDER BY id DESC');
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load custom commission requests.' });
  }
});
app.listen(PORT, () => {
  console.log(`Artisan Hub server running at http://localhost:${PORT}`);
});