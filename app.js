/* auto-modifié: 2025-12-01 - moved forms into modals and added modal open/close logic */
const utils = window.utils;

if (!utils) {
  throw new Error('utils.js non chargé — vérifie l\'ordre des scripts.');
}

const { setPhoneRegex, formatCurrency, formatDateTZ, generateId, downloadJSON, readJSONFile, normalizePhone, isValidPhone } = utils;

const DEBUG = true; // Active les outlines et logs détaillés

const SEED_USER = {
  id: 'user_session_001',
  name: 'ADAMA AMADOU KEITA',
  phone: '+2250709875688',
  email: 'adama.amadou.keita@gmail.com',
  balance: 2819000,
  investing_total: 0,
  activated: false
};

const DEMO_TEMPLATE = {
  name: 'Profil démo',
  phone: '+0000000000',
  email: 'demo@example.com',
  balance: 1500000,
  investing_total: 0,
  activated: false,
  demo: true
};

const settings = {
  roi_rate: 0.3,
  invest_duration_ms: 2 * 60 * 60 * 1000,
  min_invest_interval_ms: 30 * 24 * 60 * 60 * 1000 // 30 jours
};

const STORAGE_KEY = 'inv_app_state_v1';

let userSession = null;
let investments = [];
let withdrawals = [];
let uiMounted = false;
let tradingViewInjected = false;
let authUnlockTimer = null;
let investUnlockTimer = null;
let investProcessing = false;

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const logger = {
  info: (...args) => console.log('[INV]', ...args),
  warn: (...args) => console.warn('[INV:warn]', ...args),
  error: (...args) => console.error('[INV:err]', ...args),
  debug: (...args) => {
    if (DEBUG) console.debug('[INV:debug]', ...args);
  }
};

const HEALTH_STATES = {
  loading: 'loading',
  auth: 'Auth requise',
  ready: 'App mounted'
};

function formatError(err) {
  if (!err) return 'Erreur inconnue.';
  if (typeof err === 'string') return err;
  if (err.stack) return err.stack;
  return `${err.name || 'Error'}: ${err.message || JSON.stringify(err)}`;
}

function showErrorPanel(err) {
  const panel = $('#errorPanel');
  if (!panel) return;
  panel.style.display = 'block';
  panel.textContent = formatError(err);
}

window.addEventListener('error', (event) => {
  showErrorPanel(`${event.message} (${event.filename}:${event.lineno}:${event.colno})\n${formatError(event.error)}`);
});

window.addEventListener('unhandledrejection', (event) => {
  showErrorPanel(event.reason);
});

function ensureRoot() {
  let root = $('#root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'root';
    document.body.appendChild(root);
    logger.warn('root div missing — ajouté automatiquement');
  }
}

function setHealth(text) {
  const badge = $('#health');
  if (!badge) return;
  badge.textContent = text;
}

function guardHealthBadge() {
  setTimeout(() => {
    const badge = $('#health');
    if (badge && badge.textContent.trim().toLowerCase() === 'loading') {
      showErrorPanel('Health badge bloqué sur "loading" — vérifie que app.js est bien chargé.');
    }
  }, 4000);
}

function initTimestamp() {
  const el = $('#timestamp');
  if (!el) return;
  const update = () => {
    el.textContent = formatDateTZ(Date.now(), 'Africa/Douala');
  };
  update();
  setInterval(update, 60 * 1000);
}

function showAuthError(message) {
  const el = $('#authError');
  if (el) el.textContent = message || '';
}

function showAuthInfo(message, tone = 'info') {
  const bar = $('#authInfoBar');
  if (!bar) return;
  if (!message) {
    bar.classList.add('hidden');
    bar.textContent = '';
    bar.classList.remove('danger');
    return;
  }
  bar.textContent = message;
  bar.classList.remove('hidden');
  bar.classList.toggle('danger', tone === 'danger');
}

function toggleAuthFailBanner(visible) {
  const banner = $('#authFailBanner');
  if (banner) banner.classList.toggle('hidden', !visible);
}

