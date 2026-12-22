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

const swcParsers = new Set(Object.keys(swcNextPlugin.parsers!));
const jsTsFilePattern = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const markdownParserPattern = /^(?:markdown|mdx|remark)$/;
// cspell:ignore livemd mkdn mdwn mkdown ronn
const markdownFilePattern =
  /(?:^|[/\\])(?:readme|contents\.lr)$|\.(?:md|mdx|livemd|markdown|mdown|mkdn|mkd|mdwn|mkdown|ronn|scd|workbook)$/i;
const jsParserNames = ['babel', 'typescript', ...swcParsers];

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

// SWC uses its own printer. Let project plugins that rely on ESTree
// (e.g. Tailwind) run with Prettier's built-in parsers instead.
const shouldUseSwc = async (
  options: ResolvedFmtOptions,
  filePath: string,
): Promise<boolean> => {
  const { parser, plugins, rangeStart = 0, rangeEnd = Infinity } = options;
  // Prettier 3.10.2 silently skips ranges with the SWC printer.
  const hasRange = rangeStart > 0 || rangeEnd !== Infinity;
  if (typeof parser === 'string' && swcParsers.has(parser)) {
    if (hasRange) {
      throw new Error(
        'SWC Next range formatting requires a Prettier host with getRangeNodes',
      );
    }
    return true;
  }

  // Markdown infers a parser for each fence. Other hosts keep their own
  // embedded parsers, as do files with an explicit Prettier parser.
  const isMarkdown = parser
    ? typeof parser === 'string' && markdownParserPattern.test(parser)
    : markdownFilePattern.test(filePath);
  if (!isMarkdown && (parser || hasRange || !jsTsFilePattern.test(filePath))) {
    return false;
  }

  if (!plugins?.length) {
    return true;
  }
  const overrides = await Promise.all(plugins.map(isJavaScriptPlugin));
  return !overrides.some(Boolean);
};

/** Prepends bundled plugins so project plugins can override their parsers. */
const getPrettierPlugins = async (
  options: ResolvedFmtOptions,
  filePath: string,
): Promise<PrettierPlugins> => {
  const defaultPlugins = (await shouldUseSwc(options, filePath))
    ? defaultFmtPlugins
    : [fmtOptionsPlugin];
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
