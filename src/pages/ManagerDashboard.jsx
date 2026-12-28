import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase.js";
import { CATEGORIES, STATUSES, downloadCSV, todayISO } from "../lib/helpers.js";
import TaskCard from "../components/TaskCard.jsx";

const BRAND = { red: "#C8102E", blue: "#0F3D7A", bg: "#F6F8FB" };
const PAGE_SIZE = 15;

const FALLBACK_CATEGORY_LABELS = {
  appointment_followup: "Appointment Follow-up",
  psf_not_contacted: "PSF Not Contacted",
  psf_dissatisfied: "Dissatisfied Customer",
  not_invoiced: "Not Invoiced JC",
  open_jc: "Open JC",
  zero_bill: "Zero Bill (Review)",
  paid_due: "Paid Due",
  free_due: "Free Due",
  repeat_job: "Repeat Job",
  other: "Other",
};

const CLOSED_STATUSES = new Set(["done", "not_interested"]);

function Skeleton({ className = "" }) {
  return <div className={`animate-pulse rounded-lg bg-slate-200/80 ${className}`} />;
}

function getCategoryLabel(key) {
  if (!key) return "Other";
  if (CATEGORIES && typeof CATEGORIES === "object" && !Array.isArray(CATEGORIES)) {
    const val = CATEGORIES[key];
    if (typeof val === "string") return val;
    if (val?.label) return val.label;
  }
  if (Array.isArray(CATEGORIES)) {
    const found = CATEGORIES.find((c) => c.value === key || c.key === key);
    if (found?.label) return found.label;
  }
  return FALLBACK_CATEGORY_LABELS[key] || key;
}

function getStatusOptions() {
  if (STATUSES && typeof STATUSES === "object" && !Array.isArray(STATUSES)) {
    return Object.entries(STATUSES).map(([value, label]) => ({ value, label }));
  }
  if (Array.isArray(STATUSES) && STATUSES.length) {
    return STATUSES.map((s) =>
      typeof s === "string" ? { value: s, label: s } : { value: s.value, label: s.label || s.value }
    );
  }
  return [
    { value: "pending", label: "Pending" },
    { value: "call_not_picked", label: "Call Not Picked" },
    { value: "appointment_confirmed", label: "Appointment Confirmed" },
    { value: "next_date", label: "Next Date" },
    { value: "attended", label: "Attended" },
    { value: "done", label: "Done" },
    { value: "not_interested", label: "Not Interested" },
  ];
}

