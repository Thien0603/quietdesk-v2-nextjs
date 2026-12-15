"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import type { JSONContent } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import LinkExtension from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { common, createLowlight } from "lowlight";
import {
  ArrowLeft,
  BookOpen,
  Check,
  FolderOpen,
  History,
  Loader2,
  Lock,
  LockOpen,
  Paperclip,
  Pin,
  PinOff,
  Share2,
  Tag as TagIcon,
  X,
} from "lucide-react";
import type {
  FolderRecord,
  FontSizePreference,
  Json,
  NoteRecord,
  ReadingFontPreference,
  TagColorToken,
  TagRecord,
} from "@/types/notes";
import { useNoteSync } from "@/hooks/useNoteSync";
import { createClient } from "@/lib/supabase/client";
import { ShareDialog } from "@/components/share";
import { NoteLockSettings } from "@/components/lock";
import { AttachmentsDrawer, uploadNoteImage } from "./AttachmentsDrawer";
import { BubbleToolbar } from "./BubbleToolbar";
import { EditorToolbar } from "./EditorToolbar";
import { ExportMenu } from "./ExportMenu";
import { PresencePill } from "./PresencePill";
import { SlashMenu } from "./SlashMenu";
import { VersionHistoryDrawer } from "./VersionHistoryDrawer";

const lowlight = createLowlight(common);

const CURSOR_PALETTE = [
  "#2554C7",
  "#15803D",
  "#B45309",
  "#BE185D",
  "#6D28D9",
  "#0F766E",
];

const TAG_CHIP_CLASSES: Record<TagColorToken, string> = {
  cobalt:
    "bg-[#EAF0FC] text-[#2554C7] dark:bg-[rgba(91,135,247,0.16)] dark:text-[#8FB0FF]",
  sage: "bg-[#E9F5EE] text-[#15803D] dark:bg-[rgba(52,211,153,0.14)] dark:text-[#34D399]",
  amber:
    "bg-[#FEF3C7] text-[#B45309] dark:bg-[rgba(251,191,36,0.14)] dark:text-[#FBBF24]",
  rose: "bg-[#FFE4E6] text-[#BE123C] dark:bg-[rgba(248,113,113,0.14)] dark:text-[#FCA5A5]",
  plum: "bg-[#F3E8FF] text-[#7E22CE] dark:bg-[rgba(192,132,252,0.16)] dark:text-[#D8B4FE]",
  slate:
    "bg-[#F1F5F9] text-[#475569] dark:bg-[rgba(148,163,184,0.16)] dark:text-[#CBD5E1]",
};

export interface NoteEditorUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  readingFont?: ReadingFontPreference;
  fontSize?: FontSizePreference;
}

export interface NoteEditorProps {
  note: NoteRecord;
  currentUser: NoteEditorUser;
  isOwner: boolean;
  canEdit: boolean;
  channelTopic?: string;
  folders: FolderRecord[];
  availableTags: TagRecord[];
}

function pickUserColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  }
  return CURSOR_PALETTE[Math.abs(hash) % CURSOR_PALETTE.length] ?? "#2554C7";
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function hasNonEmptyContentJson(json: Json | null | undefined): boolean {
  if (!json || typeof json !== "object" || Array.isArray(json)) return false;
  const content = (json as { content?: unknown }).content;
  if (!Array.isArray(content) || content.length === 0) return false;
  if (content.length === 1) {
    const first = content[0];
    if (
      first &&
      typeof first === "object" &&
      !Array.isArray(first) &&
      first.type === "paragraph" &&
      (!("content" in first) || !Array.isArray(first.content) || first.content.length === 0)
    ) {
      return false;
    }
  }
  return true;
}

