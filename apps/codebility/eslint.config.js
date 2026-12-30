import path from "node:path";

import baseConfig from "@codevs/eslint-config/base";
import nextjsConfig from "@codevs/eslint-config/nextjs";
import reactConfig from "@codevs/eslint-config/react";

// Folder rules from AGENTS.md:
// - app/ holds Next.js routing files only.
// - Every other folder is <folder>/global/... or <folder>/<route>/...
// - A file may import from any global/ folder and from folders of its own
//   route, and from nothing else.
const ROOT = import.meta.dirname;
const FOLDERS = new Set(["actions", "components", "constants", "hooks", "lib", "providers", "store", "styles", "types", "utils"]);
const ROUTE_FILE = /^(page|layout|loading|error|not-found|route|template|default|global-error|sitemap|robots)\.(tsx?|jsx?)$/;

const toSegments = (file) => path.relative(ROOT, file).split(path.sep);

// Route of a file: "" means global. `null` means the rule doesn't apply.
function routeOf(segments) {
  const [top, ...rest] = segments;
  if (top === "app") {
    return rest
      .slice(0, -1)
      .filter((s) => !s.startsWith("["))
      .map((s) => s.replace(/^\((.*)\)$/, "$1"))
      .join("/");
  }
  if (FOLDERS.has(top)) {
    return rest[0] === "global"
      ? ""
      : rest
          .slice(0, -1)
          .filter((segment) => segment !== "__tests__")
          .join("/");
  }
  return null;
}

const routeScope = {
  meta: { type: "problem", schema: [] },
  create(context) {
    const fromSegments = toSegments(context.filename);
    const fromRoute = routeOf(fromSegments);
    if (fromRoute === null) return {};
    const inApp = fromSegments[0] === "app";

    function check(node) {
      const spec = node.source && node.source.value;
      if (typeof spec !== "string") return;
      let target;
      if (spec.startsWith("@/")) target = path.join(ROOT, spec.slice(2));
      else if (spec.startsWith(".")) target = path.resolve(path.dirname(context.filename), spec);
      else return;
      const segments = toSegments(target);
      if (segments[0] === "app") {
        const sameFolder = inApp && path.dirname(target) === path.dirname(context.filename);
        if (!sameFolder) context.report({ node: node.source, message: "Don't import from app/. Move the code to components/, lib/ or another folder (see AGENTS.md)." });
        return;
      }
      const targetRoute = routeOf(segments);
      if (targetRoute === null || targetRoute === "" || targetRoute === fromRoute) return;
      context.report({
        node: node.source,
        message: `"${spec}" belongs to route "${targetRoute}", but this file is in route "${fromRoute || "global"}". If both routes need it, move it to a global/ folder.`,
      });
    }

    return {
      Program(node) {
        if (inApp && !ROUTE_FILE.test(path.basename(context.filename))) {
          context.report({ node, message: "app/ holds routing files only. Put this file in components/<route>/ or another folder (see AGENTS.md)." });
        }
      },
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
};


// A mount flag that only gates rendering defers a value to a second client pass.
// That is what useIsMounted, the old modal providers and four removed components all
// did. Compute the value on the server and pass it down instead.
const noMountFlag = {
  meta: { type: "problem", schema: [] },
  create(context) {
    const flags = new Set();

    return {
      "CallExpression[callee.name='useEffect']"(node) {
        const body = node.arguments[0]?.body?.body ?? [];
        const single = body.length === 1 ? body[0] : null;
        const stmt = single?.type === "ExpressionStatement" ? single.expression : single;
        if (stmt?.type !== "CallExpression") return;
        const callee = stmt.callee;
        if (callee?.type !== "Identifier" || !/^set[A-Z]/.test(callee.name)) return;
        if (stmt.arguments?.[0]?.value !== true) return;
        flags.add(callee.name.slice(3));
      },
      "Program:exit"(node) {
        if (flags.size === 0) return;
        for (const name of flags) {
          const lower = name[0].toLowerCase() + name.slice(1);
          context.report({
            node,
            message: `"${lower}" is set once after mount and only gates rendering. Pass the value from a server component instead of deferring it to a second render.`,
          });
        }
      },
    };
  },
};

// A clock or random read during render makes the server and client disagree.
// Both have already caused hydration work in this codebase.
const noRenderTimeValue = {
  meta: { type: "problem", schema: [] },
  create(context) {
    // Only a component body counts. A clock read inside a callback, an event handler
    // or a module-scope function runs on demand, not during render.
    function inComponentBody(node) {
      let current = node.parent;
      while (current) {
        if (
          current.type === "FunctionDeclaration" &&
          /^[A-Z]/.test(current.id?.name ?? "")
        ) {
          return true;
        }
        if (
          current.type === "ArrowFunctionExpression" ||
          current.type === "FunctionExpression"
        ) {
          return false;
        }
        current = current.parent;
      }
      return false;
    }

    function report(node, message) {
      if (!inComponentBody(node)) return;
      context.report({ node, message });
    }

    return {
      "NewExpression[callee.name='Date']"(node) {
        report(node, "Don't read the clock during render. Compute the date on the server and pass it down.");
      },
      "CallExpression[callee.object.name='Math'][callee.property.name='random']"(node) {
        report(node, "Don't call Math.random during render. Generate the value on the server or use React.useId().");
      },
    };
  },
};

const EFFECT_HOOKS = new Set(["useEffect", "useLayoutEffect", "useInsertionEffect"]);
const EFFECT_DEP_WRAPPERS = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
  "ParenthesizedExpression",
]);

