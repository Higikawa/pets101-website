"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

interface AdminQuestion {
  id: string;
  prompt: string;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
}

interface AdminOption {
  id: string;
  question_id: string;
  label: string;
  option_key: string;
  sort_order: number;
  is_active: boolean;
}

interface AdminComboItem {
  id: string;
  product_id: string;
  product_code: string;
  sort_order: number;
  name: string;
  price: number;
  in_stock: boolean;
}

interface AdminCombination {
  id: string;
  combination_key: string;
  answers: Record<string, string>;
  version: number;
  is_active: boolean;
  updated_at: string;
  items: {
    high: AdminComboItem[];
    mid: AdminComboItem[];
    low: AdminComboItem[];
  };
}

type RecSubTab = "questions" | "choices" | "combinations";
type TierKey = "high" | "mid" | "low";

const TIER_META: { key: TierKey; label: string; badge: string; desc: string }[] = [
  {
    key: "high",
    label: "High Tier",
    badge: "Premium",
    desc: "Top-tier picks — enter private product code(s) only",
  },
  {
    key: "mid",
    label: "Mid Tier",
    badge: "Balanced",
    desc: "Balanced value picks — enter private product code(s) only",
  },
  {
    key: "low",
    label: "Low Budget",
    badge: "Everyday",
    desc: "Everyday budget picks — enter private product code(s) only",
  },
];

