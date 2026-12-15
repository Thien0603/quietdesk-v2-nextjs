"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  FilePlus2,
  FileText,
  FolderOpen,
  LayoutGrid,
  List,
  Pin,
  Plus,
  Search,
  Tag as TagIcon,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type {
  FolderRecord,
  NoteRecord,
  ProfileRecord,
  TagRecord,
} from "@/types/notes";
import { createClient } from "@/lib/supabase/client";
import { asTypedSupabase } from "./typed-supabase";
import { normalizeVietnameseSearch } from "@/components/command-palette";
import {
  AppShell,
  type SidebarCounts,
  type WorkspaceFilter,
} from "@/components/layout";
import {
  Button,
  Dialog,
  DialogFooter,
  Input,
  TagChip,
  useToast,
} from "@/components/ui";
import { FolderManagerModal } from "./FolderManagerModal";
import { NoteCard } from "./NoteCard";
import { TagManagerModal } from "./TagManagerModal";

const VIEW_MODE_STORAGE_KEY = "tdtu-notes-view-mode";

export interface DashboardClientProps {
  initialNotes: NoteRecord[];
  initialFolders: FolderRecord[];
  initialTags: TagRecord[];
  profile: ProfileRecord | null;
  currentUserId: string;
  initialFilter?: WorkspaceFilter;
  autoCreate?: boolean;
}

function getFilterHeading(
  filter: WorkspaceFilter,
  folders: FolderRecord[],
  tags: TagRecord[],
): { title: string; subtitle: string } {
  switch (filter.type) {
    case "pinned":
      return {
        title: "Ghi chú đã ghim",
        subtitle: "Những ghi chú quan trọng luôn được đặt ở đầu bàn làm việc.",
      };
    case "shared":
      return {
        title: "Chia sẻ với tôi",
        subtitle: "Các ghi chú cộng tác được người khác mời tham gia.",
      };
    case "trash":
      return {
        title: "Thùng rác",
        subtitle:
          "Bạn có thể khôi phục ghi chú hoặc xóa vĩnh viễn khỏi hệ thống.",
      };
    case "folder": {
      const folder = folders.find((f) => f.id === filter.folderId);
      return {
        title: folder ? folder.name : "Thư mục",
        subtitle: "Tất cả ghi chú được sắp xếp trong thư mục này.",
      };
    }
    case "tag": {
      const tag = tags.find((t) => t.id === filter.tagId);
      return {
        title: tag ? `#${tag.name}` : "Nhãn",
        subtitle: "Các ghi chú được gắn nhãn này.",
      };
    }
    case "all":
    default:
      return {
        title: "Tất cả ghi chú",
        subtitle: "Không gian làm việc tĩnh lặng, đồng bộ thời gian thực.",
      };
  }
}

/**
 * Giao dien Dashboard quan ly ghi chu, thu muc, nhan va tim kiem real-time.
 */
