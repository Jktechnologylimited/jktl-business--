import assert from "node:assert/strict";
import ts from "typescript";

/** Only the Business image metadata and explicit-removal behavior may differ. */
export function normalizePublicRendererSource(source) {
  const file = ts.createSourceFile("renderer.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const imageHelpers = new Set(["photo", "image", "img"]);
  const imageFields = new Set(["image", "aboutImage", "src", "heroImage"]);
  const isImageValue = node => ts.isPropertyAccessExpression(node) && imageFields.has(node.name.text)
    || ts.isBinaryExpression(node) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(node.operatorToken.kind) && isImageValue(node.left) && isImageValue(node.right);
  const isImageArgument = node => {
    let expression = node;
    while (expression.parent && ts.isBinaryExpression(expression.parent)) expression = expression.parent;
    return ts.isCallExpression(expression.parent) && ts.isIdentifier(expression.parent.expression)
      && imageHelpers.has(expression.parent.expression.text) && expression.parent.arguments[0] === expression;
  };
  const transformed = ts.transform(file, [context => {
    const visit = node => {
      if (ts.isImportSpecifier(node) && node.name.text === "websiteImageAlt") return undefined;
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "websiteImageAlt"
        && node.arguments.length === 3 && node.arguments[0].getText(file) === "doc"
        && [["src", "alt"], ["doc.logoUrl", "doc.brandName"]].some(([src, alt]) => node.arguments[1].getText(file) === src && node.arguments[2].getText(file) === alt)) {
        return node.arguments[2];
      }
      // Keep Coffee's original craft image slot after a customer replaces its URL.
      if (ts.isPropertyAccessExpression(node) && node.getText(file) === 'doc.gallery[template.document.gallery.findIndex(item => item.src.includes("roasting"))]?.src') {
        const gallery = node.expression.expression;
        const predicate = node.expression.argumentExpression.arguments[0];
        const lookup = context.factory.createCallExpression(context.factory.createPropertyAccessExpression(gallery, "find"), undefined, [predicate]);
        return context.factory.updatePropertyAccessChain(node, lookup, node.questionDotToken, node.name);
      }
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && imageHelpers.has(node.name.text)
        && node.initializer && ts.isArrowFunction(node.initializer) && node.initializer.parameters[0]?.name.getText(file) === "src") {
        const arrow = node.initializer, body = arrow.body;
        if (ts.isConditionalExpression(body) && ts.isIdentifier(body.condition) && body.condition.text === "src" && body.whenFalse.kind === ts.SyntaxKind.NullKeyword) {
          return context.factory.updateVariableDeclaration(node, node.name, node.exclamationToken, node.type,
            context.factory.updateArrowFunction(arrow, arrow.modifiers, arrow.typeParameters, arrow.parameters, arrow.type, arrow.equalsGreaterThanToken, ts.visitNode(body.whenTrue, visit)));
        }
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken && isImageValue(node) && isImageArgument(node)) {
        const operator = ts.setTextRange(context.factory.createToken(ts.SyntaxKind.BarBarToken), node.operatorToken);
        return context.factory.updateBinaryExpression(node, ts.visitNode(node.left, visit), operator, ts.visitNode(node.right, visit));
      }
      // Business renamed this local binding to avoid Next's process.env injection.
      if (ts.isIdentifier(node) && node.text === "processSection") return context.factory.createIdentifier("process");
      return ts.visitEachChild(node, visit, context);
    };
    return root => ts.visitNode(root, visit);
  }]);
  try {
    return ts.createPrinter().printFile(transformed.transformed[0]);
  } finally {
    transformed.dispose();
  }
}

/** Business may add account settings without changing Main's advertised templates or their public page content. */
export async function assertPublicTemplateParity(business) {
  const main = await import("../../../jktl-main/lib/website-templates.ts");
  assert.deepEqual(business.websiteTemplates, main.websiteTemplates);
  for (const template of business.websiteTemplates) {
    const counterpart = main.getWebsiteTemplate(template.id);
    assert.deepEqual(business.websitePagePaths(template), main.websitePagePaths(counterpart), template.id);
    for (const page of business.websitePagePaths(template)) assert.deepEqual(business.websitePageMeta(template,template.document,page),main.websitePageMeta(counterpart,counterpart.document,page),template.id+"/"+page);
  }
}
