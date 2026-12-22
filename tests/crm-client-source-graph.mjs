// Test-only static inspection. Never reads environment values or opens a database.
import ts from 'typescript'
export function inspectClientSource(file, text, resolve) {
  const edges = new Set(), signals = new Set(), unclassified = new Set(), computedEnv = new Set()
  const ast = ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true)
  const aliases = new Set(['PrismaClient'])
  const literal = n => n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : undefined
  function add(spec) {
    const name=literal(spec)
    if(name===undefined){unclassified.add('computed-module');return}
    if(['pg','postgres','@prisma/adapter-pg'].includes(name)) signals.add('driver')
    if(!/^(?:@\/|\.)/.test(name))return
    if(/\.(?:css|png|jpe?g|svg|woff2?)$/.test(name))return
    const target=resolve(name)
    if(target)edges.add(target)
    else unclassified.add('unresolved-local-module')
  }
  function visit(n) {
    if(ts.isImportDeclaration(n) && !n.importClause?.isTypeOnly){
      add(n.moduleSpecifier)
      if(literal(n.moduleSpecifier)==='@prisma/client' && n.importClause?.namedBindings && ts.isNamedImports(n.importClause.namedBindings)){
        for(const e of n.importClause.namedBindings.elements)if(!e.isTypeOnly && (e.propertyName??e.name).text==='PrismaClient')aliases.add(e.name.text)
      }
    }
    if(ts.isExportDeclaration(n) && !n.isTypeOnly && n.moduleSpecifier)add(n.moduleSpecifier)
    if(ts.isCallExpression(n) && (n.expression.kind===ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(n.expression) && n.expression.text==='require')))add(n.arguments[0])
    if(ts.isNewExpression(n) && (aliases.has(n.expression.getText(ast)) || /\.PrismaClient$/.test(n.expression.getText(ast))))signals.add('PrismaClient')
    if(ts.isPropertyAccessExpression(n) && n.expression.getText(ast)==='process.env' && /(?:DATABASE_URL|DIRECT_URL)$/.test(n.name.text))signals.add('url-reference')
    if(ts.isElementAccessExpression(n) && n.expression.getText(ast)==='process.env'){
      const key=literal(n.argumentExpression)
      if(key && /(?:DATABASE_URL|DIRECT_URL)$/.test(key))signals.add('url-reference')
      if(key===undefined){unclassified.add('computed-environment-key');computedEnv.add(n.argumentExpression.getText(ast))}
    }
    ts.forEachChild(n,visit)
  }
  visit(ast)
  return {edges,signals,unclassified,computedEnv}
}
