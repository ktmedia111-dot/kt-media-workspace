
(() => {
  "use strict";

  try {
    if (window.top !== window.self) window.top.location = window.location.href;
  } catch (_) {
    document.documentElement.style.display = "none";
  }

  const config = window.KT_SUPABASE_CONFIG || {};
  const client = window.supabase?.createClient(
    config.url,
    config.publishableKey
  );

  const $ = (selector) => document.querySelector(selector);

  let user = null;
  let profile = null;
  const WORKSPACE_MANAGER_USER_ID = "9c5def37-f52f-4716-ac2c-41c73bd172ef";
  let jobs = [];
  let financeEntries = [];
  let financeJobFees = {};
  let teamMembers = [];
  let archiveDrives = [];
  let jobArchives = [];
  let urgentTasks = [];
  let notifications = [];
  let notificationChannel = null;
  let page = "dashboard";
  let authMode = "login";
  let calendarDate = new Date();


  // Web Push bildirimleri
  const VAPID_PUBLIC_KEY = "BNIDnBKxPqkTTmVODBfKUWS5Nr4sMM4uCCFz_Xd4kAHh2v-2vwTE9XJ-RXnLH8-9fKPvIsqjAfIsKcNpmBxWDQ8";

  function urlBase64ToUint8Array(value) {
    const padding = "=".repeat((4 - value.length % 4) % 4);
    const raw = atob((value + padding).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from([...raw].map(ch => ch.charCodeAt(0)));
  }

  async function enablePushNotifications() {
    if (!user) return toast("Önce giriş yapmalısınız.");
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return toast("Bu tarayıcı Web Push desteklemiyor.");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return toast("Bildirim izni verilmedi.");
      const registration = await navigator.serviceWorker.register("./service-worker.js?v=2.4.0");
      const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) });
      const { error } = await client.from("push_subscriptions").upsert({ user_id: user.id, endpoint: subscription.endpoint, subscription: subscription.toJSON(), updated_at: new Date().toISOString() }, { onConflict: "user_id,endpoint" });
      if (error) throw error;
      toast("Bu cihazda bildirimler etkinleştirildi.");
    } catch (error) { console.error("Push kurulumu:", error); toast("Bildirim kurulamadı: " + error.message); }
  }

  async function sendPushForJob(jobId) {
    try { const { error } = await client.functions.invoke("send-job-push", { body: { job_id: jobId } }); if (error) console.error("Push gönderimi:", error); }
    catch (error) { console.error("Push gönderimi:", error); }
  }

  const pageTitles = {
    dashboard: "Genel Bakış",
    calendar: "Takvim",
    jobs: "Çekim İşleri",
    production: "Prodüksiyon Merkezi",
    editing: "Montaj Süreci",
    delivery: "Teslim Takibi",
    archive: "Arşiv",
    harddisks: "Harddisk Yönetimi",
    team: "Ekip Yönetimi",
    finance: "Finans"
  };

  const jobStatuses = [
    "Planlandı",
    "Çekim Tamamlandı",
    "Montajda",
    "Kontrolde",
    "Teslime Hazır",
    "Teslim Edildi"
  ];

  const escapeHTML = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);

  const isAdmin = () =>
    user?.id === WORKSPACE_MANAGER_USER_ID &&
    profile?.id === WORKSPACE_MANAGER_USER_ID &&
    profile?.role === "admin" && profile?.approved === true && profile?.active !== false;

  const STUDIO_PANEL_ORIGIN = "https://panel.ktmedia.tr";
  const STUDIO_SSO_REQUEST_TYPE = "ktmedia-workspace-auth-request";
  const STUDIO_SSO_RESPONSE_TYPE = "ktmedia-workspace-auth-response";
  const studioPanelWindows = new WeakSet();

  function handleStudioSSORequest(event) {
    if (event.origin !== STUDIO_PANEL_ORIGIN || event.data?.type !== STUDIO_SSO_REQUEST_TYPE) return;
    if (typeof event.data.requestId !== "string" || event.data.requestId.length > 100) return;

    const source = event.source;
    if (!source || typeof source.postMessage !== "function" || !studioPanelWindows.has(source)) return;

    void (async () => {
      let session = null;
      let authorized = false;
      try {
        const { data, error } = await client.auth.getSession();
        const adminResult = !error && data.session ? await client.rpc("is_admin") : null;
        if (!error && !adminResult?.error && adminResult?.data === true && data.session && isAdmin()) {
          session = {
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token
          };
          authorized = Boolean(session.access_token && session.refresh_token);
        }
      } catch (error) {
        console.error("Stüdyo paneli oturum aktarımı başarısız:", error);
      }

      try {
        source.postMessage({
          type: STUDIO_SSO_RESPONSE_TYPE,
          requestId: event.data.requestId,
          authorized,
          session
        }, STUDIO_PANEL_ORIGIN);
      } catch (error) {
        console.error("Stüdyo paneli yanıtı gönderilemedi:", error);
      }
    })();
  }

  function openStudioPanelFromWorkspace(event) {
    const target = event.target instanceof Element ? event.target : null;
    const link = target?.closest("[data-studio-panel]");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (new URL(link.href, location.href).origin !== STUDIO_PANEL_ORIGIN) return;

    const panelWindow = window.open(link.href, "ktmedia-studio-panel");
    if (!panelWindow) {
      toast("Stüdyo paneli açılmadı. Tarayıcı açılır pencereleri engelliyor olabilir.");
      return;
    }
    studioPanelWindows.add(panelWindow);
    event.preventDefault();
  }

  function toast(message) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 3500);
  }


  function mountNotificationUI() {
    if ($("#notificationArea")) return;
    const host = document.querySelector(".top-actions");
    if (!host) return;
    host.insertAdjacentHTML("beforeend", `
      <div id="notificationArea" class="notif-area">
        <button id="notificationToggle" class="notif-btn" type="button" aria-label="Bildirimler" title="Bildirimler"><svg><use href="#i-bell"/></svg><span id="notificationBadge" class="notif-badge hidden"></span></button>
        <div id="notificationPanel" class="notif-panel hidden">
          <div class="notif-head"><strong>Bildirimler</strong><button id="notificationMarkAll" class="link-btn" type="button">Tümünü okundu yap</button></div>
          <button id="enablePushButton" class="btn full notif-push" type="button">Bu cihazda bildirimleri aç</button>
          <div id="notificationList"><div class="notif-msg">Bildirimler yükleniyor...</div></div>
          ${isAdmin() ? `<div class="notif-track"><button id="notificationTrackingToggle" class="btn full" type="button">Personel okundu takibi</button><div id="notificationTracking" class="hidden"></div></div>` : ""}
        </div>
      </div>`);

    $("#enablePushButton").addEventListener("click", enablePushNotifications);

    $("#notificationToggle").addEventListener("click", async () => {
      const panel = $("#notificationPanel");
      const opening = panel.classList.contains("hidden");
      panel.classList.toggle("hidden", !opening);
      if (opening) await loadNotifications();
    });

    $("#notificationList").addEventListener("click", async event => {
      const item = event.target.closest("[data-notification-id]");
      if (!item) return;
      await markNotificationRead(item.dataset.notificationId);
      $("#notificationPanel").classList.add("hidden");
      if (item.dataset.jobId) await focusJob(item.dataset.jobId);
      else await go("dashboard");
    });

    $("#notificationMarkAll").addEventListener("click", markAllNotificationsRead);
    const trackingToggle = $("#notificationTrackingToggle");
    if (trackingToggle) trackingToggle.addEventListener("click", async () => {
      const panel = $("#notificationTracking");
      const opening = panel.classList.contains("hidden");
      panel.classList.toggle("hidden", !opening);
      if (opening) await loadAdminNotificationTracking();
    });
    document.addEventListener("click", event => {
      const area = $("#notificationArea");
      if (area && !area.contains(event.target)) $("#notificationPanel").classList.add("hidden");
    });
  }

  function renderNotifications() {
    const unread = notifications.filter(item => !item.read_at).length;
    const badge = $("#notificationBadge");
    if (badge) {
      badge.textContent = unread > 99 ? "99+" : String(unread);
      badge.classList.toggle("hidden", !unread);
    }

    const list = $("#notificationList");
    if (!list) return;
    if (!notifications.length) {
      list.innerHTML = `<div class="notif-msg">Henüz bildirimin yok.</div>`;
      return;
    }

    list.innerHTML = notifications.map(item => `
      <button type="button" class="notif-item ${item.read_at ? "" : "unread"}" data-notification-id="${escapeHTML(item.id)}" data-job-id="${escapeHTML(item.job_id || "")}">
        <b>${item.read_at ? "" : "<i></i>"}${escapeHTML(item.title)}</b>
        <span>${escapeHTML(item.body)}</span>
        <time>${new Date(item.created_at).toLocaleString("tr-TR")}</time>
      </button>
    `).join("");
  }

  async function loadNotifications() {
    if (!user) return;
    const { data, error } = await client
      .from("notifications")
      .select("id,title,body,created_at,read_at,job_id")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(25);
    if (error) {
      const list = $("#notificationList");
      if (list) list.innerHTML = `<div class="notif-msg err">Bildirimler alınamadı. Supabase SQL adımını kontrol edin.</div>`;
      console.error("Bildirimler alınamadı:", error.message);
      return;
    }
    notifications = data || [];
    renderNotifications();
  }

  async function loadAdminNotificationTracking() {
    const panel = $("#notificationTracking");
    if (!panel || !isAdmin()) return;
    panel.innerHTML = `<div class="notif-msg">Takip bilgileri yükleniyor...</div>`;

    const { data: rows, error } = await client
      .from("notifications")
      .select("id,user_id,job_id,title,body,created_at,read_at")
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      panel.innerHTML = `<div class="notif-msg err">Takip bilgileri alınamadı. Supabase yönetici okuma iznini kontrol edin: ${escapeHTML(error.message)}</div>`;
      console.error("Yönetici bildirim takibi:", error.message);
      return;
    }

    const ids = [...new Set((rows || []).map(row => row.user_id))];
    let people = [];
    if (ids.length) {
      const result = await client.from("profiles").select("id,display_name").in("id", ids);
      if (result.error) {
        panel.innerHTML = `<div class="notif-msg err">Personel adları alınamadı: ${escapeHTML(result.error.message)}</div>`;
        return;
      }
      people = result.data || [];
    }
    const names = Object.fromEntries(people.map(person => [person.id, person.display_name || "İsimsiz personel"]));

    if (!rows || !rows.length) {
      panel.innerHTML = `<div class="notif-msg">Henüz personele gönderilmiş bildirim yok.</div>`;
      return;
    }

    panel.innerHTML = rows.map(row => `
      <div class="track-row">
        <div class="track-top"><b>${escapeHTML(names[row.user_id] || "Bilinmeyen personel")}</b><span class="${row.read_at ? "ok" : "wait"}">${row.read_at ? "✓ OKUNDU" : "● BEKLİYOR"}</span></div>
        <div>${escapeHTML(row.title)}</div>
        <small>Gönderim: ${new Date(row.created_at).toLocaleString("tr-TR")}${row.read_at ? ` · Okunma: ${new Date(row.read_at).toLocaleString("tr-TR")}` : ""}</small>
      </div>
    `).join("");
  }

  async function markNotificationRead(id) {
    const { error } = await client.from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id)
      .is("read_at", null);
    if (error) {
      toast("Bildirim okunamadı: " + error.message);
      return;
    }
    await loadNotifications();
  }

  async function markAllNotificationsRead() {
    const { error } = await client.from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .is("read_at", null);
    if (error) {
      toast("Bildirimler güncellenemedi: " + error.message);
      return;
    }
    await loadNotifications();
    toast("Tüm bildirimler okundu.");
  }

  function subscribeToNotifications() {
    if (notificationChannel || !user) return;
    notificationChannel = client.channel(`notifications-${user.id}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${user.id}`
      }, async payload => {
        await loadNotifications();
        toast(payload.new?.title || "Yeni iş atandı.");
      })
      .subscribe();
  }

  function showAuthMessage(message) {
    $("#authMessage").textContent = message;
  }

  function formatDate(date) {
    if (!date) return "Tarih yok";
    return new Date(date + "T12:00:00").toLocaleDateString("tr-TR");
  }

  function plannedDeliveryDate(workDate) {
    const delivery = new Date(workDate + "T12:00:00");
    delivery.setDate(delivery.getDate() + 15);
    return [
      delivery.getFullYear(),
      String(delivery.getMonth() + 1).padStart(2, "0"),
      String(delivery.getDate()).padStart(2, "0")
    ].join("-");
  }

  function todayString() {
    const d = new Date();
    const offset = d.getTimezoneOffset();
    return new Date(d.getTime() - offset * 60000)
      .toISOString().slice(0, 10);
  }

  function statusClass(status) {
    if (status === "Teslim Edildi") return "green";
    if (status === "Montajda") return "blue";
    if (status === "Teslime Hazır") return "orange";
    return "neutral";
  }

  function isJobDelivered(job) {
    return typeof job.delivery_completed === "boolean"
      ? job.delivery_completed
      : job.status === "Teslim Edildi";
  }

  function isJobArchived(job) {
    return typeof job.is_archived === "boolean"
      ? job.is_archived
      : isJobDelivered(job);
  }

  function byShootDate(list) {
    return [...list].sort((a, b) => (a.work_date || "").localeCompare(b.work_date || ""));
  }

  // Yapılacak sırası: bugün ve sonrası yakından uzağa, ardından geçmiş çekimler en yeniden eskiye; tarihsizler en sonda
  function byNearest(list) {
    const today = todayString();
    const rank = job => !job.work_date ? 2 : job.work_date >= today ? 0 : 1;
    return [...list].sort((a, b) => {
      const ra = rank(a), rb = rank(b);
      if (ra !== rb) return ra - rb;
      if (ra === 0) return a.work_date.localeCompare(b.work_date);
      if (ra === 1) return b.work_date.localeCompare(a.work_date);
      return 0;
    });
  }

  function visibleJobs() {
    return byNearest(jobs.filter(job => !isJobArchived(job)));
  }

  function archivedJobs() {
    return byShootDate(jobs.filter(isJobArchived));
  }

  async function toggleDeliveryStatus(id, delivered) {
    if (!isAdmin()) return toast("Teslim durumunu değiştirmek için yönetici yetkisi gerekiyor.");
    const job = jobs.find(item => String(item.id) === String(id));
    if (!job) return toast("İş kaydı bulunamadı.");
    if (delivered && job.status !== "Teslime Hazır") {
      return toast("Teslim edildi olarak işaretlemeden önce iş aşamasını ‘Teslime Hazır’ yapın.");
    }
    const nextStatus = delivered ? "Teslim Edildi" : "Teslim Edilmedi";
    if (!confirm(`\"${job.title}\" teslim durumu \"${nextStatus}\" olarak işaretlensin mi?`)) return;

    const update = { delivery_completed: delivered };
    if (delivered) update.is_archived = true;
    if (!delivered && job.status === "Teslim Edildi") {
      Object.assign(update, { status: "Teslime Hazır", is_archived: false });
    }
    const { error } = await client.from("jobs").update(update).eq("id", id);
    if (error) return toast("Teslim durumu güncellenemedi: " + error.message);

    await loadJobs();
    await render();
    toast(delivered ? "İş teslim edildi ve Arşiv bölümüne taşındı." : "İş teslim edilmedi olarak işaretlendi.");
  }

  async function hideJob(id) {
    if (!isAdmin()) return toast("İşi Arşive taşımak için yönetici yetkisi gerekiyor.");
    const { error } = await client.from("jobs").update({ is_archived: true }).eq("id", id);
    if (error) return toast("İş Arşive taşınamadı: " + error.message);
    await loadJobs();
    await render();
    toast("İş Arşive taşındı. Finans ve harddisk kayıtları korundu.");
  }

  async function restoreJob(id) {
    if (!isAdmin()) return toast("İşi Arşivden çıkarmak için yönetici yetkisi gerekiyor.");
    const job = jobs.find(item => String(item.id) === String(id));
    if (!job) return toast("İş kaydı bulunamadı.");
    if (!confirm(`\"${job.title}\" işi Arşivden çıkarılıp ana ekranda gösterilsin mi?`)) return;
    const { error } = await client.from("jobs").update({ is_archived: false }).eq("id", id);
    if (error) return toast("İş Arşivden çıkarılamadı: " + error.message);

    await loadJobs();
    await render();
    toast("İş ana ekrana geri alındı.");
  }

  async function focusJob(jobId) {
    if (!jobId) return;
    const job = jobs.find(item => String(item.id) === String(jobId));
    if (!job) {
      toast("Bildirime ait iş bulunamadı. İş numarası: " + jobId);
      return;
    }
    if (page !== "jobs") await go("jobs");
    const row = document.querySelector(`[data-job-row="${CSS.escape(String(jobId))}"]`);
    if (row) {
      row.scrollIntoView({ behavior: "smooth", block: "center" });
      row.classList.add("flash");
      setTimeout(() => row.classList.remove("flash"), 4000);
    }
    await openJobDetails(jobId);
  }

  const ymd = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");

  function dateChip(date) {
    if (!date) return `<div class="date-chip none"><b>—</b><small>tarih</small></div>`;
    const d = new Date(date + "T12:00:00");
    return `<div class="date-chip"><b>${d.getDate()}</b><small>${escapeHTML(d.toLocaleDateString("tr-TR", { month: "short" }))}</small></div>`;
  }

  function assigneeChips(value) {
    const names = String(value || "").split(",").map(name => name.trim()).filter(Boolean);
    return names.length
      ? names.map(name => `<span class="assignment-chip">${escapeHTML(name)}</span>`).join("")
      : `<span class="m">Atanmadı</span>`;
  }

  const isLate = job => !isJobDelivered(job) && job.delivery_date && job.delivery_date < todayString();

  function jobRows(list, options = {}) {
    const { showDelivery = false, archived = false } = options;
    if (!list.length) {
      return `<div class="empty">${archived ? "Arşivde iş bulunmuyor." : "Henüz kayıtlı iş bulunmuyor."}</div>`;
    }

    return `<div class="list">${list.map(job => {
      const meta = [job.job_type, job.location, job.delivery_date ? "Teslim " + formatDate(job.delivery_date) : ""]
        .filter(Boolean).map(escapeHTML).join(" · ");
      return `
        <div class="row clickable" role="button" tabindex="0" id="job-row-${escapeHTML(job.id)}" data-job-row="${escapeHTML(job.id)}" data-job-detail="${escapeHTML(job.id)}">
          ${dateChip(job.work_date)}
          <div class="grow"><div class="t">${escapeHTML(job.title || "İsimsiz iş")}</div><div class="m">${meta}</div><div>${assigneeChips(job.assigned_to)}</div></div>
          <div class="r">
            <span class="status ${statusClass(job.status)}">${escapeHTML(job.status || "Durum yok")}</span>
            ${showDelivery && isJobDelivered(job) && job.status !== "Teslim Edildi" ? `<span class="delivery-state delivered">Teslim edildi</span>` : ""}
            ${isLate(job) ? `<span class="badge late">Gecikti</span>` : ""}
          </div>
        </div>`;
    }).join("")}</div>`;
  }


  const moneyTR = value => new Intl.NumberFormat("tr-TR", {
    style: "currency", currency: "TRY", maximumFractionDigits: 2
  }).format(Number(value || 0));

  /* ---------- WhatsApp: wa.me ile hazır mesaj ---------- */
  const WA_KINDS = {
    hatirlat: "Çekim hatırlatması",
    teslim: "Teslim bildirimi",
    odeme: "Kalan ödeme hatırlatması",
    ekip: "Ekibe iş bilgisi"
  };

  const store = {
    get(key, fallback) {
      try { const value = localStorage.getItem("kt:" + key); return value == null ? fallback : JSON.parse(value); }
      catch (_) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem("kt:" + key, JSON.stringify(value)); } catch (_) {}
    }
  };

  // Ortak kayıt (Supabase job_messages / app_settings). Tablolar yoksa bu cihazdaki kayıt kullanılır.
  let sharedMessages = null;
  let sharedDays = null;
  async function loadMessagingState() {
    const [messages, setting] = await Promise.all([
      client.from("job_messages").select("job_id,kind,sent_at"),
      client.from("app_settings").select("value").eq("key", "reminder_days").maybeSingle()
    ]);
    sharedMessages = messages.error ? null : Object.fromEntries((messages.data || []).map(row => [row.kind + ":" + row.job_id, String(row.sent_at).slice(0, 10)]));
    sharedDays = setting.error || !setting.data ? null : (Number(setting.data.value) || null);
  }

  const remindDays = () => sharedDays || Number(store.get("remindDays", 2)) || 2;

  // 0532 123 45 67 · +90 532 ... · 532 ... → 90532...; geçersizse boş döner
  function waPhone(raw) {
    let digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.startsWith("00")) digits = digits.slice(2);
    if (digits.startsWith("0")) digits = "90" + digits.slice(1);
    else if (digits.length === 10 && digits.startsWith("5")) digits = "90" + digits;
    return digits.length >= 11 && digits.length <= 15 ? digits : "";
  }

  const waSentAt = (kind, id) => (sharedMessages && sharedMessages[kind + ":" + id]) || store.get("wa", {})[kind + ":" + id] || "";
  async function markWaSent(kind, id, sent = true) {
    const key = kind + ":" + id;
    if (sharedMessages) {
      const { error } = sent
        ? await client.from("job_messages").upsert({ job_id: Number(id), kind, sent_at: new Date().toISOString(), sent_by: user.id }, { onConflict: "job_id,kind" })
        : await client.from("job_messages").delete().eq("job_id", Number(id)).eq("kind", kind);
      if (!error) {
        if (sent) sharedMessages[key] = todayString(); else delete sharedMessages[key];
      } else {
        toast("Ortak listeye yazılamadı, bu cihazda işaretlendi: " + error.message);
      }
    }
    const all = store.get("wa", {});
    if (sent) all[kind + ":" + id] = todayString(); else delete all[kind + ":" + id];
    store.set("wa", all);
  }

  function waText(kind, job, amount) {
    const title = job.title || "Çekiminiz";
    const day = job.work_date
      ? new Date(job.work_date + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" })
      : "planlanan tarih";
    if (kind === "hatirlat") return `Merhaba,\n\n"${title}" çekiminiz ${day} günü.${job.location ? `\nLokasyon: ${job.location}` : ""}\n\nHer şey planlandığı gibi ilerliyor. Sorunuz olursa bu numaradan bize yazabilirsiniz.\n\nKT Media`;
    if (kind === "teslim") return `Merhaba,\n\n"${title}" çekiminizin çalışmaları tamamlandı ve teslime hazır.\n\nTeslim için size uygun gün ve saati yazabilir misiniz?\n\nKT Media`;
    if (kind === "odeme") return `Merhaba,\n\n"${title}" çekiminize ait kalan ödeme tutarı ${moneyTR(amount)} (KDV hariç).\n\nBilginize sunar, iyi günler dileriz.\n\nKT Media`;
    return `KT Media · Çekim bilgisi\n\n${title}\nTür: ${job.job_type || "-"}\nTarih: ${day}\nLokasyon: ${job.location || "-"}\nEkip: ${job.assigned_to || "Atanmadı"}${job.notes ? `\n\nNotlar:\n${job.notes}` : ""}`;
  }

  function waBtn(id, kind, label, amount) {
    const sent = waSentAt(kind, id);
    return `<button class="btn wa sm" type="button" data-wa="${escapeHTML(id)}" data-kind="${kind}"${amount ? ` data-amount="${Number(amount)}"` : ""} title="${sent ? "Gönderildi" : WA_KINDS[kind]}"><svg><use href="#i-wa"/></svg>${escapeHTML(label)}${sent ? " ✓" : ""}</button>`;
  }

  function refreshWaViews(id) {
    if (page === "dashboard" || page === "finance") render();
    if ($("#jobDetailDialog")?.open) openJobDetails(id);
  }

  function openWa(id, kind, amount) {
    const job = jobs.find(item => String(item.id) === String(id));
    if (!job || !WA_KINDS[kind]) return toast("İş kaydı bulunamadı.");
    if (kind === "odeme" && !isAdmin()) return toast("Bu mesaj yalnızca yöneticiye açıktır.");
    const phone = kind === "ekip" ? "" : waPhone(job.customer_phone);
    const sent = waSentAt(kind, id);
    const to = kind === "ekip"
      ? "Kişiyi veya ekip grubunu WhatsApp'ta seçeceksiniz."
      : phone ? `Alıcı: +${phone}` : "Müşteri telefonu kayıtlı değil veya hatalı; kişiyi WhatsApp'ta seçeceksiniz.";
    const dialog = $("#waDialog");
    dialog.innerHTML = `
      <div class="modal-head"><div><h3>${escapeHTML(WA_KINDS[kind])}</h3><p class="subtle">${escapeHTML(job.title || "İş")}</p></div><button class="icon-btn x" type="button" data-wa-close aria-label="Kapat">✕</button></div>
      <p class="wa-to">${escapeHTML(to)}${sent ? ` · ${formatDate(sent)} tarihinde gönderildi.` : ""}</p>
      <textarea class="wa-preview" id="waText" rows="9" aria-label="Mesaj metni">${escapeHTML(waText(kind, job, amount))}</textarea>
      <p class="subtle">Metni göndermeden önce burada düzenleyebilirsiniz.</p>
      <div class="wa-actions">
        <button class="btn wa" type="button" data-wa-open><svg><use href="#i-wa"/></svg>WhatsApp'ta aç</button>
        ${sent ? `<button class="btn" type="button" data-wa-mark="0">Gönderilmedi say</button>` : `<button class="btn" type="button" data-wa-mark="1">Gönderildi say</button>`}
        <button class="btn ghost" type="button" data-wa-close>Vazgeç</button>
      </div>`;
    const close = () => dialog.close();
    dialog.querySelectorAll("[data-wa-close]").forEach(button => button.addEventListener("click", close));
    dialog.querySelector("[data-wa-open]").addEventListener("click", async () => {
      const text = dialog.querySelector("#waText").value;
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
      await markWaSent(kind, id);
      close();
      refreshWaViews(id);
    });
    dialog.querySelector("[data-wa-mark]").addEventListener("click", async event => {
      const sentNow = event.currentTarget.dataset.waMark === "1";
      await markWaSent(kind, id, sentNow);
      close();
      refreshWaViews(id);
      toast(sentNow ? "Gönderildi olarak işaretlendi." : "Gönderilmedi olarak işaretlendi.");
    });
    if (!dialog.open) dialog.showModal();
  }

  function waCard() {
    const today = todayString();
    const days = remindDays();
    const limit = new Date(today + "T12:00:00");
    limit.setDate(limit.getDate() + days);
    const until = ymd(limit);
    const active = visibleJobs();
    const due = active.filter(job => job.work_date && job.work_date >= today && job.work_date <= until && !waSentAt("hatirlat", job.id));
    const ready = active.filter(job => job.status === "Teslime Hazır" && !isJobDelivered(job) && !waSentAt("teslim", job.id));
    const row = (job, kind, label) => `
      <div class="row">${dateChip(job.work_date)}
        <div class="grow clickable" role="button" tabindex="0" data-job-detail="${escapeHTML(job.id)}"><div class="t">${escapeHTML(job.title || "İsimsiz iş")}</div><div class="m">${escapeHTML(job.customer_phone || "Telefon kayıtlı değil")}</div></div>
        ${waBtn(job.id, kind, label)}
      </div>`;
    return `
      <section class="panel wa-card">
        <div class="panel-heading">
          <div><h3>WhatsApp — gönderilecekler</h3><small class="muted">${sharedMessages ? "Her sabah 10:00'da yöneticilere bildirim gelir. Gönderilenler tüm cihazlarda işaretlenir." : "Gönderilenler bu cihazda işaretlenir."}</small></div>
          ${isAdmin() || sharedDays === null
            ? `<label class="wa-days">Hatırlatma<select id="remindDaysSelect">${[1, 2, 3, 5, 7].map(n => `<option value="${n}" ${n === days ? "selected" : ""}>${n} gün önce</option>`).join("")}</select></label>`
            : `<span class="wa-days">Hatırlatma: ${days} gün önce</span>`}
        </div>
        ${due.length ? `<h4>Çekim hatırlatması · ${days} gün içinde</h4><div class="list">${due.map(job => row(job, "hatirlat", "Hatırlat")).join("")}</div>` : ""}
        ${ready.length ? `<h4>Teslime hazır</h4><div class="list">${ready.map(job => row(job, "teslim", "Bildir")).join("")}</div>` : ""}
        ${!due.length && !ready.length ? `<div class="empty">Şu an gönderilecek mesaj yok.</div>` : ""}
      </section>`;
  }

  async function saveJobStatus(id, status) {
    if (!isAdmin()) return toast("Aşama değiştirmek için yönetici yetkisi gerekiyor.");
    const currentJob = jobs.find(item => String(item.id) === String(id));
    const update = { status };
    if (status === "Teslim Edildi") Object.assign(update, { delivery_completed: true, is_archived: true });
    else if (currentJob?.status === "Teslim Edildi") Object.assign(update, { delivery_completed: false, is_archived: false });
    const { error } = await client.from("jobs").update(update).eq("id", id);
    if (error) return toast("Aşama güncellenemedi: " + error.message);
    await loadJobs();
    await render();
    toast("İş aşaması güncellendi.");
  }

  async function saveJobWorkDate(id, workDate) {
    if (!isAdmin()) throw new Error("Tarih değiştirmek için yönetici yetkisi gerekiyor.");
    const { error } = await client.from("jobs").update({
      work_date: workDate,
      delivery_date: plannedDeliveryDate(workDate)
    }).eq("id", id);
    if (error) throw error;
    await loadJobs();
    await render();
    await openJobDetails(id);
  }

  async function openJobDetails(id) {
    const job = jobs.find(item => String(item.id) === String(id));
    if (!job) return toast("İş kaydı bulunamadı.");
    const dialog = $("#jobDetailDialog");
    if (!dialog) return toast("İş detay penceresi bulunamadı.");

    let financeHTML = "";
    let remaining = 0;
    if (isAdmin()) {
      try {
        const [{ data: feeRow, error: feeError }, { data: payments, error: paymentError }] = await Promise.all([
          client.from("finance_job_values").select("job_fee").eq("job_id", job.id).maybeSingle(),
          client.from("finance_entries").select("id,amount,entry_date,category,note").eq("job_id", job.id).eq("entry_type", "income").order("entry_date", { ascending: true })
        ]);
        if (feeError) throw feeError;
        if (paymentError) throw paymentError;
        const fee = Number(feeRow?.job_fee || 0);
        const paid = (payments || []).reduce((sum, item) => sum + Number(item.amount || 0), 0);
        remaining = Math.max(0, fee - paid);
        financeHTML = `
          <div class="detail-section">
            <h4>Finans özeti <small class="muted">· Yalnızca yetkili yönetici</small></h4>
            <div class="money">
              <div><small>İş bedeli · KDV hariç</small><b>${moneyTR(fee)}</b></div>
              <div><small>Kapora ve ara ödemeler</small><b>${moneyTR(paid)}</b></div>
              <div><small>Kalan ödeme</small><b class="${remaining > 0 ? "production-late" : ""}">${moneyTR(remaining)}</b></div>
            </div>
            ${(payments || []).length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Tarih</th><th>Tür</th><th>Açıklama</th><th class="num">Tutar</th></tr></thead><tbody>
              ${(payments || []).map(p => `<tr><td>${formatDate(p.entry_date)}</td><td>${escapeHTML(p.category || "Tahsilat")}</td><td>${escapeHTML(p.note || "-")}</td><td class="num">${moneyTR(p.amount)}</td></tr>`).join("")}
            </tbody></table></div>` : `<p class="muted">Henüz ödeme kaydı yok.</p>`}
          </div>`;
      } catch (error) {
        console.error("İş finans özeti yüklenemedi:", error);
        financeHTML = `<div class="detail-section"><h4>Finans özeti</h4><p class="muted">Finans bilgileri yüklenemedi: ${escapeHTML(error.message)}</p></div>`;
      }
    }

    const delivered = isJobDelivered(job);
    const archived = isJobArchived(job);
    const waHTML = `
      <div class="detail-section">
        <h4>WhatsApp</h4>
        <div class="btns">
          ${waBtn(job.id, "hatirlat", "Çekim hatırlatması")}
          ${waBtn(job.id, "teslim", "Teslim bildirimi")}
          ${isAdmin() && remaining > 0 ? waBtn(job.id, "odeme", "Kalan ödeme", remaining) : ""}
          ${waBtn(job.id, "ekip", "Ekibe iş bilgisi")}
        </div>
        ${waPhone(job.customer_phone) ? "" : `<p class="subtle">Müşteri telefonu kayıtlı değil; müşteri mesajları numarasız açılır, kişiyi WhatsApp'ta seçersiniz.</p>`}
      </div>`;
    const adminHTML = isAdmin() ? `
      <div class="detail-section">
        <h4>İş işlemleri</h4>
        <div class="inline-edit">
          <label>İş aşaması<select id="detailStatus">${jobStatuses.map(stage => `<option ${job.status === stage ? "selected" : ""}>${stage}</option>`).join("")}</select></label>
          <button class="btn primary" type="button" data-detail-act="status">Aşamayı kaydet</button>
        </div>
        <div class="btns mt">
          ${delivered || job.status === "Teslime Hazır" ? `<button class="btn" type="button" data-detail-act="delivery">${delivered ? "Teslim edilmedi yap" : "Teslim edildi işaretle"}</button>` : ""}
          <button class="btn" type="button" data-detail-act="${archived ? "restore" : "hide"}">${archived ? "Ana ekrana al" : "Arşive taşı"}</button>
          <button class="btn danger" type="button" data-detail-act="delete">İşi sil</button>
        </div>
        ${!delivered && job.status !== "Teslime Hazır" ? `<p class="subtle">Teslim edildi işaretlemek için önce aşamayı “Teslime Hazır” yapın.</p>` : ""}
      </div>` : "";

    const workDateHTML = isAdmin() ? `
      <div class="detail-date-card">
        <div class="detail-date-head">
          <div><small>Çekim tarihi</small><b>${formatDate(job.work_date)}</b></div>
          <button class="btn ghost sm" type="button" data-work-date-edit aria-expanded="false" aria-controls="detailWorkDateForm">Tarihi düzenle</button>
        </div>
        <form id="detailWorkDateForm" class="detail-date-editor hidden">
          <label for="detailWorkDate">Yeni çekim tarihi</label>
          <input id="detailWorkDate" name="work_date" type="date" value="${escapeHTML(job.work_date || "")}" required aria-describedby="detailWorkDateHelp detailWorkDateError">
          <small id="detailWorkDateHelp">Planlanan teslim tarihi de 15 gün sonrasına alınır.</small>
          <p id="detailWorkDateError" class="detail-date-error hidden" role="alert"></p>
          <div class="detail-date-actions">
            <button class="btn primary" type="submit" data-work-date-save>Kaydet</button>
            <button class="btn ghost" type="button" data-work-date-cancel>Vazgeç</button>
          </div>
        </form>
      </div>` : `<div><small>Çekim tarihi</small><b>${formatDate(job.work_date)}</b></div>`;

    dialog.innerHTML = `
      <div class="modal-head">
        <div><h3>${escapeHTML(job.title || "İş detayları")}</h3>
          <div class="btns mt"><span class="status ${statusClass(job.status)}">${escapeHTML(job.status || "-")}</span><span class="delivery-state ${delivered ? "delivered" : "pending"}">${delivered ? "Teslim edildi" : "Teslim edilmedi"}</span>${archived ? `<span class="badge">Arşivde</span>` : ""}${isLate(job) ? `<span class="badge late">Teslim gecikti</span>` : ""}</div>
        </div>
        <button class="icon-btn x" type="button" data-detail-close aria-label="Kapat">✕</button>
      </div>
      <div class="detail-grid">
        <div><small>İş türü</small><b>${escapeHTML(job.job_type || "-")}</b></div>
        ${workDateHTML}
        <div><small>Planlanan teslim</small><b>${formatDate(job.delivery_date)}</b></div>
        <div><small>Lokasyon</small><b>${escapeHTML(job.location || "-")}</b></div>
        <div><small>Müşteri telefonu</small><b>${job.customer_phone ? `<a href="tel:${escapeHTML(job.customer_phone)}">${escapeHTML(job.customer_phone)}</a>` : "-"}</b></div>
        <div><small>Müşteri e-posta</small><b>${job.customer_email ? `<a href="mailto:${escapeHTML(job.customer_email)}">${escapeHTML(job.customer_email)}</a>` : "-"}</b></div>
        <div class="wide"><small>Operasyon ekibi</small><div>${assigneeChips(job.assigned_to)}</div></div>
        <div class="wide"><small>Operasyon notları</small><div class="detail-notes">${escapeHTML(job.notes || "Henüz operasyon notu eklenmemiş.")}</div></div>
      </div>
      ${waHTML}
      ${financeHTML}
      ${adminHTML}
      <div class="modal-actions"><button class="btn primary" type="button" data-detail-close>Kapat</button></div>`;

    dialog.querySelectorAll("[data-detail-close]").forEach(button => button.addEventListener("click", () => dialog.close()));
    dialog.querySelectorAll("[data-wa]").forEach(button => button.addEventListener("click", () => openWa(button.dataset.wa, button.dataset.kind, Number(button.dataset.amount || 0))));
    const workDateEditButton = dialog.querySelector("[data-work-date-edit]");
    const workDateForm = dialog.querySelector("#detailWorkDateForm");
    const workDateInput = workDateForm?.querySelector("[name=work_date]");
    const workDateError = workDateForm?.querySelector("#detailWorkDateError");
    workDateEditButton?.addEventListener("click", () => {
      workDateForm.classList.remove("hidden");
      workDateEditButton.setAttribute("aria-expanded", "true");
      workDateInput.focus();
    });
    workDateForm?.querySelector("[data-work-date-cancel]")?.addEventListener("click", () => {
      workDateInput.value = job.work_date || "";
      workDateInput.removeAttribute("aria-invalid");
      workDateError.classList.add("hidden");
      workDateForm.classList.add("hidden");
      workDateEditButton.setAttribute("aria-expanded", "false");
      workDateEditButton.focus();
    });
    workDateForm?.addEventListener("submit", async event => {
      event.preventDefault();
      const nextDate = workDateInput.value;
      if (!nextDate) {
        workDateInput.setAttribute("aria-invalid", "true");
        workDateError.textContent = "Çekim tarihi seçmelisiniz.";
        workDateError.classList.remove("hidden");
        workDateInput.focus();
        return;
      }
      if (nextDate === job.work_date) {
        workDateForm.querySelector("[data-work-date-cancel]").click();
        return;
      }

      const saveButton = workDateForm.querySelector("[data-work-date-save]");
      saveButton.disabled = true;
      saveButton.textContent = "Kaydediliyor…";
      workDateInput.removeAttribute("aria-invalid");
      workDateError.classList.add("hidden");
      try {
        await saveJobWorkDate(job.id, nextDate);
        toast("Çekim tarihi ve planlanan teslim güncellendi.");
      } catch (error) {
        workDateInput.setAttribute("aria-invalid", "true");
        workDateError.textContent = "Tarih kaydedilemedi: " + error.message;
        workDateError.classList.remove("hidden");
        workDateInput.focus();
      } finally {
        saveButton.disabled = false;
        saveButton.textContent = "Kaydet";
      }
    });
    dialog.querySelectorAll("[data-detail-act]").forEach(button => button.addEventListener("click", async () => {
      const act = button.dataset.detailAct;
      const status = dialog.querySelector("#detailStatus")?.value;
      dialog.close();
      if (act === "status") return saveJobStatus(job.id, status);
      if (act === "delivery") return toggleDeliveryStatus(job.id, !delivered);
      if (act === "hide") return hideJob(job.id);
      if (act === "restore") return restoreJob(job.id);
      if (act === "delete") return deleteJob(job.id);
    }));
    if (!dialog.open) dialog.showModal();
  }

  const STAT_ICONS = { "▣": "cam", "▱": "disk", "▤": "archive", "◔": "disk", "◷": "cal", "◫": "film", "▦": "cal", "✓": "archive", "◌": "archive", "↗": "money", "−": "money", "₺": "money" };

  function stat(label, value, note, icon) {
    const glyph = STAT_ICONS[icon] ? `<svg><use href="#i-${STAT_ICONS[icon]}"/></svg>` : icon;
    return `
      <div class="stat">
        <div class="stat-top">
          <span>${label}</span>
          <span class="stat-icon">${glyph}</span>
        </div>
        <strong>${value}</strong>
        <small>${note}</small>
      </div>
    `;
  }


  async function loadArchiveData() {
    const [drivesResult, archivesResult] = await Promise.all([
      client.from("archive_drives").select("*").order("created_at", { ascending: false }),
      client.from("job_archives").select("*").order("created_at", { ascending: false })
    ]);
    if (drivesResult.error) throw drivesResult.error;
    if (archivesResult.error) throw archivesResult.error;
    archiveDrives = drivesResult.data || [];
    jobArchives = archivesResult.data || [];
  }

  function capacityNumber(value) {
    const match = String(value || "").replace(",", ".").match(/[0-9]+(?:\.[0-9]+)?/);
    return match ? Number(match[0]) : 0;
  }

  function renderHarddisks() {
    const total = archiveDrives.reduce((sum, drive) => sum + capacityNumber(drive.capacity), 0);
    const free = archiveDrives.reduce((sum, drive) => sum + capacityNumber(drive.free_space), 0);
    const used = Math.max(0, total - free);
    const pct = total ? Math.round(used / total * 100) : 0;
    const driveCards = archiveDrives.length ? archiveDrives.map(drive => {
      const cap = capacityNumber(drive.capacity), freeSpace = capacityNumber(drive.free_space);
      const usedPct = cap ? Math.max(0, Math.min(100, Math.round((cap-freeSpace)/cap*100))) : 0;
      return `<article class="drive-card">
        <div class="drive-card-top"><span class="drive-icon"><svg><use href="#i-disk"/></svg></span><div class="drive-card-title"><b>${escapeHTML(drive.drive_name)}</b><small>${escapeHTML(drive.physical_location || "Konum belirtilmedi")}</small></div><span class="pill ${drive.drive_status === "Aktif" ? "green" : ""}">${escapeHTML(drive.drive_status)}</span></div>
        <div class="drive-capacity"><b>${escapeHTML(drive.capacity || "Kapasite girilmedi")}</b><span>${escapeHTML(drive.free_space || "Boş alan girilmedi")} boş</span></div>
        <div class="capacity-track"><i style="width:${usedPct}%"></i></div>
        <small>${usedPct}% dolu · Seri No: ${escapeHTML(drive.serial_number || "—")}</small>
        ${drive.notes ? `<p class="muted drive-note">${escapeHTML(drive.notes)}</p>` : ""}
      </article>`;
    }).join("") : `<div class="empty">Henüz harddisk eklenmemiş. İlk diskinizi ekleyerek başlayın.</div>`;
    const jobOptions = jobs.map(job => `<option value="${escapeHTML(job.id)}">${escapeHTML(job.title)}</option>`).join("");
    const driveOptions = archiveDrives.map(drive => `<option value="${escapeHTML(drive.id)}">${escapeHTML(drive.drive_name)}</option>`).join("");
    const rows = jobArchives.length ? jobArchives.map(record => {
      const job = jobs.find(item => String(item.id) === String(record.job_id));
      const mainDrive = archiveDrives.find(drive => String(drive.id) === String(record.drive_id));
      const backupDrive = archiveDrives.find(drive => String(drive.id) === String(record.backup_drive_id));
      return `<tr><td><b>${escapeHTML(job?.title || "Silinmiş / bulunamayan iş")}</b><small class="archive-sub">${escapeHTML(job?.job_type || "")}</small></td><td>${formatDate(job?.work_date)}</td><td><span class="pill">${escapeHTML(mainDrive?.drive_name || "Disk seçilmedi")}</span></td><td>${escapeHTML(backupDrive?.drive_name || "—")}</td><td class="archive-path">${escapeHTML(record.folder_path)}</td><td><span class="pill ${record.backup_status === "Tamamlandı" ? "green" : "blue"}">${escapeHTML(record.backup_status)}</span></td></tr>`;
    }).join("") : `<tr><td colspan="6"><div class="empty">Henüz çekim–disk bağlantısı yok.</div></td></tr>`;
    return `<div class="section-heading"><div><h2>Harddisk Yönetimi</h2><p class="muted">Arşiv disklerinizi ve çekimlerin hangi diskte saklandığını yönetin.</p></div>${isAdmin() ? `<button class="btn primary" id="toggleDriveForm">＋ Yeni Disk Ekle</button>` : ""}</div>
      <div class="stats-grid archive-stats">${stat("Toplam disk", archiveDrives.length, "Kayıtlı depolama birimi", "▱")}${stat("Toplam kapasite", `${total.toLocaleString("tr-TR")} TB`, "Tanımlı disk kapasitesi", "▤")}${stat("Kullanılan alan", `${used.toLocaleString("tr-TR")} TB`, `%${pct} doluluk`, "◔")}${stat("Boş alan", `${free.toLocaleString("tr-TR")} TB`, "Girilen boş alan bilgisi", "▱")}</div>
      ${isAdmin() ? `<section class="panel archive-form-panel hidden" id="driveFormPanel"><div class="panel-heading"><h3>Yeni harddisk kaydı</h3><button class="icon-btn" type="button" id="closeDriveForm">✕</button></div><form id="driveForm" class="archive-form"><label>Disk adı<input name="drive_name" required placeholder="Örn. Disk 01 – Ana Arşiv"></label><label>Seri numarası<input name="serial_number" placeholder="Seri numarası"></label><label>Kapasite<input name="capacity" placeholder="Örn. 8 TB" required></label><label>Boş alan<input name="free_space" placeholder="Örn. 5.6 TB"></label><label>Fiziksel konum<input name="physical_location" placeholder="Örn. Stüdyo / Kasa 2"></label><label>Durum<select name="drive_status"><option>Aktif</option><option>Yedek</option><option>Arşiv</option><option>Arızalı</option></select></label><label class="wide">Not<textarea name="notes" rows="2"></textarea></label><button class="btn primary" type="submit">Diski kaydet</button></form></section>` : ""}
      <section class="panel"><div class="panel-heading"><h3>Disklerim</h3><span class="muted">${archiveDrives.length} disk</span></div><div class="drive-grid">${driveCards}</div></section>
      <section class="panel archive-record-panel"><div class="panel-heading"><div><h3>Arşiv Kayıtları (Çekim – Disk Bağlantısı)</h3><small class="muted">Her çekimin ana diskini, yedek diskini ve klasör yolunu kaydedin.</small></div><button class="btn primary" id="toggleArchiveForm">＋ Yeni Arşiv Kaydı</button></div>
      <div class="archive-form-panel hidden" id="archiveFormPanel"><form id="archiveForm" class="archive-form"><label class="wide">Çekim / Müşteri<select name="job_id" required><option value="">İş seçin</option>${jobOptions}</select></label><label>Ana disk<select name="drive_id" required><option value="">Disk seçin</option>${driveOptions}</select></label><label>Yedek disk<select name="backup_drive_id"><option value="">Yedek disk yok</option>${driveOptions}</select></label><label class="wide">Klasör yolu<input name="folder_path" required placeholder="2026/Düğün/Müşteri-Adı"></label><label>Yedek durumu<select name="backup_status"><option>Bekliyor</option><option>Devam Ediyor</option><option>Tamamlandı</option></select></label><label>Yedekleme tarihi<input name="backup_date" type="date"></label><label class="wide">Not<textarea name="notes" rows="2"></textarea></label><button class="btn primary" type="submit">Arşiv bağlantısını kaydet</button></form></div>
      <div class="table-wrap"><table class="data-table archive-table"><thead><tr><th>Müşteri / İş</th><th>Çekim tarihi</th><th>Ana disk</th><th>Yedek disk</th><th>Klasör yolu</th><th>Yedek durumu</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }

  async function saveDrive(form) {
    if (!isAdmin()) return toast("Disk eklemek için yönetici yetkisi gerekiyor.");
    const data = new FormData(form);
    const row = Object.fromEntries(data.entries());
    row.created_by = user.id;
    const { error } = await client.from("archive_drives").insert(row);
    if (error) return toast("Disk kaydedilemedi: " + error.message);
    await loadArchiveData(); await render(); toast("Harddisk kaydedildi.");
  }

  async function saveJobArchive(form) {
    const data = new FormData(form);
    const row = { job_id: Number(data.get("job_id")), drive_id: data.get("drive_id"), backup_drive_id: data.get("backup_drive_id") || null, folder_path: String(data.get("folder_path") || "").trim(), backup_status: data.get("backup_status"), backup_date: data.get("backup_date") || null, notes: String(data.get("notes") || "").trim(), created_by: user.id };
    if (!row.job_id || !row.drive_id || !row.folder_path) return toast("İş, ana disk ve klasör yolu zorunludur.");
    const { error } = await client.from("job_archives").insert(row);
    if (error) return toast("Arşiv bağlantısı kaydedilemedi: " + error.message);
    await loadArchiveData(); await render(); toast("Çekim–disk bağlantısı kaydedildi.");
  }


  async function loadUrgentTasks() {
    const { data, error } = await client.from("urgent_tasks").select("*").order("completed", { ascending: true }).order("due_date", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false });
    if (error) throw error;
    urgentTasks = data || [];
  }

  function renderUrgentTasks() {
    const today = todayString();
    const pending = urgentTasks.filter(task => !task.completed).length;
    const rows = urgentTasks.length ? urgentTasks.map(task => {
      const overdue = !task.completed && task.due_date && task.due_date < today;
      return `<div class="urgent-task-row ${task.completed ? "is-complete" : ""}">
        <label class="urgent-task-check"><input type="checkbox" data-task-done="${escapeHTML(task.id)}" ${task.completed ? "checked" : ""}><span></span></label>
        <div class="urgent-task-copy"><b>${escapeHTML(task.title)}</b><small class="${overdue ? "urgent-overdue" : ""}">${task.due_date ? `${overdue ? "Gecikti · " : "Son tarih · "}${formatDate(task.due_date)}` : "Tarih belirtilmedi"}</small></div>
        ${overdue ? `<span class="urgent-task-badge">GECİKTİ</span>` : ""}
        ${task.completed && isAdmin() ? `<button type="button" class="urgent-task-delete" data-task-delete="${escapeHTML(task.id)}" aria-label="${escapeHTML(task.title)} görevini sil">Sil</button>` : ""}
      </div>`;
    }).join("") : `<div class="urgent-empty">Henüz acil yapılacak iş eklenmedi.</div>`;
    return `<section class="urgent-panel">
      <div class="urgent-panel-head"><div><h3>Acil Yapılacaklar</h3><p>${pending} bekleyen iş · ${isAdmin() ? "Tamamlanan işleri Sil ile kaldırabilirsiniz" : "Tamamlanan görevler işaretli görünür"}</p></div><span class="urgent-count">${pending} BEKLEYEN</span></div>
      <form id="urgentTaskForm" class="urgent-task-form"><input name="title" required maxlength="180" placeholder="Örn. Ahmet & Zeynep albümü hazırlanacak"><input name="due_date" type="date" aria-label="Son tarih"><button class="btn urgent-add" type="submit">＋ Ekle</button></form>
      <div class="urgent-task-list">${rows}</div>
    </section>`;
  }

  async function saveUrgentTask(form) {
    const data = new FormData(form);
    const title = String(data.get("title") || "").trim();
    if (!title) return toast("Yapılacak işi yazın.");
    const { error } = await client.from("urgent_tasks").insert({ title, due_date: data.get("due_date") || null, created_by: user.id });
    if (error) return toast("Görev eklenemedi: " + error.message);
    await loadUrgentTasks();
    await render();
    toast("Yapılacak iş eklendi.");
  }

  async function toggleUrgentTask(id, completed) {
    const { error } = await client.from("urgent_tasks").update({ completed, completed_at: completed ? new Date().toISOString() : null }).eq("id", id);
    if (error) return toast("Görev güncellenemedi: " + error.message);
    await loadUrgentTasks();
    await render();
  }

  async function deleteUrgentTask(id) {
    if (!isAdmin()) return toast("Bu işlem için yönetici yetkisi gerekiyor.");
    const task = urgentTasks.find(item => String(item.id) === String(id));
    if (!task || !task.completed) return;
    if (!confirm(`“${task.title}” tamamlanan görevini kalıcı olarak silmek istiyor musunuz? Bu işlem geri alınamaz.`)) return;
    const { error } = await client.from("urgent_tasks").delete().eq("id", id).eq("completed", true);
    if (error) return toast("Görev silinemedi: " + error.message);
    await loadUrgentTasks();
    await render();
    toast("Tamamlanan görev silindi.");
  }

  function renderDashboard() {
    const today = todayString();
    const active = visibleJobs();
    const pastPlanned = active.filter(job =>
      job.status === "Planlandı" && job.work_date && job.work_date < today
    );
    const shoots = active.filter(j => j.work_date === today);
    const editing = active.filter(j => j.status === "Montajda");
    const firstName = String(profile.display_name || user.email).split(/[\s@]/)[0];

    return `
      <div class="welcome">
        <div>
          <h1>Merhaba, ${escapeHTML(firstName)}</h1>
          <p class="muted">${escapeHTML(new Date().toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" }))} · Bugünün iş akışına genel bakış.</p>
        </div>
        <div class="welcome-actions">${isAdmin() ? `<a class="btn" href="https://panel.ktmedia.tr/?studio=1" target="ktmedia-studio-panel" data-studio-panel>Stüdyo Paneli</a><button class="btn primary" id="dashboardNewJob" type="button">＋ Yeni iş oluştur</button>` : ""}</div>
      </div>

      <div class="stats-grid">
        ${stat("Toplam iş", jobs.length, "Tüm kayıtlar", "▣")}
        ${stat("Aktif işler", active.length, "Devam eden süreçler", "◷")}
        ${stat("Bugünkü çekim", shoots.length, "Bugün planlanan", "▦")}
        ${stat("Montajda", editing.length, "Kurgu aşamasındaki işler", "◫")}
      </div>

      ${pastPlanned.length ? `<section class="past-shoot-warning" role="status"><div><b>${pastPlanned.length} işin çekim tarihi geçmiş, aşaması hâlâ “Planlandı”.</b><p>İş aşamalarını kontrol edin; kayıtlar otomatik değiştirilmedi.</p></div><button class="btn" type="button" data-goto="production">İşleri incele</button></section>` : ""}

      ${waCard()}

      ${renderUrgentTasks()}

      <div class="dashboard-grid">
        <section class="panel">
          <div class="panel-heading">
            <h3>İş akışı · çekim tarihine göre</h3>
            <span>${active.length} açık kayıt</span>
          </div>
          ${jobRows(active, { showDelivery: true })}
        </section>

        <section class="panel">
          <div class="panel-heading"><h3>Hızlı erişim</h3></div>
          <div class="quick-grid">
            ${quickLink("calendar", "Takvim", "Çekim tarihlerini görüntüle")}
            ${quickLink("editing", "Montaj", "Montaj aşamasındaki işler")}
            ${quickLink("delivery", "Teslim", "Teslim edilecek işler")}
            ${quickLink("archive", "Arşiv", "Tamamlanan işleri incele")}
          </div>
        </section>
      </div>
    `;
  }

  function quickLink(target, title, description) {
    return `
      <button class="quick-link" data-goto="${target}">
        <b>${title}</b>
        <small>${description}</small>
      </button>
    `;
  }

  function renderCalendar() {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const days = new Date(year, month + 1, 0).getDate();
    const start = (firstDay + 6) % 7;
    const today = todayString();
    const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;
    const monthLabel = calendarDate.toLocaleDateString("tr-TR", { month: "long", year: "numeric" });

    let cells = "";
    for (let i = 0; i < start; i++) cells += `<div class="calendar-cell blank"></div>`;

    for (let day = 1; day <= days; day++) {
      const date = `${monthPrefix}-${String(day).padStart(2, "0")}`;
      const dayJobs = jobs.filter(j => !isJobArchived(j) && j.work_date === date);
      cells += `
        <div class="calendar-cell ${date === today ? "today" : ""}">
          <b>${day}</b>
          ${dayJobs.map(j => `<button type="button" class="calendar-event" data-job-detail="${escapeHTML(j.id)}" title="${escapeHTML(j.title)}">${escapeHTML(j.title)}</button>`).join("")}
          <div class="cal-dots">${dayJobs.map(() => "<i></i>").join("")}</div>
        </div>`;
    }

    const monthJobs = byShootDate(jobs.filter(j => !isJobArchived(j) && String(j.work_date || "").startsWith(monthPrefix)));

    return `
      <section class="panel">
        <div class="cal-head">
          <button class="btn ghost" id="prevMonth" type="button" aria-label="Önceki ay">←</button>
          <h3>${escapeHTML(monthLabel)}</h3>
          <button class="btn ghost" id="todayMonth" type="button">Bugün</button>
          <button class="btn ghost" id="nextMonth" type="button" aria-label="Sonraki ay">→</button>
        </div>
        <div class="calendar-grid">
          ${["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"].map(d => `<b class="calendar-weekday">${d}</b>`).join("")}
          ${cells}
        </div>
      </section>
      <section class="panel">
        <div class="panel-heading"><h3>${escapeHTML(monthLabel)} çekimleri</h3><span>${monthJobs.length} iş</span></div>
        ${jobRows(monthJobs)}
      </section>
    `;
  }

  function renderProductionCenter() {
    const active = visibleJobs();
    const today = todayString();
    const pastPlanned = active.filter(job => job.status === "Planlandı" && job.work_date < today).length;
    const overdue = active.filter(job => !isJobDelivered(job) && job.delivery_date && job.delivery_date < today).length;
    const rows = active;
    return `
      <div class="section-heading">
        <div><h2>Prodüksiyon Merkezi</h2><p class="muted">Çekimden teslimata kadar açık işleri tek listeden yönetin.</p></div>
        ${isAdmin() ? `<button class="btn primary" id="productionNewJob" type="button">＋ Yeni İş</button>` : ""}
      </div>
      <div class="production-summary">
        <div><b>${active.length}</b><span>Açık iş</span></div>
        <div><b>${active.filter(job => job.status === "Montajda").length}</b><span>Montajda</span></div>
        <div><b>${active.filter(job => job.status === "Kontrolde").length}</b><span>Kontrolde</span></div>
        <div><b>${active.filter(job => job.status === "Teslime Hazır").length}</b><span>Teslime hazır</span></div>
        <div class="late"><b>${overdue}</b><span>Geciken teslim</span></div>
      </div>
      ${pastPlanned ? `<section class="past-shoot-warning production-warning"><div><b>${pastPlanned} işin çekim tarihi geçmiş, aşaması hâlâ “Planlandı”.</b><p>Bu kayıtların durumunu gözden geçirin.</p></div></section>` : ""}
      <section class="panel production-panel">
        <div class="production-filters">
          <input id="productionSearch" type="search" placeholder="İş, müşteri, lokasyon veya ekip ara..." aria-label="Prodüksiyon işlerinde ara">
          <select id="productionStage" aria-label="Aşama"><option value="">Tüm aşamalar</option>${jobStatuses.map(stage => `<option>${stage}</option>`).join("")}</select>
          <select id="productionDue" aria-label="Teslim"><option value="">Tüm teslimatlar</option><option value="overdue">Gecikenler</option><option value="upcoming">Önümüzdeki 3 gün</option></select>
          <select id="productionShoot" aria-label="Çekim tarihi"><option value="">Tüm çekim tarihleri</option><option value="past-planned">Geçmiş çekim · planlandı</option></select>
        </div>
        <p class="production-count" id="productionCount">${rows.length} iş listeleniyor</p>
        <div id="productionRows">${productionTableRows(rows)}</div>
      </section>`;
  }

  function productionTableRows(list) {
    if (!list.length) return `<div class="empty">Bu filtreye uygun iş bulunamadı.</div>`;
    return `<div class="list">${list.map(job => {
      const meta = [job.job_type || "İş", job.location, job.delivery_date ? "Teslim " + formatDate(job.delivery_date) : ""]
        .filter(Boolean).map(escapeHTML).join(" · ");
      return `
        <div class="row clickable" role="button" tabindex="0" data-job-detail="${escapeHTML(job.id)}">
          ${dateChip(job.work_date)}
          <div class="grow"><div class="t">${escapeHTML(job.title || "İsimsiz iş")}</div><div class="m">${meta}</div><div>${assigneeChips(job.assigned_to)}</div></div>
          <div class="r">
            <span class="status ${statusClass(job.status)}">${escapeHTML(job.status || "Durum yok")}</span>
            <span class="delivery-state ${isJobDelivered(job) ? "delivered" : "pending"}">${isJobDelivered(job) ? "Teslim edildi" : "Teslim edilmedi"}</span>
            ${isLate(job) ? `<span class="badge late">Gecikti</span>` : ""}
          </div>
        </div>`;
    }).join("")}</div>`;
  }

  function bindDetailRows(root) {
    root.querySelectorAll("[data-job-detail]").forEach(element => {
      element.addEventListener("click", () => openJobDetails(element.dataset.jobDetail));
      if (element.tagName !== "BUTTON") element.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openJobDetails(element.dataset.jobDetail); }
      });
    });
  }

  function bindProductionCenter() {
    const apply = () => {
      const query = (document.getElementById("productionSearch")?.value || "").toLocaleLowerCase("tr-TR");
      const stage = document.getElementById("productionStage")?.value || "";
      const due = document.getElementById("productionDue")?.value || "";
      const shoot = document.getElementById("productionShoot")?.value || "";
      const today = todayString();
      const filtered = visibleJobs().filter(job => {
        const searchText = [job.title, job.job_type, job.location, job.assigned_to, job.customer_phone, job.customer_email].join(" ").toLocaleLowerCase("tr-TR");
        if (query && !searchText.includes(query)) return false;
        if (stage && job.status !== stage) return false;
        if (shoot === "past-planned" && !(job.status === "Planlandı" && job.work_date && job.work_date < today)) return false;
        if (due === "overdue" && !(job.delivery_date && job.delivery_date < today && !isJobDelivered(job))) return false;
        if (due === "upcoming") {
          const days = job.delivery_date ? Math.round((new Date(job.delivery_date + "T12:00:00") - new Date(today + "T12:00:00")) / 86400000) : 999;
          if (isJobDelivered(job) || days < 0 || days > 3) return false;
        }
        return true;
      });
      const container = document.getElementById("productionRows");
      container.innerHTML = productionTableRows(filtered);
      document.getElementById("productionCount").textContent = `${filtered.length} iş listeleniyor`;
      bindDetailRows(container);
    };
    ["productionSearch", "productionStage", "productionDue", "productionShoot"].forEach(id => {
      const element = document.getElementById(id);
      element?.addEventListener(id === "productionSearch" ? "input" : "change", apply);
    });
    document.getElementById("productionNewJob")?.addEventListener("click", openJobDialog);
  }

  function renderJobs() {
    return `
      <div class="section-heading">
        <div>
          <h2>Çekim işleri</h2>
          <p class="muted">Tüm planlanan ve devam eden işler.</p>
        </div>
        <div class="section-actions" style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn" id="exportJobsExcel" type="button">⇩ Tüm Kayıtları Excel'e Aktar</button>
          ${isAdmin() ? `<button class="btn primary" id="jobsNewJob" type="button">＋ Yeni İş</button>` : ""}
        </div>
      </div>
      <section class="panel">${jobRows(visibleJobs(), { showDelivery: true })}</section>
    `;
  }

  function renderArchive() {
    const archived = archivedJobs();
    const deliveredCount = archived.filter(isJobDelivered).length;
    const hiddenCount = archived.length - deliveredCount;
    return `
      <div class="section-heading">
        <div>
          <h2>Arşiv</h2>
          <p class="muted">Teslim edilen veya ana ekrandan gizlenen işler. İş kayıtları korunur; finans bağlantısı değişmez.</p>
        </div>
      </div>
      <div class="stats-grid archive-summary">
        ${stat("Arşivdeki işler", archived.length, "Tüm arşiv kayıtları", "▤")}
        ${stat("Teslim edildi", deliveredCount, "Tamamlanan teslimatlar", "✓")}
        ${stat("Gizlenen", hiddenCount, "Teslim bekleyen işler", "◌")}
      </div>
      <section class="panel">${jobRows(archived, { showDelivery: true, archived: true })}</section>
      <p class="archive-note">Arşiv durumu ekip genelinde saklanır. İş kaydı silinmediği için finans ve harddisk bağlantıları korunur.</p>
    `;
  }



  async function exportAllJobsExcel() {
    if (!isAdmin()) return toast("Excel raporu indirmek için yönetici yetkisi gerekiyor.");
    if (!jobs.length) return toast("Dışa aktarılacak çekim işi bulunmuyor.");

    try {
      // İş bedelleri ve kaporalar rapor için ayrıca okunur; kayıtlar değiştirilmez.
      const [{ data: feeRows, error: feeError }, { data: paymentRows, error: paymentError }] = await Promise.all([
        client.from("finance_job_values").select("job_id,job_fee"),
        client.from("finance_entries").select("job_id,entry_type,amount,category").eq("entry_type", "income")
      ]);
      if (feeError) throw feeError;
      if (paymentError) throw paymentError;

      const fees = Object.fromEntries((feeRows || []).map(row => [String(row.job_id), Number(row.job_fee || 0)]));
      const paidByJob = {};
      (paymentRows || []).forEach(row => {
        if (row.job_id) paidByJob[String(row.job_id)] = (paidByJob[String(row.job_id)] || 0) + Number(row.amount || 0);
      });

      const headers = ["İş Numarası","Müşteri / İş Adı","Telefon","E-posta","İş Türü","Çekim Tarihi","Lokasyon","Çekim / Operasyon Sorumlusu","İş Bedeli (TL)","Alınan Ödeme / Kapora (TL)","Kalan Tutar (TL)","İş Durumu","Teslim Durumu","Arşiv Durumu","Teslim Tarihi","Notlar"];
      const rows = [...jobs].sort((a,b) => (a.work_date || "").localeCompare(b.work_date || "")).map(job => {
        const fee = fees[String(job.id)] || 0;
        const paid = paidByJob[String(job.id)] || 0;
        return [
          job.id, job.title || "", job.customer_phone || "", job.customer_email || "",
          job.job_type || "", job.work_date || "", job.location || "", job.assigned_to || "",
          fee.toFixed(2), paid.toFixed(2), Math.max(0, fee-paid).toFixed(2),
          job.status || "", isJobDelivered(job) ? "Teslim Edildi" : "Teslim Edilmedi",
          isJobArchived(job) ? "Arşivde" : "Aktif", job.delivery_date || "", job.notes || ""
        ];
      });
      const csvText = "﻿" + [headers, ...rows].map(row =>
        row.map(value => '"' + String(value ?? "").replace(/"/g, '""') + '"').join(";")
      ).join("\r\n");
      const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `KT-Media-Cekim-Isleri-Tum-Kayitlar-${todayString()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast(`${jobs.length} çekim işi Excel ile açılabilecek şekilde indirildi.`);
    } catch (error) {
      console.error("Çekim işleri Excel dışa aktarma hatası:", error);
      toast("Excel raporu oluşturulamadı: " + (error.message || "Bilinmeyen hata"));
    }
  }

  function renderStage(status, title, description) {
    const list = byNearest(jobs.filter(j => !isJobArchived(j) && j.status === status));
    return `
      <div class="section-heading">
        <div>
          <h2>${title}</h2>
          <p class="muted">${description}</p>
        </div>
      </div>
      <section class="panel">${jobRows(list)}</section>
    `;
  }

  function renderDelivery() {
    const today = todayString();
    const active = visibleJobs().filter(j => !isJobDelivered(j) && j.delivery_date);
    const overdue = active.filter(j => j.delivery_date < today)
      .sort((a, b) => a.delivery_date.localeCompare(b.delivery_date));
    const upcoming = active.filter(j => j.delivery_date >= today &&
      Math.round((new Date(j.delivery_date + "T12:00:00") - new Date(today + "T12:00:00")) / 86400000) <= 3)
      .sort((a, b) => a.delivery_date.localeCompare(b.delivery_date));
    const ready = visibleJobs().filter(j => j.status === "Teslime Hazır" && !isJobDelivered(j));
    const delivered = jobs.filter(isJobDelivered);
    const card = (label, value, hint, color) => `
      <div class="stat" style="border-top:3px solid ${color}">
        <div class="stat-top"><span>${label}</span></div>
        <strong>${value}</strong><small>${hint}</small>
      </div>`;
    const section = (title, description, list, empty) => `
      <section class="panel" style="margin-top:18px">
        <h3>${title} <span class="muted" style="font-size:13px">(${list.length})</span></h3>
        <p class="muted">${description}</p>
        ${list.length ? jobRows(list, { showDelivery: true }) : `<div class="empty">${empty}</div>`}
      </section>`;
    return `
      <div class="section-heading"><div><h2>Teslimat Kontrol Merkezi</h2>
        <p class="muted">Teslim tarihlerini otomatik kontrol eder. Gecikmeler iş durumundan bağımsız hesaplanır.</p></div>
      </div>
      <div class="stats-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px">
        ${card("Gecikmiş işler", overdue.length, "Teslim tarihi geçmiş", "var(--bad)")}
        ${card("Yaklaşan teslimat", upcoming.length, "Önümüzdeki 3 gün", "var(--warn)")}
        ${card("Teslime hazır", ready.length, "Teslim bekliyor", "var(--ok)")}
        ${card("Teslim edildi", delivered.length, "Tamamlanan işler", "var(--info)")}
      </div>
      ${section("Gecikmiş İşler", "Teslim tarihi geçmiş ve henüz teslim edilmemiş kayıtlar.", overdue, "Gecikmiş iş bulunmuyor. Harika!")}
      ${section("Yaklaşan Teslimatlar", "Bugün veya önümüzdeki 3 gün içinde teslim edilmesi gereken işler.", upcoming, "Önümüzdeki 3 gün için teslimat yok.")}
      ${section("Teslime Hazır", "Teslimat için hazır olarak işaretlenen kayıtlar.", ready, "Teslime hazır iş bulunmuyor.")}
      ${section("Sonuçlanan Teslimatlar", "Teslim edildi olarak işaretlenen işler.", delivered.slice().sort((a,b) => (b.delivery_date || "").localeCompare(a.delivery_date || "")), "Henüz teslim edilmiş iş bulunmuyor.")}
    `;
  }

  async function renderTeam() {
    if (!isAdmin()) {
      return `<section class="panel">Bu alan yalnızca yöneticilere açıktır.</section>`;
    }

    const { data, error } = await client
      .from("profiles")
      .select("id,display_name,role,approved,active,created_at")
      .order("created_at", { ascending: false });

    if (error) return `<section class="panel">Ekip listesi alınamadı: ${escapeHTML(error.message)}</section>`;

    return `
      <section class="panel">
        <h2>Ekip Yönetimi</h2>
        <p class="muted">Yeni ekip hesaplarını buradan kontrol edebilirsin.</p>
        ${data.map(person => {
          const active = person.active !== false;
          const isSelf = person.id === user.id;
          const isOtherAdmin = person.id === WORKSPACE_MANAGER_USER_ID && !isSelf;
          return `
            <div class="team-row">
              <div>
                <b>${escapeHTML(person.display_name || "İsimsiz kullanıcı")}</b>
                <small>${escapeHTML(person.role || "Ekip üyesi")}</small>
              </div>
              <span>${!active ? "Erişimi kapalı" : person.approved ? "Onaylı" : "Onay bekliyor"}</span>
              ${active && !person.approved ? `<button class="btn primary" data-approve="${person.id}">Onayla</button>` : ""}
              ${!isSelf && !isOtherAdmin ? (active
                ? `<button class="btn danger" data-deactivate-member="${person.id}" data-member-name="${escapeHTML(person.display_name || "Bu ekip üyesi")}">Sil</button>`
                : `<button class="btn" data-reactivate-member="${person.id}">Yeniden Etkinleştir</button>`) : ""}
            </div>
          `;
        }).join("")}
      </section>
    `;
  }


  const money = value => new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 0 }).format(Number(value || 0));
  const monthKey = date => String(date || "").slice(0, 7);
  const financeMonthLabel = key => new Date(key + "-01T12:00:00").toLocaleDateString("tr-TR", { month: "short" });

  async function loadFinanceEntries() {
    if (!isAdmin()) { financeEntries = []; return; }
    const { data, error } = await client.from("finance_entries")
      .select("id,entry_type,amount,entry_date,category,note,job_id")
      .order("entry_date", { ascending: false });
    if (error) throw error;
    financeEntries = data || [];
    const { data: feeRows, error: feeError } = await client.from("finance_job_values").select("job_id,job_fee");
    if (feeError) throw feeError;
    financeJobFees = Object.fromEntries((feeRows || []).map(row => [String(row.job_id), Number(row.job_fee || 0)]));
  }

  function renderFinance() {
    if (!isAdmin()) return `<section class="panel">Bu alan yalnızca yetkililere açıktır.</section>`;
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}`;
    const monthEntries = financeEntries.filter(x => monthKey(x.entry_date) === currentMonth);
    const collections = monthEntries.filter(x => x.entry_type === "income").reduce((s,x)=>s+Number(x.amount||0),0);
    const expenses = monthEntries.filter(x => x.entry_type === "expense").reduce((s,x)=>s+Number(x.amount||0),0);
    const booked = jobs.filter(j => monthKey(j.work_date) === currentMonth).reduce((s,j)=>s+Number(financeJobFees[String(j.id)]||0),0);
    const receivedByJob = {};
    financeEntries.filter(x=>x.entry_type==="income" && x.job_id).forEach(x=>receivedByJob[x.job_id]=(receivedByJob[x.job_id]||0)+Number(x.amount||0));
    const receivables = jobs.reduce((s,j)=>s+Math.max(0,Number(financeJobFees[String(j.id)]||0)-(receivedByJob[j.id]||0)),0);
    const allTimeCollections = financeEntries.filter(x=>x.entry_type==="income").reduce((s,x)=>s+Number(x.amount||0),0);
    const allTimeExpenses = financeEntries.filter(x=>x.entry_type==="expense").reduce((s,x)=>s+Number(x.amount||0),0);
    const allTimeBooked = Object.values(financeJobFees).reduce((s,v)=>s+Number(v||0),0);
    const net = allTimeCollections-allTimeExpenses;
    const months = Array.from({length:6},(_,i)=>{const d=new Date(now.getFullYear(),now.getMonth()-5+i,1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;});
    const max = Math.max(1,...months.flatMap(m=>[financeEntries.filter(x=>monthKey(x.entry_date)===m&&x.entry_type==="income").reduce((s,x)=>s+Number(x.amount||0),0),financeEntries.filter(x=>monthKey(x.entry_date)===m&&x.entry_type==="expense").reduce((s,x)=>s+Number(x.amount||0),0)]));
    const chart = months.map(m=>{
      const inc=financeEntries.filter(x=>monthKey(x.entry_date)===m&&x.entry_type==="income").reduce((s,x)=>s+Number(x.amount||0),0);
      const exp=financeEntries.filter(x=>monthKey(x.entry_date)===m&&x.entry_type==="expense").reduce((s,x)=>s+Number(x.amount||0),0);
      return `<div class="finance-month"><div class="finance-bars"><div class="finance-bar income" style="height:${Math.max(2,inc/max*100)}%" title="Tahsilat ${money(inc)}"></div><div class="finance-bar expense" style="height:${Math.max(2,exp/max*100)}%" title="Gider ${money(exp)}"></div></div><small>${financeMonthLabel(m)}</small><small class="finance-chart-value">${money(inc)}</small></div>`;
    }).join("");
    const outstanding = jobs.filter(j=>Number(financeJobFees[String(j.id)]||0)>(receivedByJob[j.id]||0));
    const jobName = id => jobs.find(j=>String(j.id)===String(id))?.title || "İş / müşteri silinmiş";
    const today = todayString();
    return `
      <div class="section-heading"><div><h2>Finans Yönetimi</h2><p class="muted">Tüm tutarlar KDV hariçtir. Finans bilgileri yalnızca yetkililere açıktır.</p></div></div>
      <div class="stats-grid finance-stats">
        ${stat("Bu ay iş hacmi",money(booked),"Çekim tarihi bu ay olan işler","▣")}
        ${stat("Bu ay tahsilat",money(collections),"Kasaya giren ödeme","₺")}
        ${stat("Bekleyen toplam alacak",money(receivables),"Tüm müşterilerden kalan","◷")}
        ${stat("Net nakit sonucu",money(net),"Toplam tahsilat − toplam gider","↗")}
      </div>
      <div class="stats-grid finance-stats" style="margin-top:12px">
        ${stat("Toplam iş bedeli",money(allTimeBooked),"Kayıtlı tüm işlerin toplamı","▣")}
        ${stat("Toplam tahsilat",money(allTimeCollections),"Tüm zamanlar","₺")}
        ${stat("Toplam gider",money(allTimeExpenses),"Tüm zamanlar","−")}
        ${stat("Kalan alacak",money(receivables),"Henüz tahsil edilmemiş","◷")}
      </div>
      <section class="panel finance-panel"><div class="panel-heading"><div><h3>Aylık tahsilat / gider grafiği</h3><small class="muted">Son 6 ay · KDV hariç</small></div><div class="finance-legend"><span><i class="income-dot"></i> Tahsilat</span><span><i class="expense-dot"></i> Gider</span></div></div><div class="finance-chart">${chart}</div></section>
      <div class="finance-columns">
        <section class="panel"><h3>Ödeme kaydı ekle</h3><form id="paymentForm" class="finance-form">
          <label>İlgili müşteri / iş<select name="job_id" required><option value="">İş seçin</option>${jobs.map(j=>`<option value="${escapeHTML(j.id)}">${escapeHTML(j.title)}</option>`).join("")}</select></label>
          <label>Ödeme tutarı (₺)<input name="amount" type="number" min="0.01" step="0.01" required></label>
          <label>Tahsilat tarihi<input name="entry_date" type="date" value="${today}" required></label>
          <label>Ödeme türü<select name="category"><option>Kapora</option><option>Ara Ödeme</option><option>Kalan Ödeme</option><option>Diğer</option></select></label>
          <label class="wide">Not<input name="note" placeholder="İsteğe bağlı açıklama"></label>
          <button class="btn primary" type="submit">Tahsilatı kaydet</button></form></section>
        <section class="panel"><h3>Gider ekle</h3><form id="expenseForm" class="finance-form">
          <label>Gider tutarı (₺)<input name="amount" type="number" min="0.01" step="0.01" required></label>
          <label>Gider tarihi<input name="entry_date" type="date" value="${today}" required></label>
          <label>Gider kategorisi<select name="category"><option>Personel</option><option>Ekipman</option><option>Ulaşım</option><option>Yemek</option><option>Kira</option><option>Yazılım</option><option>Diğer</option></select></label>
          <label class="wide">Not<input name="note" placeholder="Gider açıklaması"></label>
          <button class="btn primary" type="submit">Gideri kaydet</button></form></section>
      </div>
      <section class="panel"><div class="panel-heading"><h3>Müşteri bazlı bekleyen alacaklar</h3><b>${outstanding.length} müşteri / iş</b></div>
        ${outstanding.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Müşteri / iş</th><th>İş tarihi</th><th>İletişim</th><th class="num">İş bedeli</th><th class="num">Ödenen</th><th class="num">Kalan alacak</th><th>WhatsApp</th></tr></thead><tbody>${outstanding.map(j=>{const paid=receivedByJob[j.id]||0;return `<tr><td><b>${escapeHTML(j.title)}</b></td><td>${formatDate(j.work_date)}</td><td>${escapeHTML(j.customer_phone||"-")}<br>${escapeHTML(j.customer_email||"")}</td><td class="num">${money(financeJobFees[String(j.id)]||0)}</td><td class="num">${money(paid)}</td><td class="num"><b>${money(Math.max(0,Number(financeJobFees[String(j.id)]||0)-paid))}</b></td><td>${waBtn(j.id,"odeme","Hatırlat",Math.max(0,Number(financeJobFees[String(j.id)]||0)-paid))}</td></tr>`}).join("")}</tbody></table></div>`:`<div class="empty">Bekleyen alacak bulunmuyor.</div>`}
      </section>
      <section class="panel"><div class="panel-heading"><div><h3>Tahsilat ve gider geçmişi</h3><small class="muted">Her kayıt için müşteri, tarih ve silme işlemi</small></div></div>
        <div class="finance-form" style="margin-bottom:14px"><label>Başlangıç tarihi<input id="financeExportFrom" type="date" value="${currentMonth}-01"></label><label>Bitiş tarihi<input id="financeExportTo" type="date" value="${today}"></label><button class="btn primary" id="exportFinanceBtn" type="button">Excel raporu indir</button></div>
        ${financeEntries.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Tarih</th><th>Tür</th><th>Müşteri / iş</th><th>Kategori</th><th>Açıklama</th><th>Tutar</th><th>İşlem</th></tr></thead><tbody>${financeEntries.map(x=>`<tr><td>${formatDate(x.entry_date)}</td><td>${x.entry_type==="income"?"Tahsilat":"Gider"}</td><td>${escapeHTML(x.job_id?jobName(x.job_id):"Genel gider")}</td><td>${escapeHTML(x.category||"-")}</td><td>${escapeHTML(x.note||"-")}</td><td><b>${money(x.amount)}</b></td><td><button class="btn ghost" type="button" data-delete-finance="${escapeHTML(x.id)}">Sil</button></td></tr>`).join("")}</tbody></table></div>`:`<div class="empty">Henüz finans hareketi yok.</div>`}
      </section>`;
  }

  async function deleteFinanceEntry(id) {
    if (!isAdmin()) return toast("Bu işlem için yönetici yetkisi gerekiyor.");
    const entry = financeEntries.find(x => String(x.id) === String(id));
    if (!entry) return;
    if (!confirm(`${entry.entry_type === "income" ? "Tahsilat" : "Gider"} kaydını silmek istediğinize emin misiniz? Bu işlem geri alınamaz.`)) return;
    const { error } = await client.from("finance_entries").delete().eq("id", id);
    if (error) return toast("Silme hatası: " + error.message);
    await loadFinanceEntries(); await render(); toast("Finans kaydı silindi.");
  }

  function exportFinanceReport() {
    if (!isAdmin()) return toast("Bu işlem için yönetici yetkisi gerekiyor.");
    const from = $("#financeExportFrom")?.value || "";
    const to = $("#financeExportTo")?.value || "";
    if (from && to && from > to) return toast("Başlangıç tarihi bitiş tarihinden sonra olamaz.");
    const rows = financeEntries.filter(x => (!from || x.entry_date >= from) && (!to || x.entry_date <= to));
    const jobName = id => jobs.find(j=>String(j.id)===String(id))?.title || "İş / müşteri silinmiş";
    const csv = [["Tarih","Tür","Müşteri / İş","Telefon","E-posta","Kategori","Açıklama","Tutar (KDV hariç)"], ...rows.map(x=>{const j=jobs.find(j=>String(j.id)===String(x.job_id));return [x.entry_date,x.entry_type==="income"?"Tahsilat":"Gider",x.job_id?jobName(x.job_id):"Genel gider",j?.customer_phone||"",j?.customer_email||"",x.category||"",x.note||"",Number(x.amount||0).toFixed(2)];})];
    const csvText = "\uFEFF" + csv.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(";")).join("\r\n");
    const blob = new Blob([csvText], {type:"text/csv;charset=utf-8;"});
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href=url; a.download=`KT-Media-Finans-${from||"baslangic"}-${to||"bugun"}.csv`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    toast("Excel ile açılabilen rapor indirildi.");
  }

  async function saveFinanceEntry(form, entryType) {
    if (!isAdmin()) return toast("Finans işlemi için yetki gerekiyor.");
    const data = new FormData(form);
    const amount = Number(data.get("amount"));
    if (!(amount > 0)) return toast("Geçerli bir tutar girin.");
    const row = { entry_type: entryType, amount, entry_date: data.get("entry_date"), category: data.get("category"), note: (data.get("note")||"").trim(), created_by: user.id };
    if (entryType === "income") row.job_id = data.get("job_id");
    const { error } = await client.from("finance_entries").insert(row);
    if (error) return toast("Kayıt hatası: " + error.message);
    await loadFinanceEntries(); await render(); toast(entryType==="income"?"Tahsilat kaydedildi.":"Gider kaydedildi.");
  }

  async function render() {
    const title = pageTitles[page] || "Genel Bakış";
    $("#pageTitle").textContent = title;
    document.title = `${title} · KT MEDIA`;

    let html = "";

    if (page === "dashboard") {
      try { await loadMessagingState(); } catch (error) { console.error("Mesaj kayıtları yüklenemedi:", error); }
      try { await loadUrgentTasks(); html = renderDashboard(); }
      catch (error) { html = renderDashboard() + `<section class="panel">Acil yapılacaklar yüklenemedi: ${escapeHTML(error.message)}. Veritabanı SQL kurulumunu kontrol edin.</section>`; }
    }
    if (page === "calendar") html = renderCalendar();
    if (page === "jobs") html = renderJobs();
    if (page === "production") html = renderProductionCenter();
    if (page === "editing") {
      html = renderStage("Montajda", "Montaj Süreci", "Kurgu aşamasındaki işler.");
    }
    if (page === "delivery") {
      html = renderDelivery();
    }
    if (page === "archive") {
      html = renderArchive();
    }
    if (page === "harddisks") {
      try { await loadArchiveData(); html = renderHarddisks(); }
      catch (error) { html = `<section class="panel">Harddisk verileri yüklenemedi: ${escapeHTML(error.message)}<p class="muted">Veritabanı kurulumunu ve erişim izinlerini kontrol edin.</p></section>`; }
    }
    if (page === "team") html = await renderTeam();
    if (page === "finance") {
      if (!isAdmin()) html = `<section class="panel">Bu alan yalnızca yöneticilere açıktır.</section>`;
      else { await loadFinanceEntries(); html = renderFinance(); }
    }

    $("#content").innerHTML = html;

    document.querySelectorAll("[data-page]").forEach(element => {
      element.classList.toggle("active", element.dataset.page === page);
    });
    $("#moreBtn")?.classList.toggle("active", !["dashboard", "calendar", "jobs", "production"].includes(page));
    if ($("#moreSheet")?.open) $("#moreSheet").close();

    bindPageEvents();
  }

  const pageFromHash = () => {
    const name = location.hash.replace(/^#\/?/, "").split(/[/?]/)[0];
    return pageTitles[name] ? name : "dashboard";
  };
  let skipHashChange = false;

  async function go(target) {
    if (!pageTitles[target] || (target === "finance" && !isAdmin())) target = "dashboard";
    page = target;
    if (location.hash !== "#/" + target) {
      skipHashChange = true;
      location.hash = "#/" + target;
    }
    window.scrollTo(0, 0);
    await render();
  }

  async function loadTeamMembers() {
    if (!isAdmin()) return;
    const { data, error } = await client
      .from("profiles")
      .select("display_name")
      .eq("approved", true)
      .eq("active", true)
      .order("display_name", { ascending: true });
    if (error) throw error;
    teamMembers = (data || []).map(person => person.display_name).filter(Boolean);
  }

  async function loadJobs() {
    const { data, error } = await client
      .from("jobs")
      .select("*")
      .order("work_date", { ascending: true });

    if (error) throw error;
    jobs = data || [];
  }

  async function loadProfile() {
    const { data, error } = await client
      .from("profiles")
      .select("id,display_name,role,approved,active")
      .eq("id", user.id)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      const displayName =
        user.user_metadata?.display_name ||
        user.email.split("@")[0];

      const { error: insertError } = await client
        .from("profiles")
        .insert({
          id: user.id,
          display_name: displayName,
          role: "member",
          approved: false
        });

      if (insertError) throw insertError;

      throw new Error("Hesabınız yönetici onayı bekliyor.");
    }

    profile = data;

    if (profile.active === false) {
      await client.auth.signOut();
      throw new Error("Hesabınız yönetici tarafından devre dışı bırakılmıştır.");
    }

    if (profile.approved !== true) {
      await client.auth.signOut();
      throw new Error("Hesabınız henüz yönetici tarafından onaylanmadı.");
    }
  }

  async function startApp() {
    await loadProfile();

    $("#authScreen").classList.add("hidden");
    $("#app").classList.remove("hidden");

    $("#userName").textContent =
      profile.display_name || user.email;
    $("#userRole").textContent =
      isAdmin() ? "Yönetici" : "Ekip üyesi";
    $("#avatar").textContent =
      (profile.display_name || "KT").slice(0, 2).toUpperCase();

    document.querySelectorAll(".admin-only").forEach(el => {
      el.classList.toggle("hidden", !isAdmin());
    });

    if ("serviceWorker" in navigator) navigator.serviceWorker.register("./service-worker.js?v=2.4.0").catch(console.error);
    await loadTeamMembers();
    await loadJobs();
    try { await loadMessagingState(); } catch (error) { console.error("Mesaj kayıtları yüklenemedi:", error); }
    mountNotificationUI();
    await loadNotifications();
    subscribeToNotifications();
    const requestedJobId = new URLSearchParams(location.search).get("job_id");
    await go(requestedJobId ? "jobs" : pageFromHash());
    if (requestedJobId) await focusJob(requestedJobId);
  }

  async function authSubmit(event) {
    event.preventDefault();

    const email = $("#email").value.trim();
    const password = $("#password").value;
    const displayName = $("#displayName").value.trim();

    try {
      showAuthMessage("İşlem yapılıyor...");

      if (authMode === "login") {
        const { error } = await client.auth.signInWithPassword({
          email,
          password
        });
        if (error) throw error;
      } else {
        if (!displayName) throw new Error("Ad soyad girin.");

        const { error } = await client.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: displayName }
          }
        });

        if (error) throw error;

        showAuthMessage(
          "Kayıt oluşturuldu. Yönetici onayı sonrasında giriş yapabilirsiniz."
        );
        return;
      }

      const { data } = await client.auth.getUser();
      user = data.user;
      await startApp();
    } catch (error) {
      showAuthMessage(error.message || "Bir hata oluştu.");
    }
  }

  function setAuthMode(mode) {
    authMode = mode;
    document.querySelectorAll("[data-auth]").forEach(button => {
      button.classList.toggle("active", button.dataset.auth === mode);
    });

    $("#nameField").classList.toggle("hidden", mode !== "signup");
    $("#authSubmit").textContent =
      mode === "login" ? "Giriş yap" : "Ekip kaydı";
    showAuthMessage("");
  }

  function openJobDialog() {
    if (!isAdmin()) {
      toast("Yeni iş ekleme yetkiniz bulunmuyor.");
      return;
    }

    $("#jobForm").reset();
    const assignment = $("#jobAssignees");
    assignment.innerHTML = teamMembers.map(name => `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`).join("");
    $("#jobDialog").showModal();
  }

  async function saveJob(event) {
    event.preventDefault();

    if (!isAdmin()) {
      toast("Bu işlem yalnızca yönetici tarafından yapılabilir.");
      return;
    }

    const form = new FormData($("#jobForm"));
    const workDate = form.get("work_date");

    if (!workDate) {
      toast("Çekim tarihi seçmelisiniz.");
      return;
    }

    const deliveryDate = plannedDeliveryDate(workDate);

    const record = {
      title: form.get("title").trim(),
      customer_phone: (form.get("customer_phone") || "").trim(),
      customer_email: (form.get("customer_email") || "").trim(),
      job_type: form.get("job_type"),
      location: form.get("location").trim(),
      assigned_to: Array.from($("#jobAssignees").selectedOptions).map(option => option.value).join(", "),
      work_date: workDate,
      delivery_date: deliveryDate,
      status: form.get("status"),
      delivery_completed: form.get("status") === "Teslim Edildi",
      is_archived: form.get("status") === "Teslim Edildi",
      notes: form.get("notes").trim(),
      created_by: user.id
    };

    let insertedJobId = null;
    let jobAndFinanceSaved = false;
    try {
      const { data: insertedJob, error } = await client.from("jobs").insert(record).select("id").single();
      if (error) throw error;
      insertedJobId = insertedJob.id;

      const jobFee = Number(form.get("job_fee") || 0);
      if (jobFee > 0) {
        const { error: feeError } = await client.from("finance_job_values").insert({
          job_id: insertedJob.id, job_fee: jobFee, created_by: user.id
        });
        if (feeError) throw new Error("İş kaydedildi ancak iş bedeli kaydedilemedi: " + feeError.message);
      }
      const deposit = Number(form.get("deposit_paid") || 0);
      if (deposit > 0) {
        const { error: depositError } = await client.from("finance_entries").insert({
          entry_type: "income", amount: deposit, entry_date: todayString(),
          category: "Kapora", note: record.title + " · İlk kapora", job_id: insertedJob.id, created_by: user.id
        });
        if (depositError) throw new Error("İş kaydedildi ancak kapora kaydedilemedi: " + depositError.message);
      }
      jobAndFinanceSaved = true;
      if (record.assigned_to) await sendPushForJob(insertedJob.id);
      $("#jobDialog").close();
      await loadJobs();
      await render();
      toast("Yeni iş başarıyla kaydedildi.");
    } catch (error) {
      if (insertedJobId && jobAndFinanceSaved) {
        $("#jobDialog").close();
        toast("İş ve finans bilgileri kaydedildi; ekran yenilenirken hata oluştu. Yeni kayıt oluşturmayın.");
        return;
      }
      if (insertedJobId) {
        const { error: rollbackError } = await client.from("jobs").delete().eq("id", insertedJobId);
        if (rollbackError) {
          $("#jobDialog").close();
          toast(`İş kaydı #${insertedJobId} oluştu ancak finans adımı tamamlanamadı. Tekrar eklemeyin; finans kayıtlarını kontrol edin.`);
          return;
        }
        toast("Kayıt tamamlanamadı; eksik finans bilgisi kalmaması için yeni iş geri alındı. " + error.message);
        return;
      }
      toast("Kayıt hatası: " + error.message);
    }
  }

  async function deleteJob(id) {
    // Güvenlik: Silme işlemi yalnızca onaylı yönetici hesabına açıktır.
    if (!isAdmin()) {
      toast("Bu işlem için yönetici yetkisi gerekiyor.");
      return;
    }

    const job = jobs.find(item => String(item.id) === String(id));
    if (!job) {
      toast("Silinecek iş kaydı bulunamadı.");
      return;
    }

    const dependencies = await Promise.all([
      client.from("finance_job_values").select("job_id", { count: "exact", head: true }).eq("job_id", id),
      client.from("finance_entries").select("id", { count: "exact", head: true }).eq("job_id", id),
      client.from("job_archives").select("job_id", { count: "exact", head: true }).eq("job_id", id)
    ]);
    const dependencyError = dependencies.find(result => result.error)?.error;
    if (dependencyError) {
      toast("Finans ve arşiv bağlantıları kontrol edilemedi; güvenlik için silme engellendi.");
      return;
    }
    if (dependencies.some(result => Number(result.count || 0) > 0)) {
      toast("Bu işe bağlı finans veya harddisk kaydı var. Kaydı korumak için silmek yerine Gizle ile Arşive taşıyın.");
      return;
    }

    if (!confirm(`"${job.title}" işi kalıcı olarak silinsin mi? Bu işlem geri alınamaz.`)) return;

    const { error } = await client
      .from("jobs")
      .delete()
      .eq("id", id);

    if (error) {
      toast("İş silinemedi: " + error.message);
      return;
    }

    await loadJobs();
    await render();
    toast("İş kaydı silindi.");
  }

  async function changeStatus(id) {
    const job = jobs.find(item => String(item.id) === String(id));
    if (!job) return;

    const next = jobStatuses[(jobStatuses.indexOf(job.status) + 1) % jobStatuses.length];

    if (!confirm(`"${job.title}" işi "${next}" olarak güncellensin mi?`)) return;

    const update = { status: next };
    if (next === "Teslim Edildi") Object.assign(update, { delivery_completed: true, is_archived: true });
    else if (job.status === "Teslim Edildi") Object.assign(update, { delivery_completed: false, is_archived: false });
    const { error } = await client
      .from("jobs")
      .update(update)
      .eq("id", id);

    if (error) {
      toast("Durum güncellenemedi: " + error.message);
      return;
    }

    await loadJobs();
    await render();
    toast("İş durumu güncellendi.");
  }

  async function approveMember(id) {
    if (!isAdmin()) return;

    if (!confirm("Bu ekip üyesinin hesabını onaylamak istiyor musunuz?")) return;

    const { error } = await client
      .from("profiles")
      .update({ approved: true })
      .eq("id", id);

    if (error) {
      toast("Onay işlemi başarısız: " + error.message);
      return;
    }

    await render();
    toast("Ekip üyesi onaylandı.");
  }

  async function deactivateMember(id, memberName) {
    if (!isAdmin() || id === user.id) return;
    if (!confirm(`${memberName} adlı ekip üyesinin erişimini kapatmak istiyor musunuz?\n\nEski iş kayıtları ve geçmiş görev bilgileri korunacaktır.`)) return;
    const { error } = await client.from("profiles").update({ active: false }).eq("id", id).neq("id", WORKSPACE_MANAGER_USER_ID);
    if (error) { toast("Ekip üyesi devre dışı bırakılamadı: " + error.message); return; }
    await loadTeamMembers(); await render();
    toast("Ekip üyesinin erişimi kapatıldı. Eski iş kayıtları korundu.");
  }

  async function reactivateMember(id) {
    if (!isAdmin()) return;
    if (!confirm("Bu ekip üyesinin erişimini yeniden açmak istiyor musunuz?")) return;
    const { error } = await client.from("profiles").update({ active: true }).eq("id", id).neq("id", WORKSPACE_MANAGER_USER_ID);
    if (error) { toast("Ekip üyesi yeniden etkinleştirilemedi: " + error.message); return; }
    await render();
    toast("Ekip üyesi yeniden etkinleştirildi. Onay durumu ayrıca kontrol edilmelidir.");
  }

  function bindPageEvents() {
    $("#urgentTaskForm")?.addEventListener("submit", event => { event.preventDefault(); saveUrgentTask(event.currentTarget); });
    document.querySelectorAll("[data-task-done]").forEach(input => input.addEventListener("change", () => toggleUrgentTask(input.dataset.taskDone, input.checked)));
    document.querySelectorAll("[data-task-delete]").forEach(button => button.addEventListener("click", () => deleteUrgentTask(button.dataset.taskDelete)));
    $("#toggleDriveForm")?.addEventListener("click", () => $("#driveFormPanel")?.classList.toggle("hidden"));
    $("#closeDriveForm")?.addEventListener("click", () => $("#driveFormPanel")?.classList.add("hidden"));
    $("#driveForm")?.addEventListener("submit", event => { event.preventDefault(); saveDrive(event.currentTarget); });
    $("#toggleArchiveForm")?.addEventListener("click", () => $("#archiveFormPanel")?.classList.toggle("hidden"));
    $("#archiveForm")?.addEventListener("submit", event => { event.preventDefault(); saveJobArchive(event.currentTarget); });
    $("#paymentForm")?.addEventListener("submit", event => { event.preventDefault(); saveFinanceEntry(event.currentTarget, "income"); });
    $("#expenseForm")?.addEventListener("submit", event => { event.preventDefault(); saveFinanceEntry(event.currentTarget, "expense"); });
    $("#exportFinanceBtn")?.addEventListener("click", exportFinanceReport);
    document.querySelectorAll("[data-delete-finance]").forEach(button => button.addEventListener("click", () => deleteFinanceEntry(button.dataset.deleteFinance)));
    $("#dashboardNewJob")?.addEventListener("click", openJobDialog);
    $("#jobsNewJob")?.addEventListener("click", openJobDialog);
    $("#exportJobsExcel")?.addEventListener("click", exportAllJobsExcel);

    $("#prevMonth")?.addEventListener("click", async () => {
      calendarDate.setMonth(calendarDate.getMonth() - 1);
      await render();
    });

    $("#nextMonth")?.addEventListener("click", async () => {
      calendarDate.setMonth(calendarDate.getMonth() + 1);
      await render();
    });

    document.querySelectorAll("[data-goto]").forEach(button => {
      button.addEventListener("click", () => go(button.dataset.goto));
    });

    document.querySelectorAll("#content [data-wa]").forEach(button => {
      button.addEventListener("click", event => {
        event.stopPropagation();
        openWa(button.dataset.wa, button.dataset.kind, Number(button.dataset.amount || 0));
      });
    });

    $("#remindDaysSelect")?.addEventListener("change", async event => {
      const value = Number(event.target.value);
      store.set("remindDays", value);
      if (sharedDays !== null && isAdmin()) {
        const { error } = await client.from("app_settings").upsert({ key: "reminder_days", value, updated_at: new Date().toISOString() }, { onConflict: "key" });
        if (error) toast("Ayar kaydedilemedi: " + error.message);
        else { sharedDays = value; toast(`Hatırlatma ${value} gün önceye ayarlandı (tüm ekip için).`); }
      }
      render();
    });

    $("#todayMonth")?.addEventListener("click", async () => {
      calendarDate = new Date();
      await render();
    });

    bindDetailRows($("#content"));

    document.querySelectorAll("[data-delivery-toggle]").forEach(button => {
      button.addEventListener("click", () => toggleDeliveryStatus(button.dataset.deliveryToggle, button.dataset.delivered === "true"));
    });

    document.querySelectorAll("[data-hide-job]").forEach(button => {
      button.addEventListener("click", () => hideJob(button.dataset.hideJob));
    });

    document.querySelectorAll("[data-restore-job]").forEach(button => {
      button.addEventListener("click", () => restoreJob(button.dataset.restoreJob));
    });

    document.querySelectorAll("[data-status]").forEach(button => {
      button.addEventListener("click", () => changeStatus(button.dataset.status));
    });

    document.querySelectorAll("[data-delete-job]").forEach(button => {
      button.addEventListener("click", () => deleteJob(button.dataset.deleteJob));
    });

    document.querySelectorAll("[data-approve]").forEach(button => {
      button.addEventListener("click", () => approveMember(button.dataset.approve));
    });
    document.querySelectorAll("[data-deactivate-member]").forEach(button => {
      button.addEventListener("click", () => deactivateMember(button.dataset.deactivateMember, button.dataset.memberName || "Ekip üyesi"));
    });
    document.querySelectorAll("[data-reactivate-member]").forEach(button => {
      button.addEventListener("click", () => reactivateMember(button.dataset.reactivateMember));
    });

    if (page === "production") bindProductionCenter();
  }

  function bindEvents() {
    $("#authForm").addEventListener("submit", authSubmit);
    $("#jobForm").addEventListener("submit", saveJob);
    window.addEventListener("message", handleStudioSSORequest);
    document.addEventListener("click", openStudioPanelFromWorkspace);

    document.querySelectorAll("[data-auth]").forEach(button => {
      button.addEventListener("click", () => setAuthMode(button.dataset.auth));
    });

    document.querySelectorAll("[data-close]").forEach(button => {
      button.addEventListener("click", () => $("#jobDialog").close());
    });

    $("#newJobBtn").addEventListener("click", openJobDialog);
    $("#fabNewJob")?.addEventListener("click", openJobDialog);

    const logout = async () => {
      await client.auth.signOut();
      location.reload();
    };
    $("#logoutBtn").addEventListener("click", logout);
    $("#moreLogout")?.addEventListener("click", logout);

    const moreSheet = $("#moreSheet");
    $("#moreBtn")?.addEventListener("click", () => moreSheet.showModal());
    moreSheet?.addEventListener("click", event => {
      if (event.target === moreSheet || event.target.closest("a, [data-close-more]")) moreSheet.close();
    });

    ["jobDialog", "jobDetailDialog", "waDialog"].forEach(id => {
      const dialog = document.getElementById(id);
      dialog?.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
    });

    window.addEventListener("hashchange", () => {
      if (skipHashChange) { skipHashChange = false; return; }
      if (!user || !profile) return;
      const target = pageFromHash();
      if (target !== page) go(target);
    });

    $("#globalSearch").addEventListener("input", event => {
      const query = event.target.value.toLocaleLowerCase("tr");
      const filtered = visibleJobs().filter(job =>
        [job.title, job.job_type, job.location, job.status]
          .some(value => String(value || "")
            .toLocaleLowerCase("tr").includes(query))
      );

      if (query) {
        $("#pageTitle").textContent = "Arama Sonuçları";
        $("#content").innerHTML = `<section class="panel"><div class="panel-heading"><h3>“${escapeHTML(event.target.value)}” için sonuçlar</h3><span>${filtered.length} iş</span></div>${jobRows(filtered, { showDelivery: true })}</section>`;
        bindPageEvents();
      } else {
        render();
      }
    });
  }

  async function init() {
    if (!client) {
      showAuthMessage(
        "Supabase bağlantısı bulunamadı. supabase-config.js dosyasını kontrol edin."
      );
      return;
    }

    if (!config.url || !config.publishableKey) {
      showAuthMessage(
        "Supabase URL ve Publishable Key bilgileri eksik."
      );
      return;
    }

    bindEvents();

    const { data, error } = await client.auth.getSession();
    if (error) {
      showAuthMessage(error.message);
      return;
    }

    if (data.session?.user) {
      user = data.session.user;
      try {
        await startApp();
      } catch (error) {
        showAuthMessage(error.message);
      }
    }
  }

  init();
})();
