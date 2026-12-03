/**
 * Responsibilities: Collect literal module references from TypeScript syntax for static dependency policies.
 * Contracts: Reports imports, re-exports, module lookups, import types, and augmentations in source order.
 * Constraints: Uses the existing TypeScript dependency; never resolves modules or treats comments and string contents as code.
 */
import ts from 'typescript'

/** One literal module specifier found in TypeScript syntax along with its reference mode. */
export interface ModuleReference {
  readonly specifier: string
  readonly kind: 'load' | 'resolve' | 'augmentation'
  readonly typeOnly: boolean
  readonly externalParent?: true
}

type LookupBinding = { readonly kind: 'factory' | 'source-parent' }
  | { readonly kind: 'require'; readonly externalParent: boolean }

function isImportMeta(node: ts.Node): boolean {
  return ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword && node.name.text === 'meta'
}

/**
 * Walk a TypeScript/TSX module AST and return literal module references in source order.
 * @param text - source code to parse without resolving modules on disk.
 * @param fileName - virtual filename controlling TS/TSX parsing mode.
 */
export function collectModuleReferences(text: string, fileName = 'source.ts'): ModuleReference[] {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true)
  const references: ModuleReference[] = []
  const scopes: Map<string, LookupBinding | undefined>[] = [new Map()]
  const bindingOf = (name: string): LookupBinding | undefined => {
    for (const scope of scopes.toReversed()) if (scope.has(name)) return scope.get(name)
    return name === 'require' ? { kind: 'require', externalParent: false } : undefined
  }
  const sourceParent = (node: ts.Node): boolean => isImportMeta(node)
    || ts.isIdentifier(node) && bindingOf(node.text)?.kind === 'source-parent'
    || ts.forEachChild(node, sourceParent) === true
  const requireBinding = (expression: ts.Expression): LookupBinding | undefined => {
    if (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression) || ts.isNonNullExpression(expression)) {
      return requireBinding(expression.expression)
    }
    if (ts.isIdentifier(expression)) return bindingOf(expression.text)
    if (ts.isCallExpression(expression) && ts.isIdentifier(expression.expression) && bindingOf(expression.expression.text)?.kind === 'factory') {
      const parent = expression.arguments[0]
      return { kind: 'require', externalParent: parent !== undefined && !sourceParent(parent) }
    }
    return undefined
  }
  const record = (specifier: ts.Node | undefined, typeOnly = false, kind: ModuleReference['kind'] = 'load', externalParent = false): void => {
    if (specifier !== undefined && ts.isStringLiteralLike(specifier)) {
      references.push({ specifier: specifier.text, kind, typeOnly, ...externalParent ? { externalParent: true as const } : {} })
    }
  }
  const visit = (node: ts.Node): void => {
    const scoped = ts.isBlock(node) || ts.isFunctionLike(node)
    if (scoped) scopes.push(new Map())
    const scope = scopes[scopes.length - 1]!
    if (ts.isFunctionLike(node)) {
      for (const parameter of node.parameters) if (ts.isIdentifier(parameter.name)) scope.set(parameter.name.text, undefined)
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const initializer = node.initializer
      scope.set(node.name.text, initializer === undefined ? undefined : requireBinding(initializer)
        ?? (sourceParent(initializer) ? { kind: 'source-parent' } : undefined))
    }
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause
      const bindings = clause?.namedBindings
      const typeOnly = clause?.isTypeOnly === true
        || clause?.name === undefined && bindings !== undefined && ts.isNamedImports(bindings)
          && bindings.elements.length > 0 && bindings.elements.every((binding) => binding.isTypeOnly)
      record(node.moduleSpecifier, typeOnly)
      if (clause?.name !== undefined) scope.set(clause.name.text, undefined)
      if (bindings !== undefined && ts.isNamespaceImport(bindings)) scope.set(bindings.name.text, undefined)
      if (bindings !== undefined && ts.isNamedImports(bindings)) {
        for (const binding of bindings.elements) {
          const factory = ts.isStringLiteral(node.moduleSpecifier) && ['node:module', 'module'].includes(node.moduleSpecifier.text)
            && !clause?.isTypeOnly && !binding.isTypeOnly && (binding.propertyName ?? binding.name).text === 'createRequire'
          scope.set(binding.name.text, factory ? { kind: 'factory' } : undefined)
        }
      }
    } else if (ts.isExportDeclaration(node)) {
      const clause = node.exportClause
      const typeOnly = node.isTypeOnly
        || clause !== undefined && ts.isNamedExports(clause)
          && clause.elements.length > 0 && clause.elements.every((binding) => binding.isTypeOnly)
      record(node.moduleSpecifier, typeOnly)
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      record(node.moduleReference.expression, node.isTypeOnly)
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      record(node.argument.literal, true)
    } else if (ts.isCallExpression(node)) {
      const expression = node.expression
      const loader = requireBinding(expression)
      if (expression.kind === ts.SyntaxKind.ImportKeyword || loader?.kind === 'require') {
        record(node.arguments[0], false, 'load', loader?.kind === 'require' && loader.externalParent)
      } else if (ts.isPropertyAccessExpression(expression) && expression.name.text === 'resolve') {
        const receiver = expression.expression
        const resolver = requireBinding(receiver)
        if (resolver?.kind === 'require') record(node.arguments[0], false, 'resolve', resolver.externalParent)
        else if (isImportMeta(receiver)) {
          const parent = node.arguments[1]
          record(node.arguments[0], false, 'resolve', parent !== undefined && !sourceParent(parent))
        }
      }
    } else if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) {
      record(node.name, true, 'augmentation')
    }
    ts.forEachChild(node, visit)
    if (scoped) scopes.pop()
  }
  visit(source)
  return references
}