function effectHookName(callee) {
  if (callee?.type === "Identifier") return callee.name;
  if (callee?.type === "MemberExpression" && !callee.computed) {
    return callee.property?.type === "Identifier" ? callee.property.name : null;
  }
  return null;
}

function hasInlineDependencyArray(node) {
  let deps = node.arguments[1];
  while (deps && EFFECT_DEP_WRAPPERS.has(deps.type)) deps = deps.expression;
  return deps?.type === "ArrayExpression" && deps.elements.length > 0;
}

function collectEffectAliases(node, names) {
  if (node.source.value !== "react") return;

  for (const specifier of node.specifiers) {
    if (specifier.type !== "ImportSpecifier") continue;
    const imported = specifier.imported?.name;
    if (EFFECT_HOOKS.has(imported)) names.add(specifier.local.name);
  }
}

const noEffectWithoutDeps = {
  meta: { type: "problem", schema: [] },
  create(context) {
    const effectNames = new Set(EFFECT_HOOKS);

    return {
      ImportDeclaration(node) {
        collectEffectAliases(node, effectNames);
      },
      CallExpression(node) {
        const name = effectHookName(node.callee);
        if (!name || !effectNames.has(name)) return;
        if (hasInlineDependencyArray(node)) return;
        context.report({
          node,
          message: name + " requires a non-empty inline dependency array. Pass [dependencies] as the second argument, or replace the effect with a more specific hook.",
        });
      },
    };
  },
};

const noUseEffect = {
  meta: { type: "problem", schema: [] },
  create(context) {
    const effectNames = new Set(EFFECT_HOOKS);

    return {
      ImportDeclaration(node) {
        collectEffectAliases(node, effectNames);
      },
      CallExpression(node) {
        const name = effectHookName(node.callee);
        if (!name || !effectNames.has(name)) return;
        context.report({
          node,
          message: "This file must stay effect-free. Use an event handler, derived state or a shared hook instead of " + name + ".",
        });
      },
    };
  },
};

// Pre-existing debt: these rules already fail in code kept from before the
// 2026-09 cleanup, so they warn instead of error. New code should pass them.
// When a rule reaches zero warnings, delete it from this list.
const DEBT_RULES = [];

/** @type {import('typescript-eslint').Config} */
export default [
  {
    ignores: [".next/**", "public/**/*.js", "public/**/*.svg", "scripts/**", "evals/**"],
  },
  ...baseConfig,
  ...reactConfig,
  ...nextjsConfig,
  {
    files: ["**/*.ts", "**/*.tsx"],
    plugins: {
      codebility: {
        rules: {
          "route-scope": routeScope,
          "no-mount-flag": noMountFlag,
          "no-render-time-value": noRenderTimeValue,
          "no-effect-without-deps": noEffectWithoutDeps,
          "no-use-effect": noUseEffect,
        },
      },
    },
    rules: {
      ...Object.fromEntries(DEBT_RULES.map((rule) => [rule, "warn"])),
      "@typescript-eslint/no-explicit-any": "off",
      "codebility/route-scope": "error",
      "codebility/no-mount-flag": "warn",
      "codebility/no-render-time-value": "warn",
      "codebility/no-effect-without-deps": "error",
    },
  },
  {
    files: ["components/landing/services/ServicesFeatured.tsx"],
    rules: {
      "codebility/no-use-effect": "error",
    },
  },
];
