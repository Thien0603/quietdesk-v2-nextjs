"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import type { Editor } from "@tiptap/core";
import {
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  List,
  ListOrdered,
  Minus,
  Quote,
  Table,
} from "lucide-react";

export interface SlashMenuProps {
  editor: Editor | null;
  onRequestImageUpload: () => void;
  onRequestTablePicker?: () => void;
}

interface SlashCommandItem {
  id: string;
  title: string;
  description: string;
  keywords: string[];
  shortcut: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  execute: (editor: Editor) => void;
}

interface SlashState {
  open: boolean;
  query: string;
  from: number;
  to: number;
  coords: { top: number; left: number; bottom: number };
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function SlashMenu({
  editor,
  onRequestImageUpload,
  onRequestTablePicker,
}: SlashMenuProps) {
  const [slashState, setSlashState] = useState<SlashState>({
    open: false,
    query: "",
    from: 0,
    to: 0,
    coords: { top: 0, left: 0, bottom: 0 },
  });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);

  const items: SlashCommandItem[] = useMemo(
    () => [
      {
        id: "h1",
        title: "Tiêu đề 1",
        description: "Đầu mục lớn cho phần chính",
        keywords: ["h1", "heading 1", "tieu de 1", "lon"],
        shortcut: "# ",
        icon: Heading1,
        execute: (ed) => ed.chain().focus().toggleHeading({ level: 1 }).run(),
      },
      {
        id: "h2",
        title: "Tiêu đề 2",
        description: "Phân mục nội dung cấp hai",
        keywords: ["h2", "heading 2", "tieu de 2", "muc"],
        shortcut: "## ",
        icon: Heading2,
        execute: (ed) => ed.chain().focus().toggleHeading({ level: 2 }).run(),
      },
      {
        id: "h3",
        title: "Tiêu đề 3",
        description: "Tiêu đề nhỏ cho đoạn chi tiết",
        keywords: ["h3", "heading 3", "tieu de 3", "nho"],
        shortcut: "### ",
        icon: Heading3,
        execute: (ed) => ed.chain().focus().toggleHeading({ level: 3 }).run(),
      },
      {
        id: "bullet-list",
        title: "Danh sách gạch đầu dòng",
        description: "Liệt kê ý bằng dấu chấm tròn",
        keywords: ["ul", "bullet", "list", "danh sach", "gach dau dong"],
        shortcut: "- ",
        icon: List,
        execute: (ed) => ed.chain().focus().toggleBulletList().run(),
      },
      {
        id: "ordered-list",
        title: "Danh sách đánh số",
        description: "Các bước hoặc mục theo thứ tự",
        keywords: ["ol", "ordered", "number", "danh so", "thu tu"],
        shortcut: "1. ",
        icon: ListOrdered,
        execute: (ed) => ed.chain().focus().toggleOrderedList().run(),
      },
      {
        id: "todo",
        title: "Checklist việc cần làm",
        description: "Hộp kiểm đánh dấu hoàn thành",
        keywords: ["todo", "task", "checklist", "viec can lam", "check"],
        shortcut: "[]",
        icon: CheckSquare,
        execute: (ed) => ed.chain().focus().toggleTaskList().run(),
      },
      {
        id: "code",
        title: "Khối mã nguồn",
        description: "Code block tô sáng cú pháp",
        keywords: ["code", "codeblock", "ma nguon", "lap trinh"],
        shortcut: "```",
        icon: Code2,
        execute: (ed) => ed.chain().focus().toggleCodeBlock().run(),
      },
      {
        id: "callout",
        title: "Trích dẫn / Callout",
        description: "Làm nổi bật đoạn ghi chú quan trọng",
        keywords: ["callout", "quote", "blockquote", "trich dan", "noi bat"],
        shortcut: "> ",
        icon: Quote,
        execute: (ed) => ed.chain().focus().toggleBlockquote().run(),
      },
      {
        id: "table",
        title: "Chèn bảng (tùy chọn hàng × cột)",
        description: "Tùy chỉnh số hàng và cột thay vì cố định 3×3",
        keywords: ["table", "bang", "grid", "o"],
        shortcut: "R×C",
        icon: Table,
        execute: (ed) => {
          if (onRequestTablePicker) {
            onRequestTablePicker();
            return;
          }
          ed.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
        },
      },
      {
        id: "divider",
        title: "Đường phân cách",
        description: "Ngăn cách các phần nội dung",
        keywords: ["hr", "divider", "line", "phan cach", "ke ngang"],
        shortcut: "---",
        icon: Minus,
        execute: (ed) => ed.chain().focus().setHorizontalRule().run(),
      },
      {
        id: "image",
        title: "Chèn ảnh",
        description: "Tải ảnh lên Supabase Storage",
        keywords: ["image", "img", "photo", "anh", "hinh"],
        shortcut: "IMG",
        icon: ImagePlus,
        execute: () => {
          onRequestImageUpload();
        },
      },
    ],
    [onRequestImageUpload, onRequestTablePicker],
  );

  const filteredItems = useMemo(() => {
    const q = normalizeText(slashState.query);
    if (!q) return items;
    return items.filter((item) => {
      if (normalizeText(item.title).includes(q)) return true;
      if (normalizeText(item.description).includes(q)) return true;
      return item.keywords.some((kw) => normalizeText(kw).includes(q));
    });
  }, [items, slashState.query]);

  const closeMenu = useCallback(() => {
    setSlashState((prev) => (prev.open ? { ...prev, open: false } : prev));
  }, []);

