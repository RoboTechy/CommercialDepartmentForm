const config = require('./config');

// مدیریت نقش‌ها (گروه‌های Active Directory) و سطح دسترسی هر نقش.
// پیش‌فرض‌ها از .env (config.ldap.groups) و کد می‌آیند؛ ادمین از «پنل مدیریت دسترسی» می‌تواند
// نام گروه AD هر نقش و قابلیت‌های آن را تغییر دهد یا نقش جدید بسازد. تغییرات در جدول settings
// ذخیره می‌شود و بدون ری‌استارت اعمال می‌شود. اگر هیچ تنظیمی ذخیره نشده باشد، رفتار سامانه
// دقیقاً همان رفتار قبلی است.

// قابلیت‌های قابل واگذاری به نقش‌ها
const CAPS = [
  { key: 'requester', label: 'درخواست‌کننده', desc: 'ثبت درخواست/پیش‌نویس، ثبت از اکسل، ویرایش و لغو درخواست‌های دپارتمان خودش (عنوان نقش = نام دپارتمان)' },
  { key: 'edit_warehouse', label: 'ویرایش انبار کارفرما', desc: 'تکمیل بخش‌های انبار کارفرما-1 و انبار کارفرما-2' },
  { key: 'edit_commercial', label: 'ویرایش بازرگانی', desc: 'تکمیل بخش بازرگانی، ثبت پیش‌فاکتور و مدیریت وندورها' },
  { key: 'edit_accounting', label: 'ویرایش حسابداری', desc: 'ثبت تاریخ پرداخت' },
  { key: 'return_to_requester', label: 'عودت به درخواست‌کننده', desc: 'برگرداندن درخواست به دپارتمان درخواست‌کننده' },
  { key: 'return_to_warehouse', label: 'عودت به انبار', desc: 'برگرداندن درخواست به انبار کارفرما' },
  { key: 'lift_warehouse_return', label: 'رفع عودت به انبار', desc: 'برداشتن وضعیت «عودت به انبار»' },
  { key: 'view_audit', label: 'ردیابی رویدادها', desc: 'مشاهده‌ی صفحه‌ی ردیابی رویدادها (Audit Logs)' },
  { key: 'reports_api', label: 'API گزارش‌گیری', desc: 'دسترسی به API خارجی گزارش‌ها (/api/reports)' },
  { key: 'view_management', label: 'گزارش مدیریتی', desc: 'مشاهده‌ی گزارش‌های مدیریتی' },
];
const CAP_KEYS = new Set(CAPS.map((c) => c.key));

const G = config.ldap.groups;
// نقش‌های داخلی (key = نام کلید در config.ldap.groups). برچسب نقش‌های درخواست‌کننده هویت دپارتمان است
// (روی ردیف‌ها ذخیره می‌شود) و قابل تغییر نیست.
const DEFAULT_ROLES = () => [
  { key: 'techOperator', label: 'دفتر فنی', group: G.techOperator, caps: ['requester'] },
  { key: 'civil', label: 'عمران', group: G.civil, caps: ['requester'] },
  { key: 'it', label: 'آی‌تی', group: G.it, caps: ['requester', 'view_audit', 'reports_api'] },
  { key: 'utility', label: 'تأسیسات', group: G.utility, caps: ['requester'] },
  { key: 'warehouse', label: 'انبار کارفرما', group: G.warehouse, caps: ['edit_warehouse', 'return_to_requester', 'lift_warehouse_return'] },
  { key: 'commercial', label: 'بازرگانی غدیر', group: G.commercial, caps: ['edit_commercial', 'return_to_warehouse', 'lift_warehouse_return'] },
  { key: 'accounting', label: 'حسابداری', group: G.accounting, caps: ['edit_accounting'] },
  { key: 'management', label: 'مدیریت', group: G.management, caps: ['view_management'] },
  { key: 'techLead', label: 'سرپرست فنی (تأییدکننده)', group: G.techLead, caps: [] },
  { key: 'finance', label: 'مالی (تأییدکننده)', group: G.finance, caps: [] },
  { key: 'executive', label: 'مدیریت اجرایی (تأییدکننده)', group: G.executive, caps: [] },
  { key: 'viewer', label: 'فقط مشاهده', group: G.viewer, caps: [] },
  { key: 'admin', label: 'ادمین', group: G.admin, caps: [], locked: true },
];

let store = null; // { all, run } از db.js
let stored = { roles: [], updatedAt: '', updatedBy: '' };
let roles = [];
// آرایه‌ی زنده‌ی دپارتمان‌های درخواست‌کننده (در جای خود به‌روز می‌شود تا همه‌ی ماژول‌ها همان شیء را ببینند)
const requesterDepartments = [];

function sanitizeCaps(caps) {
  return [...new Set((Array.isArray(caps) ? caps : []).filter((c) => CAP_KEYS.has(c)))];
}