function setAuthProcessing(isProcessing, label = 'Se connecter') {
  const btn = $('#btnAuth');
  if (!btn) return;
  if (authUnlockTimer) clearTimeout(authUnlockTimer);
  btn.disabled = isProcessing;
  btn.classList.toggle('btn-loading', isProcessing);
  const labelSpan = btn.querySelector('.btn-label');
  if (labelSpan) labelSpan.textContent = label;
  if (isProcessing) {
    authUnlockTimer = setTimeout(() => {
      btn.disabled = false;
      btn.classList.remove('btn-loading');
      if (labelSpan) labelSpan.textContent = 'Se connecter';
    }, 5000);
  }
}

function closeAuthModal() {
  const modal = $('#authModal');
  if (!modal) {
    toggleAuthFailBanner(true);
    return;
  }
  modal.style.display = 'none';
  modal.classList.add('hidden');
  toggleAuthFailBanner(false);
  const root = $('#root');
  if (root) root.style.filter = 'none';
  if (document.body) document.body.style.filter = 'none';
  logger.info('modal closed');
}

function focusDashboard() {
  const firstCard = document.querySelector('.cards .card');
  if (firstCard) {
    firstCard.setAttribute('tabindex', '-1');
    firstCard.focus({ preventScroll: false });
  }
}

function enterDemoMode() {
  logger.info('auth demo mode requested');
  userSession = { ...SEED_USER, ...DEMO_TEMPLATE, id: generateId('demo_user') };
  finalizeAuth('demo');
}

function finalizeAuth(mode) {
  showAuthError('');
  showAuthInfo(mode === 'demo' ? 'Mode démo activé' : 'Connexion réussie');
  setAuthProcessing(false);
  closeAuthModal();
  initializeSession({ mode });
}

function mountAuthModal() {
  const modal = $('#authModal');
  const form = $('#authForm');
  const demoBtn = $('#btnDemoMode');
  if (!modal || !form) {
    showErrorPanel("Modal d'auth introuvable");
    return;
  }
  modal.style.display = 'flex';
  modal.classList.remove('hidden');
  if (!form.dataset.bound) {
    form.addEventListener('submit', (event) => {
      event.preventDefault(); // fix: prevent form submit reload
      processAuthAttempt();
    });
    form.dataset.bound = 'true';
  }
  if (demoBtn && !demoBtn.dataset.bound) {
    demoBtn.addEventListener('click', enterDemoMode);
    demoBtn.dataset.bound = 'true';
  }
  const phoneInput = $('#phoneInput');
  if (phoneInput) phoneInput.focus();
}

function processAuthAttempt() {
  const phoneInput = $('#phoneInput');
  if (!phoneInput) {
    showErrorPanel('Champ téléphone introuvable');
    return;
  }
  const rawValue = phoneInput.value;
  const phone = normalizePhone(rawValue);
  logger.info('auth attempt', { rawValue, normalized: phone });
  showAuthError('');
  showAuthInfo('Vérification en cours...', 'info');
  setAuthProcessing(true, 'Vérification...');
  if (!isValidPhone(phone)) {
    showAuthError('Format invalide. Exemple: +2250123456789');
    showAuthInfo('Corrige le numéro et réessaie.', 'danger');
    setAuthProcessing(false);
    return;
  }
  if (phone === normalizePhone(SEED_USER.phone)) {
    userSession = { ...SEED_USER };
    logger.info('auth success', phone);
    finalizeAuth('seed');
    return;
  }
  logger.warn('auth fail - numéro non reconnu', phone);
  showAuthError('Accès refusé — numéro non reconnu');
  showAuthInfo('Envie de tester ? Utilise le mode démo.', 'info');
  setAuthProcessing(false);
}

function calculateEstimatedRevenue() {
  return Math.round(
    investments.filter((inv) => inv.status === 'active').reduce((sum, inv) => sum + inv.amount * settings.roi_rate, 0)
  );
}

function renderCards() {
  const cardsContainer = $('#cards');
  if (!cardsContainer || !userSession) return;
  cardsContainer.innerHTML = '';
  const rows = [
    { title: 'Solde principal', value: userSession.balance },
    { title: "Montant en cours d'investissement", value: userSession.investing_total },
    { title: 'Revenu estimé', value: calculateEstimatedRevenue() },
    { title: 'Solde après', value: userSession.balance + calculateEstimatedRevenue() }
  ];
  rows.forEach((row) => {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `<h4>${row.title}</h4><div class="value">${formatCurrency(row.value)}</div>`;
    cardsContainer.appendChild(card);
  });
}

