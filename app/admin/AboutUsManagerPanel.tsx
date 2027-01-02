"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Save,
  X,
} from "lucide-react";
import {
  DEFAULT_SITE_INFO_SECTIONS,
  SITE_INFO_ANCHOR_BY_KEY,
  type SiteInfoSection,
} from "@/lib/site-info";

export default function AboutUsManagerPanel({
  on2faCheck,
}: {
  on2faCheck: (status: number, msg?: string | null) => void;
}) {
  const [sections, setSections] = useState<SiteInfoSection[]>(
    DEFAULT_SITE_INFO_SECTIONS
  );
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadSections() {
      try {
        const res = await fetch("/api/admin/about");
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          sections?: SiteInfoSection[];
          error?: string;
        } | null;

        if (cancelled) return;
        if (!res.ok || !data?.ok || !Array.isArray(data.sections)) {
          on2faCheck(res.status, data?.error);
          setNotice({
            type: "error",
            text: data?.error || "Could not load About Us sections.",
          });
          return;
        }
        setSections(data.sections);
      } catch {
        if (!cancelled) {
          setNotice({
            type: "error",
            text: "Network error loading About Us sections.",
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadSections();
    return () => {
      cancelled = true;
    };
  }, [on2faCheck]);

  const updateSectionField = (
    key: string,
    patch: Partial<Pick<SiteInfoSection, "title" | "content" | "is_visible">>
  ) => {
    setSections((prev) =>
      prev.map((sec) => (sec.key === key ? { ...sec, ...patch } : sec))
    );
  };

  const persistSections = async (
    subset: SiteInfoSection[],
    targetKey: string | "all"
  ) => {
    setNotice(null);
    if (targetKey === "all") {
      setSavingAll(true);
    } else {
      setSavingKey(targetKey);
    }

    try {
      const res = await fetch("/api/admin/about", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sections: subset.map((s) => ({
            key: s.key,
            title: s.title,
            content: s.content,
            is_visible: s.is_visible,
          })),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        sections?: SiteInfoSection[];
        error?: string;
      } | null;

      if (!res.ok || !data?.ok) {
        on2faCheck(res.status, data?.error);
        setNotice({
          type: "error",
          text: data?.error || "Failed saving About Us changes.",
        });
        return;
      }

      if (Array.isArray(data.sections) && data.sections.length > 0) {
        const updatedMap = new Map(data.sections.map((r) => [r.key, r]));
        setSections((prev) => prev.map((s) => updatedMap.get(s.key) ?? s));
      }

      setNotice({
        type: "success",
        text:
          targetKey === "all"
            ? "All About Us sections saved and published to /about."
            : `"${subset[0]?.title || "Section"}" saved and updated on /about.`,
      });
    } catch {
      setNotice({
        type: "error",
        text: "Network error saving About Us changes.",
      });
    } finally {
      setSavingAll(false);
      setSavingKey(null);
    }
  };

  if (loading) {
    return (
      <div className="mt-6 flex items-center justify-center gap-2 rounded-4xl border border-warm-border bg-surface py-16 text-sm text-stone-ink">
        <Loader2 className="h-4 w-4 animate-spin text-forest" />
        Loading About Us editor...
      </div>
    );
  }

  return (
    <section className="mt-6 space-y-5">
      <div className="rounded-4xl border border-warm-border bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-3 border-b border-warm-border/75 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-bronze">
              <BookOpen className="h-3.5 w-3.5 text-terracotta" />
              About Page &amp; Legal Policies
            </p>
            <h2 className="mt-0.5 font-serif text-2xl font-semibold text-ink">
              About Us
            </h2>
            <p className="mt-1 text-xs text-stone-ink">
              Edit Our Story, Privacy Policy, Terms, Refund Policy, and Shipping
              Policy. Toggle each section on or off — all visible sections show
              together on{" "}
              <span className="font-mono text-forest">/about</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/about"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-warm-border bg-canvas px-4 py-2 text-xs font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Preview /about
            </Link>
            <button
              type="button"
              disabled={savingAll || savingKey !== null}
              onClick={() => void persistSections(sections, "all")}
              className="inline-flex items-center gap-1.5 rounded-full bg-forest px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-forest-dark disabled:opacity-60"
            >
              {savingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save All Changes
            </button>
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

        <div className="mt-5 space-y-4">
          {sections.map((section) => {
            const isSavingThis = savingKey === section.key;
            const anchor = SITE_INFO_ANCHOR_BY_KEY[section.key] ?? section.key;
            return (
              <div
                key={section.key}
                className={`rounded-3xl border p-4 transition sm:p-5 ${
                  section.is_visible
                    ? "border-warm-border bg-canvas/55"
                    : "border-dashed border-warm-border/90 bg-muted-surface/40"
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor={`about-title-${section.key}`}
                      className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-bronze"
                    >
                      Section Heading (#{anchor})
                    </label>
                    <input
                      id={`about-title-${section.key}`}
                      type="text"
                      value={section.title}
                      onChange={(e) =>
                        updateSectionField(section.key, {
                          title: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-warm-border bg-surface px-3.5 py-2 font-serif text-lg font-semibold text-ink focus:border-forest focus:outline-none"
                    />
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pt-4">
                    <button
                      type="button"
                      onClick={() =>
                        updateSectionField(section.key, {
                          is_visible: !section.is_visible,
                        })
                      }
                      aria-pressed={section.is_visible}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                        section.is_visible
                          ? "border-forest/30 bg-forest/12 text-forest hover:bg-forest/20"
                          : "border-warm-border bg-surface text-stone-ink hover:text-ink"
                      }`}
                    >
                      {section.is_visible ? (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Shown
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Hidden
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={savingAll || isSavingThis}
                      onClick={() => void persistSections([section], section.key)}
                      className="inline-flex items-center gap-1 rounded-full bg-bronze px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#49381F] disabled:opacity-60"
                    >
                      {isSavingThis ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Save
                    </button>
                  </div>
                </div>

                <textarea
                  rows={6}
                  aria-label={`${section.title} content`}
                  value={section.content}
                  onChange={(e) =>
                    updateSectionField(section.key, { content: e.target.value })
                  }
                  placeholder={`Type the text for ${section.title} here... (line breaks and blank lines are preserved)`}
                  className="mt-3 w-full resize-y rounded-2xl border border-warm-border bg-surface px-4 py-3 text-sm leading-relaxed text-ink placeholder:text-stone-ink/55 focus:border-forest focus:outline-none"
                />
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
