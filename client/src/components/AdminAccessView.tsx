import React, { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Plus, Trash2, Save, RotateCcw, Lock, Info } from 'lucide-react';
import { useExactDb } from '../context/ExactDatabaseContext';
import { api } from '../api/client';
import type { AccessInfo } from '../data/access';

interface CapDef { key: string; label: string; desc: string }
interface RoleRow { key: string; label: string; group: string; caps: string[]; custom?: boolean; locked?: boolean }
interface AdminAccessResponse { caps: CapDef[]; roles: RoleRow[]; adminGroup: string; updatedAt: string; updatedBy: string }

const newKey = () => 'c_' + Math.random().toString(36).slice(2, 8).padEnd(6, 'x');

// پنل مدیریت دسترسی: نگاشت نقش‌ها به گروه‌های Active Directory + ماتریس قابلیت‌های هر نقش
export const AdminAccessView: React.FC = () => {
  const { isAdmin, updateAccess, notify } = useExactDb();
  const [caps, setCaps] = useState<CapDef[]>([]);
  const [saved, setSaved] = useState<RoleRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [meta, setMeta] = useState<{ updatedAt: string; updatedBy: string; adminGroup: string }>({ updatedAt: '', updatedBy: '', adminGroup: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newGroup, setNewGroup] = useState('');

  const apply = (d: AdminAccessResponse) => {
    setCaps(d.caps);
    setSaved(d.roles);
    setRoles(d.roles.map((r) => ({ ...r, caps: [...r.caps] })));
    setMeta({ updatedAt: d.updatedAt, updatedBy: d.updatedBy, adminGroup: d.adminGroup });
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      apply(await api<AdminAccessResponse>('GET', '/admin/access'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'بارگذاری ناموفق بود.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { if (isAdmin) load(); else setLoading(false); }, [isAdmin]);

  const dirty = useMemo(() => JSON.stringify(roles.map((r) => [r.key, r.group.trim(), [...r.caps].sort()])) !== JSON.stringify(saved.map((r) => [r.key, r.group.trim(), [...r.caps].sort()])), [roles, saved]);

  const duplicateGroups = useMemo(() => {
    const seen = new Map<string, number>();
    for (const r of roles) { const g = r.group.trim(); if (g) seen.set(g, (seen.get(g) || 0) + 1); }
    return new Set([...seen].filter(([, n]) => n > 1).map(([g]) => g));
  }, [roles]);
  const hasEmpty = roles.some((r) => !r.locked && !r.group.trim());

  if (!isAdmin) return <div className="p-6 text-sm text-slate-400">فقط ادمین به این صفحه دسترسی دارد.</div>;

  const setGroup = (key: string, group: string) => setRoles((rs) => rs.map((r) => (r.key === key ? { ...r, group } : r)));
  const toggleCap = (key: string, cap: string) =>
    setRoles((rs) => rs.map((r) => (r.key !== key ? r : { ...r, caps: r.caps.includes(cap) ? r.caps.filter((c) => c !== cap) : [...r.caps, cap] })));
  const removeRole = (key: string) => setRoles((rs) => rs.filter((r) => r.key !== key));

  const addRole = () => {
    const label = newLabel.trim();
    const group = newGroup.trim();
    if (!label || !group) { setError('عنوان نقش و نام گروه AD را وارد کنید.'); return; }
    if (roles.some((r) => r.label === label)) { setError(`عنوان «${label}» تکراری است.`); return; }
    setRoles((rs) => [...rs, { key: newKey(), label, group, caps: [], custom: true }]);
    setNewLabel(''); setNewGroup(''); setAdding(false); setError(null);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const d = await api<AdminAccessResponse>('PUT', '/admin/access', {
        roles: roles.filter((r) => !r.locked).map((r) => ({ key: r.key, label: r.label, group: r.group.trim(), caps: r.caps, custom: r.custom })),
      });
      apply(d);
      const me = await api<{ access?: AccessInfo }>('GET', '/auth/me');
      updateAccess(me.access);
      notify('success', 'تنظیمات دسترسی ذخیره و اعمال شد.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ذخیره ناموفق بود.');
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    if (!window.confirm('همه‌ی تغییرات پنل حذف و نقش‌ها به پیش‌فرض (مقادیر .env و کد) برگردانده شود؟ نقش‌های سفارشی حذف می‌شوند.')) return;
    setSaving(true);
    setError(null);
    try {
      apply(await api<AdminAccessResponse>('POST', '/admin/access/reset'));
      const me = await api<{ access?: AccessInfo }>('GET', '/auth/me');
      updateAccess(me.access);
      notify('success', 'تنظیمات به پیش‌فرض برگشت.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'بازگردانی ناموفق بود.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = 'w-full min-w-[150px] px-2 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:outline-hidden focus:border-blue-500 disabled:opacity-50';

  return (
    <div className="space-y-5 pb-12 font-sans">
      <div className="bg-slate-900/90 p-4 sm:p-5 rounded-2xl border border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-violet-500/20 text-violet-300 border border-violet-500/30 flex items-center justify-center"><ShieldCheck className="w-5 h-5" /></div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">مدیریت گروه‌ها و دسترسی‌ها</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              {meta.updatedAt ? `آخرین تغییر: ${meta.updatedBy || '—'} · ${new Date(meta.updatedAt).toLocaleString('fa-IR')}` : 'هنوز تغییری ثبت نشده؛ مقدارها از .env و پیش‌فرض‌های کد می‌آیند.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={reset} disabled={saving || loading} className="px-3 py-2 text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl flex items-center gap-1.5 disabled:opacity-50">
            <RotateCcw className="w-3.5 h-3.5" /> بازگشت به پیش‌فرض
          </button>
          <button onClick={save} disabled={!dirty || saving || hasEmpty || duplicateGroups.size > 0} className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-xl flex items-center gap-1.5 shadow-md shadow-blue-600/20 disabled:opacity-40 disabled:cursor-not-allowed">
            <Save className="w-3.5 h-3.5" /> {saving ? 'در حال ذخیره…' : 'ذخیره و اعمال'}
          </button>
        </div>
      </div>

      <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/25 text-xs text-blue-100 leading-relaxed flex gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-300" />
        <div className="space-y-1">
          <p>خود گروه‌ها در Active Directory ساخته می‌شوند؛ این‌جا تعیین می‌کنید هر <b>نام گروه AD</b> به کدام نقش وصل است و هر نقش <b>چه کارهایی</b> در سامانه می‌تواند بکند. نام گروه باید دقیقاً با نام (cn) گروه در AD یکی باشد.</p>
          <p>تغییرات بدون ری‌استارت اعمال می‌شود؛ کاربرانِ واردشده حداکثر تا ۳۰ ثانیه بعد تغییر را می‌گیرند. ادمین همیشه همه‌ی دسترسی‌ها را دارد و نام گروه ادمین ({meta.adminGroup || '—'}) فقط از فایل .env عوض می‌شود تا قفل نشوید. عنوان نقش‌های «درخواست‌کننده» نام دپارتمان روی ردیف‌هاست و پس از ساخت قابل تغییر نیست.</p>
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">{error}</div>}

      <div className="bg-slate-900/90 rounded-2xl border border-slate-800 shadow-sm overflow-x-auto">
        {loading ? (
          <div className="py-14 text-center text-slate-400 text-sm">در حال بارگذاری…</div>
        ) : (
          <table className="w-full text-xs text-right border-separate border-spacing-0">
            <thead>
              <tr className="text-slate-300">
                <th className="sticky right-0 z-10 bg-slate-900 p-3 border-b border-slate-800 min-w-[170px]">نقش</th>
                <th className="p-3 border-b border-slate-800 min-w-[190px]">گروه Active Directory</th>
                {caps.map((c) => (
                  <th key={c.key} className="p-2 border-b border-slate-800 text-center align-bottom font-semibold min-w-[72px] text-[11px]" title={c.desc}>
                    <span className="block leading-snug">{c.label}</span>
                  </th>
                ))}
                <th className="p-2 border-b border-slate-800 w-10" />
              </tr>
            </thead>
            <tbody>
              {roles.map((r) => {
                const dup = duplicateGroups.has(r.group.trim());
                return (
                  <tr key={r.key} className="hover:bg-slate-800/30">
                    <td className="sticky right-0 z-10 bg-slate-900 p-3 border-b border-slate-800/70">
                      <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                        {r.label}
                        {r.locked && <Lock className="w-3 h-3 text-amber-400" />}
                        {r.custom && <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 border border-violet-500/30">سفارشی</span>}
                      </div>
                    </td>
                    <td className="p-2 border-b border-slate-800/70">
                      <input
                        value={r.locked ? meta.adminGroup : r.group}
                        disabled={r.locked}
                        onChange={(e) => setGroup(r.key, e.target.value)}
                        className={`${inputCls} ${dup || (!r.locked && !r.group.trim()) ? 'border-rose-500' : ''}`}
                        dir="ltr"
                        title={r.locked ? 'فقط از .env (LDAP_GROUP_ADMIN) تغییر می‌کند' : undefined}
                      />
                    </td>
                    {caps.map((c) => (
                      <td key={c.key} className="p-2 border-b border-slate-800/70 text-center">
                        {r.locked ? (
                          <span className="text-emerald-400">✓</span>
                        ) : (
                          <input type="checkbox" checked={r.caps.includes(c.key)} onChange={() => toggleCap(r.key, c.key)} className="w-4 h-4 accent-blue-500 cursor-pointer" title={c.desc} />
                        )}
                      </td>
                    ))}
                    <td className="p-2 border-b border-slate-800/70 text-center">
                      {r.custom && (
                        <button onClick={() => removeRole(r.key)} className="p-1.5 text-rose-400 hover:bg-rose-500/10 rounded" title="حذف نقش"><Trash2 className="w-3.5 h-3.5" /></button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {duplicateGroups.size > 0 && <div className="text-xs text-rose-300">نام گروه تکراری: {[...duplicateGroups].join('، ')} — هر گروه فقط به یک نقش وصل می‌شود.</div>}

      {adding ? (
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 grid sm:grid-cols-[1fr_1fr_auto_auto] gap-3 items-end">
          <label className="text-xs text-slate-300">عنوان نقش (برای درخواست‌کننده = نام دپارتمان)
            <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} className={`${inputCls} mt-1`} maxLength={40} />
          </label>
          <label className="text-xs text-slate-300">نام گروه AD
            <input value={newGroup} onChange={(e) => setNewGroup(e.target.value)} className={`${inputCls} mt-1`} dir="ltr" placeholder="PRT-…" />
          </label>
          <button onClick={addRole} className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl">افزودن به جدول</button>
          <button onClick={() => { setAdding(false); setError(null); }} className="px-3 py-2 text-xs text-slate-400 hover:text-white">انصراف</button>
        </div>
      ) : (
        <button onClick={() => setAdding(true)} className="px-3.5 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5" /> افزودن نقش/گروه جدید
        </button>
      )}
    </div>
  );
};
