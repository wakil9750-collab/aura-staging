/* Aura mobile shell.
   - registers the service worker (app shell cached, opens instantly, works offline)
   - adds a bottom tab bar on phone widths and navigates inside the app (no reload, cart kept)
   - offers the install prompt on Android and the Add-to-Home-Screen steps on iPhone
   - shows a plain status strip when the line drops
   Nothing here touches sales data: the app keeps writing to Supabase as before. */
(function () {
  'use strict';

  var BASE = '/aura-staging';
  var html = document.documentElement;
  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;

  /* ---------------- service worker ---------------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register(BASE + '/sw.js', { scope: BASE + '/' }).catch(function () {});
    });
  }

  /* ---------------- routes ---------------- */
  var TABS = [
    {
      path: '/pos', label: 'نقطة البيع',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h2.4l2.2 11.2a2 2 0 0 0 2 1.6h8.4a2 2 0 0 0 2-1.6L21 7H5.2"/></svg>'
    },
    {
      path: '/orders', label: 'الطلبات',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h14a1 1 0 0 1 1 1v17l-3-2-2 2-3-2-3 2-2-2-3 2V4a1 1 0 0 1 1-1z"/><path d="M8 8h8M8 12h8M8 16h4"/></svg>'
    },
    {
      path: '/warehouses', label: 'المنتجات',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8.5 12 3 3 8.5v7L12 21l9-5.5z"/><path d="M3 8.5 12 14l9-5.5M12 14v7"/></svg>'
    },
    {
      path: '/reports', label: 'التقارير',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>'
    }
  ];
  var HIDDEN = ['/auth', '/onboarding', '/developer'];

  function currentPath() {
    var p = location.pathname;
    if (p.indexOf(BASE) === 0) p = p.slice(BASE.length);
    p = p.replace(/\/+$/, '');
    return p || '/';
  }
  function hidden() {
    var p = currentPath();
    if (p === '/') return true;
    for (var i = 0; i < HIDDEN.length; i++) {
      if (p === HIDDEN[i] || p.indexOf(HIDDEN[i] + '/') === 0) return true;
    }
    return false;
  }
  function inApp() {
    var p = currentPath();
    return p !== '/' && !hidden();
  }

  /* ---------------- tab bar ---------------- */
  var bar = null;
  function buildBar() {
    if (bar) return bar;
    bar = document.createElement('nav');
    bar.id = 'hb-tabbar';
    bar.setAttribute('dir', 'rtl');
    bar.setAttribute('aria-label', 'أقسام التطبيق');
    TABS.forEach(function (tab) {
      var a = document.createElement('a');
      a.className = 'hb-tab';
      a.href = BASE + tab.path;
      a.setAttribute('data-path', tab.path);
      a.innerHTML = '<span class="hb-ico">' + tab.icon + '</span><span class="hb-lbl">' + tab.label + '</span>';
      a.addEventListener('click', function (ev) {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button === 1) return;
        ev.preventDefault();
        go(tab.path);
      });
      bar.appendChild(a);
    });
    document.body.appendChild(bar);
    return bar;
  }

  function go(path) {
    var url = BASE + path;
    if (location.pathname === url) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    try {
      history.pushState({}, '', url);
      window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    } catch (e) {
      location.href = url;
    }
    sync();
  }

  function sync() {
    var show = inApp();
    if (show) {
      buildBar();
      html.classList.add('hb-on');
      bar.style.display = '';
    } else if (bar) {
      html.classList.remove('hb-on');
      bar.style.display = 'none';
    }
    var p = currentPath();
    if (bar) {
      Array.prototype.forEach.call(bar.children, function (a) {
        var target = a.getAttribute('data-path');
        var active = p === target || p.indexOf(target + '/') === 0;
        a.classList.toggle('hb-active', active);
        if (active) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      });
    }
  }

  /* keep the tabs in step with the app's own navigation (push and replace) */
  ['pushState', 'replaceState'].forEach(function (name) {
    var original = history[name];
    history[name] = function () {
      var out = original.apply(this, arguments);
      setTimeout(sync, 0);
      return out;
    };
  });
  window.addEventListener('popstate', function () { setTimeout(sync, 0); });
  window.addEventListener('hashchange', function () { setTimeout(sync, 0); });

  /* ---------------- install prompt ---------------- */
  var deferred = null;
  var DISMISS_KEY = 'hb.install.dismissed';
  var DISMISS_MS = 7 * 24 * 60 * 60 * 1000;

  function dismissed() {
    try {
      var t = Number(localStorage.getItem(DISMISS_KEY) || 0);
      return t && (Date.now() - t) < DISMISS_MS;
    } catch (e) { return false; }
  }
  function hide() {
    var el = document.getElementById('hb-install');
    if (el) el.remove();
    html.classList.remove('hb-install-on');
  }
  function dismiss() {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (e) {}
    hide();
  }

  function showInstall(kind) {
    if (standalone || dismissed() || document.getElementById('hb-install')) return;
    var el = document.createElement('div');
    el.id = 'hb-install';
    el.setAttribute('dir', 'rtl');
    if (kind === 'ios') {
      el.innerHTML = '<div class="hb-install-txt"><strong>ثبّت هجابي على الشاشة</strong>' +
        '<span>اضغط زر المشاركة <b>↥</b> تحت، ثم «إضافة إلى الشاشة الرئيسية».</span></div>' +
        '<button class="hb-install-x" aria-label="إغلاق">×</button>';
    } else {
      el.innerHTML = '<div class="hb-install-txt"><strong>ثبّت هجابي على الشاشة</strong>' +
        '<span>تفتحه من الأيقونة زي أي أبليكيشن.</span></div>' +
        '<button class="hb-install-go" type="button">تثبيت</button>' +
        '<button class="hb-install-x" aria-label="إغلاق">×</button>';
    }
    document.body.appendChild(el);
    html.classList.add('hb-install-on');
    setTimeout(hide, 22000);
    el.querySelector('.hb-install-x').addEventListener('click', dismiss);
    var goBtn = el.querySelector('.hb-install-go');
    if (goBtn) {
      goBtn.addEventListener('click', function () {
        if (!deferred) { dismiss(); return; }
        deferred.prompt();
        deferred.userChoice.then(function (choice) {
          if (choice && choice.outcome === 'accepted') dismiss();
          else dismiss();
          deferred = null;
        }).catch(function () { dismiss(); });
      });
    }
  }

  window.addEventListener('beforeinstallprompt', function (ev) {
    ev.preventDefault();
    deferred = ev;
    setTimeout(function () { showInstall('android'); }, 2500);
  });
  window.addEventListener('appinstalled', function () {
    deferred = null;
    try { localStorage.setItem('hb.install.done', '1'); } catch (e) {}
    dismiss();
  });

  /* ---------------- connection strip ---------------- */
  var net = null;
  function paintNet() {
    var off = navigator.onLine === false;
    if (off) {
      if (!net) {
        net = document.createElement('div');
        net.id = 'hb-net';
        net.setAttribute('dir', 'rtl');
        net.textContent = 'مفيش نت — البيع بيتحفظ على الجهاز وهيتزامن لما الخط يرجع';
        document.body.appendChild(net);
        html.classList.add('hb-offline');
      }
    } else if (net) {
      net.remove();
      net = null;
      html.classList.remove('hb-offline');
    }
  }
  window.addEventListener('online', paintNet);
  window.addEventListener('offline', paintNet);

  /* ---------------- boot ---------------- */
  function boot() {
    sync();
    paintNet();
    var ua = navigator.userAgent || '';
    var ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && !standalone) setTimeout(function () { showInstall('ios'); }, 3000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