function renderProfile() {
  const profile = $('#profileInfo');
  if (!profile || !userSession) return;
  profile.innerHTML = `
    <div><strong>${userSession.name}${userSession.demo ? ' (démo)' : ''}</strong></div>
    <div>${userSession.email}</div>
    <div>Tel: ${userSession.phone}</div>
    <div>Solde: ${formatCurrency(userSession.balance)}</div>
  `;
  const withdrawBeneficiary = $('#withdrawBeneficiary');
  if (withdrawBeneficiary) withdrawBeneficiary.value = userSession.name || '';
}

function renderInvestmentsList() {
  const container = $('#mainContent');
  if (!container) return;
  let card = $('#investmentsList');
  if (!card) {
    card = document.createElement('div');
    card.id = 'investmentsList';
    card.className = 'card';
    container.appendChild(card);
  }
  if (!investments.length) {
    card.innerHTML = '<h4>Investissements</h4><div>Aucun</div>';
    return;
  }
  card.innerHTML =
    '<h4>Investissements</h4>' +
    investments
      .map(
        (inv) =>
          `<div>${inv.id} — ${formatCurrency(inv.amount)} — ${inv.status} — fin: ${formatDateTZ(inv.end_time)}</div>`
      )
      .join('');
}

function renderWithdrawals() {
  const container = $('#mainContent');
  if (!container) return;
  let card = $('#withdrawalsList');
  if (!card) {
    card = document.createElement('div');
    card.id = 'withdrawalsList';
    card.className = 'card';
    container.appendChild(card);
  }
  if (!withdrawals.length) {
    card.innerHTML = '<h4>Retraits</h4><div>Aucun</div>';
    return;
  }
  card.innerHTML =
    '<h4>Retraits</h4>' +
    withdrawals.map((w) => `<div>${w.id} — ${formatCurrency(w.amount)} — ${w.status}</div>`).join('');
}

function showActivationBanner() {
  const banner = $('#activationBanner');
  if (!banner) return;
  if (userSession && !userSession.activated) {
    banner.classList.remove('hidden');
    banner.textContent = 'Compte non activé — certaines actions bloquées';
  } else {
    banner.classList.add('hidden');
  }
}

function openInvestModal(amount) {
  const modal = $('#investModal');
  const input = $('#investAmount');
  if (!modal || !input) return;
  input.value = amount || '';
  updateRoiEstimate();
  modal.classList.remove('hidden');
}

function closeInvestModal() {
  closeModal('investModal');
}

function updateRoiEstimate() {
  const input = $('#investAmount');
  const roiDisplay = $('#roiEstimate');
  if (!input || !roiDisplay) return;
  const amount = Number(input.value || 0);
  if (!amount) {
    roiDisplay.textContent = 'Estimation gain: -';
    return;
  }
  const gain = Math.round(amount * settings.roi_rate);
  roiDisplay.textContent = `Estimation gain: ${formatCurrency(gain)} (ROI ${Math.round(settings.roi_rate * 100)}%)`;
}

function canInvestNow() {
  if (!userSession) return false;
  const last = userSession.last_investment_at || 0;
  if (last) {
    const elapsed = Date.now() - last;
    if (elapsed < settings.min_invest_interval_ms) {
      const nextTimestamp = last + settings.min_invest_interval_ms;
      const nextDateHuman = formatDateTZ(nextTimestamp);
      alert(`Investissement bloqué : prochain créneau disponible le ${nextDateHuman}`);
      logger.warn('invest blocked by cooldown', { last, nextDateHuman });
      return false;
    }
  }
  return true;
}

