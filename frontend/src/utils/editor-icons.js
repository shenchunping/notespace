/**
 * 编辑器工具条统一图标。
 *
 * 图标来自 Lucide（https://lucide.dev），基于 ISC License 授权：
 * Copyright (c) Lucide Contributors. Permission to use, copy, modify, and/or
 * distribute this software for any purpose with or without fee is hereby
 * granted, provided that the above copyright notice and this permission
 * notice appear in all copies.
 */
import { h, render } from "vue";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Captions,
  Check,
  ChevronDown,
  Crop,
  Download,
  Ellipsis,
  Eye,
  Focus,
  Grid2x2,
  ImageUp,
  Layers,
  Link,
  Maximize2,
  Merge,
  Minimize2,
  MoveHorizontal,
  PaintBucket,
  PanelTop,
  Pencil,
  RotateCcw,
  RotateCw,
  Scaling,
  Split,
  Square,
  Trash2,
  WholeWord,
} from "lucide-vue-next";

export const EDITOR_ICONS = {
  "table-width": MoveHorizontal,
  maximize: Maximize2,
  minimize: Minimize2,
  "table-grid": Grid2x2,
  "table-header": PanelTop,
  "chevron-down": ChevronDown,
  check: Check,
  "cell-fill": PaintBucket,
  align: AlignLeft,
  "merge-cells": Merge,
  "split-cells": Split,
  "more-horizontal": Ellipsis,
  "align-left": AlignLeft,
  "align-center": AlignCenter,
  "align-right": AlignRight,
  "image-size": Scaling,
  caption: Captions,
  "image-replace": ImageUp,
  "alt-text": WholeWord,
  link: Link,
  ratio: Crop,
  focus: Focus,
  "image-border": Square,
  shadow: Layers,
  rotate: RotateCw,
  download: Download,
  reset: RotateCcw,
  trash: Trash2,
  eye: Eye,
  pencil: Pencil,
};

const ICON_PROPS = { "stroke-width": 1.6, class: "ns-editor-icon", "aria-hidden": "true" };

function iconNode(name, size) {
  const icon = EDITOR_ICONS[name];
  if (!icon) return null;
  return h(icon, { ...ICON_PROPS, size });
}

export function renderEditorIcon(container, name, size = 16) {
  if (!container) return;
  const node = iconNode(name, size);
  if (!node) return;
  render(node, container);
}

const markupCache = new Map();

export function editorIconMarkup(name, size = 16) {
  if (!EDITOR_ICONS[name] || typeof document === "undefined") return "";
  const key = `${name}:${size}`;
  if (markupCache.has(key)) return markupCache.get(key);
  const host = document.createElement("div");
  const node = iconNode(name, size);
  if (!node) return "";
  render(node, host);
  const markup = host.innerHTML;
  render(null, host);
  markupCache.set(key, markup);
  return markup;
}
