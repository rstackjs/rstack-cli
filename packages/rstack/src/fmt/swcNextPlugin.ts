import * as swc from '@swc-next/formatter-prettier-plugin/javascript';
import type { Plugin } from 'prettier';

const parsers = swc.parsers!;
const swcNextTypeScriptParser: (typeof parsers)[string] = {
  ...parsers['swc-ts'],
  parse(text, options) {
    const parser = /\.tsx$/i.test(options.filepath ?? '')
      ? 'swc-tsx'
      : 'swc-ts';
    return parsers[parser].parse(text, options);
  },
};

const markdownFenceAliases: Record<string, string[]> = {
  JavaScript: ['js', 'node'],
  TypeScript: ['ts'],
  TSX: ['typescriptreact'],
};

const swcLanguages = swc.languages!.map((language) => {
  const aliases = markdownFenceAliases[language.name];
  if (!aliases) {
    return language;
  }
  return {
    ...language,
    aliases: Array.from(new Set([...(language.aliases ?? []), ...aliases])),
  };
});

if (!swcLanguages.some((language) => language.name === 'JSX')) {
  swcLanguages.push({ name: 'JSX', parsers: ['swc'], extensions: ['.jsx'] });
}

// Keep the existing parser names available to configurations using them explicitly.
const swcNextPlugin: Plugin = {
  ...swc,
  // Markdown resolves fence languages by name and alias before file extension.
  // The published plugin omits these aliases and a separate JSX language entry.
  languages: swcLanguages,
  parsers: {
    ...parsers,
    'swc-next': parsers.swc,
    'swc-next-ts': swcNextTypeScriptParser,
  },
};

export { swcNextPlugin };
