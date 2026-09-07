/** Bounded, non-evaluating reader. Offsets are UTF-16 character offsets, end exclusive. */
export function parseSExpression(text, { maxDepth = 128, maxNodes = 500_000, maxChars = 16_000_000 } = {}) {
  if (typeof text !== "string" || text.length > maxChars) throw new SyntaxError("Input exceeds parser size limit");
  const stack = [];
  let root = null, count = 0, i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const fail = (message) => { throw new SyntaxError(`${message} at character ${i}`); };
  const add = (node) => {
    if (++count > maxNodes) fail("Node limit exceeded");
    if (stack.length) stack.at(-1).items.push(node);
    else if (root) fail("Multiple roots");
    else root = node;
  };
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === ";") { while (i < text.length && text[i] !== "\n") i++; continue; }
    if (ch === "(") {
      if (stack.length >= maxDepth) fail("Depth limit exceeded");
      const node = { items: [], start: i++, end: null };
      add(node); stack.push(node); continue;
    }
    if (ch === ")") {
      if (!stack.length) fail("Unexpected closing parenthesis");
      const node = stack.pop(); node.end = ++i;
      if (!node.items.length || typeof node.items[0].value !== "string") fail("List requires a token");
      continue;
    }
    const start = i;
    let value = "";
    if (ch === '"') {
      i++;
      let closed = false;
      while (i < text.length) {
        const c = text[i++];
        if (c === '"') { closed = true; break; }
        if (c === "\\") {
          const escaped = text[i++];
          const escapes = { n: "\n", r: "\r", t: "\t", '"': '"', "\\": "\\" };
          if (!Object.hasOwn(escapes, escaped)) fail("Unsupported string escape");
          value += escapes[escaped];
        } else value += c;
      }
      if (!closed) fail("Unterminated string");
    } else {
      while (i < text.length && !/[\s();"]/.test(text[i])) value += text[i++];
      if (!value) fail("Invalid atom");
    }
    add({ value, start, end: i });
  }
  if (stack.length) fail("Unclosed list");
  if (!root?.items) fail("Expected a list root");
  return root;
}

export const tag = (node) => node?.items?.[0]?.value;
export const children = (node, name) => (node?.items ?? []).filter((item) => item.items && (name === undefined || tag(item) === name));
export const child = (node, name) => children(node, name)[0];
export const atoms = (node) => (node?.items ?? []).slice(1).filter((item) => !item.items).map((item) => item.value);
export const scalar = (node, name) => atoms(child(node, name))[0] ?? null;
export function numeric(value) {
  if (typeof value !== "string" || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}