export default function RecommendationsManagerPanel({
  on2faCheck,
}: {
  on2faCheck: (status: number, msg?: string | null) => void;
}) {
  const [subTab, setSubTab] = useState<RecSubTab>("questions");
  const [loading, setLoading] = useState(true);
  const [schemaReady, setSchemaReady] = useState(true);
  const [questions, setQuestions] = useState<AdminQuestion[]>([]);
  const [options, setOptions] = useState<AdminOption[]>([]);
  const [combinations, setCombinations] = useState<AdminCombination[]>([]);
  const [availableCodesCount, setAvailableCodesCount] = useState(0);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Questions state
  const [newQuestionPrompt, setNewQuestionPrompt] = useState("");
  const [savingQuestion, setSavingQuestion] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editQuestionPrompt, setEditQuestionPrompt] = useState("");
  const [confirmDeleteQId, setConfirmDeleteQId] = useState<string | null>(null);

  // Choices state
  const [selectedChoiceQuestionId, setSelectedChoiceQuestionId] = useState("");
  const [newOptionLabel, setNewOptionLabel] = useState("");
  const [savingOption, setSavingOption] = useState(false);
  const [editingOptionId, setEditingOptionId] = useState<string | null>(null);
  const [editOptionLabel, setEditOptionLabel] = useState("");
  const [confirmDeleteOptId, setConfirmDeleteOptId] = useState<string | null>(null);

  // Combinations state
  const [editingComboId, setEditingComboId] = useState<string | null>(null);
  const [comboAnswers, setComboAnswers] = useState<Record<string, string>>({});
  const [comboCodes, setComboCodes] = useState<Record<TierKey, string[]>>({
    high: [""],
    mid: [""],
    low: [""],
  });
  const [invalidCodeSet, setInvalidCodeSet] = useState<Set<string>>(new Set());
  const [savingCombo, setSavingCombo] = useState(false);
  const [confirmDeleteComboId, setConfirmDeleteComboId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/recommendations");
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        schemaReady?: boolean;
        questions?: AdminQuestion[];
        options?: AdminOption[];
        combinations?: AdminCombination[];
        availableCodesCount?: number;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok) {
        on2faCheck(res.status, data?.error);
        setNotice({
          type: "error",
          text: data?.error || "Could not load recommendations config.",
        });
        return;
      }

      setSchemaReady(data.schemaReady !== false);
      const qList = data.questions ?? [];
      setQuestions(qList);
      setOptions(data.options ?? []);
      setCombinations(data.combinations ?? []);
      setAvailableCodesCount(data.availableCodesCount ?? 0);
      setSelectedChoiceQuestionId((prev) =>
        prev && qList.some((q) => q.id === prev) ? prev : (qList[0]?.id ?? "")
      );
    } catch {
      setNotice({
        type: "error",
        text: "Network error loading recommendations config.",
      });
    } finally {
      setLoading(false);
    }
  }, [on2faCheck]);

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      try {
        const res = await fetch("/api/admin/recommendations");
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          schemaReady?: boolean;
          questions?: AdminQuestion[];
          options?: AdminOption[];
          combinations?: AdminCombination[];
          availableCodesCount?: number;
          error?: string;
        } | null;

        if (cancelled) return;
        if (!res.ok || !data?.ok) {
          on2faCheck(res.status, data?.error);
          setNotice({
            type: "error",
            text: data?.error || "Could not load recommendations config.",
          });
          return;
        }

        setSchemaReady(data.schemaReady !== false);
        const qList = data.questions ?? [];
        setQuestions(qList);
        setOptions(data.options ?? []);
        setCombinations(data.combinations ?? []);
        setAvailableCodesCount(data.availableCodesCount ?? 0);
        setSelectedChoiceQuestionId((prev) =>
          prev && qList.some((q) => q.id === prev) ? prev : (qList[0]?.id ?? "")
        );
      } catch {
        if (!cancelled) {
          setNotice({
            type: "error",
            text: "Network error loading recommendations config.",
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void fetchInitial();
    return () => {
      cancelled = true;
    };
  }, [on2faCheck]);

  const sortedQuestions = useMemo(
    () =>
      [...questions].sort(
        (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)
      ),
    [questions]
  );

  const activeQuestions = useMemo(
    () => sortedQuestions.filter((q) => q.is_active),
    [sortedQuestions]
  );

  const optionsByQuestionId = useMemo(() => {
    const map = new Map<string, AdminOption[]>();
    for (const opt of options) {
      const list = map.get(opt.question_id) ?? [];
      list.push(opt);
      map.set(opt.question_id, list);
    }
    for (const [, list] of map.entries()) {
      list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    }
    return map;
  }, [options]);

  const optionLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of options) map.set(opt.id, opt.label);
    return map;
  }, [options]);

  const handleAddQuestion = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newQuestionPrompt.trim();
    if (trimmed.length < 3) return;
    setSavingQuestion(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/recommendations/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: trimmed }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        on2faCheck(res.status, data?.error);
        setNotice({ type: "error", text: data?.error || "Failed adding question." });
        return;
      }
      setNewQuestionPrompt("");
      await loadAll();
      setNotice({ type: "success", text: "Question added." });
    } finally {
      setSavingQuestion(false);
    }
  };

  const handleUpdateQuestion = async (
    q: AdminQuestion,
    updates: Partial<{ prompt: string; is_active: boolean }>
  ) => {
    setNotice(null);
    const res = await fetch(
      `/api/admin/recommendations/questions/${encodeURIComponent(q.id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      on2faCheck(res.status, data?.error);
      setNotice({ type: "error", text: data?.error || "Failed updating question." });
      return;
    }
    setEditingQuestionId(null);
    await loadAll();
  };

  const handleDeleteQuestion = async (id: string) => {
    setNotice(null);
    const res = await fetch(
      `/api/admin/recommendations/questions/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      on2faCheck(res.status, data?.error);
      setNotice({ type: "error", text: data?.error || "Failed deleting question." });
      return;
    }
    setConfirmDeleteQId(null);
    await loadAll();
    setNotice({ type: "success", text: "Question deleted." });
  };

  const handleMoveQuestion = async (idx: number, dir: "up" | "down") => {
    const target = dir === "up" ? idx - 1 : idx + 1;
    if (target < 0 || target >= sortedQuestions.length) return;
    const copy = [...sortedQuestions];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    const res = await fetch("/api/admin/recommendations/questions/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds: copy.map((q) => q.id) }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      on2faCheck(res.status, data?.error);
      setNotice({ type: "error", text: data?.error || "Could not reorder." });
      return;
    }
    await loadAll();
  };

  const handleAddOption = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedChoiceQuestionId || !newOptionLabel.trim()) return;
    setSavingOption(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/recommendations/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question_id: selectedChoiceQuestionId,
          label: newOptionLabel.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        on2faCheck(res.status, data?.error);
        setNotice({ type: "error", text: data?.error || "Failed adding choice." });
        return;
      }
      setNewOptionLabel("");
      await loadAll();
      setNotice({ type: "success", text: "Choice added." });
    } finally {
      setSavingOption(false);
    }
  };

  const handleUpdateOption = async (
    opt: AdminOption,
    updates: Partial<{ label: string; is_active: boolean }>
  ) => {
    setNotice(null);
    const res = await fetch(
      `/api/admin/recommendations/options/${encodeURIComponent(opt.id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      on2faCheck(res.status, data?.error);
      setNotice({ type: "error", text: data?.error || "Failed updating choice." });
      return;
    }
    setEditingOptionId(null);
    await loadAll();
  };

  const handleDeleteOption = async (id: string) => {
    const res = await fetch(
      `/api/admin/recommendations/options/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      on2faCheck(res.status, data?.error);
      setNotice({ type: "error", text: data?.error || "Failed deleting choice." });
      return;
    }
    setConfirmDeleteOptId(null);
    await loadAll();
    setNotice({ type: "success", text: "Choice deleted." });
  };

  const handleMoveOption = async (
    questionId: string,
    idx: number,
    dir: "up" | "down"
  ) => {
    const list = optionsByQuestionId.get(questionId) ?? [];
    const target = dir === "up" ? idx - 1 : idx + 1;
    if (target < 0 || target >= list.length) return;
    const copy = [...list];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    const res = await fetch("/api/admin/recommendations/options/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        questionId,
        orderedIds: copy.map((o) => o.id),
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      on2faCheck(res.status, data?.error);
      return;
    }
    await loadAll();
  };

  const resetComboForm = () => {
    setEditingComboId(null);
    setComboAnswers({});
    setComboCodes({ high: [""], mid: [""], low: [""] });
    setInvalidCodeSet(new Set());
  };

  const startEditCombo = (combo: AdminCombination) => {
    setEditingComboId(combo.id);
    setComboAnswers({ ...combo.answers });
    setComboCodes({
      high:
        combo.items.high.length > 0
          ? combo.items.high.map((i) => i.product_code)
          : [""],
      mid:
        combo.items.mid.length > 0
          ? combo.items.mid.map((i) => i.product_code)
          : [""],
      low:
        combo.items.low.length > 0
          ? combo.items.low.map((i) => i.product_code)
          : [""],
    });
    setInvalidCodeSet(new Set());
    setNotice(null);
  };

  const updateTierCode = (tier: TierKey, idx: number, value: string) => {
    setComboCodes((prev) => ({
      ...prev,
      [tier]: prev[tier].map((c, i) => (i === idx ? value : c)),
    }));
    setInvalidCodeSet((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set(prev);
      next.delete(`${tier}:${idx}`);
      return next;
    });
  };

  const moveTierCode = (tier: TierKey, idx: number, dir: "up" | "down") => {
    setComboCodes((prev) => {
      const list = [...prev[tier]];
      const target = dir === "up" ? idx - 1 : idx + 1;
      if (target < 0 || target >= list.length) return prev;
      const [moved] = list.splice(idx, 1);
      list.splice(target, 0, moved);
      return { ...prev, [tier]: list };
    });
  };

  const handleSaveCombination = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setInvalidCodeSet(new Set());

    const unanswered = activeQuestions.filter((q) => !comboAnswers[q.id]);
    if (unanswered.length > 0) {
      setNotice({
        type: "error",
        text: "Select a choice for every active question before saving this combination.",
      });
      return;
    }

    const cleanItems = {
      high: comboCodes.high.map((c) => c.trim()).filter(Boolean),
      mid: comboCodes.mid.map((c) => c.trim()).filter(Boolean),
      low: comboCodes.low.map((c) => c.trim()).filter(Boolean),
    };

    if (
      cleanItems.high.length === 0 &&
      cleanItems.mid.length === 0 &&
      cleanItems.low.length === 0
    ) {
      setNotice({
        type: "error",
        text: "Add at least one valid product code across High, Mid, or Low tier.",
      });
      return;
    }

    setSavingCombo(true);
    try {
      const url = editingComboId
        ? `/api/admin/recommendations/combinations/${encodeURIComponent(editingComboId)}`
        : "/api/admin/recommendations/combinations";
      const res = await fetch(url, {
        method: editingComboId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          answers: comboAnswers,
          items: cleanItems,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        versionBumped?: boolean;
        invalidCodes?: { tier: TierKey; code: string }[];
      } | null;

      if (!res.ok) {
        on2faCheck(res.status, data?.error);
        if (Array.isArray(data?.invalidCodes) && data.invalidCodes.length > 0) {
          const flagged = new Set<string>();
          for (const bad of data.invalidCodes) {
            comboCodes[bad.tier].forEach((val, idx) => {
              if (val.trim().toLowerCase() === bad.code.toLowerCase()) {
                flagged.add(`${bad.tier}:${idx}`);
              }
            });
          }
          setInvalidCodeSet(flagged);
        }
        setNotice({
          type: "error",
          text: data?.error || "Could not save recommendation rule.",
        });
        return;
      }

      resetComboForm();
      await loadAll();
      setNotice({
        type: "success",
        text: editingComboId
          ? data?.versionBumped
            ? "Combination updated — version incremented so saved pets will see an update prompt."
            : "Combination saved."
          : "New recommendation combination created.",
      });
    } finally {
      setSavingCombo(false);
    }
  };

  const handleDeleteCombo = async (id: string) => {
    const res = await fetch(
      `/api/admin/recommendations/combinations/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      on2faCheck(res.status, data?.error);
      setNotice({ type: "error", text: data?.error || "Failed deleting rule." });
      return;
    }
    setConfirmDeleteComboId(null);
    if (editingComboId === id) resetComboForm();
    await loadAll();
    setNotice({ type: "success", text: "Combination deleted." });
  };

  if (loading) {
    return (
      <div className="mt-6 flex items-center justify-center gap-2 rounded-4xl border border-warm-border bg-surface py-16 text-sm text-stone-ink">
        <Loader2 className="h-4 w-4 animate-spin text-forest" />
        Loading recommendation builder...
      </div>
    );
  }

  if (!schemaReady) {
    return (
      <div className="mt-6 rounded-4xl border border-amber-500/35 bg-amber-500/10 p-6 text-sm text-amber-900">
        <p className="font-semibold">Migration required before using Set Recommendations</p>
        <p className="mt-1 text-xs">
          Please approve and run{" "}
          <code className="font-mono font-semibold">
            supabase/migrations/20270101_dynamic_recommendations.sql
          </code>{" "}
          to enable dynamic questions, choices, combinations, and pet update consent.
        </p>
      </div>
    );
  }

  const activeChoiceOptions =
    optionsByQuestionId.get(selectedChoiceQuestionId) ?? [];

  return (
    <section className="mt-6 space-y-5">
      <div className="rounded-4xl border border-warm-border bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-3 border-b border-warm-border/75 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-bronze">
              <Sparkles className="h-3.5 w-3.5 text-terracotta" />
              Dynamic Quiz &amp; Product-Code Rules
            </p>
            <h2 className="mt-0.5 font-serif text-2xl font-semibold text-ink">
              Recommendations
            </h2>
            <p className="mt-1 text-xs tabular-nums text-stone-ink">
              {questions.length}{" "}
              {questions.length === 1 ? "question" : "questions"} ·{" "}
              {options.length} {options.length === 1 ? "choice" : "choices"} ·{" "}
              {combinations.length}{" "}
              {combinations.length === 1 ? "rule" : "rules"} ·{" "}
              {availableCodesCount} product codes
            </p>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-1 border-b border-transparent sm:-mb-4">
            {(
              [
                { key: "questions", label: `Questions (${questions.length})` },
                { key: "choices", label: `Choices (${options.length})` },
                {
                  key: "combinations",
                  label: `Combinations (${combinations.length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setSubTab(tab.key);
                  setNotice(null);
                }}
                className={`-mb-px whitespace-nowrap border-b-2 pb-2.5 text-xs font-semibold transition sm:pb-4 sm:text-sm ${
                  subTab === tab.key
                    ? "border-forest text-forest"
                    : "border-transparent text-stone-ink hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {notice && (
          <div
            role="status"
            className={`mt-4 flex items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs font-medium ${
              notice.type === "success"
                ? "border-forest/30 bg-forest/10 text-forest"
                : "border-terracotta/40 bg-terracotta/10 text-terracotta"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {notice.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              {notice.text}
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="rounded-full p-0.5 hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* SUB-TAB 1: SET QUESTIONS */}
        {subTab === "questions" && (
          <div className="mt-5 space-y-4">
            <form
              onSubmit={handleAddQuestion}
              className="flex flex-col gap-2.5 rounded-3xl border border-warm-border/80 bg-canvas/75 p-4 sm:flex-row"
            >
              <input
                type="text"
                required
                minLength={3}
                value={newQuestionPrompt}
                onChange={(e) => setNewQuestionPrompt(e.target.value)}
                placeholder="e.g., Who are you shopping for today?"
                className="flex-1 rounded-2xl border border-warm-border bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingQuestion}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-forest px-5 py-2.5 text-xs font-semibold text-white hover:bg-forest-dark disabled:opacity-60"
              >
                {savingQuestion ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Add Question
              </button>
            </form>

            {sortedQuestions.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-warm-border bg-canvas/50 py-10 text-center text-xs text-stone-ink">
                No recommendation questions yet. Add your first question above.
              </div>
            ) : (
              <div className="space-y-2.5">
                {sortedQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-warm-border bg-canvas/65 px-4 py-3"
                  >
                    {editingQuestionId === q.id ? (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          value={editQuestionPrompt}
                          onChange={(e) => setEditQuestionPrompt(e.target.value)}
                          className="flex-1 rounded-xl border border-warm-border bg-surface px-3 py-1.5 text-sm text-ink focus:border-forest focus:outline-none"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateQuestion(q, {
                                prompt: editQuestionPrompt.trim(),
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-full bg-forest px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            <Check className="h-3 w-3" /> Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingQuestionId(null)}
                            className="rounded-full border border-warm-border bg-surface px-3 py-1.5 text-xs text-stone-ink"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full border border-bronze/25 bg-surface px-2 py-0.5 text-[10px] font-semibold text-bronze">
                              Q{idx + 1}
                            </span>
                            <span className="font-medium text-ink">
                              {q.prompt}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-stone-ink">
                            {(optionsByQuestionId.get(q.id) ?? []).length}{" "}
                            choice(s)
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <div className="inline-flex overflow-hidden rounded-full border border-warm-border bg-surface">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => void handleMoveQuestion(idx, "up")}
                              className="flex h-7 w-7 items-center justify-center hover:bg-muted-surface disabled:opacity-35"
                              aria-label="Move question up"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-px bg-warm-border" />
                            <button
                              type="button"
                              disabled={idx === sortedQuestions.length - 1}
                              onClick={() => void handleMoveQuestion(idx, "down")}
                              className="flex h-7 w-7 items-center justify-center hover:bg-muted-surface disabled:opacity-35"
                              aria-label="Move question down"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateQuestion(q, {
                                is_active: !q.is_active,
                              })
                            }
                            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                              q.is_active
                                ? "border-forest/30 bg-forest/10 text-forest"
                                : "border-warm-border bg-muted-surface text-stone-ink"
                            }`}
                          >
                            {q.is_active ? "Active" : "Hidden"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQuestionId(q.id);
                              setEditQuestionPrompt(q.prompt);
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-surface px-3 py-1 text-xs font-medium text-ink"
                          >
                            <Pencil className="h-3 w-3 text-bronze" /> Edit
                          </button>
                          {confirmDeleteQId === q.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDeleteQuestion(q.id)}
                                className="rounded-full bg-terracotta px-2.5 py-1 text-[11px] font-semibold text-white"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteQId(null)}
                                className="rounded-full border border-warm-border px-2 py-1 text-[11px]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteQId(q.id)}
                              className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 bg-terracotta/5 px-3 py-1 text-xs font-medium text-terracotta"
                            >
                              <Trash2 className="h-3 w-3" /> Delete
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 2: SET CHOICES */}
        {subTab === "choices" && (
          <div className="mt-5 space-y-4">
            {sortedQuestions.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-warm-border bg-canvas/50 py-10 text-center text-xs text-stone-ink">
                Add at least one question under <strong>Set Questions</strong>{" "}
                first.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Select Question:
                  </label>
                  <select
                    value={selectedChoiceQuestionId}
                    onChange={(e) => setSelectedChoiceQuestionId(e.target.value)}
                    className="rounded-2xl border border-warm-border bg-canvas px-4 py-2 text-sm font-medium text-ink focus:border-forest focus:outline-none"
                  >
                    {sortedQuestions.map((q, idx) => (
                      <option key={q.id} value={q.id}>
                        Q{idx + 1}: {q.prompt}
                      </option>
                    ))}
                  </select>
                </div>

                <form
                  onSubmit={handleAddOption}
                  className="flex flex-col gap-2.5 rounded-3xl border border-warm-border/80 bg-canvas/75 p-4 sm:flex-row"
                >
                  <input
                    type="text"
                    required
                    value={newOptionLabel}
                    onChange={(e) => setNewOptionLabel(e.target.value)}
                    placeholder="e.g., Puppy (Under 1 year)"
                    className="flex-1 rounded-2xl border border-warm-border bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingOption}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-forest px-5 py-2.5 text-xs font-semibold text-white hover:bg-forest-dark disabled:opacity-60"
                  >
                    {savingOption ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Add Choice
                  </button>
                </form>

                {activeChoiceOptions.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-warm-border bg-canvas/50 py-8 text-center text-xs text-stone-ink">
                    No choices yet for this question.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeChoiceOptions.map((opt, idx) => (
                      <div
                        key={opt.id}
                        className="rounded-2xl border border-warm-border bg-canvas/65 px-4 py-3"
                      >
                        {editingOptionId === opt.id ? (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <input
                              type="text"
                              value={editOptionLabel}
                              onChange={(e) => setEditOptionLabel(e.target.value)}
                              className="flex-1 rounded-xl border border-warm-border bg-surface px-3 py-1.5 text-sm text-ink focus:border-forest focus:outline-none"
                            />
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleUpdateOption(opt, {
                                    label: editOptionLabel.trim(),
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-full bg-forest px-3 py-1.5 text-xs font-semibold text-white"
                              >
                                <Check className="h-3 w-3" /> Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingOptionId(null)}
                                className="rounded-full border border-warm-border bg-surface px-3 py-1.5 text-xs text-stone-ink"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <span className="font-medium text-ink">
                                {opt.label}
                              </span>
                              <span className="ml-2 rounded-full border border-warm-border bg-surface px-2 py-0.5 font-mono text-[10px] text-stone-ink">
                                {opt.option_key}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <div className="inline-flex overflow-hidden rounded-full border border-warm-border bg-surface">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() =>
                                    void handleMoveOption(
                                      opt.question_id,
                                      idx,
                                      "up"
                                    )
                                  }
                                  className="flex h-7 w-7 items-center justify-center hover:bg-muted-surface disabled:opacity-35"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <span className="w-px bg-warm-border" />
                                <button
                                  type="button"
                                  disabled={idx === activeChoiceOptions.length - 1}
                                  onClick={() =>
                                    void handleMoveOption(
                                      opt.question_id,
                                      idx,
                                      "down"
                                    )
                                  }
                                  className="flex h-7 w-7 items-center justify-center hover:bg-muted-surface disabled:opacity-35"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleUpdateOption(opt, {
                                    is_active: !opt.is_active,
                                  })
                                }
                                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                                  opt.is_active
                                    ? "border-forest/30 bg-forest/10 text-forest"
                                    : "border-warm-border bg-muted-surface text-stone-ink"
                                }`}
                              >
                                {opt.is_active ? "Active" : "Hidden"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingOptionId(opt.id);
                                  setEditOptionLabel(opt.label);
                                }}
                                className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-surface px-3 py-1 text-xs font-medium text-ink"
                              >
                                <Pencil className="h-3 w-3 text-bronze" /> Edit
                              </button>
                              {confirmDeleteOptId === opt.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteOption(opt.id)}
                                    className="rounded-full bg-terracotta px-2.5 py-1 text-[11px] font-semibold text-white"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteOptId(null)}
                                    className="rounded-full border border-warm-border px-2 py-1 text-[11px]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteOptId(opt.id)}
                                  className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 bg-terracotta/5 px-3 py-1 text-xs font-medium text-terracotta"
                                >
                                  <Trash2 className="h-3 w-3" /> Delete
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* SUB-TAB 3: SET COMBINATIONS */}
        {subTab === "combinations" && (
          <div className="mt-5 space-y-6">
            {activeQuestions.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-warm-border bg-canvas/50 py-10 text-center text-xs text-stone-ink">
                Add active questions and choices first before mapping product-code
                combinations.
              </div>
            ) : (
              <form
                onSubmit={handleSaveCombination}
                className="space-y-5 rounded-3xl border border-warm-border/80 bg-canvas/75 p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-forest">
                    {editingComboId
                      ? "Editing Existing Combination Rule"
                      : "Create Combination Rule"}
                  </p>
                  {editingComboId && (
                    <button
                      type="button"
                      onClick={resetComboForm}
                      className="rounded-full border border-warm-border bg-surface px-3 py-1 text-xs font-medium text-stone-ink"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                {/* Dynamic Answer Selectors (1 per active question) */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {activeQuestions.map((q, idx) => {
                    const qOpts = (optionsByQuestionId.get(q.id) ?? []).filter(
                      (o) => o.is_active
                    );
                    return (
                      <div key={q.id}>
                        <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-bronze">
                          Q{idx + 1}: {q.prompt}
                        </label>
                        <select
                          required
                          value={comboAnswers[q.id] ?? ""}
                          onChange={(e) =>
                            setComboAnswers((prev) => ({
                              ...prev,
                              [q.id]: e.target.value,
                            }))
                          }
                          className="mt-1 w-full rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-sm text-ink focus:border-forest focus:outline-none"
                        >
                          <option value="">-- Select choice --</option>
                          {qOpts.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>

                {/* 3 Tiers: Product Code(s) Only */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  {TIER_META.map((tier) => (
                    <div
                      key={tier.key}
                      className="rounded-2xl border border-warm-border bg-surface p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-serif text-lg font-semibold text-ink">
                          {tier.label}
                        </span>
                        <span className="rounded-full bg-muted-surface px-2.5 py-0.5 text-[10px] font-semibold text-bronze">
                          {tier.badge}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-stone-ink">
                        {tier.desc}
                      </p>

                      <div className="mt-3 space-y-2">
                        {comboCodes[tier.key].map((codeVal, idx) => {
                          const isInvalid = invalidCodeSet.has(
                            `${tier.key}:${idx}`
                          );
                          return (
                            <div
                              key={`${tier.key}-${idx}`}
                              className="flex items-center gap-1.5"
                            >
                              <input
                                type="text"
                                value={codeVal}
                                onChange={(e) =>
                                  updateTierCode(tier.key, idx, e.target.value)
                                }
                                placeholder="e.g., PNH-001"
                                className={`min-w-0 flex-1 rounded-xl border px-3 py-1.5 font-mono text-xs text-ink focus:outline-none ${
                                  isInvalid
                                    ? "border-terracotta bg-terracotta/8"
                                    : "border-warm-border bg-canvas focus:border-forest"
                                }`}
                              />
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() =>
                                  moveTierCode(tier.key, idx, "up")
                                }
                                aria-label="Move code up"
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-warm-border text-stone-ink hover:text-ink disabled:opacity-35"
                              >
                                <ArrowUp className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === comboCodes[tier.key].length - 1}
                                onClick={() =>
                                  moveTierCode(tier.key, idx, "down")
                                }
                                aria-label="Move code down"
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-warm-border text-stone-ink hover:text-ink disabled:opacity-35"
                              >
                                <ArrowDown className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setComboCodes((prev) => ({
                                    ...prev,
                                    [tier.key]:
                                      prev[tier.key].length <= 1
                                        ? [""]
                                        : prev[tier.key].filter(
                                            (_, i) => i !== idx
                                          ),
                                  }))
                                }
                                aria-label="Remove product code"
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-terracotta/30 text-terracotta hover:bg-terracotta/10"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setComboCodes((prev) => ({
                            ...prev,
                            [tier.key]: [...prev[tier.key], ""],
                          }))
                        }
                        className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded-full border border-dashed border-forest/40 bg-forest/5 py-1.5 text-xs font-semibold text-forest transition hover:bg-forest/10"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add more
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingCombo}
                    className="inline-flex items-center gap-2 rounded-full bg-forest px-6 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-forest-dark disabled:opacity-60"
                  >
                    {savingCombo && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    {editingComboId ? "Update Combination" : "Save Combination"}
                  </button>
                </div>
              </form>
            )}

            {/* Existing Combinations List */}
            <div className="space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-bronze">
                Saved Combination Rules ({combinations.length})
              </p>
              {combinations.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-warm-border bg-canvas/50 py-8 text-center text-xs text-stone-ink">
                  No combinations configured yet.
                </div>
              ) : (
                combinations.map((combo) => (
                  <div
                    key={combo.id}
                    className="rounded-2xl border border-warm-border bg-canvas/65 p-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-forest/10 px-2.5 py-0.5 text-[10px] font-semibold text-forest">
                            v{combo.version}
                          </span>
                          {Object.entries(combo.answers).map(([qid, oid]) => (
                            <span
                              key={`${combo.id}-${qid}`}
                              className="rounded-full border border-warm-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink"
                            >
                              {optionLabelById.get(oid) ?? "Removed choice"}
                            </span>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-3 text-[11px] text-stone-ink">
                          <span>
                            <strong className="text-ink">High:</strong>{" "}
                            {combo.items.high.length > 0
                              ? combo.items.high
                                  .map((i) => `${i.product_code} (${i.name})`)
                                  .join(", ")
                              : "—"}
                          </span>
                          <span>
                            <strong className="text-ink">Mid:</strong>{" "}
                            {combo.items.mid.length > 0
                              ? combo.items.mid
                                  .map((i) => `${i.product_code} (${i.name})`)
                                  .join(", ")
                              : "—"}
                          </span>
                          <span>
                            <strong className="text-ink">Low:</strong>{" "}
                            {combo.items.low.length > 0
                              ? combo.items.low
                                  .map((i) => `${i.product_code} (${i.name})`)
                                  .join(", ")
                              : "—"}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEditCombo(combo)}
                          className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-surface px-3 py-1.5 text-xs font-medium text-ink"
                        >
                          <Pencil className="h-3 w-3 text-bronze" /> Edit
                        </button>
                        {confirmDeleteComboId === combo.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeleteCombo(combo.id)}
                              className="rounded-full bg-terracotta px-2.5 py-1 text-[11px] font-semibold text-white"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteComboId(null)}
                              className="rounded-full border border-warm-border px-2 py-1 text-[11px]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteComboId(combo.id)}
                            className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 bg-terracotta/5 px-3 py-1.5 text-xs font-medium text-terracotta"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