function confirmInvest() {
  if (!userSession || investProcessing) return;
  const input = $('#investAmount');
  const amount = Number((input && input.value) || 0);
  if (!(amount > 0)) {
    alert('Saisissez un montant > 0');
    return;
  }
  if (!canInvestNow()) {
    return;
  }
  if (amount > userSession.balance) {
    alert('Solde insuffisant');
    return;
  }
  investProcessing = true;
  const btn = $('#btnConfirmInvest');
  if (btn) {
    btn.disabled = true;
    if (investUnlockTimer) clearTimeout(investUnlockTimer);
    investUnlockTimer = setTimeout(() => {
      btn.disabled = false;
      investProcessing = false;
    }, 5000);
  }
  logger.info('invest request', amount);
  const now = Date.now();
  userSession.balance -= amount;
  userSession.investing_total += amount;
  const investment = {
    id: generateId('inv'),
    amount,
    roi_rate: settings.roi_rate,
    start_time: now,
    end_time: now + settings.invest_duration_ms,
    status: 'active'
  };
  investments.push(investment);
  userSession.last_investment_at = now;
  scheduleInvestmentCompletion(investment);
  renderCards();
  renderInvestmentsList();
  persistState();
  setTimeout(() => {
    closeInvestModal();
    investProcessing = false;
    if (btn) btn.disabled = false;
  }, 300);
}

function scheduleInvestmentCompletion(investment) {
  const remaining = investment.end_time - Date.now();
  if (remaining <= 0) {
    completeInvestment(investment.id);
    return;
  }
  setTimeout(() => completeInvestment(investment.id), remaining);
}

function completeInvestment(invId) {
  const inv = investments.find((item) => item.id === invId);
  if (!inv || inv.status !== 'active' || !userSession) return;
  const profit = Math.round(inv.amount * inv.roi_rate);
  userSession.balance += inv.amount + profit;
  userSession.investing_total = Math.max(0, userSession.investing_total - inv.amount);
  inv.status = 'completed';
  logger.info('investment completed', invId, 'profit', profit);
  renderCards();
  renderInvestmentsList();
  persistState();
}

function handleWithdrawRequest() {
  if (!userSession) return;
  const network = ($('#withdrawNetwork') && $('#withdrawNetwork').value) || '';
  const phone = ($('#withdrawPhone') && $('#withdrawPhone').value) || '';
  const name = ($('#withdrawBeneficiary') && $('#withdrawBeneficiary').value) || '';
  const amount = Number(($('#withdrawAmount') && $('#withdrawAmount').value) || 0);
  logger.info('withdraw requested', { network, phone, name, amount });
  if (!isValidPhone(phone)) {
    alert('Numéro destinataire invalide');
    return;
  }
  if (!userSession.activated) {
    alert('Compte non activé. Pour activer, contacte WhatsApp : +1 (672) 275-0771');
    toggleAuthFailBanner(true);
    return;
  }
  if (amount <= 0 || amount > userSession.balance) {
    alert('Montant invalide ou solde insuffisant');
    return;
  }
  const withdrawal = {
    id: generateId('wd'),
    amount,
    network,
    phone: normalizePhone(phone),
    beneficiary_name: name,
    status: 'pending',
    created_at: Date.now()
  };
  withdrawals.push(withdrawal);
  userSession.balance -= amount;
  renderCards();
  renderWithdrawals();
  persistState();
}

function handleActivationRequest() {
  if (!userSession) return;
  const fileInput = $('#kycFile');
  const file = fileInput && fileInput.files && fileInput.files[0];
  if (!file) {
    alert('Sélectionne un fichier pour simuler le KYC');
    return;
  }
  logger.info('KYC simulation avec fichier', file.name);
  setTimeout(() => {
    userSession.activated = true;
    showActivationBanner();
    renderProfile();
    alert('Compte activé (simulation)');
    persistState();
  }, 800);
}

function exportState() {
  const now = new Date();
  const filename = `state_session_${now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace('T', '_')
    .slice(0, 15)}.json`;
  downloadJSON(filename, { userSession, investments, withdrawals, settings });
}

async function handleImportFile(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  try {
    const parsed = await readJSONFile(file);
    if (!parsed || !parsed.userSession) throw new Error('Fichier JSON invalide');
    userSession = parsed.userSession;
    investments = parsed.investments || [];
    withdrawals = parsed.withdrawals || [];
    if (parsed.settings) Object.assign(settings, parsed.settings);
    logger.info('imported state', file.name);
    investments.filter((inv) => inv.status === 'active').forEach(scheduleInvestmentCompletion);
    renderAll();
  } catch (err) {
    logger.error('Import failed', err);
    alert('Import failed: ' + err.message);
  } finally {
    event.target.value = '';
    persistState();
  }
}

