// ADR-5 layer 4: every local-only module must export the sentinel so the CI bundle scan
// can prove it never shipped. The string VALUE matters (minifiers drop names, not strings):
//   export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';
export const SENTINEL = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

export const requireLocalOnlySentinel = {
  meta: {
    type: 'problem',
    docs: { description: 'Local-only modules must export the deploy-blocking sentinel string.' },
    schema: [],
    messages: {
      missing: `Local-only module must contain: export const ${SENTINEL} = '${SENTINEL}';`,
    },
  },
  create(context) {
    return {
      Program(program) {
        const found = program.body.some(
          (node) =>
            node.type === 'ExportNamedDeclaration' &&
            node.declaration?.type === 'VariableDeclaration' &&
            node.declaration.declarations.some(
              (d) =>
                d.id.type === 'Identifier' &&
                d.id.name === SENTINEL &&
                d.init?.type === 'Literal' &&
                d.init.value === SENTINEL,
            ),
        );
        if (!found) context.report({ node: program, messageId: 'missing' });
      },
    };
  },
};
