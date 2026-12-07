(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const loginView = $('#loginView');
  const appView = $('#appView');
  const loginForm = $('#loginForm');
  const loginError = $('#loginError');
  const dialogBackdrop = $('#dialogBackdrop');
  const toast = $('#toast');
  const apiBaseUrl = String(window.PHC_API_BASE_URL || '').trim().replace(/\/$/, '');
  const FALLBACK_HOLDER_NAME = 'PERELLI JENNA MARIE';
  const STORAGE_HOLDER_KEY = 'phc_account_holder_name';
  const STORAGE_HOLDER_MAP_KEY = 'phc_account_holder_by_email';
  const DEFAULT_DUE_AMOUNT = 0;
  const DEFAULT_MAIN_BALANCE = 190000;
  const SUPPORT_PHONE_DISPLAY = '+1 (281) 654-5160';
  const SUPPORT_PHONE_HREF = 'tel:+12816545160';
  let toastTimer;
  let signedInUser = null;
  let authToken = '';
  let activeHolderName = getSavedHolderName();
  let selectedWithdrawMethod = '';

  const FALLBACK_TRANSACTIONS = [
    { description: 'Opening Account Balance — PERELLI JENNA MARIE', date: '2026-11-18', category: 'Deposit', amount: 20.00, currency: 'USD', status: 'completed' },
    { description: 'Fee & Transaction Notice — Please kindly pay the amount currently due to proceed.', date: '2026-11-20', category: 'Fees', amount: -20.00, currency: 'USD', status: 'pending' },
    { description: 'Withdrawal Request — Amount Due: $0', date: '2026-11-22', category: 'Withdrawal', amount: -20.00, currency: 'USD', status: 'failed' },
    { description: 'Account Settlement Credit', date: '2026-11-23', category: 'Transfer', amount: 20.00, currency: 'USD', status: 'completed' }
  ];

  const money = (amount, currency = 'USD') => {
    const num = Number(amount || 0);
    if (num === 0) return '$0';
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2 }).format(num);
  };
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

  function readNameMap() {
    try {
      const raw = localStorage.getItem(STORAGE_HOLDER_MAP_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function getSavedHolderName(email = '') {
    const cleanEmail = String(email || '').trim().toLowerCase();
    try {
      if (cleanEmail) {
        const map = readNameMap();
        if (map[cleanEmail] && String(map[cleanEmail]).trim()) {
          return String(map[cleanEmail]).trim();
        }
      }
      const saved = localStorage.getItem(STORAGE_HOLDER_KEY);
      return saved && saved.trim() ? saved.trim() : FALLBACK_HOLDER_NAME;
    } catch (_) {
      return FALLBACK_HOLDER_NAME;
    }
  }

  function saveHolderName(name, email = '') {
    const cleanName = String(name || '').trim();
    if (!cleanName) return;
    activeHolderName = cleanName;
    try {
      localStorage.setItem(STORAGE_HOLDER_KEY, cleanName);
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (cleanEmail) {
        const map = readNameMap();
        map[cleanEmail] = cleanName;
        localStorage.setItem(STORAGE_HOLDER_MAP_KEY, JSON.stringify(map));
      }
    } catch (_) {}
  }

  function resolveHolderName(user) {
    const email = String(user?.email || $('#email')?.value || $('#signupEmail')?.value || '').trim().toLowerCase();
    const fromUser = user?.full_name || user?.fullName || user?.name || user?.user_metadata?.full_name || user?.user_metadata?.name;
    if (fromUser && String(fromUser).trim()) {
      return String(fromUser).trim();
    }
    if (email) {
      const map = readNameMap();
      if (map[email] && String(map[email]).trim()) {
        return String(map[email]).trim();
      }
    }
    return activeHolderName || getSavedHolderName(email);
  }

  async function api(path, options = {}) {
    const target = apiBaseUrl ? new URL(path, apiBaseUrl).toString() : path;
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const response = await fetch(target, { ...options, credentials: 'include', headers });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'The request could not be completed.');
    return payload;
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
  }

  function showLogin(message = '') {
    loginView.hidden = false;
    appView.hidden = true;
    signedInUser = null;
    authToken = '';
    loginError.textContent = message;
  }

  function renderAccount(account, due) {
    const holderName = resolveHolderName(signedInUser);
    const name = account?.name || 'Primary Account';
    const currency = account?.currency || 'USD';
    const rawTotal = account?.balance ?? account?.total;
    const total = rawTotal !== undefined && rawTotal !== null && Number(rawTotal) > 0 ? Number(rawTotal) : DEFAULT_MAIN_BALANCE;
    const rawAvailable = account?.available_balance ?? account?.available;
    const available = rawAvailable !== undefined && rawAvailable !== null && Number(rawAvailable) > 0 ? Number(rawAvailable) : total;
    const outstanding = DEFAULT_DUE_AMOUNT;

    let holderEl = $('#cardHolderName');
    const totalEl = $('#totalBalance');
    if (!holderEl && totalEl && totalEl.parentNode) {
      holderEl = document.createElement('p');
      holderEl.id = 'cardHolderName';
      holderEl.className = 'card-holder-name';
      holderEl.style.cssText = 'margin:6px 0 2px;font-size:12px;font-weight:700;letter-spacing:.4px;color:#eef4ff;';
      totalEl.parentNode.insertBefore(holderEl, totalEl);
    }
    if (holderEl) holderEl.textContent = holderName;

    $('#accountLabel').textContent = name;
    $('#totalBalance').textContent = money(total, currency);
    $('#availableBalance').textContent = money(available, currency);
    $('#accountBalance').textContent = money(total, currency);
    $('#outstandingAmount').textContent = money(outstanding, currency);
    $('#summaryTotal').textContent = money(total, currency);
    $('#summaryAvailable').textContent = money(available, currency);
    $('#summaryDue').textContent = money(outstanding, currency);
    $('#accountList').innerHTML = `<div class="account-tile"><div class="account-tile-top"><span class="tile-symbol">▣</span><span class="account-status"><i></i> ${escapeHTML(account?.status || 'Active')}</span></div><p>${escapeHTML(holderName)} · ${escapeHTML(name)}</p><strong>${money(total, currency)}</strong><small>${escapeHTML(account?.type || 'Account')} <span>${escapeHTML(account?.masked || '')}</span></small></div>`;
  }

  function renderTransactions(rows) {
    const list = Array.isArray(rows) && rows.length ? rows : FALLBACK_TRANSACTIONS;
    const icons = ['↙', '▦', '↗'];
    const html = list.slice(0, 5).map((row, index) => {
      const status = String(row.status || 'Pending').toLowerCase();
      const statusClass = ['completed', 'pending', 'failed'].includes(status) ? status : 'pending';
      const amount = Number(row.amount || 0);
      const date = row.date || row.created_at;
      const dateLabel = date ? new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '—';
      return `<tr><td><span class="transaction-icon ${index === 1 ? 'purple' : index === 2 ? 'green' : ''}">${icons[index % icons.length]}</span><span class="transaction-title">${escapeHTML(row.description || 'Account activity')}</span></td><td>${escapeHTML(dateLabel)}</td><td>${escapeHTML(row.category || 'Account')}</td><td class="${amount >= 0 ? 'amount-positive' : ''}">${amount >= 0 ? '+' : '−'}${money(Math.abs(amount), row.currency || 'USD')}</td><td><span class="status-pill ${statusClass}">${escapeHTML(statusClass.charAt(0).toUpperCase() + statusClass.slice(1))}</span></td></tr>`;
    }).join('');
    $('#transactionRows').innerHTML = html || '<tr><td colspan="5">No account activity is available.</td></tr>';
  }

  function openDashboard({ user, account, due, transactions } = {}) {
    signedInUser = user;
    const email = user?.email || $('#email')?.value || $('#signupEmail')?.value || '';
    const displayName = resolveHolderName(user);
    saveHolderName(displayName, email);
    loginView.hidden = true;
    appView.hidden = false;
    $('#profileName').textContent = displayName;
    const avatar = document.querySelector('.avatar');
    if (avatar) avatar.textContent = displayName.charAt(0).toUpperCase();
    renderAccount(account, due);
    renderTransactions(transactions);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function loadRealDashboard(user) {
    try {
      const data = await api('/api/dashboard');
      const accounts = data.accounts || [];
      const account = accounts[0] || { name: 'Primary Account', type: 'Account', status: 'Active', currency: 'USD', balance: DEFAULT_MAIN_BALANCE, available_balance: DEFAULT_MAIN_BALANCE };
      const due = DEFAULT_DUE_AMOUNT;
      openDashboard({ user: user || data.user, account, due, transactions: data.transactions || [] });
    } catch (_) {
      openDashboard({
        user,
        account: { name: 'Primary Account', type: 'Account', status: 'Active', currency: 'USD', balance: DEFAULT_MAIN_BALANCE, available_balance: DEFAULT_MAIN_BALANCE },
        due: DEFAULT_DUE_AMOUNT,
        transactions: FALLBACK_TRANSACTIONS
      });
    }
  }

  function ensureWithdrawExtraContainer() {
    let container = $('#withdrawOptionsContainer');
    const dialogBody = $('#dialogBody');
    if (!container && dialogBody && dialogBody.parentNode) {
      container = document.createElement('div');
      container.id = 'withdrawOptionsContainer';
      container.className = 'withdraw-dialog-extra';
      dialogBody.parentNode.insertBefore(container, dialogBody.nextSibling);
    }
    return container;
  }

  function renderWithdrawOptionsUI(container, currentDueText) {
    selectedWithdrawMethod = '';
    const methods = ['Cash App', 'PayPal', 'Venmo', 'Bank'];
    container.innerHTML = `
      <div class="withdraw-method-grid">
        ${methods.map((m) => `<button type="button" class="withdraw-method-chip" data-withdraw-method="${escapeHTML(m)}">${escapeHTML(m)}</button>`).join('')}
      </div>
      <div id="withdrawMethodField" class="withdraw-method-field" hidden>
        <label id="withdrawMethodLabel" for="withdrawMethodInput">Account details</label>
        <input id="withdrawMethodInput" type="text" placeholder="Enter account details">
        <button type="button" id="withdrawMethodSubmit" class="withdraw-method-submit">Continue</button>
        <p id="withdrawMethodNote" class="withdraw-method-note"></p>
      </div>
      <div class="withdraw-support-line">
        <span>Contact support for more options or assistance:</span>
        <a href="${SUPPORT_PHONE_HREF}">${escapeHTML(SUPPORT_PHONE_DISPLAY)}</a>
      </div>
    `;

    container.querySelectorAll('[data-withdraw-method]').forEach((btn) => {
      btn.addEventListener('click', () => {
        container.querySelectorAll('[data-withdraw-method]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        selectedWithdrawMethod = btn.getAttribute('data-withdraw-method') || '';
        const field = $('#withdrawMethodField');
        const label = $('#withdrawMethodLabel');
        const input = $('#withdrawMethodInput');
        const note = $('#withdrawMethodNote');
        if (label) label.textContent = `${selectedWithdrawMethod} details`;
        if (input) input.value = '';
        if (note) note.textContent = '';
        if (field) field.hidden = false;
      });
    });

    $('#withdrawMethodSubmit')?.addEventListener('click', () => {
      const note = $('#withdrawMethodNote');
      if (!selectedWithdrawMethod) {
        if (note) note.textContent = 'Select Cash App, PayPal, Venmo, or Bank.';
        return;
      }
      if (note) {
        note.textContent = `Payment due is ${currentDueText}. Contact support (${SUPPORT_PHONE_DISPLAY}) for assistance.`;
      }
    });
  }

  function openInfo(kind) {
    const currentDueText = money(DEFAULT_DUE_AMOUNT);
    const extraContainer = ensureWithdrawExtraContainer();
    const dialogNote = document.querySelector('.dialog-note');

    if (kind === 'withdraw') {
      $('#dialogEyebrow').textContent = 'WITHDRAWAL OPTIONS';
      $('#dialogTitle').textContent = 'Withdraw';
      $('#dialogBody').textContent = 'Select a withdrawal option below.';
      $('#dialogBody').classList.remove('dialog-body-emphasis');
      $('#dialogIcon').textContent = '↗';
      const amount = $('#dialogAmount');
      amount.textContent = `Payment due: ${currentDueText}`;
      amount.hidden = false;
      if (dialogNote) dialogNote.hidden = true;
      if (extraContainer) {
        extraContainer.hidden = false;
        renderWithdrawOptionsUI(extraContainer, currentDueText);
      }
      dialogBackdrop.hidden = false;
      $('#dialogClose').focus();
      return;
    }

    if (extraContainer) {
      extraContainer.hidden = true;
      extraContainer.innerHTML = '';
    }
    if (dialogNote) dialogNote.hidden = false;

    const details = {
      fees: { eyebrow: 'FEES & TRANSACTION HISTORY', title: 'View Fees & Transaction History', body: 'Please kindly pay the amount currently due to proceed.', amount: '', icon: '▤' },
      amount: { eyebrow: 'ACCOUNT INFORMATION', title: 'OUTSTANDING AMOUNT', body: 'This amount is shown for account information. Please verify any actual charge directly with an authorized account representative.', amount: currentDueText, icon: '$' }
    };
    const item = details[kind];
    if (!item) return;
    $('#dialogEyebrow').textContent = item.eyebrow;
    $('#dialogTitle').textContent = item.title;
    $('#dialogBody').textContent = item.body;
    $('#dialogBody').classList.toggle('dialog-body-emphasis', kind === 'fees');
    $('#dialogIcon').textContent = item.icon;
    const amount = $('#dialogAmount');
    amount.textContent = item.amount;
    amount.hidden = !item.amount;
    dialogBackdrop.hidden = false;
    $('#dialogClose').focus();
  }

  function closeDialog() { dialogBackdrop.hidden = true; }

  function onAction(action) {
    if (action === 'withdraw') {
      return openInfo('withdraw');
    }
    if (action === 'fees') {
      showToast('Please kindly pay the amount currently due to proceed.');
      return openInfo('fees');
    }
    if (action === 'amount') {
      return openInfo('amount');
    }
    if (action === 'settings') {
      return showToast('Account settings are available through your account administrator.');
    }
  }

  function setActiveSection(section) {
    document.querySelectorAll('[data-section]').forEach((button) => button.classList.toggle('active', button.dataset.section === section));
    if (section === 'transactions') { window.location.assign('/transactions.html'); return; }
    const target = section === 'accounts' ? '#accountsSection' : section === 'transactions' ? '#transactionsSection' : section === 'settings' ? null : '.welcome-row';
    if (target) document.querySelector(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else if (section === 'settings') showToast('Account settings are available through your account administrator.');
    $('#sidebar').classList.remove('open');
  }

  document.addEventListener('keydown', (event) => {
    const actionCard = event.target.closest('.due-card[data-action]');
    if (actionCard && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      onAction(actionCard.dataset.action);
    }
  });
  document.addEventListener('click', (event) => {
    const actionButton = event.target.closest('[data-action]');
    const sectionButton = event.target.closest('[data-section]');
    if (actionButton) onAction(actionButton.dataset.action);
    else if (sectionButton) setActiveSection(sectionButton.dataset.section);
  });

  const signupForm = $('#signupForm');
  const authTitle = $('#authTitle');
  const authSubtitle = $('#authSubtitle');
  const authEyebrow = $('#authEyebrow');
  function showSignupForm() {
    loginForm.hidden = true;
    signupForm.hidden = false;
    $('#loginSwitch').hidden = true;
    $('#signupSwitch').hidden = false;
    authEyebrow.textContent = 'CREATE ACCOUNT';
    authTitle.textContent = 'Create your account';
    authSubtitle.textContent = 'Enter your full name, email address, and password to register.';
    $('#signupEmail').value = $('#email').value.trim();
    const fullNameInput = $('#signupFullName');
    if (fullNameInput) {
      fullNameInput.focus();
    } else {
      $('#signupEmail').focus();
    }
  }
  function showLoginForm() {
    signupForm.hidden = true;
    loginForm.hidden = false;
    $('#signupSwitch').hidden = true;
    $('#loginSwitch').hidden = false;
    authEyebrow.textContent = 'WELCOME BACK';
    authTitle.textContent = 'Sign in to your account';
    authSubtitle.textContent = 'Enter the credentials provided for your account.';
    $('#email').focus();
  }
  $('#showSignup').addEventListener('click', showSignupForm);
  $('#showLogin').addEventListener('click', showLoginForm);

  signupForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = $('#signupMessage');
    message.classList.remove('success');
    message.textContent = '';

    const fullName = ($('#signupFullName')?.value || '').trim();
    const email = ($('#signupEmail')?.value || '').trim();
    const phone = ($('#signupPhone')?.value || '').trim();
    const password = $('#signupPassword').value;

    if (!fullName) {
      message.textContent = 'Please enter your full name.';
      $('#signupFullName')?.focus();
      return;
    }

    if (password !== $('#confirmPassword').value) {
      message.textContent = 'The passwords do not match.';
      return;
    }

    saveHolderName(fullName, email);

    const submit = signupForm.querySelector('[type="submit"]');
    submit.disabled = true;
    submit.textContent = 'Creating account…';
    try {
      const payload = {
        full_name: fullName,
        name: fullName,
        email,
        password
      };
      if (phone) payload.phone = phone;

      const result = await api('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) });
      const mergedUser = { ...(result.user || {}), full_name: fullName, name: fullName, email, ...(phone ? { phone } : {}) };
      if (result.authenticated || result.user || result.token || result.access_token) {
        authToken = result.token || result.access_token || result.session?.access_token || '';
        await loadRealDashboard(mergedUser);
      } else {
        message.classList.add('success');
        message.textContent = result.message || 'Account created. You can now sign in with your email and password.';
        $('#signupPassword').value = '';
        $('#confirmPassword').value = '';
        $('#email').value = email;
      }
    } catch (error) {
      message.textContent = error.message;
    } finally {
      submit.disabled = false;
      submit.innerHTML = 'Create account <span aria-hidden="true">→</span>';
    }
  });

  $('#togglePassword').addEventListener('click', () => {
    const input = $('#password');
    const shown = input.type === 'password';
    input.type = shown ? 'text' : 'password';
    $('#togglePassword').textContent = shown ? 'Hide' : 'Show';
    $('#togglePassword').setAttribute('aria-label', shown ? 'Hide password' : 'Show password');
  });
  $('#forgotPassword').addEventListener('click', async () => {
    const email = $('#email').value.trim();
    if (!email) { loginError.textContent = 'Enter your email address first to request password-reset instructions.'; $('#email').focus(); return; }
    try { await api('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }); }
    catch (_) { /* Keep account existence and provider configuration private. */ }
    loginError.textContent = 'If password recovery is enabled for this account, instructions will be sent to the address provided.';
  });
  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    loginError.textContent = '';
    const email = $('#email').value.trim();
    const submit = loginForm.querySelector('[type="submit"]');
    submit.disabled = true;
    submit.textContent = 'Signing in…';
    try {
      const result = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password: $('#password').value, remember: $('#remember').checked }) });
      authToken = result.token || result.access_token || result.session?.access_token || '';
      const userWithEmail = { ...(result.user || {}), email: result.user?.email || email };
      await loadRealDashboard(userWithEmail);
    } catch (error) {
      loginError.textContent = error.message === 'Invalid login credentials' ? 'The email address or password is incorrect.' : error.message;
    } finally {
      submit.disabled = false;
      submit.innerHTML = 'Sign in <span aria-hidden="true">→</span>';
    }
  });
  $('#logoutButton').addEventListener('click', async () => {
    try { await api('/api/auth/logout', { method: 'POST', body: '{}' }); } catch (_) {}
    showLogin('You have signed out.');
  });
  $('#dialogClose').addEventListener('click', closeDialog);
  $('#dialogDone').addEventListener('click', closeDialog);
  dialogBackdrop.addEventListener('click', (event) => { if (event.target === dialogBackdrop) closeDialog(); });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') { closeDialog(); $('#sidebar').classList.remove('open'); } });
  $('#menuToggle').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  $('#notificationButton').addEventListener('click', () => showToast('You are viewing the latest available account information.'));
  $('#profileButton').addEventListener('click', () => showToast(resolveHolderName(signedInUser)));
  document.querySelectorAll('[data-tip]').forEach((button) => button.addEventListener('click', () => showToast(button.dataset.tip)));
  $('#currentDate').textContent = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date());
  if (new URLSearchParams(location.search).has('authRequired')) loginError.textContent = 'Please sign in to access your account.';

  (async () => {
    try {
      const status = await api('/api/config');
      if (!status.supabaseConfigured) {
        $('#setupNote').hidden = false;
        $('#setupNote').textContent = 'Sign-in is not configured yet. Connect Supabase in the backend environment to enable authorized account access.';
      }
      const session = await api('/api/auth/me');
      if (session.user) await loadRealDashboard(session.user);
    } catch (_) { /* Keep the sign-in view visible when authentication cannot be verified. */ }
  })();
})();