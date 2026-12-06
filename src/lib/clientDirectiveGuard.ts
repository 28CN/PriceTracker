import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

/**
 * Hooks and React APIs that only work inside a Client Component ('use client').
 * Keep this list in sync with any new client-only hooks introduced in the app.
 */
export const CLIENT_ONLY_HOOKS = new Set([
  // React client hooks & context APIs
  'useState',
  'useEffect',
  'useLayoutEffect',
  'useInsertionEffect',
  'useReducer',
  'useContext',
  'useRef',
  'useMemo',
  'useCallback',
  'useId',
  'useSyncExternalStore',
  'useTransition',
  'useDeferredValue',
  'useImperativeHandle',
  'useDebugValue',
  'useOptimistic',
  'useActionState',
  'createContext',
  // Next.js client navigation hooks
  'useRouter',
  'usePathname',
  'useSearchParams',
  'useParams',
  'useSelectedLayoutSegment',
  'useSelectedLayoutSegments',
  // App client hooks
  'useCurrency',
  'useCountUp',
  'useInstallPrompt',
  'useForYou'
]);

const CLIENT_HOOK_MODULES = new Set(['react', 'next/navigation']);
const HOOK_NAME_PATTERN = /^use[A-Z]/;

export type ClientDirectiveViolation = {
  file: string;
  line: number;
  hook: string;
  reason: string;
};

/** Returns true when a file has a leading `'use client'` directive in its directive prologue. */
export function hasUseClientDirective(sourceFile: ts.SourceFile): boolean {
  for (const statement of sourceFile.statements) {
    if (ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression)) {
      if (statement.expression.text === 'use client') {
        return true;
      }
      continue;
    }
    break;
  }
  return false;
}

function parseSourceFile(filePath: string, code: string): ts.SourceFile {
  const kind = filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(filePath, code, ts.ScriptTarget.Latest, true, kind);
}

function resolveLocalModule(
  specifier: string,
  fromFile: string,
  srcRoot: string,
  clientFiles: ReadonlySet<string>
): string | null {
  let base: string;
  if (specifier.startsWith('@/')) {
    base = path.join(srcRoot, specifier.slice(2));
  } else if (specifier.startsWith('.')) {
    base = path.resolve(path.dirname(fromFile), specifier);
  } else {
    return null;
  }

  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx')
  ];
  for (const candidate of candidates) {
    const normalized = path.normalize(candidate);
    if (clientFiles.has(normalized) || existsSync(normalized)) {
      return normalized;
    }
  }
  return null;
}

type ImportBindings = {
  /** Local identifier name -> original imported hook name (e.g. `useCur` -> `useCurrency`). */
  directHooks: Map<string, string>;
  /** Local namespace/default identifier name -> module specifier (e.g. `React` -> `react`). */
  namespaces: Map<string, string>;
};

function collectImportBindings(
  sourceFile: ts.SourceFile,
  filePath: string,
  srcRoot: string,
  clientFiles: ReadonlySet<string>
): ImportBindings {
  const directHooks = new Map<string, string>();
  const namespaces = new Map<string, string>();

  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const clause = statement.importClause;
    if (!clause || clause.isTypeOnly) continue;
    if (!ts.isStringLiteral(statement.moduleSpecifier)) continue;

    const specifier = statement.moduleSpecifier.text;
    const resolvedLocal = resolveLocalModule(specifier, filePath, srcRoot, clientFiles);
    const isClientModule =
      CLIENT_HOOK_MODULES.has(specifier) ||
      (resolvedLocal !== null && clientFiles.has(resolvedLocal));

    if (clause.name && isClientModule) {
      namespaces.set(clause.name.text, specifier);
    }

    const bindings = clause.namedBindings;
    if (!bindings) continue;

    if (ts.isNamespaceImport(bindings)) {
      if (isClientModule) {
        namespaces.set(bindings.name.text, specifier);
      }
      continue;
    }

    if (ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        if (element.isTypeOnly) continue;
        const importedName = element.propertyName?.text ?? element.name.text;
        const localName = element.name.text;
        if (
          CLIENT_ONLY_HOOKS.has(importedName) ||
          (isClientModule && HOOK_NAME_PATTERN.test(importedName))
        ) {
          directHooks.set(localName, importedName);
        }
      }
    }
  }

  return { directHooks, namespaces };
}

