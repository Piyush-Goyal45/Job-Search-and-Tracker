"use client";
import { useState } from "react";
import { EMPTY_APPLICATION_PROFILE, EMPTY_EDUCATION, EMPTY_EMPLOYMENT, type ApplicationProfile } from "@/lib/application-profile";
import { Button, cx, inputCls } from "./ui";

export type ProfileShape = ApplicationProfile & Record<string, unknown>;
export const EMPTY_PROFILE_PLACEHOLDER: ProfileShape = EMPTY_APPLICATION_PROFILE;
const ADDR = { line1: "Address line 1", line2: "Address line 2", city: "City", state: "State / province", postal_code: "Postal code", country: "Country" };
const EDUC = { institution: "School or university", qualification: "Qualification", field: "Field or stream", location: "Location", start_month: "Start month (YYYY-MM)", end_year: "Completion year", grade: "Grade or percentage" };
const WORK = { company: "Employer", title: "Role", industry: "Industry", location: "Location", start_month: "Start month (YYYY-MM)", end_month: "End month (YYYY-MM)", current: "I currently work here", summary: "Work summary" };

function Fields<T extends Record<string, string | boolean>>({ value, labels, change, prefix }: {
  value: T; labels: Record<keyof T, string>; change: (next: T) => void; prefix: string;
}) {
  return <div className="grid gap-3 sm:grid-cols-2">{(Object.keys(labels) as Array<keyof T>).map((key) => {
    const id = `p-${prefix}-${String(key)}`; const label = labels[key];
    const v = value[key];
    if (typeof v === "boolean") return <label key={id} className="flex items-center gap-2 text-sm"><input type="checkbox" data-testid={id} checked={v} onChange={(e) => change({ ...value, [key]: e.target.checked })} />{label}</label>;
    return <label key={id} className={cx("text-sm", key === "summary" && "sm:col-span-2")}><span className="mb-1 block text-slate-600">{label}</span>
      {key === "summary" ? <textarea data-testid={id} className={cx(inputCls, "min-h-16")} value={v} onChange={(e) => change({ ...value, [key]: e.target.value })} />
        : <input data-testid={id} className={inputCls} value={v} onChange={(e) => change({ ...value, [key]: e.target.value })} />}
    </label>;
  })}</div>;
}

export function ProfileDetails({ profile, update }: { profile: ProfileShape; update: (patch: Partial<ApplicationProfile>) => void }) {
  return <div className="mt-6 space-y-3">
    <h3 className="text-sm font-semibold">Application autofill profile</h3>
    <p className="text-xs text-slate-500">Add verified details only. Blank fields are left for you. Put the most recent education and work entries first.</p>
    {(["current_address", "permanent_address"] as const).map((k) => <details key={k} className="rounded-xl border border-slate-200 p-3">
      <summary className="cursor-pointer text-sm font-medium">{k === "current_address" ? "Current address" : "Permanent / home address"}</summary>
      <div className="mt-3"><Fields prefix={k} labels={ADDR} value={profile[k]} change={(next) => update({ [k]: next })} /></div>
    </details>)}
    <details className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-medium">Education history · {profile.education_history.length}</summary>
      <div className="mt-3 space-y-3">{profile.education_history.map((row, i) => <div key={i} className="rounded-lg bg-slate-50 p-3">
        <div className="mb-2 flex items-center justify-between gap-2"><span className="text-sm font-medium">{row.institution || `Education ${i + 1}`}</span><Button size="sm" variant="ghost" onClick={() => update({ education_history: profile.education_history.filter((_, j) => j !== i) })}>Remove</Button></div>
        <Fields prefix={`education-${i}`} labels={EDUC} value={row} change={(next) => update({ education_history: profile.education_history.map((v, j) => j === i ? next : v) })} />
      </div>)}<Button size="sm" disabled={profile.education_history.length >= 15} onClick={() => update({ education_history: [...profile.education_history, { ...EMPTY_EDUCATION }] })}>Add education</Button></div>
    </details>
    <details className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-medium">Employment history · {profile.employment_history.length}</summary>
      <div className="mt-3 space-y-3">{profile.employment_history.map((row, i) => <div key={i} className="rounded-lg bg-slate-50 p-3">
        <div className="mb-2 flex items-center justify-between gap-2"><span className="text-sm font-medium">{row.company || `Employment ${i + 1}`}</span><Button size="sm" variant="ghost" onClick={() => update({ employment_history: profile.employment_history.filter((_, j) => j !== i) })}>Remove</Button></div>
        <Fields prefix={`work-${i}`} labels={WORK} value={row} change={(next) => update({ employment_history: profile.employment_history.map((v, j) => j === i ? next : v) })} />
      </div>)}<Button size="sm" disabled={profile.employment_history.length >= 20} onClick={() => update({ employment_history: [...profile.employment_history, { ...EMPTY_EMPLOYMENT }] })}>Add employment</Button></div>
    </details>
    <details className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-medium">Skills, industries and specializations</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">{([["skills", "Skills"], ["industries", "Industries worked in"], ["specializations", "IT specializations"]] as const).map(([k, label]) => <label key={k} className="text-sm">
        <span className="mb-1 block text-slate-600">{label} · one per line</span>
        <ListEditor value={profile[k]} onChange={(entries) => update({ [k]: entries })} field={k} max={k === "skills" ? 100 : 20} />
      </label>)}</div>
    </details>
  </div>;
}

// Keep the editable text independent of normalization so a trailing newline can be typed.
function ListEditor({ value, onChange, field, max }: { value: string[]; onChange: (v: string[]) => void; field: string; max: number }) {
  const [draft, setDraft] = useState(value.join("\n"));
  return <textarea data-testid={`p-${field}`} className={cx(inputCls, "min-h-28")} value={draft}
    onChange={(e) => {
      const text = e.currentTarget.value;
      setDraft(text);
      onChange([...new Set(text.split(/\r?\n/).map((x) => x.trim().slice(0, 240)).filter(Boolean))].slice(0, max));
    }} />;
}
