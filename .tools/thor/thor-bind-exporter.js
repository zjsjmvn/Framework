const fs = require("fs");
const path = require("path");

const BuiltinComponentTypes = new Set([
    "Animation",
    "BlockInputEvents",
    "Button",
    "Camera",
    "Canvas",
    "EditBox",
    "Graphics",
    "Label",
    "Layout",
    "Mask",
    "ProgressBar",
    "RichText",
    "ScrollView",
    "Sprite",
    "Toggle",
    "UIOpacity",
    "UITransform",
    "Widget",
]);
const OwnerAssetSymbol = Symbol("ThorBindOwnerAsset");

function compressUuid(uuid) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const clean = uuid.replace(/-/g, "");
    let result = clean.slice(0, 5);
    for (let index = 5; index < clean.length; index += 3) {
        const value = Number.parseInt(clean.slice(index, index + 3), 16);
        result += alphabet[value >> 6] + alphabet[value & 0x3f];
    }
    return result;
}

function generateThorBindingRegion(options) {
    const projectRoot = options.projectRoot ?? process.cwd();
    const assetPath = path.resolve(projectRoot, options.assetPath);
    const asset = JSON.parse(fs.readFileSync(assetPath, "utf8"));
    if (!Array.isArray(asset)) {
        throw new Error(`Thor binding asset must be a Cocos JSON object array: ${assetPath}`);
    }
    const context = createExportContext(projectRoot);
    const rootNode = findNodeByName(asset, options.nodeName);
    if (!rootNode) {
        throw new Error(`Unable to find node ${options.nodeName} in ${assetPath}.`);
    }
    if (options.componentName && !nodeHasComponent(asset, rootNode, options.componentName, context)) {
        throw new Error(`Node ${options.nodeName} does not mount component ${options.componentName}.`);
    }
    const directFields = collectDirectUnderscoreFields(asset, rootNode, context);
    const rootInfo = formatNodeObject(asset, rootNode, context);
    const lines = ["    //#region uikiller"];
    lines.push(`    public node: Node${rootInfo ? ` & { ${rootInfo} }` : ""};`);
    directFields.forEach(field => {
        lines.push(`    public ${field.name}: Node${field.info ? ` & { ${field.info} }` : ""};`);
    });
    lines.push("    //#endregion");
    return `${lines.join("\n")}\n`;
}

function exportThorBindings(options) {
    const region = generateThorBindingRegion(options);
    if (!options.write) {
        return {
            changed: false,
            content: region,
            outputPath: null,
        };
    }
    if (!options.scriptPath) {
        throw new Error("--write requires --script.");
    }
    const projectRoot = options.projectRoot ?? process.cwd();
    const scriptPath = path.resolve(projectRoot, options.scriptPath);
    const source = fs.readFileSync(scriptPath, "utf8");
    const updated = replaceUikillerRegion(source, region);
    const changed = updated !== source;
    if (changed) {
        fs.writeFileSync(scriptPath, updated, "utf8");
    }
    return {
        changed,
        content: region,
        outputPath: scriptPath,
    };
}

function replaceUikillerRegion(source, replacement) {
    const regionPattern = /[ \t]*\/\/#region uikiller\r?\n[\s\S]*?[ \t]*\/\/#endregion\r?\n?/;
    if (!regionPattern.test(source)) {
        throw new Error("Unable to find existing uikiller region in target script.");
    }
    const normalizedReplacement = replacement.endsWith("\n") ? replacement : `${replacement}\n`;
    return source.replace(regionPattern, normalizedReplacement);
}

function createExportContext(projectRoot) {
    const scripts = new Map();
    const prefabPathsByUuid = new Map();
    const root = path.resolve(projectRoot);
    // 只读取 Cocos 资源目录，避免输出快照中的同 UUID 资源覆盖实际绑定。
    walkFiles(path.join(root, "assets"), filePath => {
        if (filePath.endsWith(".prefab.meta")) {
            const meta = readJsonOrNull(filePath);
            if (meta?.uuid) {
                prefabPathsByUuid.set(meta.uuid, filePath.slice(0, -5));
            }
            return;
        }
        if (!filePath.endsWith(".ts.meta")) {
            return;
        }
        const scriptPath = filePath.slice(0, -5);
        if (!fs.existsSync(scriptPath)) {
            return;
        }
        const meta = readJsonOrNull(filePath);
        if (!meta?.uuid) {
            return;
        }
        const source = fs.readFileSync(scriptPath, "utf8");
        const scriptInfo = extractScriptInfo(source, scriptPath);
        if (!scriptInfo.className) {
            return;
        }
        scripts.set(compressUuid(meta.uuid), {
            className: scriptInfo.className,
            runtimeName: scriptInfo.runtimeName,
            extendsThor: scriptExtendsThor(source),
            path: scriptPath,
            uuid: meta.uuid,
        });
    });
    return {
        projectRoot: root,
        scripts,
        prefabPathsByUuid,
        prefabCache: new Map(),
    };
}

