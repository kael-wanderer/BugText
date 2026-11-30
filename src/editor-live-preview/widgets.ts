import { EditorView, WidgetType } from "@codemirror/view";
import { isRelativeImageSrc } from "../image-insert";

/** Image sources Live Preview draws: https, or a path relative to the note. Anything else stays source. */
export function isLiveImageSrc(src: string): boolean {
  return /^https:\/\/[^\s]+$/i.test(src) || isRelativeImageSrc(src);
}

export class BulletWidget extends WidgetType {
  eq(): boolean { return true; }
  toDOM(): HTMLElement {
    const node = document.createElement("span");
    node.className = "cm-live-bullet";
    node.textContent = "•";
    node.setAttribute("aria-hidden", "true");
    return node;
  }
}

export class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean, readonly label: string, readonly toggle: (view: EditorView, pos: number) => void) { super(); }
  eq(other: CheckboxWidget): boolean { return other.checked === this.checked && other.label === this.label; }
  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "cm-live-task";
    box.checked = this.checked;
    box.setAttribute("aria-label", this.label);
    // Mousedown, not click: the caret must not move onto the line first.
    box.addEventListener("mousedown", event => {
      event.preventDefault();
      this.toggle(view, view.posAtDOM(box));
    });
    box.addEventListener("click", event => event.preventDefault());
    return box;
  }
  ignoreEvent(): boolean { return true; }
}

export class RuleWidget extends WidgetType {
  eq(): boolean { return true; }
  toDOM(): HTMLElement {
    const node = document.createElement("span");
    node.className = "cm-live-rule";
    node.setAttribute("role", "separator");
    return node;
  }
}

export class LabelWidget extends WidgetType {
  constructor(readonly text: string) { super(); }
  eq(other: LabelWidget): boolean { return other.text === this.text; }
  toDOM(): HTMLElement {
    const node = document.createElement("span");
    node.className = "cm-live-callout-label";
    node.textContent = this.text;
    return node;
  }
}

export class ImageWidget extends WidgetType {
  constructor(readonly src: string, readonly alt: string, readonly resolve: (src: string) => Promise<string | null>) { super(); }
  eq(other: ImageWidget): boolean { return other.src === this.src && other.alt === this.alt; }
  toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("span");
    wrap.className = "cm-live-image";
    const missing = () => {
      const note = document.createElement("span");
      note.className = "cm-live-image-missing";
      note.textContent = `Image not found · ${this.src}`;
      wrap.replaceChildren(note);
      view.requestMeasure();
    };
    const img = document.createElement("img");
    img.alt = this.alt;
    if (this.alt) img.title = this.alt;
    img.addEventListener("load", () => view.requestMeasure(), { once: true });
    img.addEventListener("error", missing, { once: true });
    wrap.append(img);
    void this.resolve(this.src).then(url => { if (url) img.src = url; else missing(); }, missing);
    return wrap;
  }
  get estimatedHeight(): number { return 200; }
}

export class MathWidget extends WidgetType {
  constructor(readonly tex: string, readonly render: (tex: string) => string) { super(); }
  eq(other: MathWidget): boolean { return other.tex === this.tex; }
  toDOM(): HTMLElement {
    const node = document.createElement("span");
    node.className = "cm-live-math";
    // `render` returns sanitized KaTeX output.
    node.innerHTML = this.render(this.tex);
    return node;
  }
  ignoreEvent(): boolean { return false; }
}
