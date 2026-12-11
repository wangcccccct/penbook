type DomHelperWindow=Window & {createEl?:typeof createEl};

/** A detached DOM element in its canvas/view's own window, including pop-outs. */
export function ownerElement<K extends keyof HTMLElementTagNameMap>(doc:Document,tag:K):HTMLElementTagNameMap[K]{
  // Obsidian helpers on a detached fragment keep the exact owner document
  // without inserting a scratch renderer into the visible page.
  const fragment=doc.createDocumentFragment();
  const win=doc.defaultView as DomHelperWindow|null;
  const element=typeof fragment.createEl==='function'?fragment.createEl(tag):
    typeof win?.createEl==='function'?win.createEl(tag):createEl(tag);
  // Retain the requested owner if the host hasn't yet extended a secondary realm.
  return element.ownerDocument===doc?element:doc.adoptNode(element);
}