  const runItem = useCallback(
    (item: SlashCommandItem) => {
      if (!editor) return;
      editor
        .chain()
        .focus()
        .deleteRange({ from: slashState.from, to: slashState.to })
        .run();
      item.execute(editor);
      closeMenu();
    },
    [closeMenu, editor, slashState.from, slashState.to],
  );

  useEffect(() => {
    if (!editor) return;

    const evaluateSlash = () => {
      if (!editor.isEditable || editor.isDestroyed) {
        closeMenu();
        return;
      }

      const { selection } = editor.state;
      if (!selection.empty || editor.isActive("codeBlock")) {
        closeMenu();
        return;
      }

      const { $from, from: cursorPos } = selection;
      const textBefore = $from.parent.textBetween(
        0,
        $from.parentOffset,
        "\0",
        "\ufffc",
      );

      const match = /(?:^|\s)\/([^\s/]*)$/.exec(textBefore);
      if (!match) {
        closeMenu();
        return;
      }

      const query = match[1] ?? "";
      const slashStart = cursorPos - query.length - 1;

      try {
        const coords = editor.view.coordsAtPos(cursorPos);
        setSlashState({
          open: true,
          query,
          from: slashStart,
          to: cursorPos,
          coords: {
            top: coords.top,
            left: coords.left,
            bottom: coords.bottom,
          },
        });
        setSelectedIndex(0);
      } catch {
        closeMenu();
      }
    };

    editor.on("selectionUpdate", evaluateSlash);
    editor.on("update", evaluateSlash);
    editor.on("blur", closeMenu);

    return () => {
      editor.off("selectionUpdate", evaluateSlash);
      editor.off("update", evaluateSlash);
      editor.off("blur", closeMenu);
    };
  }, [closeMenu, editor]);

  useEffect(() => {
    if (!editor || !slashState.open) return;

    const dom = editor.view.dom;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!slashState.open) return;

      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeMenu();
        return;
      }

      if (filteredItems.length === 0) return;

      if (event.key === "ArrowDown") {
        event.preventDefault();
        event.stopPropagation();
        setSelectedIndex((prev) => (prev + 1) % filteredItems.length);
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        event.stopPropagation();
        setSelectedIndex(
          (prev) => (prev - 1 + filteredItems.length) % filteredItems.length,
        );
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        const chosen = filteredItems[selectedIndex] ?? filteredItems[0];
        if (chosen) runItem(chosen);
      }
    };

    dom.addEventListener("keydown", handleKeyDown, true);
    return () => {
      dom.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [closeMenu, editor, filteredItems, runItem, selectedIndex, slashState.open]);

  useEffect(() => {
    if (!slashState.open || !menuRef.current) return;
    const activeEl = menuRef.current.querySelector<HTMLElement>(
      `[data-slash-index="${selectedIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex, slashState.open]);

  if (!slashState.open) return null;

  const viewportHeight =
    typeof window !== "undefined" ? window.innerHeight : 800;
  const viewportWidth =
    typeof window !== "undefined" ? window.innerWidth : 1200;

  const menuWidth = 272;
  const estimatedHeight = 320;
  const openUpward = slashState.coords.bottom + estimatedHeight > viewportHeight - 16;
  const left = Math.max(
    12,
    Math.min(slashState.coords.left, viewportWidth - menuWidth - 12),
  );
  const top = openUpward
    ? Math.max(12, slashState.coords.top - estimatedHeight - 6)
    : slashState.coords.bottom + 6;

  return (
    <div
      ref={menuRef}
      role="listbox"
      aria-label="Chèn khối nội dung"
      style={{ top: `${top}px`, left: `${left}px`, width: `${menuWidth}px` }}
      className="fixed z-50 max-h-80 overflow-y-auto rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] p-1.5 shadow-[0_10px_30px_rgba(24,24,27,0.10),0_1px_3px_rgba(24,24,27,0.06)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.50)]"
    >
      <div className="px-2 pb-1 pt-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
        Khối nội dung
      </div>

      {filteredItems.length === 0 ? (
        <div className="px-2.5 py-3 text-xs text-[var(--color-ink-muted)]">
          Không tìm thấy lệnh phù hợp với &ldquo;/{slashState.query}&rdquo;
        </div>
      ) : (
        <div className="space-y-0.5">
          {filteredItems.map((item, idx) => {
            const Icon = item.icon;
            const active = idx === selectedIndex;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={active}
                data-slash-index={idx}
                onMouseDown={(e) => {
                  // Ngăn editor mất selection trước khi thực thi lệnh
                  e.preventDefault();
                  runItem(item);
                }}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={`flex w-full items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-left transition-colors duration-100 ${
                  active
                    ? "bg-[var(--color-primary-soft)] text-[var(--color-ink-primary)]"
                    : "text-[var(--color-ink-primary)] hover:bg-[var(--color-rail)]"
                }`}
              >
                <span
                  className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border ${
                    active
                      ? "border-[var(--color-primary)]/30 bg-[var(--color-surface)] text-[var(--color-primary)]"
                      : "border-[var(--color-border)] bg-[var(--color-canvas)] text-[var(--color-ink-secondary)]"
                  }`}
                >
                  <Icon className="h-4 w-4" strokeWidth={1.5} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold">
                    {item.title}
                  </div>
                  <div className="truncate text-[11px] text-[var(--color-ink-muted)]">
                    {item.description}
                  </div>
                </div>
                <kbd className="shrink-0 rounded-[4px] border border-[var(--color-border)] bg-[var(--color-canvas)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--color-ink-muted)]">
                  {item.shortcut}
                </kbd>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
