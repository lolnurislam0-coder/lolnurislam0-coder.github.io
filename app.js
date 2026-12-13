(() => {
  const TG_USERNAME = 'lolkaa123';
  const TG_BASE_URL = `https://t.me/${TG_USERNAME}`;
  const ADMIN_PASSWORD = '@kompo682';
  // Вставьте сюда ссылку вашей Firebase Realtime Database (например: https://my-site-default-rtdb.firebaseio.com),
  // чтобы все посетители с любых устройств автоматически сохранялись в вашу админку.
  const DEFAULT_FIREBASE_URL = '';
  // При желании прошить уведомления в Telegram-бот для всех посетителей с любых телефонов:
  const DEFAULT_TG_BOT_TOKEN = '';
  const DEFAULT_TG_CHAT_ID = '';

  const STORAGE_KEYS = {
    totalVisits: 'devstudio_total_visits',
    todayVisits: 'devstudio_today_visits',
    orders: 'devstudio_orders',
    humanChat: 'devstudio_human_chat',
    aiChat: 'devstudio_ai_chat',
    aiSettings: 'devstudio_ai_settings',
    tgBotSettings: 'devstudio_tg_bot_settings',
    adminUnlocked: 'devstudio_admin_unlocked',
    visitors: 'devstudio_visitors',
    currentVisitorEmail: 'devstudio_current_visitor_email',
    bannedEmails: 'devstudio_banned_emails',
    deviceBanEmail: 'devstudio_device_ban_email',
    discountSettings: 'devstudio_discount_settings',
    adsList: 'devstudio_ads_list',
    firebaseUrl: 'devstudio_firebase_url'
  };

  const PROJECT_LABELS = {
    landing: 'Лендинг (Landing Page)',
    corporate: 'Многостраничный сайт',
    shop: 'Интернет-магазин',
    webapp: 'Веб-приложение / Сервис',
    redesign: 'Доработка / Редизайн сайта'
  };

  const STATUS_META = {
    new: { label: '🆕 Новая', cls: 'status-new' },
    work: { label: '⚡ В работе', cls: 'status-work' },
    done: { label: '✅ Выполнена', cls: 'status-done' }
  };

  // State
  let userStartedChat = false;
  let baseOnline = 11;
  let baseChatting = 3;
  let activeTabsCount = 1;
  let adminFilter = 'all';
  let lastSubmittedOrderText = '';
  const tabId = Math.random().toString(36).slice(2, 10);
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('devstudio_sync') : null;

  // DOM helpers
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function formatNumber(num) {
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  function formatTime(date = new Date()) {
    return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }

  function showToast(text) {
    const container = $('#toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = text;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3400);
  }

  function buildTgUrl(text) {
    if (!text) return TG_BASE_URL;
    return `${TG_BASE_URL}?text=${encodeURIComponent(text)}`;
  }

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {
      // Fallback below
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_) {
      ok = false;
    }
    ta.remove();
    return ok;
  }

  function compressImageFile(file, maxSize = 900, quality = 0.78) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('Выберите изображение (JPG, PNG, WebP).'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Не удалось прочитать файл.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Файл не является картинкой.'));
        img.onload = () => {
          let { width, height } = img;
          if (width > maxSize || height > maxSize) {
            if (width > height) {
              height = Math.round((height * maxSize) / width);
              width = maxSize;
            } else {
              width = Math.round((width * maxSize) / height);
              height = maxSize;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function openImageLightbox(src, caption = '') {
    $('#lightbox-img').src = src;
    $('#lightbox-caption').textContent = caption;
    $('#image-lightbox-modal').classList.remove('hidden');
  }

  // ---------- 1. Live Visitor & Chat Telemetry ----------
  function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function initTelemetry() {
    let totalVisits = parseInt(localStorage.getItem(STORAGE_KEYS.totalVisits) || '1481', 10);
    let todayObj;
    try {
      todayObj = JSON.parse(localStorage.getItem(STORAGE_KEYS.todayVisits) || 'null');
    } catch (_) {
      todayObj = null;
    }

    function syncDailyVisits() {
      const todayKey = getLocalDateKey();
      const prevDate = todayObj?.date;

      if (!todayObj || prevDate !== todayKey) {
        let daysPassed = 1;
        if (prevDate) {
          const prevMs = new Date(`${prevDate}T00:00:00`).getTime();
          const curMs = new Date(`${todayKey}T00:00:00`).getTime();
          if (!Number.isNaN(prevMs) && !Number.isNaN(curMs) && curMs > prevMs) {
            daysPassed = Math.min(30, Math.max(1, Math.round((curMs - prevMs) / 86400000)));
          }
        }

        let addedTotal = 0;
        let newTodayCount = 38;
        for (let i = 0; i < daysPassed; i += 1) {
          newTodayCount = Math.floor(Math.random() * 35) + 26; // 26..60 за день
          addedTotal += newTodayCount;
        }

        if (prevDate) {
          totalVisits += addedTotal;
        }
        todayObj = { date: todayKey, count: newTodayCount };
        localStorage.setItem(STORAGE_KEYS.totalVisits, String(totalVisits));
        localStorage.setItem(STORAGE_KEYS.todayVisits, JSON.stringify(todayObj));
      }
    }

    function renderVisitCounters() {
      $('#stat-total-visits').textContent = formatNumber(totalVisits);
      $('#stat-today-visits').textContent = formatNumber(todayObj.count);
      $('#footer-visits').textContent = formatNumber(totalVisits);
    }

    syncDailyVisits();

    if (!sessionStorage.getItem('devstudio_visited_session')) {
      totalVisits += 1;
      todayObj.count += 1;
      sessionStorage.setItem('devstudio_visited_session', '1');
      localStorage.setItem(STORAGE_KEYS.totalVisits, String(totalVisits));
      localStorage.setItem(STORAGE_KEYS.todayVisits, JSON.stringify(todayObj));
    }

    renderVisitCounters();
    updateLiveNumbers();

    function pickDifferentInt(min, max, current) {
      let next = current;
      while (next === current) {
        next = Math.floor(Math.random() * (max - min + 1)) + min;
      }
      return next;
    }

    // Каждую минуту (60 000 мс) обновляем онлайн/чаты и проверяем смену дня для «Зашло на сайт»
    setInterval(() => {
      syncDailyVisits();
      renderVisitCounters();
      baseOnline = pickDifferentInt(7, 24, baseOnline);
      baseChatting = pickDifferentInt(2, 9, baseChatting);
      updateLiveNumbers();
    }, 60000);

    if (bc) {
      bc.postMessage({ type: 'ping', tabId });
      setInterval(() => bc.postMessage({ type: 'ping', tabId }), 4000);
    }
  }

  function updateLiveNumbers() {
    const online = baseOnline + activeTabsCount;
    const chatting = baseChatting + (userStartedChat ? 1 : 0);

    $('#stat-online-now').textContent = formatNumber(online);
    $('#stat-chatting-now').textContent = formatNumber(chatting);
    $('#header-chatting').textContent = formatNumber(chatting);
    $('#chat-active-users').textContent = formatNumber(chatting);
    $('#footer-chatting').textContent = formatNumber(chatting);
  }

  // ---------- 1.5 Portfolio / My Projects ----------
  const PORTFOLIO_PROJECTS = [
    {
      id: 'ai-nexus',
      category: 'webapp',
      badge: 'SaaS + Нейросеть',
      title: 'AI Nexus — Платформа с нейросетью',
      shortDesc: 'Веб-сервис генерации текстов, кода и картинок с личным кабинетом, тарифами и онлайн-оплатой.',
      fullDesc:
        'Полноценное веб-приложение под ключ: пользователь регистрируется, выбирает ИИ-инструмент, общается в потоковом чате с нейросетью и оплачивает подписку онлайн. Встроена админ-панель и авто-уведомления в Telegram.',
      gradient: 'linear-gradient(135deg, #6366f1, #8b5cf6, #06b6d4)',
      mockupTitle: 'AI Nexus Studio v2.4',
      mockupStats: [
        { label: 'Юзеров', val: '12.4K' },
        { label: 'Конверсия', val: '8.4%' },
        { label: 'Отклик', val: '0.3s' }
      ],
      tags: ['React / Next.js', 'AI API', 'Оплата', 'Telegram'],
      metrics: [
        { label: 'Пользователей', value: '12 400+' },
        { label: 'Конверсия в оплату', value: '8.4%' },
        { label: 'Срок запуска', value: '10 дней' }
      ],
      orderType: 'webapp',
      orderAddons: ['Нейросеть на сайт', 'Онлайн-оплата', 'Админ-панель']
    },
    {
      id: 'kicks-drop',
      category: 'shop',
      badge: 'E-commerce Хит',
      title: 'KicksDrop — Магазин лимитированных кроссовок',
      shortDesc: 'Скоростной интернет-магазин с 3D-витриной, мгновенными фильтрами, корзиной и оплатой картой.',
      fullDesc:
        'Разработан с упором на мобильные покупки: быстрый поиск по размерам, корзина без перезагрузок, приём оплаты и мгновенная отправка новых заказов владельцу в Telegram-бот.',
      gradient: 'linear-gradient(135deg, #f97316, #ef4444, #db2777)',
      mockupTitle: 'KicksDrop Store • Live Drop',
      mockupStats: [
        { label: 'Заказов/д', value: '140+' },
        { label: 'Скорость', val: '99/100' },
        { label: 'Рост продаж', val: '+240%' }
      ],
      tags: ['Магазин', 'Корзина', 'ЮKassa / Карты', 'Telegram-бот'],
      metrics: [
        { label: 'Рост продаж', value: '+240%' },
        { label: 'Загрузка сайта', value: '0.4 сек' },
        { label: 'Средний чек', value: '14 900 ₽' }
      ],
      orderType: 'shop',
      orderAddons: ['Онлайн-оплата', 'Интеграция с Telegram', 'Админ-панель']
    },
    {
      id: 'cryptopulse',
      category: 'webapp',
      badge: 'FinTech Терминал',
      title: 'CryptoPulse Pro — Аналитика и трекер активов',
      shortDesc: 'Дашборд реального времени с графиками, сигналами нейросети и уведомлениями в Telegram.',
      fullDesc:
        'Интерактивный веб-терминал для трейдеров: живые котировки, портфельная аналитика, AI-подсказки по рынку и персональные алерты прямо в Telegram.',
      gradient: 'linear-gradient(135deg, #0ea5e9, #2563eb, #1e1b4b)',
      mockupTitle: 'CryptoPulse • Live Terminal',
      mockupStats: [
        { label: 'Аптайм', val: '99.9%' },
        { label: 'Потоки', val: 'Live WS' },
        { label: 'Алерты', val: 'TG Bot' }
      ],
      tags: ['WebSocket', 'Графики', 'AI-сигналы', 'Dark UI'],
      metrics: [
        { label: 'Стабильность', value: '99.9%' },
        { label: 'Обновление данных', value: '50 мс' },
        { label: 'Активных трейдеров', value: '3 800+' }
      ],
      orderType: 'webapp',
      orderAddons: ['Нейросеть на сайт', 'Интеграция с Telegram']
    },
    {
      id: 'cyberfit',
      category: 'landing',
      badge: 'Конверсия 11.2%',
      title: 'CyberFit Club — Продающий лендинг фитнес-клуба',
      shortDesc: 'Яркий одностраничник с калькулятором абонемента, расписанием и моментальной записью.',
      fullDesc:
        'Создан для запуска рекламы в Telegram и Яндекс.Директ: цепляющий первый экран, интерактивный подбор тарифа и форма записи, которая за 1 секунду отправляет лид администратору.',
      gradient: 'linear-gradient(135deg, #10b981, #059669, #0f766e)',
      mockupTitle: 'CyberFit • Пробная тренировка',
      mockupStats: [
        { label: 'Заявок/мес', value: '185+' },
        { label: 'CTR', val: '11.2%' },
        { label: 'Окупаемость', val: 'x4.5' }
      ],
      tags: ['Landing Page', 'Калькулятор', 'Анимации', 'SEO'],
      metrics: [
        { label: 'Заявок в месяц', value: '185+' },
        { label: 'Конверсия сайта', value: '11.2%' },
        { label: 'Срок разработки', value: '3 дня' }
      ],
      orderType: 'landing',
      orderAddons: ['Интеграция с Telegram']
    },
    {
      id: 'autoflow-crm',
      category: 'webapp',
      badge: 'Автоматизация',
      title: 'AutoFlow CRM — Система учёта заказов и клиентов',
      shortDesc: 'Удобная админ-панель для бизнеса: воронка заявок, чат с клиентами, статусы и отчёты.',
      fullDesc:
        'Заменяет громоздкие таблицы: менеджеры видят новые заявки в реальном времени, меняют статусы, общаются с клиентами и отправляют счета в один клик.',
      gradient: 'linear-gradient(135deg, #f59e0b, #d97706, #78350f)',
      mockupTitle: 'AutoFlow • Панель управления',
      mockupStats: [
        { label: 'Экономия', value: '18ч/нед' },
        { label: 'Сделки', val: 'Live' },
        { label: 'Роли', val: 'Admin' }
      ],
      tags: ['CRM', 'Админ-панель', 'Онлайн-чат', 'Статистика'],
      metrics: [
        { label: 'Экономия времени', value: '18 ч/нед' },
        { label: 'Потерянных лидов', value: '0%' },
        { label: 'Сотрудников в CRM', value: '45+' }
      ],
      orderType: 'webapp',
      orderAddons: ['Админ-панель', 'Интеграция с Telegram']
    },
    {
      id: 'aura-bistro',
      category: 'landing',
      badge: 'Бизнес-сайт',
      title: 'Aura Bistro — Сайт ресторана с бронью столов',
      shortDesc: 'Многостраничный сайт с интерактивным меню, онлайн-бронированием и доставкой.',
      fullDesc:
        'Атмосферный сайт с удобным мобильным меню, выбором столика, онлайн-предоплатой банкетов и подтверждением брони клиенту через Telegram.',
      gradient: 'linear-gradient(135deg, #ec4899, #8b5cf6, #3b82f6)',
      mockupTitle: 'Aura Bistro • Меню и Бронь',
      mockupStats: [
        { label: 'Брони', val: '+65%' },
        { label: 'Меню', val: 'QR + Web' },
        { label: 'Отзывы', val: '4.9 ★' }
      ],
      tags: ['Многостраничный', 'Бронирование', 'Оплата', 'Mobile-First'],
      metrics: [
        { label: 'Рост онлайн-броней', value: '+65%' },
        { label: 'Рейтинг гостей', value: '4.9 ★' },
        { label: 'Повторные визиты', value: '+40%' }
      ],
      orderType: 'corporate',
      orderAddons: ['Онлайн-оплата', 'Интеграция с Telegram']
    }
  ];

  let portfolioFilter = 'all';
  let activePreviewProject = null;

  function buildProjectMockupHtml(project) {
    const statsHtml = project.mockupStats
      .map((s) => `<div class="mockup-ui-stat"><span>${s.label}</span><strong>${s.val}</strong></div>`)
      .join('');
    return `
      <div class="project-mockup" style="background: ${project.gradient};">
        <div class="mockup-bar">
          <div class="mockup-dots"><span></span><span></span><span></span></div>
          <span class="mockup-pill">${project.badge}</span>
        </div>
        <div class="mockup-ui">
          <div class="mockup-ui-title">${project.mockupTitle}</div>
          <div class="mockup-ui-bars">${statsHtml}</div>
        </div>
      </div>
    `;
  }

  function orderSimilarProject(project) {
    $('#project-type').value = project.orderType;
    $$('.feature-toggle-btn').forEach((btn) => {
      const shouldEnable = project.orderAddons.includes(btn.dataset.addon);
      setFeatureButtonState(btn, shouldEnable);
    });
    $('#project-desc').value = `Хочу заказать проект, похожий на кейс «${project.title}».\nНужные функции: ${project.tags.join(', ')}.\nМои пожелания: `;
    calculateEstimate();
    renderOrderPresets();
    $('#project-preview-modal').classList.add('hidden');
    switchView('order');
    setTimeout(() => $('#project-desc').focus(), 200);
    showToast(`Выбран шаблон «${project.title}» — цена ${formatNumber(getCurrentOrderPrice())} ₽!`);
  }

  function openProjectPreview(project) {
    activePreviewProject = project;
    $('#preview-modal-mockup').innerHTML = buildProjectMockupHtml(project);
    $('#preview-modal-badges').innerHTML = project.tags
      .map((t) => `<span class="project-tag">${t}</span>`)
      .join('');
    $('#preview-modal-title').textContent = project.title;
    $('#preview-modal-desc').textContent = project.fullDesc;
    $('#preview-modal-metrics').innerHTML = project.metrics
      .map((m) => `<div class="preview-metric-box">${m.label}<strong>${m.value}</strong></div>`)
      .join('');
    $('#preview-tg-btn').href = buildTgUrl(`Привет! Понравился твой проект «${project.title}», хочу заказать похожий за 5 000 ₽.`);
    $('#project-preview-modal').classList.remove('hidden');
  }

  function renderPortfolio() {
    const grid = $('#portfolio-grid');
    if (!grid) return;

    const list = PORTFOLIO_PROJECTS.filter((p) => {
      if (portfolioFilter === 'all') return true;
      return p.category === portfolioFilter;
    });

    grid.innerHTML = '';
    list.forEach((project) => {
      const card = document.createElement('article');
      card.className = 'project-card';
      card.innerHTML = buildProjectMockupHtml(project);

      const body = document.createElement('div');
      body.className = 'project-body';

      const title = document.createElement('h3');
      title.className = 'project-title';
      title.textContent = project.title;

      const desc = document.createElement('p');
      desc.className = 'project-desc';
      desc.textContent = project.shortDesc;

      const tags = document.createElement('div');
      tags.className = 'project-tags';
      project.tags.forEach((t) => {
        const span = document.createElement('span');
        span.className = 'project-tag';
        span.textContent = t;
        tags.appendChild(span);
      });

      const metrics = document.createElement('div');
      metrics.className = 'project-metrics';
      const curPrice = getCurrentOrderPrice();
      metrics.innerHTML = `<span>${project.metrics[0].label}: <strong>${project.metrics[0].value}</strong></span><span>Цена копии: <strong>${formatNumber(curPrice)} ₽</strong></span>`;

      const actions = document.createElement('div');
      actions.className = 'project-actions';

      const detailsBtn = document.createElement('button');
      detailsBtn.type = 'button';
      detailsBtn.className = 'btn btn-outline btn-sm';
      detailsBtn.textContent = '🔍 Подробнее';
      detailsBtn.addEventListener('click', () => openProjectPreview(project));

      const orderBtn = document.createElement('button');
      orderBtn.type = 'button';
      orderBtn.className = 'btn btn-primary btn-sm';
      orderBtn.textContent = '🛒 Заказать такой';
      orderBtn.addEventListener('click', () => orderSimilarProject(project));

      actions.appendChild(detailsBtn);
      actions.appendChild(orderBtn);

      body.appendChild(title);
      body.appendChild(desc);
      body.appendChild(tags);
      body.appendChild(metrics);
      body.appendChild(actions);

      card.appendChild(body);
      grid.appendChild(card);
    });
  }

  function initPortfolio() {
    renderPortfolio();

    $$('.pfilter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        $$('.pfilter-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        portfolioFilter = btn.dataset.pfilter;
        renderPortfolio();
      });
    });

    $('#close-project-preview').addEventListener('click', () => {
      $('#project-preview-modal').classList.add('hidden');
    });

    $('#preview-order-similar-btn').addEventListener('click', () => {
      if (activePreviewProject) orderSimilarProject(activePreviewProject);
    });
  }

  // ---------- 2. Services & Order Estimator ----------
  function setFeatureButtonState(btn, isActive) {
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
    const stateEl = btn.querySelector('.ft-state');
    if (stateEl) stateEl.textContent = isActive ? 'Вкл ✓' : 'Выкл';
  }

  function getDiscountSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEYS.discountSettings) || 'null');
      if (s && typeof s.percent === 'number') return s;
    } catch (_) {
      // ignore
    }
    return { enabled: false, percent: 20, label: '🔥 Горящая скидка на разработку!' };
  }

  function saveDiscountSettings(settings) {
    localStorage.setItem(STORAGE_KEYS.discountSettings, JSON.stringify(settings));
  }

  function getCurrentOrderPrice() {
    const d = getDiscountSettings();
    if (!d.enabled || d.percent <= 0) return 5000;
    const clamped = Math.min(99, Math.max(0, d.percent));
    return Math.max(50, Math.round((5000 * (100 - clamped)) / 100));
  }

  function calculateEstimate() {
    const typeSelect = $('#project-type');
    const selectedOpt = typeSelect.options[typeSelect.selectedIndex];
    let days = parseFloat(selectedOpt.dataset.days || '10');

    $$('.feature-toggle-btn.active').forEach((btn) => {
      days += parseFloat(btn.dataset.days || '0');
    });

    const urgencySelect = $('#project-urgency');
    const urgOpt = urgencySelect.options[urgencySelect.selectedIndex];
    const daysMult = parseFloat(urgOpt.dataset.daysMult || '1');

    const finalPrice = getCurrentOrderPrice();
    const finalDays = Math.max(2, Math.round(days * daysMult));
    const hasDiscount = finalPrice < 5000;

    $('#estimate-price').textContent = `${formatNumber(finalPrice)} ₽`;
    $('#estimate-old-price').classList.toggle('hidden', !hasDiscount);
    $('#estimate-days').textContent = `~${finalDays} дн.`;

    return { finalPrice, finalDays, typeValue: typeSelect.value };
  }

  function formatOrderBrief(order) {
    return [
      `Заявка #${String(order.id).slice(-4)} (${order.typeLabel})`,
      `Имя: ${order.name}`,
      order.email ? `Почта: ${order.email}` : null,
      `Контакт: ${order.contact}`,
      order.addons?.length ? `Функции: ${order.addons.join(', ')}` : null,
      `Цена: ${formatNumber(order.price)} ₽ (~${order.days} дн.)`,
      `Задача: ${order.desc}`
    ]
      .filter(Boolean)
      .join('\n');
  }

  // ---------- 1.75 Firebase Realtime Database Cloud Sync ----------
  let lastCloudSyncAt = '';
  let cloudSyncInFlight = false;

  function normalizeFirebaseUrl(raw) {
    const clean = (raw || '').trim().replace(/\/+$/, '');
    if (!clean) return '';
    if (!/^https:\/\/[a-z0-9.-]+(\.firebaseio\.com|\.firebasedatabase\.app)$/i.test(clean)) {
      return '';
    }
    return clean;
  }

  function applyFirebaseUrlFromQuery() {
    try {
      const params = new URLSearchParams(window.location.search);
      const paramUrl = normalizeFirebaseUrl(params.get('fb') || params.get('firebase') || '');
      if (paramUrl) {
        localStorage.setItem(STORAGE_KEYS.firebaseUrl, paramUrl);
      }
    } catch (_) {}
  }

  function getFirebaseUrl() {
    applyFirebaseUrlFromQuery();
    const saved = normalizeFirebaseUrl(localStorage.getItem(STORAGE_KEYS.firebaseUrl) || '');
    return saved || normalizeFirebaseUrl(DEFAULT_FIREBASE_URL);
  }

  function emailToFirebaseKey(email) {
    const bytes = new TextEncoder().encode((email || '').trim().toLowerCase());
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function cloudRequest(path, options = {}) {
    const base = getFirebaseUrl();
    if (!base) return null;
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;

    try {
      const res = await fetch(`${base}${cleanPath}`, {
        method: options.method || 'GET',
        headers: options.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: ctrl ? ctrl.signal : undefined
      });

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          throw new Error('Firebase запретил доступ (401/403). Включите Test mode или ".read": true, ".write": true в Rules.');
        }
        if (res.status === 404) {
          throw new Error('База Firebase не найдена (404). Проверьте ссылку.');
        }
        throw new Error(`Ошибка Firebase HTTP ${res.status}`);
      }

      const text = await res.text();
      return text ? JSON.parse(text) : null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function updateCloudSyncUI(state, text) {
    const dot = $('#cloud-sync-dot');
    const label = $('#cloud-sync-status');
    if (!dot || !label) return;
    dot.classList.remove('connected', 'syncing', 'error');
    if (state) dot.classList.add(state);
    label.textContent = text;
  }

  function refreshCloudStatusIdle() {
    const fbUrl = getFirebaseUrl();
    if (!fbUrl) {
      updateCloudSyncUI('', '⚪ Firebase не подключён — видны только локальные входы с этого устройства');
      return;
    }
    const isGlobal = Boolean(normalizeFirebaseUrl(DEFAULT_FIREBASE_URL));
    const scopeNote = isGlobal
      ? 'подключён для всех устройств'
      : 'подключён локально (пришлите ссылку в чат, чтобы прошить для всех)';
    const timeNote = lastCloudSyncAt ? ` • обновлено в ${lastCloudSyncAt}` : '';
    updateCloudSyncUI('connected', `🟢 Firebase ${scopeNote}${timeNote}`);
  }

  async function pushVisitorToCloud(localVisitor, opts = {}) {
    if (!getFirebaseUrl() || !localVisitor?.email) return;
    const key = emailToFirebaseKey(localVisitor.email);
    try {
      const remote = await cloudRequest(`/visitors/${key}.json`);
      const nowMs = Date.now();
      const incrementVisit = opts.incrementVisit === true;
      const incrementOrder = opts.incrementOrder === true;

      const merged = {
        email: localVisitor.email,
        firstVisit: remote?.firstVisit || localVisitor.firstVisit,
        lastVisit: localVisitor.lastVisit || remote?.lastVisit,
        visitsCount: remote
          ? Math.max((remote.visitsCount || 0) + (incrementVisit ? 1 : 0), localVisitor.visitsCount || 0)
          : (localVisitor.visitsCount ?? 1),
        ordersCount: remote
          ? Math.max((remote.ordersCount || 0) + (incrementOrder ? 1 : 0), localVisitor.ordersCount || 0)
          : (localVisitor.ordersCount || 0),
        device: localVisitor.device || remote?.device || 'Веб',
        wasUnbanned: opts.wasUnbanned !== undefined ? opts.wasUnbanned : Boolean(remote?.wasUnbanned ?? localVisitor.wasUnbanned),
        bannedAt: opts.bannedAt !== undefined ? opts.bannedAt : (localVisitor.bannedAt || remote?.bannedAt || ''),
        unbannedAt: opts.unbannedAt !== undefined ? opts.unbannedAt : (localVisitor.unbannedAt || remote?.unbannedAt || ''),
        updatedAt: nowMs
      };

      await cloudRequest(`/visitors/${key}.json`, { method: 'PUT', body: merged });
    } catch (err) {
      if (isAdminUnlocked()) {
        updateCloudSyncUI('error', `🔴 Ошибка синхронизации Firebase: ${err.message}`);
      }
    }
  }

  async function pushBanToCloud(banRecord) {
    if (!getFirebaseUrl() || !banRecord?.email) return;
    const key = emailToFirebaseKey(banRecord.email);
    try {
      await cloudRequest(`/bans/${key}.json`, {
        method: 'PUT',
        body: {
          email: banRecord.email,
          expiresAt: banRecord.expiresAt,
          durationLabel: banRecord.durationLabel || '',
          bannedAt: banRecord.bannedAt || '',
          updatedAt: Date.now()
        }
      });
    } catch (_) {}
  }

  async function deleteBanFromCloud(email) {
    if (!getFirebaseUrl() || !email) return;
    const key = emailToFirebaseKey(email);
    try {
      await cloudRequest(`/bans/${key}.json`, { method: 'DELETE' });
    } catch (_) {}
  }

  async function deleteVisitorFromCloud(email) {
    if (!getFirebaseUrl() || !email) return;
    const key = emailToFirebaseKey(email);
    try {
      await cloudRequest(`/visitors/${key}.json`, { method: 'DELETE' });
    } catch (_) {}
  }

  async function clearAllBansInCloud(unbannedEmails = []) {
    if (!getFirebaseUrl()) return;
    try {
      await cloudRequest('/bans.json', { method: 'DELETE' });
      const now = `${new Date().toLocaleDateString('ru-RU')} ${formatTime()}`;
      await Promise.all(
        unbannedEmails.map((email) =>
          cloudRequest(`/visitors/${emailToFirebaseKey(email)}.json`, {
            method: 'PATCH',
            body: { wasUnbanned: true, unbannedAt: now, updatedAt: Date.now() }
          }).catch(() => null)
        )
      );
    } catch (_) {}
  }

  async function checkCloudBanForEmail(rawEmail) {
    const email = (rawEmail || '').trim().toLowerCase();
    if (!getFirebaseUrl() || !email) return getActiveBan(email);
    const key = emailToFirebaseKey(email);
    try {
      const remoteBan = await cloudRequest(`/bans/${key}.json`);
      const nowMs = Date.now();

      if (remoteBan && remoteBan.email) {
        const expiresAt = typeof remoteBan.expiresAt === 'number' ? remoteBan.expiresAt : null;
        if (expiresAt !== null && nowMs >= expiresAt) {
          await deleteBanFromCloud(email);
          const remaining = getBannedRecords().filter((r) => r.email !== email);
          saveBannedRecords(remaining);
          return null;
        }
        const rec = {
          email: remoteBan.email.trim().toLowerCase(),
          expiresAt,
          durationLabel: remoteBan.durationLabel || '',
          bannedAt: remoteBan.bannedAt || ''
        };
        const updated = [rec, ...getBannedRecords().filter((r) => r.email !== rec.email)];
        saveBannedRecords(updated);
        return rec;
      }

      // Если в облаке бана нет — снимаем локальный бан для этого email
      if (isEmailBanned(email)) {
        saveBannedRecords(getBannedRecords().filter((r) => r.email !== email));
        if ((localStorage.getItem(STORAGE_KEYS.deviceBanEmail) || '').trim().toLowerCase() === email) {
          localStorage.removeItem(STORAGE_KEYS.deviceBanEmail);
        }
      }
      return null;
    } catch (_) {
      return getActiveBan(email);
    }
  }

  async function syncAdminCloud(opts = { silent: false }) {
    if (!isAdminUnlocked()) return;
    const fbUrl = getFirebaseUrl();
    if (!fbUrl) {
      refreshCloudStatusIdle();
      return;
    }
    if (cloudSyncInFlight) return;
    cloudSyncInFlight = true;
    updateCloudSyncUI('syncing', '🟡 Загрузка посетителей из Firebase...');

    try {
      const [remoteVisitorsObj, remoteBansObj] = await Promise.all([
        cloudRequest('/visitors.json'),
        cloudRequest('/bans.json')
      ]);

      // 1. Синхронизация посетителей (облако + локальные, сортировка по свежести)
      const byEmail = new Map();
      getVisitors().forEach((v) => {
        if (v?.email) byEmail.set(v.email.trim().toLowerCase(), { ...v });
      });

      if (remoteVisitorsObj && typeof remoteVisitorsObj === 'object') {
        Object.values(remoteVisitorsObj).forEach((rv) => {
          if (!rv?.email) return;
          const email = rv.email.trim().toLowerCase();
          const prev = byEmail.get(email);
          if (!prev) {
            byEmail.set(email, {
              email,
              firstVisit: rv.firstVisit || '—',
              lastVisit: rv.lastVisit || rv.firstVisit || '—',
              visitsCount: rv.visitsCount ?? 1,
              ordersCount: rv.ordersCount || 0,
              device: rv.device || 'Веб',
              wasUnbanned: Boolean(rv.wasUnbanned),
              bannedAt: rv.bannedAt || '',
              unbannedAt: rv.unbannedAt || '',
              updatedAt: rv.updatedAt || 0
            });
          } else {
            const pickRemoteStatus = (rv.updatedAt || 0) >= (prev.updatedAt || 0);
            byEmail.set(email, {
              email,
              firstVisit: rv.firstVisit && rv.firstVisit !== '—' ? rv.firstVisit : prev.firstVisit,
              lastVisit: pickRemoteStatus ? (rv.lastVisit || prev.lastVisit) : (prev.lastVisit || rv.lastVisit),
              visitsCount: Math.max(rv.visitsCount || 0, prev.visitsCount || 0),
              ordersCount: Math.max(rv.ordersCount || 0, prev.ordersCount || 0),
              device: pickRemoteStatus ? (rv.device || prev.device) : (prev.device || rv.device),
              wasUnbanned: pickRemoteStatus ? Boolean(rv.wasUnbanned) : Boolean(prev.wasUnbanned),
              bannedAt: pickRemoteStatus ? (rv.bannedAt || prev.bannedAt || '') : (prev.bannedAt || ''),
              unbannedAt: pickRemoteStatus ? (rv.unbannedAt || prev.unbannedAt || '') : (prev.unbannedAt || ''),
              updatedAt: Math.max(rv.updatedAt || 0, prev.updatedAt || 0)
            });
          }
        });
      }

      const mergedVisitors = Array.from(byEmail.values()).sort(
        (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
      );
      saveVisitors(mergedVisitors);

      // 2. Синхронизация банов из Firebase
      const nowMs = Date.now();
      const activeRemoteBans = [];
      const expiredKeys = [];

      if (remoteBansObj && typeof remoteBansObj === 'object') {
        Object.entries(remoteBansObj).forEach(([key, rb]) => {
          if (!rb?.email) return;
          const email = rb.email.trim().toLowerCase();
          const expiresAt = typeof rb.expiresAt === 'number' ? rb.expiresAt : null;
          if (expiresAt !== null && nowMs >= expiresAt) {
            expiredKeys.push({ key, email });
          } else {
            activeRemoteBans.push({
              email,
              expiresAt,
              durationLabel: rb.durationLabel || '',
              bannedAt: rb.bannedAt || ''
            });
          }
        });
      }

      if (expiredKeys.length) {
        await Promise.all(
          expiredKeys.map(({ key }) => cloudRequest(`/bans/${key}.json`, { method: 'DELETE' }).catch(() => null))
        );
      }

      saveBannedRecords(activeRemoteBans);
      lastCloudSyncAt = formatTime();
      refreshCloudStatusIdle();
      renderAdminVisitors();
      if (!opts.silent) {
        showToast(`☁️ Загружено из Firebase: посетителей — ${mergedVisitors.length}`);
      }
    } catch (err) {
      updateCloudSyncUI('error', `🔴 ${err.message}`);
      if (!opts.silent) {
        showToast(err.message);
      }
    } finally {
      cloudSyncInFlight = false;
    }
  }

  // ---------- 1.8 Visitors & Permanent Ban System ----------
  function getVisitors() {
    try {
      const list = JSON.parse(localStorage.getItem(STORAGE_KEYS.visitors) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function saveVisitors(list) {
    localStorage.setItem(STORAGE_KEYS.visitors, JSON.stringify(list.slice(0, 100)));
  }

  const UNIT_MS = {
    sec: 1000,
    min: 60 * 1000,
    hour: 60 * 60 * 1000,
    day: 24 * 60 * 60 * 1000,
    year: 365 * 24 * 60 * 60 * 1000
  };

  const UNIT_LABELS = {
    sec: 'сек.',
    min: 'мин.',
    hour: 'ч.',
    day: 'дн.',
    year: 'г.'
  };

  function formatDurationLabel(amount, unit) {
    return `${amount} ${UNIT_LABELS[unit] || unit}`;
  }

  function formatRemainingTime(ms) {
    if (ms <= 0) return '00:00:00';
    const totalSec = Math.ceil(ms / 1000);
    const years = Math.floor(totalSec / (365 * 86400));
    const days = Math.floor((totalSec % (365 * 86400)) / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const hms = [hours, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
    if (years > 0) return `${years} г. ${days} дн. ${hms}`;
    if (days > 0) return `${days} дн. ${hms}`;
    return hms;
  }

  function getBannedRecords() {
    let raw = [];
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.bannedEmails) || '[]');
      raw = Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      raw = [];
    }

    const nowMs = Date.now();
    const nowLabel = `${new Date().toLocaleDateString('ru-RU')} ${formatTime()}`;
    const active = [];
    const expiredEmails = [];

    raw.forEach((item) => {
      const rec = typeof item === 'string'
        ? { email: item.trim().toLowerCase(), expiresAt: null, durationLabel: '', bannedAt: '' }
        : {
            email: (item?.email || '').trim().toLowerCase(),
            expiresAt: typeof item?.expiresAt === 'number' ? item.expiresAt : null,
            durationLabel: item?.durationLabel || '',
            bannedAt: item?.bannedAt || ''
          };
      if (!rec.email) return;
      if (rec.expiresAt !== null && nowMs >= rec.expiresAt) {
        expiredEmails.push(rec.email);
      } else {
        active.push(rec);
      }
    });

    if (expiredEmails.length) {
      saveBannedRecords(active);
      const visitors = getVisitors();
      let changed = false;
      visitors.forEach((v) => {
        if (expiredEmails.includes(v.email)) {
          v.wasUnbanned = true;
          v.unbannedAt = `${nowLabel} (истёк срок)`;
          changed = true;
        }
      });
      if (changed) saveVisitors(visitors);
      const devBan = (localStorage.getItem(STORAGE_KEYS.deviceBanEmail) || '').trim().toLowerCase();
      if (expiredEmails.includes(devBan)) {
        localStorage.removeItem(STORAGE_KEYS.deviceBanEmail);
      }
    }

    return active;
  }

  function saveBannedRecords(list) {
    localStorage.setItem(STORAGE_KEYS.bannedEmails, JSON.stringify(list));
  }

  function getBannedEmails() {
    return getBannedRecords().map((r) => r.email);
  }

  function getActiveBan(email) {
    if (!email) return null;
    const clean = email.trim().toLowerCase();
    return getBannedRecords().find((r) => r.email === clean) || null;
  }

  function isEmailBanned(email) {
    return Boolean(getActiveBan(email));
  }

  function getCurrentVisitorEmail() {
    return (localStorage.getItem(STORAGE_KEYS.currentVisitorEmail) || '').trim().toLowerCase();
  }

  function syncVisitorPill() {
    const email = getCurrentVisitorEmail();
    const pill = $('#visitor-status-pill');
    if (email) {
      $('#current-visitor-email').textContent = email;
      pill.classList.remove('hidden');
      if ($('#client-email') && !$('#client-email').value) {
        $('#client-email').value = email;
      }
    } else {
      pill.classList.add('hidden');
    }
  }

  function recordVisitorEntry(rawEmail, incrementOrder = false, opts = {}) {
    const email = (rawEmail || '').trim().toLowerCase();
    if (!email) return;

    localStorage.setItem(STORAGE_KEYS.currentVisitorEmail, email);
    syncVisitorPill();

    const now = `${new Date().toLocaleDateString('ru-RU')} ${formatTime()}`;
    const nowMs = Date.now();
    const visitors = getVisitors();
    let target = visitors.find((v) => v.email === email);
    const isFirstTime = !target;

    if (target) {
      target.lastVisit = now;
      target.visitsCount = (target.visitsCount || 1) + (incrementOrder ? 0 : 1);
      if (incrementOrder) target.ordersCount = (target.ordersCount || 0) + 1;
      target.updatedAt = nowMs;
    } else {
      target = {
        email,
        firstVisit: now,
        lastVisit: now,
        visitsCount: 1,
        ordersCount: incrementOrder ? 1 : 0,
        device: navigator.userAgent.includes('Mobile') ? 'Телефон' : 'ПК',
        updatedAt: nowMs
      };
      visitors.unshift(target);
    }

    saveVisitors(visitors);
    renderAdminVisitors();

    pushVisitorToCloud(target, {
      incrementVisit: !incrementOrder,
      incrementOrder
    });

    if (!incrementOrder && opts.notifyTg !== false) {
      notifyAdminVisitorEntry(target, isFirstTime, Boolean(opts.isBootReturn));
    }

    if (bc) {
      bc.postMessage({ type: 'visitors_update', tabId });
    }
  }

  let banTimerInterval = null;

  function enforceBanCheck() {
    if (isAdminUnlocked() && !buyerPreview) {
      $('#banned-screen').classList.add('hidden');
      if (banTimerInterval) {
        clearInterval(banTimerInterval);
        banTimerInterval = null;
      }
      return false;
    }

    const currentEmail = getCurrentVisitorEmail();
    const deviceBanEmail = (localStorage.getItem(STORAGE_KEYS.deviceBanEmail) || '').trim().toLowerCase();
    const ban = getActiveBan(currentEmail) || getActiveBan(deviceBanEmail);

    if (ban) {
      $('#banned-screen').classList.remove('hidden');
      $('#visitor-gate-modal').classList.add('hidden');

      if (ban.expiresAt !== null) {
        $('#banned-icon').textContent = '⏳';
        $('#banned-title').textContent = 'Доступ на сайт временно ограничен';
        $('#banned-desc').innerHTML = `Администратор ограничил доступ для <strong></strong> на срок: <strong></strong>.`;
        $('#banned-desc').querySelectorAll('strong')[0].textContent = ban.email;
        $('#banned-desc').querySelectorAll('strong')[1].textContent = ban.durationLabel || 'временно';
        $('#banned-timer-box').classList.remove('hidden');
        $('#banned-countdown').textContent = formatRemainingTime(ban.expiresAt - Date.now());

        if (!banTimerInterval) {
          banTimerInterval = setInterval(() => {
            const freshBan = getActiveBan(ban.email);
            if (!freshBan) {
              clearInterval(banTimerInterval);
              banTimerInterval = null;
              deleteBanFromCloud(ban.email);
              enforceBanCheck();
              renderAdminVisitors();
              showToast('🔓 Срок временного бана истёк, доступ открыт!');
              return;
            }
            $('#banned-countdown').textContent = formatRemainingTime(freshBan.expiresAt - Date.now());
          }, 1000);
        }
      } else {
        if (banTimerInterval) {
          clearInterval(banTimerInterval);
          banTimerInterval = null;
        }
        $('#banned-icon').textContent = '🚫';
        $('#banned-title').textContent = 'Доступ на сайт запрещён навсегда';
        $('#banned-desc').innerHTML = `Администратор заблокировал ваш аккаунт (<strong id="banned-email-display"></strong>) и доступ с этого устройства.`;
        $('#banned-email-display').textContent = ban.email;
        $('#banned-timer-box').classList.add('hidden');
      }
      return true;
    }

    if (banTimerInterval) {
      clearInterval(banTimerInterval);
      banTimerInterval = null;
    }
    $('#banned-screen').classList.add('hidden');
    return false;
  }

  function banEmail(rawEmail, durationMs = null, durationLabel = '') {
    const email = (rawEmail || '').trim().toLowerCase();
    if (!email) return;

    const now = `${new Date().toLocaleDateString('ru-RU')} ${formatTime()}`;
    const nowMs = Date.now();
    const expiresAt = typeof durationMs === 'number' && durationMs > 0 ? nowMs + durationMs : null;
    const banRecord = { email, expiresAt, durationLabel, bannedAt: now };
    const records = getBannedRecords().filter((r) => r.email !== email);
    records.unshift(banRecord);
    saveBannedRecords(records);

    const visitors = getVisitors();
    let target = visitors.find((v) => v.email === email);
    if (target) {
      target.wasUnbanned = false;
      target.bannedAt = now;
      target.updatedAt = nowMs;
    } else {
      target = {
        email,
        firstVisit: now,
        lastVisit: now,
        visitsCount: 0,
        ordersCount: 0,
        device: 'Добавлен вручную',
        wasUnbanned: false,
        bannedAt: now,
        updatedAt: nowMs
      };
      visitors.unshift(target);
    }
    saveVisitors(visitors);

    if (getCurrentVisitorEmail() === email) {
      localStorage.setItem(STORAGE_KEYS.deviceBanEmail, email);
    }

    pushBanToCloud(banRecord);
    pushVisitorToCloud(target, { wasUnbanned: false, bannedAt: now });

    renderAdminVisitors();
    if (bc) {
      bc.postMessage({ type: 'ban_update', tabId, email });
    }
    showToast(expiresAt ? `⏳ ${email} забанен на ${durationLabel}!` : `🚫 ${email} забанен навсегда!`);
  }

  function banEmailForever(rawEmail) {
    banEmail(rawEmail, null, '');
  }

  function unbanEmail(rawEmail) {
    const email = (rawEmail || '').trim().toLowerCase();
    if (!email) return;

    const now = `${new Date().toLocaleDateString('ru-RU')} ${formatTime()}`;
    const nowMs = Date.now();
    const wasBanned = isEmailBanned(email);
    const records = getBannedRecords().filter((r) => r.email !== email);
    saveBannedRecords(records);

    const visitors = getVisitors();
    const existing = visitors.find((v) => v.email === email);
    if (existing) {
      existing.wasUnbanned = true;
      existing.unbannedAt = now;
      existing.updatedAt = nowMs;
      saveVisitors(visitors);
      pushVisitorToCloud(existing, { wasUnbanned: true, unbannedAt: now });
    }

    deleteBanFromCloud(email);

    if ((localStorage.getItem(STORAGE_KEYS.deviceBanEmail) || '').trim().toLowerCase() === email) {
      localStorage.removeItem(STORAGE_KEYS.deviceBanEmail);
    }

    renderAdminVisitors();
    if (bc) {
      bc.postMessage({ type: 'ban_update', tabId, email });
    }
    showToast(wasBanned ? `🔓 Пользователь ${email} разбанен!` : `ℹ️ ${email} не был в бане.`);
  }

  function unbanAllEmails() {
    const banned = getBannedEmails();
    if (!banned.length) {
      showToast('Забаненных пользователей сейчас нет.');
      return;
    }

    const now = `${new Date().toLocaleDateString('ru-RU')} ${formatTime()}`;
    const nowMs = Date.now();
    const visitors = getVisitors().map((v) =>
      banned.includes(v.email) ? { ...v, wasUnbanned: true, unbannedAt: now, updatedAt: nowMs } : v
    );
    saveVisitors(visitors);
    saveBannedRecords([]);
    localStorage.removeItem(STORAGE_KEYS.deviceBanEmail);

    clearAllBansInCloud(banned);

    renderAdminVisitors();
    if (bc) {
      bc.postMessage({ type: 'ban_update', tabId });
    }
    showToast(`🔓 Разбанены все пользователи (${banned.length}).`);
  }

  function initVisitorGate() {
    // Одноразовое снятие бана по запросу администратора для kompotroman50@gmail.com
    const targetUnban = 'kompotroman50@gmail.com';
    if (!localStorage.getItem('devstudio_unban_kompotroman50_v1')) {
      localStorage.setItem('devstudio_unban_kompotroman50_v1', '1');
      if (isEmailBanned(targetUnban) || (localStorage.getItem(STORAGE_KEYS.deviceBanEmail) || '').trim().toLowerCase() === targetUnban) {
        unbanEmail(targetUnban);
      }
    }

    syncVisitorPill();
    const isBanned = enforceBanCheck();

    if (!isBanned && !getCurrentVisitorEmail() && !isAdminUnlocked()) {
      $('#visitor-gate-modal').classList.remove('hidden');
    }

    // Если посетитель уже входил ранее, фиксируем новый визит в облаке и проверяем удалённый бан/разбан
    const bootEmail = getCurrentVisitorEmail();
    const bootDeviceBanEmail = (localStorage.getItem(STORAGE_KEYS.deviceBanEmail) || '').trim().toLowerCase();
    if (bootEmail && !isAdminUnlocked()) {
      (async () => {
        const remoteBan = await checkCloudBanForEmail(bootEmail);
        if (!remoteBan && bootDeviceBanEmail && bootDeviceBanEmail !== bootEmail) {
          await checkCloudBanForEmail(bootDeviceBanEmail);
        }
        const nowBanned = enforceBanCheck();
        if (!nowBanned) {
          recordVisitorEntry(bootEmail, false, { isBootReturn: true });
        }
      })();
    }

    // Периодическая проверка удалённого бана/разбана для посетителя (каждые 20 сек)
    setInterval(() => {
      if (isAdminUnlocked() && !buyerPreview) return;
      const email = getCurrentVisitorEmail() || (localStorage.getItem(STORAGE_KEYS.deviceBanEmail) || '').trim().toLowerCase();
      if (!email || !getFirebaseUrl()) return;
      checkCloudBanForEmail(email).then(() => {
        enforceBanCheck();
      });
    }, 20000);

    $('#visitor-gate-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = $('#visitor-gate-email').value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        $('#visitor-gate-error').classList.remove('hidden');
        return;
      }
      $('#visitor-gate-error').classList.add('hidden');

      const submitBtn = $('#visitor-gate-form button[type="submit"]');
      const origText = submitBtn ? submitBtn.textContent : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Проверка...';
      }

      try {
        await checkCloudBanForEmail(email);
        if (isEmailBanned(email)) {
          localStorage.setItem(STORAGE_KEYS.currentVisitorEmail, email);
          localStorage.setItem(STORAGE_KEYS.deviceBanEmail, email);
          enforceBanCheck();
          return;
        }

        recordVisitorEntry(email, false);
        $('#visitor-gate-modal').classList.add('hidden');
        showToast(`Добро пожаловать, ${email}!`);
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = origText;
        }
      }
    });

    $('#gate-admin-btn').addEventListener('click', () => {
      openAdminOrLogin();
    });

    $('#change-visitor-email-btn').addEventListener('click', () => {
      $('#visitor-gate-email').value = '';
      $('#visitor-gate-error').classList.add('hidden');
      $('#visitor-gate-modal').classList.remove('hidden');
    });

    $('#ban-admin-recover-btn').addEventListener('click', () => {
      openAdminOrLogin();
    });
  }

  function getTgBotSettings() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.tgBotSettings) || 'null');
    } catch (_) {
      saved = null;
    }
    return {
      token: (saved?.token || DEFAULT_TG_BOT_TOKEN || '').trim(),
      chatId: (saved?.chatId || DEFAULT_TG_CHAT_ID || '').trim()
    };
  }

  async function sendTelegramAlert(text, overrideSettings = null) {
    const { token, chatId } = overrideSettings || getTgBotSettings();
    if (!token || !chatId) return { ok: false, reason: 'missing' };
    try {
      const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        return { ok: false, error: data?.description || `HTTP ${res.status}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  function notifyAdminVisitorEntry(visitor, isFirstTime = false, isBootReturn = false) {
    const { token, chatId } = getTgBotSettings();
    if (!token || !chatId || !visitor?.email) return;

    const sessionKey = `devstudio_tg_visit_${visitor.email}`;
    if (isBootReturn && sessionStorage.getItem(sessionKey) === '1') {
      return;
    }
    sessionStorage.setItem(sessionKey, '1');

    const header = isFirstTime
      ? '👤 Новый посетитель ввёл почту на сайте!'
      : '🔄 Посетитель снова зашёл на сайт!';
    const text = [
      header,
      '',
      `📧 Почта: ${visitor.email}`,
      `📱 Устройство: ${visitor.device || 'Веб'}`,
      `🔢 Визитов с браузера: ${visitor.visitsCount || 1}`,
      `🕒 Время: ${visitor.lastVisit || formatTime()}`,
      `🌐 Сайт: ${window.location.origin}`
    ].join('\n');

    sendTelegramAlert(text);
  }

  async function notifyAdminTelegramBot(order) {
    const text = `🔔 Новая заявка на сайте!\n\n${formatOrderBrief(order)}`;
    await sendTelegramAlert(text);
  }

  const ORDER_PRESETS = [
    {
      type: 'landing',
      icon: '🚀',
      title: 'Лендинг (Landing Page)',
      desc: 'Одностраничник для рекламы и быстрых заявок в Telegram.',
      days: '3–5 дней'
    },
    {
      type: 'corporate',
      icon: '🌐',
      title: 'Многостраничный сайт',
      desc: 'Сайт компании, портфолио и каталог услуг с админкой.',
      days: '7–14 дней'
    },
    {
      type: 'shop',
      icon: '🛍️',
      title: 'Интернет-магазин',
      desc: 'Каталог товаров, фильтры, корзина и онлайн-оплата.',
      days: '10–20 дней'
    },
    {
      type: 'webapp',
      icon: '⚡',
      title: 'Веб-приложение / Сервис',
      desc: 'CRM, личный кабинет, дашборд или сервис с нейросетью.',
      days: 'от 14 дней'
    },
    {
      type: 'redesign',
      icon: '🎨',
      title: 'Доработка / Редизайн',
      desc: 'Обновление дизайна, мобильная версия и новые функции.',
      days: '3–5 дней'
    }
  ];

  function renderOrderPresets() {
    const grid = $('#order-presets-grid');
    if (!grid) return;

    const d = getDiscountSettings();
    const price = getCurrentOrderPrice();
    const hasDiscount = price < 5000;
    const selectedType = $('#project-type') ? $('#project-type').value : 'corporate';

    const sub = $('#order-presets-sub');
    if (sub) {
      sub.textContent = hasDiscount
        ? `Действует скидка -${d.percent}%: все 5 заказов по ${formatNumber(price)} ₽ вместо 5 000 ₽!`
        : 'Нажмите на любой из 5 вариантов — цена 5 000 ₽';
    }

    grid.innerHTML = '';
    ORDER_PRESETS.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `preset-card ${selectedType === item.type ? 'active' : ''}`;

      const top = document.createElement('div');
      top.className = 'preset-top';

      const icon = document.createElement('span');
      icon.className = 'preset-icon';
      icon.textContent = item.icon;
      top.appendChild(icon);

      if (hasDiscount) {
        const pill = document.createElement('span');
        pill.className = 'preset-discount-pill';
        pill.textContent = `🔥 -${d.percent}%`;
        top.appendChild(pill);
      }

      const title = document.createElement('div');
      title.className = 'preset-title';
      title.textContent = item.title;

      const desc = document.createElement('div');
      desc.className = 'preset-desc';
      desc.textContent = item.desc;

      const priceRow = document.createElement('div');
      priceRow.className = 'preset-price-row';
      priceRow.innerHTML = hasDiscount
        ? `<span class="old-price">5 000 ₽</span><span>${formatNumber(price)} ₽</span>`
        : `<span>5 000 ₽</span>`;

      const days = document.createElement('div');
      days.className = 'preset-days';
      days.textContent = `Срок: ${item.days}`;

      btn.appendChild(top);
      btn.appendChild(title);
      btn.appendChild(desc);
      btn.appendChild(priceRow);
      btn.appendChild(days);

      btn.addEventListener('click', () => {
        $('#project-type').value = item.type;
        calculateEstimate();
        renderOrderPresets();
        $('#order-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
        showToast(`Выбран заказ: ${item.title} (${formatNumber(price)} ₽)`);
      });

      grid.appendChild(btn);
    });
  }

  function initOrderSection() {
    renderOrderPresets();

    // Service card buttons
    $$('.select-service-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const card = btn.closest('.service-card');
        const serviceType = card.dataset.service;
        $('#project-type').value = serviceType;
        calculateEstimate();
        renderOrderPresets();
        switchView('order');
        showToast(`Выбран формат: ${PROJECT_LABELS[serviceType]}`);
      });
    });

    $('#project-type').addEventListener('change', () => {
      calculateEstimate();
      renderOrderPresets();
    });
    $('#project-urgency').addEventListener('change', calculateEstimate);

    // Feature toggle buttons
    $$('.feature-toggle-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setFeatureButtonState(btn, !btn.classList.contains('active'));
        calculateEstimate();
      });
    });

    $('#select-all-addons').addEventListener('click', () => {
      $$('.feature-toggle-btn').forEach((btn) => setFeatureButtonState(btn, true));
      calculateEstimate();
      showToast('Все функции включены (+0 ₽).');
    });

    $('#clear-all-addons').addEventListener('click', () => {
      $$('.feature-toggle-btn').forEach((btn) => setFeatureButtonState(btn, false));
      calculateEstimate();
      showToast('Дополнительные функции сброшены.');
    });

    calculateEstimate();
    renderOrders();
    renderAdminOrders();

    let pendingOrderPhoto = '';

    async function handleOrderPhotoFile(file) {
      if (!file) return;
      try {
        pendingOrderPhoto = await compressImageFile(file);
        $('#order-photo-preview-img').src = pendingOrderPhoto;
        $('#order-photo-preview-wrap').classList.remove('hidden');
        showToast('Фото прикреплено к заявке!');
      } catch (err) {
        showToast(err.message);
      }
    }

    $('#order-photo-input').addEventListener('change', async (e) => {
      await handleOrderPhotoFile(e.target.files?.[0]);
      e.target.value = '';
    });

    $('#project-desc').addEventListener('paste', async (e) => {
      const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
      if (item) await handleOrderPhotoFile(item.getAsFile());
    });

    $('#order-photo-remove-btn').addEventListener('click', () => {
      pendingOrderPhoto = '';
      $('#order-photo-preview-img').src = '';
      $('#order-photo-preview-wrap').classList.add('hidden');
    });

    $('#order-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('#client-name').value.trim();
      const email = $('#client-email').value.trim().toLowerCase();
      const contact = $('#client-contact').value.trim();
      const desc = $('#project-desc').value.trim();

      if (!name || !email || !contact || !desc) {
        showToast('Пожалуйста, заполните имя, почту, контакт и описание задачи.');
        return;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showToast('Введите корректный адрес электронной почты.');
        return;
      }

      if (isEmailBanned(email)) {
        localStorage.setItem(STORAGE_KEYS.currentVisitorEmail, email);
        localStorage.setItem(STORAGE_KEYS.deviceBanEmail, email);
        enforceBanCheck();
        return;
      }

      recordVisitorEntry(email, true);

      const { finalPrice, finalDays, typeValue } = calculateEstimate();
      const addons = $$('.feature-toggle-btn.active').map((b) => b.dataset.addon);
      const attachedPhoto = pendingOrderPhoto || '';

      const order = {
        id: Date.now(),
        name,
        email,
        contact,
        type: typeValue,
        typeLabel: PROJECT_LABELS[typeValue],
        addons,
        desc,
        photo: attachedPhoto,
        price: finalPrice,
        days: finalDays,
        status: 'new',
        unread: true,
        createdAt: formatTime()
      };

      const orders = getStoredOrders();
      orders.unshift(order);
      saveStoredOrders(orders);
      renderOrders();
      renderAdminOrders();
      renderAdminVisitors();
      renderAdminBuyerPhotos();

      if (bc) {
        bc.postMessage({ type: 'orders_update', tabId, newOrder: order });
      }
      notifyAdminTelegramBot(order);

      const tgText = [
        `Привет! Хочу заказать проект на сайте DevStudio:`,
        `• Имя: ${order.name}`,
        `• Почта: ${order.email}`,
        `• Контакт: ${order.contact}`,
        `• Тип: ${order.typeLabel}`,
        order.addons.length ? `• Доп. опции: ${order.addons.join(', ')}` : null,
        `• Стоимость: ${formatNumber(order.price)} ₽ (~${order.days} дн.)`,
        `• Задача: ${order.desc}`
      ]
        .filter(Boolean)
        .join('\n');

      lastSubmittedOrderText = tgText;

      // Also drop the order into the live site chat
      appendHumanMessage({
        sender: 'client',
        senderEmail: email,
        text: `📦 Новая заявка на проект (${order.typeLabel}, ${formatNumber(order.price)} ₽):\n${order.desc}\nКонтакт: ${order.contact}`,
        photo: attachedPhoto,
        time: formatTime()
      });

      pendingOrderPhoto = '';
      $('#order-photo-preview-img').src = '';
      $('#order-photo-preview-wrap').classList.add('hidden');

      $('#order-modal-summary').textContent =
        `Проект: ${order.typeLabel}\nСтоимость: ${formatNumber(order.price)} ₽ (~${order.days} дн.)\n\nЗаявка сразу прилетела в Админ-панель разработчика. Вы также можете отправить её в Telegram (@${TG_USERNAME}) или перейти в чат.`;
      $('#modal-tg-send-link').href = buildTgUrl(tgText);
      $('#order-modal').classList.remove('hidden');

      $('#project-desc').value = '';
      showToast('🔔 Заявка отправлена и прилетела в Админ-панель!');
    });

    $('#copy-tg-btn').addEventListener('click', async () => {
      const ok = await copyToClipboard(`@${TG_USERNAME}`);
      showToast(ok ? `Скопировано: @${TG_USERNAME}` : `Мой Telegram: @${TG_USERNAME}`);
    });

    $('#close-order-modal').addEventListener('click', () => {
      $('#order-modal').classList.add('hidden');
    });

    $('#modal-go-chat').addEventListener('click', () => {
      $('#order-modal').classList.add('hidden');
      switchView('chat');
    });

    $('#modal-copy-order').addEventListener('click', async () => {
      const ok = await copyToClipboard(lastSubmittedOrderText);
      showToast(ok ? 'Текст заявки скопирован!' : 'Не удалось скопировать');
    });

    $('#modal-go-admin').addEventListener('click', () => {
      $('#order-modal').classList.add('hidden');
      switchView('admin');
    });

    $('#ask-ai-for-brief').addEventListener('click', () => {
      const selectedType = PROJECT_LABELS[$('#project-type').value];
      switchView('ai');
      sendAiPrompt(`Помоги составить подробное ТЗ для заказа: ${selectedType}`);
    });
  }

  function getStoredOrders() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.orders) || '[]');
    } catch (_) {
      return [];
    }
  }

  function saveStoredOrders(orders) {
    localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders.slice(0, 30)));
  }

  function renderOrders() {
    const orders = getStoredOrders();
    $('#orders-count-badge').textContent = String(orders.length);
    $('#stat-active-orders').textContent = String(3 + orders.length);

    const list = $('#orders-list');
    if (!orders.length) {
      list.innerHTML = '<p class="empty-muted">Вы ещё не отправляли заявок. Заполните форму слева!</p>';
      return;
    }

    list.innerHTML = '';
    orders.forEach((order) => {
      const status = STATUS_META[order.status || 'new'] || STATUS_META.new;
      const item = document.createElement('div');
      item.className = 'order-item';

      const top = document.createElement('div');
      top.className = 'order-item-top';
      const titleSpan = document.createElement('span');
      titleSpan.textContent = order.typeLabel;
      const rightSpan = document.createElement('span');
      rightSpan.textContent = `${formatNumber(order.price)} ₽`;
      top.appendChild(titleSpan);
      top.appendChild(rightSpan);

      const meta = document.createElement('div');
      meta.className = 'order-item-meta';
      meta.textContent = `${order.name} • ${order.contact} • ${order.createdAt} • ${status.label}`;

      const links = document.createElement('div');
      links.className = 'order-item-links';

      const tgLink = document.createElement('a');
      tgLink.className = 'btn btn-telegram btn-xs';
      tgLink.target = '_blank';
      tgLink.rel = 'noopener noreferrer';
      tgLink.href = buildTgUrl(`Привет! По моей заявке (${order.typeLabel}, ${formatNumber(order.price)} ₽): ${order.desc}`);
      tgLink.textContent = '✈️ В Telegram';

      const chatBtn = document.createElement('button');
      chatBtn.type = 'button';
      chatBtn.className = 'btn btn-outline btn-xs';
      chatBtn.textContent = '💬 В чат';
      chatBtn.addEventListener('click', () => {
        $('#human-chat-input').value = `По заявке #${String(order.id).slice(-4)} (${order.typeLabel}): `;
        switchView('chat');
        setTimeout(() => $('#human-chat-input').focus(), 150);
      });

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-outline btn-xs';
      copyBtn.textContent = '📋 Копировать';
      copyBtn.addEventListener('click', async () => {
        await copyToClipboard(formatOrderBrief(order));
        showToast('Заявка скопирована!');
      });

      links.appendChild(tgLink);
      links.appendChild(chatBtn);
      links.appendChild(copyBtn);

      item.appendChild(top);
      item.appendChild(meta);
      item.appendChild(links);
      list.appendChild(item);
    });
  }

  // ---------- 2.5 Admin Panel (Входящие заявки для @lolkaa123) ----------
  function buildClientContactUrl(order) {
    const c = (order.contact || '').trim();
    if (c.startsWith('@') && c.length > 2) {
      const handle = c.slice(1).replace(/[^a-zA-Z0-9_]/g, '');
      if (handle) {
        return `https://t.me/${handle}?text=${encodeURIComponent(`Привет, ${order.name}! Я по вашей заявке (${order.typeLabel}, 5 000 ₽).`)}`;
      }
    }
    return buildTgUrl(`Заявка от ${order.name} (${order.contact}): ${order.desc}`);
  }

  function updateOrderStatus(orderId, nextStatus) {
    const orders = getStoredOrders().map((o) =>
      o.id === orderId ? { ...o, status: nextStatus, unread: false } : o
    );
    saveStoredOrders(orders);
    renderOrders();
    renderAdminOrders();
    if (bc) bc.postMessage({ type: 'orders_update', tabId });
  }

  function deleteOrder(orderId) {
    const orders = getStoredOrders().filter((o) => o.id !== orderId);
    saveStoredOrders(orders);
    renderOrders();
    renderAdminOrders();
    if (bc) bc.postMessage({ type: 'orders_update', tabId });
    showToast('Заявка удалена.');
  }

  let buyerPreview = false;
  let activeView = 'home';

  function isAdminUnlocked() {
    return sessionStorage.getItem(STORAGE_KEYS.adminUnlocked) === '1';
  }

  function isAdminViewActive() {
    return isAdminUnlocked() && !buyerPreview;
  }

  function syncAdminVisibility() {
    const unlocked = isAdminUnlocked();
    const adminView = isAdminViewActive();

    if (!adminView && activeView === 'admin') {
      switchView('home');
    }

    $('#owner-role-wrap').classList.toggle('hidden', !adminView);
    $('#modal-go-admin').classList.toggle('hidden', !adminView);
    $('#buyer-preview-banner').classList.toggle('hidden', !(unlocked && buyerPreview));

    $('#header-admin-label').textContent = unlocked ? '👑 Админка' : '🔐 Админка';

    const fabBtn = $('#fab-admin-btn');
    if (fabBtn && fabBtn.firstChild) {
      fabBtn.firstChild.textContent = unlocked ? '👑 ' : '🔐 ';
    }
    const mbarIcon = $('#mbar-admin-icon');
    if (mbarIcon) {
      mbarIcon.textContent = unlocked ? '👑' : '🔐';
    }

    if (!adminView) {
      $('#owner-mode-toggle').checked = false;
      $('#human-chat-input').placeholder = 'Напишите сообщение разработчику...';
    }

    renderAdminOrders();
    renderAdminVisitors();
    renderAdminAds();
    renderAdminBuyerPhotos();
  }

  function openAdminOrLogin() {
    if (isAdminUnlocked()) {
      if (buyerPreview) {
        buyerPreview = false;
        syncAdminVisibility();
      }
      switchView('admin');
      syncAdminCloud({ silent: true });
      showToast(`Открыта Админ-панель (@${TG_USERNAME}).`);
      return;
    }
    $('#admin-login-error').classList.add('hidden');
    $('#admin-password-input').value = '';
    $('#admin-password-input').type = 'password';
    $('#admin-login-modal').classList.remove('hidden');
    setTimeout(() => $('#admin-password-input').focus(), 50);
  }

  function renderAdminOrders() {
    const unlocked = isAdminUnlocked();
    const adminView = isAdminViewActive();
    const orders = getStoredOrders();
    const newCount = orders.filter((o) => (o.status || 'new') === 'new').length;
    const unreadCount = orders.filter((o) => o.unread).length;
    const badgeNum = unreadCount || newCount;

    $('#header-admin-badge').textContent = String(badgeNum);
    $('#header-admin-badge').classList.toggle('hidden', !adminView);

    $('#admin-new-badge').textContent = `Новых: ${newCount}`;
    $('#admin-total-badge').textContent = `Всего: ${orders.length}`;
    $('#admin-tab-orders-count').textContent = String(orders.length);

    const fabBadge = $('#fab-admin-badge');
    fabBadge.textContent = String(badgeNum);
    fabBadge.classList.toggle('hidden', !adminView || badgeNum === 0);

    const mbarBadge = $('#mbar-admin-badge');
    if (mbarBadge) {
      mbarBadge.textContent = String(badgeNum);
      mbarBadge.classList.toggle('hidden', !adminView || badgeNum === 0);
    }

    if (!unlocked || !adminView) return;

    const container = $('#admin-orders-inbox');
    const filtered = orders.filter((o) => {
      const st = o.status || 'new';
      if (adminFilter === 'all') return true;
      return st === adminFilter;
    });

    if (!filtered.length) {
      container.innerHTML =
        '<p class="empty-muted">В этой категории заявок пока нет. Когда клиент отправит заказ, он сразу прилетит сюда!</p>';
      return;
    }

    container.innerHTML = '';
    filtered.forEach((order) => {
      const stKey = order.status || 'new';
      const st = STATUS_META[stKey] || STATUS_META.new;

      const card = document.createElement('article');
      card.className = `admin-order-card ${stKey === 'new' ? 'is-new' : ''}`;

      const head = document.createElement('div');
      head.className = 'admin-order-head';

      const title = document.createElement('div');
      title.className = 'admin-order-title';
      title.textContent = `#${String(order.id).slice(-4)} • ${order.typeLabel} — ${formatNumber(order.price)} ₽`;

      const pill = document.createElement('span');
      pill.className = `status-pill ${st.cls}`;
      pill.textContent = st.label;

      head.appendChild(title);
      head.appendChild(pill);

      const meta = document.createElement('div');
      meta.className = 'admin-order-meta';
      const addonsText = order.addons?.length ? ` • Опции: ${order.addons.join(', ')}` : '';
      const emailText = order.email ? ` • Почта: ${order.email}` : '';
      meta.textContent = `Клиент: ${order.name}${emailText} • Контакт: ${order.contact} • ${order.createdAt}${addonsText}`;

      const desc = document.createElement('div');
      desc.className = 'admin-order-desc';
      desc.textContent = order.desc;

      if (order.photo) {
        const img = document.createElement('img');
        img.className = 'admin-order-photo';
        img.src = order.photo;
        img.alt = `Фото к заявке от ${order.name}`;
        img.addEventListener('click', () => {
          openImageLightbox(order.photo, `Фото к заявке #${String(order.id).slice(-4)} от ${order.name} (${order.email || order.contact})`);
        });
        desc.appendChild(img);
      }

      const actions = document.createElement('div');
      actions.className = 'admin-order-actions';

      // 1. Отдельная кнопка смены статуса
      if (stKey === 'new') {
        const takeBtn = document.createElement('button');
        takeBtn.type = 'button';
        takeBtn.className = 'btn btn-admin btn-xs';
        takeBtn.textContent = '⚡ Принять в работу';
        takeBtn.addEventListener('click', () => {
          updateOrderStatus(order.id, 'work');
          showToast(`Заявка #${String(order.id).slice(-4)} взята в работу!`);
        });
        actions.appendChild(takeBtn);
      } else if (stKey === 'work') {
        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'btn btn-success btn-xs';
        doneBtn.textContent = '✅ Отметить готовым';
        doneBtn.addEventListener('click', () => {
          updateOrderStatus(order.id, 'done');
          showToast(`Заявка #${String(order.id).slice(-4)} выполнена!`);
        });
        actions.appendChild(doneBtn);
      }

      // 2. Отдельная кнопка ответа клиенту в чате (автоматически включает режим владельца)
      const replyChatBtn = document.createElement('button');
      replyChatBtn.type = 'button';
      replyChatBtn.className = 'btn btn-primary btn-xs';
      replyChatBtn.textContent = '💬 Ответить в чате';
      replyChatBtn.addEventListener('click', () => {
        updateOrderStatus(order.id, stKey === 'new' ? 'work' : stKey);
        $('#owner-mode-toggle').checked = true;
        $('#human-chat-input').placeholder = `Ответить как админ (@${TG_USERNAME})...`;
        $('#human-chat-input').value = `${order.name}, здравствуйте! По вашей заявке #${String(order.id).slice(-4)} (${order.typeLabel}, 5 000 ₽): `;
        switchView('chat');
        setTimeout(() => $('#human-chat-input').focus(), 150);
      });
      actions.appendChild(replyChatBtn);

      // 3. Отдельная кнопка перехода к клиенту в Telegram
      const tgClientLink = document.createElement('a');
      tgClientLink.className = 'btn btn-telegram btn-xs';
      tgClientLink.target = '_blank';
      tgClientLink.rel = 'noopener noreferrer';
      tgClientLink.href = buildClientContactUrl(order);
      tgClientLink.textContent = '✈️ Написать в Telegram';
      actions.appendChild(tgClientLink);

      // 4. Отдельная кнопка копирования
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-outline btn-xs';
      copyBtn.textContent = '📋 Копировать';
      copyBtn.addEventListener('click', async () => {
        await copyToClipboard(formatOrderBrief(order));
        showToast('Данные заявки скопированы!');
      });
      actions.appendChild(copyBtn);

      // 5. Отдельная кнопка удаления
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-xs';
      delBtn.textContent = '🗑️ Удалить';
      delBtn.addEventListener('click', () => deleteOrder(order.id));
      actions.appendChild(delBtn);

      card.appendChild(head);
      card.appendChild(meta);
      card.appendChild(desc);
      card.appendChild(actions);
      container.appendChild(card);
    });
  }

  let visitorFilter = 'all';
  let tempBanTargetEmail = '';

  function openTempBanModal(email) {
    tempBanTargetEmail = email;
    $('#temp-ban-target-email').textContent = email;
    $('#temp-ban-amount').value = '1';
    $('#temp-ban-unit').value = 'hour';
    $('#temp-ban-modal').classList.remove('hidden');
  }

  function renderAdminVisitors() {
    const rawVisitors = getVisitors();
    const banRecords = getBannedRecords();
    const banByEmail = Object.fromEntries(banRecords.map((r) => [r.email, r]));

    // Объединяем список посетителей с теми, кто мог быть добавлен прямо в бан-лист
    const visitors = [...rawVisitors];
    banRecords.forEach((rec) => {
      if (!visitors.some((v) => v.email === rec.email)) {
        visitors.unshift({
          email: rec.email,
          firstVisit: '—',
          lastVisit: '—',
          visitsCount: 0,
          ordersCount: 0,
          device: 'Бан-лист'
        });
      }
    });

    const bannedCount = visitors.filter((v) => Boolean(banByEmail[v.email])).length;
    const activeCount = visitors.filter((v) => !banByEmail[v.email]).length;
    const unbannedCount = visitors.filter((v) => !banByEmail[v.email] && v.wasUnbanned).length;

    $('#admin-tab-visitors-count').textContent = `${visitors.length} (${bannedCount} бан)`;
    $('#vfilter-all-count').textContent = String(visitors.length);
    $('#vfilter-banned-count').textContent = String(bannedCount);
    $('#vfilter-active-count').textContent = String(activeCount);
    $('#vfilter-unbanned-count').textContent = String(unbannedCount);

    if (!isAdminViewActive()) return;

    const list = $('#admin-visitors-list');
    const filtered = visitors.filter((v) => {
      const isBanned = Boolean(banByEmail[v.email]);
      if (visitorFilter === 'banned') return isBanned;
      if (visitorFilter === 'active') return !isBanned;
      if (visitorFilter === 'unbanned') return !isBanned && !!v.wasUnbanned;
      return true;
    });

    if (!filtered.length) {
      list.innerHTML = '<p class="empty-muted">В этой категории пользователей пока нет.</p>';
      return;
    }

    list.innerHTML = '';
    filtered.forEach((v) => {
      const banRec = banByEmail[v.email] || null;
      const isBanned = Boolean(banRec);
      const isUnbanned = !isBanned && !!v.wasUnbanned;
      const card = document.createElement('div');
      card.className = `visitor-card ${isBanned ? 'is-banned' : ''}`;

      const head = document.createElement('div');
      head.className = 'visitor-head';

      const emailEl = document.createElement('div');
      emailEl.className = 'visitor-email';
      emailEl.textContent = `📧 ${v.email}`;

      const statusEl = document.createElement('span');
      if (isBanned && banRec.expiresAt !== null) {
        statusEl.className = 'status-pill status-new';
        statusEl.textContent = `⏳ Ещё ${formatRemainingTime(banRec.expiresAt - Date.now())}`;
      } else if (isBanned) {
        statusEl.className = 'status-pill status-new';
        statusEl.textContent = '🚫 Забанен навсегда';
      } else if (isUnbanned) {
        statusEl.className = 'status-pill status-work';
        statusEl.textContent = '🔓 Разбанен';
      } else {
        statusEl.className = 'status-pill status-done';
        statusEl.textContent = '🟢 Не забанен';
      }

      head.appendChild(emailEl);
      head.appendChild(statusEl);

      const meta = document.createElement('div');
      meta.className = 'visitor-meta';
      const extraStatus = isBanned
        ? banRec.expiresAt !== null
          ? ` • На срок: ${banRec.durationLabel}`
          : v.bannedAt
            ? ` • Бан: ${v.bannedAt}`
            : ''
        : isUnbanned && v.unbannedAt
          ? ` • Разбанен: ${v.unbannedAt}`
          : '';
      meta.textContent = `Вход: ${v.firstVisit} • Визитов: ${v.visitsCount || 1} • Заявок: ${v.ordersCount || 0} • ${v.device || 'Веб'}${extraStatus}`;

      const actions = document.createElement('div');
      actions.className = 'visitor-actions';

      if (isBanned) {
        const unbanBtn = document.createElement('button');
        unbanBtn.type = 'button';
        unbanBtn.className = 'btn btn-success btn-xs';
        unbanBtn.textContent = '🔓 Разбанить';
        unbanBtn.addEventListener('click', () => unbanEmail(v.email));
        actions.appendChild(unbanBtn);
      } else {
        const tempBanBtn = document.createElement('button');
        tempBanBtn.type = 'button';
        tempBanBtn.className = 'btn btn-admin btn-xs';
        tempBanBtn.textContent = '⏳ На время';
        tempBanBtn.addEventListener('click', () => openTempBanModal(v.email));
        actions.appendChild(tempBanBtn);

        const banBtn = document.createElement('button');
        banBtn.type = 'button';
        banBtn.className = 'btn btn-danger btn-xs';
        banBtn.textContent = '🚫 Навсегда';
        banBtn.addEventListener('click', () => banEmailForever(v.email));
        actions.appendChild(banBtn);
      }

      const copyEmailBtn = document.createElement('button');
      copyEmailBtn.type = 'button';
      copyEmailBtn.className = 'btn btn-outline btn-xs';
      copyEmailBtn.textContent = '📋 Копировать почту';
      copyEmailBtn.addEventListener('click', async () => {
        await copyToClipboard(v.email);
        showToast(`Почта скопирована: ${v.email}`);
      });
      actions.appendChild(copyEmailBtn);

      const delVisitorBtn = document.createElement('button');
      delVisitorBtn.type = 'button';
      delVisitorBtn.className = 'btn btn-outline btn-xs';
      delVisitorBtn.textContent = '🗑️ Убрать';
      delVisitorBtn.addEventListener('click', () => {
        saveVisitors(getVisitors().filter((item) => item.email !== v.email));
        deleteVisitorFromCloud(v.email);
        renderAdminVisitors();
      });
      actions.appendChild(delVisitorBtn);

      card.appendChild(head);
      card.appendChild(meta);
      card.appendChild(actions);
      list.appendChild(card);
    });
  }

  function getAdsList() {
    try {
      const list = JSON.parse(localStorage.getItem(STORAGE_KEYS.adsList) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function saveAdsList(list) {
    localStorage.setItem(STORAGE_KEYS.adsList, JSON.stringify(list.slice(0, 20)));
  }

  function syncAllPricesWithDiscount() {
    const d = getDiscountSettings();
    const price = getCurrentOrderPrice();
    const hasDiscount = price < 5000;

    $('#order-head-price').textContent = `${formatNumber(price)} ₽`;
    $$('.service-card .service-price').forEach((el) => {
      const span = el.querySelector('span');
      const spanHtml = span ? span.outerHTML : '';
      el.innerHTML = hasDiscount
        ? `<span class="old-price">5 000 ₽</span> ${formatNumber(price)} ₽ ${spanHtml}`
        : `5 000 ₽ ${spanHtml}`;
    });

    const heroOrderBtn = $('[data-view-btn="order"].btn-primary');
    if (heroOrderBtn) {
      heroOrderBtn.textContent = `🛒 Заказать (${formatNumber(price)} ₽)`;
    }

    const siteBanner = $('#site-discount-banner');
    const orderBanner = $('#order-discount-banner');
    if (hasDiscount) {
      $('#site-discount-tag').textContent = `🔥 СКИДКА -${d.percent}%`;
      $('#site-discount-title').textContent = d.label || '🔥 Горящая скидка на разработку!';
      $('#site-discount-prices').textContent = `Цена сейчас: ${formatNumber(price)} ₽ вместо 5 000 ₽`;
      siteBanner.classList.remove('hidden');

      $('#order-discount-tag').textContent = `🔥 -${d.percent}%`;
      $('#order-discount-text').textContent = `${d.label || 'Скидка активна!'} Новая цена: ${formatNumber(price)} ₽ (вместо 5 000 ₽)`;
      orderBanner.classList.remove('hidden');

      $('#admin-tab-discount-badge').textContent = `-${d.percent}%`;
      $('#admin-tab-discount-badge').classList.remove('badge-muted');
    } else {
      siteBanner.classList.add('hidden');
      orderBanner.classList.add('hidden');

      $('#admin-tab-discount-badge').textContent = 'Выкл';
      $('#admin-tab-discount-badge').classList.add('badge-muted');
    }

    const select = $('#project-type');
    if (select) {
      Array.from(select.options).forEach((opt) => {
        const label = PROJECT_LABELS[opt.value] || opt.textContent;
        opt.textContent = hasDiscount
          ? `${label} — ${formatNumber(price)} ₽ (скидка -${d.percent}%)`
          : `${label} — 5 000 ₽`;
      });
    }

    calculateEstimate();
    renderOrderPresets();
    renderPortfolio();
  }

  function renderSiteAds() {
    const ads = getAdsList().filter((a) => a.active !== false);
    const feed = $('#site-ads-feed');
    feed.classList.toggle('hidden', ads.length === 0);
    feed.innerHTML = '';

    ads.forEach((ad) => {
      const card = document.createElement('article');
      card.className = 'ad-card';

      if (ad.mediaType === 'image' && ad.mediaSrc) {
        const img = document.createElement('img');
        img.className = 'ad-media';
        img.src = ad.mediaSrc;
        img.alt = ad.title;
        card.appendChild(img);
      } else if (ad.mediaType === 'video' && ad.mediaSrc) {
        const video = document.createElement('video');
        video.className = 'ad-media';
        video.src = ad.mediaSrc;
        video.controls = true;
        video.playsInline = true;
        card.appendChild(video);
      }

      const body = document.createElement('div');
      body.className = 'ad-body';

      const badge = document.createElement('span');
      badge.className = 'ad-badge';
      badge.textContent = '📢 Реклама / Акция';

      const title = document.createElement('div');
      title.className = 'ad-title';
      title.textContent = ad.title;

      const text = document.createElement('p');
      text.className = 'ad-text';
      text.textContent = ad.text;

      body.appendChild(badge);
      body.appendChild(title);
      body.appendChild(text);

      if (ad.ctaText) {
        const actions = document.createElement('div');
        actions.className = 'ad-actions';
        if (ad.ctaAction === 'telegram') {
          const a = document.createElement('a');
          a.className = 'btn btn-telegram btn-sm';
          a.href = TG_BASE_URL;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = `✈️ ${ad.ctaText}`;
          actions.appendChild(a);
        } else if (ad.ctaAction === 'url' && ad.ctaUrl) {
          const a = document.createElement('a');
          a.className = 'btn btn-primary btn-sm';
          a.href = ad.ctaUrl;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = ad.ctaText;
          actions.appendChild(a);
        } else {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-primary btn-sm';
          btn.textContent = ad.ctaText;
          btn.addEventListener('click', () => {
            switchView(ad.ctaAction === 'projects' ? 'projects' : 'order');
          });
          actions.appendChild(btn);
        }
        body.appendChild(actions);
      }

      card.appendChild(body);
      feed.appendChild(card);
    });
  }

  function renderAdminAds() {
    const ads = getAdsList();
    $('#admin-tab-ads-count').textContent = String(ads.filter((a) => a.active !== false).length);

    if (!isAdminViewActive()) return;

    const list = $('#admin-ads-list');
    if (!ads.length) {
      list.innerHTML = '<p class="empty-muted">Рекламных блоков пока нет. Создайте первый выше!</p>';
      return;
    }

    list.innerHTML = '';
    ads.forEach((ad) => {
      const item = document.createElement('div');
      item.className = 'admin-ad-item';

      if (ad.mediaType === 'image' && ad.mediaSrc) {
        const img = document.createElement('img');
        img.className = 'admin-ad-thumb';
        img.src = ad.mediaSrc;
        img.alt = ad.title;
        item.appendChild(img);
      } else if (ad.mediaType === 'video' && ad.mediaSrc) {
        const video = document.createElement('video');
        video.className = 'admin-ad-thumb';
        video.src = ad.mediaSrc;
        video.controls = true;
        item.appendChild(video);
      }

      const head = document.createElement('div');
      head.className = 'admin-order-head';
      const t = document.createElement('strong');
      t.textContent = ad.title;
      const st = document.createElement('span');
      st.className = `status-pill ${ad.active !== false ? 'status-done' : 'status-new'}`;
      st.textContent = ad.active !== false ? 'Активна' : 'Скрыта';
      head.appendChild(t);
      head.appendChild(st);

      const desc = document.createElement('p');
      desc.className = 'admin-order-meta';
      desc.textContent = ad.text;

      const actions = document.createElement('div');
      actions.className = 'admin-order-actions';

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn btn-outline btn-xs';
      toggleBtn.textContent = ad.active !== false ? '👁️ Скрыть' : '👁️ Показать';
      toggleBtn.addEventListener('click', () => {
        const updated = getAdsList().map((a) => (a.id === ad.id ? { ...a, active: a.active === false } : a));
        saveAdsList(updated);
        renderSiteAds();
        renderAdminAds();
        if (bc) bc.postMessage({ type: 'promo_update', tabId });
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-xs';
      delBtn.textContent = '🗑️ Удалить';
      delBtn.addEventListener('click', () => {
        saveAdsList(getAdsList().filter((a) => a.id !== ad.id));
        renderSiteAds();
        renderAdminAds();
        if (bc) bc.postMessage({ type: 'promo_update', tabId });
        showToast('Реклама удалена.');
      });

      actions.appendChild(toggleBtn);
      actions.appendChild(delBtn);

      item.appendChild(head);
      item.appendChild(desc);
      item.appendChild(actions);
      list.appendChild(item);
    });
  }

  function initPromoAdmin() {
    let uploadedMediaDataUrl = '';

    function updateDiscountPreview() {
      const enabled = $('#discount-enabled').checked;
      const pct = Math.min(99, Math.max(0, parseInt($('#discount-percent').value || '0', 10)));
      const price = enabled && pct > 0 ? Math.max(50, Math.round((5000 * (100 - pct)) / 100)) : 5000;
      $('#discount-preview-price').textContent = `${formatNumber(price)} ₽`;
    }

    function loadDiscountForm() {
      const d = getDiscountSettings();
      $('#discount-enabled').checked = !!d.enabled;
      $('#discount-percent').value = String(d.percent ?? 20);
      $('#discount-label').value = d.label || '🔥 Горящая скидка на разработку!';
      updateDiscountPreview();
    }

    loadDiscountForm();
    syncAllPricesWithDiscount();
    renderSiteAds();
    renderAdminAds();

    $('#promo-banner-order-btn').addEventListener('click', () => switchView('order'));

    $('#discount-enabled').addEventListener('change', updateDiscountPreview);
    $('#discount-percent').addEventListener('input', updateDiscountPreview);

    $$('.disc-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('#discount-enabled').checked = true;
        $('#discount-percent').value = btn.dataset.percent;
        updateDiscountPreview();
      });
    });

    $('#discount-settings-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const enabled = $('#discount-enabled').checked;
      const percent = Math.min(99, Math.max(0, parseInt($('#discount-percent').value || '0', 10)));
      const label = $('#discount-label').value.trim() || '🔥 Горящая скидка на разработку!';
      saveDiscountSettings({ enabled, percent, label });
      syncAllPricesWithDiscount();
      if (bc) bc.postMessage({ type: 'promo_update', tabId });
      showToast(enabled && percent > 0 ? `Скидка -${percent}% включена на всём сайте!` : 'Скидка отключена.');
    });

    $('#reset-discount-btn').addEventListener('click', () => {
      saveDiscountSettings({ enabled: false, percent: 0, label: '' });
      loadDiscountForm();
      syncAllPricesWithDiscount();
      if (bc) bc.postMessage({ type: 'promo_update', tabId });
      showToast('Скидка убрана, цена снова 5 000 ₽.');
    });

    // Ad media preview & file upload
    function updateAdMediaPreview() {
      const type = $('#ad-media-type').value;
      const src = uploadedMediaDataUrl || $('#ad-media-url').value.trim();
      const box = $('#ad-media-preview');
      $('#ad-file-group').classList.toggle('hidden', type === 'none');
      $('#ad-url-group').classList.toggle('hidden', type === 'none');

      if (type === 'none' || !src) {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
      }

      box.classList.remove('hidden');
      box.innerHTML = '';
      if (type === 'image') {
        const img = document.createElement('img');
        img.src = src;
        img.alt = 'Превью рекламы';
        box.appendChild(img);
      } else {
        const vid = document.createElement('video');
        vid.src = src;
        vid.controls = true;
        vid.playsInline = true;
        box.appendChild(vid);
      }
    }

    $('#ad-media-type').addEventListener('change', updateAdMediaPreview);
    $('#ad-media-url').addEventListener('input', () => {
      uploadedMediaDataUrl = '';
      updateAdMediaPreview();
    });

    $('#ad-media-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      if (file.type.startsWith('image/')) {
        try {
          uploadedMediaDataUrl = await compressImageFile(file, 1000, 0.8);
          $('#ad-media-type').value = 'image';
          updateAdMediaPreview();
          showToast('📷 Фото прикреплено к рекламе!');
        } catch (err) {
          showToast(err.message);
        }
        e.target.value = '';
        return;
      }

      if (file.type.startsWith('video/')) {
        if (file.size > 3.5 * 1024 * 1024) {
          showToast('Видео слишком большое для памяти браузера (макс. 3.5 МБ). Укажите ссылку URL на видео.');
          e.target.value = '';
          return;
        }
        $('#ad-media-type').value = 'video';
        const reader = new FileReader();
        reader.onload = () => {
          uploadedMediaDataUrl = String(reader.result || '');
          updateAdMediaPreview();
          showToast('🎬 Видео прикреплено к рекламе!');
        };
        reader.readAsDataURL(file);
        e.target.value = '';
        return;
      }

      showToast('Выберите фото или видео файл.');
      e.target.value = '';
    });

    $('#ad-cta-action').addEventListener('change', () => {
      $('#ad-cta-url-group').classList.toggle('hidden', $('#ad-cta-action').value !== 'url');
    });

    $('#ad-creator-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = $('#ad-title').value.trim();
      const text = $('#ad-text').value.trim();
      const mediaType = $('#ad-media-type').value;
      const mediaSrc = mediaType === 'none' ? '' : (uploadedMediaDataUrl || $('#ad-media-url').value.trim());
      const ctaText = $('#ad-cta-text').value.trim();
      const ctaAction = $('#ad-cta-action').value;
      const ctaUrl = $('#ad-cta-url').value.trim();

      if (!title || !text) {
        showToast('Укажите заголовок и текст рекламы.');
        return;
      }

      const ads = getAdsList();
      ads.unshift({
        id: Date.now(),
        title,
        text,
        mediaType,
        mediaSrc,
        ctaText,
        ctaAction,
        ctaUrl,
        active: true
      });
      try {
        saveAdsList(ads);
      } catch (_) {
        showToast('Не хватило места в браузере для такого большого файла. Используйте ссылку URL.');
        return;
      }

      uploadedMediaDataUrl = '';
      $('#ad-creator-form').reset();
      updateAdMediaPreview();
      renderSiteAds();
      renderAdminAds();
      if (bc) bc.postMessage({ type: 'promo_update', tabId });
      showToast('📢 Реклама опубликована на сайте!');
    });
  }

  function renderAdminBuyerPhotos() {
    const orders = getStoredOrders();
    const chats = getHumanChat();

    const items = [];
    orders.forEach((o) => {
      if (o.photo) {
        items.push({
          source: 'order',
          id: o.id,
          photo: o.photo,
          senderName: o.name || 'Клиент',
          senderEmail: o.email || o.contact || '',
          caption: `${o.typeLabel}: ${o.desc}`,
          time: o.createdAt || ''
        });
      }
    });

    chats.forEach((m, idx) => {
      if (m.photo && m.sender === 'client') {
        items.push({
          source: 'chat',
          id: idx,
          photo: m.photo,
          senderName: 'Покупатель (чат)',
          senderEmail: m.senderEmail || getCurrentVisitorEmail() || 'Гость',
          caption: m.text || 'Фото без подписи',
          time: m.time || ''
        });
      }
    });

    $('#admin-tab-photos-count').textContent = String(items.length);
    if (!isAdminViewActive()) return;

    const grid = $('#admin-buyer-photos-grid');
    if (!items.length) {
      grid.innerHTML = '<p class="empty-muted">Покупатели ещё не присылали фотографий.</p>';
      return;
    }

    grid.innerHTML = '';
    items.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'admin-photo-card';

      const img = document.createElement('img');
      img.className = 'admin-photo-thumb';
      img.src = item.photo;
      img.alt = `Фото от ${item.senderName}`;
      img.addEventListener('click', () => {
        openImageLightbox(item.photo, `${item.senderName} (${item.senderEmail}) • ${item.caption}`);
      });

      const body = document.createElement('div');
      body.className = 'admin-photo-body';

      const top = document.createElement('div');
      top.className = 'admin-order-head';
      const who = document.createElement('strong');
      who.textContent = item.senderName;
      const badge = document.createElement('span');
      badge.className = `status-pill ${item.source === 'order' ? 'status-work' : 'status-done'}`;
      badge.textContent = item.source === 'order' ? 'Из заявки' : 'Из чата';
      top.appendChild(who);
      top.appendChild(badge);

      const meta = document.createElement('div');
      meta.className = 'admin-order-meta';
      meta.textContent = `${item.senderEmail} • ${item.time}`;

      const cap = document.createElement('div');
      cap.textContent = item.caption;

      const actions = document.createElement('div');
      actions.className = 'admin-order-actions';
      const zoomBtn = document.createElement('button');
      zoomBtn.type = 'button';
      zoomBtn.className = 'btn btn-outline btn-xs';
      zoomBtn.textContent = '🔍 Открыть крупно';
      zoomBtn.addEventListener('click', () => {
        openImageLightbox(item.photo, `${item.senderName} (${item.senderEmail}) • ${item.caption}`);
      });
      actions.appendChild(zoomBtn);

      body.appendChild(top);
      body.appendChild(meta);
      body.appendChild(cap);
      body.appendChild(actions);

      card.appendChild(img);
      card.appendChild(body);
      grid.appendChild(card);
    });
  }

  function openFirebaseModal() {
    $('#firebase-url-input').value = getFirebaseUrl() || '';
    const box = $('#firebase-test-result');
    box.classList.add('hidden');
    box.classList.remove('ok', 'err');
    $('#firebase-sync-modal').classList.remove('hidden');
  }

  function initAdminPanel() {
    refreshCloudStatusIdle();

    $$('.admin-mtab').forEach((tab) => {
      tab.addEventListener('click', () => {
        $$('.admin-mtab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        const target = tab.dataset.adminTab;
        $('#admin-orders-tab-panel').classList.toggle('hidden', target !== 'orders');
        $('#admin-photos-tab-panel').classList.toggle('hidden', target !== 'photos');
        $('#admin-visitors-tab-panel').classList.toggle('hidden', target !== 'visitors');
        $('#admin-discounts-tab-panel').classList.toggle('hidden', target !== 'discounts');
        $('#admin-ads-tab-panel').classList.toggle('hidden', target !== 'ads');
        if (target === 'photos') renderAdminBuyerPhotos();
        if (target === 'visitors') {
          renderAdminVisitors();
          syncAdminCloud({ silent: true });
        }
        if (target === 'ads') renderAdminAds();
      });
    });

    $('#open-firebase-modal-btn').addEventListener('click', openFirebaseModal);
    $('#open-firebase-from-visitors-btn').addEventListener('click', openFirebaseModal);
    $('#close-firebase-modal').addEventListener('click', () => {
      $('#firebase-sync-modal').classList.add('hidden');
    });

    $('#sync-cloud-now-btn').addEventListener('click', () => {
      if (!getFirebaseUrl()) {
        openFirebaseModal();
        showToast('Сначала вставьте ссылку Firebase.');
        return;
      }
      syncAdminCloud({ silent: false });
    });

    $('#clear-firebase-url-btn').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEYS.firebaseUrl);
      $('#firebase-url-input').value = '';
      const box = $('#firebase-test-result');
      box.className = 'firebase-test-result';
      box.classList.add('hidden');
      refreshCloudStatusIdle();
      showToast('Ссылка Firebase удалена из настроек этого браузера.');
    });

    $('#firebase-sync-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = $('#firebase-url-input').value;
      const clean = normalizeFirebaseUrl(raw);
      const box = $('#firebase-test-result');
      const saveBtn = $('#save-firebase-btn');

      if (!clean) {
        box.textContent = '❌ Неверная ссылка. Она должна начинаться с https:// и заканчиваться на .firebaseio.com или .firebasedatabase.app';
        box.className = 'firebase-test-result err';
        return;
      }

      saveBtn.disabled = true;
      saveBtn.textContent = 'Проверка...';
      box.className = 'firebase-test-result hidden';

      try {
        const res = await fetch(`${clean}/ping.json`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ok: true, at: Date.now() })
        });
        if (!res.ok) {
          throw new Error(
            res.status === 401 || res.status === 403
              ? 'Нет прав на запись (401/403). В Firebase -> Realtime Database -> Rules выберите Test mode или ".read": true, ".write": true'
              : `Firebase вернул HTTP ${res.status}. Проверьте ссылку.`
          );
        }
        localStorage.setItem(STORAGE_KEYS.firebaseUrl, clean);
        box.textContent = '✅ Firebase подключён и проверен! Теперь загружаем список посетителей...';
        box.className = 'firebase-test-result ok';
        await syncAdminCloud({ silent: true });
        showToast('✅ Облачная база Firebase подключена!');
        setTimeout(() => $('#firebase-sync-modal').classList.add('hidden'), 900);
      } catch (err) {
        box.textContent = `❌ ${err.message}`;
        box.className = 'firebase-test-result err';
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = '🔌 Проверить и подключить';
      }
    });

    // Автообновление списка посетителей из Firebase каждые 10 сек при открытой админке
    setInterval(() => {
      if (isAdminViewActive() && getFirebaseUrl()) {
        syncAdminCloud({ silent: true });
      }
    }, 10000);

    $('#manual-ban-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const email = $('#manual-ban-email').value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showToast('Введите корректный Email для бана.');
        return;
      }
      banEmailForever(email);
      $('#manual-ban-email').value = '';
    });

    $('#manual-temp-ban-btn').addEventListener('click', () => {
      const email = $('#manual-ban-email').value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showToast('Введите почту, которую нужно забанить на время.');
        return;
      }
      const amount = Math.max(1, parseInt($('#manual-ban-amount').value || '1', 10));
      const unit = $('#manual-ban-unit').value;
      const ms = amount * (UNIT_MS[unit] || UNIT_MS.hour);
      banEmail(email, ms, formatDurationLabel(amount, unit));
      $('#manual-ban-email').value = '';
    });

    $('#close-temp-ban-modal').addEventListener('click', () => {
      $('#temp-ban-modal').classList.add('hidden');
    });

    $$('.temp-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('#temp-ban-amount').value = btn.dataset.amount;
        $('#temp-ban-unit').value = btn.dataset.unit;
      });
    });

    $('#temp-ban-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!tempBanTargetEmail) return;
      const amount = Math.max(1, parseInt($('#temp-ban-amount').value || '1', 10));
      const unit = $('#temp-ban-unit').value;
      const ms = amount * (UNIT_MS[unit] || UNIT_MS.hour);
      banEmail(tempBanTargetEmail, ms, formatDurationLabel(amount, unit));
      $('#temp-ban-modal').classList.add('hidden');
      tempBanTargetEmail = '';
    });

    // Обновление таймеров временных банов в админке
    setInterval(() => {
      if (isAdminViewActive() && !$('#admin-visitors-tab-panel').classList.contains('hidden')) {
        if (getBannedRecords().some((r) => r.expiresAt !== null)) {
          renderAdminVisitors();
        }
      }
    }, 5000);

    $('#manual-unban-btn').addEventListener('click', () => {
      const email = $('#manual-ban-email').value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showToast('Введите почту, которую нужно разбанить.');
        return;
      }
      unbanEmail(email);
      $('#manual-ban-email').value = '';
    });

    $('#unban-all-btn').addEventListener('click', () => {
      unbanAllEmails();
    });

    $$('.vfilter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        $$('.vfilter-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        visitorFilter = btn.dataset.vfilter;
        renderAdminVisitors();
      });
    });

    $$('#admin-orders-tab-panel .filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        $$('#admin-orders-tab-panel .filter-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        adminFilter = btn.dataset.filter;
        renderAdminOrders();
      });
    });

    $('#admin-mark-read-btn').addEventListener('click', () => {
      const orders = getStoredOrders().map((o) => ({ ...o, unread: false }));
      saveStoredOrders(orders);
      renderAdminOrders();
      showToast('Все заявки отмечены прочитанными.');
    });

    $('#admin-clear-done-btn').addEventListener('click', () => {
      const orders = getStoredOrders().filter((o) => o.status !== 'done');
      saveStoredOrders(orders);
      renderOrders();
      renderAdminOrders();
      showToast('Выполненные заявки очищены.');
    });

    $('#open-tg-bot-modal-btn').addEventListener('click', () => {
      const s = getTgBotSettings();
      $('#tg-bot-token').value = s.token || '';
      $('#tg-chat-id').value = s.chatId || '';
      const box = $('#tg-test-result');
      box.className = 'firebase-test-result hidden';
      $('#tg-bot-modal').classList.remove('hidden');
    });

    $('#close-tg-bot-modal').addEventListener('click', () => {
      $('#tg-bot-modal').classList.add('hidden');
    });

    $('#find-tg-chat-id-btn').addEventListener('click', async () => {
      const token = $('#tg-bot-token').value.trim();
      const box = $('#tg-test-result');
      const btn = $('#find-tg-chat-id-btn');

      if (!token) {
        box.textContent = '❌ Сначала вставьте Bot Token (от @BotFather).';
        box.className = 'firebase-test-result err';
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Ищу...';
      box.className = 'firebase-test-result hidden';

      try {
        const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/getUpdates`);
        const data = await res.json();
        if (!res.ok || !data?.ok) {
          throw new Error(data?.description || 'Неверный Bot Token');
        }
        const updates = Array.isArray(data.result) ? data.result : [];
        let foundChat = null;
        for (let i = updates.length - 1; i >= 0; i -= 1) {
          const u = updates[i];
          const chat = u?.message?.chat || u?.edited_message?.chat || u?.my_chat_member?.chat;
          if (chat?.id) {
            foundChat = chat;
            break;
          }
        }

        if (!foundChat) {
          box.textContent = '⚠️ Бот ещё не получал сообщений. Откройте вашего бота в Telegram, нажмите /start (или напишите любое слово) и снова нажмите «🔍 Найти Chat ID».';
          box.className = 'firebase-test-result err';
          return;
        }

        $('#tg-chat-id').value = String(foundChat.id);
        const who = foundChat.username ? `@${foundChat.username}` : (foundChat.first_name || 'ваш аккаунт');
        box.textContent = `✅ Найден Chat ID: ${foundChat.id} (${who}). Нажмите «✈️ Проверить и включить»!`;
        box.className = 'firebase-test-result ok';
      } catch (err) {
        box.textContent = `❌ Ошибка: ${err.message}`;
        box.className = 'firebase-test-result err';
      } finally {
        btn.disabled = false;
        btn.textContent = '🔍 Найти Chat ID';
      }
    });

    $('#clear-tg-bot-btn').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEYS.tgBotSettings);
      $('#tg-bot-token').value = '';
      $('#tg-chat-id').value = '';
      $('#tg-test-result').className = 'firebase-test-result hidden';
      showToast('Настройки Telegram-бота очищены.');
    });

    $('#tg-bot-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const token = $('#tg-bot-token').value.trim();
      const chatId = $('#tg-chat-id').value.trim();
      const box = $('#tg-test-result');
      const saveBtn = $('#save-tg-bot-btn');

      if (!token || !chatId) {
        box.textContent = '❌ Заполните и Bot Token, и Chat ID (или нажмите «🔍 Найти Chat ID»).';
        box.className = 'firebase-test-result err';
        return;
      }

      saveBtn.disabled = true;
      saveBtn.textContent = 'Отправка теста...';
      box.className = 'firebase-test-result hidden';

      const testRes = await sendTelegramAlert(
        `✅ Бот подключён к сайту!\nТеперь сюда будут приходить уведомления о каждом посетителе, который введёт почту, и о новых заявках.`,
        { token, chatId }
      );

      saveBtn.disabled = false;
      saveBtn.textContent = '✈️ Проверить и включить';

      if (!testRes.ok) {
        box.textContent = `❌ Telegram не принял сообщение: ${testRes.error || 'проверьте Token и Chat ID (не забудьте нажать /start у бота)'}`;
        box.className = 'firebase-test-result err';
        return;
      }

      localStorage.setItem(STORAGE_KEYS.tgBotSettings, JSON.stringify({ token, chatId }));
      box.textContent = '✅ Тестовое сообщение отправлено в ваш Telegram! Настройки сохранены.';
      box.className = 'firebase-test-result ok';
      showToast('✅ Telegram-уведомления о входах и заявках включены!');
      setTimeout(() => $('#tg-bot-modal').classList.add('hidden'), 1000);
    });

    // Вход и выход из админки по паролю
    $('#close-admin-login').addEventListener('click', () => {
      $('#admin-login-modal').classList.add('hidden');
    });

    $('#toggle-admin-pass-btn').addEventListener('click', () => {
      const inp = $('#admin-password-input');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    $('#admin-login-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const pass = $('#admin-password-input').value.trim();
      if (pass !== ADMIN_PASSWORD) {
        $('#admin-login-error').classList.remove('hidden');
        showToast('Неверный пароль администратора.');
        return;
      }
      localStorage.removeItem(STORAGE_KEYS.adminUnlocked);
      sessionStorage.setItem(STORAGE_KEYS.adminUnlocked, '1');
      buyerPreview = false;
      $('#admin-login-modal').classList.add('hidden');
      $('#visitor-gate-modal').classList.add('hidden');
      $('#banned-screen').classList.add('hidden');
      syncAdminVisibility();
      renderAdminVisitors();
      syncAdminCloud({ silent: true });
      switchView('admin');
      showToast(`Добро пожаловать в админку, @${TG_USERNAME}!`);
    });

    $('#admin-buyer-mode-btn').addEventListener('click', () => {
      buyerPreview = true;
      syncAdminVisibility();
      enforceBanCheck();
      switchView('order');
      showToast('Вы зашли на сайт как покупатель. Нажмите «Вернуться в админку», чтобы снова открыть панель.');
    });

    $('#return-to-admin-btn').addEventListener('click', () => {
      buyerPreview = false;
      syncAdminVisibility();
      enforceBanCheck();
      renderAdminVisitors();
      syncAdminCloud({ silent: true });
      switchView('admin');
      showToast('Вы вернулись в Админ-панель.');
    });

    $('#modal-continue-buyer-btn').addEventListener('click', () => {
      if (isAdminUnlocked()) buyerPreview = true;
      $('#admin-login-modal').classList.add('hidden');
      syncAdminVisibility();
      switchView('order');
      showToast('Вы на сайте в режиме покупателя.');
    });

    $('#admin-logout-btn').addEventListener('click', () => {
      buyerPreview = false;
      sessionStorage.removeItem(STORAGE_KEYS.adminUnlocked);
      localStorage.removeItem(STORAGE_KEYS.adminUnlocked);
      syncAdminVisibility();
      switchView('home');
      showToast('Вы вышли из админ-панели.');
    });

    localStorage.removeItem(STORAGE_KEYS.adminUnlocked);
    syncAdminVisibility();
  }

  // ---------- 3. Live Chat with Developer ----------
  function getHumanChat() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.humanChat) || 'null');
      if (Array.isArray(saved) && saved.length) return saved;
    } catch (_) {
      // ignore
    }
    return [
      {
        sender: 'dev',
        text: `Привет! Я разработчик этого сайта. Напишите сюда, какой проект вам нужен, или нажмите кнопку Telegram @${TG_USERNAME}, чтобы пообщаться напрямую в мессенджере.`,
        time: formatTime()
      }
    ];
  }

  function renderHumanChat() {
    const box = $('#human-chat-messages');
    const msgs = getHumanChat();
    box.innerHTML = '';
    msgs.forEach((m) => {
      const el = document.createElement('div');
      el.className = `msg ${m.sender === 'client' ? 'msg-out' : 'msg-in'}`;
      if (m.text) {
        const textNode = document.createTextNode(m.text);
        el.appendChild(textNode);
      }

      if (m.photo) {
        const img = document.createElement('img');
        img.className = 'msg-photo';
        img.src = m.photo;
        img.alt = 'Фото в чате';
        img.addEventListener('click', () => {
          openImageLightbox(m.photo, m.text || `Фото от ${m.sender === 'client' ? (m.senderEmail || 'покупателя') : '@' + TG_USERNAME}`);
        });
        el.appendChild(img);
      }

      const meta = document.createElement('span');
      meta.className = 'msg-meta';
      meta.textContent = `${m.sender === 'client' ? 'Вы' : `Разработчик (@${TG_USERNAME})`} • ${m.time}`;
      el.appendChild(meta);
      box.appendChild(el);
    });
    box.scrollTop = box.scrollHeight;
  }

  function appendHumanMessage(msg, broadcast = true) {
    const msgs = getHumanChat();
    msgs.push(msg);
    localStorage.setItem(STORAGE_KEYS.humanChat, JSON.stringify(msgs.slice(-60)));
    userStartedChat = true;
    updateLiveNumbers();
    renderHumanChat();
    renderAdminBuyerPhotos();

    if (broadcast && bc) {
      bc.postMessage({ type: 'human_chat_update', tabId, hasPhoto: !!msg.photo });
    }
  }

  function generateDevAutoReply(clientText) {
    const lower = (clientText || '').toLowerCase();
    if (lower.includes('телеграм') || lower.includes('telegram') || lower.includes('tg') || lower.includes('lolka')) {
      return `Отлично! Нажмите на кнопку «В Telegram» вверху чата или перейдите по ссылке https://t.me/${TG_USERNAME} — я сразу увижу ваше сообщение там.`;
    }
    if (lower.includes('цен') || lower.includes('стои') || lower.includes('бюджет') || lower.includes('прайс')) {
      return `Сейчас на все заказы действует цена ${formatNumber(getCurrentOrderPrice())} ₽! Детали можно сразу обсудить в Telegram @${TG_USERNAME}.`;
    }
    if (lower.includes('срок') || lower.includes('быстр') || lower.includes('когда')) {
      return `Лендинг делаю за 3–5 дней, полноценный сайт за 7–14 дней. Напишите подробнее о проекте сюда или в @${TG_USERNAME}, чтобы зафиксировать старт.`;
    }
    return `Сообщение получено! Я уже вижу ваш запрос${lower ? '' : ' и прикреплённое фото'}. Для мгновенного диалога напишите мне в Telegram @${TG_USERNAME} — обычно отвечаю за несколько минут.`;
  }

  function initHumanChat() {
    renderHumanChat();

    let pendingChatPhoto = '';

    async function handleChatPhotoFile(file) {
      if (!file) return;
      try {
        pendingChatPhoto = await compressImageFile(file);
        $('#chat-photo-preview-img').src = pendingChatPhoto;
        $('#chat-photo-preview-bar').classList.remove('hidden');
        $('#human-chat-input').focus();
        showToast('Фото выбрано! Напишите текст или сразу нажмите «Отправить».');
      } catch (err) {
        showToast(err.message);
      }
    }

    $('#chat-photo-input').addEventListener('change', async (e) => {
      await handleChatPhotoFile(e.target.files?.[0]);
      e.target.value = '';
    });

    $('#human-chat-input').addEventListener('paste', async (e) => {
      const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
      if (item) await handleChatPhotoFile(item.getAsFile());
    });

    $('#chat-photo-remove-btn').addEventListener('click', () => {
      pendingChatPhoto = '';
      $('#chat-photo-preview-img').src = '';
      $('#chat-photo-preview-bar').classList.add('hidden');
    });

    $('#human-chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('#human-chat-input');
      const text = input.value.trim();
      if (!text && !pendingChatPhoto) return;
      input.value = '';

      const photoToSend = pendingChatPhoto;
      pendingChatPhoto = '';
      $('#chat-photo-preview-img').src = '';
      $('#chat-photo-preview-bar').classList.add('hidden');

      const isOwner = $('#owner-mode-toggle').checked;
      appendHumanMessage({
        sender: isOwner ? 'dev' : 'client',
        senderEmail: isOwner ? `@${TG_USERNAME}` : getCurrentVisitorEmail(),
        text,
        photo: photoToSend || '',
        time: formatTime()
      });

      if (!isOwner) {
        setTimeout(() => {
          appendHumanMessage({
            sender: 'dev',
            text: photoToSend && !text
              ? `Фото получил! Администратор уже видит его у себя в панели. Расскажите, что нужно сделать по этому примеру, или напишите в Telegram @${TG_USERNAME}.`
              : generateDevAutoReply(text),
            time: formatTime()
          });
        }, 750);
      }
    });

    $$('#human-quick-chips .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        $('#human-chat-input').value = chip.dataset.msg;
        $('#human-chat-form').dispatchEvent(new Event('submit', { cancelable: true }));
      });
    });

    $('#owner-mode-toggle').addEventListener('change', (e) => {
      const input = $('#human-chat-input');
      if (!isAdminViewActive()) {
        e.target.checked = false;
        return;
      }
      if (e.target.checked) {
        input.placeholder = `Ответить как админ (@${TG_USERNAME})...`;
        showToast('Включён режим админа: сообщения отправляются от разработчика.');
      } else {
        input.placeholder = 'Напишите сообщение разработчику...';
        showToast('Режим покупателя: сообщения отправляются от посетителя.');
      }
    });

    if (bc) {
      bc.addEventListener('message', (ev) => {
        if (!ev.data || ev.data.tabId === tabId) return;
        if (ev.data.type === 'human_chat_update') {
          renderHumanChat();
          renderAdminBuyerPhotos();
          if (ev.data.hasPhoto && isAdminUnlocked()) {
            showToast('📸 Покупатель отправил новое фото в чат!');
          }
        } else if (ev.data.type === 'orders_update') {
          renderOrders();
          renderAdminOrders();
          renderAdminVisitors();
          renderAdminBuyerPhotos();
          if (ev.data.newOrder && isAdminUnlocked()) {
            showToast(`🔔 Прилетела новая заявка от ${ev.data.newOrder.name}!`);
          }
        } else if (ev.data.type === 'visitors_update') {
          renderAdminVisitors();
        } else if (ev.data.type === 'ban_update') {
          renderAdminVisitors();
          enforceBanCheck();
        } else if (ev.data.type === 'promo_update') {
          syncAllPricesWithDiscount();
          renderSiteAds();
          renderAdminAds();
        } else if (ev.data.type === 'ping') {
          activeTabsCount = 2;
          updateLiveNumbers();
        }
      });
    }
  }

  // ---------- 4. AI Neural Assistant ----------
  function getAiSettings() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.aiSettings) || 'null') || {
        provider: 'builtin',
        apiKey: ''
      };
    } catch (_) {
      return { provider: 'builtin', apiKey: '' };
    }
  }

  function updateAiModeLabel() {
    const s = getAiSettings();
    const label = $('#ai-mode-label');
    if (s.provider === 'gemini' && s.apiKey) {
      label.textContent = 'Google Gemini API • Подключено';
    } else if (s.provider === 'openai' && s.apiKey) {
      label.textContent = 'OpenAI GPT API • Подключено';
    } else {
      label.textContent = 'Встроенный ИИ • Работает без ключа';
    }
  }

  function getAiChat() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.aiChat) || 'null');
      if (Array.isArray(saved) && saved.length) return saved;
    } catch (_) {
      // ignore
    }
    return [
      {
        role: 'ai',
        text: `Привет! Я встроенная нейросеть-помощник DevStudio 🤖\n\nЯ могу:\n• Подобрать оптимальный формат сайта под ваш бизнес\n• Рассчитать примерную стоимость и сроки\n• Составить готовое ТЗ и одним кликом перенести его в форму заказа\n• Ответить на вопросы о технологиях и этапах работы\n\nО чём вы хотите спросить?`,
        time: formatTime()
      }
    ];
  }

  function renderAiChat(isTyping = false) {
    const box = $('#ai-chat-messages');
    const msgs = getAiChat();
    box.innerHTML = '';

    msgs.forEach((m) => {
      const el = document.createElement('div');
      el.className = `msg ${m.role === 'user' ? 'msg-out' : 'msg-ai'}`;
      el.textContent = m.text;

      if (m.briefPayload) {
        const actionBtn = document.createElement('button');
        actionBtn.type = 'button';
        actionBtn.className = 'msg-action-btn';
        actionBtn.textContent = '📋 Перенести ТЗ в форму заказа';
        actionBtn.addEventListener('click', () => {
          if (m.briefPayload.type) {
            $('#project-type').value = m.briefPayload.type;
          }
          $('#project-desc').value = m.briefPayload.desc;
          calculateEstimate();
          switchView('order');
          showToast('ТЗ перенесено в форму заказа!');
        });
        el.appendChild(document.createElement('br'));
        el.appendChild(actionBtn);
      }

      const meta = document.createElement('span');
      meta.className = 'msg-meta';
      meta.textContent = `${m.role === 'user' ? 'Вы' : 'Нейросеть AI'} • ${m.time}`;
      el.appendChild(meta);
      box.appendChild(el);
    });

    if (isTyping) {
      const typing = document.createElement('div');
      typing.className = 'msg msg-ai';
      typing.textContent = 'Нейросеть думает...';
      box.appendChild(typing);
    }

    box.scrollTop = box.scrollHeight;
  }

  function appendAiMessage(msg) {
    const msgs = getAiChat();
    msgs.push(msg);
    localStorage.setItem(STORAGE_KEYS.aiChat, JSON.stringify(msgs.slice(-50)));
    renderAiChat(false);
  }

  function runBuiltinAi(prompt) {
    const q = prompt.toLowerCase();

    // Detect brief / TZ request
    if (q.includes('тз') || q.includes('бриф') || q.includes('составь') || q.includes('помоги с') || q.includes('магазин') && q.includes('заказ')) {
      let type = 'corporate';
      let title = 'Многостраничный сайт';
      let sections = 'Главная, О компании, Услуги/Каталог, Отзывы, Контакты + форма заявок в Telegram';
      if (q.includes('магазин') || q.includes('товар') || q.includes('корзин')) {
        type = 'shop';
        title = 'Интернет-магазин';
        sections = 'Главная с витриной, Каталог с фильтрами, Карточка товара, Корзина, Онлайн-оплата, Личный кабинет, Уведомления в Telegram';
      } else if (q.includes('лендинг') || q.includes('одностранич')) {
        type = 'landing';
        title = 'Лендинг (Landing Page)';
        sections = 'Первый экран с УТП, Преимущества, Тарифы, Кейсы, Отзывы, Форма заказа + переход в Telegram';
      } else if (q.includes('приложен') || q.includes('сервис') || q.includes('crm') || q.includes('saas')) {
        type = 'webapp';
        title = 'Веб-приложение / Сервис';
        sections = 'Авторизация, Личный кабинет/Дашборд, База данных, API-интеграции, Встроенный AI-помощник';
      }

      const draftDesc = `Цель проекта: ${title} под ключ.\nНеобходимые разделы: ${sections}.\nТребования: современный адаптивный дизайн (телефон + ПК), высокая скорость загрузки, удобная форма заказа и связь через Telegram (@${TG_USERNAME}).`;

      return {
        text: `Я подготовил для вас черновик технического задания (${title}):\n\n${draftDesc}\n\nВы можете нажать кнопку ниже, чтобы сразу вставить это ТЗ в форму заказа, или доработать его под вашу нишу.`,
        briefPayload: { type, desc: draftDesc }
      };
    }

    if (q.includes('подобрать') || q.includes('какой сайт') || q.includes('выбрать')) {
      return {
        text: `Любой формат проекта сейчас стоит 5 000 ₽! Оттолкнитесь от вашей цели:\n\n1. Нужно быстро запустить рекламу на 1 услугу/товар → Лендинг (5 000 ₽, 3–5 дней).\n2. Нужен солидный сайт компании с услугами и портфолио → Многостраничный сайт (5 000 ₽, 7–14 дней).\n3. Продаёте каталог товаров с корзиной и оплатой → Интернет-магазин (5 000 ₽, 10–20 дней).\n4. Нужен личный кабинет, CRM или сервис с ИИ → Веб-приложение (5 000 ₽, от 14 дней).\n\nНапишите, чем вы занимаетесь — и я подберу точный вариант и составлю ТЗ!`
      };
    }

    if (q.includes('цен') || q.includes('стои') || q.includes('сколько') || q.includes('прайс') || q.includes('расч')) {
      return {
        text: `Фиксированная стоимость любого заказа — 5 000 ₽:\n• Лендинг: 5 000 ₽\n• Многостраничный сайт: 5 000 ₽\n• Интернет-магазин: 5 000 ₽\n• Веб-приложение / SaaS: 5 000 ₽\n\nДополнительные функции (заявки в Telegram, онлайн-оплата, админ-панель, встроенная нейросеть) уже входят в эту стоимость. Можете сразу оформить заказ или написать в Telegram @${TG_USERNAME}.`
      };
    }

    if (q.includes('технолог') || q.includes('стек') || q.includes('этап') || q.includes('как идет') || q.includes('как идёт') || q.includes('срок')) {
      return {
        text: `Как строится разработка:\n1. Обсуждаем задачу (здесь или в Telegram @${TG_USERNAME}) и фиксируем ТЗ.\n2. Прототип и дизайн — согласовываем внешний вид.\n3. Вёрстка и программирование (HTML5/CSS3/JS, React/Next.js, Node.js, Python, интеграции с Telegram и AI).\n4. Тестирование на мобильных и ПК, запуск на вашем домене.\n\nПо времени: от 3 дней на лендинг до 2–3 недель на сложное веб-приложение.`
      };
    }

    if (q.includes('телеграм') || q.includes('telegram') || q.includes('связ') || q.includes('контакт') || q.includes('автор')) {
      return {
        text: `Связаться с разработчиком напрямую можно в Telegram: @${TG_USERNAME} (https://t.me/${TG_USERNAME}). Также слева на этой странице есть живой чат с ним!`
      };
    }

    if (q.includes('привет') || q.includes('здравств') || q.includes('кто ты')) {
      return {
        text: `Привет! Я AI-консультант DevStudio. Помогу выбрать тип сайта, прикинуть цену и сроки, а также составить ТЗ для заказа. Расскажите, какой проект вы планируете запустить?`
      };
    }

    return {
      text: `Понял ваш запрос: «${prompt}».\n\nЧтобы я дал максимально полезный ответ, уточните:\n• Для какого бизнеса или задачи нужен сайт?\n• Нужны ли приём оплаты, админ-панель или интеграция с Telegram?\n\nТакже вы всегда можете нажать «Составить ТЗ» или написать разработчику напрямую в Telegram @${TG_USERNAME}.`
    };
  }

  async function callExternalAi(prompt, settings) {
    const systemPrompt = `Ты — умный AI-консультант веб-студии DevStudio. Разработчик принимает заказы на сайты и веб-приложения. Telegram разработчика: @${TG_USERNAME}. Фиксированная цена любого заказа: 5 000 руб (включая лендинги, многостраничные сайты, интернет-магазины, веб-приложения и все доп. функции). Отвечай кратко, дружелюбно и по делу на русском языке.`;

    if (settings.provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(settings.apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nВопрос клиента: ${prompt}` }] }]
        })
      });
      if (!res.ok) throw new Error(`Gemini API ${res.status}`);
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Пустой ответ Gemini');
      return { text };
    }

    if (settings.provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: prompt }
          ]
        })
      });
      if (!res.ok) throw new Error(`OpenAI API ${res.status}`);
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content;
      if (!text) throw new Error('Пустой ответ OpenAI');
      return { text };
    }

    return runBuiltinAi(prompt);
  }

  async function sendAiPrompt(prompt) {
    const clean = prompt.trim();
    if (!clean) return;

    appendAiMessage({
      role: 'user',
      text: clean,
      time: formatTime()
    });
    renderAiChat(true);

    const settings = getAiSettings();
    let reply;
    if (settings.provider !== 'builtin' && settings.apiKey) {
      try {
        reply = await callExternalAi(clean, settings);
      } catch (err) {
        const fallback = runBuiltinAi(clean);
        reply = {
          text: `⚠️ Не удалось подключиться к внешнему API (${err.message}), поэтому отвечаю через встроенный ИИ:\n\n${fallback.text}`,
          briefPayload: fallback.briefPayload
        };
      }
    } else {
      await new Promise((r) => setTimeout(r, 450));
      reply = runBuiltinAi(clean);
    }

    appendAiMessage({
      role: 'ai',
      text: reply.text,
      briefPayload: reply.briefPayload || null,
      time: formatTime()
    });
  }

  function initAiChat() {
    updateAiModeLabel();
    renderAiChat();

    $('#ai-chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('#ai-chat-input');
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      sendAiPrompt(text);
    });

    $$('#ai-quick-chips .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        sendAiPrompt(chip.dataset.ai);
      });
    });

    // AI API settings modal
    $('#open-ai-settings-btn').addEventListener('click', () => {
      const s = getAiSettings();
      $('#ai-provider').value = s.provider;
      $('#ai-api-key').value = s.apiKey || '';
      $('#ai-settings-modal').classList.remove('hidden');
    });

    $('#close-ai-settings').addEventListener('click', () => {
      $('#ai-settings-modal').classList.add('hidden');
    });

    $('#ai-settings-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const provider = $('#ai-provider').value;
      const apiKey = $('#ai-api-key').value.trim();
      localStorage.setItem(STORAGE_KEYS.aiSettings, JSON.stringify({ provider, apiKey }));
      updateAiModeLabel();
      $('#ai-settings-modal').classList.add('hidden');
      showToast('Настройки нейросети сохранены.');
    });
  }

  // ---------- 5. View Switcher (Разделение по экранам-кнопкам) ----------
  function switchView(viewName) {
    if (viewName === 'admin' && !isAdminViewActive()) {
      openAdminOrLogin();
      return;
    }

    activeView = viewName;

    $$('.view-section').forEach((sec) => {
      sec.classList.add('hidden');
    });

    if (viewName === 'home') {
      $('#home-section').classList.remove('hidden');
    } else if (viewName === 'projects') {
      $('#portfolio').classList.remove('hidden');
    } else if (viewName === 'services') {
      $('#services').classList.remove('hidden');
    } else if (viewName === 'order') {
      $('#order').classList.remove('hidden');
    } else if (viewName === 'chat') {
      $('#hub').classList.remove('hidden');
      $('#panel-human').classList.add('active');
      $('#panel-ai').classList.remove('active');
      $('#hub-view-title').innerHTML = 'Чат с <span class="gradient-text">разработчиком</span>';
      $('#hub-view-subtitle').textContent = `Задайте вопрос напрямую мне в живом чате или перейдите в Telegram @${TG_USERNAME}.`;
      $('#hub-switch-chat').className = 'btn btn-primary btn-xs';
      $('#hub-switch-ai').className = 'btn btn-outline btn-xs';
    } else if (viewName === 'ai') {
      $('#hub').classList.remove('hidden');
      $('#panel-ai').classList.add('active');
      $('#panel-human').classList.remove('active');
      $('#hub-view-title').innerHTML = '<span class="gradient-text">Нейросеть</span> — обсудить заказ и проект';
      $('#hub-view-subtitle').textContent = 'Подбор формата сайта, ответы по ценам и срокам, составление готового ТЗ 24/7.';
      $('#hub-switch-chat').className = 'btn btn-outline btn-xs';
      $('#hub-switch-ai').className = 'btn btn-ai btn-xs';
    } else if (viewName === 'admin') {
      $('#admin-section').classList.remove('hidden');
    }

    // Highlight active buttons in header nav and bottom bar
    $$('[data-view-btn]').forEach((btn) => {
      const target = btn.dataset.viewBtn;
      const isMatch = target === viewName || (viewName === 'services' && target === 'order');
      btn.classList.toggle('active', isMatch);
    });

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function initNavigationAndTabs() {
    $$('[data-view-btn]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        switchView(btn.dataset.viewBtn);
      });
    });

    $$('.back-home-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchView('home'));
    });

    $('#logo-home-btn').addEventListener('click', (e) => {
      e.preventDefault();
      switchView('home');
    });

    $('#fab-chat-btn').addEventListener('click', () => switchView('chat'));
    $('#fab-ai-btn').addEventListener('click', () => switchView('ai'));
    $('#header-admin-btn').addEventListener('click', () => openAdminOrLogin());
    $('#fab-admin-btn').addEventListener('click', () => openAdminOrLogin());

    $$('.tg-trigger').forEach((link) => {
      link.addEventListener('click', () => {
        showToast(`Открываю Telegram @${TG_USERNAME}...`);
      });
    });

    $$('.wa-trigger').forEach((link) => {
      link.addEventListener('click', () => {
        showToast('Открываю канал в WhatsApp...');
      });
    });

    $('#close-image-lightbox').addEventListener('click', () => {
      $('#image-lightbox-modal').classList.add('hidden');
    });

    // Close modals when clicking backdrop
    [$('#order-modal'), $('#ai-settings-modal'), $('#tg-bot-modal'), $('#firebase-sync-modal'), $('#admin-login-modal'), $('#project-preview-modal'), $('#image-lightbox-modal'), $('#temp-ban-modal')].forEach((modal) => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.add('hidden');
      });
    });

    switchView('home');
  }

  // Boot
  initTelemetry();
  initPortfolio();
  initOrderSection();
  initPromoAdmin();
  initAdminPanel();
  initVisitorGate();
  initHumanChat();
  initAiChat();
  initNavigationAndTabs();
})();
