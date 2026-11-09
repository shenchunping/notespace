import { $prose } from "@milkdown/kit/utils";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";

export const LIST_ITEM_FOLDABLE_CLASS = "list-item-foldable";
export const LIST_ITEM_FOLDED_CLASS = "list-item-folded";

/*
 * 折叠样式由编辑器组件补充：
 * .ProseMirror li.list-item-folded > ul,
 * .ProseMirror li.list-item-folded > ol { display: none; }
 * 折叠按钮由 .ProseMirror li.list-item-foldable::before 绘制。
 */
export const listFoldSelectors = {
  foldedList: `.ProseMirror li.${LIST_ITEM_FOLDED_CLASS} > ul, .ProseMirror li.${LIST_ITEM_FOLDED_CLASS} > ol`,
  toggleButton: `.ProseMirror li.${LIST_ITEM_FOLDABLE_CLASS}::before`,
};

export const listFoldPluginKey = new PluginKey("list-fold");

// 点击 li 左侧这段区域视为点击折叠按钮，需要与 CSS 中 ::before 的位置保持一致（left: -20px，宽 14px）。
const FOLD_HIT_LEFT = -22;
const FOLD_HIT_RIGHT = 0;

function isFoldableItem(node) {
  if (node.type.name !== "list_item" || node.childCount < 2) return false;
  // 只有末尾带子列表的列表项才可折叠，多段落的列表项不会被误判。
  const last = node.lastChild;
  return last?.type.name === "bullet_list" || last?.type.name === "ordered_list";
}

function itemPosFromDom(view, element) {
  const $pos = view.state.doc.resolve(view.posAtDOM(element, 0));
  let depth = $pos.depth;
  while (depth > 0 && $pos.node(depth).type.name !== "list_item") {
    depth -= 1;
  }
  if (!depth) return null;
  return { pos: $pos.before(depth), node: $pos.node(depth) };
}

function buildDecorations(state) {
  const folded = listFoldPluginKey.getState(state).folded;
  const decorations = [];
  state.doc.descendants((node, pos) => {
    if (!isFoldableItem(node)) return;
    const classes = [LIST_ITEM_FOLDABLE_CLASS];
    if (folded.has(pos)) classes.push(LIST_ITEM_FOLDED_CLASS);
    decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: classes.join(" ") }));
  });
  return DecorationSet.create(state.doc, decorations);
}

export const listFoldPlugin = $prose(
  () =>
    new Plugin({
      key: listFoldPluginKey,
      state: {
        init: () => ({ folded: new Set() }),
        apply(tr, value) {
          if (tr.docChanged) return value.folded.size ? { folded: new Set() } : value;
          const meta = tr.getMeta(listFoldPluginKey);
          if (!meta || meta.type !== "toggle") return value;
          const folded = new Set(value.folded);
          if (folded.has(meta.pos)) {
            folded.delete(meta.pos);
          } else {
            folded.add(meta.pos);
          }
          return { folded };
        },
      },
      props: {
        decorations(state) {
          return buildDecorations(state);
        },
        handleDOMEvents: {
          click(view, event) {
            if (event.button !== 0) return false;
            const target = event.target;
            if (!target || typeof target.closest !== "function") return false;
            const item = target.closest("li");
            if (!item) return false;
            const rect = item.getBoundingClientRect();
            const offsetX = event.clientX - rect.left;
            if (offsetX < FOLD_HIT_LEFT || offsetX > FOLD_HIT_RIGHT) return false;

            const found = itemPosFromDom(view, item);
            if (!found || !isFoldableItem(found.node)) return false;

            view.dispatch(
              view.state.tr.setMeta(listFoldPluginKey, { type: "toggle", pos: found.pos })
            );
            event.preventDefault();
            return true;
          },
        },
      },
    })
);
