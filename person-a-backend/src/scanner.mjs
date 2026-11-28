import ts from 'typescript';
import path from 'node:path';

const sdk = new Set(['flagsmith', '@flagsmith/flagsmith']);
const readMethods = new Set(['hasFeature', 'getValue']);
const setupMethods = new Set([
  'init',
  'identify',
  'logout',
  'setTrait',
  'setTraits',
  'startListening',
  'stopListening',
]);

function openSources(files) {
  const sources = new Map();
  for (const f of files) {
    const name = '/snapshot/' + f.path;
    sources.set(name, ts.createSourceFile(name, f.text, ts.ScriptTarget.Latest, true));
  }
  const options = {
    allowJs: true,
    noLib: true,
    noResolve: true,
    target: ts.ScriptTarget.Latest,
    jsx: ts.JsxEmit.Preserve,
  };
  const host = {
    getSourceFile: (name) => sources.get(name),
    getDefaultLibFileName: () => '',
    writeFile: () => {},
    getCurrentDirectory: () => '/snapshot',
    getDirectories: () => [],
    fileExists: (name) => sources.has(name),
    readFile: (name) => sources.get(name)?.text,
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
  };
  const program = ts.createProgram([...sources.keys()], options, host);
  return { sources, checker: program.getTypeChecker() };
}
function knownPrefix(expr) {
  if (!expr) return '';
  if (ts.isTemplateExpression(expr)) return expr.head.text;
  if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.PlusToken)
    return ts.isStringLiteralLike(expr.left) ? expr.left.text : knownPrefix(expr.left);
  return '';
}
// Removing an untaken block can still remove a function-scoped binding.
function containsHoistedDeclaration(node) {
  if (ts.isFunctionDeclaration(node)) return true;
  if (ts.isFunctionLike(node) || ts.isClassLike(node)) return false;
  if (ts.isVariableDeclarationList(node) && !(node.flags & ts.NodeFlags.BlockScoped)) return true;
  return !!ts.forEachChild(node, containsHoistedDeclaration);
}

