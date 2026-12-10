// Factory for import-boundary rules. Each rule is a fixed list of forbidden patterns.
//
// A pattern entry is { test, message, kind? }:
//   test   RegExp tested against the raw specifier and, for relative specifiers, against the
//          repo-relative resolved path without extension (posix separators).
//   kind   'specifier' (default: either form), 'nonRelative' (any bare specifier, test ignored),
//          or 'resolvedOnly' (only the resolved path of a relative import).
// `allow` is an optional RegExp list; a specifier or resolved path matching any is exempt.
import path from 'node:path';

const EXT = /\.(?:[cm]?[jt]sx?|json)$/;

function resolveRelative(specifier, filename, cwd) {
  const abs = path.resolve(path.dirname(filename), specifier);
  return path.relative(cwd, abs).split(path.sep).join('/').replace(EXT, '');
}

export function createRestrictImports({ description, entries, allow = [] }) {
  return {
    meta: {
      type: 'problem',
      docs: { description },
      schema: [],
      messages: { forbidden: '{{message}} (import of "{{specifier}}")' },
    },
    create(context) {
      const filename = context.filename;
      const cwd = context.cwd;

      function check(node, specifier) {
        if (typeof specifier !== 'string') return;
        const relative = specifier.startsWith('.');
        const resolved = relative ? resolveRelative(specifier, filename, cwd) : null;
        const forms = resolved === null ? [specifier] : [specifier, resolved];
        if (allow.some((re) => forms.some((f) => re.test(f)))) return;
        for (const entry of entries) {
          const kind = entry.kind ?? 'specifier';
          const hit =
            kind === 'nonRelative'
              ? !relative
              : kind === 'resolvedOnly'
                ? resolved !== null && entry.test.test(resolved)
                : forms.some((f) => entry.test.test(f));
          if (hit) {
            context.report({ node, messageId: 'forbidden', data: { message: entry.message, specifier } });
            return;
          }
        }
      }

      return {
        ImportDeclaration: (node) => check(node, node.source.value),
        ExportAllDeclaration: (node) => check(node, node.source.value),
        ExportNamedDeclaration: (node) => node.source && check(node, node.source.value),
        ImportExpression: (node) => node.source.type === 'Literal' && check(node, node.source.value),
        CallExpression: (node) => {
          if (
            node.callee.type === 'Identifier' &&
            node.callee.name === 'require' &&
            node.arguments[0]?.type === 'Literal'
          ) {
            check(node, node.arguments[0].value);
          }
        },
      };
    },
  };
}