function renderAll() {
  renderCards();
  renderProfile();
  renderInvestmentsList();
  renderWithdrawals();
  showActivationBanner();
  focusDashboard();
}

function mountUIOnce() {
  if (uiMounted) return;
  const btnInvestPreset = $('#btnInvestPreset');
  const btnInvestOpen = $('#btnInvestOpen');
  const btnExport = $('#btnExport');
  const btnImport = $('#btnImport');
  const fileInput = $('#fileImport');
  if (btnInvestPreset) btnInvestPreset.addEventListener('click', () => openInvestModal(800000));
  if (btnInvestOpen) btnInvestOpen.addEventListener('click', () => openInvestModal());
  if (btnExport) btnExport.addEventListener('click', exportState);
  if (btnImport && fileInput) btnImport.addEventListener('click', () => fileInput.click());
  if (fileInput) fileInput.addEventListener('change', handleImportFile);
  $$('.preset').forEach((btn) =>
    btn.addEventListener('click', (event) => {
      const amount = Number(event.currentTarget.dataset.amount || 0);
      const input = $('#investAmount');
      if (input) {
        input.value = amount;
        updateRoiEstimate();
      }
    })
  );
  const investAmount = $('#investAmount');
  if (investAmount) investAmount.addEventListener('input', updateRoiEstimate);
  const btnConfirmInvest = $('#btnConfirmInvest');
  if (btnConfirmInvest) btnConfirmInvest.addEventListener('click', confirmInvest);
  const btnCancelInvest = $('#btnCancelInvest');
  if (btnCancelInvest) btnCancelInvest.addEventListener('click', closeInvestModal);
  const btnWithdraw = $('#btnWithdraw');
  if (btnWithdraw) btnWithdraw.addEventListener('click', handleWithdrawRequest);
  const btnRequestActivation = $('#btnRequestActivation');
  if (btnRequestActivation) btnRequestActivation.addEventListener('click', handleActivationRequest);
  uiMounted = true;
}

/* auto-modifié: 2025-12-01 - modal open/close + bindings */
function openModal(id) {
  const modal = document.getElementById(id);
  if (!modal) {
    console.warn('modal not found', id);
    return;
  }
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden', 'false');
  const focusable = modal.querySelector('input, select, button');
  if (focusable) focusable.focus();
  console.log('open modal', id);
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden', 'true');
  console.log('close modal', id);
}

function closeAllModals() {
  document.querySelectorAll('.modal').forEach((modal) => {
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
  });
}

function bindModalTriggers() {
  const openInvest = document.getElementById('open-invest-btn');
  if (openInvest && !openInvest.dataset.bound) {
    openInvest.addEventListener('click', () => openModal('investModal'));
    openInvest.dataset.bound = 'true';
  }
  const openWithdraw = document.getElementById('open-withdraw-btn');
  if (openWithdraw && !openWithdraw.dataset.bound) {
    openWithdraw.addEventListener('click', () => openModal('withdrawModal'));
    openWithdraw.dataset.bound = 'true';
  }
  const openProfile = document.getElementById('open-profile-btn');
  if (openProfile && !openProfile.dataset.bound) {
    openProfile.addEventListener('click', () => openModal('profileModal'));
    openProfile.dataset.bound = 'true';
  }

  document.addEventListener('click', (event) => {
    const closeBtn = event.target.closest('.modal-close');
    if (closeBtn) {
      const target = closeBtn.getAttribute('data-target') || closeBtn.closest('.modal')?.id;
      if (target) closeModal(target);
      return;
    }
    const modal = event.target.closest('.modal');
    if (modal && !event.target.closest('.modal-content')) {
      closeModal(modal.id);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeAllModals();
    }
  });
}

