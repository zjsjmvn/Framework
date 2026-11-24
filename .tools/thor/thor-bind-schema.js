const ts = require("typescript");

function readBindingSchema(source, description) {
    const regions = Array.from(source.matchAll(/^[ \t]*\/\/#region[ \t]+uikiller[ \t]*\r?\n([\s\S]*?)^[ \t]*\/\/#endregion\b[^\r\n]*/gm));
    if (regions.length !== 1) {
        throw new Error(`${description}必须包含唯一的 uikiller 区块，实际为 ${regions.length} 个。`);
    }
    const file = ts.createSourceFile("thor-bindings.ts", `class ThorBindings {\n${regions[0][1]}\n}`, ts.ScriptTarget.Latest, true);
    if (file.parseDiagnostics.length > 0) {
        const diagnostic = file.parseDiagnostics[0];
        throw new Error(`${description}语法错误：${ts.flattenDiagnosticMessageText(diagnostic.messageText, " ")}`);
    }
    const declaration = file.statements[0];
    if (!ts.isClassDeclaration(declaration) || file.statements.length !== 1) {
        throw new Error(`${description}只能包含绑定字段声明。`);
    }
    return readMembers(declaration.members, file, description, "");
}

function readMembers(members, file, description, parentPath) {
    const fields = new Map();
    for (const member of members) {
        if ((!ts.isPropertyDeclaration(member) && !ts.isPropertySignature(member)) || !member.type
            || (!ts.isIdentifier(member.name) && !ts.isStringLiteral(member.name))) {
            throw new Error(`${description}包含不支持的绑定字段：${parentPath || "根字段"}`);
        }
        const name = member.name.text;
        const bindingPath = parentPath ? `${parentPath}.${name}` : name;
        if (fields.has(name)) {
            throw new Error(`${description}存在重复绑定字段：${bindingPath}`);
        }
        const field = readType(member.type, file, description, bindingPath);
        field.optional = !!member.questionToken;
        fields.set(name, field);
    }
    return fields;
}

function readType(type, file, description, bindingPath) {
    const atoms = new Map();
    const members = new Map();
    const visit = part => {
        if (ts.isParenthesizedTypeNode(part)) {
            visit(part.type);
        } else if (ts.isIntersectionTypeNode(part)) {
            part.types.forEach(visit);
        } else if (ts.isTypeLiteralNode(part)) {
            for (const [name, field] of readMembers(part.members, file, description, bindingPath)) {
                if (members.has(name)) {
                    throw new Error(`${description}存在重复绑定字段：${bindingPath}.${name}`);
                }
                members.set(name, field);
            }
        } else {
            const text = part.getText(file);
            // 按词法单元比较，保留字符串内容，同时忽略排版和注释。
            const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, text);
            const tokens = [];
            for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
                tokens.push(`${token}:${scanner.getTokenText()}`);
            }
            atoms.set(tokens.join("|"), text);
        }
    };
    visit(type);
    const sortedAtoms = Array.from(atoms).sort(([left], [right]) => left.localeCompare(right));
    return {
        type: JSON.stringify(sortedAtoms.map(([key]) => key)),
        displayType: sortedAtoms.map(([, text]) => text).join(" & ") || "对象",
        members,
        optional: false,
    };
}

function compareMembers(expected, declared, parentPath, differences) {
    const names = Array.from(new Set([...expected.keys(), ...declared.keys()])).sort();
    for (const name of names) {
        const bindingPath = parentPath ? `${parentPath}.${name}` : name;
        const expectedField = expected.get(name);
        const declaredField = declared.get(name);
        if (!expectedField) {
            differences.push(`- ${bindingPath}：资源中已不存在（声明：${declaredField.displayType}）`);
        } else if (!declaredField) {
            differences.push(`+ ${bindingPath}：尚未声明（资源：${expectedField.displayType}）`);
        } else if (expectedField.type !== declaredField.type || expectedField.optional !== declaredField.optional) {
            const describe = field => `${field.displayType}${field.optional ? "（可选）" : ""}`;
            differences.push(`~ ${bindingPath}：类型不一致（资源：${describe(expectedField)}；声明：${describe(declaredField)}）`);
        } else {
            compareMembers(expectedField.members, declaredField.members, bindingPath, differences);
        }
    }
}

function compareThorBindingRegions(expectedRegion, declaredSource) {
    const expected = readBindingSchema(expectedRegion, "资源导出");
    const declared = readBindingSchema(declaredSource, "脚本声明");
    const differences = [];
    compareMembers(expected, declared, "", differences);
    return differences;
}

module.exports = { compareThorBindingRegions };
