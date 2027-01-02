// Confere se o build só tem sintaxe que o Chrome 68 (LG webOS 5) entende. Um único `?.`
// deixa a tela da TV toda preta.
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';

const DIRECTORY = 'dist/sensorial/browser/';
const { SyntaxKind: Kind } = ts;
const NEW_OPERATORS = [
  Kind.QuestionQuestionToken,
  Kind.QuestionQuestionEqualsToken,
  Kind.BarBarEqualsToken,
  Kind.AmpersandAmpersandEqualsToken,
];
const NEW_NODES = [
  Kind.PropertyDeclaration,
  Kind.PrivateIdentifier,
  Kind.ClassStaticBlockDeclaration,
];

const found = new Map();
const files = readdirSync(DIRECTORY).filter((name) => name.endsWith('.js'));
if (!files.length) throw new Error('Rode npm run build antes.');

for (const file of files) {
  const code = readFileSync(DIRECTORY + file, 'utf8');
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const visit = (node, insideFunction) => {
    const isNew =
      node.questionDotToken ||
      NEW_NODES.includes(node.kind) ||
      (ts.isBinaryExpression(node) && NEW_OPERATORS.includes(node.operatorToken.kind)) ||
      (ts.isAwaitExpression(node) && !insideFunction);
    if (isNew) {
      const key = `${file}: ${Kind[node.operatorToken?.kind ?? node.kind]}`;
      found.set(key, (found.get(key) ?? 0) + 1);
    }
    const inside = insideFunction || ts.isFunctionLike(node);
    ts.forEachChild(node, (child) => visit(child, inside));
  };
  visit(source, false);
}

if (found.size) {
  for (const [place, count] of found) console.error(`${place} (${count})`);
  console.error('Sintaxe nova demais para TVs antigas.');
  process.exit(1);
}
// O Chromium 120 (LG webOS 25) pode derrubar a página quando um CSS com `@starting-style`, como o da
// @shyland-dev/ui, entra com `media="print"` e só depois passa a valer para a tela.
if (/media="print"/.test(readFileSync(DIRECTORY + 'index.html', 'utf8'))) {
  console.error('CSS adiado no index.html: mantenha "inlineCritical": false no angular.json.');
  process.exit(1);
}
console.log(`${files.length} arquivos compatíveis com o Chrome 68.`);