function reattachHandlersAfterMove() {
  const withdrawButton = document.getElementById('btnWithdraw');
  if (withdrawButton && !withdrawButton.dataset.bound) {
    withdrawButton.addEventListener('click', () => {
      logger.info('withdraw confirm via modal');
      handleWithdrawRequest();
    });
    withdrawButton.dataset.bound = 'true';
  }

  const cancelInvest = document.getElementById('btnCancelInvest');
  if (cancelInvest && !cancelInvest.dataset.bound) {
    cancelInvest.addEventListener('click', () => closeModal('investModal'));
    cancelInvest.dataset.bound = 'true';
  }

  const investConfirm = document.getElementById('btnConfirmInvest');
  if (investConfirm && !investConfirm.dataset.bound) {
    investConfirm.addEventListener('click', () => confirmInvest());
    investConfirm.dataset.bound = 'true';
  }

  const activationBtn = document.getElementById('btnRequestActivation');
  if (activationBtn && !activationBtn.dataset.bound) {
    activationBtn.addEventListener('click', () => handleActivationRequest());
    activationBtn.dataset.bound = 'true';
  }
}

function persistState() {
  try {
    const data = {
      userSession,
      investments,
      withdrawals,
      settings
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    logger.error('persistState failed', err);
  }
}

function restoreState() {
  try {
    const serialized = localStorage.getItem(STORAGE_KEY);
    if (!serialized) return false;
    const parsed = JSON.parse(serialized);
    if (!parsed || !parsed.userSession) return false;
    userSession = parsed.userSession;
    investments = parsed.investments || [];
    withdrawals = parsed.withdrawals || [];
    if (parsed.settings) Object.assign(settings, parsed.settings);
    logger.info('state restored from storage');
    return true;
  } catch (err) {
    logger.error('restoreState failed', err);
    return false;
  }
}

function loadTradingViewWidget() {
  if (tradingViewInjected) return;
  const container = document.getElementById('tv_container');
  if (!container) return;
  tradingViewInjected = true;
  const script = document.createElement('script');
  script.src = 'https://s3.tradingview.com/tv.js';
  script.async = true;
  script.onload = () => {
    try {
      if (window.TradingView) {
        new window.TradingView.widget({
          container_id: 'tv_container',
          width: '100%',
          height: 360,
          symbol: 'BINANCE:BTCUSDT',
          interval: '60',
          timezone: 'Europe/Paris',
          theme: 'light',
          style: '1',
          locale: 'fr'
        });
        logger.info('TradingView widget loaded');
      } else {
        container.innerHTML = '<div class="tv-placeholder">TradingView non disponible</div>';
      }
    } catch (err) {
      showErrorPanel(err);
      container.innerHTML = '<div class="tv-placeholder">Erreur TradingView</div>';
    }
  };
  script.onerror = () => {
    container.innerHTML = '<div class="tv-placeholder">Impossible de charger TradingView (réseau)</div>';
    logger.warn('TradingView script failed to load');
  };
  document.body.appendChild(script);
}

function initializeSession({ mode } = {}) {
  if (!userSession) {
    showErrorPanel('Session introuvable après authentification');
    return;
  }
  try {
    logger.info('initializing session', userSession.id, mode);
    if (!mode) {
      // mode undefined when restoring from storage
      investments = investments || [];
      withdrawals = withdrawals || [];
      userSession.investing_total = investments
        .filter((inv) => inv.status === 'active')
        .reduce((sum, inv) => sum + inv.amount, 0);
    } else {
      investments = [];
      withdrawals = [];
      userSession.investing_total = 0;
    }
    ensureRoot();
    mountUIOnce();
    bindModalTriggers();
    initTimestamp();
    investments.filter((inv) => inv.status === 'active').forEach(scheduleInvestmentCompletion);
    renderAll();
    persistState();
    setHealth(HEALTH_STATES.ready);
  } catch (err) {
    showErrorPanel(err);
  }
}

function boot() {
  const init = () => {
    try {
      if (DEBUG && document.body) {
        document.body.setAttribute('data-debug', 'true');
      }
      ensureRoot();
      setHealth(HEALTH_STATES.auth);
      guardHealthBadge();
      mountUIOnce();
      bindModalTriggers();
      if (restoreState()) {
        initializeSession();
        closeAuthModal();
        logger.info('session auto-restored, skip auth modal');
      } else {
        mountAuthModal();
      }
      loadTradingViewWidget();
      window.__INV = {
        settings,
        investments,
        withdrawals,
        getState: () => ({ userSession, investments, withdrawals, settings }),
        setPhoneRegex
      };
      logger.info('app boot complete — auth modal ready');
    } catch (err) {
      showErrorPanel(err);
    }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}

boot();
