// Her sabah zamanlayıcı (pg_cron) tarafından çağrılır.
// Çekimine N gün kalan ve hatırlatması gönderilmemiş işleri bulur,
// yöneticilere uygulama içi bildirim + telefon (Web Push) bildirimi gönderir.
// WhatsApp mesajını yönetici, bildirime dokunup tek tuşla kendisi gönderir.
//
// Gerekli gizli bilgiler (Edge Functions → Secrets):
//   CRON_SECRET        zamanlayıcının gönderdiği anahtar (kurulum rehberinde üretilir)
//   VAPID_PUBLIC_KEY   app.js içindeki VAPID_PUBLIC_KEY ile aynı
//   VAPID_PRIVATE_KEY  bu anahtarın özel çifti
//   VAPID_SUBJECT      isteğe bağlı, örn. mailto:...  (yoksa uygulama adresi kullanılır)
//   APP_URL            isteğe bağlı, bildirime dokununca açılacak adres
// SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY Supabase tarafından otomatik verilir.

import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import webpush from "npm:web-push@3.6.7";

const WORKSPACE_MANAGER_USER_ID = "9c5def37-f52f-4716-ac2c-41c73bd172ef";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Türkiye saati (UTC+3, yaz saati yok)
const istanbulDay = (offsetDays = 0) =>
  new Date(Date.now() + 3 * 3600e3 + offsetDays * 86400e3).toISOString().slice(0, 10);

Deno.serve(async (req) => {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret || req.headers.get("x-cron-secret") !== secret) return json({ error: "forbidden" }, 403);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: setting, error: settingError } = await db.from("app_settings").select("value").eq("key", "reminder_days").maybeSingle();
  if (settingError) return json({ error: settingError.message }, 500);
  const days = Math.min(14, Math.max(1, Number(setting?.value ?? 2) || 2));
  const today = istanbulDay(0);
  const until = istanbulDay(days);

  const { data: jobs, error: jobsError } = await db
    .from("jobs")
    .select("id,title,work_date,is_archived")
    .gte("work_date", today)
    .lte("work_date", until)
    .order("work_date", { ascending: true });
  if (jobsError) return json({ error: jobsError.message }, 500);

  const active = (jobs ?? []).filter((job) => job.is_archived !== true);
  let sentIds = new Set<string>();
  if (active.length) {
    const { data: sent, error: sentError } = await db
      .from("job_messages").select("job_id").eq("kind", "hatirlat").in("job_id", active.map((job) => job.id));
    if (sentError) return json({ error: sentError.message }, 500);
    sentIds = new Set((sent ?? []).map((row) => String(row.job_id)));
  }
  const due = active.filter((job) => !sentIds.has(String(job.id)));
  if (!due.length) return json({ due: 0, days, admins: 0, pushed: 0, removed: 0, inApp: "skipped" });

  const { data: admins, error: adminError } = await db
    .from("profiles").select("id").eq("id", WORKSPACE_MANAGER_USER_ID).eq("role", "admin").eq("approved", true).or("active.is.null,active.eq.true");
  if (adminError) return json({ error: adminError.message }, 500);
  const adminIds = (admins ?? []).map((admin) => admin.id);
  if (!adminIds.length) return json({ due: due.length, days, admins: 0, pushed: 0, removed: 0, inApp: "no_active_admins" });

  const title = due.length === 1
    ? "Bugün 1 çekim hatırlatması gönderilecek"
    : "Bugün " + due.length + " çekim hatırlatması gönderilecek";
  const names = due.slice(0, 3).map((job) => job.title || "İsimsiz iş").join(", ");
  const extra = due.length > 3 ? " ve " + (due.length - 3) + " iş daha" : "";
  const body = names + extra + ". Göndermek için dokunun.";
  const appUrl = Deno.env.get("APP_URL") ?? "https://ktmedia111-dot.github.io/kt-media-workspace/#/dashboard";

  const { error: notifyError } = await db
    .from("notifications").insert(adminIds.map((userId) => ({ user_id: userId, title, body, job_id: null })));

  let pushed = 0;
  let removed = 0;
  let pushFailed = 0;
  let pushError: string | undefined;
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!publicKey || !privateKey) {
    pushError = "vapid_keys_missing";
  } else {
    try {
      webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") ?? appUrl, publicKey, privateKey);
      const { data: subs, error: subsError } = await db.from("push_subscriptions").select("user_id,endpoint,subscription").in("user_id", adminIds);
      if (subsError) {
        pushError = "subscriptions_query_failed";
        console.error("push subscriptions query failed", subsError.code);
      } else {
        for (const sub of subs ?? []) {
          try {
            await webpush.sendNotification(sub.subscription, JSON.stringify({ title, body, url: appUrl, tag: "kt-daily-reminders" }));
            pushed++;
          } catch (error) {
            const code = (error as { statusCode?: number }).statusCode;
            if (code === 404 || code === 410) {
              const { error: removeError } = await db.from("push_subscriptions").delete().eq("user_id", sub.user_id).eq("endpoint", sub.endpoint);
              if (removeError) {
                pushFailed++;
                console.error("expired push subscription cleanup failed", removeError.code);
              } else {
                removed++;
              }
            } else {
              pushFailed++;
              console.error("push failed", code ?? "unknown");
            }
          }
        }
      }
    } catch (error) {
      pushError = "vapid_configuration_invalid";
      console.error("push configuration failed", (error as Error).name);
    }
  }

  return json({ due: due.length, days, admins: adminIds.length, pushed, removed, pushFailed, ...(pushError ? { pushError } : {}), inApp: notifyError ? notifyError.message : "ok" });
});
