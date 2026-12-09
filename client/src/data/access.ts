import { GROUPS } from '../config';
import { requesterDepartments, sections } from './exactSections';

// نقش‌ها و قابلیت‌هایی که سرور (پنل مدیریت دسترسی) برای این کاربر برمی‌گرداند
export interface AccessRole { key: string; label: string; group: string; caps: string[] }
export interface AccessInfo {
  roles: AccessRole[];
  caps: string[];
  requesterDepartments: { label: string; group: string }[];
}

let current: AccessInfo | null = null;

export function getAccess(): AccessInfo | null { return current; }

export function groupsWithCap(cap: string): string[] {
  if (!current) return [];
  return current.roles.filter((r) => r.caps.includes(cap)).map((r) => r.group).filter(Boolean);
}

// نام واقعی گروه‌ها را در شیءهای مشترک (GROUPS، فهرست دپارتمان‌ها و بخش‌ها) جایگزین می‌کند؛
// همه‌ی ماژول‌ها همان شیءها را می‌بینند، پس نیازی به تغییر importها نیست
export function applyAccess(info: AccessInfo) {
  current = info;
  for (const r of info.roles) {
    if (r.key in GROUPS) (GROUPS as unknown as Record<string, string>)[r.key] = r.group;
  }
  requesterDepartments.splice(0, requesterDepartments.length, ...info.requesterDepartments);
  for (const s of sections) {
    if (s.cap) s.group = groupsWithCap(s.cap);
    for (const f of s.fields) {
      if (f.name === 'requester_dept') f.options = info.requesterDepartments.map((d) => d.label);
    }
  }
}
