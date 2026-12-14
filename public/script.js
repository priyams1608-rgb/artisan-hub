document.addEventListener('DOMContentLoaded', () => {
  let currentUser = JSON.parse(localStorage.getItem('ah_user') || 'null');
  let authToken = localStorage.getItem('ah_token') || '';
  let artworks = [];
  let videoLessons = [];
  let activeVideo = null;
  let cart = JSON.parse(localStorage.getItem('ah_cart') || '[]');
  let currentGalleryFilter = 'All';
  let pendingDestinationAfterLogin = { type: 'gallery', category: 'All' };
  let customerAuthMode = 'login';
  let sellerAuthMode = 'login';
  let lastConfirmedOrder = null;
  let commissionRefImageDataUrl = '';

  const tourPages = [
    {
      kicker: 'CHAPTER I OF IV',
      leftNum: 'Page 01',
      rightNum: 'Page 02',
      image: '/image/painting1.jpeg',
      caption: 'Original Acrylic Paintings, Graphite Sketches & Handmade Crochets',
      title: 'Curated Studio Storefront',
      story:
        'Sign in or register to browse live studio availability, add complimentary gift wrap at checkout, and pay via exact-amount UPI.',
      highlights: [
        'Live stock counts updated directly by studio artists',
        'Complimentary gift wrap option (₹0)',
        'Instant downloadable official invoice & 24-hour cancellation window',
      ],
      ctaLabel: 'Browse Original Artworks →',
      action: () => requireLoginThenNavigate({ type: 'gallery', category: 'All' }),
    },
    {
      kicker: 'CHAPTER II OF IV',
      leftNum: 'Page 03',
      rightNum: 'Page 04',
      image: '/image/sketch1.jpeg',
      caption: 'Custom Graphite Portraits, Canvas Paintings & Crochet Keepsakes',
      title: 'Bespoke Studio Commissions',
      story:
        'Share a reference photo and collaborate directly with our studio to commission a custom portrait sketch, canvas painting, or crochet piece.',
      highlights: [
        'Upload your own reference photo with your inquiry',
        'Choose Acrylic Painting, Graphite Portrait, or Cotton Crochet',
        'Direct response within 24 hours of inquiry',
      ],
      ctaLabel: 'Request Custom Artwork →',
      action: () => openModal('customCommissionModal'),
    },
    {
      kicker: 'CHAPTER III OF IV',
      leftNum: 'Page 05',
      rightNum: 'Page 06',
      image: '/image/painting2.jpeg',
      caption: 'Video Masterclasses Uploaded by Our Studio Seller',
      title: 'Learn Through Video & Studio Q&A',
      story:
        'Sign in or register to watch studio video lessons uploaded by our seller—and post your questions in the lesson Q&A chatbox.',
      highlights: [
        'Original studio videos managed directly by the seller',
        'Built-in Studio Q&A Chatbox on every video lesson',
        'Direct answers from Artisan Hub studio instructors',
      ],
      ctaLabel: 'Open Video Masterclasses →',
      action: () => requireLoginThenNavigate({ type: 'video' }),
    },
    {
      kicker: 'CHAPTER IV OF IV',
      leftNum: 'Page 07',
      rightNum: 'Page 08',
      image: '/image/crochet1.jpeg',
      caption: 'Seller-Hosted Live Craft Workshops',
      title: 'Learn Through Live Workshops',
      story:
        'Check upcoming workshops scheduled directly by our studio seller and reserve your seat with instant confirmation.',
      highlights: [
        'Live interactive sessions hosted by the seller',
        'Real-time seat counter and instant booking confirmation',
        'Scheduled directly from the Seller Studio Dashboard',
      ],
      ctaLabel: 'View Live Workshops →',
      action: () => openWorkshopAcademy(),
    },
  ];
  let currentTourPage = 0;

  function showToast(msg) {
    const toast = document.getElementById('toastNotification');
    toast.textContent = msg;
    toast.classList.remove('hidden');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.add('hidden'), 3400);
  }

  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
  });

  function switchView(viewId) {
    document.querySelectorAll('.view-section').forEach((sec) => sec.classList.remove('active'));
    document.getElementById(viewId).classList.add('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function syncAuthUI() {
    const userBadge = document.getElementById('userBadge');
    const loginHeaderBtn = document.getElementById('openLoginHeaderBtn');
    const logoutBtn = document.getElementById('logoutBtn');
    const sellerDashBtn = document.getElementById('openSellerDashBtn');
    const sellerVideoManageBtn = document.getElementById('sellerGoUploadVideoBtn');

    if (currentUser && authToken) {
      userBadge.textContent = `${currentUser.name} (${currentUser.role === 'seller' ? 'Seller' : 'Member'})`;
      userBadge.classList.remove('hidden');
      loginHeaderBtn.classList.add('hidden');
      logoutBtn.classList.remove('hidden');
      if (currentUser.role === 'seller') {
        sellerDashBtn.classList.remove('hidden');
        if (sellerVideoManageBtn) sellerVideoManageBtn.classList.remove('hidden');
      } else {
        sellerDashBtn.classList.add('hidden');
        if (sellerVideoManageBtn) sellerVideoManageBtn.classList.add('hidden');
      }
    } else {
      userBadge.classList.add('hidden');
      loginHeaderBtn.classList.remove('hidden');
      logoutBtn.classList.add('hidden');
      sellerDashBtn.classList.add('hidden');
      if (sellerVideoManageBtn) sellerVideoManageBtn.classList.add('hidden');
    }
  }

  function saveAuthSession(token, user) {
    authToken = token;
    currentUser = user;
    localStorage.setItem('ah_token', token);
    localStorage.setItem('ah_user', JSON.stringify(user));
    syncAuthUI();
  }

  function clearAuthSession() {
    authToken = '';
    currentUser = null;
    localStorage.removeItem('ah_token');
    localStorage.removeItem('ah_user');
    syncAuthUI();
    switchView('homeView');
    showToast('Signed out.');
  }

  document.getElementById('logoutBtn').addEventListener('click', clearAuthSession);

  // ==================== STRICT LOGIN GATE FOR GALLERY & VIDEOS ====================
  function requireLoginThenNavigate(destination) {
    if (currentUser && authToken) {
      if (destination.type === 'video') {
        openVideoAcademy();
      } else {
        currentGalleryFilter = destination.category || 'All';
        openGalleryView();
      }
      return;
    }

    pendingDestinationAfterLogin = destination;
    setCustomerAuthMode('login');
    document.getElementById('custAuthError').classList.add('hidden');
    openModal('customerAuthModal');
  }

  document.getElementById('openLoginHeaderBtn').addEventListener('click', () => {
    pendingDestinationAfterLogin = { type: 'gallery', category: 'All' };
    setCustomerAuthMode('login');
    document.getElementById('custAuthError').classList.add('hidden');
    openModal('customerAuthModal');
  });

  document.querySelectorAll('.back-home-btn, #brandHomeLink').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      switchView('homeView');
    });
  });

  document.querySelectorAll('.nav-link').forEach((link) => {
    link.addEventListener('click', () => switchView('homeView'));
  });

  document
    .getElementById('browseArtworkHeroBtn')
    .addEventListener('click', () => requireLoginThenNavigate({ type: 'gallery', category: 'All' }));

  document.querySelectorAll('.category-browse-btn').forEach((btn) => {
    btn.addEventListener('click', () =>
      requireLoginThenNavigate({ type: 'gallery', category: btn.getAttribute('data-category') })
    );
  });

  document
    .getElementById('openVideoAcademyBtn')
    .addEventListener('click', () => requireLoginThenNavigate({ type: 'video' }));

  document.getElementById('sellerGoUploadVideoBtn').addEventListener('click', () => {
    openSellerDashboard();
    document.getElementById('addVideoPanel').classList.remove('hidden');
  });

  document.getElementById('openCustomCommissionBtn').addEventListener('click', () => {
    commissionRefImageDataUrl = '';
    document.getElementById('commRefPreviewWrap').classList.add('hidden');
    document.getElementById('commFeedback').classList.add('hidden');
    openModal('customCommissionModal');
  });

  document.getElementById('openPolicyFooterBtn').addEventListener('click', () => openModal('cancellationPolicyModal'));

  // ==================== BOOK SLIDER ====================
  function renderTourPage(index) {
    const frame = document.getElementById('storybookFrame');
    frame.classList.add('flipping');
    setTimeout(() => {
      currentTourPage = (index + tourPages.length) % tourPages.length;
      const page = tourPages[currentTourPage];
      document.getElementById('tourLeftPageNum').textContent = page.leftNum;
      document.getElementById('tourRightPageNum').textContent = page.rightNum;
      document.getElementById('tourPageImage').src = page.image;
      document.getElementById('tourPageCaption').textContent = page.caption;
      document.getElementById('tourChapterKicker').textContent = page.kicker;
      document.getElementById('tourPageTitle').textContent = page.title;
      document.getElementById('tourPageStory').textContent = page.story;
      document.getElementById('bookSpreadIndicator').textContent = `Spread ${currentTourPage + 1} of ${tourPages.length}`;
      document.getElementById('tourPageHighlights').innerHTML = page.highlights.map((h) => `<li>${h}</li>`).join('');
      const actionBtn = document.getElementById('tourPageActionBtn');
      actionBtn.textContent = page.ctaLabel;
      actionBtn.onclick = page.action;
      document.querySelectorAll('.chapter-tab').forEach((tab, idx) => {
        tab.classList.toggle('active', idx === currentTourPage);
      });
      frame.classList.remove('flipping');
    }, 150);
  }

  document.getElementById('prevBookPageBtn').addEventListener('click', () => renderTourPage(currentTourPage - 1));
  document.getElementById('nextBookPageBtn').addEventListener('click', () => renderTourPage(currentTourPage + 1));
  document.querySelectorAll('.chapter-tab').forEach((tab) => {
    tab.addEventListener('click', () => renderTourPage(parseInt(tab.getAttribute('data-page'), 10)));
  });

  // ==================== BUYER SIGN IN & CREATE ACCOUNT ====================
  function setCustomerAuthMode(mode) {
    customerAuthMode = mode;
    const isReg = mode === 'register';
    document.getElementById('custLoginTabBtn').classList.toggle('active', !isReg);
    document.getElementById('custRegisterTabBtn').classList.toggle('active', isReg);
    document.getElementById('custNameFieldGroup').classList.toggle('hidden', !isReg);
    document.getElementById('custAuthName').required = isReg;
    document.getElementById('customerAuthHeading').textContent = isReg
      ? 'Create Your Account'
      : 'Sign In to Continue';
    document.getElementById('custAuthSubmitBtn').textContent = isReg ? 'Create Account' : 'Sign In';
  }

  document.getElementById('custLoginTabBtn').addEventListener('click', () => setCustomerAuthMode('login'));
  document.getElementById('custRegisterTabBtn').addEventListener('click', () => setCustomerAuthMode('register'));

  document.getElementById('customerAuthForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('custAuthError');
    const submitBtn = document.getElementById('custAuthSubmitBtn');
    errEl.classList.add('hidden');

    const name = document.getElementById('custAuthName').value.trim();
    const email = document.getElementById('custAuthEmail').value.trim();
    const password = document.getElementById('custAuthPassword').value;

    const endpoint = customerAuthMode === 'register' ? '/api/auth/register' : '/api/auth/login';
    const payload =
      customerAuthMode === 'register'
        ? { name, email, password, role: 'customer' }
        : { email, password };

    submitBtn.disabled = true;
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Authentication failed.');

      saveAuthSession(data.token, data.user);
      closeModal('customerAuthModal');
      showToast(`Welcome, ${data.user.name}!`);

      if (pendingDestinationAfterLogin && pendingDestinationAfterLogin.type === 'video') {
        openVideoAcademy();
      } else {
        currentGalleryFilter =
          (pendingDestinationAfterLogin && pendingDestinationAfterLogin.category) || 'All';
        openGalleryView();
      }
      pendingDestinationAfterLogin = { type: 'gallery', category: 'All' };
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
    }
  });

  // ==================== SELLER SIGN IN & CREATE SELLER ACCOUNT ====================
  function setSellerAuthMode(mode) {
    sellerAuthMode = mode;
    const isReg = mode === 'register';
    document.getElementById('sellerLoginTabBtn').classList.toggle('active', !isReg);
    document.getElementById('sellerRegisterTabBtn').classList.toggle('active', isReg);
    document.getElementById('sellerNameFieldGroup').classList.toggle('hidden', !isReg);
    document.getElementById('sellerAuthName').required = isReg;
    document.getElementById('sellerAuthHeading').textContent = isReg
      ? 'Create Seller Account'
      : 'Seller Studio Sign In';
    document.getElementById('sellerAuthSubmitBtn').textContent = isReg
      ? 'Create Seller Account'
      : 'Sign In as Seller';
  }

  document.getElementById('sellerLoginTabBtn').addEventListener('click', () => setSellerAuthMode('login'));
  document.getElementById('sellerRegisterTabBtn').addEventListener('click', () => setSellerAuthMode('register'));

  document.getElementById('openSellerLoginFooterBtn').addEventListener('click', () => {
    if (currentUser && currentUser.role === 'seller') {
      openSellerDashboard();
      return;
    }
    setSellerAuthMode('login');
    document.getElementById('sellerAuthError').classList.add('hidden');
    openModal('sellerAuthModal');
  });

  document.getElementById('openSellerDashBtn').addEventListener('click', () => openSellerDashboard());

  document.getElementById('sellerAuthForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('sellerAuthError');
    const submitBtn = document.getElementById('sellerAuthSubmitBtn');
    errEl.classList.add('hidden');

    const name = document.getElementById('sellerAuthName').value.trim();
    const email = document.getElementById('sellerAuthEmail').value.trim();
    const password = document.getElementById('sellerAuthPassword').value;

    const endpoint = sellerAuthMode === 'register' ? '/api/auth/register' : '/api/auth/login';
    const payload =
      sellerAuthMode === 'register'
        ? { name, email, password, role: 'seller' }
        : { email, password, expectedRole: 'seller' };

    submitBtn.disabled = true;
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Seller authentication failed.');

      saveAuthSession(data.token, data.user);
      closeModal('sellerAuthModal');
      showToast(`Seller studio active: ${data.user.name}`);
      openSellerDashboard();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
    }
  });

  // ==================== GALLERY ====================
  async function fetchArtworks() {
    if (!authToken) return;
    const res = await fetch('/api/artworks', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.status === 401 || res.status === 403) {
      clearAuthSession();
      return;
    }
    artworks = await res.json();
    renderGallery();
    if (currentUser && currentUser.role === 'seller') renderSellerStockTable();
  }

  async function openGalleryView() {
    if (!currentUser || !authToken) {
      requireLoginThenNavigate({ type: 'gallery', category: currentGalleryFilter });
      return;
    }
    await fetchArtworks();
    document.querySelectorAll('#galleryFilterPills .pill').forEach((p) => {
      p.classList.toggle('active', p.getAttribute('data-filter') === currentGalleryFilter);
    });
    switchView('galleryView');
  }

  document.querySelectorAll('#galleryFilterPills .pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      currentGalleryFilter = pill.getAttribute('data-filter');
      document.querySelectorAll('#galleryFilterPills .pill').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      renderGallery();
    });
  });

  function renderGallery() {
    const grid = document.getElementById('galleryGrid');
    const filtered =
      currentGalleryFilter === 'All'
        ? artworks
        : artworks.filter((a) => a.category === currentGalleryFilter);

    grid.innerHTML = filtered
      .map((art) => {
        const outOfStock = art.stock <= 0;
        return `
        <article class="artwork-card">
          <div class="artwork-thumb">
            <img src="${art.image_url}" alt="${art.title}" />
            <span class="stock-pill ${outOfStock ? 'out' : ''}">
              ${outOfStock ? 'Sold Out' : `${art.stock} in stock`}
            </span>
          </div>
          <div class="artwork-info">
            <span class="artwork-cat">${art.category}</span>
            <h3>${art.title}</h3>
            <div class="artwork-meta">${art.medium || ''} • ${art.dimensions || ''}</div>
            <p class="artwork-desc">${art.description || ''}</p>
            <div class="artwork-bottom">
              <span class="artwork-price">₹${Number(art.price).toLocaleString('en-IN')}</span>
              <button class="btn btn-primary btn-sm add-to-cart-btn" data-id="${art.id}" ${outOfStock ? 'disabled' : ''}>
                ${outOfStock ? 'Unavailable' : 'Add to Cart'}
              </button>
            </div>
          </div>
        </article>`;
      })
      .join('');

    document.querySelectorAll('.add-to-cart-btn').forEach((btn) => {
      btn.addEventListener('click', () => addToCart(parseInt(btn.getAttribute('data-id'), 10)));
    });
  }

  function saveCart() {
    localStorage.setItem('ah_cart', JSON.stringify(cart));
    renderCart();
  }

  function addToCart(artworkId) {
    const art = artworks.find((a) => a.id === artworkId);
    if (!art || art.stock <= 0) return;

    const existing = cart.find((c) => c.id === artworkId);
    if (existing) {
      if (existing.quantity >= art.stock) {
        showToast(`Maximum available stock (${art.stock}) already in cart.`);
        return;
      }
      existing.quantity += 1;
    } else {
      cart.push({ id: art.id, title: art.title, category: art.category, price: art.price, quantity: 1 });
    }
    saveCart();
    openCartDrawer();
    showToast(`Added "${art.title}" to cart.`);
  }

  function renderCart() {
    const container = document.getElementById('cartItemsContainer');
    const badge = document.getElementById('cartCountBadge');
    const totalEl = document.getElementById('cartTotalAmount');

    badge.textContent = cart.reduce((sum, item) => sum + item.quantity, 0);

    if (cart.length === 0) {
      container.innerHTML = `<p style="color:var(--text-muted);text-align:center;margin-top:40px;">Your cart is empty.</p>`;
      totalEl.textContent = '₹0';
      return;
    }

    let grandTotal = 0;
    container.innerHTML = cart
      .map((item) => {
        const sub = item.price * item.quantity;
        grandTotal += sub;
        return `
        <div class="cart-item-row">
          <div>
            <strong>${item.title}</strong>
            <div style="font-size:0.82rem;color:var(--text-muted);">₹${Number(item.price).toLocaleString('en-IN')} × ${item.quantity}</div>
          </div>
          <div class="cart-qty-controls">
            <button class="qty-btn" data-action="dec" data-id="${item.id}">-</button>
            <span>${item.quantity}</span>
            <button class="qty-btn" data-action="inc" data-id="${item.id}">+</button>
          </div>
        </div>`;
      })
      .join('');

    totalEl.textContent = `₹${grandTotal.toLocaleString('en-IN')}`;

    container.querySelectorAll('.qty-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = parseInt(btn.getAttribute('data-id'), 10);
        const action = btn.getAttribute('data-action');
        const idx = cart.findIndex((c) => c.id === id);
        if (idx === -1) return;
        if (action === 'inc') {
          const art = artworks.find((a) => a.id === id);
          if (art && cart[idx].quantity < art.stock) cart[idx].quantity += 1;
          else showToast('No more stock available for this piece.');
        } else {
          cart[idx].quantity -= 1;
          if (cart[idx].quantity <= 0) cart.splice(idx, 1);
        }
        saveCart();
      });
    });
  }

  function openCartDrawer() {
    document.getElementById('cartDrawerBackdrop').classList.remove('hidden');
    document.getElementById('cartDrawer').classList.add('open');
  }

  function closeCartDrawer() {
    document.getElementById('cartDrawerBackdrop').classList.add('hidden');
    document.getElementById('cartDrawer').classList.remove('open');
  }

  document.getElementById('openCartBtn').addEventListener('click', openCartDrawer);
  document.getElementById('closeCartBtn').addEventListener('click', closeCartDrawer);
  document.getElementById('cartDrawerBackdrop').addEventListener('click', closeCartDrawer);

  const giftWrapCheckbox = document.getElementById('giftWrapCheckbox');
  const giftNoteWrapper = document.getElementById('giftNoteWrapper');
  const giftNoteInput = document.getElementById('giftNoteInput');
  const modalGiftWrapCheckbox = document.getElementById('modalGiftWrapCheckbox');
  const modalGiftNoteWrapper = document.getElementById('modalGiftNoteWrapper');
  const modalGiftNoteInput = document.getElementById('modalGiftNoteInput');

  giftWrapCheckbox.addEventListener('change', () => {
    giftNoteWrapper.classList.toggle('hidden', !giftWrapCheckbox.checked);
    modalGiftWrapCheckbox.checked = giftWrapCheckbox.checked;
    modalGiftNoteWrapper.classList.toggle('hidden', !giftWrapCheckbox.checked);
  });

  modalGiftWrapCheckbox.addEventListener('change', () => {
    modalGiftNoteWrapper.classList.toggle('hidden', !modalGiftWrapCheckbox.checked);
    giftWrapCheckbox.checked = modalGiftWrapCheckbox.checked;
    giftNoteWrapper.classList.toggle('hidden', !modalGiftWrapCheckbox.checked);
  });

  giftNoteInput.addEventListener('input', () => {
    modalGiftNoteInput.value = giftNoteInput.value;
  });
  modalGiftNoteInput.addEventListener('input', () => {
    giftNoteInput.value = modalGiftNoteInput.value;
  });

  // ==================== DYNAMIC EXACT-AMOUNT UPI QR CHECKOUT ====================
  function renderDynamicExactAmountQr(exactAmount) {
    const qrContainer = document.getElementById('dynamicQrContainer');
    qrContainer.innerHTML = '';
    const upiPayload = `upi://pay?pa=priyams1608@oksbi&pn=Artisan%20Hub&am=${Number(exactAmount).toFixed(2)}&cu=INR&tn=ArtisanHubOrder`;

    if (typeof QRCode !== 'undefined') {
      new QRCode(qrContainer, {
        text: upiPayload,
        width: 190,
        height: 190,
        colorDark: '#2c221e',
        colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.M,
      });
    } else {
      qrContainer.innerHTML = `<div style="padding:14px;font-size:12px;word-break:break-all;">${upiPayload}</div>`;
    }
  }

  document.getElementById('proceedToUpiBtn').addEventListener('click', () => {
    if (cart.length === 0) {
      showToast('Add an artwork to your cart first.');
      return;
    }
    if (!currentUser || !authToken) {
      closeCartDrawer();
      requireLoginThenNavigate({ type: 'gallery', category: 'All' });
      return;
    }

    const exactTotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    renderDynamicExactAmountQr(exactTotal);

    document.getElementById('upiExactAmountDisplay').textContent = `₹${exactTotal.toLocaleString('en-IN')}`;
    document.getElementById('upiQrLockNoteAmount').textContent = `₹${exactTotal.toLocaleString('en-IN')}`;
    modalGiftWrapCheckbox.checked = giftWrapCheckbox.checked;
    modalGiftNoteWrapper.classList.toggle('hidden', !giftWrapCheckbox.checked);
    modalGiftNoteInput.value = giftNoteInput.value;
    document.getElementById('upiTransactionIdInput').value = '';
    document.getElementById('upiPaymentError').classList.add('hidden');

    closeCartDrawer();
    openModal('upiPaymentModal');
  });

  document.getElementById('confirmUpiOrderForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('upiPaymentError');
    errEl.classList.add('hidden');

    const utr = document.getElementById('upiTransactionIdInput').value.trim();
    const exactTotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const isGift = modalGiftWrapCheckbox.checked;
    const giftNote = modalGiftNoteInput.value.trim();

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          items: cart,
          transaction_id: utr,
          paid_amount: exactTotal,
          gift_wrap: isGift,
          gift_note: giftNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not verify payment.');

      lastConfirmedOrder = data.order;
      cart = [];
      giftWrapCheckbox.checked = false;
      modalGiftWrapCheckbox.checked = false;
      giftNoteWrapper.classList.add('hidden');
      modalGiftNoteWrapper.classList.add('hidden');
      giftNoteInput.value = '';
      modalGiftNoteInput.value = '';
      saveCart();
      await fetchArtworks();

      closeModal('upiPaymentModal');
      populateAndShowReceipt(data.order, data.email);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  function populateAndShowReceipt(order, emailInfo) {
    document.getElementById('receiptEmailStatusText').textContent =
      emailInfo && emailInfo.status === 'sent'
        ? `Confirmation email with official invoice & 24-hour cancellation policy sent to ${order.customer_email}.`
        : `Confirmation receipt & 24-hour cancellation policy generated for ${order.customer_email}.`;

    document.getElementById('slipOrderCode').textContent = order.order_code;
    document.getElementById('slipOrderDate').textContent = order.created_at;
    document.getElementById('slipCustomerName').textContent = order.customer_name;
    document.getElementById('slipCustomerEmail').textContent = order.customer_email;
    document.getElementById('slipUtrValue').textContent = order.transaction_id;

    document.getElementById('slipItemsBody').innerHTML = order.items
      .map(
        (item) => `
        <tr>
          <td>${item.title} (${item.category})</td>
          <td>${item.quantity}</td>
          <td>₹${Number(item.price).toLocaleString('en-IN')}</td>
          <td>₹${Number(item.subtotal).toLocaleString('en-IN')}</td>
        </tr>`
      )
      .join('');

    document.getElementById('slipGiftWrapStatus').textContent = order.gift_wrap
      ? 'Yes — Free (₹0)'
      : 'No';

    const noteRow = document.getElementById('slipGiftNoteRow');
    if (order.gift_wrap && order.gift_note) {
      document.getElementById('slipGiftNoteText').textContent = `"${order.gift_note}"`;
      noteRow.classList.remove('hidden');
    } else {
      noteRow.classList.add('hidden');
    }

    document.getElementById('slipTotalPaid').textContent = `₹${Number(order.paid_amount).toLocaleString('en-IN')}`;
    openModal('orderReceiptModal');
  }

  document.getElementById('downloadBillBtn').addEventListener('click', () => {
    if (!lastConfirmedOrder) return;
    const o = lastConfirmedOrder;
    const itemsRows = o.items
      .map((i) => `<tr><td>${i.title} (${i.category})</td><td>${i.quantity}</td><td>₹${i.price}</td><td>₹${i.subtotal}</td></tr>`)
      .join('');

    const billHtml = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>Artisan Hub Invoice - ${o.order_code}</title>
<style>
  body{font-family:Georgia,serif;padding:36px;color:#281f1b;max-width:720px;margin:0 auto;}
  h1{margin:0;color:#3e2723;} .sub{color:#6b5b53;font-size:13px;margin-bottom:20px;}
  .box{background:#f9f5ef;border:1px solid #dfd3c3;padding:14px;border-radius:8px;margin-bottom:18px;font-size:14px;line-height:1.7;}
  table{width:100%;border-collapse:collapse;margin-bottom:18px;font-size:14px;}
  th,td{padding:10px;border-bottom:1px solid #e3d6c6;text-align:left;} th{background:#f2e8da;}
  .policy{background:#fff4e5;border-left:4px solid #b85d19;padding:12px;font-size:13px;}
</style></head><body>
  <h1>ARTISAN HUB STUDIO — OFFICIAL INVOICE</h1>
  <div class="sub">Sketch • Crochet • Paint • Learn</div>
  <div class="box">
    <div><strong>Order ID:</strong> ${o.order_code} &nbsp;|&nbsp; <strong>Date:</strong> ${o.created_at}</div>
    <div><strong>Customer:</strong> ${o.customer_name} (${o.customer_email})</div>
    <div><strong>UPI Transaction ID (UTR):</strong> ${o.transaction_id}</div>
    <div><strong>Gift Wrap:</strong> ${o.gift_wrap ? 'Yes — Free (₹0)' : 'No'} ${
      o.gift_note ? `| <strong>Gift Note:</strong> "${o.gift_note}"` : ''
    }</div>
  </div>
  <table>
    <thead><tr><th>Artwork</th><th>Qty</th><th>Unit Price</th><th>Subtotal</th></tr></thead>
    <tbody>${itemsRows}</tbody>
  </table>
  <h3>Exact Amount Paid: ₹${Number(o.paid_amount).toLocaleString('en-IN')}</h3>
  <div class="policy"><strong>Cancellation Policy:</strong> Cancellation is possible within 24 hours of order confirmation.</div>
  <script>window.onload = function(){ window.print(); };</script>
</body></html>`;

    const blob = new Blob([billHtml], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ArtisanHub-Invoice-${o.order_code}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Official invoice downloaded!');
  });

  // ==================== LEARN THROUGH VIDEO + Q&A (SELLER-UPLOADED ONLY) ====================
  async function openVideoAcademy() {
    if (!currentUser || !authToken) {
      requireLoginThenNavigate({ type: 'video' });
      return;
    }

    const res = await fetch('/api/videos', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    videoLessons = await res.json();

    const emptyEl = document.getElementById('videoEmptyState');
    const layoutEl = document.getElementById('videoStudioLayout');

    if (!Array.isArray(videoLessons) || videoLessons.length === 0) {
      emptyEl.classList.remove('hidden');
      layoutEl.classList.add('hidden');
      switchView('videoAcademyView');
      return;
    }

    emptyEl.classList.add('hidden');
    layoutEl.classList.remove('hidden');
    activeVideo = videoLessons[0];
    renderVideoPlaylist();
    await selectVideoLesson(activeVideo);
    switchView('videoAcademyView');
  }

  function renderVideoPlaylist() {
    const listEl = document.getElementById('videoLessonList');
    listEl.innerHTML = videoLessons
      .map(
        (vid) => `
        <button class="lesson-item-btn ${activeVideo && vid.id === activeVideo.id ? 'active' : ''}" data-vid="${vid.id}">
          <strong>${vid.title}</strong>
          <span>${vid.duration || 'Studio Lesson'}</span>
        </button>`
      )
      .join('');

    listEl.querySelectorAll('.lesson-item-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chosen = videoLessons.find((v) => String(v.id) === btn.getAttribute('data-vid'));
        if (chosen) selectVideoLesson(chosen);
      });
    });
  }

  async function selectVideoLesson(lesson) {
    activeVideo = lesson;
    const iframeEl = document.getElementById('activeVideoIframe');
    const localVideoEl = document.getElementById('activeLocalVideoPlayer');

    if (lesson.video_type === 'local') {
      iframeEl.classList.add('hidden');
      iframeEl.src = '';
      localVideoEl.classList.remove('hidden');
      localVideoEl.src = lesson.video_url;
    } else {
      localVideoEl.pause();
      localVideoEl.classList.add('hidden');
      localVideoEl.src = '';
      iframeEl.classList.remove('hidden');
      iframeEl.src = lesson.video_url;
    }

    document.getElementById('activeVideoTag').textContent = lesson.tag || 'STUDIO LESSON';
    document.getElementById('activeVideoTitle').textContent = lesson.title;
    document.getElementById('activeVideoDesc').textContent = lesson.description || '';
    document.getElementById('qaCurrentLessonLabel').textContent = `Lesson: ${lesson.title}`;
    renderVideoPlaylist();
    await loadVideoQuestions(lesson.id);
  }

  async function loadVideoQuestions(videoId) {
    const feed = document.getElementById('qaMessagesFeed');
    try {
      const res = await fetch(`/api/video-questions?video_id=${encodeURIComponent(videoId)}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const questions = await res.json();
      if (!Array.isArray(questions) || questions.length === 0) {
        feed.innerHTML = `<p style="color:var(--text-muted);font-size:0.86rem;text-align:center;margin-top:24px;">No questions yet for this lesson. Ask the first question below!</p>`;
        return;
      }

      feed.innerHTML = questions
        .map((q) => {
          const hasAnswer = Boolean(q.answer_text && q.answer_text.trim());
          return `
          <div class="qa-thread-item">
            <div class="qa-q-top">
              <strong>${q.asker_name}</strong>
              <span style="color:var(--text-muted);">${hasAnswer ? '✓ Answered' : 'Open'}</span>
            </div>
            <div class="qa-q-text">${q.question_text}</div>
            ${
              hasAnswer
                ? `<div class="qa-answer-box">
                     <strong>${q.answered_by || 'Artisan Hub Seller'}</strong>
                     <div>${q.answer_text}</div>
                   </div>`
                : `<form class="qa-reply-form" data-qid="${q.id}">
                     <input type="text" placeholder="Write studio answer..." required />
                     <button type="submit" class="btn btn-outline btn-sm">Reply</button>
                   </form>`
            }
          </div>`;
        })
        .join('');

      feed.querySelectorAll('.qa-reply-form').forEach((form) => {
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const qId = form.getAttribute('data-qid');
          const answerText = form.querySelector('input').value.trim();
          if (!answerText) return;
          const ansRes = await fetch(`/api/video-questions/${qId}/answer`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({ answer_text: answerText }),
          });
          if (ansRes.ok) {
            showToast('Answer posted!');
            await loadVideoQuestions(activeVideo.id);
          }
        });
      });

      feed.scrollTop = feed.scrollHeight;
    } catch (err) {
      feed.innerHTML = `<p style="color:var(--danger);">Unable to load Q&A feed.</p>`;
    }
  }

  document.getElementById('askVideoQuestionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const questionText = document.getElementById('qaQuestionInput').value.trim();
    if (!questionText || !authToken || !activeVideo) return;
    const res = await fetch('/api/video-questions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        video_id: activeVideo.id,
        video_title: activeVideo.title,
        question_text: questionText,
      }),
    });
    if (res.ok) {
      document.getElementById('qaQuestionInput').value = '';
      showToast('Question posted!');
      await loadVideoQuestions(activeVideo.id);
    }
  });

  // ==================== LEARN THROUGH LIVE WORKSHOPS ====================
  async function openWorkshopAcademy() {
    const res = await fetch('/api/workshops');
    const workshops = await res.json();
    const grid = document.getElementById('workshopListGrid');

    if (!Array.isArray(workshops) || workshops.length === 0) {
      grid.innerHTML = `
        <div class="panel-card text-center" style="grid-column: 1 / -1; padding: 40px;">
          <h3>No Live Workshops Scheduled Yet</h3>
          <p style="color:var(--text-muted);margin-top:8px;">
            Live workshops are published directly by our studio seller. Check back soon!
          </p>
        </div>`;
      switchView('workshopAcademyView');
      return;
    }

    grid.innerHTML = workshops
      .map(
        (ws) => `
        <div class="workshop-card">
          <div>
            <span class="eyebrow">${ws.seats_left > 0 ? `${ws.seats_left} SEATS LEFT` : 'FULL'}</span>
            <h3>${ws.title}</h3>
            <ul class="ws-meta-list">
              <li><strong>Instructor:</strong> ${ws.instructor}</li>
              <li><strong>Date:</strong> ${ws.date_label}</li>
              <li><strong>Time:</strong> ${ws.time_label}</li>
              <li><strong>Format:</strong> ${ws.location_label}</li>
              <li><strong>Workshop Fee:</strong> ₹${Number(ws.fee).toLocaleString('en-IN')}</li>
            </ul>
          </div>
          <button
            class="btn btn-primary full-width book-ws-btn"
            data-id="${ws.id}"
            data-title="${ws.title}"
            data-meta="${ws.date_label} • ${ws.time_label}"
            ${ws.seats_left <= 0 ? 'disabled' : ''}
          >
            ${ws.seats_left > 0 ? 'Reserve Seat' : 'Sold Out'}
          </button>
        </div>`
      )
      .join('');

    grid.querySelectorAll('.book-ws-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('wsBookingId').value = btn.getAttribute('data-id');
        document.getElementById('wsModalTitle').textContent = btn.getAttribute('data-title');
        document.getElementById('wsModalMeta').textContent = btn.getAttribute('data-meta');
        document.getElementById('wsBookingFeedback').classList.add('hidden');
        if (currentUser) {
          document.getElementById('wsAttendeeName').value = currentUser.name;
          document.getElementById('wsAttendeeEmail').value = currentUser.email;
        }
        openModal('workshopBookingModal');
      });
    });

    switchView('workshopAcademyView');
  }

  document.getElementById('openWorkshopAcademyBtn').addEventListener('click', () => openWorkshopAcademy());

  document.getElementById('workshopBookingForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const wsId = document.getElementById('wsBookingId').value;
    const name = document.getElementById('wsAttendeeName').value.trim();
    const email = document.getElementById('wsAttendeeEmail').value.trim();
    const fb = document.getElementById('wsBookingFeedback');

    const res = await fetch(`/api/workshops/${wsId}/book`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email }),
    });
    const data = await res.json();
    if (res.ok) {
      if (data.zoom_link) {
      fb.innerHTML = `Seat reserved! <strong>Live Workshop Link:</strong> <a href="${data.zoom_link}" target="_blank" rel="noopener" style="color:#2b6e44;text-decoration:underline;font-weight:700;">${data.zoom_link}</a>`;
    } else {
      fb.textContent = data.message;
    }
      fb.classList.remove('hidden');
      await openWorkshopAcademy();
    } else {
      showToast(data.error || 'Could not reserve seat.');
    }
  });

  // ==================== CUSTOM COMMISSION WITH REFERENCE IMAGE ====================
  document.getElementById('commRefImageInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) {
      commissionRefImageDataUrl = '';
      document.getElementById('commRefPreviewWrap').classList.add('hidden');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      commissionRefImageDataUrl = reader.result;
      document.getElementById('commRefPreviewImg').src = commissionRefImageDataUrl;
      document.getElementById('commRefPreviewWrap').classList.remove('hidden');
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('customCommissionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fb = document.getElementById('commFeedback');
    const res = await fetch('/api/custom-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: document.getElementById('commName').value.trim(),
        email: document.getElementById('commEmail').value.trim(),
        medium: document.getElementById('commMedium').value,
        dimensions: document.getElementById('commDimensions').value.trim(),
        reference_image: commissionRefImageDataUrl,
        notes: document.getElementById('commNotes').value.trim(),
      }),
    });
    const data = await res.json();
    if (res.ok) {
      if (data.zoom_link) {
      fb.innerHTML = `Seat reserved! <strong>Live Workshop Link:</strong> <a href="${data.zoom_link}" target="_blank" rel="noopener" style="color:#2b6e44;text-decoration:underline;font-weight:700;">${data.zoom_link}</a>`;
    } else {
      fb.textContent = data.message;
    }
      fb.classList.remove('hidden');
      e.target.reset();
      commissionRefImageDataUrl = '';
      document.getElementById('commRefPreviewWrap').classList.add('hidden');
    } else {
      showToast(data.error || 'Please check your details.');
    }
  });

  // ==================== SELLER DASHBOARD ====================
  async function openSellerDashboard() {
    if (!currentUser || currentUser.role !== 'seller') {
      openModal('sellerAuthModal');
      return;
    }
    await fetchArtworks();
    await fetchSellerVideos();
    await fetchSellerWorkshops();
    await fetchSellerCommissions();
    await fetchSellerOrders();
    switchView('sellerDashboardView');
  }

  document.getElementById('toggleAddArtworkBtn').addEventListener('click', () => {
    document.getElementById('addArtworkPanel').classList.toggle('hidden');
  });

  document.getElementById('toggleAddVideoBtn').addEventListener('click', () => {
    document.getElementById('addVideoPanel').classList.toggle('hidden');
  });

  document.getElementById('toggleAddWorkshopBtn').addEventListener('click', () => {
    document.getElementById('addWorkshopPanel').classList.toggle('hidden');
  });

  document.getElementById('addArtworkForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    let resolvedImageUrl = document.getElementById('newArtImage').value.trim();
    const fileInput = document.getElementById('newArtImageFile');
    if (fileInput && fileInput.files && fileInput.files[0]) {
      const file = fileInput.files[0];
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const upRes = await fetch('/api/artworks/upload-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ fileName: file.name, dataUrl }),
      });
      const upData = await upRes.json();
      if (!upRes.ok) {
        showToast(upData.error || 'Image upload failed.');
        return;
      }
      resolvedImageUrl = upData.image_url;
    }
    const res = await fetch('/api/artworks', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        title: document.getElementById('newArtTitle').value.trim(),
        category: document.getElementById('newArtCategory').value,
        price: Number(document.getElementById('newArtPrice').value),
        stock: parseInt(document.getElementById('newArtStock').value, 10),
        medium: document.getElementById('newArtMedium').value.trim(),
        dimensions: document.getElementById('newArtDimensions').value.trim(),
        image_url: resolvedImageUrl,
      }),
    });
    if (res.ok) {
      e.target.reset();
      document.getElementById('addArtworkPanel').classList.add('hidden');
      showToast('New artwork listed!');
      await fetchArtworks();
    } else {
      const data = await res.json();
      showToast(data.error || 'Failed to add artwork.');
    }
  });

  // SELLER UPLOAD VIDEO (LOCAL FILE OR YOUTUBE URL)
  document.getElementById('addVideoForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('publishVideoSubmitBtn');
    const fileInput = document.getElementById('newVidFileInput');
    const urlInput = document.getElementById('newVidUrlInput').value.trim();
    const title = document.getElementById('newVidTitle').value.trim();
    const tag = document.getElementById('newVidTag').value.trim();
    const duration = document.getElementById('newVidDuration').value.trim();
    const description = document.getElementById('newVidDesc').value.trim();

    let videoFileData = '';
    let videoFileName = '';

    if (fileInput.files && fileInput.files[0]) {
      const file = fileInput.files[0];
      videoFileName = file.name;
      videoFileData = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read video file.'));
        reader.readAsDataURL(file);
      });
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Uploading...';
    try {
      const res = await fetch('/api/videos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title,
          tag,
          duration,
          description,
          video_url: urlInput,
          video_file_data: videoFileData,
          video_file_name: videoFileName,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not upload video.');

      e.target.reset();
      document.getElementById('addVideoPanel').classList.add('hidden');
      showToast('Studio video uploaded!');
      await fetchSellerVideos();
    } catch (err) {
      showToast(err.message);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Publish Video';
    }
  });

  async function fetchSellerVideos() {
    const tbody = document.getElementById('sellerVideosTableBody');
    const res = await fetch('/api/videos', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="color:var(--text-muted);">No videos uploaded yet. Click "+ Upload Studio Video" above to add one.</td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map(
        (v) => `
        <tr>
          <td><strong>${v.title}</strong></td>
          <td>${v.tag}</td>
          <td>${v.video_type === 'local' ? 'Uploaded Video File' : 'External / YouTube Link'}</td>
          <td>${v.duration || '—'}</td>
          <td><button class="btn btn-outline btn-sm delete-video-btn" data-id="${v.id}">Delete Video</button></td>
        </tr>`
      )
      .join('');

    tbody.querySelectorAll('.delete-video-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const resDel = await fetch(`/api/videos/${btn.getAttribute('data-id')}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (resDel.ok) {
          showToast('Video deleted.');
          await fetchSellerVideos();
        }
      });
    });
  }

  document.getElementById('addWorkshopForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await fetch('/api/workshops', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        title: document.getElementById('newWsTitle').value.trim(),
        instructor: document.getElementById('newWsInstructor').value.trim(),
        date_label: document.getElementById('newWsDate').value.trim(),
        time_label: document.getElementById('newWsTime').value.trim(),
        location_label: document.getElementById('newWsLocation').value.trim(),
        fee: Number(document.getElementById('newWsFee').value),
        seats_left: parseInt(document.getElementById('newWsSeats').value, 10),
      }),
    });
    if (res.ok) {
      e.target.reset();
      document.getElementById('addWorkshopPanel').classList.add('hidden');
      showToast('Live workshop published!');
      await fetchSellerWorkshops();
    } else {
      const data = await res.json();
      showToast(data.error || 'Could not publish workshop.');
    }
  });

  function renderSellerStockTable() {
    const tbody = document.getElementById('sellerStockTableBody');
    tbody.innerHTML = artworks
      .map(
        (art) => `
        <tr>
          <td>
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              <input type="text" value="${String(art.title).replace(/"/g, '&quot;')}" id="titleInput_${art.id}" style="padding:4px 8px;border:1px solid #d6d3d1;border-radius:6px;min-width:150px;font-weight:600;" />
              <button type="button" class="btn btn-secondary btn-sm explicit-rename-btn" data-id="${art.id}">Rename</button>
            </div>
          </td>
          <td>${art.category}</td>
          <td>₹${Number(art.price).toLocaleString('en-IN')}</td>
          <td><strong>${art.stock}</strong></td>
          <td>
            <div class="stock-update-inline">
              <input type="number" min="0" value="${art.stock}" class="stock-number-input" id="stockInput_${art.id}" />
              <button class="btn btn-primary btn-sm explicit-stock-update-btn" data-id="${art.id}">
                Update
              </button>
              <button type="button" class="btn btn-sm explicit-delete-art-btn" data-id="${art.id}" style="background:#b91c1c;color:#fff;border:none;margin-left:4px;">
                Remove
              </button>
            </div>
          </td>
        </tr>`
      )
      .join('');

    tbody.querySelectorAll('.explicit-stock-update-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const artId = btn.getAttribute('data-id');
        const newStock = parseInt(document.getElementById(`stockInput_${artId}`).value, 10);
        const res = await fetch(`/api/artworks/${artId}/stock`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ stock: newStock }),
        });
        const data = await res.json();
        if (res.ok) {
          showToast(`Stock updated to ${newStock} for "${data.artwork.title}".`);
          await fetchArtworks();
        } else {
          showToast(data.error || 'Stock update failed.');
        }
      });
    });

    tbody.querySelectorAll('.explicit-rename-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const artId = btn.getAttribute('data-id');
        const newTitle = document.getElementById(`titleInput_${artId}`).value.trim();
        if (!newTitle) {
          showToast('Please enter a valid artwork name.');
          return;
        }
        const res = await fetch(`/api/artworks/${artId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ title: newTitle }),
        });
        const data = await res.json();
        if (res.ok) {
          showToast(`Artwork renamed to "${data.artwork.title}".`);
          await fetchArtworks();
        } else {
          showToast(data.error || 'Failed to rename artwork.');
        }
      });
    });

    tbody.querySelectorAll('.explicit-delete-art-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const artId = btn.getAttribute('data-id');
        if (!confirm('Are you sure you want to remove this artwork?')) return;
        const res = await fetch(`/api/artworks/${artId}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        });
        const data = await res.json();
        if (res.ok) {
          showToast(data.message || 'Artwork removed.');
          await fetchArtworks();
        } else {
          showToast(data.error || 'Failed to remove artwork.');
        }
      });
    });
  }

  async function fetchSellerWorkshops() {
    const tbody = document.getElementById('sellerWorkshopsTableBody');
    const res = await fetch('/api/workshops');
    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="color:var(--text-muted);">No workshops published yet. Click "+ Schedule Live Workshop" above to create one.</td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map(
        (ws) => `
        <tr>
          <td><strong>${ws.title}</strong></td>
          <td>${ws.instructor}</td>
          <td>${ws.date_label}<br><small>${ws.time_label}</small></td>
          <td>₹${Number(ws.fee).toLocaleString('en-IN')}</td>
          <td>${ws.seats_left}</td>
          <td><button class="btn btn-outline btn-sm delete-ws-btn" data-id="${ws.id}">Remove</button></td>
        </tr>`
      )
      .join('');

    tbody.querySelectorAll('.delete-ws-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await fetch(`/api/workshops/${btn.getAttribute('data-id')}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        showToast('Workshop removed.');
        await fetchSellerWorkshops();
      });
    });
  }

  async function fetchSellerCommissions() {
    const tbody = document.getElementById('sellerCustomTableBody');
    const res = await fetch('/api/custom-requests', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" style="color:var(--text-muted);">No custom artwork inquiries yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map(
        (c) => `
        <tr>
          <td><strong>${c.customer_name}</strong><br><small>${c.customer_email}</small></td>
          <td>${c.medium}<br><small>${c.dimensions || 'Flexible size'}</small></td>
          <td>${
            c.reference_image
              ? `<img src="${c.reference_image}" alt="Customer Reference" style="width:68px;height:68px;object-fit:cover;border-radius:8px;border:1px solid var(--border);" />`
              : '<small>No image attached</small>'
          }</td>
          <td>${c.reference_notes}</td>
        </tr>`
      )
      .join('');
  }

  async function fetchSellerOrders() {
    const tbody = document.getElementById('sellerOrdersTableBody');
    const res = await fetch('/api/orders', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const orders = await res.json();
    if (!Array.isArray(orders) || orders.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="color:var(--text-muted);">No orders recorded yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = orders
      .map(
        (o) => `
        <tr>
          <td><strong>${o.order_code}</strong></td>
          <td>${o.customer_name}<br><small>${o.customer_email}</small></td>
          <td>${o.gift_wrap ? `Yes (Free)${o.gift_note ? `<br><small>"${o.gift_note}"</small>` : ''}` : 'No'}</td>
          <td><strong>₹${Number(o.paid_amount).toLocaleString('en-IN')}</strong></td>
          <td><code>${o.transaction_id}</code></td>
          <td>${o.created_at}</td>
        </tr>`
      )
      .join('');
  }

  syncAuthUI();
  renderTourPage(0);
  renderCart();
  if (authToken) fetchArtworks();
});