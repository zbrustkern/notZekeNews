"use client";

import React, { useEffect, useState } from "react";
import { RotateCw } from "lucide-react";
import { NewsAccount } from "@/components/NewsAccount";
import { Header } from "@/components/Header";
import { StoryRow } from "@/components/StoryRow";
import { AddLinkModal } from "@/components/AddLinkModal";
import { PreferencesModal } from "@/components/PreferencesModal";
import { Story } from "@/lib/domain/types";
import { formatTimeAgo } from "@/lib/format";

export default function FeedPage({ pilot = false }: { pilot?: boolean }) {
  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshToast, setRefreshToast] = useState<string | null>(null);
  const [lastCollectedAt, setLastCollectedAt] = useState<string>("");
  const [isAddLinkOpen, setIsAddLinkOpen] = useState(false);
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);

  const fetchFeed = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/feed");
      if (pilot && res.status === 401) return location.replace("/");
      const data = await res.json();
      if (data.stories) {
        setStories(data.stories);
        setLastCollectedAt(data.lastCollectedAt);
      }
    } catch (err) {
      console.error("Failed to load feed", err);
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setRefreshToast(null);
    try {
      const res = await fetch("/api/feed/refresh", { method: "POST" });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data.success) {
        const summary =
          data.newStoriesCreated > 0
            ? `Refreshed · ${data.newStoriesCreated} new stories found`
            : `Up to date · Checked ${data.sourcesPolled} feeds`;
        setRefreshToast(summary);
        setTimeout(() => setRefreshToast(null), 5000);
      }
      await fetchFeed();
    } catch (err) {
      console.error("Refresh failed:", err);
      setRefreshToast("Checking feed updates...");
      setTimeout(() => setRefreshToast(null), 4000);
      await fetchFeed();
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchFeed();
  }, []);

  const handleFeedback = async (storyId: string, feedbackType: string, reason?: string) => {
    try {
      await fetch(`/api/stories/${storyId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedbackType, reason }),
      });
    } catch (err) {
      console.error("Failed to record feedback:", err);
    }
  };

  const handleSteer = async (targetType: "topic" | "source", name: string, tier: any) => {
    try {
      await fetch("/api/steer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetType, name, tier }),
      });
      fetchFeed();
    } catch (err) {
      console.error("Failed to steer:", err);
    }
  };

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="min-h-screen bg-[#F7F5EF] text-[#182B33]">
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-10 sm:py-12">
        {/* Masthead */}
        {pilot && <NewsAccount />}
        <Header
          pilot={pilot}
          onOpenAddLink={() => setIsAddLinkOpen(true)}
          onOpenPreferences={() => setIsPreferencesOpen(true)}
        />

        {/* Feed Header */}
        <div className="mb-3 sm:mb-6">
          <div className="text-[11px] sm:text-xs tracking-wider text-[#7A8E97] uppercase font-semibold font-sans mb-1">
            <span suppressHydrationWarning>{todayLabel}</span>
          </div>

          <div className="flex items-baseline justify-between gap-3 flex-wrap">
            <h2 className="text-[28px] sm:text-4xl font-serif font-bold text-[#182B33] tracking-tight leading-tight">
              For you
            </h2>

            <div className="flex items-center gap-3">
              {lastCollectedAt && (
                <div className="flex items-center gap-1.5 text-xs text-[#5D717B] font-sans whitespace-nowrap">
                  <span className="w-2 h-2 rounded-full bg-[#2E8B57]" aria-hidden="true" />
                  <span suppressHydrationWarning>Updated {formatTimeAgo(lastCollectedAt)}</span>
                </div>
              )}

              {!pilot && <button
                onClick={handleRefresh}
                disabled={isRefreshing}
                title="Check feeds for new stories"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#21665D] hover:text-[#184F47] hover:bg-[#EAE4D7] rounded-md transition-colors disabled:opacity-50 cursor-pointer"
              >
                <RotateCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-[#21665D]" : ""}`} />
                <span>{isRefreshing ? "Checking feeds..." : "Refresh"}</span>
              </button>}
            </div>
          </div>

          {refreshToast && (
            <div className="mt-2 text-xs text-[#21665D] bg-[#EDF2EB] border border-[#C5DCD8] px-3 py-1.5 rounded inline-flex items-center gap-1.5 shadow-2xs">
              <span>✓</span>
              <span>{refreshToast}</span>
            </div>
          )}
        </div>

        {/* Stories Feed */}
        {loading ? (
          <div className="py-20 text-center text-[#5D717B] font-sans">
            <div className="animate-spin w-6 h-6 border-2 border-[#21665D] border-t-transparent rounded-full mx-auto mb-3" />
            <p className="text-sm">Loading your personal briefing...</p>
          </div>
        ) : stories.length === 0 ? (
          <div className="py-20 text-center text-[#5D717B] font-sans border-t border-[#E2DDD1]">
            <p className="text-base font-serif mb-2">No stories found</p>
            <p className="text-xs">{pilot ? "Try adjusting your topic preferences." : "Add a link or configure feeds in preferences to get started."}</p>
          </div>
        ) : (
          <div className="border-t border-[#182B33]">
            {stories.map((story, index) => (
              <StoryRow
                key={story.id}
                story={story}
                isFirst={index === 0}
                onFeedback={handleFeedback}
                onSteer={handleSteer}
              />
            ))}
          </div>
        )}
      </main>

      {/* Modals */}
      <AddLinkModal
        isOpen={isAddLinkOpen}
        onClose={() => setIsAddLinkOpen(false)}
        onSuccess={fetchFeed}
      />

      <PreferencesModal
        pilot={pilot}
        isOpen={isPreferencesOpen}
        onClose={() => setIsPreferencesOpen(false)}
        onUpdated={fetchFeed}
      />
    </div>
  );
}