export default function ManagerDashboard({ profile }) {
  const now = useMemo(() => new Date(), []);
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [phase, setPhase] = useState(1); // Phase 1 default always (Akshay instruction)
  const [status, setStatus] = useState("pending");
  const [category, setCategory] = useState("ALL");
  const [userFilter, setUserFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [profiles, setProfiles] = useState([]);
  const [summaryRows, setSummaryRows] = useState([]);
  const [dsMetrics, setDsMetrics] = useState({ total: 0, attended: 0, pending: 0, overdue: 0, closed: 0 });
  const [tasks, setTasks] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [unassignedCount, setUnassignedCount] = useState(0);

  const [loadingMeta, setLoadingMeta] = useState(true);
  const [loadingList, setLoadingList] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState(null);
  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [bulkUserId, setBulkUserId] = useState("");
  const [bulkAssigning, setBulkAssigning] = useState(false);

  const statusOptions = useMemo(() => getStatusOptions(), []);

  const showToast = useCallback((msg, tone = "info") => {
    setToast({ msg, tone });
    window.clearTimeout(window.__kmToastTimer);
    window.__kmToastTimer = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => { setDebouncedSearch(search.trim()); setPage(1); }, 280);
    return () => window.clearTimeout(id);
  }, [search]);

  const fetchDashboardMetrics = useCallback(async () => {
    setLoadingMeta(true);
    try {
      const [profilesRes, dsRes, summaryRes, unassignedRes] = await Promise.all([
        supabase.from("profiles").select("*").order("name", { ascending: true }),
        supabase.from("v_dissatisfied_metrics").select("*")
          .eq("period_year", year).eq("period_month", month).eq("phase", phase),
        supabase.from("tasks").select("assigned_to,category,status,due_date,done_at")
          .eq("period_year", year).eq("period_month", month).eq("phase", phase),
        supabase.from("v_my_tasks").select("id", { count: "exact", head: true })
          .eq("period_year", year).eq("period_month", month).eq("phase", phase)
          .is("assigned_to", null),
      ]);
      if (profilesRes.error) throw profilesRes.error;
      if (dsRes.error) throw dsRes.error;
      if (summaryRes.error) throw summaryRes.error;
      setProfiles(profilesRes.data || []);
      setSummaryRows(summaryRes.data || []);
      setUnassignedCount(unassignedRes.count || 0);
      const dsRows = dsRes.data || [];
      if (dsRows.length > 0) {
        setDsMetrics(dsRows.reduce((acc, r) => ({
          total: acc.total + Number(r.dissatisfied_total ?? 0),
          attended: acc.attended + Number(r.dissatisfied_attended ?? 0),
          pending: acc.pending + Number(r.dissatisfied_pending ?? 0),
          overdue: acc.overdue + Number(r.dissatisfied_overdue ?? 0),
          closed: acc.closed + Number(r.dissatisfied_closed ?? 0),
        }), { total: 0, attended: 0, pending: 0, overdue: 0, closed: 0 }));
      } else {
        const fallbackDs = (summaryRes.data || []).filter((t) => t.category === "psf_dissatisfied");
        const todayStr = todayISO();
        setDsMetrics({
          total: fallbackDs.length,
          attended: fallbackDs.filter((t) => t.status === "attended").length,
          pending: fallbackDs.filter((t) => !CLOSED_STATUSES.has(t.status)).length,
          overdue: fallbackDs.filter((t) => !CLOSED_STATUSES.has(t.status) && t.due_date && t.due_date < todayStr).length,
          closed: fallbackDs.filter((t) => CLOSED_STATUSES.has(t.status)).length,
        });
      }
    } catch (err) {
      showToast(err.message || "Metrics load hot nahit", "error");
    } finally { setLoadingMeta(false); }
  }, [year, month, phase, showToast]);

  const fetchTaskList = useCallback(async () => {
    setLoadingList(true);
    try {
      const from = (page - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      let query = supabase.from("v_my_tasks").select("*", { count: "exact" })
        .eq("period_year", year).eq("period_month", month).eq("phase", phase);
      if (status === "pending") query = query.neq("status", "done");
      else if (status && status !== "ALL") query = query.eq("status", status);
      if (category && category !== "ALL") query = query.eq("category", category);
      if (userFilter === "UNASSIGNED") query = query.is("assigned_to", null);
      else if (userFilter !== "ALL") query = query.eq("assigned_to", userFilter);
      if (debouncedSearch) {
        const safe = debouncedSearch.replace(/[%_,]/g, "");
        query = query.or(`customer_name.ilike.%${safe}%,jc_no.ilike.%${safe}%,regn_no.ilike.%${safe}%,customer_mobile.ilike.%${safe}%`);
      }
      const { data, count, error } = await query
        .order("overdue_days", { ascending: false, nullsFirst: false }).range(from, to);
      if (error) throw error;
      setTasks(data || []);
      setTotalCount(count ?? (data ? data.length : 0));
    } catch (err) {
      showToast(err.message || "Task list load hot nahit", "error");
    } finally { setLoadingList(false); }
  }, [year, month, phase, status, category, userFilter, debouncedSearch, page, showToast]);

  useEffect(() => { fetchDashboardMetrics(); }, [fetchDashboardMetrics]);
  useEffect(() => { fetchTaskList(); }, [fetchTaskList]);

  const profileMap = useMemo(() => {
    const map = {};
    profiles.forEach((p) => { map[p.id] = { ...p, displayName: p.name || p.mobile || p.id }; });
    return map;
  }, [profiles]);

  const aggregates = useMemo(() => {
    const todayStr = todayISO();
    let pending = 0, overdue = 0, doneToday = 0;
    const catMap = new Map(); const userMap = new Map();
    profiles.forEach((p) => {
      userMap.set(p.id, { id: p.id, name: p.name || p.mobile || "User", role: p.role || "staff", total: 0, pending: 0, overdue: 0, done: 0, doneToday: 0, dsPending: 0 });
    });
    summaryRows.forEach((row) => {
      const cat = row.category || "other";
      const isClosed = CLOSED_STATUSES.has(row.status);
      const isZeroBill = cat === "zero_bill";
      const isOverdue = !isZeroBill && !isClosed && row.due_date && row.due_date < todayStr;
      const isDoneToday = isClosed && row.done_at && String(row.done_at).slice(0, 10) === todayStr;
      if (!isClosed) pending += 1;
      if (isOverdue) overdue += 1;
      if (isDoneToday) doneToday += 1;
      const cEntry = catMap.get(cat) || { key: cat, label: getCategoryLabel(cat), total: 0, pending: 0, overdue: 0, isZeroBill };
      cEntry.total += 1;
      if (!isClosed) cEntry.pending += 1;
      if (isOverdue) cEntry.overdue += 1;
      catMap.set(cat, cEntry);
      const uid = row.assigned_to || "__unassigned__";
      if (!userMap.has(uid)) {
        userMap.set(uid, { id: uid, name: uid === "__unassigned__" ? "Unassigned" : profileMap[uid]?.displayName || "Team Member", role: uid === "__unassigned__" ? "queue" : profileMap[uid]?.role || "staff", total: 0, pending: 0, overdue: 0, done: 0, doneToday: 0, dsPending: 0 });
      }
      const uEntry = userMap.get(uid);
      uEntry.total += 1;
      if (isClosed) { uEntry.done += 1; if (isDoneToday) uEntry.doneToday += 1; }
      else { uEntry.pending += 1; if (cat === "psf_dissatisfied") uEntry.dsPending += 1; }
      if (isOverdue) uEntry.overdue += 1;
    });
    const categories = Array.from(catMap.values()).sort((a, b) => b.overdue - a.overdue || b.pending - a.pending);
    const userStats = Array.from(userMap.values())
      .filter((u) => u.id !== "__unassigned__" || u.pending > 0)
      .sort((a, b) => {
        if (a.id === "__unassigned__") return 1;
        if (b.id === "__unassigned__") return -1;
        return b.overdue - a.overdue || b.pending - a.pending || a.name.localeCompare(b.name);
      });
    const avgCompletion = summaryRows.length > 0
      ? Math.round((summaryRows.filter((r) => CLOSED_STATUSES.has(r.status)).length / summaryRows.length) * 100) : 0;
    return { pending, overdue, doneToday, categories, userStats, avgCompletion };
  }, [summaryRows, profiles, profileMap]);

  const maxCategoryCount = useMemo(() => Math.max(1, ...aggregates.categories.map((c) => c.pending || c.total || 0)), [aggregates.categories]);
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const handleReassign = async (task, newUserId) => {
    const targetId = newUserId || null;
    try {
      const { error } = await supabase.from("tasks").update({ assigned_to: targetId }).eq("id", task.id);
      if (error) throw error;
      showToast(targetId ? `Assigned to ${profileMap[targetId]?.displayName || "user"}` : "Task unassigned", "success");
      await Promise.all([fetchDashboardMetrics(), fetchTaskList()]);
    } catch (err) { showToast(err.message || "Reassign fail jhale", "error"); }
  };

  const handleTaskSaved = async () => {
    showToast("Task update jhale", "success");
    await Promise.all([fetchDashboardMetrics(), fetchTaskList()]);
  };

  const handleBulkAssignUnassigned = async () => {
    if (!bulkUserId || unassignedCount === 0) return;
    setBulkAssigning(true);
    try {
      const { error } = await supabase.from("tasks").update({ assigned_to: bulkUserId })
        .eq("period_year", year).eq("period_month", month).eq("phase", phase).is("assigned_to", null);
      if (error) throw error;
      setBulkUserId("");
      showToast(`${unassignedCount} unassigned tasks assign zale`, "success");
      await Promise.all([fetchDashboardMetrics(), fetchTaskList()]);
    } catch (err) { showToast(err.message || "Bulk assign fail", "error"); }
    finally { setBulkAssigning(false); }
  };

  const handleBackupCSV = async () => {
    setExporting(true);
    try {
      const { data, error } = await supabase.from("tasks").select("*")
        .eq("period_year", year).eq("period_month", month).eq("phase", phase);
      if (error) throw error;
      downloadCSV(data || [], `kalamkar-tasks-${year}-M${month}-P${phase}-${todayISO()}.csv`);
      showToast(`Backup download jhala (${(data || []).length} rows)`, "success");
    } catch (err) { showToast(err.message || "Backup download fail", "error"); }
    finally { setExporting(false); }
  };

  const dsPendingDisplay = loadingMeta ? null : dsMetrics.pending;
  const dsOverdueDisplay = loadingMeta ? null : dsMetrics.overdue;

  return (
    <div className="min-h-screen text-slate-900" style={{ backgroundColor: BRAND.bg }}>
      {toast && (
        <div className={`fixed right-4 top-4 z-50 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg ${toast.tone === "error" ? "bg-[#C8102E]" : toast.tone === "success" ? "bg-emerald-700" : "bg-[#0F3D7A]"}`}>{toast.msg}</div>
      )}
      <div className="mx-auto max-w-7xl space-y-4 px-3 py-4 md:px-6 md:py-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm md:p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-[#C8102E]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#C8102E]" />Kalamkar Motors · Phursungi
                </span>
                <span className="text-[11px] font-medium text-slate-500">Manager: {profile?.name || "Workshop Manager"}</span>
              </div>
              <h1 className="mt-1 text-lg font-bold text-[#0F3D7A] md:text-xl">Service Follow-up Command</h1>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <select value={year} onChange={(e) => { setYear(Number(e.target.value)); setPage(1); }} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium">
                {[2025, 2026, 2027].map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              <select value={month} onChange={(e) => { setMonth(Number(e.target.value)); setPage(1); }} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium">
                {["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].map((m, idx) => <option key={m} value={idx + 1}>{m}</option>)}
              </select>
              <select value={phase} onChange={(e) => { setPhase(Number(e.target.value)); setPage(1); }} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium">
                <option value={1}>Phase 1 (1–15)</option>
                <option value={2}>Phase 2 (16–31)</option>
              </select>
              <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium">
                <option value="ALL">All Status</option>
                {statusOptions.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
              <button type="button" onClick={handleBackupCSV} disabled={exporting} className="rounded-lg border border-[#0F3D7A] bg-white px-3 py-1.5 font-semibold text-[#0F3D7A] transition hover:bg-[#0F3D7A] hover:text-white disabled:opacity-50">
                {exporting ? "Exporting..." : "Backup CSV"}
              </button>
            </div>
          </div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Customer name, JC no, Regn no, Search..." className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs focus:border-[#0F3D7A] focus:bg-white focus:outline-none" />
            {(category !== "ALL" || userFilter !== "ALL" || status !== "pending" || search) && (
              <button type="button" onClick={() => { setCategory("ALL"); setUserFilter("ALL"); setStatus("pending"); setSearch(""); setPage(1); }} className="rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200">Reset filters</button>
            )}
          </div>
        </section>

        <section className="grid grid-cols-3 gap-2.5 md:grid-cols-4 md:gap-4">
          {loadingMeta ? (
            <><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="hidden h-24 md:block" /></>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Pending tasks</p>
                <p className="mt-1 text-2xl font-extrabold text-[#0F3D7A] md:text-3xl">{aggregates.pending}</p>
                <p className="mt-1 text-[11px] text-slate-500">Closure {aggregates.avgCompletion}%</p>
              </div>
              <div className="rounded-2xl border border-red-200 bg-white p-3.5 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#C8102E]">Overdue</p>
                <p className="mt-1 text-2xl font-extrabold text-[#C8102E] md:text-3xl">{aggregates.overdue}</p>
                <p className="mt-1 text-[11px] text-slate-500">Zero bill excluded</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Done today</p>
                <p className="mt-1 text-2xl font-extrabold text-emerald-700 md:text-3xl">{aggregates.doneToday}</p>
                <p className="mt-1 text-[11px] text-slate-500">Unassigned: {unassignedCount}</p>
              </div>
              <button type="button" onClick={() => { setCategory((prev) => (prev === "psf_dissatisfied" ? "ALL" : "psf_dissatisfied")); setPage(1); }}
                className={`hidden rounded-2xl border p-3.5 text-left shadow-sm transition md:block ${category === "psf_dissatisfied" ? "border-[#C8102E] bg-[#C8102E] text-white" : "border-red-200 bg-red-50/80 hover:bg-red-100/70"}`}>
                <p className={`text-[11px] font-semibold uppercase tracking-wide ${category === "psf_dissatisfied" ? "text-red-100" : "text-[#C8102E]"}`}>DS Pending</p>
                <p className={`mt-1 text-3xl font-extrabold ${category === "psf_dissatisfied" ? "text-white" : "text-[#C8102E]"}`}>{dsPendingDisplay}</p>
                <p className={`mt-1 text-[11px] ${category === "psf_dissatisfied" ? "text-red-100" : "text-slate-700"}`}>{dsOverdueDisplay} overdue · {dsMetrics.attended} attended</p>
              </button>
            </>
          )}
        </section>

        {!loadingMeta && dsMetrics.pending > 0 && (
          <button type="button" onClick={() => { setCategory((prev) => (prev === "psf_dissatisfied" ? "ALL" : "psf_dissatisfied")); setPage(1); }}
            className="flex w-full items-center justify-between rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-left md:hidden">
            <div>
              <p className="text-xs font-bold text-[#C8102E]">Dissatisfied Alert: {dsMetrics.pending} pending · {dsMetrics.overdue} overdue</p>
              <p className="text-[11px] text-slate-600">Total {dsMetrics.total} · Attended {dsMetrics.attended} · Closed {dsMetrics.closed}</p>
            </div>
            <span className="rounded-lg bg-[#C8102E] px-2.5 py-1 text-[11px] font-semibold text-white">{category === "psf_dissatisfied" ? "All" : "Filter"}</span>
          </button>
        )}


        {/* Category thumbnails — click to open that data */}
        <section>
          <h2 className="mb-2 text-sm font-bold text-[#0F3D7A]">Pending by Category <span className="text-[11px] font-normal text-slate-500">— tap a card to open</span></h2>
          {loadingMeta ? (
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-5">{[1,2,3,4,5].map(i=><Skeleton key={i} className="h-28" />)}</div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-5">
              {aggregates.categories.map((cat) => {
                const isActive = category === cat.key;
                return (
                  <button key={cat.key} type="button"
                    onClick={() => { setCategory(isActive ? "ALL" : cat.key); setPage(1); document.getElementById("task-list")?.scrollIntoView({ behavior: "smooth" }); }}
                    className={`rounded-2xl border p-4 text-left shadow-sm transition active:scale-[.98] ${isActive ? "border-[#0F3D7A] bg-[#0F3D7A] text-white" : "border-slate-200 bg-white hover:border-[#0F3D7A]"}`}>
                    <p className={`text-[11px] font-bold uppercase tracking-wide ${isActive ? "text-blue-100" : "text-slate-500"}`}>{cat.label}</p>
                    <p className={`mt-1 text-4xl font-extrabold ${isActive ? "text-white" : cat.key === "psf_dissatisfied" ? "text-[#C8102E]" : "text-[#0F3D7A]"}`}>{cat.pending}</p>
                    <p className={`mt-1 text-[11px] font-semibold ${isActive ? "text-blue-100" : "text-slate-500"}`}>
                      {cat.isZeroBill ? "Review only" : cat.overdue > 0 ? `${cat.overdue} overdue` : "On track"} · {isActive ? "Showing below" : "Tap to open →"}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="grid gap-4 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#0F3D7A]">Category breakdown</h2>
                <p className="text-[11px] text-slate-500">Tap to filter</p>
              </div>
              {category !== "ALL" && <button type="button" onClick={() => { setCategory("ALL"); setPage(1); }} className="text-xs font-semibold text-[#C8102E]">Clear</button>}
            </div>
            {loadingMeta ? (
              <div className="space-y-3"><Skeleton className="h-7" /><Skeleton className="h-7" /><Skeleton className="h-7" /><Skeleton className="h-7" /></div>
            ) : aggregates.categories.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No data in this phase.</p>
            ) : (
              <div className="space-y-3">
                {aggregates.categories.map((cat) => {
                  const pct = Math.max(4, Math.round(((cat.pending || cat.total) / maxCategoryCount) * 100));
                  const isActive = category === cat.key;
                  return (
                    <button key={cat.key} type="button" onClick={() => { setCategory(isActive ? "ALL" : cat.key); setPage(1); }}
                      className={`block w-full rounded-xl p-2 text-left transition ${isActive ? "bg-blue-50 ring-1 ring-[#0F3D7A]" : "hover:bg-slate-50"}`}>
                      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 font-semibold text-slate-800">
                          {cat.label}
                          {cat.isZeroBill && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">Review only</span>}
                        </span>
                        <span className="shrink-0 font-bold text-[#0F3D7A]">{cat.pending}p{!cat.isZeroBill && cat.overdue > 0 && <span className="ml-1 text-[#C8102E]">· {cat.overdue}od</span>}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: cat.key === "psf_dissatisfied" ? BRAND.red : cat.isZeroBill ? "#94A3B8" : BRAND.blue }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#0F3D7A]">User-wise workload & closure</h2>
                <p className="text-[11px] text-slate-500">SA, CCE, Appointment, Technicians</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => { setUserFilter(userFilter === "UNASSIGNED" ? "ALL" : "UNASSIGNED"); setPage(1); }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${userFilter === "UNASSIGNED" ? "bg-[#C8102E] text-white" : "bg-red-50 text-[#C8102E] hover:bg-red-100"}`}>Unassigned ({unassignedCount})</button>
                {userFilter !== "ALL" && (
                  <button type="button" onClick={() => { setUserFilter("ALL"); setPage(1); }} className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">All users</button>
                )}
              </div>
            </div>
            {unassignedCount > 0 && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs">
                <span className="font-semibold text-amber-900">{unassignedCount} tasks unassigned aahet</span>
                <div className="flex items-center gap-1.5">
                  <select value={bulkUserId} onChange={(e) => setBulkUserId(e.target.value)} className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs">
                    <option value="">User nivda...</option>
                    {profiles.map((p) => <option key={p.id} value={p.id}>{p.name || p.mobile} ({p.role || "staff"})</option>)}
                  </select>
                  <button type="button" disabled={!bulkUserId || bulkAssigning} onClick={handleBulkAssignUnassigned} className="rounded-lg bg-[#0F3D7A] px-3 py-1 font-semibold text-white disabled:opacity-40">
                    {bulkAssigning ? "Assigning..." : "Bulk Assign"}
                  </button>
                </div>
              </div>
            )}
            {loadingMeta ? (
              <div className="space-y-2.5"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
            ) : (
              <div className="divide-y divide-slate-100">
                {aggregates.userStats.map((u) => {
                  const pct = u.total ? Math.round((u.done / u.total) * 100) : 0;
                  const isSelected = userFilter === u.id;
                  const isLagging = u.overdue >= 10 || (u.total >= 10 && pct < 25);
                  return (
                    <button key={u.id} type="button" onClick={() => { setUserFilter(isSelected ? "ALL" : u.id); setPage(1); }}
                      className={`block w-full py-2.5 text-left transition ${isSelected ? "rounded-xl bg-blue-50/90 px-2.5 ring-1 ring-[#0F3D7A]" : "hover:bg-slate-50/80"}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{u.name}</span>
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">{u.role}</span>
                          {isLagging && <span className="rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-[#C8102E]">Behind</span>}
                        </div>
                        <div className="flex items-center gap-2.5 font-semibold">
                          <span className="text-[#0F3D7A]">Pending {u.pending}</span>
                          <span className="text-[#C8102E]">Overdue {u.overdue}</span>
                          {u.dsPending > 0 && <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] text-white">DS {u.dsPending}</span>}
                          <span className="text-emerald-700">Done {u.done}/{u.total} ({pct}%)</span>
                        </div>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: isLagging ? BRAND.red : BRAND.blue }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <section id="task-list" className="rounded-2xl border border-slate-200 bg-white shadow-sm scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-[#0F3D7A]">Follow-up tasks ({totalCount})</h2>
              <p className="text-[11px] text-slate-500">Overdue priority · Click/tap card to expand Call, WhatsApp, Status & Remark</p>
            </div>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">Page {page} / {totalPages}</span>
          </div>
          {loadingList ? (
            <div className="grid gap-3 p-4 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => <Skeleton key={idx} className="h-24" />)}
            </div>
          ) : tasks.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">Ya filters sathi kontahi task sapadla nahi.</div>
          ) : (
            <div className="grid gap-2.5 p-3 md:grid-cols-2 md:p-4 lg:grid-cols-3">
              {tasks.map((task) => {
                const isExpanded = expandedTaskId === task.id;
                const isZeroBill = task.category === "zero_bill";
                const overdueDays = Number(task.overdue_days || 0);
                const assignedLabel = task.assigned_to ? profileMap[task.assigned_to]?.displayName || "Assigned" : "Unassigned";
                if (isExpanded) {
                  return (
                    <div key={task.id} className="rounded-xl border-2 border-[#0F3D7A] bg-white p-2 md:col-span-2 lg:col-span-3">
                      <div className="mb-2 flex items-center justify-between px-1">
                        <span className="text-xs font-bold text-[#0F3D7A]">{task.customer_name} · {task.regn_no} · JC {task.jc_no}</span>
                        <button type="button" onClick={() => setExpandedTaskId(null)} className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200">Collapse</button>
                      </div>
                      <TaskCard task={task} profiles={profiles} onReassign={handleReassign} onSaved={handleTaskSaved} />
                    </div>
                  );
                }
                return (
                  <button key={task.id} type="button" onClick={() => setExpandedTaskId(task.id)}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-left transition hover:border-[#0F3D7A] hover:bg-white">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">{task.customer_name || "Customer"}</p>
                          <p className="text-[11px] font-medium text-slate-600">{task.regn_no || "-"} · {task.model_group || task.model_raw || "TVS"} · JC {task.jc_no || "-"}</p>
                        </div>
                        {isZeroBill ? (
                          <span className="shrink-0 rounded-md bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">Review only</span>
                        ) : overdueDays > 0 ? (
                          <span className="shrink-0 rounded-md bg-red-100 px-2 py-0.5 text-[10px] font-bold text-[#C8102E]">{overdueDays}d overdue</span>
                        ) : (
                          <span className="shrink-0 rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-[#0F3D7A]">On track</span>
                        )}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded-md bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200">{getCategoryLabel(task.category)}</span>
                        <span className="rounded-md bg-white px-2 py-0.5 font-medium text-slate-600 ring-1 ring-slate-200">{task.status}</span>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between border-t border-slate-200/70 pt-2 text-[11px] text-slate-500">
                      <span className="truncate">Owner: {assignedLabel}</span>
                      <span className="font-semibold text-[#0F3D7A]">Expand</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs">
            <button type="button" disabled={page <= 1 || loadingList} onClick={() => setPage((p) => Math.max(1, p - 1))} className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 font-semibold text-slate-700 disabled:opacity-40">Prev</button>
            <span className="text-slate-600">Showing {tasks.length} of {totalCount} (15 / page)</span>
            <button type="button" disabled={page >= totalPages || loadingList} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 font-semibold text-slate-700 disabled:opacity-40">Next</button>
          </div>
        </section>
      </div>
    </div>
  );
}
