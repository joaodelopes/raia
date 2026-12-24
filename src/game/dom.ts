/** Pequenas ajudas para fazer os painéis em HTML. */
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
/** Há rato? (Com o dedo não se aponta sem tocar, por isso mostra-se de outra maneira.) */
export const fine = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
/** Elemento com um símbolo SVG (os desenhos são nossos, em icons.ts e medals.ts). */
export const icon = (svg: string, cls = 'ic') => { const e = el('i', cls); e.innerHTML = svg; return e; };
export const button = (cls: string, label: string, onclick: () => void, svg?: string, title?: string) => {
  const b = el('button', cls);
  if (svg) b.append(icon(svg));
  if (label) b.append(el('span', '', label));
  if (title) { b.title = title; b.setAttribute('aria-label', title); }
  b.onclick = onclick;
  return b;
};