export function NoteEditor({
  note,
  currentUser,
  isOwner,
  canEdit,
  channelTopic,
  folders,
  availableTags,
}: NoteEditorProps) {
  const userColor = useMemo(() => pickUserColor(currentUser.id), [currentUser.id]);

  const {
    ydoc,
    awareness,
    status,
    isSyncedLocal,
    isSyncedRemote,
    collaborators,
    lastSavedAt,
    error: syncError,
    saveSnapshot,
  } = useNoteSync({
    noteId: note.id,
    initialYdocBase64: note.ydoc_state,
    canEdit,
    channelTopic,
    user: {
      id: currentUser.id,
      displayName: currentUser.displayName,
      avatarUrl: currentUser.avatarUrl,
      color: userColor,
    },
  });

  const [title, setTitle] = useState(note.title);
  const [pinnedAt, setPinnedAt] = useState<string | null>(note.pinned_at);
  const [folderId, setFolderId] = useState<string | null>(note.folder_id);
  const [noteTags, setNoteTags] = useState<TagRecord[]>(note.tags ?? []);
  const [isLocked, setIsLocked] = useState(note.is_locked);
  const [readingFont, setReadingFont] = useState<ReadingFontPreference>(
    currentUser.readingFont ?? "sans",
  );
  const [wordCount, setWordCount] = useState(() => countWords(note.content_text));

  const [shareOpen, setShareOpen] = useState(false);
  const [lockOpen, setLockOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  const [tagPopoverOpen, setTagPopoverOpen] = useState(false);
  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const [attachmentsRefreshSignal, setAttachmentsRefreshSignal] = useState(0);

  const [uploadingImage, setUploadingImage] = useState(false);
  const [notice, setNotice] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const tagMenuRef = useRef<HTMLDivElement>(null);
  const seededContentRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const titleRef = useRef(title);
  titleRef.current = title;

  const showNotice = useCallback((type: "info" | "error", text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  const editor = useEditor(
    {
      immediatelyRender: false,
      editable: canEdit,
      extensions: [
        StarterKit.configure({
          undoRedo: false,
          codeBlock: false,
          link: false,
        }),
        LinkExtension.configure({
          openOnClick: !canEdit,
          autolink: true,
          linkOnPaste: true,
          HTMLAttributes: {
            rel: "noopener noreferrer nofollow",
            target: "_blank",
          },
        }),
        Highlight.configure({
          multicolor: false,
        }),
        TaskList,
        TaskItem.configure({
          nested: true,
        }),
        CodeBlockLowlight.configure({
          lowlight,
        }),
        Image.configure({
          inline: false,
          allowBase64: false,
        }),
        Table.configure({
          resizable: false,
        }),
        TableRow,
        TableHeader,
        TableCell,
        Placeholder.configure({
          placeholder: canEdit
            ? "Bắt đầu viết, hoặc gõ '/' để chèn khối nội dung..."
            : "Ghi chú đang ở chế độ chỉ xem",
        }),
        Collaboration.configure({
          document: ydoc,
        }),
        CollaborationCaret.configure({
          provider: { awareness },
          user: {
            userId: currentUser.id,
            id: currentUser.id,
            displayName: currentUser.displayName,
            name: currentUser.displayName,
            avatarUrl: currentUser.avatarUrl,
            color: userColor,
            role: isOwner ? "owner" : canEdit ? "editor" : "viewer",
          },
        }),
      ],
      editorProps: {
        attributes: {
          class:
            "focus:outline-none min-h-[55vh] text-[var(--color-ink-primary)]",
        },
        handlePaste: (view, event) => {
          if (!canEdit) return false;
          const files = event.clipboardData?.files;
          if (!files || files.length === 0) return false;
          const imageFiles = Array.from(files).filter((f) =>
            f.type.startsWith("image/"),
          );
          if (imageFiles.length === 0) return false;

          event.preventDefault();
          void handleUploadAndInsertFiles(imageFiles, view.state.selection.from);
          return true;
        },
        handleDrop: (view, event, _slice, moved) => {
          if (!canEdit || moved) return false;
          const files = event.dataTransfer?.files;
          if (!files || files.length === 0) return false;
          const imageFiles = Array.from(files).filter((f) =>
            f.type.startsWith("image/"),
          );
          if (imageFiles.length === 0) return false;

          event.preventDefault();
          const dropCoords = view.posAtCoords({
            left: event.clientX,
            top: event.clientY,
          });
          void handleUploadAndInsertFiles(imageFiles, dropCoords?.pos);
          return true;
        },
      },
      onUpdate: ({ editor: instance }) => {
        const plain = instance.getText();
        setWordCount(countWords(plain));
      },
    },
    [ydoc, awareness, canEdit, currentUser.displayName, userColor],
  );

  // Giữ editable đồng bộ theo quyền
  useEffect(() => {
    if (editor && editor.isEditable !== canEdit) {
      editor.setEditable(canEdit);
    }
  }, [canEdit, editor]);

  // Upload & chèn ảnh inline vào editor (không reload trang)
  const handleUploadAndInsertFiles = useCallback(
    async (files: File[], targetPos?: number) => {
      if (!canEdit || files.length === 0) return;
      setUploadingImage(true);
      try {
        for (const file of files) {
          const uploaded = await uploadNoteImage({
            noteId: note.id,
            userId: currentUser.id,
            file,
          });

          if (editor && !editor.isDestroyed) {
            const chain = editor.chain().focus();
            if (typeof targetPos === "number") {
              chain.setTextSelection(targetPos);
            }
            chain
              .setImage({
                src: uploaded.signedUrl,
                alt: uploaded.attachment.file_name,
              })
              .run();
          }
        }
        setAttachmentsRefreshSignal((n) => n + 1);
        showNotice("info", "Đã tải ảnh lên và chèn vào ghi chú.");
      } catch (err) {
        showNotice(
          "error",
          err instanceof Error ? err.message : "Tải ảnh lên thất bại.",
        );
      } finally {
        setUploadingImage(false);
      }
    },
    [canEdit, currentUser.id, editor, note.id, showNotice],
  );

  // Đồng bộ Y.Text('title') 2 chiều
  useEffect(() => {
    const titleText = ydoc.getText("title");
    const metaMap = ydoc.getMap<boolean>("meta");

    const syncFromYText = () => {
      const next = titleText.toString();
      if (next !== titleRef.current) {
        setTitle(next);
      }
    };

    const observer = (_event: unknown, transaction: { origin: unknown }) => {
      if (transaction.origin !== "local-title-input") {
        syncFromYText();
      }
    };

    titleText.observe(observer);

    if (isSyncedLocal) {
      const existing = titleText.toString();
      if (existing.length > 0) {
        setTitle(existing);
      } else if (note.title && !metaMap.get("titleSeeded") && canEdit) {
        ydoc.transact(() => {
          if (titleText.length === 0) {
            titleText.insert(0, note.title);
          }
          metaMap.set("titleSeeded", true);
        }, "init-title");
      }
    }

    return () => {
      titleText.unobserve(observer);
    };
  }, [canEdit, isSyncedLocal, note.title, ydoc]);

  // Seed nội dung legacy/mẫu nếu ydoc chưa có ydoc_state và fragment đang rỗng
  useEffect(() => {
    if (!editor || !isSyncedLocal || !canEdit || seededContentRef.current) return;
    seededContentRef.current = true;

    const fragment = ydoc.getXmlFragment("default");
    if (
      fragment.length === 0 &&
      !note.ydoc_state &&
      hasNonEmptyContentJson(note.content_json)
    ) {
      editor.commands.setContent(note.content_json as JSONContent);
    }
    setWordCount(countWords(editor.getText()));
  }, [canEdit, editor, isSyncedLocal, note.content_json, note.ydoc_state, ydoc]);

  // Debounced auto-save snapshot (title + contentJson + contentText)
  const scheduleSnapshotSave = useCallback(() => {
    if (!canEdit || !editor) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void saveSnapshot({
        title: titleRef.current.trim() || "Ghi chú chưa có tên",
        contentJson: editor.getJSON() as unknown as Json,
        contentText: editor.getText(),
      }).catch(() => {
        // Lỗi mạng/offline đã được useNoteSync phản ánh qua status pill
      });
    }, 1500);
  }, [canEdit, editor, saveSnapshot]);

  useEffect(() => {
    if (!editor || !canEdit) return;
    const handleEditorUpdate = () => {
      scheduleSnapshotSave();
    };
    editor.on("update", handleEditorUpdate);
    return () => {
      editor.off("update", handleEditorUpdate);
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [canEdit, editor, scheduleSnapshotSave]);

  // Phím tắt Ctrl+S / Cmd+S lưu mốc phiên bản thủ công
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!canEdit || !editor) return;

        void saveSnapshot({
          title: titleRef.current.trim() || "Ghi chú chưa có tên",
          contentJson: editor.getJSON() as unknown as Json,
          contentText: editor.getText(),
          createVersion: true,
          summary: "Lưu thủ công (Ctrl+S)",
        })
          .then(() => {
            showNotice("info", "Đã lưu mốc phiên bản mới.");
          })
          .catch(() => {
            showNotice("error", "Không thể lưu mốc phiên bản.");
          });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canEdit, editor, saveSnapshot, showNotice]);

  // Đóng popover tag khi click ngoài
  useEffect(() => {
    if (!tagPopoverOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (tagMenuRef.current && !tagMenuRef.current.contains(e.target as Node)) {
        setTagPopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [tagPopoverOpen]);

  const handleTitleChange = (nextTitle: string) => {
    if (!canEdit) return;
    setTitle(nextTitle);
    const titleText = ydoc.getText("title");
    ydoc.transact(() => {
      titleText.delete(0, titleText.length);
      titleText.insert(0, nextTitle);
    }, "local-title-input");
    scheduleSnapshotSave();
  };

  const handleTogglePin = async () => {
    if (!canEdit) return;
    const prev = pinnedAt;
    const nextPinned = prev ? null : new Date().toISOString();
    setPinnedAt(nextPinned);

    const supabase = createClient();
    const { error } = await supabase
      .from("notes")
      .update({ pinned_at: nextPinned } as never)
      .eq("id", note.id);

    if (error) {
      setPinnedAt(prev);
      showNotice("error", "Không thể cập nhật trạng thái ghim.");
    }
  };

  const handleFolderChange = async (nextFolderId: string) => {
    if (!isOwner) return;
    const normalized = nextFolderId || null;
    const prev = folderId;
    setFolderId(normalized);

    const supabase = createClient();
    const { error } = await supabase
      .from("notes")
      .update({ folder_id: normalized } as never)
      .eq("id", note.id);

    if (error) {
      setFolderId(prev);
      showNotice("error", "Không thể chuyển thư mục.");
    }
  };

  const handleToggleTag = async (tag: TagRecord) => {
    if (!isOwner) return;
    const exists = noteTags.some((t) => t.id === tag.id);
    const prevTags = noteTags;

    if (exists) {
      setNoteTags((prev) => prev.filter((t) => t.id !== tag.id));
    } else {
      setNoteTags((prev) => [...prev, tag]);
    }

    const supabase = createClient();
    if (exists) {
      const { error } = await supabase
        .from("note_tags")
        .delete()
        .eq("note_id", note.id)
        .eq("tag_id", tag.id);
      if (error) {
        setNoteTags(prevTags);
        showNotice("error", "Không thể gỡ thẻ.");
      }
    } else {
      const { error } = await supabase
        .from("note_tags")
        .insert({ note_id: note.id, tag_id: tag.id } as never);
      if (error) {
        setNoteTags(prevTags);
        showNotice("error", "Không thể gắn thẻ.");
      }
    }
  };

  const handleCreateManualSnapshot = async (summary?: string) => {
    if (!editor) return;
    await saveSnapshot({
      title: titleRef.current.trim() || "Ghi chú chưa có tên",
      contentJson: editor.getJSON() as unknown as Json,
      contentText: editor.getText(),
      createVersion: true,
      summary: summary ?? "Lưu mốc thủ công",
    });
  };

  const currentFolder = folders.find((f) => f.id === folderId) ?? null;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 200));
  const tagNames = noteTags.map((t) => t.name);

  const fontSizeClass =
    currentUser.fontSize === "small"
      ? "text-[14px]"
      : currentUser.fontSize === "large"
        ? "text-[18px]"
        : "text-[16px]";

  const fontFamilyClass =
    readingFont === "serif"
      ? "font-[family-name:var(--font-serif-stack)] leading-[1.78]"
      : "font-[family-name:var(--font-sans-stack)] leading-[1.65]";

  return (
    <div className="min-h-screen bg-[var(--color-canvas)] text-[var(--color-ink-primary)]">
      {/* Input file ẩn cho SlashMenu /image */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) {
            void handleUploadAndInsertFiles(files);
          }
          e.target.value = "";
        }}
      />

      {/* Slim Utility Bar (48px) */}
      <header className="tdtu-no-print sticky top-0 z-30 flex h-12 items-center justify-between gap-3 border-b border-[var(--color-border)] bg-[var(--color-canvas)]/95 px-3 backdrop-blur-sm sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/notes"
            className="inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2 text-xs font-medium text-[var(--color-ink-secondary)] transition-colors hover:bg-[var(--color-rail)] hover:text-[var(--color-ink-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="hidden sm:inline">Ghi chú</span>
          </Link>

          <span className="text-[var(--color-ink-muted)]">/</span>

          {currentFolder && (
            <>
              <span className="hidden max-w-[120px] truncate text-xs text-[var(--color-ink-secondary)] md:inline">
                {currentFolder.name}
              </span>
              <span className="hidden text-[var(--color-ink-muted)] md:inline">
                /
              </span>
            </>
          )}

          <span className="max-w-[160px] truncate text-xs font-semibold text-[var(--color-ink-primary)] sm:max-w-[260px]">
            {title || "Ghi chú chưa có tên"}
          </span>

          {!canEdit && (
            <span className="inline-flex items-center rounded-full bg-[var(--color-rail)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-secondary)]">
              Chỉ xem
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <PresencePill
            status={status}
            collaborators={collaborators}
            currentUserId={currentUser.id}
            lastSavedAt={lastSavedAt}
            error={syncError}
            isSyncedLocal={isSyncedLocal}
            isSyncedRemote={isSyncedRemote}
          />

          <button
            type="button"
            onClick={() => {
              const nextFont = readingFont === "sans" ? "serif" : "sans";
              setReadingFont(nextFont);
              showNotice(
                "info",
                nextFont === "serif"
                  ? "Đã chuyển sang chế độ đọc Serif (Literata)."
                  : "Đã chuyển sang kiểu chữ Sans (Be Vietnam Pro).",
              );
            }}
            title={
              readingFont === "serif"
                ? "Đang dùng chữ có chân (Serif) — bấm để đổi sang Sans"
                : "Đang dùng chữ không chân (Sans) — bấm để đổi sang Serif dễ đọc lâu"
            }
            aria-pressed={readingFont === "serif"}
            className={`inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium transition-colors ${
              readingFont === "serif"
                ? "bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
                : "text-[var(--color-ink-secondary)] hover:bg-[var(--color-rail)]"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="hidden sm:inline">
              {readingFont === "serif" ? "Serif" : "Sans"}
            </span>
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={() => void handleTogglePin()}
              title={pinnedAt ? "Bỏ ghim ghi chú" : "Ghim ghi chú"}
              aria-pressed={Boolean(pinnedAt)}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-[6px] transition-colors ${
                pinnedAt
                  ? "bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
                  : "text-[var(--color-ink-secondary)] hover:bg-[var(--color-rail)]"
              }`}
            >
              {pinnedAt ? (
                <PinOff className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <Pin className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setHistoryOpen(false);
              setAttachmentsOpen((prev) => !prev);
            }}
            title="Ảnh đính kèm"
            aria-pressed={attachmentsOpen}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-[6px] transition-colors ${
              attachmentsOpen
                ? "bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
                : "text-[var(--color-ink-secondary)] hover:bg-[var(--color-rail)]"
            }`}
          >
            <Paperclip className="h-4 w-4" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => {
              setAttachmentsOpen(false);
              setHistoryOpen((prev) => !prev);
            }}
            title="Lịch sử phiên bản (Ctrl+S để lưu mốc)"
            aria-pressed={historyOpen}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-[6px] transition-colors ${
              historyOpen
                ? "bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
                : "text-[var(--color-ink-secondary)] hover:bg-[var(--color-rail)]"
            }`}
          >
            <History className="h-4 w-4" strokeWidth={1.5} />
          </button>

          {isOwner && (
            <button
              type="button"
              onClick={() => setLockOpen(true)}
              title={isLocked ? "Quản lý khóa mật khẩu" : "Đặt khóa mật khẩu"}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-[6px] transition-colors ${
                isLocked
                  ? "text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10"
                  : "text-[var(--color-ink-secondary)] hover:bg-[var(--color-rail)]"
              }`}
            >
              {isLocked ? (
                <Lock className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <LockOpen className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[6px] bg-[var(--color-primary)] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--color-primary-hover)]"
          >
            <Share2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="hidden sm:inline">Chia sẻ</span>
          </button>

          <ExportMenu
            editor={editor}
            title={title}
            tags={tagNames}
            updatedAt={lastSavedAt ?? note.updated_at}
            readingFont={readingFont}
          />
        </div>
      </header>

      {/* Thông báo trạng thái nhỏ (upload ảnh / Ctrl+S) */}
      {(uploadingImage || notice) && (
        <div className="tdtu-no-print pointer-events-none fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-2 text-xs font-medium shadow-[0_10px_30px_rgba(24,24,27,0.10)]">
          {uploadingImage ? (
            <>
              <Loader2
                className="h-3.5 w-3.5 animate-spin text-[var(--color-primary)]"
                strokeWidth={1.5}
              />
              <span>Đang tải ảnh lên Supabase Storage...</span>
            </>
          ) : notice ? (
            <span
              className={
                notice.type === "error"
                  ? "text-[var(--color-danger)]"
                  : "text-[var(--color-ink-primary)]"
              }
            >
              {notice.text}
            </span>
          ) : null}
        </div>
      )}

      {/* Bề mặt viết tối ưu 70ch căn giữa */}
      <main className="tdtu-print-surface mx-auto w-full max-w-[70ch] px-4 pb-32 pt-10 sm:px-6">
        <div className="mb-6">
          <input
            type="text"
            value={title}
            readOnly={!canEdit}
            onChange={(e) => handleTitleChange(e.target.value)}
            placeholder="Tiêu đề ghi chú..."
            aria-label="Tiêu đề ghi chú"
            className={`w-full bg-transparent text-[1.75rem] font-bold leading-[1.25] tracking-[-0.02em] text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] focus:outline-none ${
              readingFont === "serif"
                ? "font-[family-name:var(--font-serif-stack)]"
                : "font-[family-name:var(--font-sans-stack)]"
            }`}
          />

          {/* Metadata: Thư mục, Tag, Thống kê từ */}
          <div className="tdtu-no-print mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--color-ink-secondary)]">
            {isOwner ? (
              <label className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1">
                <FolderOpen className="h-3.5 w-3.5 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
                <select
                  aria-label="Chọn thư mục"
                  value={folderId ?? ""}
                  onChange={(e) => void handleFolderChange(e.target.value)}
                  className="bg-transparent text-xs text-[var(--color-ink-primary)] focus:outline-none"
                >
                  <option value="">Không có thư mục</option>
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : currentFolder ? (
              <span className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--color-border)] px-2 py-1">
                <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
                {currentFolder.name}
              </span>
            ) : null}

            {/* Tags */}
            <div ref={tagMenuRef} className="relative flex flex-wrap items-center gap-1.5">
              {noteTags.map((tag) => (
                <span
                  key={tag.id}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    TAG_CHIP_CLASSES[tag.color_token] ?? TAG_CHIP_CLASSES.cobalt
                  }`}
                >
                  <span>{tag.name}</span>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => void handleToggleTag(tag)}
                      aria-label={`Gỡ thẻ ${tag.name}`}
                      className="rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                    >
                      <X className="h-2.5 w-2.5" strokeWidth={2} />
                    </button>
                  )}
                </span>
              ))}

              {isOwner && availableTags.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTagPopoverOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--color-border)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-ink-muted)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary)]"
                >
                  <TagIcon className="h-3 w-3" strokeWidth={1.5} />
                  Gắn thẻ
                </button>
              )}

              {tagPopoverOpen && (
                <div className="absolute left-0 top-full z-30 mt-1.5 w-52 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] p-1.5 shadow-[0_10px_30px_rgba(24,24,27,0.10)]">
                  {availableTags.map((tag) => {
                    const selected = noteTags.some((t) => t.id === tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => void handleToggleTag(tag)}
                        className="flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left text-xs hover:bg-[var(--color-rail)]"
                      >
                        <span className="truncate font-medium text-[var(--color-ink-primary)]">
                          {tag.name}
                        </span>
                        {selected && (
                          <Check
                            className="h-3.5 w-3.5 text-[var(--color-primary)]"
                            strokeWidth={2}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <span className="ml-auto font-mono text-[11px] tabular-nums text-[var(--color-ink-muted)]">
              {wordCount} từ · ~{readingMinutes} phút đọc
            </span>
          </div>
        </div>

        {/* Thanh công cụ soạn thảo cố định (chỉ hiện khi có quyền sửa) */}
        {canEdit && editor && (
          <EditorToolbar
            editor={editor}
            onRequestImageUpload={() => imageInputRef.current?.click()}
            tablePickerOpen={tablePickerOpen}
            onTablePickerOpenChange={setTablePickerOpen}
          />
        )}

        {/* Vùng soạn thảo Tiptap */}
        <div
          data-reading-font={readingFont}
          className={`tdtu-editor-canvas ${fontSizeClass} ${fontFamilyClass}`}
        >
          {editor ? (
            <>
              <BubbleToolbar editor={editor} />
              <SlashMenu
                editor={editor}
                onRequestImageUpload={() => imageInputRef.current?.click()}
                onRequestTablePicker={() => setTablePickerOpen(true)}
              />
              <EditorContent editor={editor} />
            </>
          ) : (
            <div className="space-y-3 py-4">
              <div className="h-5 w-3/4 animate-pulse rounded-[6px] bg-[var(--color-rail)]" />
              <div className="h-5 w-full animate-pulse rounded-[6px] bg-[var(--color-rail)]" />
              <div className="h-5 w-5/6 animate-pulse rounded-[6px] bg-[var(--color-rail)]" />
            </div>
          )}
        </div>
      </main>

      {/* Ngăn kéo Lịch sử phiên bản */}
      <VersionHistoryDrawer
        noteId={note.id}
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        editor={editor}
        ydoc={ydoc}
        canEdit={canEdit}
        onCreateSnapshot={handleCreateManualSnapshot}
        onTitleRestored={(nextTitle) => setTitle(nextTitle)}
      />

      {/* Ngăn kéo Ảnh đính kèm */}
      <AttachmentsDrawer
        noteId={note.id}
        currentUserId={currentUser.id}
        isOwner={isOwner}
        canEdit={canEdit}
        open={attachmentsOpen}
        onOpenChange={setAttachmentsOpen}
        editor={editor}
        refreshSignal={attachmentsRefreshSignal}
      />

      {/* Hộp thoại Chia sẻ (Gói 5) */}
      <ShareDialog
        noteId={note.id}
        noteTitle={title || "Ghi chú chưa có tên"}
        isOwner={isOwner}
        initialShares={note.shares ?? []}
        initialPublicToken={note.public_share_token}
        initialPublicRole={note.public_share_role}
        open={shareOpen}
        onOpenChange={setShareOpen}
      />

      {/* Modal Khóa mật khẩu (Gói 5) */}
      {lockOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cài đặt khóa mật khẩu"
          className="tdtu-no-print fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setLockOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[0_24px_64px_rgba(24,24,27,0.18)]">
            <div className="mb-4 flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-[var(--color-primary)]" strokeWidth={1.5} />
                <h2 className="text-sm font-semibold text-[var(--color-ink-primary)]">
                  Bảo mật ghi chú bằng mật khẩu
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setLockOpen(false)}
                aria-label="Đóng"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--color-ink-secondary)] hover:bg-[var(--color-rail)]"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            <NoteLockSettings
              noteId={note.id}
              isLocked={isLocked}
              isOwner={isOwner}
              onLockChanged={(locked) => {
                setIsLocked(locked);
                setLockOpen(false);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