function walkFiles(dir, callback) {
    if (!fs.existsSync(dir)) {
        return;
    }
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    entries.forEach(entry => {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === "node_modules" || entry.name === "library" || entry.name === "temp" || entry.name === "build" || entry.name === ".git") {
                return;
            }
            walkFiles(fullPath, callback);
            return;
        }
        callback(fullPath);
    });
}

function readJsonOrNull(filePath) {
    try {
        return JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch {
        return null;
    }
}

function extractScriptInfo(source, filePath) {
    const decoratedClassMatch = /@ccclass\s*\(\s*["']([^"']+)["']\s*\)[\s\S]*?(?:export\s+)?(?:default\s+)?class\s+([A-Za-z_$][\w$]*)/.exec(source);
    if (decoratedClassMatch) {
        return {
            className: decoratedClassMatch[2],
            runtimeName: decoratedClassMatch[1],
        };
    }
    const classMatch = /export\s+(?:default\s+)?class\s+([A-Za-z_$][\w$]*)/.exec(source)
        ?? /class\s+([A-Za-z_$][\w$]*)/.exec(source);
    const className = classMatch?.[1] ?? path.basename(filePath, ".ts");
    return {
        className,
        runtimeName: className,
    };
}

function scriptExtendsThor(source) {
    return /extends\s+Thor\b/.test(source)
        || /extends\s+UIBase\b/.test(source)
        || /extends\s+UIPopup\b/.test(source)
        || /extends\s+VMParentExtendThor\b/.test(source);
}

function findNodeByName(asset, name) {
    return asset.find(item => {
        if (item?.__type__ !== "cc.Node") {
            return false;
        }
        markOwnerAsset(item, asset);
        return getNodeName(asset, item) === name;
    }) ?? null;
}

function getNodeName(asset, node) {
    const ownerAsset = getOwnerAsset(asset, node);
    if (typeof node?._name === "string") {
        return node._name;
    }
    const prefabInfo = ownerAsset[node?._prefab?.__id__];
    const instance = ownerAsset[prefabInfo?.instance?.__id__];
    for (const overrideRef of instance?.propertyOverrides ?? []) {
        const override = ownerAsset[overrideRef?.__id__];
        if (override?.propertyPath?.length === 1 && override.propertyPath[0] === "_name") {
            return override.value;
        }
    }
    return undefined;
}

function getChildNodes(asset, node, context) {
    const effective = getEffectiveNode(asset, node, context);
    return (effective.node?._children ?? [])
        .map(ref => effective.asset[ref?.__id__])
        .map(child => markOwnerAsset(child, effective.asset))
        .filter(child => child?.__type__ === "cc.Node");
}

function getNodeComponents(asset, node, context) {
    const effective = getEffectiveNode(asset, node, context);
    return (effective.node?._components ?? [])
        .map(ref => effective.asset[ref?.__id__])
        .filter(Boolean);
}

function getEffectiveNode(asset, node, context) {
    const ownerAsset = getOwnerAsset(asset, node);
    const localChildren = node?._children;
    const localComponents = node?._components;
    if ((localChildren?.length ?? 0) > 0 || (localComponents?.length ?? 0) > 0) {
        return { asset: ownerAsset, node };
    }
    const prefabInfo = ownerAsset[node?._prefab?.__id__];
    const prefabUuid = prefabInfo?.asset?.__uuid__;
    if (!prefabUuid) {
        return { asset: ownerAsset, node };
    }
    const prefab = loadPrefabByUuid(prefabUuid, context);
    const rootNode = getPrefabRootNode(prefab);
    return rootNode ? { asset: prefab, node: markOwnerAsset(rootNode, prefab) } : { asset: ownerAsset, node };
}

function loadPrefabByUuid(uuid, context) {
    if (context.prefabCache.has(uuid)) {
        return context.prefabCache.get(uuid);
    }
    const prefabPath = context.prefabPathsByUuid.get(uuid);
    if (!prefabPath) {
        throw new Error(`Unable to resolve prefab uuid ${uuid}.`);
    }
    const prefab = JSON.parse(fs.readFileSync(prefabPath, "utf8"));
    if (!Array.isArray(prefab)) {
        throw new Error(`Prefab content must be a Cocos JSON object array: ${prefabPath}`);
    }
    context.prefabCache.set(uuid, prefab);
    return prefab;
}

function getPrefabRootNode(prefab) {
    const prefabRecord = prefab.find(item => item?.__type__ === "cc.Prefab");
    const root = prefab[prefabRecord?.data?.__id__];
    return root?.__type__ === "cc.Node" ? root : null;
}

function markOwnerAsset(node, asset) {
    if (node && typeof node === "object" && !node[OwnerAssetSymbol]) {
        Object.defineProperty(node, OwnerAssetSymbol, {
            value: asset,
            enumerable: false,
            configurable: true,
        });
    }
    return node;
}

function getOwnerAsset(asset, node) {
    return node?.[OwnerAssetSymbol] ?? asset;
}

function nodeHasComponent(asset, node, componentName, context) {
    return getNodeComponents(asset, node, context)
        .some(component => {
            const info = getComponentTypeInfo(component, context);
            return info.fieldName === componentName || info.typeName === componentName;
        });
}

function formatNodeObject(asset, node, context) {
    const parts = [];
    getNodeComponents(asset, node, context).forEach(component => {
        const info = getComponentTypeInfo(component, context);
        if (!info.typeName) {
            return;
        }
        parts.push(formatComponentField(info));
    });
    getChildNodes(asset, node, context).forEach(child => {
        const originalName = getNodeName(asset, child);
        const fieldName = getNodeFieldName(originalName);
        if (!fieldName || !isBindableNodeName(fieldName)) {
            return;
        }
        const childInfo = hasThorComponent(asset, child, context)
            ? formatNodeComponents(asset, child, context)
            : formatNodeObject(asset, child, context);
        parts.push(`${fieldName}: Node${childInfo ? ` & { ${childInfo} }` : ""}`);
    });
    return parts.join(", ");
}

function formatNodeComponents(asset, node, context) {
    return getNodeComponents(asset, node, context)
        .map(component => getComponentTypeInfo(component, context))
        .filter(info => info.typeName)
        .map(info => formatComponentField(info))
        .join(", ");
}

function collectDirectUnderscoreFields(asset, rootNode, context) {
    const fields = [];
    const visit = node => {
        getChildNodes(asset, node, context).forEach(child => {
            const originalName = getNodeName(asset, child);
            const fieldName = getNodeFieldName(originalName);
            if (fieldName?.startsWith("_") && isBindableNodeName(fieldName)) {
                fields.push({
                    name: fieldName,
                    info: hasThorComponent(asset, child, context)
                        ? formatNodeComponents(asset, child, context)
                        : formatNodeObject(asset, child, context),
                });
            }
            if (hasThorComponent(asset, child, context)) {
                return;
            }
            visit(child);
        });
    };
    visit(rootNode);
    return fields;
}

function getComponentTypeInfo(component, context) {
    const rawType = component?.__type__;
    if (typeof rawType !== "string") {
        return { fieldName: "", typeName: "" };
    }
    if (rawType.startsWith("cc.")) {
        const typeName = rawType.slice(3);
        return { fieldName: typeName, typeName: BuiltinComponentTypes.has(typeName) ? typeName : typeName };
    }
    if (rawType.startsWith("sp.")) {
        return { fieldName: rawType.slice(3), typeName: rawType };
    }
    const script = context.scripts.get(rawType);
    if (!script) {
        throw new Error(`Unable to resolve script component type ${rawType}.`);
    }
    return {
        fieldName: script.runtimeName,
        typeName: script.className,
    };
}

function formatComponentField(info) {
    return `$${info.fieldName}: ${getComponentTypeReference(info.typeName)}`;
}

function getComponentTypeReference(typeName) {
    return typeName.startsWith("sp.") ? typeName : typeName;
}

function hasThorComponent(asset, node, context) {
    return getNodeComponents(asset, node, context).some(component => {
        const rawType = component?.__type__;
        const script = typeof rawType === "string" ? context.scripts.get(rawType) : null;
        return !!script?.extendsThor;
    });
}

function getNodeFieldName(name) {
    if (typeof name !== "string" || name.length === 0) {
        return "";
    }
    const index = name.indexOf("$");
    if (index >= 0) {
        const base = name.slice(0, index);
        const suffix = name.slice(index + 1);
        return `${base}${suffix.charAt(0).toUpperCase()}${suffix.slice(1)}`;
    }
    return name;
}

function isBindableNodeName(name) {
    return typeof name === "string"
        && name.length > 0
        && name.toLowerCase() !== "_name"
        && !/^[0-9]$/.test(name[0])
        && !name.startsWith("New")
        && !name.includes(" ")
        && !name.includes("-");
}

function parseArgs(argv) {
    const args = {
        write: false,
    };
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (arg === "--write") {
            args.write = true;
            continue;
        }
        if (arg === "--check") {
            args.check = true;
            continue;
        }
        if (arg === "--asset") {
            args.assetPath = argv[++index];
            continue;
        }
        if (arg === "--node") {
            args.nodeName = argv[++index];
            continue;
        }
        if (arg === "--component") {
            args.componentName = argv[++index];
            continue;
        }
        if (arg === "--script") {
            args.scriptPath = argv[++index];
            continue;
        }
        if (arg === "--project-root") {
            args.projectRoot = argv[++index];
            continue;
        }
        throw new Error(`Unknown argument: ${arg}`);
    }
    if (!args.assetPath) {
        throw new Error("--asset is required.");
    }
    if (!args.nodeName) {
        throw new Error("--node is required.");
    }
    if (args.check && args.write) {
        throw new Error("--check 与 --write 不能同时使用。");
    }
    return args;
}

module.exports = {
    compressUuid,
    exportThorBindings,
    generateThorBindingRegion,
    replaceUikillerRegion,
    parseArgs,
};