export function DashboardClient({
  initialNotes,
  initialFolders,
  initialTags,
  profile,
  currentUserId,
  initialFilter = { type: "all" },
  autoCreate = false,
}: DashboardClientProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [notes, setNotes] = React.useState<NoteRecord[]>(initialNotes);
  const [folders, setFolders] = React.useState<FolderRecord[]>(initialFolders);
  const [tags, setTags] = React.useState<TagRecord[]>(initialTags);
  const [activeFilter, setActiveFilter] =
    React.useState<WorkspaceFilter>(initialFilter);
  const [viewMode, setViewMode] = React.useState<"grid" | "list">("grid");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [remoteMatchIds, setRemoteMatchIds] = React.useState<Set<string> | null>(
    null,
  );
  const [isSearchingRemote, setIsSearchingRemote] = React.useState(false);
  const [creatingNote, setCreatingNote] = React.useState(false);

  const [folderModalOpen, setFolderModalOpen] = React.useState(false);
  const [tagModalOpen, setTagModalOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<NoteRecord | null>(
    null,
  );
  const [deletingForever, setDeletingForever] = React.useState(false);
  const [metaTarget, setMetaTarget] = React.useState<NoteRecord | null>(null);
  const [savingMeta, setSavingMeta] = React.useState(false);

  // Khoi phuc lua chon Grid/List tu localStorage
  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (saved === "grid" || saved === "list") {
        setViewMode(saved);
      }
    } catch {
      // Bo qua loi storage
    }
  }, []);

  const handleViewModeChange = (next: "grid" | "list") => {
    setViewMode(next);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, next);
    } catch {
      // Bo qua loi storage
    }
  };

  // Tao ghi chu moi
  const handleCreateNote = React.useCallback(async () => {
    if (creatingNote) return;
    setCreatingNote(true);
    try {
      const folderId =
        activeFilter.type === "folder" ? activeFilter.folderId : null;

      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Ghi chú chưa có tên",
          folderId,
          contentJson: {
            type: "doc",
            content: [{ type: "paragraph" }],
          },
          contentText: "",
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        note?: { id: string };
        error?: string;
      };

      if (!res.ok || !payload.note?.id) {
        throw new Error(payload.error ?? "Không thể tạo ghi chú mới.");
      }

      router.push(`/notes/${payload.note.id}`);
    } catch (err) {
      toast({
        title: "Không thể tạo ghi chú",
        description: err instanceof Error ? err.message : "Vui lòng thử lại.",
        variant: "error",
      });
      setCreatingNote(false);
    }
  }, [activeFilter, creatingNote, router, toast]);

  // Tu dong tao ghi chu neu dieu huong tu /notes?new=1
  const autoCreatedRef = React.useRef(false);
  React.useEffect(() => {
    if (autoCreate && !autoCreatedRef.current) {
      autoCreatedRef.current = true;
      void handleCreateNote();
    }
  }, [autoCreate, handleCreateNote]);

  // Goi /api/search?q=... co debounce + fallback local ngay lap tuc
  React.useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setRemoteMatchIds(null);
      setIsSearchingRemote(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearchingRemote(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal },
        );
        if (!res.ok) {
          setRemoteMatchIds(null);
          return;
        }
        const payload = (await res.json()) as {
          notes?: Array<{ id: string }>;
          data?: Array<{ id: string }>;
        };
        const rows = payload.notes ?? payload.data;
        if (Array.isArray(rows)) {
          setRemoteMatchIds(new Set(rows.map((item) => item.id)));
        } else {
          setRemoteMatchIds(null);
        }
      } catch {
        // Fallback im lang sang loc local khi offline hoac API chua san sang
        setRemoteMatchIds(null);
      } finally {
        setIsSearchingRemote(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  // Tinh so luong cho Sidebar
  const counts = React.useMemo<SidebarCounts>(() => {
    const byFolder: Record<string, number> = {};
    const byTag: Record<string, number> = {};
    let all = 0;
    let pinned = 0;
    let shared = 0;
    let trash = 0;

    for (const note of notes) {
      if (note.deleted_at) {
        if (note.user_id === currentUserId) trash += 1;
        continue;
      }

      all += 1;
      if (note.pinned_at) pinned += 1;
      if (note.user_id !== currentUserId) shared += 1;
      if (note.folder_id) {
        byFolder[note.folder_id] = (byFolder[note.folder_id] ?? 0) + 1;
      }
      for (const tag of note.tags ?? []) {
        byTag[tag.id] = (byTag[tag.id] ?? 0) + 1;
      }
    }

    return { all, pinned, shared, trash, byFolder, byTag };
  }, [notes, currentUserId]);

  // Loc ghi chu theo filter hien tai + tim kiem
  const filteredNotes = React.useMemo(() => {
    const normalizedQuery = normalizeVietnameseSearch(searchQuery);

    return notes
      .filter((note) => {
        const isDeleted = Boolean(note.deleted_at);
        if (activeFilter.type === "trash") {
          return isDeleted && note.user_id === currentUserId;
        }
        if (isDeleted) return false;

        switch (activeFilter.type) {
          case "pinned":
            if (!note.pinned_at) return false;
            break;
          case "shared":
            if (note.user_id === currentUserId) return false;
            break;
          case "folder":
            if (note.folder_id !== activeFilter.folderId) return false;
            break;
          case "tag":
            if (!(note.tags ?? []).some((t) => t.id === activeFilter.tagId)) {
              return false;
            }
            break;
          case "all":
          default:
            break;
        }

        if (!normalizedQuery) return true;

        const titleMatch = normalizeVietnameseSearch(note.title).includes(
          normalizedQuery,
        );
        const contentMatch =
          !note.is_locked &&
          normalizeVietnameseSearch(note.content_text).includes(normalizedQuery);
        const remoteMatch = remoteMatchIds?.has(note.id) ?? false;

        return titleMatch || contentMatch || remoteMatch;
      })
      .sort((a, b) => {
        if (a.pinned_at && !b.pinned_at) return -1;
        if (!a.pinned_at && b.pinned_at) return 1;
        return (
          new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
        );
      });
  }, [notes, activeFilter, currentUserId, searchQuery, remoteMatchIds]);

  const showPinnedSplit =
    activeFilter.type === "all" ||
    activeFilter.type === "folder" ||
    activeFilter.type === "tag";

  const pinnedNotes = showPinnedSplit
    ? filteredNotes.filter((n) => Boolean(n.pinned_at))
    : [];
  const otherNotes = showPinnedSplit
    ? filteredNotes.filter((n) => !n.pinned_at)
    : filteredNotes;

  const folderMap = React.useMemo(() => {
    const map = new Map<string, FolderRecord>();
    for (const folder of folders) map.set(folder.id, folder);
    return map;
  }, [folders]);

  // Ghim / bo ghim
  const handlePinToggle = async (note: NoteRecord) => {
    const nextPinnedAt = note.pinned_at ? null : new Date().toISOString();
    const prevNotes = notes;

    setNotes((curr) =>
      curr.map((item) =>
        item.id === note.id ? { ...item, pinned_at: nextPinnedAt } : item,
      ),
    );

    try {
      const supabase = asTypedSupabase(createClient());
      const { error } = await supabase
        .from("notes")
        .update({ pinned_at: nextPinnedAt })
        .eq("id", note.id);

      if (error) throw new Error(error.message);
      toast({
        title: nextPinnedAt ? "Đã ghim ghi chú" : "Đã bỏ ghim ghi chú",
        variant: "success",
      });
    } catch (err) {
      setNotes(prevNotes);
      toast({
        title: "Không thể cập nhật trạng thái ghim",
        description: err instanceof Error ? err.message : "Vui lòng thử lại.",
        variant: "error",
      });
    }
  };

  // Chuyen vao thung rac (soft delete)
  const handleTrash = async (note: NoteRecord) => {
    const deletedAt = new Date().toISOString();
    const prevNotes = notes;

    setNotes((curr) =>
      curr.map((item) =>
        item.id === note.id
          ? { ...item, deleted_at: deletedAt, pinned_at: null }
          : item,
      ),
    );

    try {
      const supabase = asTypedSupabase(createClient());
      const { error } = await supabase
        .from("notes")
        .update({ deleted_at: deletedAt, pinned_at: null })
        .eq("id", note.id);

      if (error) throw new Error(error.message);
      toast({
        title: "Đã chuyển vào thùng rác",
        description: note.title || "Ghi chú chưa có tên",
      });
    } catch (err) {
      setNotes(prevNotes);
      toast({
        title: "Không thể xóa ghi chú",
        description: err instanceof Error ? err.message : "Vui lòng thử lại.",
        variant: "error",
      });
    }
  };

  // Khoi phuc tu thung rac
  const handleRestore = async (note: NoteRecord) => {
    const prevNotes = notes;
    setNotes((curr) =>
      curr.map((item) =>
        item.id === note.id ? { ...item, deleted_at: null } : item,
      ),
    );

    try {
      const supabase = asTypedSupabase(createClient());
      const { error } = await supabase
        .from("notes")
        .update({ deleted_at: null })
        .eq("id", note.id);

      if (error) throw new Error(error.message);
      toast({
        title: "Đã khôi phục ghi chú",
        description: note.title || "Ghi chú chưa có tên",
        variant: "success",
      });
    } catch (err) {
      setNotes(prevNotes);
      toast({
        title: "Không thể khôi phục",
        description: err instanceof Error ? err.message : "Vui lòng thử lại.",
        variant: "error",
      });
    }
  };

  // Xoa vinh vien khoi DB
  const handleConfirmDeleteForever = async () => {
    if (!deleteTarget) return;
    setDeletingForever(true);
    try {
      const supabase = asTypedSupabase(createClient());
      const { error } = await supabase
        .from("notes")
        .delete()
        .eq("id", deleteTarget.id);

      if (error) throw new Error(error.message);
      setNotes((curr) => curr.filter((item) => item.id !== deleteTarget.id));
      toast({ title: "Đã xóa vĩnh viễn ghi chú", variant: "default" });
      setDeleteTarget(null);
    } catch (err) {
      toast({
        title: "Không thể xóa vĩnh viễn",
        description: err instanceof Error ? err.message : "Vui lòng thử lại.",
        variant: "error",
      });
    } finally {
      setDeletingForever(false);
    }
  };

  // Gan thu muc & nhan cho ghi chu
  const handleChangeNoteFolder = async (
    note: NoteRecord,
    folderId: string | null,
  ) => {
    setSavingMeta(true);
    try {
      const supabase = asTypedSupabase(createClient());
      const { error } = await supabase
        .from("notes")
        .update({ folder_id: folderId })
        .eq("id", note.id);

      if (error) throw new Error(error.message);
      setNotes((curr) =>
        curr.map((item) =>
          item.id === note.id ? { ...item, folder_id: folderId } : item,
        ),
      );
      setMetaTarget((prev) =>
        prev && prev.id === note.id ? { ...prev, folder_id: folderId } : prev,
      );
    } catch (err) {
      toast({
        title: "Không thể đổi thư mục",
        description: err instanceof Error ? err.message : "Vui lòng thử lại.",
        variant: "error",
      });
    } finally {
      setSavingMeta(false);
    }
  };

  const handleToggleNoteTag = async (note: NoteRecord, tag: TagRecord) => {
    const currentTags = note.tags ?? [];
    const hasTag = currentTags.some((t) => t.id === tag.id);
    setSavingMeta(true);

    try {
      const supabase = asTypedSupabase(createClient());
      if (hasTag) {
        const { error } = await supabase
          .from("note_tags")
          .delete()
          .eq("note_id", note.id)
          .eq("tag_id", tag.id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase
          .from("note_tags")
          .insert({ note_id: note.id, tag_id: tag.id });
        if (error) throw new Error(error.message);
      }

      const nextTags = hasTag
        ? currentTags.filter((t) => t.id !== tag.id)
        : [...currentTags, tag];

      setNotes((curr) =>
        curr.map((item) =>
          item.id === note.id ? { ...item, tags: nextTags } : item,
        ),
      );
      setMetaTarget((prev) =>
        prev && prev.id === note.id ? { ...prev, tags: nextTags } : prev,
      );
    } catch (err) {
      toast({
        title: "Không thể cập nhật nhãn",
        description: err instanceof Error ? err.message : "Vui lòng thử lại.",
        variant: "error",
      });
    } finally {
      setSavingMeta(false);
    }
  };

  // Dong bo khi xoa folder/tag trong Modal
  const handleFoldersChange = (nextFolders: FolderRecord[]) => {
    setFolders(nextFolders);
    const validIds = new Set(nextFolders.map((f) => f.id));
    setNotes((curr) =>
      curr.map((n) =>
        n.folder_id && !validIds.has(n.folder_id) ? { ...n, folder_id: null } : n,
      ),
    );
    if (
      activeFilter.type === "folder" &&
      !validIds.has(activeFilter.folderId)
    ) {
      setActiveFilter({ type: "all" });
    }
  };

  const handleTagsChange = (nextTags: TagRecord[]) => {
    setTags(nextTags);
    const tagMap = new Map(nextTags.map((t) => [t.id, t]));
    setNotes((curr) =>
      curr.map((n) => ({
        ...n,
        tags: (n.tags ?? [])
          .map((t) => tagMap.get(t.id))
          .filter((t): t is TagRecord => Boolean(t)),
      })),
    );
    if (activeFilter.type === "tag" && !tagMap.has(activeFilter.tagId)) {
      setActiveFilter({ type: "all" });
    }
  };

  const handleSignOut = async () => {
    try {
      const supabase = asTypedSupabase(createClient());
      await supabase.auth.signOut();
    } finally {
      router.push("/login");
      router.refresh();
    }
  };

  const heading = getFilterHeading(activeFilter, folders, tags);

  const renderNoteCollection = (list: NoteRecord[]) => {
    if (viewMode === "list") {
      return (
        <div className="space-y-2">
          {list.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              folder={note.folder_id ? folderMap.get(note.folder_id) : null}
              viewMode="list"
              isOwner={note.user_id === currentUserId}
              isTrash={activeFilter.type === "trash"}
              onPinToggle={handlePinToggle}
              onTrash={handleTrash}
              onRestore={handleRestore}
              onDeleteForever={setDeleteTarget}
              onManageMeta={setMetaTarget}
              onTagClick={(tag) =>
                setActiveFilter({ type: "tag", tagId: tag.id })
              }
            />
          ))}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((note) => (
          <NoteCard
            key={note.id}
            note={note}
            folder={note.folder_id ? folderMap.get(note.folder_id) : null}
            viewMode="grid"
            isOwner={note.user_id === currentUserId}
            isTrash={activeFilter.type === "trash"}
            onPinToggle={handlePinToggle}
            onTrash={handleTrash}
            onRestore={handleRestore}
            onDeleteForever={setDeleteTarget}
            onManageMeta={setMetaTarget}
            onTagClick={(tag) =>
              setActiveFilter({ type: "tag", tagId: tag.id })
            }
          />
        ))}
      </div>
    );
  };

  return (
    <AppShell
      profile={profile}
      folders={folders}
      tags={tags}
      notes={notes}
      activeFilter={activeFilter}
      counts={counts}
      currentPath="/notes"
      mobileTitle={heading.title}
      onCreateNote={handleCreateNote}
      onSelectFilter={setActiveFilter}
      onOpenFolderManager={() => setFolderModalOpen(true)}
      onOpenTagManager={() => setTagModalOpen(true)}
      onSignOut={handleSignOut}
    >
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 md:px-8 md:py-8">
        {/* Page Header */}
        <div className="flex flex-col gap-4 border-b border-[var(--color-border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-[26px] font-bold leading-tight tracking-[-0.02em] text-[var(--color-ink-primary)]">
              {heading.title}
            </h1>
            <p className="mt-1 text-sm text-[var(--color-ink-secondary)]">
              {heading.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              onClick={handleCreateNote}
              loading={creatingNote}
              leftIcon={<Plus className="h-4 w-4" strokeWidth={1.5} />}
            >
              Ghi chú mới
            </Button>
          </div>
        </div>

        {/* Toolbar: Search + View Switcher */}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full sm:max-w-sm">
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tiêu đề hoặc nội dung..."
              aria-label="Tìm kiếm ghi chú"
              leftIcon={<Search className="h-4 w-4" strokeWidth={1.5} />}
              rightSlot={
                searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Xóa từ khóa tìm kiếm"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] text-[var(--color-ink-muted)] hover:bg-[var(--color-rail)] hover:text-[var(--color-ink-primary)]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                ) : null
              }
            />
          </div>

          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <span className="text-xs tabular-nums text-[var(--color-ink-muted)]">
              {isSearchingRemote
                ? "Đang tìm trên máy chủ..."
                : `${filteredNotes.length} ghi chú`}
            </span>

            <div
              role="group"
              aria-label="Chế độ hiển thị danh sách"
              className="inline-flex rounded-[6px] border border-[var(--color-border)] bg-[var(--color-surface)] p-0.5"
            >
              <button
                type="button"
                onClick={() => handleViewModeChange("grid")}
                aria-pressed={viewMode === "grid"}
                title="Dạng lưới"
                className={[
                  "inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1.5 text-xs font-medium transition-colors",
                  viewMode === "grid"
                    ? "bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
                    : "text-[var(--color-ink-secondary)] hover:text-[var(--color-ink-primary)]",
                ].join(" ")}
              >
                <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Lưới</span>
              </button>
              <button
                type="button"
                onClick={() => handleViewModeChange("list")}
                aria-pressed={viewMode === "list"}
                title="Dạng danh sách"
                className={[
                  "inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1.5 text-xs font-medium transition-colors",
                  viewMode === "list"
                    ? "bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
                    : "text-[var(--color-ink-secondary)] hover:text-[var(--color-ink-primary)]",
                ].join(" ")}
              >
                <List className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Danh sách</span>
              </button>
            </div>
          </div>
        </div>

        {/* Notes Content OR Helpful Empty State */}
        <div className="mt-6">
          {filteredNotes.length === 0 ? (
            <EmptyWorkspaceState
              filter={activeFilter}
              hasSearch={Boolean(searchQuery.trim())}
              onClearSearch={() => setSearchQuery("")}
              onResetFilter={() => setActiveFilter({ type: "all" })}
              onCreateNote={handleCreateNote}
              creating={creatingNote}
            />
          ) : (
            <div className="space-y-8">
              {pinnedNotes.length > 0 && (
                <section aria-labelledby="section-pinned">
                  <div className="mb-3 flex items-center gap-2">
                    <Pin
                      className="h-3.5 w-3.5 text-[var(--color-primary)]"
                      strokeWidth={1.5}
                    />
                    <h2
                      id="section-pinned"
                      className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink-secondary)]"
                    >
                      Đã ghim ({pinnedNotes.length})
                    </h2>
                  </div>
                  {renderNoteCollection(pinnedNotes)}
                </section>
              )}

              {otherNotes.length > 0 && (
                <section aria-labelledby="section-all-notes">
                  {pinnedNotes.length > 0 && (
                    <div className="mb-3 flex items-center gap-2">
                      <FileText
                        className="h-3.5 w-3.5 text-[var(--color-ink-muted)]"
                        strokeWidth={1.5}
                      />
                      <h2
                        id="section-all-notes"
                        className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink-secondary)]"
                      >
                        Tất cả ({otherNotes.length})
                      </h2>
                    </div>
                  )}
                  {renderNoteCollection(otherNotes)}
                </section>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      <FolderManagerModal
        open={folderModalOpen}
        onOpenChange={setFolderModalOpen}
        userId={currentUserId}
        folders={folders}
        onFoldersChange={handleFoldersChange}
      />

      <TagManagerModal
        open={tagModalOpen}
        onOpenChange={setTagModalOpen}
        userId={currentUserId}
        tags={tags}
        onTagsChange={handleTagsChange}
      />

      {/* Confirm Permanent Delete Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Xóa vĩnh viễn ghi chú?"
        description="Hành động này không thể hoàn tác. Toàn bộ nội dung và lịch sử phiên bản của ghi chú sẽ bị xóa khỏi máy chủ."
      >
        {deleteTarget && (
          <p className="rounded-[6px] border border-[var(--color-border)] bg-[var(--color-rail)] px-3 py-2 text-sm font-medium">
            {deleteTarget.title || "Ghi chú chưa có tên"}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => setDeleteTarget(null)}
            disabled={deletingForever}
          >
            Hủy
          </Button>
          <Button
            variant="danger"
            loading={deletingForever}
            onClick={() => void handleConfirmDeleteForever()}
          >
            Xóa vĩnh viễn
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Folder & Tag Assignment Dialog */}
      <Dialog
        open={Boolean(metaTarget)}
        onOpenChange={(open) => {
          if (!open) setMetaTarget(null);
        }}
        title="Phân loại ghi chú"
        description={metaTarget?.title || "Ghi chú chưa có tên"}
      >
        {metaTarget && (
          <div className="space-y-5">
            <div>
              <label
                htmlFor="note-folder-select"
                className="mb-1.5 block text-xs font-semibold text-[var(--color-ink-secondary)]"
              >
                Thư mục
              </label>
              <select
                id="note-folder-select"
                disabled={savingMeta}
                value={metaTarget.folder_id ?? ""}
                onChange={(e) =>
                  void handleChangeNoteFolder(
                    metaTarget,
                    e.target.value || null,
                  )
                }
                className="w-full rounded-[6px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink-primary)] focus:border-[var(--color-primary)] focus:outline-none"
              >
                <option value="">Không thuộc thư mục nào</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--color-ink-secondary)]">
                  Nhãn đã gắn
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMetaTarget(null);
                    setTagModalOpen(true);
                  }}
                  className="text-xs font-medium text-[var(--color-primary)] hover:underline"
                >
                  Quản lý nhãn
                </button>
              </div>

              {tags.length === 0 ? (
                <p className="text-xs text-[var(--color-ink-muted)]">
                  Chưa có nhãn nào. Hãy tạo nhãn mới trong mục Quản lý nhãn.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {tags.map((tag) => {
                    const selected = (metaTarget.tags ?? []).some(
                      (t) => t.id === tag.id,
                    );
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        disabled={savingMeta}
                        onClick={() => void handleToggleNoteTag(metaTarget, tag)}
                        className={[
                          "inline-flex items-center gap-1.5 rounded-full border px-2 py-1 transition-colors",
                          selected
                            ? "border-[var(--color-primary)] bg-[var(--color-primary-soft)]"
                            : "border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-rail)]",
                        ].join(" ")}
                      >
                        <TagChip name={tag.name} colorToken={tag.color_token} />
                        {selected && (
                          <Check
                            className="h-3 w-3 text-[var(--color-primary)]"
                            strokeWidth={2}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="secondary" onClick={() => setMetaTarget(null)}>
                Xong
              </Button>
            </DialogFooter>
          </div>
        )}
      </Dialog>
    </AppShell>
  );
}

function EmptyWorkspaceState({
  filter,
  hasSearch,
  onClearSearch,
  onResetFilter,
  onCreateNote,
  creating,
}: {
  filter: WorkspaceFilter;
  hasSearch: boolean;
  onClearSearch: () => void;
  onResetFilter: () => void;
  onCreateNote: () => void;
  creating: boolean;
}) {
  if (hasSearch) {
    return (
      <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[var(--color-border)] bg-[var(--color-surface)]/50 px-6 py-14 text-center">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--color-rail)] text-[var(--color-ink-muted)]">
          <Search className="h-5 w-5" strokeWidth={1.5} />
        </span>
        <h3 className="mt-4 text-base font-semibold">
          Không tìm thấy ghi chú phù hợp
        </h3>
        <p className="mt-1 max-w-md text-sm text-[var(--color-ink-secondary)]">
          Thử tìm bằng từ khóa khác (có thể gõ tiếng Việt không dấu) hoặc mở
          Bảng lệnh nhanh với <kbd className="rounded-[4px] border border-[var(--color-border)] bg-[var(--color-rail)] px-1.5 py-0.5 font-mono text-xs">Ctrl+K</kbd>.
        </p>
        <Button variant="secondary" className="mt-5" onClick={onClearSearch}>
          Xóa từ khóa tìm kiếm
        </Button>
      </div>
    );
  }

  let icon = <FilePlus2 className="h-5 w-5" strokeWidth={1.5} />;
  let title = "Chưa có ghi chú nào";
  let description =
    "Bắt đầu bàn học tĩnh lặng của bạn bằng cách tạo ghi chú đầu tiên.";
  let showCreate = true;

  if (filter.type === "pinned") {
    icon = <Pin className="h-5 w-5" strokeWidth={1.5} />;
    title = "Chưa có ghi chú nào được ghim";
    description =
      "Nhấn biểu tượng ghim trên thẻ ghi chú để giữ những tài liệu quan trọng ở vị trí dễ thấy nhất.";
    showCreate = false;
  } else if (filter.type === "shared") {
    icon = <Users className="h-5 w-5" strokeWidth={1.5} />;
    title = "Chưa có ghi chú được chia sẻ";
    description =
      "Khi bạn bè hoặc cộng tác viên chia sẻ ghi chú qua email của bạn, chúng sẽ xuất hiện tại đây.";
    showCreate = false;
  } else if (filter.type === "trash") {
    icon = <Trash2 className="h-5 w-5" strokeWidth={1.5} />;
    title = "Thùng rác đang trống";
    description = "Các ghi chú bị xóa tạm sẽ nằm ở đây trước khi xóa vĩnh viễn.";
    showCreate = false;
  } else if (filter.type === "folder") {
    icon = <FolderOpen className="h-5 w-5" strokeWidth={1.5} />;
    title = "Chưa có ghi chú nào trong thư mục này";
    description =
      "Tạo ghi chú mới ngay trong thư mục này hoặc phân loại ghi chú có sẵn.";
  } else if (filter.type === "tag") {
    icon = <TagIcon className="h-5 w-5" strokeWidth={1.5} />;
    title = "Chưa có ghi chú nào gắn nhãn này";
    description =
      "Mở menu phân loại trên từng thẻ ghi chú để gắn nhãn tương ứng.";
    showCreate = false;
  }

  return (
    <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[var(--color-border)] bg-[var(--color-surface)]/50 px-6 py-14 text-center">
      <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
        {icon}
      </span>
      <h3 className="mt-4 text-base font-semibold text-[var(--color-ink-primary)]">
        {title}
      </h3>
      <p className="mt-1 max-w-md text-sm text-[var(--color-ink-secondary)]">
        {description}
      </p>
      <div className="mt-5 flex items-center gap-2">
        {showCreate ? (
          <Button
            onClick={onCreateNote}
            loading={creating}
            leftIcon={<Plus className="h-4 w-4" strokeWidth={1.5} />}
          >
            Tạo ghi chú mới
          </Button>
        ) : (
          <Button variant="secondary" onClick={onResetFilter}>
            Về tất cả ghi chú
          </Button>
        )}
      </div>
    </div>
  );
}
