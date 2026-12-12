-- Users & Sellers Table
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('customer', 'seller')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Artworks & Inventory Table
CREATE TABLE IF NOT EXISTS artworks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id INTEGER,
  category VARCHAR(50) NOT NULL CHECK (category IN ('paintings', 'sketches', 'crochets')),
  title VARCHAR(150) NOT NULL,
  artist VARCHAR(100) NOT NULL,
  price DECIMAL(10, 2) NOT NULL,
  stock INTEGER NOT NULL DEFAULT 1,
  image_url TEXT NOT NULL,
  story TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE SET NULL
);

-- Orders Table
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  buyer_id INTEGER NOT NULL,
  artwork_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  total_price DECIMAL(10, 2) NOT NULL,
  status VARCHAR(30) DEFAULT 'Confirmed',
  ordered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (buyer_id) REFERENCES users(id),
  FOREIGN KEY (artwork_id) REFERENCES artworks(id)
);

-- Live Workshop Registrations Table
CREATE TABLE IF NOT EXISTS workshop_registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL,
  workshop_title VARCHAR(150) DEFAULT 'Live Craft & Shading Masterclass',
  registered_at DATETIME DEFAULT CURRENT_TIMESTAMP
);