function rebuild() {
  const byKey = new Map((stored.roles || []).map((r) => [r.key, r]));
  const built = DEFAULT_ROLES().map((d) => {
    const o = byKey.get(d.key);
    if (d.locked || !o) return { ...d, custom: false };
    return { ...d, group: (o.group || d.group).toString().trim() || d.group, caps: sanitizeCaps(o.caps), custom: false };
  });
  for (const o of stored.roles || []) {
    if (o.custom && o.key && !built.some((b) => b.key === o.key)) {
      built.push({ key: o.key, label: o.label, group: o.group, caps: sanitizeCaps(o.caps), custom: true });
    }
  }
  roles = built;
  requesterDepartments.length = 0;
  for (const r of roles) if (r.caps.includes('requester') && r.group) requesterDepartments.push({ label: r.label, group: r.group });
}

function load() {
  try {
    const row = store.all(`SELECT value FROM settings WHERE key = 'access_roles'`)[0];
    stored = row ? JSON.parse(row.value) : { roles: [], updatedAt: '', updatedBy: '' };
  } catch {
    stored = { roles: [], updatedAt: '', updatedBy: '' };
  }
  rebuild();
}

function init(s) {
  store = s;
  load();
}
rebuild(); // پیش از اتصال به دیتابیس، پیش‌فرض‌ها

function getRoles() { return roles; }
function groupFor(key) { return (roles.find((r) => r.key === key) || {}).group || ''; }
function adminGroup() { return groupFor('admin'); }
function allGroups() { return roles.map((r) => r.group).filter(Boolean); }
function groupsWithCap(cap) { return roles.filter((r) => r.caps.includes(cap)).map((r) => r.group).filter(Boolean); }

function isAdminUser(user) {
  return Boolean(user && (user.isLocalAdmin || (user.groups || []).includes(adminGroup())));
}
// ادمین همه‌ی قابلیت‌ها را دارد
function hasCap(user, cap) {
  if (!user) return false;
  if (isAdminUser(user)) return true;
  return roles.some((r) => r.caps.includes(cap) && (user.groups || []).includes(r.group));
}
function userCaps(user) {
  if (isAdminUser(user)) return ['admin', ...CAPS.map((c) => c.key)];
  return CAPS.map((c) => c.key).filter((k) => roles.some((r) => r.caps.includes(k) && (user.groups || []).includes(r.group)));
}

// اعتبارسنجی و ذخیره‌ی فهرست نقش‌ها: [{key, group, caps, custom?, label?}]
function validate(input) {
  if (!Array.isArray(input)) return { error: 'قالب داده نامعتبر است.' };
  const out = [];
  const seenGroups = new Map();
  const seenLabels = new Set(DEFAULT_ROLES().map((d) => d.label));
  const defaults = new Map(DEFAULT_ROLES().map((d) => [d.key, d]));
  for (const raw of input) {
    const key = (raw.key || '').toString();
    const group = (raw.group || '').toString().trim();
    const caps = sanitizeCaps(raw.caps);
    if (key === 'admin') continue; // نام گروه ادمین فقط از .env
    if (!group) return { error: `نام گروه برای نقش «${raw.label || key}» خالی است.` };
    if (/[\r\n,;=]/.test(group) || group.length > 120) return { error: `نام گروه «${group}» نامعتبر است.` };
    if (seenGroups.has(group)) return { error: `گروه «${group}» برای دو نقش تکرار شده است.` };
    seenGroups.set(group, key);
    if (defaults.has(key)) {
      out.push({ key, group, caps });
    } else {
      if (!raw.custom) return { error: `نقش ناشناخته: ${key}` };
      const label = (raw.label || '').toString().trim();
      if (!label || label.length > 40) return { error: 'عنوان نقش جدید الزامی است (حداکثر ۴۰ نویسه).' };
      if (!/^c_[a-z0-9]{3,12}$/.test(key)) return { error: 'شناسه‌ی نقش نامعتبر است.' };
      const prev = (stored.roles || []).find((r) => r.key === key);
      if (!prev && seenLabels.has(label)) return { error: `عنوان «${label}» تکراری است.` };
      seenLabels.add(label);
      out.push({ key, custom: true, label: prev ? prev.label : label, group, caps });
    }
  }
  if (seenGroups.has(adminGroup())) return { error: 'نام گروه ادمین برای نقش دیگری قابل استفاده نیست.' };
  return { roles: out };
}

function save(input, username) {
  const v = validate(input);
  if (v.error) return v;
  stored = { roles: v.roles, updatedAt: new Date().toISOString(), updatedBy: username || '' };
  store.run(`INSERT INTO settings (key, value) VALUES ('access_roles', @v) ON CONFLICT(key) DO UPDATE SET value = @v`, { '@v': JSON.stringify(stored) });
  rebuild();
  return { ok: true };
}

function reset() {
  stored = { roles: [], updatedAt: '', updatedBy: '' };
  store.run(`DELETE FROM settings WHERE key = 'access_roles'`);
  rebuild();
}

function describe() {
  return { caps: CAPS, roles, updatedAt: stored.updatedAt || '', updatedBy: stored.updatedBy || '' };
}

module.exports = {
  CAPS, init, getRoles, groupFor, adminGroup, allGroups, groupsWithCap, isAdminUser, hasCap, userCaps,
  requesterDepartments, save, reset, describe, load,
};
