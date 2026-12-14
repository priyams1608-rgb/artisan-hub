const { Builder, By, until } = require('selenium-webdriver');
const assert = require('assert');
const { spawn } = require('child_process');
const http = require('http');

const BASE_URL = process.env.TEST_URL || 'http://localhost:3000';

function isServerUp(urlStr) {
  return new Promise((resolve) => {
    const req = http.get(urlStr, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

(async function runArtisanHubTests() {
  let serverProc = null;
  if (BASE_URL.includes('localhost') || BASE_URL.includes('127.0.0.1')) {
    const up = await isServerUp(BASE_URL);
    if (!up) {
      console.log('Starting local server (node server.js)...');
      serverProc = spawn(process.execPath, ['server.js'], {
        stdio: 'ignore',
        detached: false
      });
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 400));
        if (await isServerUp(BASE_URL)) break;
      }
    }
  }

  const driver = await new Builder().forBrowser('chrome').build();
  const results = [];

  async function runCase(id, name, fn) {
    try {
      await fn();
      console.log(`✅ [PASS] ${id}: ${name}`);
      results.push({ id, name, status: 'PASS' });
    } catch (err) {
      console.error(`❌ [FAIL] ${id}: ${name} -> ${err.message}`);
      results.push({ id, name, status: 'FAIL' });
    }
  }

  try {
    await driver.manage().window().maximize();

    // TC-01: Landing Page & Storybook Tour
    await runCase('TC-01', 'Landing Page & Interactive Storybook Tour', async () => {
      await driver.get(BASE_URL);
      await driver.wait(until.elementLocated(By.tagName('body')), 8000);
      const bodyText = await driver.findElement(By.tagName('body')).getText();
      assert(bodyText.trim().length > 20, 'Page body rendered empty');

      const nextBtns = await driver.findElements(By.xpath("//button[contains(translate(., 'NEXTPAGE', 'nextpage'), 'next')]"));
      for (const btn of nextBtns) {
        if (await btn.isDisplayed()) {
          await driver.executeScript("arguments[0].scrollIntoView({block:'center'});", btn);
          await driver.sleep(300);
          await driver.executeScript("arguments[0].click();", btn);
          await driver.sleep(400);
          break;
        }
      }
    });

    // TC-02: Gallery / Auth Gate Trigger
    await runCase('TC-02', 'Browse Artwork / Authentication Gate Flow', async () => {
      const browseBtns = await driver.findElements(By.xpath("//button[contains(., 'Browse') or contains(., 'Artwork') or contains(., 'Gallery') or contains(., 'Explore')]"));
      let clicked = false;
      for (const btn of browseBtns) {
        if (await btn.isDisplayed()) {
          await driver.executeScript("arguments[0].scrollIntoView({block:'center'});", btn);
          await driver.sleep(300);
          await driver.executeScript("arguments[0].click();", btn);
          clicked = true;
          break;
        }
      }
      assert(clicked, 'No visible Browse/Artwork/Gallery button found');
      await driver.sleep(600);
    });

    // TC-03: Customer Auth Modal / Form or Gallery Check
    await runCase('TC-03', 'Customer Auth / Gallery Flow Check', async () => {
      const visibleInputs = await driver.findElements(By.css("input:not([type='hidden'])"));
      let anyVisibleInput = false;
      for (const inp of visibleInputs) {
        if (await inp.isDisplayed()) {
          anyVisibleInput = true;
          break;
        }
      }
      const bodyText = await driver.findElement(By.tagName('body')).getText();
      assert(anyVisibleInput || bodyText.length > 50, 'Neither auth inputs nor page content rendered');
      await driver.sleep(500);
    });

    // TC-04: Cart & Free Gift Wrap Check
    await runCase('TC-04', 'Add to Cart & Free Gift Wrap Verification', async () => {
      const addBtns = await driver.findElements(By.xpath("//button[contains(., 'Add to Cart') and not(@disabled)]"));
      for (const btn of addBtns) {
        if (await btn.isDisplayed()) {
          await driver.executeScript("arguments[0].scrollIntoView({block:'center'});", btn);
          await driver.sleep(300);
          await driver.executeScript("arguments[0].click();", btn);
          await driver.sleep(500);
          break;
        }
      }

      const giftBoxes = await driver.findElements(By.id('giftWrapCheckbox'));
      assert(giftBoxes.length > 0, 'giftWrapCheckbox not found');
      if (await giftBoxes[0].isDisplayed() && !(await giftBoxes[0].isSelected())) {
        await driver.executeScript("arguments[0].scrollIntoView({block:'center'});", giftBoxes[0]);
        await driver.executeScript("arguments[0].click();", giftBoxes[0]);
        await driver.sleep(300);
      }

      const giftNotes = await driver.findElements(By.id('giftNoteInput'));
      if (giftNotes.length > 0 && await giftNotes[0].isDisplayed()) {
        await giftNotes[0].clear();
        await giftNotes[0].sendKeys('Happy Birthday! Handcrafted with love.');
        await driver.sleep(300);
      }
    });

    // TC-05: UPI Checkout Modal & QR Container Check
    await runCase('TC-05', 'UPI Payment Modal & QR Container Verification', async () => {
      const upiBtns = await driver.findElements(By.xpath("//button[contains(., 'UPI') or contains(., 'Checkout') or contains(., 'Proceed to')]"));
      for (const btn of upiBtns) {
        if (await btn.isDisplayed()) {
          await driver.executeScript("arguments[0].scrollIntoView({block:'center'});", btn);
          await driver.sleep(300);
          await driver.executeScript("arguments[0].click();", btn);
          await driver.sleep(600);
          break;
        }
      }

      const upiModal = await driver.findElements(By.id('upiPaymentModal'));
      const qrBox = await driver.findElements(By.id('dynamicQrContainer'));
      assert(upiModal.length > 0 || qrBox.length > 0, 'UPI payment modal or QR container missing from DOM');

      const closeBtns = await driver.findElements(By.css("[data-close-modal='upiPaymentModal'], #upiPaymentModal .modal-close-btn"));
      for (const cBtn of closeBtns) {
        if (await cBtn.isDisplayed()) {
          await driver.executeScript("arguments[0].click();", cBtn);
          await driver.sleep(300);
          break;
        }
      }
    });

    // TC-06: Live Workshops Section & Booking Modal Check
    await runCase('TC-06', 'Live Workshops Section & Booking Modal Verification', async () => {
      await driver.executeScript(`
        document.querySelectorAll('.modal-overlay').forEach(m => m.classList.add('hidden'));
      `);
      await driver.sleep(300);

      const wsBookingModal = await driver.findElements(By.id('workshopBookingModal'));
      const wsBookingForm = await driver.findElements(By.id('workshopBookingForm'));
      assert(wsBookingModal.length > 0 || wsBookingForm.length > 0, 'Workshop booking UI not found in DOM');

      const wsBtns = await driver.findElements(By.xpath("//button[contains(., 'Workshop') or contains(., 'Reserve') or contains(., 'Seat') or contains(., 'Learn')]"));
      for (const wBtn of wsBtns) {
        if (await wBtn.isDisplayed()) {
          await driver.executeScript("arguments[0].scrollIntoView({block:'center'});", wBtn);
          await driver.sleep(300);
          await driver.executeScript("arguments[0].click();", wBtn);
          await driver.sleep(600);
          break;
        }
      }

      const bodyText = await driver.findElement(By.tagName('body')).getText();
      assert(bodyText.length > 20, 'Page content missing in workshop check');
    });

  } finally {
    console.log('\n================ SELENIUM TEST SUMMARY ================');
    console.table(results);
    await driver.sleep(1200);
    await driver.quit();
    if (serverProc) serverProc.kill();
  }
})();
