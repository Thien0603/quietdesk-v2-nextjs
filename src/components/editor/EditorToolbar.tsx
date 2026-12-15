"use client";

import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import {
  Bold,
  CheckSquare,
  Code,
  Code2,
  Columns3,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  Lightbulb,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Rows3,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Undo2,
  X,
} from "lucide-react";

const HINT_DISMISSED_KEY = "quietdesk-editor-hint-dismissed";

export interface EditorToolbarProps {
  editor: Editor | null;
  onRequestImageUpload: () => void;
  tablePickerOpen?: boolean;
  onTablePickerOpenChange?: (open: boolean) => void;
}

/**
 * Thanh công cụ soạn thảo cố định gọn gàng phía trên vùng viết,
 * kết hợp nút chèn ảnh trực tiếp, chọn kích thước bảng linh hoạt và dòng mẹo sử dụng.
 */
export function EditorToolbar({
  editor,
  onRequestImageUpload,
  tablePickerOpen: controlledTableOpen,
  onTablePickerOpenChange,
}: EditorToolbarProps) {
  const [internalTableOpen, setInternalTableOpen] = useState(false);
  const tableOpen = controlledTableOpen ?? internalTableOpen;
  const setTableOpen = (next: boolean) => {
    setInternalTableOpen(next);
    onTablePickerOpenChange?.(next);
  };

  const [hoverRows, setHoverRows] = useState(3);
  const [hoverCols, setHoverCols] = useState(3);
  const [customRows, setCustomRows] = useState(4);
  const [customCols, setCustomCols] = useState(3);
  const [withHeaderRow, setWithHeaderRow] = useState(true);
  const [hintDismissed, setHintDismissed] = useState(true);

  const tablePopoverRef = useRef<HTMLDivElement>(null);
  const onTableOpenChangeRef = useRef(onTablePickerOpenChange);
  onTableOpenChangeRef.current = onTablePickerOpenChange;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(HINT_DISMISSED_KEY);
      setHintDismissed(saved === "true");
    } catch {
      setHintDismissed(false);
    }
  }, []);

  useEffect(() => {
    if (!tableOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        tablePopoverRef.current &&
        !tablePopoverRef.current.contains(event.target as Node)
      ) {
        setInternalTableOpen(false);
        onTableOpenChangeRef.current?.(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setInternalTableOpen(false);
        onTableOpenChangeRef.current?.(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [tableOpen]);

  const activeState = useEditorState({
    editor,
    selector: ({ editor: instance }) => {
      if (!instance) {
        return {
          h1: false,
          h2: false,
          h3: false,
          bold: false,
          italic: false,
          strike: false,
          highlight: false,
          code: false,
          bulletList: false,
          orderedList: false,
          taskList: false,
          blockquote: false,
          codeBlock: false,
          table: false,
          canUndo: false,
          canRedo: false,
        };
      }
      return {
        h1: instance.isActive("heading", { level: 1 }),
        h2: instance.isActive("heading", { level: 2 }),
        h3: instance.isActive("heading", { level: 3 }),
        bold: instance.isActive("bold"),
        italic: instance.isActive("italic"),
        strike: instance.isActive("strike"),
        highlight: instance.isActive("highlight"),
        code: instance.isActive("code"),
        bulletList: instance.isActive("bulletList"),
        orderedList: instance.isActive("orderedList"),
        taskList: instance.isActive("taskList"),
        blockquote: instance.isActive("blockquote"),
        codeBlock: instance.isActive("codeBlock"),
        table: instance.isActive("table"),
        canUndo: instance.can().undo(),
        canRedo: instance.can().redo(),
      };
    },
  });

  if (!editor) return null;

  const insertCustomTable = (rows: number, cols: number) => {
    const safeRows = Math.min(Math.max(Math.round(rows) || 1, 1), 15);
    const safeCols = Math.min(Math.max(Math.round(cols) || 1, 1), 10);
    editor
      .chain()
      .focus()
      .insertTable({ rows: safeRows, cols: safeCols, withHeaderRow })
      .run();
    setTableOpen(false);
  };

  const dismissHint = () => {
    setHintDismissed(true);
    try {
      window.localStorage.setItem(HINT_DISMISSED_KEY, "true");
    } catch {
      // Bo qua loi storage
    }
  };

  const btnClass = (active: boolean, disabled = false) =>
    `inline-flex h-7 min-w-7 items-center justify-center rounded-[6px] px-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-primary)] ${
      disabled
        ? "cursor-not-allowed opacity-35 text-[var(--color-ink-muted)]"
        : active
          ? "bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
          : "text-[var(--color-ink-secondary)] hover:bg-[var(--color-rail)] hover:text-[var(--color-ink-primary)]"
    }`;

  return (
    <div
      data-editor-toolbar="true"
      className="tdtu-no-print sticky top-12 z-20 mb-5 border-b border-[var(--color-border)] bg-[var(--color-canvas)]/95 pb-2.5 pt-2 backdrop-blur-sm"
    >
      <div className="flex flex-wrap items-center gap-1 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] p-1.5 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
        {/* Hoàn tác / Làm lại */}
        <button
          type="button"
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!activeState?.canUndo}
          title="Hoàn tác (Ctrl+Z)"
          aria-label="Hoàn tác"
          className={btnClass(false, !activeState?.canUndo)}
        >
          <Undo2 className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!activeState?.canRedo}
          title="Làm lại (Ctrl+Y)"
          aria-label="Làm lại"
          className={btnClass(false, !activeState?.canRedo)}
        >
          <Redo2 className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>

        <span className="mx-0.5 h-4 w-px bg-[var(--color-border)]" aria-hidden="true" />

        {/* Tiêu đề H1 - H3 */}
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          title="Tiêu đề 1 (# )"
          aria-label="Tiêu đề 1"
          aria-pressed={activeState?.h1}
          className={btnClass(Boolean(activeState?.h1))}
        >
          <Heading1 className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          title="Tiêu đề 2 (## )"
          aria-label="Tiêu đề 2"
          aria-pressed={activeState?.h2}
          className={btnClass(Boolean(activeState?.h2))}
        >
          <Heading2 className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          title="Tiêu đề 3 (### )"
          aria-label="Tiêu đề 3"
          aria-pressed={activeState?.h3}
          className={btnClass(Boolean(activeState?.h3))}
        >
          <Heading3 className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>

        <span className="mx-0.5 h-4 w-px bg-[var(--color-border)]" aria-hidden="true" />

        {/* Định dạng chữ */}
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="In đậm (Ctrl+B)"
          aria-label="In đậm"
          aria-pressed={activeState?.bold}
          className={btnClass(Boolean(activeState?.bold))}
        >
          <Bold className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="In nghiêng (Ctrl+I)"
          aria-label="In nghiêng"
          aria-pressed={activeState?.italic}
          className={btnClass(Boolean(activeState?.italic))}
        >
          <Italic className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleStrike().run()}
          title="Gạch ngang chữ"
          aria-label="Gạch ngang chữ"
          aria-pressed={activeState?.strike}
          className={btnClass(Boolean(activeState?.strike))}
        >
          <Strikethrough className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHighlight().run()}
          title="Tô sáng (Highlight)"
          aria-label="Tô sáng"
          aria-pressed={activeState?.highlight}
          className={btnClass(Boolean(activeState?.highlight))}
        >
          <Highlighter className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleCode().run()}
          title="Mã nội dòng (`code`)"
          aria-label="Mã nội dòng"
          aria-pressed={activeState?.code}
          className={btnClass(Boolean(activeState?.code))}
        >
          <Code className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>

        <span className="mx-0.5 h-4 w-px bg-[var(--color-border)]" aria-hidden="true" />

        {/* Danh sách & khối */}
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          title="Danh sách gạch đầu dòng (- )"
          aria-label="Danh sách gạch đầu dòng"
          aria-pressed={activeState?.bulletList}
          className={btnClass(Boolean(activeState?.bulletList))}
        >
          <List className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          title="Danh sách đánh số (1. )"
          aria-label="Danh sách đánh số"
          aria-pressed={activeState?.orderedList}
          className={btnClass(Boolean(activeState?.orderedList))}
        >
          <ListOrdered className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleTaskList().run()}
          title="Checklist việc cần làm (- [ ] )"
          aria-label="Checklist việc cần làm"
          aria-pressed={activeState?.taskList}
          className={btnClass(Boolean(activeState?.taskList))}
        >
          <CheckSquare className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          title="Trích dẫn / Callout (> )"
          aria-label="Trích dẫn"
          aria-pressed={activeState?.blockquote}
          className={btnClass(Boolean(activeState?.blockquote))}
        >
          <Quote className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          title="Khối mã nguồn (```)"
          aria-label="Khối mã nguồn"
          aria-pressed={activeState?.codeBlock}
          className={btnClass(Boolean(activeState?.codeBlock))}
        >
          <Code2 className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          title="Đường kẻ phân cách (---)"
          aria-label="Đường kẻ phân cách"
          className={btnClass(false)}
        >
          <Minus className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>

        <span className="mx-0.5 h-4 w-px bg-[var(--color-border)]" aria-hidden="true" />

        {/* Chèn bảng tùy chọn hàng x cột */}
        <div ref={tablePopoverRef} className="relative">
          <button
            type="button"
            onClick={() => setTableOpen(!tableOpen)}
            title="Chèn bảng (tùy chọn số hàng × cột)"
            aria-label="Chèn bảng"
            aria-expanded={tableOpen}
            className={`inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-xs font-medium transition-colors ${
              tableOpen || activeState?.table
                ? "bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
                : "text-[var(--color-ink-secondary)] hover:bg-[var(--color-rail)] hover:text-[var(--color-ink-primary)]"
            }`}
          >
            <TableIcon className="h-3.5 w-3.5" strokeWidth={1.6} />
            <span className="hidden sm:inline">Bảng</span>
          </button>

          {tableOpen && (
            <div className="absolute left-0 top-full z-40 mt-2 w-64 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 shadow-[0_12px_32px_rgba(24,24,27,0.14)]">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--color-ink-primary)]">
                  Chọn kích thước bảng
                </span>
                <span className="font-mono text-[11px] font-semibold text-[var(--color-primary)]">
                  {hoverRows} × {hoverCols}
                </span>
              </div>

              {/* Lưới chọn nhanh tối đa 8x8 */}
              <div
                className="grid grid-cols-8 gap-1 rounded-[6px] border border-[var(--color-border)] bg-[var(--color-canvas)] p-1.5"
                onMouseLeave={() => {
                  setHoverRows(3);
                  setHoverCols(3);
                }}
              >
                {Array.from({ length: 8 }).map((_, rIdx) =>
                  Array.from({ length: 8 }).map((__, cIdx) => {
                    const row = rIdx + 1;
                    const col = cIdx + 1;
                    const highlighted = row <= hoverRows && col <= hoverCols;
                    return (
                      <button
                        key={`${row}-${col}`}
                        type="button"
                        aria-label={`Chèn bảng ${row} hàng ${col} cột`}
                        onMouseEnter={() => {
                          setHoverRows(row);
                          setHoverCols(col);
                        }}
                        onClick={() => insertCustomTable(row, col)}
                        className={`h-4 w-4 rounded-[3px] border transition-colors ${
                          highlighted
                            ? "border-[var(--color-primary)] bg-[var(--color-primary)]/25"
                            : "border-[var(--color-border)] bg-[var(--color-surface)] hover:border-[var(--color-primary)]"
                        }`}
                      />
                    );
                  }),
                )}
              </div>

              {/* Nhập số hàng × cột tùy ý */}
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <label className="text-[11px] text-[var(--color-ink-secondary)]">
                  Số hàng (1–15)
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={customRows}
                    onChange={(e) =>
                      setCustomRows(Math.max(1, Math.min(15, Number(e.target.value) || 1)))
                    }
                    className="mt-1 h-7 w-full rounded-[6px] border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 text-xs text-[var(--color-ink-primary)]"
                  />
                </label>
                <label className="text-[11px] text-[var(--color-ink-secondary)]">
                  Số cột (1–10)
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={customCols}
                    onChange={(e) =>
                      setCustomCols(Math.max(1, Math.min(10, Number(e.target.value) || 1)))
                    }
                    className="mt-1 h-7 w-full rounded-[6px] border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 text-xs text-[var(--color-ink-primary)]"
                  />
                </label>
              </div>

              <label className="mt-2 flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--color-ink-secondary)]">
                <input
                  type="checkbox"
                  checked={withHeaderRow}
                  onChange={(e) => setWithHeaderRow(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--color-primary)]"
                />
                Có hàng tiêu đề ở trên cùng
              </label>

              <button
                type="button"
                onClick={() => insertCustomTable(customRows, customCols)}
                className="mt-2.5 inline-flex h-7 w-full items-center justify-center rounded-[6px] bg-[var(--color-primary)] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--color-primary-hover)]"
              >
                Chèn bảng {customRows} × {customCols}
              </button>
            </div>
          )}
        </div>

        {/* Nút Chèn ảnh lộ rõ */}
        <button
          type="button"
          onClick={onRequestImageUpload}
          title="Tải ảnh từ máy lên và chèn vào ghi chú"
          aria-label="Chèn ảnh"
          className="ml-auto inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-[var(--color-primary)]/25 bg-[var(--color-primary-soft)] px-2.5 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--color-primary)] hover:text-white"
        >
          <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span>Ảnh</span>
        </button>
      </div>

      {/* Thanh thao tác nhanh khi con trỏ đang nằm trong bảng */}
      {activeState?.table && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1 rounded-[8px] border border-[var(--color-border)] bg-[var(--color-rail)] px-2 py-1 text-[11px] text-[var(--color-ink-secondary)]">
          <span className="mr-1 font-semibold text-[var(--color-ink-primary)]">
            Thao tác bảng:
          </span>
          <button
            type="button"
            onClick={() => editor.chain().focus().addRowAfter().run()}
            className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 hover:bg-[var(--color-surface)] hover:text-[var(--color-ink-primary)]"
          >
            <Rows3 className="h-3 w-3" /> + Hàng
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().deleteRow().run()}
            className="rounded-[5px] px-1.5 py-0.5 hover:bg-[var(--color-surface)] hover:text-[var(--color-ink-primary)]"
          >
            - Hàng
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().addColumnAfter().run()}
            className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 hover:bg-[var(--color-surface)] hover:text-[var(--color-ink-primary)]"
          >
            <Columns3 className="h-3 w-3" /> + Cột
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().deleteColumn().run()}
            className="rounded-[5px] px-1.5 py-0.5 hover:bg-[var(--color-surface)] hover:text-[var(--color-ink-primary)]"
          >
            - Cột
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().deleteTable().run()}
            className="ml-auto inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)]"
          >
            <Trash2 className="h-3 w-3" /> Xóa bảng
          </button>
        </div>
      )}

      {/* Dòng gợi ý (Hint) cho người dùng mới */}
      {!hintDismissed && (
        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-[8px] border border-[var(--color-border)] bg-[var(--color-rail)]/70 px-2.5 py-1 text-[11px] text-[var(--color-ink-secondary)]">
          <div className="flex min-w-0 items-center gap-1.5">
            <Lightbulb
              className="h-3.5 w-3.5 shrink-0 text-[var(--color-primary)]"
              strokeWidth={1.6}
            />
            <span className="truncate">
              Mẹo: Gõ <kbd className="rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-1 font-mono text-[10px]">/</kbd> để mở menu khối, bôi đen chữ để định dạng nhanh, hoặc dán (<kbd className="rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-1 font-mono text-[10px]">Ctrl+V</kbd>) / kéo-thả ảnh vào trang.
            </span>
          </div>
          <button
            type="button"
            onClick={dismissHint}
            aria-label="Ẩn gợi ý"
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--color-ink-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink-primary)]"
          >
            <X className="h-3 w-3" strokeWidth={1.7} />
          </button>
        </div>
      )}
    </div>
  );
}
