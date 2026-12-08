import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Options as PrettierOptions, Plugin } from 'prettier';
import type { ResolvedFmtOptions } from './types.ts';
import { swcNextPlugin } from './swcNextPlugin.ts';

type PrettierPlugins = NonNullable<PrettierOptions['plugins']>;
type PrettierPlugin = PrettierPlugins[number];

const fmtOptionsPlugin = {
  options: {
    sortPackageJson: {
      category: 'Global',
      default: false,
      description: 'Sort package.json fields using sort-package-json.',
      type: 'boolean',
    },
  },
} satisfies Plugin;

const defaultFmtPlugins: PrettierPlugins = [swcNextPlugin, fmtOptionsPlugin];

const swcParserPattern = /^(?:swc|swc-ts|swc-tsx|swc-next|swc-next-ts)$/;
const jsTsFilePattern = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const markdownParserPattern = /^(?:markdown|mdx|remark)$/;
// cspell:ignore livemd mkdn mdwn mkdown ronn
const markdownFilePattern =
  /(?:^|[/\\])(?:readme|contents\.lr)$|\.(?:md|mdx|livemd|markdown|mdown|mkdn|mkd|mdwn|mkdown|ronn|scd|workbook)$/i;
const jsParserNames = [
  'babel',
  'typescript',
  'swc',
  'swc-ts',
  'swc-tsx',
] as const;

const jsPluginCache = new Map<string, Promise<boolean>>();

const isJavaScriptPluginObject = (plugin: Plugin): boolean =>
  Boolean(plugin.printers?.estree) ||
  jsParserNames.some((parser) => Boolean(plugin.parsers?.[parser]));

const toImportSpecifier = (plugin: string | URL): string => {
  if (plugin instanceof URL) {
    return plugin.href;
  }
  return isAbsolute(plugin) ? pathToFileURL(plugin).href : plugin;
};

const isJavaScriptPlugin = (plugin: PrettierPlugin): Promise<boolean> => {
  if (typeof plugin !== 'string' && !(plugin instanceof URL)) {
    return Promise.resolve(isJavaScriptPluginObject(plugin));
  }

  const specifier = toImportSpecifier(plugin);
  let cached = jsPluginCache.get(specifier);
  if (!cached) {
    cached = import(specifier).then((loaded: Plugin & { default?: Plugin }) =>
      isJavaScriptPluginObject(loaded.default ?? loaded),
    );
    cached.catch(() => {
      jsPluginCache.delete(specifier);
    });
    jsPluginCache.set(specifier, cached);
  }
  return cached;
};

const hasJavaScriptProjectPlugin = async (
  plugins: PrettierPlugins | undefined,
): Promise<boolean> => {
  if (!plugins?.length) {
    return false;
  }
  const results = await Promise.all(plugins.map(isJavaScriptPlugin));
  return results.some(Boolean);
};

/**
 * Selects bundled plugins for a file.
 *
 * `@swc-next/formatter-prettier-plugin` owns both parsing and printing
 * (`astFormat: "SWCFMT"`) and claims JS/TS files via `languages`, so we cannot
 * attach it unconditionally to every file. Special cases:
 *
 * 1. Explicit SWC parsers (`swc`, `swc-ts`, `swc-tsx`, `swc-next`, `swc-next-ts`):
 *    Keep the plugin enabled and reject pragma/range options up front. Prettier
 *    3.10.2 does not expose `printer.getRangeNodes` (range formatting would
 *    silently no-op) and short-circuits `requirePragma` before `preprocess`.
 * 2. Range and pragma options with default parser selection:
 *    Fall back to Prettier's built-in JS/TS parsers instead of failing or
 *    silently skipping formatting (including Markdown/MDX fences, because
 *    Prettier forwards pragma options into embedded `textToDoc` calls).
 * 3. Project plugins overriding JS/TS parsers or the `estree` printer (such as
 *    `prettier-plugin-tailwindcss` or import sorters):
 *    These wrap Prettier's ESTree AST and do not declare `languages`. Omit
 *    `swcNextPlugin` so Prettier infers `babel`/`typescript` and invokes them,
 *    and keep passing original plugin specifiers so Prettier populates
 *    `plugin.name` (required by plugins like Tailwind to detect sibling plugins).
 * 4. Embedded JS/TS in non-JS host languages:
 *    Enable SWC for Markdown/MDX code fences (which resolve via `inferParser`),
 *    but omit it for other hosts like HTML/Vue/Svelte whose `<script>` blocks
 *    and template expressions hardcode `babel`/`typescript` or require ESTree,
 *    which would split formatting across two engines within the same file.
 */
const getPrettierPlugins = async (
  options: ResolvedFmtOptions,
  filePath: string,
): Promise<PrettierPlugins> => {
  const isSwcParser =
    typeof options.parser === 'string' && swcParserPattern.test(options.parser);
  const hasPragmaOption = Boolean(
    options.requirePragma || options.insertPragma || options.checkIgnorePragma,
  );
  const hasRange =
    (options.rangeStart ?? 0) > 0 ||
    (options.rangeEnd !== undefined && options.rangeEnd !== Infinity);

  // Case 1: explicit SWC parsers reject unsupported pragma and range options.
  if (isSwcParser && hasPragmaOption) {
    throw new Error('SWCFMT does not yet support pragma options');
  }
  if (isSwcParser && hasRange) {
    throw new Error('SWCFMT currently supports whole-file formatting only');
  }

  let useSwc = isSwcParser;
  if (!useSwc) {
    const isJsTsDefault = !options.parser && jsTsFilePattern.test(filePath);
    const isMarkdownHost = options.parser
      ? typeof options.parser === 'string' &&
        markdownParserPattern.test(options.parser)
      : markdownFilePattern.test(filePath);

    // Cases 2, 3 & 4: only load SWC for standalone JS/TS or Markdown/MDX fences
    // when options are supported and no project JS/ESTree plugin needs precedence.
    const canUseSwcForFile =
      (isJsTsDefault && !hasPragmaOption && !hasRange) ||
      (isMarkdownHost && !hasPragmaOption);
    if (canUseSwcForFile) {
      useSwc = !(await hasJavaScriptProjectPlugin(options.plugins));
    }
  }

  const defaultPlugins = useSwc ? defaultFmtPlugins : [fmtOptionsPlugin];
  const plugins =
    options.sortPackageJson === true && /(^|[/\\])package\.json$/.test(filePath)
      ? [
          ...defaultPlugins,
          (await import('./sortPackageJsonPlugin.ts')).sortPackageJsonPlugin,
        ]
      : defaultPlugins;

  // Keep original plugin specifiers intact so Prettier attaches `plugin.name`.
  return options.plugins?.length ? [...plugins, ...options.plugins] : plugins;
};

export { getPrettierPlugins };