function branchEdit(call, source) {
  if (
    call.questionDotToken ||
    call.expression.questionDotToken ||
    call.arguments.length !== 1 ||
    call.typeArguments?.length
  )
    return null;
  let condition = call;
  while (ts.isParenthesizedExpression(condition.parent)) condition = condition.parent;
  const expr = condition.parent;
  if (!ts.isConditionalExpression(expr) && !ts.isIfStatement(expr)) return null;
  // Comments can include compiler or coverage directives.
  if (/\/\*|\/\//.test(expr.getFullText(source))) return null;

  if (ts.isIfStatement(expr)) {
    if (
      expr.expression !== condition ||
      !ts.isBlock(expr.thenStatement) ||
      !expr.elseStatement ||
      !ts.isBlock(expr.elseStatement) ||
      containsHoistedDeclaration(expr.thenStatement) ||
      containsHoistedDeclaration(expr.elseStatement)
    )
      return null;
    const yes = expr.thenStatement.getText(source),
      no = expr.elseStatement.getText(source);
    const retained = (block) =>
      ts.isBlock(expr.parent) &&
      block.statements.length === 1 &&
      ts.isReturnStatement(block.statements[0])
        ? block.statements[0].getText(source)
        : block.getText(source);
    return {
      start: expr.getStart(source),
      end: expr.end,
      yes,
      no,
      replaceYes: retained(expr.thenStatement),
      replaceNo: retained(expr.elseStatement),
    };
  }

  if (expr.condition !== condition) return null;
  let wrapped = expr;
  while (ts.isParenthesizedExpression(wrapped.parent)) wrapped = wrapped.parent;
  const parent = wrapped.parent;
  // A conditional yields a value. Replacing it with a reference in these positions
  // can change method binding, direct eval, delete, or typeof behaviour.
  if (
    (ts.isCallExpression(parent) && parent.expression === wrapped) ||
    (ts.isTaggedTemplateExpression(parent) && parent.tag === wrapped) ||
    ts.isDeleteExpression(parent) ||
    ts.isTypeOfExpression(parent)
  )
    return null;
  const ordinaryValue =
    (ts.isReturnStatement(expr.parent) && expr.parent.expression === expr) ||
    (ts.isVariableDeclaration(expr.parent) && expr.parent.initializer === expr) ||
    (ts.isBinaryExpression(expr.parent) &&
      expr.parent.right === expr &&
      expr.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken);
  const replacement = (branch) =>
    ordinaryValue && (ts.isLiteralExpression(branch) || ts.isIdentifier(branch))
      ? branch.getText(source)
      : '(' + branch.getText(source) + ')';
  return {
    start: expr.getStart(source),
    end: expr.end,
    yes: expr.whenTrue.getText(source),
    no: expr.whenFalse.getText(source),
    replaceYes: replacement(expr.whenTrue),
    replaceNo: replacement(expr.whenFalse),
  };
}

// For languages outside the AST scanner, a literal mention is evidence to inspect.
// An unbounded SDK lookup can match any inventoried key. No edit originates here.
function inspectTextOnly(file, byKey, gaps) {
  const access = /\b(?:has_?feature|is_?feature_?enabled|get_?feature_?value|get_?value)\s*\(/gi;
  const lines = file.text.split(/\r?\n/);
  // Person B fix: match whole keys only. A plain substring search credited
  // `checkout_v2` with mentions of `checkout_v2_beta` (and `promo` with `promo_old`).
  const patterns = [...byKey.keys()].map((key) => [
    key,
    new RegExp('(?<![A-Za-z0-9_-])' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Za-z0-9_-])'),
  ]);
  for (let i = 0; i < lines.length; i++) {
    for (const [key, pattern] of patterns) {
      const refs = byKey.get(key);
      const at = lines[i].search(pattern);
      if (at >= 0)
        refs.push({
          file: file.path,
          line: i + 1,
          column: at + 1,
          kind: 'unresolved_literal',
          edit: null,
        });
    }
  }
  let knownCall = false;
  for (const hit of file.text.matchAll(access)) {
    knownCall = true;
    const arg = file.text.slice(hit.index + hit[0].length);
    if (!/^\s*(?:'[^'\\\r\n]*'|"[^"\\\r\n]*")\s*[,)]/.test(arg)) {
      gaps.push('Unresolved flag lookup in text-only source: ' + file.path);
      return;
    }
  }
  if (!knownCall && /\bflagsmith\b/i.test(file.text))
    gaps.push('Unresolved Flagsmith integration in text-only source: ' + file.path);
}

export function scanRepository(snapshot, keys) {
  const { sources, checker } = openSources(snapshot.files);
  const byKey = new Map(keys.map((key) => [key, []]));
  const gaps = [...snapshot.gaps],
    dynamic = [];
  for (const [name, source] of sources) {
    const file = path.posix.relative('/snapshot', name);
    const location = (node) => {
      const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source));
      return { file, line: line + 1, column: character + 1 };
    };
    if (source.parseDiagnostics.length) {
      gaps.push('Parse error in ' + file);
      continue;
    }
    const bindings = new Set(),
      declarations = new Set(),
      handledLiterals = new Set();
    const gapAt = (node, why) => {
      const pos = location(node);
      gaps.push(why + ' at ' + file + ':' + pos.line);
    };
    for (const statement of source.statements) {
      if (
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        (sdk.has(statement.moduleSpecifier.text) ||
          statement.moduleSpecifier.text.startsWith('@flagsmith/'))
      )
        gapAt(statement, 'Re-exported SDK binding');
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
        continue;
      const module = statement.moduleSpecifier.text;
      if (!sdk.has(module) && !module.startsWith('@flagsmith/') && !module.startsWith('flagsmith/'))
        continue;
      const clause = statement.importClause;
      if (clause?.isTypeOnly) continue;
      if (!clause) continue;
      if (!sdk.has(module)) {
        gapAt(statement, 'Unsupported SDK import');
        continue;
      }
      if (clause.name) {
        declarations.add(clause.name);
        bindings.add(checker.getSymbolAtLocation(clause.name));
      }
      const named = clause.namedBindings;
      if (named && ts.isNamedImports(named)) {
        for (const spec of named.elements) {
          if (spec.isTypeOnly) continue;
          if ((spec.propertyName ?? spec.name).text !== 'default') {
            gapAt(spec, 'Unsupported SDK import');
            continue;
          }
          declarations.add(spec.name);
          bindings.add(checker.getSymbolAtLocation(spec.name));
        }
      } else if (named) gapAt(statement, 'Unsupported SDK import');
    }
    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'require' &&
        node.arguments[0] &&
        ts.isStringLiteralLike(node.arguments[0]) &&
        sdk.has(node.arguments[0].text)
      )
        gapAt(node, 'CommonJS SDK binding');
      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments[0] &&
        ts.isStringLiteralLike(node.arguments[0]) &&
        sdk.has(node.arguments[0].text)
      )
        gapAt(node, 'Dynamic SDK import');
      if (
        ts.isIdentifier(node) &&
        !declarations.has(node) &&
        bindings.has(checker.getSymbolAtLocation(node))
      ) {
        const member = node.parent,
          call = member.parent;
        if (
          ts.isPropertyAccessExpression(member) &&
          member.expression === node &&
          ts.isCallExpression(call) &&
          call.expression === member
        ) {
          const method = member.name.text,
            arg = call.arguments[0];
          if (readMethods.has(method)) {
            if (arg && ts.isStringLiteralLike(arg)) {
              handledLiterals.add(arg);
              if (byKey.has(arg.text))
                byKey.get(arg.text).push({
                  ...location(call),
                  kind: method,
                  edit: method === 'hasFeature' ? branchEdit(call, source) : null,
                });
            } else dynamic.push({ ...location(call), prefix: knownPrefix(arg) });
          } else if (!setupMethods.has(method)) gapAt(node, 'Unmodelled SDK method');
        } else gapAt(node, 'SDK receiver escapes supported call form');
      }
      if (
        ts.isStringLiteralLike(node) &&
        !handledLiterals.has(node) &&
        byKey.has(node.text) &&
        !(ts.isImportDeclaration(node.parent) && node.parent.moduleSpecifier === node)
      ) {
        // A literal's receiver is visited before its arguments.
        byKey.get(node.text).push({ ...location(node), kind: 'unresolved_literal', edit: null });
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  for (const file of snapshot.textFiles ?? []) inspectTextOnly(file, byKey, gaps);
  for (const d of dynamic)
    for (const key of keys)
      if (key.startsWith(d.prefix))
        byKey.get(key).push({
          file: d.file,
          line: d.line,
          column: d.column,
          kind: 'possible_dynamic',
          prefix: d.prefix,
          edit: null,
        });
  return {
    byKey,
    gaps: [...new Set(gaps)],
    dynamic,
    textOnlyFiles: (snapshot.textFiles ?? []).map((f) => f.path),
  };
}
export function syntaxOK(file, text) {
  return (
    ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true).parseDiagnostics.length === 0
  );
}