/**
 * Inspects a single TypeScript/TSX source string for client-hook calls without `'use client'`.
 * Comments, string literals, `import type`, and type-only references are ignored via the TS AST.
 */
export function findClientDirectiveViolationsInSource(
  filePath: string,
  code: string,
  options: {
    srcRoot?: string;
    clientFiles?: ReadonlySet<string>;
  } = {}
): ClientDirectiveViolation[] {
  const sourceFile = parseSourceFile(filePath, code);
  if (hasUseClientDirective(sourceFile)) {
    return [];
  }

  const srcRoot = options.srcRoot ?? path.resolve('src');
  const clientFiles = options.clientFiles ?? new Set<string>();
  const { directHooks, namespaces } = collectImportBindings(
    sourceFile,
    filePath,
    srcRoot,
    clientFiles
  );

  const violations: ClientDirectiveViolation[] = [];
  const seen = new Set<string>();

  function record(node: ts.Node, hook: string, reason: string) {
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    const key = `${line}:${hook}`;
    if (seen.has(key)) return;
    seen.add(key);
    violations.push({
      file: filePath,
      line: line + 1,
      hook,
      reason
    });
  }

  function visit(node: ts.Node) {
    // Never inspect type annotations, interfaces, or type aliases.
    if (ts.isTypeNode(node) || ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) {
      return;
    }

    if (ts.isCallExpression(node)) {
      const expr = node.expression;
      if (ts.isIdentifier(expr)) {
        const importedHook = directHooks.get(expr.text);
        if (importedHook) {
          record(
            expr,
            importedHook,
            `calls client hook '${importedHook}' without a leading 'use client' directive`
          );
        } else if (CLIENT_ONLY_HOOKS.has(expr.text)) {
          record(
            expr,
            expr.text,
            `calls client hook '${expr.text}' without a leading 'use client' directive`
          );
        }
      } else if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression)) {
        const target = expr.expression.text;
        const prop = expr.name.text;
        const moduleName = namespaces.get(target);
        if (moduleName && (CLIENT_ONLY_HOOKS.has(prop) || HOOK_NAME_PATTERN.test(prop))) {
          record(
            expr,
            `${target}.${prop}`,
            `calls client hook '${target}.${prop}' from '${moduleName}' without a leading 'use client' directive`
          );
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return violations;
}

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(full, out);
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry.name)) continue;
    if (/\.(test|spec)\.(ts|tsx)$/.test(entry.name)) continue;
    if (entry.name.endsWith('.d.ts')) continue;
    out.push(path.normalize(full));
  }
  return out;
}

/** Scans all non-test `.ts`/`.tsx` files under `srcRoot` for missing `'use client'` directives. */
export function scanClientDirectiveViolations(srcRoot: string): ClientDirectiveViolation[] {
  const normalizedRoot = path.resolve(srcRoot);
  const files = walkSourceFiles(normalizedRoot);
  const sources = new Map<string, string>();
  const clientFiles = new Set<string>();

  for (const file of files) {
    const code = readFileSync(file, 'utf8');
    sources.set(file, code);
    const sf = parseSourceFile(file, code);
    if (hasUseClientDirective(sf)) {
      clientFiles.add(file);
    }
  }

  const violations: ClientDirectiveViolation[] = [];
  for (const file of files) {
    if (clientFiles.has(file)) continue;
    const code = sources.get(file) ?? '';
    const rel = path.relative(process.cwd(), file);
    for (const v of findClientDirectiveViolationsInSource(file, code, {
      srcRoot: normalizedRoot,
      clientFiles
    })) {
      violations.push({ ...v, file: rel });
    }
  }
  return violations;
}
