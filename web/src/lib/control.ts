/** Natures of control (Companies House codes) in plain English. */

interface Part {
  text: string;
  how: Set<string>;
}

const HOW: Record<string, string> = { person: "in person", trust: "as a trustee", firm: "through a firm" };
const ORDER = ["person", "trust", "firm"];

function list(items: string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** How a right is held, after its text. In person only: nothing. Otherwise " as a trustee"
 * or " as a trustee and through a firm"; with in person too ": in person, as a trustee and
 * through a firm". */
function ways(how: Set<string>): string {
  const sorted = ORDER.filter((h) => how.has(h));
  if (!sorted.length || (sorted.length === 1 && sorted[0] === "person")) return "";
  // A colon only when "in person" is one of the ways: "as a trustee and through a firm" reads on
  if (!sorted.includes("person")) return ` ${list(sorted.map((h) => HOW[h]))}`;
  return `: ${list(sorted.map((h) => HOW[h]))}`;
}

/** "owns 75-100% of shares and votes; can appoint the board: in person, as a trustee and
 * through a firm" */
export function summariseControl(codes: string[]): string {
  const ranges: Record<string, { shares?: string; votes?: string; surplus?: string }> = {};
  const parts = new Map<string, Part>();
  const add = (key: string, text: string, how: string) => {
    const part = parts.get(key) ?? { text, how: new Set<string>() };
    part.how.add(how);
    parts.set(key, part);
  };
  for (const code of codes) {
    const plain = code.replace(/-(limited-liability-partnership|registered-overseas-entity)$/, "");
    const how = /-as-(trust|firm)(?:-|$)/.exec(plain)?.[1] ?? "person";
    const base = plain.replace(/-as-(trust|firm)/, "");
    const range = /(\d+)-to-(\d+)-percent/.exec(base);
    const span = range ? `${range[1]}-${range[2]}%` : "";
    if (base.startsWith("ownership-of-shares") || base.startsWith("right-to-share-surplus-assets") ||
        base.startsWith("part-right-to-share-surplus-assets") || base.startsWith("voting-rights")) {
      const kind = base.startsWith("ownership-of-shares") ? "shares" : base.startsWith("voting-rights") ? "votes" : "surplus";
      ranges[span] = { ...ranges[span], [kind]: span };
      add(`range:${span}:${kind}`, "", how);
    } else if (base === "right-to-appoint-and-remove-directors") add("board", "can appoint the board", how);
    else if (base === "right-to-appoint-and-remove-members") add("members", "can appoint the members", how);
    else if (base === "right-to-appoint-and-remove-person") add("person", "can appoint the person who manages it", how);
    else if (base === "significant-influence-or-control") add("influence", "has significant influence or control", how);
    else add(base, base.replace(/-/g, " ").replace(/(\d+) to (\d+) percent/, "$1-$2%"), how);
  }
  const out: string[] = [];
  for (const [span, kinds] of Object.entries(ranges)) {
    const owned = [kinds.shares && "shares", kinds.votes && "votes"].filter(Boolean).join(" and ");
    const hows = new Set<string>();
    for (const k of ["shares", "votes", "surplus"]) parts.get(`range:${span}:${k}`)?.how.forEach((h) => hows.add(h));
    const suffix = ways(hows);
    if (owned) out.push(`owns ${span} of ${owned}${suffix}`);
    if (kinds.surplus) out.push(`has a right to ${span} of surplus assets${suffix}`);
  }
  for (const [key, part] of parts) {
    if (key.startsWith("range:")) continue;
    out.push(part.text + ways(part.how));
  }
  return out.join("; ");
}
