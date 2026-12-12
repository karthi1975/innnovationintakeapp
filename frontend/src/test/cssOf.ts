/**
 * Test support: the CSS rules that apply to an element, read from the style sheets Griffel injected, with the
 * media query each rule sits in. jsdom does not run media queries, so layout that depends on a breakpoint
 * (a sticky column on wide screens) is checked from the rules themselves.
 */
export interface AppliedRule {
  /** The media condition text, or '' for an unconditional rule. */
  media: string;
  css: string;
  /** The selector text of the rule, for example `.f1abc[aria-disabled="true"]:hover`. */
  selector: string;
}

export function rulesFor(el: Element): AppliedRule[] {
  const classes = new Set(Array.from(el.classList));
  const out: AppliedRule[] = [];
  const visit = (rules: CSSRuleList, media: string): void => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSMediaRule) visit(rule.cssRules, rule.conditionText);
      else if (rule instanceof CSSStyleRule) {
        const hit = Array.from(classes).some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(rule.selectorText));
        if (hit) out.push({ media, css: rule.style.cssText, selector: rule.selectorText });
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      visit(sheet.cssRules, '');
    } catch {
      // a sheet that cannot be read has no rules for us
    }
  }
  return out;
}

/** True when some rule on the element (in the given media, or anywhere when omitted) sets `property: value`. */
export function has(el: Element, property: string, value: string, media?: RegExp): boolean {
  return rulesFor(el).some((r) => (media ? media.test(r.media) : true) && new RegExp(`(^|;\\s*)${property}:\\s*${value}`).test(r.css));
}
